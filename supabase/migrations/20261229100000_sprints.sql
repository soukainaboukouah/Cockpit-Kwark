-- V2, lot 2 : sprints (planifié → actif → terminé), un seul sprint actif par projet.
-- Migration ADDITIVE : une table, une colonne, des fonctions et des déclencheurs. Aucune ligne existante modifiée :
-- tous les tickets actuels restent dans le backlog.
-- Fonction existante remplacée à l'identique, avec un ajout : log_ticket_events (changement de sprint).
-- Avant d'appliquer : npm run db:backup.

-- -----------------------------------------------------------------------------
-- 1. Table des sprints
-- -----------------------------------------------------------------------------
create table public.sprints (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null default '' check (char_length(name) between 1 and 80),
  goal text not null default '' check (char_length(goal) <= 500),
  status text not null default 'planifie' check (status in ('planifie', 'actif', 'termine')),
  start_date date,
  end_date date,
  started_at timestamptz,
  completed_at timestamptz,
  report jsonb,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sprints_dates_order check (end_date >= start_date),
  constraint sprints_dates_required check (status = 'planifie' or (start_date is not null and end_date is not null)),
  constraint sprints_report_required check (status <> 'termine' or (report is not null and completed_at is not null))
);

comment on table public.sprints is 'Sprints d''un projet. Le statut ne change que par start_sprint et complete_sprint. Jamais visible d''un collaborateur.';
comment on column public.sprints.report is 'Photo du sprint à sa clôture (tickets, points, temps passé) : ne change plus ensuite.';

-- Un seul sprint actif par projet, garanti par la base même si deux personnes démarrent en même temps.
create unique index sprints_one_active on public.sprints (project_id) where status = 'actif';
create index sprints_project_idx on public.sprints (project_id, created_at);
create index sprints_created_by_idx on public.sprints (created_by);

-- « Sprint 5 » après « Sprint 4 » : nom proposé quand la personne n'en donne pas.
create or replace function public.sprints_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.name := btrim(coalesce(new.name, ''));
  new.goal := btrim(coalesce(new.goal, ''));
  if new.name = '' then
    if tg_op = 'UPDATE' then raise exception 'Donnez un nom au sprint.'; end if;
    select 'Sprint ' || (coalesce(max(substring(s.name from '^Sprint (\d{1,6})$')::integer), 0) + 1) into new.name
    from public.sprints s where s.project_id = new.project_id;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger sprints_before_write before insert or update on public.sprints
  for each row execute function public.sprints_before_write();

alter table public.sprints enable row level security;
revoke all on public.sprints from anon, authenticated;
grant select, delete on public.sprints to authenticated;
grant insert (project_id, name, goal) on public.sprints to authenticated;
-- Ni le statut ni le rapport : ils passent par start_sprint et complete_sprint.
grant update (name, goal, start_date, end_date) on public.sprints to authenticated;

create policy sprints_select on public.sprints for select to authenticated
  using ((select public.can_work_on_project(project_id)));
create policy sprints_insert on public.sprints for insert to authenticated
  with check ((select public.can_work_on_project(project_id)) and (select public.project_is_active(project_id)));
-- Un sprint terminé ne se modifie plus ; seul un sprint planifié se supprime (ses tickets reviennent au backlog).
create policy sprints_update on public.sprints for update to authenticated
  using (status <> 'termine' and (select public.can_work_on_project(project_id)) and (select public.project_is_active(project_id)))
  with check (status <> 'termine' and (select public.can_work_on_project(project_id)) and (select public.project_is_active(project_id)));
create policy sprints_delete on public.sprints for delete to authenticated
  using (status = 'planifie' and (select public.can_work_on_project(project_id)) and (select public.project_is_active(project_id)));

alter publication supabase_realtime add table public.sprints;

-- -----------------------------------------------------------------------------
-- 2. Sprint d'un ticket (vide = backlog)
-- -----------------------------------------------------------------------------
alter table public.tickets add column sprint_id uuid references public.sprints (id) on delete set null;
comment on column public.tickets.sprint_id is 'Sprint du ticket (vide = backlog). Jamais rempli pour une Epic ; une sous-tâche suit toujours le sprint de son parent.';
create index tickets_sprint_idx on public.tickets (sprint_id);
grant select (sprint_id), insert (sprint_id), update (sprint_id) on public.tickets to authenticated;

