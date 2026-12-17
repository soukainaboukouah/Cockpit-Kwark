-- Nom de l'application dans le message de refus d'inscription (KBoard au lieu de Cockpit Kwark). Aucune règle modifiée.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null or lower(new.email) not like '%@kwark.education' then
    raise exception 'Seules les adresses @kwark.education peuvent avoir un compte KBoard.';
  end if;

  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), '')
  );
  return new;
end;
$$;
