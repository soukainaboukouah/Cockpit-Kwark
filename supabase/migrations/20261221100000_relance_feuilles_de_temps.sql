-- M11 : relance automatique des feuilles de temps incomplètes + journal des automatisations.
-- Migration ADDITIVE (nouvelles tables et fonctions ; la seule modification d'existant est l'élargissement
-- de la liste des types de notification).
-- Avant d'appliquer : npm run db:backup.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- -----------------------------------------------------------------------------
-- 1. Journal des automatisations (une ligne par exécution d'une tâche planifiée ou lancée à la main)
-- -----------------------------------------------------------------------------
create table public.automation_runs (
  id uuid primary key default gen_random_uuid(),
  task text not null check (task in ('relance_feuilles_de_temps')),
  trigger text not null check (trigger in ('planifie', 'manuel')),
  status text not null check (status in ('ok', 'partiel', 'echec')),
  result text not null,
  people_count int not null default 0,
  emails_sent int not null default 0,
  emails_failed int not null default 0,
  started_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table public.automation_runs is
  'Journal des automatisations (relance des feuilles de temps…). Lecture : super admins. Écriture : serveur seulement.';

create index automation_runs_recent_idx on public.automation_runs (created_at desc);

alter table public.automation_runs enable row level security;
revoke all on public.automation_runs from anon, authenticated;
grant select on public.automation_runs to authenticated;

create policy automation_runs_select_super_admin on public.automation_runs
  for select to authenticated using (public.is_super_admin());

-- -----------------------------------------------------------------------------
-- 2. Secret interne partagé entre la tâche planifiée et l'Edge Function.
--    Généré ici, au moment de l'application de la migration : il n'est dans aucun fichier du dépôt.
--    RLS activée SANS politique : personne côté application ne peut le lire (seuls postgres et le serveur).
-- -----------------------------------------------------------------------------
create table public.internal_secrets (
  name text primary key,
  value text not null
);

alter table public.internal_secrets enable row level security;
revoke all on public.internal_secrets from anon, authenticated;

insert into public.internal_secrets (name, value)
values ('cron_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));

-- -----------------------------------------------------------------------------
-- 3. Un nouveau type de notification : la relance
-- -----------------------------------------------------------------------------
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check
  check (type in ('nouveau_ticket_helpdesk', 'assignation', 'relance_feuille_de_temps'));

-- -----------------------------------------------------------------------------
-- 4. Qui est en retard ? Toute personne dont les heures de la semaine en cours (lundi → dimanche,
--    heure de Paris) n'atteignent pas 35 h. Les comptes de démonstration (demo.*) sont ignorés.
--    Réservé au serveur.
-- -----------------------------------------------------------------------------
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
  group by p.id, p.email, p.full_name
  having coalesce(sum(t.duration_minutes), 0) < 35 * 60
  order by p.full_name, p.email;
$$;

revoke all on function public.late_timesheet_people() from public, anon, authenticated;
grant execute on function public.late_timesheet_people() to service_role;

-- -----------------------------------------------------------------------------
-- 5. Tâche planifiée : chaque vendredi à 16 h (heure de Paris).
--    pg_cron raisonne en UTC : on se réveille à 14 h et à 15 h UTC (été / hiver) et la fonction ne
--    continue que s'il est bien 16 h à Paris. Elle appelle l'Edge Function avec le secret interne.
-- -----------------------------------------------------------------------------
create or replace function public.run_timesheet_reminders_cron()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  secret text;
begin
  if extract(hour from (now() at time zone 'Europe/Paris')) <> 16 then
    return;
  end if;
  select value into secret from public.internal_secrets where name = 'cron_secret';
  perform net.http_post(
    url := 'https://xhoeggbqzrxdlclchrud.supabase.co/functions/v1/timesheet-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', secret),
    body := jsonb_build_object('trigger', 'planifie'),
    timeout_milliseconds := 20000
  );
end;
$$;

revoke all on function public.run_timesheet_reminders_cron() from public, anon, authenticated;

select cron.schedule(
  'relance-feuilles-de-temps',
  '0 14,15 * * 5',
  $job$select public.run_timesheet_reminders_cron()$job$
);
