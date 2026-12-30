do $test$
declare b public.bookings; d date:=make_date(extract(year from now())::int+1,12,30);
begin
 begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'app_metadata',jsonb_build_object('trip_manager_admin',true))::text,true);
 perform public.twt_confirmation_email('enable');
 insert into public.bookings(idempotency_key,trip_id,trip_name,departure_date,departure_label,full_name,email,phone,travellers,price_per_person,subtotal,special_requests,request_hash)
 values(gen_random_uuid(),'qa-test','QA, Beach',d,'Dec 30-Jan 2, '||(extract(year from d)+1),'QA Test','test@example.invalid','9000000000',1,6000,6000,E'[TWT_PAYMENT:{"amount":3000,"mode":"direct"}]\n',repeat('a',64)) returning * into b;
 if exists(select from twt_mail.outbox where booking=b.id) then raise exception 'early send'; end if;
 begin
 perform public.twt_verify_receipt(b.id,6001,'',null);
 raise exception 'accepted overpayment';
 exception when others then if sqlerrm<>'check payment amount' then raise; end if; end;
 perform public.twt_verify_receipt(b.id,2500,'',null);
 select * into strict b from public.bookings where id=b.id;
 if b.amount_paid is distinct from 2500 or b.payment_status<>'partially_paid' or (select count(*) from twt_mail.outbox where booking=b.id and state='queued')<>1 or
 (twt_mail.payload(b,'test@example.invalid')->>'text') not like '%2500%3500%' then raise exception 'receipt test failed'; end if;
 raise exception sqlstate 'Z9001' using message='rollback sample';
 exception when sqlstate 'Z9001' then null; end;
end $test$;
