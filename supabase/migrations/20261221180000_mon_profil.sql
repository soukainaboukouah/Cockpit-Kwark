-- « Mon profil » : prénom, nom, intitulé de poste, objectif d'heures et préférences de chaque personne.
-- Migration additive : on ajoute des colonnes à `profiles` ; `full_name` reste le nom affiché (il est tenu à jour automatiquement).
-- Les règles d'accès existantes ne changent pas (chacun lit son profil, modifie le sien, seule une super admin change un rôle) ;
-- en plus, les informations personnelles ci-dessous ne sont modifiables que par la personne elle-même.

alter table public.profiles
  add column first_name text not null default '',
  add column last_name text not null default '',
  add column job_title text not null default '',
  add column weekly_target_minutes integer not null default 2100,
  add column notify_assignment_email boolean not null default true,
  add column notify_reminder_email boolean not null default true,
  add column landing_page text not null default 'auto';

alter table public.profiles
  add constraint profiles_first_name_len check (char_length(first_name) <= 60),
  add constraint profiles_last_name_len check (char_length(last_name) <= 60),
  add constraint profiles_job_title_len check (char_length(job_title) <= 80),
  add constraint profiles_weekly_target_check check (weekly_target_minutes between 60 and 3600 and weekly_target_minutes % 15 = 0),
  add constraint profiles_landing_page_check check (landing_page in ('auto', 'tickets', 'projets', 'feuille_de_temps', 'tableau_de_bord', 'mes_demandes'));

comment on column public.profiles.weekly_target_minutes is 'Objectif d''heures par semaine (35 h par défaut), utilisé par la feuille de temps, « Mon travail » et la relance du vendredi.';
comment on column public.profiles.landing_page is 'Page d''arrivée après la connexion : auto = celle du rôle (Mon travail ou Helpdesk).';

-- Reprise : prénom = premier mot du nom complet, nom = le reste.
update public.profiles
set first_name = split_part(btrim(full_name), ' ', 1),
    last_name = btrim(substr(btrim(full_name), length(split_part(btrim(full_name), ' ', 1)) + 1))
where btrim(full_name) <> '';

-- Droits : chacun lit ces colonnes ; la modification passe par les colonnes ouvertes ci-dessous.
grant select (first_name, last_name, job_title, weekly_target_minutes, notify_assignment_email, notify_reminder_email, landing_page) on public.profiles to authenticated;
grant update (first_name, last_name, job_title, weekly_target_minutes, notify_assignment_email, notify_reminder_email, landing_page) on public.profiles to authenticated;

-- Garde-fou : prénom, nom, poste, objectif et préférences ne se modifient que depuis son propre compte (même une super admin ne touche pas à ceux des autres).
-- Le nom « a_ » le fait passer avant la synchronisation des noms ci-dessous.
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
    or new.landing_page is distinct from old.landing_page
  ) then
    raise exception 'Seule la personne concernée peut modifier ces informations de profil.';
  end if;
  return new;
end;
$$;

create trigger profiles_a_personal_fields_guard
  before update on public.profiles
  for each row execute function public.profiles_a_personal_fields_guard();

-- Le nom affiché (`full_name`) suit prénom + nom ; si seul `full_name` change (administration, invitation), prénom et nom suivent.
create or replace function public.profiles_b_names_sync()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  first_word text;
begin
  if tg_op = 'UPDATE' and (new.first_name is distinct from old.first_name or new.last_name is distinct from old.last_name) then
    new.full_name := btrim(new.first_name || ' ' || new.last_name);
  elsif (tg_op = 'INSERT' and new.first_name = '' and new.last_name = '') or (tg_op = 'UPDATE' and new.full_name is distinct from old.full_name) then
    first_word := split_part(btrim(new.full_name), ' ', 1);
    new.first_name := first_word;
    new.last_name := btrim(substr(btrim(new.full_name), length(first_word) + 1));
  elsif tg_op = 'INSERT' then
    new.full_name := btrim(new.first_name || ' ' || new.last_name);
  end if;
  return new;
end;
$$;

create trigger profiles_b_names_sync
  before insert or update on public.profiles
  for each row execute function public.profiles_b_names_sync();

-- La relance du vendredi tient compte de l'objectif de chaque personne (35 h par défaut).
create or replace function public.late_timesheet_people()
returns table (user_id uuid, email text, full_name text, minutes int)
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select date_trunc('week', (now() at time zone 'Europe/Paris'))::date as week_start
  )
  select p.id, p.email, p.full_name, coalesce(sum(t.duration_minutes), 0)::int as minutes
  from public.profiles p
  cross join bounds b
  left join public.time_entries t
    on t.user_id = p.id and t.work_date >= b.week_start and t.work_date < b.week_start + 7
  where p.email not like 'demo.%@kwark.education'
  group by p.id, p.email, p.full_name, p.weekly_target_minutes
  having coalesce(sum(t.duration_minutes), 0) < p.weekly_target_minutes
  order by p.full_name, p.email;
$$;
