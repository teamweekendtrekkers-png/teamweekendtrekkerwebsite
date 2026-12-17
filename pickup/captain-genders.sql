-- Apply after traveller-genders.sql and the captain list scripts in Pickup.
do $$
declare
  original text := pg_get_functiondef('public.pickup_read_captain_list(text,text)'::regprocedure);
  updated text;
begin
  if strpos(original, 'c.traveller_genders') > 0 then return; end if;
  updated := replace(original, $needle$'people',c.party_size$needle$,
    $fields$'people',c.party_size,'genders',c.traveller_genders[1:c.party_size]$fields$);
  if original = updated then raise exception 'Unexpected captain list function'; end if;
  execute updated;
end; $$;
