-- Extend the existing anonymous event and aggregate report allowlists.
do $$
declare
  tracker text := pg_get_functiondef('public.twt_track_journey_v2(uuid,text,text,jsonb,text,text,text)'::regprocedure);
  report text := pg_get_functiondef('public.twt_journey_report(date,date,text,text)'::regprocedure);
  anchor text := '''brochure_share_handoff'',''itinerary_opened''';
  expanded text := anchor || ',''link_recovered'',''link_unmatched''';
begin
  if position(anchor in tracker) = 0 or position(anchor in report) = 0 then
    raise exception 'Journey action allowlist did not match expected schema';
  end if;
  if position(expanded in tracker) = 0 then
    execute replace(tracker, anchor, expanded);
  end if;
  if position(expanded in report) = 0 then
    execute replace(report, anchor, expanded);
  end if;
end;
$$;
