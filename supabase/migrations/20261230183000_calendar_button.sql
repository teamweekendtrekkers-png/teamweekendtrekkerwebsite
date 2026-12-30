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
 '||case when media->>'calendarUrl' like 'https://calendar.google.com/calendar/render?%' then
 '<div style="padding:18px 6% 0"><a style="display:block;text-align:center;background:#ffda86;color:#103d35;font-weight:bold;text-decoration:none;padding:13px;border-radius:10px" href="'||twt_mail.escape_html(media->>'calendarUrl')||'">Add to Google Calendar</a></div>' else '' end||'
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
 '<div style="background:#f0f6ee;padding:16px;border-radius:12px;font-size:15px"><b>Save the dates</b><br>For Apple Calendar or Outlook, open <b>invite.ics</b> instead. Save the trip only once. Check your final pickup time before leaving.</div>
 <p style="font-size:14px">Questions about your pickup? Reply to this email and our team will help.</p></div></div></body></html>';
end $$;
-- Use the original invitation's inclusive start and exclusive end for both calendar clients.
create or replace function twt_mail.url_part(v text) returns text language sql immutable strict set search_path='' as $$
 select coalesce(string_agg(case when chr(n) ~ '^[a-zA-Z0-9._~-]$' then chr(n)
 else '%'||lpad(to_hex(n),2,'0') end,'' order by i),'')
 from (select i,get_byte(convert_to(v,'UTF8'),i) n from generate_series(0,octet_length(v)-1) i) bytes
$$;

create or replace function twt_mail.ical_line(label text,v text) returns text language plpgsql immutable set search_path='' as $$
declare s text:=label||':'; c text; width int:=length(s);
begin
 v:=replace(replace(replace(replace(replace(v,chr(92),chr(92)||chr(92)),',',chr(92)||','),';',chr(92)||';'),chr(13),''),chr(10),chr(92)||'n');
 for c in select regexp_split_to_table(v,'') loop
   if width+octet_length(c)>75 then s:=s||E'\r\n '; width:=1; end if;
   s:=s||c; width:=width+octet_length(c);
 end loop;
 return s||E'\r\n';
end $$;

