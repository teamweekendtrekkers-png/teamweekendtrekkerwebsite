begin;
insert into public.pickup_departures(slug,title,departure_date) values ('test-remove-f3812','Test',current_date);
insert into public.pickup_stops(departure,name,pickup_time) values ('test-remove-f3812','A','8'),('test-remove-f3812','A','9');
insert into public.pickup_checkins(departure,booking_reference,stop) select departure,'demo',id from public.pickup_stops where departure='test-remove-f3812' and pickup_time='8';
set local role authenticated;
set local request.jwt.claims='{"app_metadata":{"pickup_captain":true}}';
do $$
declare a uuid; b uuid;
begin
select id into strict a from public.pickup_stops where departure='test-remove-f3812' and pickup_time='8';
select id into strict b from public.pickup_stops where departure='test-remove-f3812' and pickup_time='9';
assert public.remove_pickup_stop('test-remove-f3812',a,'A','8')='assigned';
assert public.remove_pickup_stop('test-remove-f3812',b,'A','8')='changed';
assert public.remove_pickup_stop('test-remove-f3812',b,'A','9')='removed';
assert public.remove_pickup_stop('test-remove-f3812',a,'A','8')='last';
assert not has_function_privilege('anon','public.remove_pickup_stop(text,uuid,text,text)','execute');
end $$;
rollback;
