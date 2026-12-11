-- Keep existing auth checks and event limits; expand only the allowed action names.
do $$
declare
  tracker text := pg_get_functiondef('public.twt_track_journey_v2(uuid,text,text,jsonb,text,text,text)'::regprocedure);
  report text := pg_get_functiondef('public.twt_journey_report(date,date,text,text)'::regprocedure);
  old_events text := '''dates_opened'',''checkout_clicked'',''whatsapp_clicked''';
  new_events text := old_events || ',''brochure_opened'',''brochure_download_clicked'',''brochure_share_clicked'',''brochure_share_handoff'',''itinerary_opened'',''pickup_opened'',''inclusions_opened''';
begin
  if position(old_events in tracker) = 0 or position(old_events in report) = 0 then
    raise exception 'Journey action allowlist did not match the expected schema';
  end if;
  execute replace(tracker, old_events, new_events);
  execute replace(report, old_events, new_events);
end;
$$;
