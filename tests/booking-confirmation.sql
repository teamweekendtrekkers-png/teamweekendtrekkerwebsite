begin;
do $$
declare b public.bookings; l uuid; mail jsonb; data text; d date:=make_date(extract(year from now())::int+1,12,30);
begin
 begin perform public.twt_confirmation_email('pause'); raise exception 'unauthorized'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'app_metadata',jsonb_build_object('trip_manager_admin',true))::text,true);
 perform public.twt_confirmation_email('enable');
 insert into public.bookings(idempotency_key,trip_id,trip_name,departure_date,departure_label,full_name,email,phone,travellers,price_per_person,subtotal,special_requests,request_hash)
 values(gen_random_uuid(),'qa-test','QA, Beach',d,'Dec 30-Jan 2, '||(extract(year from d)+1),'QA Test','test@example.invalid','9000000000',1,6000,6000,E'[TWT_PAYMENT:{"amount":3000,"mode":"direct"}]\n',repeat('a',64)) returning * into b;
 if exists(select from twt_mail.outbox where booking=b.id) then raise exception 'early send'; end if;
 perform public.twt_confirm_review(b.id,'verified','',null);
 select * into b from public.bookings where id=b.id;
 perform public.twt_confirm_review(b.id,'verified','',b.payment_reviewed_at);
 mail:=twt_mail.payload(b,'bookings@teamweekendtrekkers.com');
 data:=convert_from(decode(mail#>>'{attachments,0,content}','base64'),'UTF8');
 if position('DTEND;VALUE=DATE:'||to_char(d+4,'YYYYMMDD') in data)=0 or (public.twt_confirmation_email('status',b.id)->>'state') is distinct from 'queued' or b.amount_paid<>3000 then raise exception 'direct failed'; end if;
 update public.bookings set booking_status='cancelled' where id=b.id;
 if (select state from twt_mail.outbox where booking=b.id)<>'stopped' then raise exception 'stop'; end if;
 insert into public.checkout_leads(idempotency_key,request_hash,payload) values(gen_random_uuid(),repeat('b',64),to_jsonb(b)||'{"trip_id":"qa-other","participant_names":["QA"],"traveller_details":[]}'::jsonb) returning lead_id into l;
 perform public.twt_convert_lead(l,0,6000,'Cash','','');
 if not exists(select from public.checkout_leads c join twt_mail.outbox o on c.converted_booking=o.booking where c.lead_id=l and o.state='queued') then raise exception 'conversion failed'; end if;
 perform public.twt_confirmation_email('pause');
 if (public.twt_confirmation_email('status')->>'enabled')::boolean then raise exception 'pause'; end if;
end $$;
select 'passed' result;
rollback;
