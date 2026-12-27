alter table public.checkout_leads drop constraint checkout_leads_follow_up_check,
 add constraint checkout_leads_follow_up_check check (follow_up in ('New','Contacted','Follow up','Closed','Booked','Not booked','Needs follow-up'));
