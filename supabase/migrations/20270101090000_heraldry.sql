-- "My look" (docs/my-look.md): the emblems are now heraldry cut from the game's
-- paintings. Pine, Mountain and Moon are gone from the app, but stay allowed for
-- app versions that still show them; the new app draws another emblem for each.

set lock_timeout = '3s';

create or replace function private.look_choices(
  out colors text[],
  out emblems text[],
  out trails text[]
)
language sql
immutable
set search_path = ''
as $$
  select
    array['gold', 'teal', 'coral', 'sky', 'green', 'rose', 'orange', 'lilac', 'silver'],
    array['crown', 'lion', 'sword', 'tower', 'helm', 'stallion', 'halberd', 'lily', 'wings', 'flame', 'star', 'sneaker', 'pine', 'mountain', 'moon'],
    array['amber', 'steps', 'fire', 'frost', 'magic', 'road']
$$;
