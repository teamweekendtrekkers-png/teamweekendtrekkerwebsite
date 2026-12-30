create schema if not exists twt_mail;
revoke all on schema twt_mail from public, anon, authenticated;
create extension if not exists http with schema extensions;
do $block$ declare f regprocedure; begin
 for f in select oid::regprocedure from pg_proc where pronamespace='extensions'::regnamespace and proname like 'http%' loop
 execute format('revoke execute on function %s from public, anon, authenticated',f);
 end loop;
end $block$;
create table twt_mail.settings(singleton boolean primary key default true check(singleton), enabled boolean not null default true);
insert into twt_mail.settings default values;
create table twt_mail.outbox(
 booking uuid primary key references public.bookings on delete cascade,
 token uuid not null default gen_random_uuid(), state text not null default 'queued',
 attempts int not null default 0, due timestamptz default now(), changed timestamptz default now(),
 result text, provider_id text);
create function twt_mail.capture() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.booking_status='confirmed' and new.payment_review_status='verified' and new.queue_folder='active'
 and new.payment_status in ('paid','partially_paid') and new.amount_paid>0 then
   if (tg_op='INSERT' or old.booking_status is distinct from 'confirmed' or old.payment_review_status is distinct from 'verified')
      and (select enabled from twt_mail.settings) then
     insert into twt_mail.outbox(booking) values(new.id) on conflict do nothing;
   end if;
 else
   update twt_mail.outbox set state='stopped',changed=now() where booking=new.id and state='queued';
 end if;
 return new;
end $$;
create trigger twt_queue_confirmation after insert or update of booking_status,payment_review_status,queue_folder,payment_status,amount_paid on public.bookings for each row execute function twt_mail.capture();