create or replace function public.tickets_check_sprint()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sprint record;
begin
  -- Une sous-tâche n'a pas de sprint à elle. La jointure évite de reprendre un sprint en cours de suppression.
  if new.issue_type = 'sous_tache' then
    select s.id into new.sprint_id
    from public.tickets p join public.sprints s on s.id = p.sprint_id
    where p.id = new.parent_id;
    return new;
  end if;

  if new.issue_type = 'epic' then
    if new.sprint_id is not null and (tg_op = 'INSERT' or new.sprint_id is distinct from old.sprint_id) then
      raise exception 'Une Epic ne va pas dans un sprint : ajoutez plutôt ses tickets.';
    end if;
    new.sprint_id := null;
    return new;
  end if;

  if new.sprint_id is null then return new; end if;

  -- Verrou partagé : le sprint ne peut pas se terminer pendant qu'on y ajoute un ticket.
  select s.project_id, s.status into sprint from public.sprints s where s.id = new.sprint_id for share;
  if tg_op = 'INSERT' or new.sprint_id is distinct from old.sprint_id then
    if not found or sprint.project_id <> new.project_id then
      raise exception 'Le sprint doit être dans le même projet que le ticket.';
    end if;
    if sprint.status = 'termine' then
      raise exception 'Ce sprint est terminé : il ne peut plus recevoir de ticket.';
    end if;
  elsif sprint.project_id <> new.project_id
     -- Ticket rouvert (ou restauré non terminé) alors que son sprint est clos : il revient au backlog.
     or (sprint.status = 'termine' and new.status <> 'fait' and new.deleted_at is null) then
    new.sprint_id := null;
  end if;
  return new;
end;
$$;
-- Après « tickets_check_hierarchy » (ordre alphabétique) : le parent est déjà contrôlé.
create trigger tickets_check_sprint
  before insert or update of sprint_id, parent_id, issue_type, project_id, status, deleted_at on public.tickets
  for each row execute function public.tickets_check_sprint();

create or replace function public.tickets_sync_subtask_sprint()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.tickets set sprint_id = new.sprint_id where parent_id = new.id and issue_type = 'sous_tache';
  return null;
end;
$$;
create trigger tickets_sync_subtask_sprint
  after update on public.tickets
  for each row when (old.sprint_id is distinct from new.sprint_id and new.issue_type <> 'sous_tache')
  execute function public.tickets_sync_subtask_sprint();

