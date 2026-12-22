-- Extend the existing consent-based tracker and the administrator-only report.
do $migration$
declare
 tracker text := pg_get_functiondef('public.twt_track_journey_v2(uuid,text,text,jsonb,text,text,text)'::regprocedure);
 report text := pg_get_functiondef('public.twt_journey_report(date,date,text,text)'::regprocedure);
 anchor text := '''film_fullscreen''';
 expanded text := anchor || ',''home_classic'',''home_explorer'',''home_banner'',''home_stories'',''home_trips'',''home_two'',''home_three'',''home_long'',''home_special'',''home_categories'',''home_videos'',''home_batches'',''home_search'',''home_half'',''home_end'',''home_card''';
 conversion text := $fragment$
 'home_conversion', coalesce((
   select jsonb_object_agg(cohort,jsonb_build_object('views',views,'checkout',checkout,'submitted',submitted)) from (
     select cohort,count(*) as views,count(*) filter(where checkout_at>=seen_at) as checkout,
            count(*) filter(where submitted_at>=seen_at) as submitted
     from (
       select session_id,event_name as cohort,min(occurred_at) as seen_at
       from e where event_name in ('home_classic','home_explorer') and (p_trip='' or session_id in (select session_id from filtered))
       group by session_id,event_name
     ) exposures left join (
       select session_id,max(occurred_at) filter(where event_name='checkout_open') as checkout_at,
              max(occurred_at) filter(where event_name in ('payment_submitted','booking_requested')) as submitted_at
       from filtered where event_name in ('checkout_open','payment_submitted','booking_requested')
       group by session_id
     ) outcomes using(session_id)
     group by cohort
   ) grouped
 ), '{}'::jsonb),
 'booking_intent',$fragment$;
begin
 if position(anchor in tracker)=0 or position(anchor in report)=0 or position('''booking_intent'',' in report)=0 then
   raise exception 'Journey definitions differ from the expected version';
 end if;
 if position(expanded in tracker)=0 then execute replace(tracker,anchor,expanded); end if;
 if position('''home_conversion''' in report)=0 then
   execute replace(replace(report,anchor,expanded),'''booking_intent'',',conversion);
 end if;
end;
$migration$;