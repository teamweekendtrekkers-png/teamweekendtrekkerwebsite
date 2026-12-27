-- Run on a test database with at least two unconverted leads. Always rolls back.
begin;
set local role authenticated;
do $$begin perform public.twt_convert_lead(gen_random_uuid(),0,1,'Cash','','');raise exception 'non-admin accepted';exception when insufficient_privilege then null;end$$;
set local role authenticated; set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000123","app_metadata":{"trip_manager_admin":true}}';
do $$
declare a uuid; b uuid; v int; ref text;
begin
 select (r->>'lead_id')::uuid,(r->>'revision')::int into strict a,v from jsonb_array_elements(public.twt_checkout_leads()) r where r->>'booking_reference' is null and (r->>'total_amount')::numeric>1 limit 1;
 select (r->>'lead_id')::uuid into strict b from jsonb_array_elements(public.twt_checkout_leads()) r where (r->>'lead_id')::uuid<>a and (r->>'revision')::int=0 limit 1;
 begin perform public.twt_convert_lead(a,v,1,'UPI','','');raise exception 'missing ref';exception when raise_exception then if sqlerrm<>'invalid_payment' then raise;end if;end;
 begin perform public.twt_convert_lead(a,v,999999999,'Cash','','');raise exception 'overpayment';exception when raise_exception then if sqlerrm<>'invalid_payment' then raise;end if;end;
 begin perform public.twt_convert_lead(a,v-1,1,'Cash','','');raise exception 'stale';exception when raise_exception then if sqlerrm<>'review_conflict' then raise;end if;end;
 ref:=public.twt_convert_lead(a,v,1,'Bank transfer','TEST001122','test')->>'reference';
 if ref is null or public.twt_convert_lead(b,0,1,'UPI','test001122','')->>'duplicate' is distinct from 'true' then raise exception 'transaction reuse';end if;
end$$;
select sum((t->>'verified_inr')::numeric) verified from jsonb_array_elements(public.twt_business_report((now() at time zone 'Asia/Kolkata')::date,(now() at time zone 'Asia/Kolkata')::date)->'bookings') t where t->>'kind'='Period' and t->>'label'='Selected';
reset role;
do $$begin
 if not exists(select from public.bookings b join public.checkout_leads l on b.id=l.converted_booking where payment_reference='TEST001122' and booking_status='confirmed' and payment_status='partially_paid' and payment_review_status='verified' and amount_paid=1 and payment_reviewed_by=l.converted_by and payment_reviewed_at=l.converted_at and email_status='disabled' and b.telegram_status='disabled') then raise exception 'booking mismatch'; end if;
end$$;
rollback;
