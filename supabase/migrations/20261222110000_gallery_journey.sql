-- Extend the existing consent-based tracker and the administrator-only report.
do $migration$
declare
 tracker text := pg_get_functiondef('public.twt_track_journey_v2(uuid,text,text,jsonb,text,text,text)'::regprocedure);
 report text := pg_get_functiondef('public.twt_journey_report(date,date,text,text)'::regprocedure);
 anchor text := '''inclusions_opened''';
 expanded text := anchor || ',''layout_classic'',''layout_cinematic'',''film_play'',''film_pause'',''film_25'',''film_50'',''film_75'',''film_complete'',''film_fullscreen''';
 conversion text := $fragment$
 'layout_conversion', coalesce((
   select jsonb_object_agg(cohort,jsonb_build_object('views',views,'checkout',checkout,'submitted',submitted)) from (
     select cohort,count(*) as views,count(*) filter(where checkout_at>=seen_at) as checkout,
            count(*) filter(where submitted_at>=seen_at) as submitted
     from (
       select session_id,trip_id,event_name as cohort,min(occurred_at) as seen_at
       from filtered where trip_id is not null and event_name in ('layout_classic','layout_cinematic','film_play')
       group by session_id,trip_id,event_name
     ) exposures left join (
       select session_id,trip_id,max(occurred_at) filter(where event_name='checkout_open') as checkout_at,
              max(occurred_at) filter(where event_name in ('payment_submitted','booking_requested')) as submitted_at
       from filtered where event_name in ('checkout_open','payment_submitted','booking_requested')
       group by session_id,trip_id
     ) outcomes using(session_id,trip_id)
     group by cohort
   ) grouped
 ), '{}'::jsonb),
 'booking_intent',$fragment$;
begin
 if position(anchor in tracker)=0 or position(anchor in report)=0 or position('''booking_intent'',' in report)=0 then
   raise exception 'Journey definitions differ from the expected version';
 end if;
 if position(expanded in tracker)=0 then execute replace(tracker,anchor,expanded); end if;
 if position('''layout_conversion''' in report)=0 then
   execute replace(replace(report,anchor,expanded),'''booking_intent'',',conversion);
 end if;
end;
$migration$;