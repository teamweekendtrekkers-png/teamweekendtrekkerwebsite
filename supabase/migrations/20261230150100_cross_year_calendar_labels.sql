create or replace function twt_mail.payload(b public.bookings, sender text) returns jsonb language plpgsql set search_path='' as $$
declare
 first_day date:=b.departure_date;
 last_day date;
 parts text[];
 title text:=regexp_replace(b.trip_name,'[[:cntrl:]]',' ','g');
 body text; ics text; event_title text; folded text:=''; ch text; width int:=0;
begin
 parts:=regexp_match(b.departure_label,'[-–—]\s*([A-Za-z]+)?\s*([0-9]{1,2})(?:[,.]?\s*([0-9]{4})(?:[-–—][0-9]{4})?)?\s*$');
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
 'Pickup: '||coalesce((select string_agg(distinct x->>'pickup',', ') from jsonb_array_elements(b.traveller_details) x where x->>'pickup'<>'') ,'Pickup to be confirmed'),
 b.total_amount,b.amount_paid,b.total_amount-b.amount_paid);
 return jsonb_build_object('from','Team Weekend Trekkers <'||sender||'>','to',jsonb_build_array(b.email),'subject','Booking confirmed · '||title,'text',body,
 'attachments',jsonb_build_array(jsonb_build_object('filename','invite.ics','content_type','text/calendar; method=REQUEST; charset=UTF-8','content',replace(encode(convert_to(ics,'UTF8'),'base64'),E'\n',''))));
end $$;
