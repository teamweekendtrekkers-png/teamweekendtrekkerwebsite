alter table public.pickup_departures add column itinerary_url text
  check (char_length(itinerary_url) between 9 and 2048
    and itinerary_url ~* '^https?://[^/@?#[:space:]]+([/?#].*)?$'
    and itinerary_url !~ '[[:space:][:cntrl:]]' and strpos(itinerary_url, chr(92)) = 0);
notify pgrst, 'reload schema';
