alter table public.pickup_checkins
  add column traveller_genders text[] not null default '{}',
  add constraint pickup_traveller_genders_allowed check (
    cardinality(traveller_genders) <= 50
    and traveller_genders <@ array['', 'woman', 'man', 'non-binary']::text[]
  );

create function public.pickup_party_checkin_with_gender(
  p_departure text, p_code uuid, p_legacy boolean default false,
  p_name text default null, p_phone text default null, p_people integer default null,
  p_stop uuid default null, p_passengers text[] default null, p_genders text[] default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
  genders text[];
begin
  if p_genders is not null and (
    p_name is null or p_people is null or p_people not between 1 and 50
    or cardinality(p_genders) <> p_people
    or not (p_genders <@ array['', 'woman', 'man', 'non-binary']::text[])
  ) then
    raise exception 'invalid_traveller_genders';
  end if;

  result := public.pickup_party_checkin(
    p_departure, p_code, p_legacy, p_name, p_phone, p_people, p_stop, p_passengers
  );
  if result is null or not (result ? 'people') then return result; end if;

  if p_genders is not null then
    update public.pickup_checkins c set traveller_genders = p_genders
    where c.departure = p_departure and c.code = p_code;
  end if;

  select c.traveller_genders into genders from public.pickup_checkins c
  where c.departure = p_departure and c.code = p_code;
  return result || jsonb_build_object(
    'genders', coalesce(genders[1:(result->>'people')::integer], '{}')
  );
end;
$$;
revoke all on function public.pickup_party_checkin_with_gender(text,uuid,boolean,text,text,integer,uuid,text[],text[]) from public,anon,authenticated;
grant execute on function public.pickup_party_checkin_with_gender(text,uuid,boolean,text,text,integer,uuid,text[],text[]) to anon,authenticated;
