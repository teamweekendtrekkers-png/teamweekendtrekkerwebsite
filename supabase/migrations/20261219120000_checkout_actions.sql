-- Extend the two existing fixed action lists without changing permissions or payloads.
do $$
declare
  tracker text := pg_get_functiondef('public.twt_track_journey_v2(uuid,text,text,jsonb,text,text,text)'::regprocedure);
  report text := pg_get_functiondef('public.twt_journey_report(date,date,text,text)'::regprocedure);
  anchor text := '''inclusions_opened''';
  expanded text := anchor || ',''form_started'',''pickup_selected'',''companion_started'',''companion_complete'',''contact_error'',''age_error'',''pickup_error'',''companion_error'',''coupon_failed'',''form_under_1m'',''form_1_3m'',''form_over_3m'',''upi_opened'',''payment_return'',''payment_left''';
begin
  if position(anchor in tracker)=0 or position(anchor in report)=0 then
    raise exception 'Unexpected journey action lists';
  end if;
  if position('form_started' in tracker)=0 then execute replace(tracker,anchor,expanded); end if;
  if position('form_started' in report)=0 then execute replace(report,anchor,expanded); end if;
end $$;
