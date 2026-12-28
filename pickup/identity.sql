alter table public.pickup_departures add column allow_id_upload boolean not null default false;
-- Dedicated Pickup project only. Images never enter the roster or public storage.
create extension if not exists pg_cron;
create schema if not exists pickup_private;
revoke all on schema pickup_private from public,anon,authenticated;
create table pickup_private.documents(
 party uuid references public.pickup_checkins(boarding_id) on delete cascade,
 pos integer check(pos between 0 and 49),
 photo bytea not null check(octet_length(photo) between 32 and 512000 and substring(photo,1,3)=decode('ffd8ff','hex') and substring(photo,octet_length(photo)-1)=decode('ffd9','hex')),
 primary key(party,pos));
alter table pickup_private.documents enable row level security;
revoke all on pickup_private.documents from public,anon,authenticated;

create function pickup_private.reset_ids() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (old.lead_name,old.passenger_names,old.party_size,old.phone,old.departure,old.code) is distinct from
 (new.lead_name,new.passenger_names,new.party_size,new.phone,new.departure,new.code) or new.stop is null then
 delete from pickup_private.documents where party=old.boarding_id;
 end if;
 return new;
end $$;
create trigger reset_traveller_ids after update on public.pickup_checkins for each row execute function pickup_private.reset_ids();

create function public.pickup_identity(p_departure text,p_code uuid,p_pos int default null,p_image text default null,p_person text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.pickup_checkins;
begin
 select x.* into c from public.pickup_checkins x join public.pickup_departures d on d.slug=x.departure
 where x.departure=p_departure and x.code=p_code and x.updated_at is not null and x.stop is not null and d.open and d.allow_id_upload
 and d.departure_date+30>(now() at time zone 'Asia/Kolkata')::date for update of x;
 if not found then return null;end if;
 if p_pos is not null then
 if p_pos<0 or p_pos>=c.party_size or p_person is distinct from (case when p_pos=0 then c.lead_name else c.passenger_names[p_pos] end)
 or length(p_image)>683000 then return null; end if;
 if p_image is null then delete from pickup_private.documents where party=c.boarding_id and pos=p_pos;
 else
 insert into pickup_private.documents values(c.boarding_id,p_pos,decode(p_image,'base64'))
 on conflict(party,pos) do update set photo=excluded.photo;
 end if;
 end if;
 return (select coalesce(jsonb_agg(pos),'[]') from pickup_private.documents where party=c.boarding_id);
end $$;

create function public.pickup_view_identity(p_party uuid,p_pos int,p_person text,p_username text default null,p_password text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare manifest jsonb;
begin
 if auth.uid() is null or (auth.jwt()->'app_metadata'->>'pickup_captain') is distinct from 'true' then
 if p_username is null or p_password is null then return null;end if;
 manifest:=public.pickup_read_captain_list(p_username,p_password);
 if not exists(select from jsonb_array_elements(manifest->'stops') s cross join lateral jsonb_array_elements(s->'parties') p where p->>'boardingId'=p_party::text) then return null;end if;
 end if;
 return (select jsonb_build_object('image',replace(encode(i.photo,'base64'),E'\n',''))
 from pickup_private.documents i join public.pickup_checkins c on c.boarding_id=i.party join public.pickup_departures d on d.slug=c.departure
 where i.party=p_party and i.pos=p_pos and c.stop is not null and c.updated_at is not null
 and p_person=case when i.pos=0 then c.lead_name else c.passenger_names[i.pos] end
 and d.departure_date+30>(now() at time zone 'Asia/Kolkata')::date);
end $$;
revoke all on function public.pickup_identity(text,uuid,int,text,text),public.pickup_view_identity(uuid,int,text,text,text) from public;
grant execute on function public.pickup_identity(text,uuid,int,text,text),public.pickup_view_identity(uuid,int,text,text,text) to anon,authenticated;
select cron.schedule('pickup-expire-identities','30 18 * * *',$job$
 delete from pickup_private.documents i using public.pickup_checkins c,public.pickup_departures d
 where i.party=c.boarding_id and c.departure=d.slug and d.departure_date+30<=(now() at time zone 'Asia/Kolkata')::date
$job$);
