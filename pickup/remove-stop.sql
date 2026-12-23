create or replace function public.remove_pickup_stop(p_departure text, p_stop uuid, p_name text, p_time text)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if (auth.jwt()->'app_metadata'->>'pickup_captain') is distinct from 'true' then
    raise insufficient_privilege;
  end if;
  -- Serialize concurrent removals for this departure.
  perform 1 from public.pickup_departures where slug=p_departure for update;
  if not found then return 'changed'; end if;
  if not exists (select from public.pickup_stops where departure=p_departure and id<>p_stop)
    then return 'last'; end if;
  delete from public.pickup_stops where departure=p_departure and id=p_stop
    and name=p_name and pickup_time=p_time;
  if not found then return 'changed'; end if;
  return 'removed';
exception when foreign_key_violation then return 'assigned';
end;
$$;
revoke all on function public.remove_pickup_stop(text,uuid,text,text) from public, anon;
grant execute on function public.remove_pickup_stop(text,uuid,text,text) to authenticated;
