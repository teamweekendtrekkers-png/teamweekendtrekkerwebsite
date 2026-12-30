create or replace function twt_mail.config() returns jsonb language sql security definer set search_path='' as $$
 select decrypted_secret::jsonb from vault.decrypted_secrets where name='twt_gmail_oauth'
$$;
create or replace function public.twt_confirmation_email(p_action text,p_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg jsonb; b public.bookings; q twt_mail.outbox; preview text; ready boolean; eligible boolean:=false;
begin
 if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'trip_manager_admin','')<>'true' then raise insufficient_privilege; end if;
 cfg:=twt_mail.config();
 ready:=coalesce(length(cfg->>'refresh_token')>10 and length(cfg->>'client_secret')>5 and length(cfg->>'client_id')>10,false);
 if p_action in ('enable','pause') then update twt_mail.settings set enabled=p_action='enable';
 elsif p_action not in ('status','send') then raise exception 'bad action'; end if;
 if p_id is not null then
 select * into strict b from public.bookings where id=p_id for update;
 eligible:=coalesce(b.queue_folder='active' and b.booking_status='confirmed' and b.payment_review_status='verified' and b.payment_status in ('paid','partially_paid') and b.amount_paid>0 and b.departure_date>=(now() at time zone 'Asia/Kolkata')::date and b.email ~ '^[^[:space:],;<>@]+@[^[:space:],;<>@]+\.[a-zA-Z]+$',false);
 if eligible then
 begin preview:=twt_mail.payload(b,'teamweekendtrekkers@gmail.com')->>'text';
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


create function twt_mail.gmail_message(payload jsonb, token uuid) returns jsonb language plpgsql set search_path='' as $$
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
 '--'||boundary,'Content-Type: text/calendar; method=REQUEST; charset=UTF-8; name="invite.ics"',
 'Content-Disposition: attachment; filename="invite.ics"','Content-Transfer-Encoding: base64','',
 replace(payload#>>'{attachments,0,content}',E'\n',crlf),'--'||boundary||'--',''],crlf);
 return jsonb_build_object('raw',translate(encode(convert_to(raw_message,'utf8'),'base64'),E'+/=\n','-_'));
end $$;
create function twt_mail.gmail_access(cfg jsonb) returns text language plpgsql set search_path='' as $$
declare response extensions.http_response;
begin
 select * into response from extensions.http_post('https://oauth2.googleapis.com/token',
 jsonb_build_object('client_id',cfg->>'client_id','client_secret',cfg->>'client_secret','refresh_token',cfg->>'refresh_token','grant_type','refresh_token'));
 if response.status=200 then return response.content::jsonb->>'access_token'; end if;
 return null;
exception when others then return null;
end $$;
create function twt_mail.gmail_send(access_key text, message jsonb) returns extensions.http_response language sql set search_path='' as $$
 select * from extensions.http(('POST','https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
 array[extensions.http_header('Authorization','Bearer '||access_key)],'application/json',message::text)::extensions.http_request)
$$;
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