revoke all on function public.sprints_before_write(), public.tickets_check_sprint(), public.tickets_sync_subtask_sprint() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Temps passé : seulement un total, jamais les heures de chacun (règle M5).
--    Heures saisies à partir du début du sprint : celles d'avant appartiennent au sprint précédent.
-- -----------------------------------------------------------------------------
create or replace function public.sprint_time_spent(p_sprint_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s record;
  total integer;
begin
  select project_id, start_date into s from public.sprints where id = p_sprint_id;
  if not found or not public.can_work_on_project(s.project_id) then
    raise exception 'Vous n''avez pas accès à ce sprint.';
  end if;
  select coalesce(sum(te.duration_minutes), 0)::integer into total
  from public.time_entries te
  join public.tickets t on t.id = te.ticket_id and t.deleted_at is null
  where t.sprint_id = p_sprint_id and te.work_date >= s.start_date;
  return total;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Démarrer et terminer
-- -----------------------------------------------------------------------------
create or replace function public.start_sprint(p_sprint_id uuid, p_name text, p_goal text, p_start_date date, p_end_date date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  other text;
begin
  select id, project_id, status into s from public.sprints where id = p_sprint_id for update;
  if not found or not public.can_work_on_project(s.project_id) then
    raise exception 'Vous n''avez pas accès à ce sprint.';
  end if;
  if not public.project_is_active(s.project_id) then raise exception 'Ce projet est archivé : il est en lecture seule.'; end if;
  if s.status <> 'planifie' then raise exception 'Ce sprint a déjà été démarré.'; end if;
  if p_start_date is null or p_end_date is null then raise exception 'Choisissez les dates du sprint.'; end if;
  if p_end_date < p_start_date then raise exception 'La date de fin doit être après la date de début.'; end if;
  select name into other from public.sprints where project_id = s.project_id and status = 'actif';
  if found then raise exception 'Un sprint est déjà en cours (%). Terminez-le d''abord.', other; end if;
  if not exists (select 1 from public.tickets where sprint_id = p_sprint_id and deleted_at is null and issue_type <> 'sous_tache') then
    raise exception 'Ajoutez au moins un ticket avant de démarrer le sprint.';
  end if;
  begin
    update public.sprints
    set name = p_name, goal = p_goal, start_date = p_start_date, end_date = p_end_date, status = 'actif', started_at = now()
    where id = p_sprint_id;
  exception when unique_violation then
    raise exception 'Un autre sprint vient d''être démarré dans ce projet.';
  end;
end;
$$;

-- Clôture : photo du sprint, puis déplacement des tickets non terminés. p_target : « backlog », « nouveau » ou
-- l'identifiant d'un sprint planifié du même projet. Tout se fait en une seule opération.
create or replace function public.complete_sprint(p_sprint_id uuid, p_target text default 'backlog')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  target uuid;
  target_name text := 'Backlog';
  unfinished integer;
  snapshot jsonb;
begin
  select * into s from public.sprints where id = p_sprint_id for update;
  if not found or not public.can_work_on_project(s.project_id) then
    raise exception 'Vous n''avez pas accès à ce sprint.';
  end if;
  if not public.project_is_active(s.project_id) then raise exception 'Ce projet est archivé : il est en lecture seule.'; end if;
  if s.status <> 'actif' then raise exception 'Ce sprint n''est pas en cours.'; end if;

  select count(*) into unfinished from public.tickets
  where sprint_id = p_sprint_id and deleted_at is null and issue_type <> 'sous_tache' and status <> 'fait';

  if unfinished > 0 then
    if p_target = 'nouveau' then
      insert into public.sprints (project_id) values (s.project_id) returning id, name into target, target_name;
    elsif p_target is distinct from 'backlog' then
      select id, name into target, target_name from public.sprints
      where id::text = p_target and project_id = s.project_id and status = 'planifie' for share;
      if not found then raise exception 'Le sprint choisi pour les tickets restants n''existe plus.'; end if;
    end if;
  end if;

  select jsonb_build_object(
    'total_tickets', count(*),
    'done_tickets', count(*) filter (where t.status = 'fait'),
    'total_points', coalesce(sum(t.story_points), 0),
    'done_points', coalesce(sum(t.story_points) filter (where t.status = 'fait'), 0),
    'spent_minutes', public.sprint_time_spent(p_sprint_id),
    -- Temps prévu du ticket, sinon somme de ses sous-tâches (jamais les deux).
    'planned_minutes', coalesce(sum(coalesce(t.estimate_minutes, (
      select sum(c.estimate_minutes) from public.tickets c where c.parent_id = t.id and c.issue_type = 'sous_tache' and c.deleted_at is null))), 0),
    'moved_to', case when unfinished > 0 then target_name end,
    'tickets', coalesce(jsonb_agg(jsonb_build_object(
      'number', t.ticket_number, 'title', t.title, 'type', t.issue_type, 'status', t.status, 'points', t.story_points
    ) order by (t.status = 'fait') desc, t.ticket_number), '[]'::jsonb)
  ) into snapshot
  from public.tickets t
  where t.sprint_id = p_sprint_id and t.deleted_at is null and t.issue_type <> 'sous_tache';

  update public.tickets set sprint_id = target
  where sprint_id = p_sprint_id and deleted_at is null and issue_type <> 'sous_tache' and status <> 'fait';
  update public.sprints set status = 'termine', completed_at = now(), report = snapshot where id = p_sprint_id;
end;
$$;

revoke all on function public.sprint_time_spent(uuid), public.start_sprint(uuid, text, text, date, date), public.complete_sprint(uuid, text) from public, anon;
grant execute on function public.sprint_time_spent(uuid), public.start_sprint(uuid, text, text, date, date), public.complete_sprint(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Historique du ticket : changement de sprint
-- -----------------------------------------------------------------------------
alter table public.ticket_events drop constraint ticket_events_kind_check;
alter table public.ticket_events add constraint ticket_events_kind_check
  check (kind in ('cree', 'statut', 'priorite', 'assigne', 'type', 'echeance', 'estimation', 'categorie', 'titre', 'points', 'parent', 'sprint'));

create or replace function public.log_ticket_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  actor_label text;
  old_name text;
  new_name text;
begin
  if actor is not null then
    select coalesce(nullif(btrim(full_name), ''), split_part(email, '@', 1)) into actor_label from public.profiles where id = actor;
  end if;

  if tg_op = 'INSERT' then
    insert into public.ticket_events (ticket_id, actor_id, actor_name, kind, to_value) values (new.id, actor, actor_label, 'cree', new.source);
    return new;
  end if;

  if new.title is distinct from old.title then
    insert into public.ticket_events (ticket_id, actor_id, actor_name, kind, from_value, to_value) values (new.id, actor, actor_label, 'titre', old.title, new.title);
  end if;
  if new.status is distinct from old.status then
    insert into public.ticket_events (ticket_id, actor_id, actor_name, kind, from_value, to_value) values (new.id, actor, actor_label, 'statut', old.status::text, new.status::text);
  end if;
  if new.priority is distinct from old.priority then
    insert into public.ticket_events (ticket_id, actor_id, actor_name, kind, from_value, to_value) values (new.id, actor, actor_label, 'priorite', old.priority::text, new.priority::text);
  end if;
  if new.assignee_id is distinct from old.assignee_id then
    select coalesce(nullif(btrim(full_name), ''), split_part(email, '@', 1)) into old_name from public.profiles where id = old.assignee_id;
    select coalesce(nullif(btrim(full_name), ''), split_part(email, '@', 1)) into new_name from public.profiles where id = new.assignee_id;
    insert into public.ticket_events (ticket_id, actor_id, actor_name, kind, from_value, to_value) values (new.id, actor, actor_label, 'assigne', old_name, new_name);
  end if;
  if new.ticket_type is distinct from old.ticket_type then
    insert into public.ticket_events (ticket_id, actor_id, actor_name, kind, from_value, to_value) values (new.id, actor, actor_label, 'type', old.ticket_type, new.ticket_type);
  end if;
  if new.due_date is distinct from old.due_date then
    insert into public.ticket_events (ticket_id, actor_id, actor_name, kind, from_value, to_value) values (new.id, actor, actor_label, 'echeance', old.due_date::text, new.due_date::text);
  end if;
  if new.estimate_minutes is distinct from old.estimate_minutes then
    insert into public.ticket_events (ticket_id, actor_id, actor_name, kind, from_value, to_value) values (new.id, actor, actor_label, 'estimation', old.estimate_minutes::text, new.estimate_minutes::text);
  end if;
  if new.category is distinct from old.category then
    insert into public.ticket_events (ticket_id, actor_id, actor_name, kind, from_value, to_value) values (new.id, actor, actor_label, 'categorie', old.category, new.category);
  end if;
  -- Lot 1 (V2) : type Jira, story points, rattachement.
  if new.issue_type is distinct from old.issue_type then
    insert into public.ticket_events (ticket_id, actor_id, actor_name, kind, from_value, to_value) values (new.id, actor, actor_label, 'type', old.issue_type, new.issue_type);
  end if;
  if new.story_points is distinct from old.story_points then
    insert into public.ticket_events (ticket_id, actor_id, actor_name, kind, from_value, to_value) values (new.id, actor, actor_label, 'points', old.story_points::text, new.story_points::text);
  end if;
  if new.parent_id is distinct from old.parent_id then
    select ticket_number::text into old_name from public.tickets where id = old.parent_id;
    select ticket_number::text into new_name from public.tickets where id = new.parent_id;
    insert into public.ticket_events (ticket_id, actor_id, actor_name, kind, from_value, to_value) values (new.id, actor, actor_label, 'parent', old_name, new_name);
  end if;
  -- Lot 2 (V2) : sprint. Une sous-tâche suit toujours son parent : inutile de l'écrire deux fois.
  if new.sprint_id is distinct from old.sprint_id and new.issue_type <> 'sous_tache' then
    select name into old_name from public.sprints where id = old.sprint_id;
    select name into new_name from public.sprints where id = new.sprint_id;
    insert into public.ticket_events (ticket_id, actor_id, actor_name, kind, from_value, to_value) values (new.id, actor, actor_label, 'sprint', old_name, new_name);
  end if;
  return new;
end;
$$;
