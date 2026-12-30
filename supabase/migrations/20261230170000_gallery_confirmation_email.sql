create or replace function twt_mail.escape_html(v text) returns text language sql immutable set search_path='' as $$
 select replace(replace(replace(replace(coalesce(v,''),'&','&amp;'),'<','&lt;'),'>','&gt;'),'"','&quot;')
$$;

create or replace function twt_mail.trip_media(trip text) returns jsonb language plpgsql set search_path='' as $$
declare r extensions.http_response;
begin
 select * into r from extensions.http_get('https://www.teamweekendtrekkers.com/js/email-catalog.json');
 if r.status=200 then return r.content::jsonb->trip; end if;
 return null;
exception when others then return null;
end $$;

create or replace function twt_mail.booking_html(b public.bookings,media jsonb) returns text language plpgsql set search_path='' as $$
declare
 origin constant text:='https://www.teamweekendtrekkers.com/';
 photo text:=media->>'photo'; slug text:=media->>'slug';
 stops text:=''; selected text; link text;
 balance numeric:=b.total_amount-b.amount_paid;
begin
 if coalesce(photo,'') !~ '^images/[a-zA-Z0-9_./%-]+\.(jpg|jpeg|png|webp)$' or photo like '%..%' then photo:='images/logo.jpg'; end if;
 if coalesce(slug,'') !~ '^[a-zA-Z0-9_-]+$' then slug:=null; end if;
 for selected in select distinct trim(x->>'pickup') from jsonb_array_elements(b.traveller_details) x where trim(x->>'pickup')<>'' loop
   select p->>'map' into link from jsonb_array_elements(media->'stops') p where lower(p->>'name')=lower(selected) limit 1;
   stops:=stops||'<div>'||twt_mail.escape_html(selected)||
     case when link ~ '^https://(maps\.app\.goo\.gl|maps\.google\.com|www\.google\.com/maps)/[^[:space:]]+$'
       then ' · <a style="color:#076858" href="'||twt_mail.escape_html(link)||'">Open map</a>' else '' end||'</div>';
 end loop;
 return '<!doctype html><html><body style="margin:0;background:#f1f4ef"><div style="display:none;max-height:0;overflow:hidden">'||twt_mail.escape_html(b.departure_label)||' · Your pickup details, payment summary and calendar invite</div>
 <div style="max-width:580px;margin:auto;background:#fff;font:16px/1.5 Arial,sans-serif;color:#163b34">
 <div style="background:#103d35;color:white;padding:22px 5%"><img align="right" width="52" height="52" alt="✓" src="'||origin||'images/booking-tick.gif">
 <span style="font-size:11px;letter-spacing:1.2px;color:#ffda86;font-weight:bold">TEAM WEEKEND TREKKERS</span>
 <div style="font-size:24px;font-weight:bold">Booking confirmed!</div></div>
 <img width="580" style="display:block;width:100%;height:auto;max-width:580px" alt="'||twt_mail.escape_html(b.trip_name)||'" src="'||origin||photo||'">
 <div style="padding:22px 6%"><div style="font-size:13px;font-weight:bold;color:#835108">'||twt_mail.escape_html(b.departure_label)||' &nbsp; · &nbsp; '||b.travellers||case when b.travellers=1 then ' traveller' else ' travellers' end||'</div>
 <div style="font-size:24px;font-weight:bold;line-height:1.25;margin:6px 0">'||twt_mail.escape_html(b.trip_name)||'</div>
 <p>Hi '||twt_mail.escape_html(b.full_name)||', we’ve saved your '||case when b.travellers=1 then 'spot' else 'spots' end||'. See you at pickup!</p>
 <table width="100%" cellpadding="7" cellspacing="0" style="font-size:15px;color:#163b34">
 <tr><td>Booking ID</td><td align="right" style="overflow-wrap:anywhere"><strong>'||twt_mail.escape_html(b.booking_reference)||'</strong></td></tr>
 <tr><td>Pickup</td><td align="right">'||coalesce(nullif(stops,''),'To be confirmed')||'</td></tr>
 <tr><td>Trip total</td><td align="right">₹'||to_char(b.total_amount,'FM999,999,999,990.00')||'</td></tr>
 <tr><td>Paid</td><td align="right">₹'||to_char(b.amount_paid,'FM999,999,999,990.00')||'</td></tr>
 <tr style="font-weight:bold;background:'||case when balance>0 then '#fff1d6;color:#824100' else '#e0f5e6;color:#14563b' end||'"><td>'||case when balance>0 then 'Balance due' else 'Paid in full' end||'</td><td align="right">₹'||to_char(greatest(balance,0),'FM999,999,999,990.00')||'</td></tr></table>
 <a href="'||origin||'my-booking.html" style="display:block;text-align:center;color:white;background:#086b59;padding:13px;border-radius:10px;text-decoration:none;font-weight:bold;margin:16px 0">View my booking →</a>'||
 case when slug is not null then '<p align="center"><a href="'||origin||'trips/'||slug||'/" style="color:#076858;font-weight:bold">View itinerary &amp; trip details</a></p>' else '' end||
 '<div style="background:#f0f6ee;padding:16px;border-radius:12px;font-size:15px"><b>Save the dates</b><br>Open <b>invite.ics</b> to add this trip to your calendar. Check your final pickup time before leaving.</div>
 <p style="font-size:14px">Questions about your pickup? Reply to this email and our team will help.</p></div></div></body></html>';
