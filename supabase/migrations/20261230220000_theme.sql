-- =============================================================================
-- V2 lot 5 - Thème sombre : le choix de chaque personne, gardé sur tous ses appareils.
-- Migration additive : une colonne avec une valeur par défaut (« clair » pour tout le monde).
-- Avant d'appliquer : npm run db:backup.
-- =============================================================================
alter table public.profiles add column theme text not null default 'clair' check (theme in ('clair', 'sombre', 'systeme'));
comment on column public.profiles.theme is 'Apparence choisie (menu du compte) : clair, sombre, ou systeme = réglage de l''appareil.';
grant select (theme), update (theme) on public.profiles to authenticated;

-- Comme les autres préférences : seule la personne elle-même la modifie.
create or replace function public.profiles_a_personal_fields_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and auth.uid() <> new.id and (
       new.first_name is distinct from old.first_name
    or new.last_name is distinct from old.last_name
    or new.job_title is distinct from old.job_title
    or new.weekly_target_minutes is distinct from old.weekly_target_minutes
    or new.notify_assignment_email is distinct from old.notify_assignment_email
    or new.notify_reminder_email is distinct from old.notify_reminder_email
    or new.notify_mention_email is distinct from old.notify_mention_email
    or new.landing_page is distinct from old.landing_page
    or new.theme is distinct from old.theme
  ) then
    raise exception 'Seule la personne concernée peut modifier ces informations de profil.';
  end if;
  return new;
end;
$$;
