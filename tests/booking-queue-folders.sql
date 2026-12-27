begin;
set local role authenticated;
do $$begin perform public.twt_move_booking(gen_random_uuid(),0,'deleted',null);raise exception 'unauthorized';exception when insufficient_privilege then null;end$$;
set local role authenticated; set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000123","app_metadata":{"trip_manager_admin":true}}';
do $$
declare r jsonb:=public.twt_booking_queue()->'rows'->0; k uuid:=(r->>'id')::uuid; rev integer:=(r->>'queue_revision')::integer; t timestamptz:=(r->>'payment_reviewed_at')::timestamptz;
begin
 if not public.twt_move_booking(k,rev,'duplicates',t) or public.twt_move_booking(k,rev,'deleted',t) then raise exception 'revision';end if;
 if exists(select from jsonb_array_elements(public.twt_booking_queue()->'rows') x where x->>'id'=k::text) or not exists(select from jsonb_array_elements(public.twt_booking_queue(p_filter=>'duplicates')->'rows') x where x->>'id'=k::text) then raise exception 'folder';end if;
 if not public.twt_move_booking(k,rev+1,'deleted',t) or not exists(select from jsonb_array_elements(public.twt_booking_queue(p_filter=>'deleted')->'rows') x where x->>'id'=k::text) then raise exception 'deleted';end if;
 if not public.twt_move_booking(k,rev+2,'active',t) or not exists(select from jsonb_array_elements(public.twt_booking_queue()->'rows') x where x-'queue_revision'=r-'queue_revision') then raise exception 'restore';end if;
end$$;
rollback;
