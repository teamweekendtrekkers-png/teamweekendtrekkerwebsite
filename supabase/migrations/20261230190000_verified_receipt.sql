-- Keep the customer report unchanged. Store bank-verified receipts separately.
create or replace function public.twt_verify_receipt(p_id uuid,p_amount numeric,p_note text,p_expected_at timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare b public.bookings;
begin
 if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'trip_manager_admin','') <> 'true' then
   raise insufficient_privilege using message='Booking administrator access required';
 end if;
 select * into strict b from public.bookings where id=p_id for update;
 if b.queue_folder<>'active' or b.booking_status in ('cancelled','rejected') or b.payment_status='refunded'
   or b.payment_review_status='verified' or b.departure_date < (now() at time zone 'Asia/Kolkata')::date then
   raise exception 'inactive or already verified booking';
 end if;
 if p_amount is null or p_amount<=0 or p_amount>b.total_amount or round(p_amount,2)<>p_amount then
   raise exception 'check payment amount';
 end if;
 perform public.twt_review_booking(p_id,'verified',p_note,p_expected_at);
 update public.bookings set booking_status='confirmed',amount_paid=p_amount,
   payment_status=case when p_amount=total_amount then 'paid' else 'partially_paid' end where id=p_id;
 return jsonb_build_object('saved',true);
end $$;
revoke all on function public.twt_verify_receipt from public,anon;
grant execute on function public.twt_verify_receipt to authenticated;

-- Preserve the existing admin checks, filters and pagination of both JSON reports.
do $$
declare original text; updated text;
begin
 original:=pg_get_functiondef('public.twt_booking_queue(text,integer,text,text,text)'::regprocedure);
 updated:=replace(original,'b.total_amount,b.special_requests','b.total_amount,b.amount_paid,b.special_requests');
 if original=updated then raise exception 'Unexpected booking queue definition'; end if;
 execute updated;
 original:=pg_get_functiondef('public.twt_list_bookings(text,integer)'::regprocedure);
 updated:=replace(original,'total_amount,special_requests','total_amount,amount_paid,special_requests');
 if original=updated then raise exception 'Unexpected booking list definition'; end if;
 execute updated;
end $$;
