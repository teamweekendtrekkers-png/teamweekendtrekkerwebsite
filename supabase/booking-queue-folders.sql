-- Manager queue organization only. Preserve payment, seat and confirmation records.
alter table public.bookings
 add column queue_folder text not null default 'active' check(queue_folder in ('active','duplicates','deleted')),
 add column queue_revision integer not null default 0,
 add column queue_changed_by uuid, add column queue_changed_at timestamptz;

create function public.twt_move_booking(p_id uuid,p_revision integer,p_folder text,p_reviewed_at timestamptz)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or (auth.jwt()->'app_metadata'->>'trip_manager_admin') is distinct from 'true' then raise insufficient_privilege; end if;
 update public.bookings set queue_folder=p_folder,queue_changed_by=auth.uid(),queue_changed_at=now(),queue_revision=queue_revision+1
 where id=p_id and queue_revision=p_revision and payment_reviewed_at is not distinct from p_reviewed_at
 and queue_folder<>p_folder and (p_folder in ('active','deleted') or (p_folder='duplicates' and queue_folder='active'));
 return found;
end $$;
revoke all on function public.twt_move_booking(uuid,integer,text,timestamptz) from public,anon;
grant execute on function public.twt_move_booking(uuid,integer,text,timestamptz) to authenticated;

CREATE OR REPLACE FUNCTION public.twt_booking_queue(p_search text DEFAULT ''::text, p_offset integer DEFAULT 0, p_filter text DEFAULT 'all'::text, p_trip text DEFAULT ''::text, p_departure text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
  if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'trip_manager_admin','') <> 'true' then
    raise insufficient_privilege using message='Booking administrator access required';
  end if;
  if p_search is null or length(p_search)>150 or p_offset is null or p_offset<0 or p_offset>100000
     or p_filter is null or p_filter not in ('all','pending','verified','rejected','requests','duplicates','deleted')
     or p_trip is null or p_trip<>'' and p_trip !~ '^[a-z0-9][a-z0-9_-]{0,99}$'
     or p_departure is null or p_departure<>'' and p_departure !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'invalid_request';
  end if;
  with filtered as materialized (
    select b.id,b.queue_folder,b.queue_revision,b.booking_reference,b.trip_name,b.departure_label,b.full_name,b.email,b.phone,
      b.travellers,b.traveller_details,b.total_amount,b.special_requests,b.created_at,
      b.payment_review_status,b.payment_review_note,b.payment_reviewed_at
    from public.bookings b
    where (p_search='' or strpos(lower(concat_ws(' ',b.booking_reference,b.full_name,b.phone,b.special_requests)),lower(p_search))>0)
      and (p_trip='' or b.trip_id=p_trip)
      and (p_departure='' or b.departure_date=nullif(p_departure,'')::date)
      and b.queue_folder=case when p_filter in ('duplicates','deleted') then p_filter else 'active' end
      and (p_filter in ('all','duplicates','deleted')
        or p_filter='requests' and left(coalesce(b.special_requests,''),13)<>'[TWT_PAYMENT:'
        or p_filter in ('pending','verified','rejected')
           and left(coalesce(b.special_requests,''),13)='[TWT_PAYMENT:' and b.payment_review_status=p_filter)
  ), page as (
    select * from filtered order by
      case when p_filter='pending' then created_at end asc,
      case when p_filter<>'pending' then created_at end desc,
      id desc
    limit 50 offset p_offset
  )
  select jsonb_build_object('total',(select count(*) from filtered),
    'rows',coalesce((select jsonb_agg(to_jsonb(page) order by
      case when p_filter='pending' then created_at end asc,
      case when p_filter<>'pending' then created_at end desc,id desc) from page),'[]'::jsonb))
  into result;
  return result;
end; $function$
;
