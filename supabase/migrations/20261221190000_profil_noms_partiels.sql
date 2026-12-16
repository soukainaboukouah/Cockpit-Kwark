-- « Mon profil » : une personne peut n'avoir qu'un prénom ou qu'un nom (l'autre champ est alors vide).
-- Correction additive de la fonction de synchronisation : un champ vide ne doit pas effacer le nom affiché.
create or replace function public.profiles_b_names_sync()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  first_word text;
begin
  if tg_op = 'UPDATE' and (new.first_name is distinct from old.first_name or new.last_name is distinct from old.last_name) then
    new.full_name := btrim(coalesce(new.first_name, '') || ' ' || coalesce(new.last_name, ''));
  elsif (tg_op = 'INSERT' and coalesce(new.first_name, '') = '' and coalesce(new.last_name, '') = '') or (tg_op = 'UPDATE' and new.full_name is distinct from old.full_name) then
    first_word := split_part(btrim(coalesce(new.full_name, '')), ' ', 1);
    new.first_name := first_word;
    new.last_name := btrim(substr(btrim(coalesce(new.full_name, '')), length(first_word) + 1));
  elsif tg_op = 'INSERT' then
    new.full_name := btrim(coalesce(new.first_name, '') || ' ' || coalesce(new.last_name, ''));
  end if;
  new.full_name := coalesce(new.full_name, '');
  return new;
end;
$$;
