alter table public.pickup_departures
 add column ack_enabled boolean not null default false,
 add column ack_points text[] not null default '{}',
 add column ack_version integer not null default 1,
 add constraint ack_valid check (cardinality(ack_points)<=30 and (not ack_enabled or cardinality(ack_points)>0));
create schema if not exists pickup_internal;
create function pickup_internal.validate_points() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select from unnest(new.ack_points) p where p is null or length(btrim(p)) not between 1 and 600) then raise exception 'Invalid point'; end if;
 if tg_op='UPDATE' then new.ack_version:=old.ack_version+case when old.ack_points is distinct from new.ack_points then 1 else 0 end; end if;
 return new;
end $$;
create trigger pickup_terms before insert or update on public.pickup_departures for each row execute function pickup_internal.validate_points();
create table public.pickup_acknowledgements(
 id uuid primary key default gen_random_uuid(), departure text not null references public.pickup_departures(slug),
 version int not null, name text not null, phone text not null, points text[] not null,
 final_statement text not null default 'I confirm that I have read and understood all the terms and conditions above. I am joining this trip voluntarily because I am comfortable with the travel arrangements and expectations described here.', confirmations boolean[] not null, accepted_at timestamptz not null default now()
);
create unique index pickup_ack_once on public.pickup_acknowledgements(departure,version,phone,lower(name));
alter table public.pickup_acknowledgements enable row level security;
revoke all on public.pickup_acknowledgements from anon,authenticated,public;
grant select on public.pickup_acknowledgements to authenticated;
create policy read_ack on public.pickup_acknowledgements for select to authenticated
 using ((auth.jwt()->'app_metadata'->>'pickup_captain')='true');
create function pickup_internal.phone_key(p text) returns text language sql immutable set search_path='' as $$
 select regexp_replace(regexp_replace(p,'[^0-9]','','g'), '^(91|0)([0-9]{10})$','\2')
$$;
create function pickup_internal.record_ack(p_trip text,p_version integer,p_name text,p_phone text,p_checks boolean[],p_accept boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare d public.pickup_departures; n text:=regexp_replace(btrim(p_name),'\s+',' ','g'); ph text:=pickup_internal.phone_key(p_phone);
begin
 select * into d from public.pickup_departures where slug=p_trip and open and ack_enabled and ack_version=p_version for share;
 if not found or p_accept is not true or n is null or length(n) not between 1 and 100 or n !~ '[^[:space:]]'
 or p_phone is null or p_phone !~ '^[+0-9 ()-]{7,24}$' or length(ph) not between 7 and 15
 or p_checks is distinct from array_fill(true,array[cardinality(d.ack_points)]) then return false; end if;
 insert into public.pickup_acknowledgements(departure,version,name,phone,points,confirmations)
 values(d.slug,d.ack_version,n,ph,d.ack_points,p_checks) on conflict do nothing;
 return true;
end $$;
create function public.pickup_accept_terms(p_trip text,p_version integer,p_name text,p_phone text,p_checks boolean[],p_accept boolean)
returns boolean language sql security invoker set search_path='' as $$
 select pickup_internal.record_ack(p_trip,p_version,p_name,p_phone,p_checks,p_accept)
$$;
revoke all on function pickup_internal.record_ack(text,integer,text,text,boolean[],boolean) from public;
grant usage on schema pickup_internal to anon, authenticated;
grant execute on function pickup_internal.record_ack(text,integer,text,text,boolean[],boolean) to anon,authenticated;
grant execute on function public.pickup_accept_terms(text,integer,text,text,boolean[],boolean) to anon,authenticated;

-- Extend the existing password-checked captain result without exposing receipt data.
do $$
declare original text:=pg_get_functiondef('public.pickup_read_captain_list(text,text)'::regprocedure); updated text;
begin
 updated:=replace(original,$needle$'people',c.party_size$needle$,$fields$'people',c.party_size,
 'acknowledged',case when selected.ack_enabled then array(
 select exists(select from public.pickup_acknowledgements a
 where a.departure=c.departure and a.version=selected.ack_version and a.phone=pickup_internal.phone_key(c.phone)
 and lower(a.name)=lower(regexp_replace(btrim(case when i=0 then c.lead_name else c.passenger_names[i] end),'\s+',' ','g')))
 from generate_series(0,c.party_size-1) i order by i) end$fields$);
 if updated=original then raise exception 'Unexpected captain function'; end if;
 execute updated;
end $$;
notify pgrst,'reload schema';
