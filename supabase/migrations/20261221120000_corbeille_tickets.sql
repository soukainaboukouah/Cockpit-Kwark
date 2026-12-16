-- M13 : corbeille des tickets (suppression réversible, purge automatique à 30 jours).
-- Migration ADDITIVE : deux colonnes, une politique, des fonctions et une tâche planifiée.
-- Seuls élargissements d'existant : la liste des tâches autorisées du journal des automatisations.
-- Avant d'appliquer : npm run db:backup.

-- -----------------------------------------------------------------------------
-- 1. Colonnes : qui a supprimé, et quand (NULL = ticket normal)
-- -----------------------------------------------------------------------------
alter table public.tickets
  add column deleted_at timestamptz,
  add column deleted_by uuid references public.profiles (id) on delete set null;

comment on column public.tickets.deleted_at is 'Date de mise à la corbeille (NULL = ticket normal). Purge définitive après 30 jours.';
comment on column public.tickets.deleted_by is 'Personne qui a mis le ticket à la corbeille.';

create index tickets_deleted_idx on public.tickets (deleted_at) where deleted_at is not null;

-- -----------------------------------------------------------------------------
-- 2. Un ticket à la corbeille disparaît PARTOUT pour tout le monde (listes, tableau de bord,
--    « Mon travail », « Mes demandes »…) : politique RESTRICTIVE, qui s'ajoute aux règles existantes.
--    La corbeille se lit uniquement par la fonction list_trash().
-- -----------------------------------------------------------------------------
create policy tickets_hide_deleted on public.tickets
  as restrictive for select
  using (deleted_at is null);

-- Les deux colonnes ne se changent que par les fonctions ci-dessous (jamais par une requête directe).
create or replace function public.tickets_protect_trash_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.deleted_at is distinct from old.deleted_at or new.deleted_by is distinct from old.deleted_by)
     and auth.role() = 'authenticated'
     and coalesce(current_setting('cockpit.trash', true), '') <> 'on' then
    raise exception 'La corbeille se gère depuis la liste des tickets.';
  end if;
  return new;
end;
$$;

create trigger tickets_protect_trash_columns
  before update on public.tickets
  for each row execute function public.tickets_protect_trash_columns();

-- -----------------------------------------------------------------------------
-- 3. Fonctions (réservées aux personnes connectées ; les droits sont vérifiés dedans)
-- -----------------------------------------------------------------------------

-- Mettre un ticket à la corbeille : super admins et membres du projet.
create or replace function public.trash_ticket(p_ticket_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pid uuid;
begin
  select project_id into pid from public.tickets where id = p_ticket_id and deleted_at is null;
  if pid is null then
    raise exception 'Ticket introuvable.';
  end if;
  if not public.can_work_on_project(pid) then
    raise exception 'Vous n’avez pas les droits pour supprimer ce ticket.';
  end if;
  perform set_config('cockpit.trash', 'on', true);
  update public.tickets set deleted_at = now(), deleted_by = auth.uid() where id = p_ticket_id;
end;
$$;

-- Restaurer : mêmes droits que pour supprimer.
create or replace function public.restore_ticket(p_ticket_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pid uuid;
begin
  select project_id into pid from public.tickets where id = p_ticket_id and deleted_at is not null;
  if pid is null then
    raise exception 'Ce ticket n’est pas dans la corbeille.';
  end if;
  if not public.can_work_on_project(pid) then
    raise exception 'Vous n’avez pas les droits pour restaurer ce ticket.';
  end if;
  perform set_config('cockpit.trash', 'on', true);
  update public.tickets set deleted_at = null, deleted_by = null where id = p_ticket_id;
end;
$$;

-- Supprimer définitivement : super admins seulement, et seulement un ticket déjà à la corbeille.
create or replace function public.purge_ticket(p_ticket_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_super_admin() then
    raise exception 'Seule une super admin peut supprimer définitivement un ticket.';
  end if;
  delete from public.tickets where id = p_ticket_id and deleted_at is not null;
  if not found then
    raise exception 'Ce ticket n’est pas dans la corbeille.';
  end if;
end;
$$;

-- Contenu de la corbeille : super admins (tout) et membres (leurs projets). Un collaborateur n'en voit aucun.
create or replace function public.list_trash()
returns table (
  id uuid, ticket_number int, title text, project_id uuid, project_name text,
  deleted_at timestamptz, deleted_by_name text, days_left int
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.ticket_number, t.title, t.project_id, p.name, t.deleted_at,
         coalesce(nullif(trim(u.full_name), ''), u.email),
         greatest(0, 30 - floor(extract(epoch from (now() - t.deleted_at)) / 86400)::int)
  from public.tickets t
  join public.projects p on p.id = t.project_id
  left join public.profiles u on u.id = t.deleted_by
  where t.deleted_at is not null and public.can_work_on_project(t.project_id)
  order by t.deleted_at desc;
$$;

-- -----------------------------------------------------------------------------
-- 4. Purge automatique à 30 jours, écrite dans le journal des automatisations
-- -----------------------------------------------------------------------------
alter table public.automation_runs drop constraint automation_runs_task_check;
alter table public.automation_runs
  add constraint automation_runs_task_check
  check (task in ('relance_feuilles_de_temps', 'purge_corbeille'));

create or replace function public.purge_expired_trash(p_trigger text default 'planifie')
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int;
begin
  -- Depuis l'application, seule une super admin peut lancer la purge, et seulement « à la main ».
  if auth.role() = 'authenticated' and (p_trigger <> 'manuel' or not public.is_super_admin()) then
    raise exception 'Seule une super admin peut lancer cette tâche.';
  end if;
  delete from public.tickets where deleted_at is not null and deleted_at < now() - interval '30 days';
  get diagnostics n = row_count;
  insert into public.automation_runs (task, trigger, status, result, people_count, started_by)
  values (
    'purge_corbeille', case when p_trigger = 'manuel' then 'manuel' else 'planifie' end, 'ok',
    case when n = 0 then 'Aucun ticket à supprimer : la corbeille ne contient rien de plus ancien que 30 jours.'
         else n || case when n > 1 then ' tickets supprimés définitivement' else ' ticket supprimé définitivement' end || ' (à la corbeille depuis plus de 30 jours).' end,
    n, case when p_trigger = 'manuel' then auth.uid() end
  );
  return n;
end;
$$;

revoke all on function public.trash_ticket(uuid), public.restore_ticket(uuid), public.purge_ticket(uuid), public.list_trash(), public.purge_expired_trash(text) from public, anon;
grant execute on function public.trash_ticket(uuid), public.restore_ticket(uuid), public.purge_ticket(uuid), public.list_trash() to authenticated;
-- « Lancer maintenant » (super admin, depuis Administration → Automatisations) ; le cron tourne avec les droits du serveur.
grant execute on function public.purge_expired_trash(text) to authenticated;

select cron.schedule('purge-corbeille', '30 3 * * *', $job$select public.purge_expired_trash('planifie')$job$);
