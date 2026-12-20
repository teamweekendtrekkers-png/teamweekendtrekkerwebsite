-- Dedicated Pickup project only. Existing captain balances remain organizer overrides.
alter table public.pickup_checkins add column balance_method text check (balance_method in ('upi','cash')),
  add column reported_paid_paise integer check (reported_paid_paise between 0 and 999999999),
  add column reported_balance_paise integer
  check (reported_balance_paise between 0 and 999999999);

create function public.pickup_group_checkin(
  p_departure text, p_code uuid, p_legacy boolean default false,
  p_name text default null, p_phone text default null, p_people integer default null,
  p_stop uuid default null, p_passengers text[] default null, p_genders text[] default null,
  p_balance_paise integer default null, p_paid_paise integer default null,
  p_method text default null, p_ack boolean default false
) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; override_amount integer; reported integer; paid integer; method text;
begin
  if p_name is not null and (
    p_people is null or p_people not between 1 and 50 or btrim(p_name)=''
    or p_passengers is null or cardinality(p_passengers)<>p_people-1
    or exists(select 1 from unnest(p_passengers) n where n is null or btrim(n)='')
    or p_genders is null or cardinality(p_genders)<>p_people
    or not (p_genders <@ array['woman','man','non-binary']::text[])
    or exists(select 1 from unnest(p_genders) g where g is null)
  ) then raise exception 'missing_traveller_details'; end if;

  result := public.pickup_party_checkin_with_gender(p_departure,p_code,p_legacy,p_name,p_phone,
    p_people,p_stop,p_passengers,case when p_name is not null then p_genders end);
  if result is null or not (result ? 'people') then return result; end if;

  select c.captain_balance_paise,c.reported_balance_paise,c.reported_paid_paise,c.balance_method into override_amount,reported,paid,method
    from public.pickup_checkins c where c.departure=p_departure and c.code=p_code for update;
  if p_name is not null then
    if p_paid_paise is null or p_paid_paise not between 0 and 999999999 then raise exception 'invalid_paid'; end if;
    if p_paid_paise = 0 and coalesce(override_amount,p_balance_paise)=0 then raise exception 'invalid_total'; end if;
    if p_ack is not true then raise exception 'acknowledgement_required'; end if;
    if coalesce(override_amount,p_balance_paise)>0 then
      if p_method is null or p_method not in ('upi','cash') then raise exception 'choose_balance_method'; end if;
      method := p_method;
    else method := null; end if;
    paid := p_paid_paise;
    update public.pickup_checkins set reported_paid_paise=paid,balance_method=method where departure=p_departure and code=p_code;
  end if;
  if p_name is not null and override_amount is null then
    if p_balance_paise is null or p_balance_paise not between 0 and 999999999 then
      raise exception 'invalid_group_balance';
    end if;
    update public.pickup_checkins set reported_balance_paise=p_balance_paise
      where departure=p_departure and code=p_code;
    reported := p_balance_paise;
  end if;
  return result || jsonb_build_object('balanceMethod',case when coalesce(override_amount,reported)>0 then method end,'paidPaise',paid,'balancePaise',coalesce(override_amount,reported),
    'balanceLocked',override_amount is not null);
end $$;
revoke all on function public.pickup_group_checkin(text,uuid,boolean,text,text,integer,uuid,text[],text[],integer,integer,text,boolean) from public;
grant execute on function public.pickup_group_checkin(text,uuid,boolean,text,text,integer,uuid,text[],text[],integer,integer,text,boolean) to anon,authenticated;

do $$
declare
  original text := pg_get_functiondef('public.pickup_read_captain_list(text,text)'::regprocedure);
  updated text;
begin
  updated := replace(original,$a$'balancePaise',c.captain_balance_paise,$a$,
    $b$'balanceMethod',case when coalesce(c.captain_balance_paise,c.reported_balance_paise)>0 then c.balance_method end,'paidPaise',c.reported_paid_paise,'balancePaise',coalesce(c.captain_balance_paise,c.reported_balance_paise),'balanceLocked',c.captain_balance_paise is not null,$b$);
  if updated=original then raise exception 'Unexpected list function'; end if;
  execute updated;
end $$;
-- Only the validated wrapper can call these helpers after the new form is live.
revoke execute on function public.pickup_party_checkin_with_gender(text,uuid,boolean,text,text,integer,uuid,text[],text[]),
 public.pickup_party_checkin(text,uuid,boolean,text,text,integer,uuid,text[]),
 public.pickup_shared_checkin(text,uuid,text,text,integer,uuid),
 public.pickup_submission(text,uuid,text,text,integer,uuid) from public,anon,authenticated;
