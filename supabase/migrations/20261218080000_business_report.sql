-- Only fixed event names. No URLs, raw prices or cross-session IDs.
do $$
declare
 tracker text := pg_get_functiondef('public.twt_track_journey_v2(uuid,text,text,jsonb,text,text,text)'::regprocedure);
 anchor text := '''link_unmatched''';
begin
 if position(anchor in tracker)=0 then raise exception 'Unexpected journey schema'; end if;
 if position('active_15s' in tracker)=0 then
 execute replace(tracker,anchor,anchor || ',''active_15s'',''active_60s'',''active_180s'',''depth_50'',''depth_90'',''visit_new'',''visit_return'',''load_fast'',''load_medium'',''load_slow'',''price_under5k'',''price_5to10k'',''price_10kplus''');
 end if;
end $$;

create or replace function public.twt_business_report(p_start date,p_end date,p_trip text default '',p_device text default '')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 today date := (now() at time zone 'Asia/Kolkata')::date;
 first_day date := p_start-(p_end-p_start+1);
 result jsonb;
begin
 if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'trip_manager_admin','')<>'true' then
 raise insufficient_privilege using message='Booking administrator access required'; end if;
 if p_start is null or p_end is null or p_start>p_end or p_end-p_start>89 or p_end>today or p_start<today-90 then raise exception 'Invalid period'; end if;
 with b as (
 select trip_id,created_at at time zone 'Asia/Kolkata' as stamp,travellers,
 case when payment_review_status='verified' then total_amount else 0 end as amount
 from public.bookings where created_at>=first_day::timestamp at time zone 'Asia/Kolkata'
 and created_at<(p_end+1)::timestamp at time zone 'Asia/Kolkata'
 and booking_status not in ('cancelled','rejected') and payment_review_status is distinct from 'rejected'
 and (p_trip='' or trip_id=p_trip)
 ), totals as (
 select kind,label,count(*) bookings,sum(travellers) travellers,sum(amount) verified_inr
 from b cross join lateral (values ('Period',case when stamp::date<p_start then 'Previous' else 'Selected' end),
 ('Daily',to_char(stamp,'YYYY-MM-DD')),('Weekly',to_char(stamp,'IYYY-"W"IW')),('Monthly',to_char(stamp,'YYYY-MM')),
 ('Booking hour',to_char(stamp,'HH24:00')),('Weekday',to_char(stamp,'ID Dy')),('Trip value',trip_id)) v(kind,label)
 where stamp::date>=p_start or kind='Period' group by kind,label
 ), e as (
 select session_id,trip_id,occurred_at,event_name,device,source,occurred_at>=p_start::timestamp at time zone 'Asia/Kolkata' as recent
 from public.twt_journey_events where occurred_at>=first_day::timestamp at time zone 'Asia/Kolkata'
 and occurred_at<(p_end+1)::timestamp at time zone 'Asia/Kolkata'
 and (p_trip='' or trip_id=p_trip) and (p_device='' or device=p_device)
 ), j as (
 select session_id,trip_id,device,source,min(occurred_at) started,
 min(occurred_at) filter(where event_name='trip_view') viewed,
 max(occurred_at) filter(where event_name in ('payment_submitted','booking_requested')) sent,
 max(event_name) filter(where event_name like 'load_%') speed,
 max(event_name) filter(where event_name like 'price_%') price,
 max(event_name) filter(where event_name like 'visit_%') visitor
 from e where recent and trip_id is not null group by session_id,trip_id,device,source
 ), rates as (
 select kind,label,count(*) journeys,count(*) filter(where sent>=viewed) submissions,
 round(100.0*count(*) filter(where sent>=viewed)/count(*),1) conversion_pct
 from j cross join lateral (values ('Trip conversion',trip_id),('Device',device),('Source',source),
 ('Load time',speed),('Price band',price),('Visits',visitor),('Trip by device',trip_id||' / '||device)) v(kind,label)
 where viewed is not null and label is not null group by kind,label
 ), paths as (
 select j.trip_id,j.device,j.started,string_agg(floor(extract(epoch from e.occurred_at-j.started))::text||'s '||e.event_name,' → ' order by e.occurred_at,e.event_name) steps
 from (select * from j where viewed is not null order by started desc limit 40) j
 join e using(session_id,trip_id,device,source) where e.recent
 group by j.session_id,j.trip_id,j.device,j.started
 )
 select jsonb_build_object('bookings',coalesce((select jsonb_agg(t order by kind,label) from totals t),'[]'),
 'conversion',coalesce((select jsonb_agg(r order by kind,journeys desc,label) from rates r),'[]'),
 'timelines',coalesce((select jsonb_agg(jsonb_build_object('trip',trip_id,'device',device,'steps',steps) order by started desc) from paths),'[]'),
 'current',count(distinct session_id) filter(where recent),'previous',count(distinct session_id) filter(where not recent))
 into result from e;
 return result;
end $$;
revoke all on function public.twt_business_report(date,date,text,text) from public,anon;
grant execute on function public.twt_business_report(date,date,text,text) to authenticated;
