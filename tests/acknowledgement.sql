begin;
insert into public.pickup_departures(slug,title,departure_date,open,ack_enabled,ack_points) values ('ack-qa-331','QA',current_date,true,true,array['One','Two']);
set local role anon;
do $$begin
if public.pickup_accept_terms('ack-qa-331',1,'Test','9999999999',array[true,false],true) then raise exception 'unchecked'; end if;
if not public.pickup_accept_terms('ack-qa-331',1,'Test','+91 9999999999',array[true,true],true) then raise exception 'failed'; end if;
perform public.pickup_accept_terms('ack-qa-331',1,'test','9999999999',array[true,true],true);
if has_table_privilege('anon','public.pickup_acknowledgements','select') then raise exception 'exposed'; end if;
end$$;
reset role;
update public.pickup_departures set ack_points=array['New'] where slug='ack-qa-331';
do $$begin
if (select count(*) from public.pickup_acknowledgements where departure='ack-qa-331')<>1 or public.pickup_accept_terms('ack-qa-331',1,'Test','9999999999',array[true,true],true) then raise exception 'version or duplicate'; end if;
end$$;
rollback;
