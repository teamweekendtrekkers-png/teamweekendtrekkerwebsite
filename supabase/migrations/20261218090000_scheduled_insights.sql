create schema if not exists twt_reports;
revoke all on schema twt_reports from public,anon,authenticated;
create table if not exists twt_reports.periods (
 period_type text not null, first_date date not null, last_date date not null,
 sessions bigint not null, bookings bigint not null, verified_inr numeric not null,
 previous_sessions bigint not null, primary key(period_type,first_date)
);
revoke all on twt_reports.periods from public,anon,authenticated;
create or replace function twt_reports.update_periods() returns void
language plpgsql security definer set search_path='' as $$
declare
 today date := (now() at time zone 'Asia/Kolkata')::date;
 cutoff date;
 start_day date;
 k text;
begin
 foreach k in array array['day','week','month'] loop
  cutoff:=date_trunc(k,today::timestamp)::date;
  start_day:=(cutoff - ('1 '||k)::interval)::date;
  insert into twt_reports.periods
  select k,start_day,cutoff-1,e.current_sessions,b.n,b.amount,e.previous_sessions
  from (select count(distinct session_id) filter(where occurred_at>=start_day::timestamp at time zone 'Asia/Kolkata') current_sessions,
   count(distinct session_id) filter(where occurred_at<start_day::timestamp at time zone 'Asia/Kolkata') previous_sessions
   from public.twt_journey_events where occurred_at>=(start_day-(cutoff-start_day))::timestamp at time zone 'Asia/Kolkata'
   and occurred_at<cutoff::timestamp at time zone 'Asia/Kolkata') e
  cross join (select count(*) n,coalesce(sum(total_amount) filter(where payment_review_status='verified'),0) amount
   from public.bookings where created_at>=start_day::timestamp at time zone 'Asia/Kolkata' and created_at<cutoff::timestamp at time zone 'Asia/Kolkata'
   and booking_status not in ('cancelled','rejected') and payment_review_status is distinct from 'rejected') b
  on conflict(period_type,first_date) do update set sessions=excluded.sessions, bookings=excluded.bookings,verified_inr=excluded.verified_inr,previous_sessions=excluded.previous_sessions;
 end loop;
end $$;
revoke all on function twt_reports.update_periods() from public,anon,authenticated;
select twt_reports.update_periods();
select cron.schedule('twt-period-insights','45 18 * * *','select twt_reports.update_periods()');
do $$
declare
 f text:=pg_get_functiondef('public.twt_business_report(date,date,text,text)'::regprocedure);
begin
 if position('return result;' in f)=0 then raise exception 'Unexpected report definition'; end if;
 execute replace(f,'return result;', $new$
 if p_trip='' and p_device='' then
 result:= result || jsonb_build_object('scheduled',(select jsonb_agg(to_jsonb(s) order by last_date desc)
 from (select distinct on (period_type) * from twt_reports.periods order by period_type,first_date desc) s));
 end if;
 return result;
 $new$);
end $$;