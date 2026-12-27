begin;
insert into public.checkout_leads(idempotency_key,request_hash,payload,lead_id,follow_up) values(gen_random_uuid(),'test','{}','00000000-0000-4000-8000-000000000124','Contacted');
set local role authenticated;
do $$begin perform public.twt_move_lead(gen_random_uuid(),0,'Deleted');raise exception 'unauthorized';exception when insufficient_privilege then null;end$$;
set local role authenticated; set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000123","app_metadata":{"trip_manager_admin":true}}';
do $$
declare k uuid:='00000000-0000-4000-8000-000000000124'; v jsonb;
begin
 if not public.twt_move_lead(k,0,'Duplicates') or public.twt_move_lead(k,0,'Deleted') then raise exception 'revision';end if;
 if exists(select from jsonb_array_elements(public.twt_checkout_leads()) r where r->>'lead_id'=k::text) or not exists(select from jsonb_array_elements(public.twt_leads_in_folder('Duplicates')) r where r->>'lead_id'=k::text) then raise exception 'folder';end if;
 if not public.twt_move_lead(k,1,'Deleted') or public.twt_follow_up_lead(k,'Booked','',2)<>-1 then raise exception 'deleted';end if;
 begin perform public.twt_convert_lead(k,2,1,'Cash','','');raise exception 'converted deleted';exception when raise_exception then if sqlerrm<>'review_conflict' then raise; end if;end;
 if not public.twt_move_lead(k,2,'Active') or not exists(select from jsonb_array_elements(public.twt_checkout_leads()) r where r->>'lead_id'=k::text and r->>'follow_up'='Contacted') then raise exception 'restore';end if;
 for v in select value from jsonb_array_elements(public.twt_checkout_leads()) where value->>'follow_up'='Converted' loop
 if public.twt_move_lead((v->>'lead_id')::uuid,(v->>'revision')::int,'Deleted') then raise exception 'converted';end if;
 end loop;
end $$;
rollback;