create function public.twt_confirm_review(p_id uuid,p_status text,p_note text,p_expected_at timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare b public.bookings; paid numeric;
begin
 if p_status is distinct from 'verified' then raise exception 'verification required'; end if;
 perform public.twt_review_booking(p_id,p_status,p_note,p_expected_at);
 select * into strict b from public.bookings where id=p_id;
 if b.queue_folder<>'active' or b.booking_status in ('cancelled','rejected') or b.payment_status='refunded' then raise exception 'inactive booking'; end if;
 paid:=((split_part(substr(b.special_requests,14),E']\n',1)::jsonb)->>'amount')::numeric;
 if paid is null or paid<=0 or paid>b.total_amount or round(paid,2)<>paid then raise exception 'check payment amount'; end if;
 update public.bookings set booking_status='confirmed',amount_paid=paid,
 payment_status=case when paid=total_amount then 'paid' else 'partially_paid' end where id=p_id;
 return jsonb_build_object('saved',true);
end $$;
revoke all on function public.twt_confirm_review from public,anon;
grant execute on function public.twt_confirm_review to authenticated;

create function twt_mail.payload(b public.bookings, sender text) returns jsonb language plpgsql set search_path='' as $$
declare
 first_day date:=b.departure_date;
 last_day date;
 parts text[];
 title text:=regexp_replace(b.trip_name,'[[:cntrl:]]',' ','g');
 body text; ics text; event_title text; folded text:=''; ch text; width int:=0;
begin
 parts:=regexp_match(b.departure_label,'[-–—]\s*([A-Za-z]+)?\s*([0-9]{1,2})(?:,?\s+([0-9]{4}))?\s*$');
 if parts is null then
   if b.departure_label !~ '^[A-Za-z]+ [0-9]{1,2}(,? [0-9]{4})?$' then raise exception 'check dates'; end if;
   last_day:=first_day;
 else
   select first_day+i into last_day from generate_series(0,30) i
   where extract(day from first_day+i)=parts[2]::int
   and (parts[1] is null or lower(to_char(first_day+i,'Mon'))=lower(left(parts[1],3)))
   order by i limit 1;
 end if;
 if last_day is null or first_day is null then raise exception 'check dates'; end if;
 event_title:=replace(replace(replace(title,chr(92),chr(92)||chr(92)),',',chr(92)||','),';',chr(92)||';');
 for ch in select regexp_split_to_table('SUMMARY:'||event_title,'') loop
   if width+octet_length(ch)>74 then folded:=folded||E'\r\n '; width:=1; end if;
   folded:=folded||ch; width:=width+octet_length(ch);
 end loop;
 ics:=array_to_string(array['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Team Weekend Trekkers//Trips//EN','METHOD:REQUEST','BEGIN:VEVENT',
 'UID:'||b.id||'@teamweekendtrekkers.com','DTSTAMP:'||to_char(coalesce(b.confirmed_at,b.created_at) at time zone 'UTC','YYYYMMDD"T"HH24MISS"Z"'),
 'DTSTART;VALUE=DATE:'||to_char(first_day,'YYYYMMDD'),'DTEND;VALUE=DATE:'||to_char(last_day+1,'YYYYMMDD'),
 'ORGANIZER:mailto:'||sender,'ATTENDEE;RSVP=TRUE:mailto:'||b.email,folded,'STATUS:CONFIRMED','TRANSP:OPAQUE',
 'URL:https://www.teamweekendtrekkers.com/my-booking.html','END:VEVENT','END:VCALENDAR',''],E'\r\n');
 body:=format(E'Hi %s,\n\nYour booking is confirmed!\n\n%s\n%s\nBooking ID: %s\nTravellers: %s\n%s\n\nTotal: ₹%s\nPaid: ₹%s\nBalance: ₹%s\n\nOpen invite.ics to add the trip to your calendar. Check your final pickup time before leaving.\n\nView your booking\nhttps://www.teamweekendtrekkers.com/my-booking.html\n\nTeam Weekend Trekkers',
 b.full_name,title,b.departure_label,b.booking_reference,b.travellers,
 coalesce((select string_agg(distinct x->>'pickup',', ') from jsonb_array_elements(b.traveller_details) x where x->>'pickup'<>'') ,'Pickup to be confirmed'),
 b.total_amount,b.amount_paid,b.total_amount-b.amount_paid);
 return jsonb_build_object('from','Team Weekend Trekkers <'||sender||'>','to',jsonb_build_array(b.email),'subject','Booking confirmed · '||title,'text',body,
 'attachments',jsonb_build_array(jsonb_build_object('filename','invite.ics','content_type','text/calendar; method=REQUEST; charset=UTF-8','content',replace(encode(convert_to(ics,'UTF8'),'base64'),E'\n',''))));
end $$;
create function twt_mail.config() returns jsonb language sql security definer set search_path='' as $$
 select jsonb_object_agg(name,decrypted_secret) from vault.decrypted_secrets where name in ('twt_resend_key','twt_sender')
$$;
create function public.twt_confirmation_email(p_action text,p_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg jsonb; b public.bookings; q twt_mail.outbox; preview text; ready boolean; eligible boolean:=false;
begin
 if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'trip_manager_admin','')<>'true' then raise insufficient_privilege; end if;
 cfg:=twt_mail.config();
 ready:=coalesce(length(cfg->>'twt_resend_key')>10 and (cfg->>'twt_sender') ~ '^[A-Za-z0-9._+-]+@([a-z0-9-]+\.)*teamweekendtrekkers\.com$',false);
 if p_action in ('enable','pause') then update twt_mail.settings set enabled=p_action='enable';
 elsif p_action not in ('status','send') then raise exception 'bad action'; end if;
 if p_id is not null then
 select * into strict b from public.bookings where id=p_id for update;
 eligible:=coalesce(b.queue_folder='active' and b.booking_status='confirmed' and b.payment_review_status='verified' and b.payment_status in ('paid','partially_paid') and b.amount_paid>0 and b.departure_date>=(now() at time zone 'Asia/Kolkata')::date and b.email ~ '^[^[:space:],;<>@]+@[^[:space:],;<>@]+\.[a-zA-Z]+$',false);
 if eligible then
 begin preview:=twt_mail.payload(b,coalesce(cfg->>'twt_sender','bookings@teamweekendtrekkers.com'))->>'text';
 exception when others then eligible:=false; preview:='Check the booking dates and traveller details.'; end;
 end if;
 if p_action='send' then
 if not ready or not eligible or not (select enabled from twt_mail.settings) then raise exception 'unavailable'; end if;
 insert into twt_mail.outbox(booking) values(p_id) on conflict(booking) do update set token=gen_random_uuid(),state='queued',attempts=0,due=now(),changed=now(),result=null,provider_id=null
 where twt_mail.outbox.state<>'queued' and twt_mail.outbox.changed<now()-interval '1 minute';
 end if;
 select * into q from twt_mail.outbox where booking=p_id;
 end if;
 return jsonb_build_object('enabled',(select enabled from twt_mail.settings),'ready',ready,'eligible',eligible,'preview',preview,'email',b.email,'state',q.state,'result',q.result,'changed',q.changed,
 'queued',(select count(*) from twt_mail.outbox where state='queued'),'failed',(select count(*) from twt_mail.outbox where state='failed'));
end $$;
revoke all on function public.twt_confirmation_email from public,anon;
grant execute on function public.twt_confirmation_email to authenticated;

create function twt_mail.dispatch() returns void language plpgsql security definer set search_path='' as $$
declare cfg jsonb; q twt_mail.outbox; b public.bookings; response extensions.http_response; code int; payload jsonb;
begin
 if not (select enabled from twt_mail.settings) or not exists(select from twt_mail.outbox where state='queued' and due<=now()) then return; end if;
 cfg:=twt_mail.config();
 if coalesce(length(cfg->>'twt_resend_key'),0)<11 or coalesce(cfg->>'twt_sender','') !~ '^[A-Za-z0-9._+-]+@([a-z0-9-]+\.)*teamweekendtrekkers\.com$' then return; end if;
 for b in select x.* from public.bookings x join twt_mail.outbox o on o.booking=x.id where o.state='queued' and o.due<=now() order by o.due limit 3 for update of x,o skip locked loop
 select * into q from twt_mail.outbox where booking=b.id;
 if b.booking_status<>'confirmed' or b.payment_review_status<>'verified' or b.queue_folder<>'active' or b.payment_status not in ('paid','partially_paid') or b.amount_paid<=0 or b.departure_date<(now() at time zone 'Asia/Kolkata')::date or coalesce(b.email,'') !~ '^[^[:space:],;<>@]+@[^[:space:],;<>@]+\.[a-zA-Z]+$' then
 update twt_mail.outbox set state='stopped',changed=now(),result='Check status, date or address' where booking=b.id; continue;
 end if;
 begin
 payload:=twt_mail.payload(b,cfg->>'twt_sender');
 select * into response from extensions.http(('POST','https://api.resend.com/emails',array[extensions.http_header('Authorization','Bearer '||(cfg->>'twt_resend_key')),extensions.http_header('Idempotency-Key',q.token::text)],'application/json',payload::text)::extensions.http_request);
 code:=response.status;
 exception when others then code:=0; end;
 update twt_mail.outbox set state=case when code between 200 and 299 then 'accepted' when attempts>=4 or (code between 400 and 499 and code not in (408,429)) then 'failed' else 'queued' end,
 attempts=attempts+1,changed=now(),due=now()+interval '1 minute'*(2^attempts),
 result=case when code=0 then 'Check dates or connection' else 'HTTP '||code end,
 provider_id=case when code between 200 and 299 then response.content::jsonb->>'id' end where booking=b.id;
 end loop;
end $$;
revoke all on all functions in schema twt_mail from public,anon,authenticated;
select cron.schedule('twt-confirmation-email','* * * * *','select twt_mail.dispatch()');
