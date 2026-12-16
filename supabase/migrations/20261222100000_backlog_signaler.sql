-- UX-3 : backlog façon Jira (ordre manuel, temps passé par ticket) et bouton « Signaler ».
-- Migration ADDITIVE : une colonne, une colonne d'étiquette, deux fonctions nouvelles, un projet interne.
-- Deux fonctions existantes (liste des projets du helpdesk et des feuilles de temps) sont remplacées
-- pour ne plus proposer le projet interne ; leurs droits ne changent pas.

-- -----------------------------------------------------------------------------
-- 1. Ordre manuel du backlog : tickets.position (vide = ordre habituel priorité puis date)
-- -----------------------------------------------------------------------------
alter table public.tickets add column position double precision;
comment on column public.tickets.position is 'Ordre choisi à la main dans la colonne « À faire » du backlog (vide = tri par priorité puis date).';

grant select (position) on public.tickets to authenticated;
grant update (position) on public.tickets to authenticated;

-- Enregistre l'ordre d'une liste de tickets d'un même projet en une seule opération.
-- Droits de la personne connectée (security invoker) : la RLS décide qui a le droit de modifier.
create or replace function public.reorder_tickets(p_project_id uuid, p_ids uuid[])
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.tickets t
  set position = o.n * 1000
  from unnest(p_ids) with ordinality as o(id, n)
  where t.id = o.id and t.project_id = p_project_id;
$$;
revoke all on function public.reorder_tickets(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_tickets(uuid, uuid[]) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Temps passé par ticket, pour tout un projet (colonne « temps passé / prévu »).
--    Les heures de chacun restent privées (règle M5) : seuls les totaux sortent.
-- -----------------------------------------------------------------------------
create or replace function public.project_time_spent(p_project_id uuid)
returns table (ticket_id uuid, minutes integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.can_work_on_project(p_project_id) then
    raise exception 'Vous n''avez pas accès à ce projet.';
  end if;
  return query
    select te.ticket_id, sum(te.duration_minutes)::integer
    from public.time_entries te
    join public.tickets t on t.id = te.ticket_id and t.deleted_at is null
    where t.project_id = p_project_id
    group by te.ticket_id;
end;
$$;
revoke all on function public.project_time_spent(uuid) from public, anon;
grant execute on function public.project_time_spent(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Projet interne « Cockpit · Retours plateforme » (bouton « Signaler »)
--    Visible des super admins seulement (personne n'en est membre) ; jamais proposé
--    dans le formulaire public ni dans les feuilles de temps.
-- -----------------------------------------------------------------------------
alter table public.projects add column is_system boolean not null default false;
comment on column public.projects.is_system is 'Projet interne géré par Cockpit (retours sur la plateforme) : absent du helpdesk public et des feuilles de temps.';

insert into public.projects (name, description, status, created_by, is_system)
values ('Cockpit · Retours plateforme', 'Retours des équipes sur Cockpit : bugs, données manquantes, fonctionnalités manquantes et idées.', 'actif', null, true);

create or replace function public.list_helpdesk_projects()
returns table (id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.name from public.projects p where p.status = 'actif' and not p.is_system order by lower(p.name);
$$;

create or replace function public.list_timesheet_projects()
returns table (id uuid, name text, status public.project_status)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.name, p.status
  from public.projects p
  where auth.uid() is not null
    and (
      (p.status = 'actif' and not p.is_system and public.can_log_time_on_project(p.id))
      or exists (select 1 from public.time_entries te where te.project_id = p.id and te.user_id = auth.uid())
    )
  order by lower(p.name);
$$;

-- -----------------------------------------------------------------------------
-- 4. Signaler un problème : crée un ticket dans le projet interne, au nom de la personne connectée.
--    Tous les rôles peuvent signaler (un collaborateur ne peut pourtant pas créer de ticket
--    ailleurs) : c'est la seule porte d'entrée, avec des contrôles et une limite de 10 par heure.
-- -----------------------------------------------------------------------------
create or replace function public.report_platform_issue(p_kind text, p_description text, p_page text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_project uuid;
  v_desc text := btrim(coalesce(p_description, ''));
  v_page text := left(btrim(coalesce(p_page, '')), 300);
  v_label text;
  v_type text;
  v_name text;
  v_email text;
  v_recent integer;
  v_number integer;
begin
  if v_uid is null then raise exception 'Connexion requise.'; end if;
  if p_kind not in ('bug', 'donnee', 'fonctionnalite', 'idee') then raise exception 'Type de retour inconnu.'; end if;
  if char_length(v_desc) < 1 or char_length(v_desc) > 5000 then raise exception 'Décrivez le problème en 5 000 caractères maximum.'; end if;

  select id into v_project from public.projects where is_system and status = 'actif' limit 1;
  if v_project is null then raise exception 'Les retours sont momentanément indisponibles.'; end if;

  select count(*) into v_recent from public.tickets
  where project_id = v_project and requester_id = v_uid and created_at > now() - interval '1 hour';
  if v_recent >= 10 then raise exception 'Vous avez déjà envoyé 10 retours cette heure-ci. Réessayez plus tard.'; end if;

  v_label := case p_kind when 'bug' then 'Bug' when 'donnee' then 'Donnée manquante' when 'fonctionnalite' then 'Fonctionnalité manquante' else 'Idée' end;
  v_type := case p_kind when 'bug' then 'bug' when 'donnee' then 'support' else 'evolution' end;
  select coalesce(nullif(btrim(full_name), ''), email), email into v_name, v_email from public.profiles where id = v_uid;

  insert into public.tickets (project_id, title, description, status, priority, source, ticket_type, requester_id, requester_name, requester_email)
  values (
    v_project,
    left('[' || v_label || '] ' || regexp_replace(split_part(v_desc, E'\n', 1), '\s+', ' ', 'g'), 200),
    v_desc || case when v_page <> '' then E'\n\n—\nPage concernée : ' || v_page else '' end,
    'a_faire', 'normale', 'interne', v_type, v_uid, v_name, v_email
  )
  returning ticket_number into v_number;
  return v_number;
end;
$$;
revoke all on function public.report_platform_issue(text, text, text) from public, anon;
grant execute on function public.report_platform_issue(text, text, text) to authenticated;
