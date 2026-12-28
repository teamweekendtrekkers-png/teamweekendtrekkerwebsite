begin;
do $$ declare k uuid:=gen_random_uuid(); b uuid; s uuid; img text:=encode(decode('ffd8ff'||repeat('00',30)||'ffd9','hex'),'base64');begin
insert into public.pickup_departures(slug,title,departure_date,open) values('fixture-id-test','test',current_date,true);
insert into public.pickup_stops(departure,name,pickup_time) values('fixture-id-test','test','5') returning id into s;
insert into public.pickup_checkins(code,departure,booking_reference,lead_name,party_size,stop,updated_at)values(k,'fixture-id-test','test','test',1,s,now()) returning boarding_id into b;
if public.pickup_identity('fixture-id-test',k,0,img,'test') is not null then raise exception 'default';end if;
update public.pickup_departures set allow_id_upload=true where slug='fixture-id-test';
if public.pickup_identity('fixture-id-test',k,0,img,'test') is distinct from '[0]'::jsonb then raise exception 'upload';end if;
if public.pickup_view_identity(b,0,'test') is not null then raise exception 'public';end if;
perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000123","app_metadata":{"pickup_captain":true}}',true);
if public.pickup_view_identity(b,0,'test')->>'image' is distinct from img then raise exception 'organizer';end if;
update public.pickup_departures set departure_date=current_date-30 where slug='fixture-id-test';
if public.pickup_view_identity(b,0,'test') is not null then raise exception 'expiry';end if;
update public.pickup_checkins set lead_name='new' where code=k;
if exists(select from pickup_private.documents where party=b) then raise exception 'reset';end if;
end$$;rollback;
