-- Runs on an isolated PostgreSQL database, never on production.
begin;
set local role anon;
select public.twt_track_journey('11111111-1111-4111-8111-111111111111','instagram','mobile','[{"id":"00000000-0000-4000-8000-000000000001","name":"site_visit","trip":null,"error":null},{"id":"00000000-0000-4000-8000-000000000002","name":"trip_view","trip":"theyyam","error":null},{"id":"00000000-0000-4000-8000-000000000003","name":"date_selected","trip":"theyyam","error":null},{"id":"00000000-0000-4000-8000-000000000004","name":"checkout_open","trip":"theyyam","error":null},{"id":"00000000-0000-4000-8000-000000000005","name":"payment_shown","trip":"theyyam","error":null},{"id":"00000000-0000-4000-8000-000000000006","name":"payment_submitted","trip":"theyyam","error":null}]');
select public.twt_track_journey('11111111-1111-4111-8111-111111111111','instagram','mobile','[{"id":"00000000-0000-4000-8000-000000000011","name":"search_no_results"},{"id":"00000000-0000-4000-8000-000000000012","name":"departure_searched","day":"2026-12-18"},{"id":"00000000-0000-4000-8000-000000000013","name":"trip_no_departure","trip":"theyyam"}]');
-- Idempotent duplicate; no extra rows.
select public.twt_track_journey('11111111-1111-4111-8111-111111111111','instagram','mobile','[{"id":"00000000-0000-4000-8000-000000000006","name":"payment_submitted","trip":"theyyam","error":null}]');
do $$begin
 begin perform * from public.twt_journey_events;raise exception 'anonymous raw read allowed';exception when insufficient_privilege then null;end;
 begin perform public.twt_journey_report(current_date,current_date);raise exception 'anonymous report allowed';exception when insufficient_privilege then null;end;
 begin perform public.twt_track_journey('11111111-1111-4111-8111-111111111111','instagram','mobile','[{"id":"00000000-0000-4000-8000-000000000007","name":"trip_view","email":"customer@example.com"}]');raise exception 'PII accepted';exception when raise_exception then if sqlerrm<>'invalid_analytics' then raise;end if;end;
end $$;
reset role;
select public.twt_track_journey('22222222-2222-4222-8222-222222222222','direct','desktop','[{"id":"00000000-0000-4000-8000-000000000008","name":"trip_view","trip":"theyyam"}]');
select public.twt_track_journey('33333333-3333-4333-8333-333333333333','google','desktop','[{"id":"00000000-0000-4000-8000-000000000009","name":"checkout_open","trip":"trip_1792519339566"},{"id":"00000000-0000-4000-8000-000000000010","name":"payment_shown","trip":"trip_1792519339566"}]');
insert into public.bookings(trip_id,special_requests,payment_review_status,payment_reviewed_at)values('theyyam','[TWT_PAYMENT:report','verified',now());
set local role authenticated;
do $$begin
 begin perform public.twt_journey_report(current_date,current_date);raise exception 'non-admin report allowed';exception when insufficient_privilege then null;end;
end $$;
select set_config('test.uid','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
select set_config('test.jwt','{"app_metadata":{"trip_manager_admin":true}}',true);
do $$declare r jsonb; d date:=(now() at time zone 'Asia/Kolkata')::date;begin
 r:=public.twt_journey_report(d,d);
 if (r->'funnel'->0->>'count')::int<>2 or (r->'funnel'->4->>'count')::int<>1 or (r->>'direct_checkout')::int<>1 then raise exception 'incorrect funnel: %',r;end if;
 if (r->'demand'->>'no_results')::int<>1 or (r->'demand'->>'no_departure')::int<>1
 or r->'searched_dates'->0->>'day'<>'2026-12-18'
 or (select sum((h->>'submissions')::int) from jsonb_array_elements(r->'hourly') h)<>1
 or (r->'trips'->0->>'dates')::int<>1 then raise exception 'incorrect extended report: %',r;end if;
 if (r->'review'->>'verified')::int<>1 then raise exception 'incorrect review: %',r;end if;
 if r::text like '%special_requests%' or r::text like '%email%' then raise exception 'private data in aggregate';end if;
 r:=public.twt_journey_report(d,d,'trip_1792519339566','');
 if (r->>'direct_checkout')::int<>1 then raise exception 'generated ID filter incorrect: %',r;end if;
 r:=public.twt_journey_report(d,d,'theyyam','desktop');
 if (r->'funnel'->0->>'count')::int<>1 or (r->'funnel'->4->>'count')::int<>0 or r->'review'<>'null'::jsonb then raise exception 'filters incorrect: %',r;end if;
 begin perform public.twt_journey_report(d-100,d);raise exception 'unbounded report allowed';exception when raise_exception then if sqlerrm<>'invalid_range' then raise;end if;end;
end $$;
reset role;
do $$begin if (select count(*) from public.twt_journey_events)<>12 then raise exception 'idempotency failed';end if;end $$;
insert into public.twt_journey_events(id,session_id,event_name,source,device,occurred_at)
values('00000000-0000-4000-8000-000000000020','99999999-9999-4999-8999-999999999999','site_visit','direct','desktop',now()-interval '91 days');
select public.twt_purge_journey();
select public.twt_track_journey('44444444-4444-4444-8444-444444444444','direct','desktop','[{"id":"00000000-0000-4000-8000-000000000021","name":"site_visit"}]');
do $$begin if not exists(select 1 from public.twt_journey_events where id='00000000-0000-4000-8000-000000000020') then raise exception 'Older journey was deleted';end if;end $$;

insert into public.bookings(booking_reference,trip_id,departure_date,created_at,special_requests,payment_review_status)
select 'new-' || n,'theyyam',current_date,now(),'', 'pending' from generate_series(1,55) n;
insert into public.bookings(booking_reference,trip_id,departure_date,created_at,special_requests,payment_review_status)
values ('old-pending','theyyam',current_date,now()-interval '2 days','[TWT_PAYMENT:report','pending');
set local role authenticated;
do $$ declare r jsonb; begin
 r:=public.twt_booking_queue('',0,'pending','theyyam',current_date::text);
 if (r->>'total')::int<>1 or r->'rows'->0->>'booking_reference'<>'old-pending' then
  raise exception 'Payment queue did not filter before pagination';
 end if;
end $$;
reset role;
update public.bookings set booking_status='confirmed' where booking_reference='old-pending';
do $$ begin
 if not exists(select 1 from public.bookings where booking_reference='old-pending' and confirmed_at is not null)
 then raise exception 'Booking transition did not record confirmed_at';end if;
end $$;
set local role anon;
select public.twt_track_journey_v2('55555555-5555-4555-8555-555555555555','direct','mobile',
 '[{"id":"00000000-0000-4000-8000-000000000091","name":"trip_view","trip":"device-example","availability":"bookable"},
   {"id":"00000000-0000-4000-8000-000000000092","name":"date_selected","trip":"device-example"},
   {"id":"00000000-0000-4000-8000-000000000093","name":"checkout_clicked","trip":"device-example"}]',
 'android','chrome','390-429');
reset role;
set local role authenticated;
do $$ declare report jsonb; begin
 report:=public.twt_journey_report((now() at time zone 'Asia/Kolkata')::date,
  (now() at time zone 'Asia/Kolkata')::date,'device-example','mobile');
 if report->'device_breakdown'->0->>'platform' is distinct from 'android'
 or report->'device_breakdown'->0->>'bookable_dates' is distinct from '1'
 or report->'booking_intent'->>'checkout_clicked' is distinct from '1'
 then raise exception 'Device and booking intent counts are incorrect'; end if;
end $$;
rollback;
