-- Apply after checkout-lead-outcomes.sql. Staff conversions never enqueue alerts.
alter table public.checkout_leads add column converted_booking uuid unique references public.bookings(id),
 add column converted_by uuid, add column converted_at timestamptz;

create function public.twt_convert_lead(p_id uuid,p_revision integer,p_amount numeric,p_method text,p_reference text,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare l public.checkout_leads; b public.bookings; d jsonb; total numeric; ref text:=nullif(trim(p_reference),''); details jsonb;
begin
 if auth.uid() is null or (auth.jwt()->'app_metadata'->>'trip_manager_admin') is distinct from 'true' then raise insufficient_privilege; end if;
 select * into l from public.checkout_leads where lead_id=p_id for update;
 if not found then raise exception 'review_conflict'; end if;
 if l.converted_booking is not null then
  select * into strict b from public.bookings where id=l.converted_booking;
  return jsonb_build_object('reference',b.booking_reference,'created',false);
 end if;
 if l.revision is distinct from p_revision then raise exception 'review_conflict'; end if;
 d:=l.payload;
 total:=(d->>'subtotal')::numeric-(d->>'discount_amount')::numeric;
 if total is null or total is distinct from (d->>'total_amount')::numeric or p_amount is null or p_amount<=0 or p_amount>total or p_amount<>round(p_amount,2)
 or p_method is null or p_method not in ('UPI','Cash','Bank transfer') or (p_method<>'Cash' and ref is null)
 or ref !~ '^[a-zA-Z0-9/-]{1,64}$' or length(p_note)>500 then raise exception 'invalid_payment'; end if;
 -- Serialize against checkout writes as well as concurrent staff submissions.
 lock table public.bookings in share row exclusive mode;
 if exists(select 1 from public.bookings x where
 (x.trip_id=d->>'trip_id' and x.departure_date=(d->>'departure_date')::date
 and right(regexp_replace(x.phone,'[^0-9]','','g'),10)=right(regexp_replace(d->>'phone','[^0-9]','','g'),10)
 and x.booking_status not in ('cancelled','rejected') and (x.participant_names=array(select jsonb_array_elements_text(d->'participant_names')) or x.email=d->>'email'))
 or (ref is not null and (lower(x.payment_reference)=lower(ref) or lower(substring(x.special_requests from '^\[TWT_PAYMENT:[^\n]*"transactionId"\s*:\s*"([^"]+)"'))=lower(ref)))) then
 return jsonb_build_object('duplicate',true); end if;
 details:=coalesce(nullif(d->'traveller_details','null'),(select jsonb_agg(jsonb_build_object('name',n,'age','','pickup','','phone','','email','')) from jsonb_array_elements_text(d->'participant_names') n),'[]');
 insert into public.bookings(idempotency_key,trip_id,trip_name,departure_date,departure_label,full_name,email,phone,alternate_phone,participant_names,traveller_details,special_requests,travellers,price_per_person,subtotal,discount_amount,coupon_code,request_hash,
 booking_status,payment_status,amount_paid,payment_reference,payment_review_status,payment_review_note,payment_reviewed_at,payment_reviewed_by,telegram_status,email_status)
 values(gen_random_uuid(),d->>'trip_id',d->>'trip_name',(d->>'departure_date')::date,d->>'departure_label',d->>'full_name',d->>'email',d->>'phone',nullif(d->>'alternate_phone',''),
 array(select jsonb_array_elements_text(d->'participant_names')),details,
 '[TWT_PAYMENT:'||jsonb_build_object('mode','manual','type',case when p_amount=total then 'full' else 'advance' end,'amount',p_amount,'method',p_method,'transactionId',coalesce(ref,''),'balance',total-p_amount)::text||E']\n'||coalesce(d->>'special_requests',''),
 (d->>'travellers')::integer,(d->>'price_per_person')::numeric,(d->>'subtotal')::numeric,(d->>'discount_amount')::numeric,nullif(d->>'coupon_code',''),l.request_hash,
 'confirmed',case when p_amount=total then 'paid' else 'partially_paid' end,p_amount,ref,'verified',trim(coalesce(p_note,'')),now(),auth.uid(),'disabled','disabled') returning * into b;
 update public.checkout_leads set converted_booking=b.id,converted_by=auth.uid(),converted_at=now(),revision=revision+1 where lead_id=p_id;
 return jsonb_build_object('reference',b.booking_reference,'created',true);
end $$;
revoke all on function public.twt_convert_lead(uuid,integer,numeric,text,text,text) from public,anon;
grant execute on function public.twt_convert_lead(uuid,integer,numeric,text,text,text) to authenticated;
create or replace function public.twt_checkout_leads(p_before timestamptz default null, p_cursor uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or (auth.jwt()->'app_metadata'->>'trip_manager_admin') is distinct from 'true' then raise insufficient_privilege; end if;
 return (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc,r.lead_id desc),'[]') from (
 select l.lead_id,l.created_at,case when l.converted_booking is null then l.follow_up else 'Converted' end follow_up,l.converted_at,l.staff_note,l.revision,l.telegram_status,
 l.payload->>'trip_name' trip_name,l.payload->>'departure_label' departure_label,l.payload->>'departure_date' departure_date,
 l.payload->>'full_name' full_name,l.payload->>'email' email,l.payload->>'phone' phone,l.payload->>'alternate_phone' alternate_phone,
 l.payload->>'special_requests' special_requests,l.payload->>'coupon_code' coupon_code,l.payload->>'total_amount' total_amount,
 l.payload->'travellers' travellers,coalesce(l.payload->'traveller_details',(select jsonb_agg(jsonb_build_object('name',n)) from jsonb_array_elements_text(l.payload->'participant_names') n)) traveller_details,
 b.booking_reference,b.payment_review_status
 from public.checkout_leads l left join lateral (
   select x.booking_reference,x.payment_review_status from public.bookings x
   where x.id=l.converted_booking or (l.converted_booking is null and x.trip_id=l.payload->>'trip_id' and x.departure_label=l.payload->>'departure_label'
    and x.email=l.payload->>'email' and x.phone=l.payload->>'phone'
    and x.traveller_details=l.payload->'traveller_details' and x.total_amount=(l.payload->>'total_amount')::numeric
    and x.created_at>=l.created_at and x.created_at<l.created_at+interval '24 hours'
    and left(x.special_requests,13)='[TWT_PAYMENT:')
   order by x.created_at desc limit 1
 ) b on true
 where p_before is null or (l.created_at,l.lead_id)<(p_before,p_cursor)
 order by l.created_at desc,l.lead_id desc limit 100
 ) r);
