-- After manual-lead-booking.sql. Preserve original outcomes and idempotency keys.
alter table public.checkout_leads
 add column folder text not null default 'Active' check(folder in ('Active','Duplicates','Deleted')),
 add column folder_changed_by uuid, add column folder_changed_at timestamptz,
 add constraint converted_leads_are_active check(converted_booking is null or folder='Active');

create function public.twt_move_lead(p_id uuid,p_revision integer,p_folder text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or (auth.jwt()->'app_metadata'->>'trip_manager_admin') is distinct from 'true' then raise insufficient_privilege; end if;
 update public.checkout_leads set folder=p_folder,folder_changed_by=auth.uid(),folder_changed_at=now(),revision=revision+1
 where lead_id=p_id and revision=p_revision and converted_booking is null and folder<>p_folder
 and (p_folder='Active' or (p_folder='Deleted' and folder<>'Deleted') or (p_folder='Duplicates' and folder='Active'));
 return found;
end $$;

CREATE OR REPLACE FUNCTION public.twt_leads_in_folder(p_folder text, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_cursor uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 where l.folder=p_folder and (p_before is null or (l.created_at,l.lead_id)<(p_before,p_cursor))
 order by l.created_at desc,l.lead_id desc limit 100
 ) r);
end $function$
;

create or replace function public.twt_checkout_leads(p_before timestamptz default null,p_cursor uuid default null)
returns jsonb language sql security invoker set search_path='' as $$
 select public.twt_leads_in_folder('Active',p_before,p_cursor);
$$;
revoke all on function public.twt_leads_in_folder(text,timestamptz,uuid),public.twt_move_lead(uuid,integer,text) from public,anon;
grant execute on function public.twt_leads_in_folder(text,timestamptz,uuid),public.twt_move_lead(uuid,integer,text) to authenticated;

CREATE OR REPLACE FUNCTION public.twt_follow_up_lead(p_id uuid, p_status text, p_note text, p_revision integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or (auth.jwt()->'app_metadata'->>'trip_manager_admin') is distinct from 'true' then raise insufficient_privilege; end if;
 update public.checkout_leads set follow_up=p_status,staff_note=trim(p_note),revision=revision+1 where lead_id=p_id and converted_booking is null and folder='Active' and revision=p_revision;
 if not found then return -1; end if;
 return p_revision+1;
end $function$
;

CREATE OR REPLACE FUNCTION public.twt_convert_lead(p_id uuid, p_revision integer, p_amount numeric, p_method text, p_reference text, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l public.checkout_leads; b public.bookings; d jsonb; total numeric; ref text:=nullif(trim(p_reference),''); details jsonb;
begin
 if auth.uid() is null or (auth.jwt()->'app_metadata'->>'trip_manager_admin') is distinct from 'true' then raise insufficient_privilege; end if;
 select * into l from public.checkout_leads where lead_id=p_id for update;
 if not found then raise exception 'review_conflict'; end if;
 if l.converted_booking is not null then
  select * into strict b from public.bookings where id=l.converted_booking;
  return jsonb_build_object('reference',b.booking_reference,'created',false);
 end if;
 if l.folder<>'Active' or l.revision is distinct from p_revision then raise exception 'review_conflict'; end if;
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
end $function$
;
