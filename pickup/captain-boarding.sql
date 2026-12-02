-- Run in the dedicated Pickup project after the captain access and party details scripts.
begin;
alter table public.pickup_checkins
  add column boarding_id uuid not null default gen_random_uuid() unique,
  add column boarded_count integer not null default 0 check (boarded_count between 0 and 50);

do $$
declare
  original text := pg_get_functiondef('public.pickup_read_captain_list(text,text)'::regprocedure);
  updated text;
begin
  updated := replace(original, $needle$'people',c.party_size$needle$,
    $fields$'boardingId',c.boarding_id,'boarded',least(c.boarded_count,c.party_size),'people',c.party_size$fields$);
  if original = updated then raise exception 'Unexpected captain list function'; end if;
  execute updated;
end; $$;

create function public.pickup_set_boarded_count(
  p_username text, p_password text, p_boarding_id uuid, p_boarded integer
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  manifest jsonb;
begin
  if p_boarding_id is null or p_boarded is null or p_boarded not between 0 and 50 then
    return false;
  end if;
  manifest := public.pickup_read_captain_list(p_username, p_password);
  if not exists (
    select 1 from jsonb_array_elements(manifest->'stops') s
    cross join lateral jsonb_array_elements(s->'parties') p
    where p->>'boardingId' = p_boarding_id::text
  ) then return false; end if;

  update public.pickup_checkins
  set boarded_count = p_boarded
  where boarding_id = p_boarding_id and p_boarded <= party_size
    and updated_at is not null and stop is not null;
  return found;
end; $$;

revoke all on function public.pickup_set_boarded_count(text,text,uuid,integer) from public,anon,authenticated;
grant execute on function public.pickup_set_boarded_count(text,text,uuid,integer) to anon,authenticated;
commit;