end $$;
create or replace function twt_mail.gmail_message(payload jsonb, token uuid) returns jsonb language plpgsql set search_path='' as $$
declare
 crlf text:=E'\r\n';
 boundary text:='twt_'||replace(token::text,'-','');
 dest text:=payload#>>'{to,0}';
 raw_message text;
 subject_line text:='';
 part text;
begin
 if dest is null or dest !~ '^[A-Za-z0-9_+.%=-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then raise exception 'invalid recipient'; end if;
 for part in select (regexp_matches(payload->>'subject','.{1,11}','g'))[1] loop
 subject_line:=subject_line||case when subject_line='' then '' else crlf||' ' end||'=?UTF-8?B?'||encode(convert_to(part,'utf8'),'base64')||'?=';
 end loop;
 raw_message:=array_to_string(array[
 'From: Team Weekend Trekkers <teamweekendtrekkers@gmail.com>',
 'To: '||dest,'Subject: '||subject_line,
 'Message-ID: <'||token||'@teamweekendtrekkers.com>',
 'Date: '||to_char(now() at time zone 'UTC','Dy, DD Mon YYYY HH24:MI:SS')||' +0000',
 'MIME-Version: 1.0','Content-Type: multipart/alternative; boundary="'||boundary||'"','',
 '--'||boundary,'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',
 replace(encode(convert_to(replace(payload->>'text',E'\n',crlf),'utf8'),'base64'),E'\n',crlf),
 case when payload->>'html' is not null then '--'||boundary||crlf||'Content-Type: text/html; charset=UTF-8'||crlf||'Content-Transfer-Encoding: base64'||crlf||crlf||
 replace(encode(convert_to(payload->>'html','utf8'),'base64'),E'\n',crlf) end,
 '--'||boundary,'Content-Type: text/calendar; method=REQUEST; charset=UTF-8; name="invite.ics"',
 'Content-Disposition: attachment; filename="invite.ics"','Content-Transfer-Encoding: base64','',
 replace(payload#>>'{attachments,0,content}',E'\n',crlf),'--'||boundary||'--',''],crlf);
 return jsonb_build_object('raw',translate(encode(convert_to(raw_message,'utf8'),'base64'),E'+/=\n','-_'));
end $$;
create or replace function twt_mail.dispatch() returns void language plpgsql security definer set search_path='' as $$
declare access_key text; cfg jsonb; q twt_mail.outbox; b public.bookings; response extensions.http_response; code int; payload jsonb;
begin
 if not (select enabled from twt_mail.settings) or not exists(select from twt_mail.outbox where state='queued' and due<=now()) then return; end if;
 cfg:=twt_mail.config();
 if cfg is null then return; end if;
 access_key:=twt_mail.gmail_access(cfg);
 if nullif(access_key,'') is null then
 update twt_mail.outbox set result='Google authorization failed. Check sender connection.',due=now()+interval '10 minutes' where state='queued' and due<=now();
 return;
 end if;
 for b in select x.* from public.bookings x join twt_mail.outbox o on o.booking=x.id where o.state='queued' and o.due<=now() order by o.due limit 1 for update of x,o skip locked loop
 select * into q from twt_mail.outbox where booking=b.id;
 if b.booking_status<>'confirmed' or b.payment_review_status<>'verified' or b.queue_folder<>'active' or b.payment_status not in ('paid','partially_paid') or b.amount_paid<=0 or b.departure_date<(now() at time zone 'Asia/Kolkata')::date or coalesce(b.email,'') !~ '^[^[:space:],;<>@]+@[^[:space:],;<>@]+\.[a-zA-Z]+$' then
 update twt_mail.outbox set state='stopped',changed=now(),result='Check status, date or address' where booking=b.id; continue;
 end if;
 begin
 payload:=twt_mail.payload(b,'teamweekendtrekkers@gmail.com');
 begin
   payload:=payload||jsonb_build_object('html',twt_mail.booking_html(b,twt_mail.trip_media(b.trip_id)));
 exception when others then
   -- Keep the text and invite if media rendering is unavailable.
   null;
 end;
 response:=twt_mail.gmail_send(access_key,twt_mail.gmail_message(payload,q.token));
 code:=response.status;
 exception when others then code:=0; end;
 update twt_mail.outbox set state=case when code between 200 and 299 then 'accepted' when code=0 or attempts>=4 or (code between 400 and 499 and code not in (408,429)) then 'failed' else 'queued' end,
 attempts=attempts+1,changed=now(),due=now()+interval '1 minute'*(2^attempts),
 result=case when code=0 then 'Check Gmail Sent and dates before retrying' else 'HTTP '||code end,
 provider_id=case when code between 200 and 299 then substring(response.content from '"id"\s*:\s*"([a-zA-Z0-9_-]+)"') end where booking=b.id;
 end loop;
end $$;
revoke all on all functions in schema twt_mail from public,anon,authenticated;