create or replace function twt_mail.with_calendar(b public.bookings, p jsonb, media jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare
  ics text:=convert_from(decode(p#>>'{attachments,0,content}','base64'),'UTF8');
  first_day text:=substring(ics from 'DTSTART;VALUE=DATE:([0-9]{8})');
  until_day text:=substring(ics from 'DTEND;VALUE=DATE:([0-9]{8})');
  dates text:=first_day||'/'||until_day;
  dep text:=media->>'departureTime'; ret text:=media->>'returnTime';
  clock_pattern constant text:='^([01][0-9]|2[0-3]):[0-5][0-9]$';
  start_at timestamptz; end_at timestamptz;
  notes text:='Check your final pickup time with the organizer before leaving.';
  place text:=''; stop record; link text; html text; extra text:='';
begin
  if dates is null then raise exception 'Missing invitation dates'; end if;
  if dep ~ clock_pattern then
    notes:='Listed departure: '||dep||' IST. '||notes;
    if ret ~ clock_pattern then
      start_at:=(b.departure_date+dep::time) at time zone 'Asia/Kolkata';
      end_at:=((to_date(until_day,'YYYYMMDD')-1)+ret::time) at time zone 'Asia/Kolkata';
      if end_at>start_at then
        dates:=to_char(start_at at time zone 'UTC','YYYYMMDD"T"HH24MISS"Z"')||'/'||to_char(end_at at time zone 'UTC','YYYYMMDD"T"HH24MISS"Z"');
        ics:=replace(replace(ics,'DTSTART;VALUE=DATE:'||first_day,'DTSTART:'||split_part(dates,'/',1)),
          'DTEND;VALUE=DATE:'||until_day,'DTEND:'||split_part(dates,'/',2));
      end if;
    end if;
  end if;
  -- Only include public catalogue stops selected by this group.
  for stop in select distinct x->>'name' as name,x->>'map' as map from jsonb_array_elements(media->'stops') x
    join jsonb_array_elements(b.traveller_details) t on lower(trim(t->>'pickup'))=lower(x->>'name') order by 1
  loop
    place:=concat_ws(' / ',nullif(place,''),stop.name);
    notes:=notes||chr(10)||stop.name||case when stop.map ~ '^https://(maps\.app\.goo\.gl|maps\.google\.com|www\.google\.com/maps)/[^[:space:]]+$' then ': '||stop.map else '' end;
  end loop;
  if media->>'slug' ~ '^[a-zA-Z0-9_-]+$' then
    notes:=notes||E'\nItinerary: https://www.teamweekendtrekkers.com/trips/'||(media->>'slug')||'/';
  end if;
  if place<>'' then extra:=twt_mail.ical_line('LOCATION',place); end if;
  ics:=replace(ics,'END:VEVENT',extra||twt_mail.ical_line('DESCRIPTION',notes)||'END:VEVENT');
  link:='https://calendar.google.com/calendar/render?action=TEMPLATE&dates='||dates||'&ctz=Asia%2FKolkata&text='||
    twt_mail.url_part(b.trip_name)||'&location='||twt_mail.url_part(place)||'&details='||twt_mail.url_part(notes);
  html:=twt_mail.booking_html(b,media||jsonb_build_object('calendarUrl',link));
  return jsonb_set(p,'{attachments,0,content}',to_jsonb(replace(encode(convert_to(ics,'UTF8'),'base64'),chr(10),'')))||
    jsonb_build_object('html',html,'text',regexp_replace(p->>'text','Open invite[.]ics to add (this|the) trip to your calendar[.]',
    'Add to Google Calendar: '||link||E'\nFor other calendars, open invite.ics instead.'));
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
   payload:=twt_mail.with_calendar(b,payload,coalesce(twt_mail.trip_media(b.trip_id),'{}'::jsonb));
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

do $test$
declare b public.bookings; p jsonb; m jsonb; r jsonb; ics text;
begin
 b.id:=gen_random_uuid(); b.created_at:=now(); b.trip_name:='Hills & Lake 🌲'; b.departure_date:='2026-12-30';
 b.departure_label:='Dec 30–Jan 2, 2027'; b.email:='test@example.invalid'; b.travellers:=1; b.full_name:='Sample';
 b.booking_reference:='PRIVATE-REF'; b.total_amount:=1000; b.amount_paid:=1000;
 b.traveller_details:='[{"pickup":"Majestic"}]';
 p:=twt_mail.payload(b,'test@example.invalid');
 m:='{"departureTime":"22:00","slug":"hills","stops":[{"name":"Majestic","map":"https://maps.google.com/?q=Majestic+Bangalore"},{"name":"Other","map":"https://maps.google.com/?q=Other"}]}';
 r:=twt_mail.with_calendar(b,p,m);
 ics:=replace(convert_from(decode(r#>>'{attachments,0,content}','base64'),'UTF8'),E'\r\n ','');
 if (r->>'html' like '%Add to Google Calendar%' and r->>'text' like '%dates=20261230/20270103%Hills%26%Lake%Majestic%2bBangalore%' and ics like '%LOCATION:Majestic%https://www.teamweekendtrekkers.com/trips/hills/%' and ics not like '%?q=Other%' and split_part(split_part(r->>'text','action=TEMPLATE',2),chr(10),1) not like '%PRIVATE-REF%') is not true then raise exception 'all-day link failed'; end if;
 r:=twt_mail.with_calendar(b,p,m||'{"returnTime":"08:30"}');
 if (r->>'html' like '%20261230T163000Z/20270102T030000Z%' and convert_from(decode(r#>>'{attachments,0,content}','base64'),'UTF8') like '%DTEND:20270102T030000Z%') is not true then raise exception 'timed event failed'; end if;
 r:=twt_mail.with_calendar(b,p,'{}');
 if (r->>'html' like '%Add to Google Calendar%' and r->>'html' not like '%Open map%') is not true then raise exception 'fallback failed'; end if;
end $test$;