end $$;

create or replace function public.twt_follow_up_lead(p_id uuid,p_status text,p_note text,p_revision integer)
returns integer language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or (auth.jwt()->'app_metadata'->>'trip_manager_admin') is distinct from 'true' then raise insufficient_privilege; end if;
 update public.checkout_leads set follow_up=p_status,staff_note=trim(p_note),revision=revision+1 where lead_id=p_id and converted_booking is null and revision=p_revision;
 if not found then return -1; end if;
 return p_revision+1;
end $$;
revoke all on function public.twt_checkout_leads(timestamptz,uuid),public.twt_follow_up_lead(uuid,text,text,integer) from public,anon;
grant execute on function public.twt_checkout_leads(timestamptz,uuid),public.twt_follow_up_lead(uuid,text,text,integer) to authenticated;

CREATE OR REPLACE FUNCTION public.twt_business_report(p_start date, p_end date, p_trip text DEFAULT ''::text, p_device text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 case when payment_review_status='verified' then case when payment_status in ('paid','partially_paid') then amount_paid else total_amount end else 0 end as amount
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

 if p_trip='' and p_device='' then
 result:= result || jsonb_build_object('scheduled',(select jsonb_agg(to_jsonb(s) order by last_date desc)
 from (select distinct on (period_type) * from twt_reports.periods order by period_type,first_date desc) s));
 end if;
 return result;

end $function$
;
