-- Apply after checkout-leads.sql on the bookings project only.
alter table public.checkout_leads
  add column lead_id uuid not null default gen_random_uuid() unique,
  add column follow_up text not null default 'New' check (follow_up in ('New','Contacted','Follow up','Closed')),
  add column staff_note text not null default '' check (length(staff_note)<=1500),
  add column revision integer not null default 0;

create function public.twt_checkout_leads(p_before timestamptz default null, p_cursor uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or (auth.jwt()->'app_metadata'->>'trip_manager_admin') is distinct from 'true' then raise insufficient_privilege; end if;
 return (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc,r.lead_id desc),'[]') from (
 select l.lead_id,l.created_at,l.follow_up,l.staff_note,l.revision,l.telegram_status,
 l.payload->>'trip_name' trip_name,l.payload->>'departure_label' departure_label,l.payload->>'departure_date' departure_date,
 l.payload->>'full_name' full_name,l.payload->>'email' email,l.payload->>'phone' phone,l.payload->>'alternate_phone' alternate_phone,
 l.payload->>'special_requests' special_requests,l.payload->>'coupon_code' coupon_code,l.payload->>'total_amount' total_amount,
 l.payload->'travellers' travellers,l.payload->'traveller_details' traveller_details,
 b.booking_reference,b.payment_review_status
 from public.checkout_leads l left join lateral (
   select x.booking_reference,x.payment_review_status from public.bookings x
   where x.trip_id=l.payload->>'trip_id' and x.departure_label=l.payload->>'departure_label'
    and x.email=l.payload->>'email' and x.phone=l.payload->>'phone'
    and x.traveller_details=l.payload->'traveller_details' and x.total_amount=(l.payload->>'total_amount')::numeric
    and x.created_at>=l.created_at and x.created_at<l.created_at+interval '24 hours'
    and left(x.special_requests,13)='[TWT_PAYMENT:'
   order by x.created_at desc limit 1
 ) b on true
 where p_before is null or (l.created_at,l.lead_id)<(p_before,p_cursor)
 order by l.created_at desc,l.lead_id desc limit 100
 ) r);
end $$;

create function public.twt_follow_up_lead(p_id uuid,p_status text,p_note text,p_revision integer)
returns integer language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or (auth.jwt()->'app_metadata'->>'trip_manager_admin') is distinct from 'true' then raise insufficient_privilege; end if;
 update public.checkout_leads set follow_up=p_status,staff_note=trim(p_note),revision=revision+1 where lead_id=p_id and revision=p_revision;
 if not found then return -1; end if;
 return p_revision+1;
end $$;
revoke all on function public.twt_checkout_leads(timestamptz,uuid),public.twt_follow_up_lead(uuid,text,text,integer) from public,anon;
grant execute on function public.twt_checkout_leads(timestamptz,uuid),public.twt_follow_up_lead(uuid,text,text,integer) to authenticated;
