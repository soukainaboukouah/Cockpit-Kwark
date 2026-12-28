-- V2, lot 1 : types façon Jira, story points, sous-tickets, liens entre tickets.
-- Migration ADDITIVE : trois colonnes, une table, des déclencheurs. Aucune colonne ni ligne supprimée.
-- Fonctions existantes remplacées à l'identique, avec un ajout : get_dashboard (sans les Epics), log_ticket_events
-- (nouveaux champs), report_platform_issue (nouveau type), trash_ticket et restore_ticket (sous-tâches).
-- Avant d'appliquer : npm run db:backup.

-- -----------------------------------------------------------------------------
-- 1. Colonnes : type, ticket parent, story points
-- -----------------------------------------------------------------------------
alter table public.tickets
  add column issue_type text not null default 'tache',
  add column parent_id uuid references public.tickets (id) on delete set null,
  add column story_points smallint;

alter table public.tickets
  add constraint tickets_issue_type_check check (issue_type in ('epic', 'story', 'tache', 'bug', 'sous_tache')),
  add constraint tickets_story_points_check check (story_points is null or story_points in (1, 2, 3, 5, 8, 13));

comment on column public.tickets.issue_type is 'Type du ticket : epic, story, tache, bug ou sous_tache. Remplace ticket_type à l''écran.';
comment on column public.tickets.parent_id is 'Ticket parent : une Epic (pour une Story, une Tâche ou un Bug), ou une Story, une Tâche ou un Bug (pour une sous-tâche).';
comment on column public.tickets.story_points is 'Effort estimé (1, 2, 3, 5, 8, 13). Vide = à estimer en équipe (« ? »).';
comment on column public.tickets.ticket_type is 'Ancien type (avant la V2), gardé pour l''historique. Le type utilisé par l''application est issue_type.';

create index tickets_parent_idx on public.tickets (parent_id);

-- Droits par colonne : comme les autres champs « métier ». La RLS décide toujours QUI peut lire ou modifier un ticket.
grant select (issue_type, parent_id, story_points) on public.tickets to authenticated;
grant insert (issue_type, parent_id, story_points) on public.tickets to authenticated;
grant update (issue_type, parent_id, story_points) on public.tickets to authenticated;

-- Reprise des anciens types : bug → Bug, évolution → Story, tout le reste → Tâche (valeur par défaut).
-- Déclencheurs suspendus : ni date de mise à jour changée, ni ligne d'historique parasite.
alter table public.tickets disable trigger user;
update public.tickets
set issue_type = case ticket_type when 'bug' then 'bug' else 'story' end
where ticket_type in ('bug', 'evolution');
alter table public.tickets enable trigger user;

-- -----------------------------------------------------------------------------
-- 2. Hiérarchie : la base refuse tout rattachement incohérent, quel que soit l'écran
-- -----------------------------------------------------------------------------
create or replace function public.tickets_check_hierarchy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent record;
begin
  if new.parent_id is null then
    if new.issue_type = 'sous_tache' then
      raise exception 'Une sous-tâche doit être rattachée à un ticket (Story, Tâche ou Bug).';
    end if;
  else
    if new.issue_type = 'epic' then
      raise exception 'Une Epic ne peut pas avoir de ticket parent.';
    end if;
    -- Verrou partagé : le parent ne peut pas changer de type ni partir à la corbeille pendant le rattachement.
    select t.issue_type, t.project_id, t.deleted_at into parent from public.tickets t where t.id = new.parent_id for share;
    if not found or parent.project_id <> new.project_id then
      raise exception 'Le ticket parent doit être dans le même projet.';
    end if;
    if parent.deleted_at is not null then
      raise exception 'Le ticket parent est dans la corbeille.';
    end if;
    if new.issue_type = 'sous_tache' and parent.issue_type not in ('story', 'tache', 'bug') then
      raise exception 'Le ticket parent d''une sous-tâche doit être une Story, une Tâche ou un Bug.';
    end if;
    if new.issue_type <> 'sous_tache' and parent.issue_type <> 'epic' then
      raise exception 'Le ticket parent doit être une Epic.';
    end if;
  end if;

  -- Un ticket qui a déjà des enfants (même à la corbeille) ne change pas de niveau ni de projet.
  if tg_op = 'UPDATE' then
    if (new.issue_type in ('epic', 'sous_tache') or new.project_id <> old.project_id)
       and exists (select 1 from public.tickets c where c.parent_id = new.id and c.issue_type = 'sous_tache') then
      raise exception 'Ce ticket a des sous-tâches (peut-être à la corbeille) : il doit rester une Story, une Tâche ou un Bug.';
    end if;
    if (new.issue_type <> 'epic' or new.project_id <> old.project_id)
       and exists (select 1 from public.tickets c where c.parent_id = new.id and c.issue_type <> 'sous_tache') then
      raise exception 'Cette Epic contient des tickets : détachez-les avant de changer son type.';
    end if;
  end if;
  return new;
end;
$$;

create trigger tickets_check_hierarchy
  before insert or update of issue_type, parent_id, project_id on public.tickets
  for each row execute function public.tickets_check_hierarchy();

-- Suppression définitive : les sous-tâches partent avec leur parent ; les tickets d'une Epic sont seulement détachés
-- (« on delete set null » de la clé étrangère). Le nom commence par une majuscule EXPRÈS : PostgreSQL lance les
-- déclencheurs par ordre alphabétique, et celui-ci doit passer avant ceux de la clé étrangère (« RI_… »).
create or replace function public.tickets_delete_subtasks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.tickets where parent_id = old.id and issue_type = 'sous_tache';
  return null;
end;
$$;

create trigger "A_tickets_delete_subtasks"
  after delete on public.tickets
  for each row execute function public.tickets_delete_subtasks();

revoke all on function public.tickets_check_hierarchy(), public.tickets_delete_subtasks() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Corbeille : un parent emmène ses sous-tâches, une Epic détache ses tickets
-- -----------------------------------------------------------------------------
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
  -- Même date que le parent : c'est elle qui permet de les restaurer ensemble.
  update public.tickets set deleted_at = now(), deleted_by = auth.uid()
  where parent_id = p_ticket_id and issue_type = 'sous_tache' and deleted_at is null;
  update public.tickets set parent_id = null
  where parent_id = p_ticket_id and issue_type <> 'sous_tache';
end;
$$;

create or replace function public.restore_ticket(p_ticket_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pid uuid;
  trashed_at timestamptz;
  parent_number integer;
begin
  select project_id, deleted_at into pid, trashed_at from public.tickets where id = p_ticket_id and deleted_at is not null;
  if pid is null then
    raise exception 'Ce ticket n’est pas dans la corbeille.';
  end if;
  if not public.can_work_on_project(pid) then
    raise exception 'Vous n’avez pas les droits pour restaurer ce ticket.';
  end if;
  select p.ticket_number into parent_number
  from public.tickets t join public.tickets p on p.id = t.parent_id
  where t.id = p_ticket_id and p.deleted_at is not null;
  if parent_number is not null then
    raise exception 'Restaurez d’abord le ticket parent n° %.', parent_number;
  end if;
  perform set_config('cockpit.trash', 'on', true);
  update public.tickets set deleted_at = null, deleted_by = null where id = p_ticket_id;
  -- Les sous-tâches parties en même temps reviennent ; celles supprimées avant restent à la corbeille.
  update public.tickets set deleted_at = null, deleted_by = null
  where parent_id = p_ticket_id and issue_type = 'sous_tache' and deleted_at = trashed_at;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Historique : story points et rattachement
-- -----------------------------------------------------------------------------
alter table public.ticket_events drop constraint ticket_events_kind_check;
alter table public.ticket_events add constraint ticket_events_kind_check
  check (kind in ('cree', 'statut', 'priorite', 'assigne', 'type', 'echeance', 'estimation', 'categorie', 'titre', 'points', 'parent'));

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
  return new;
end;
$$;


-- -----------------------------------------------------------------------------
-- 5. Liens entre tickets : une ligne par lien, l'inverse est calculé à l'affichage
-- -----------------------------------------------------------------------------
create table public.ticket_links (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.tickets (id) on delete cascade,
  target_id uuid not null references public.tickets (id) on delete cascade,
  kind text not null check (kind in ('bloque', 'doublon', 'lie', 'cause')),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint ticket_links_not_self check (source_id <> target_id)
);

comment on table public.ticket_links is 'Liens entre tickets, lus de la source vers la cible (« source bloque cible »). L''inverse (« est bloqué par ») est calculé à l''affichage. Jamais visible d''un collaborateur.';

-- Un seul lien d'un type donné entre deux tickets, dans un sens OU dans l'autre.
create unique index ticket_links_unique_pair on public.ticket_links (kind, least(source_id, target_id), greatest(source_id, target_id));
create index ticket_links_source_idx on public.ticket_links (source_id);
create index ticket_links_target_idx on public.ticket_links (target_id);
create index ticket_links_created_by_idx on public.ticket_links (created_by);

alter table public.ticket_links enable row level security;
revoke all on public.ticket_links from anon, authenticated;
grant select, delete on public.ticket_links to authenticated;
grant insert (source_id, target_id, kind) on public.ticket_links to authenticated;

-- Il faut travailler sur les DEUX tickets (les sous-requêtes appliquent aussi la RLS des tickets : corbeille masquée).
create policy ticket_links_select on public.ticket_links for select to authenticated
  using (
    exists (select 1 from public.tickets t where t.id = source_id and public.can_work_on_project(t.project_id))
    and exists (select 1 from public.tickets t where t.id = target_id and public.can_work_on_project(t.project_id))
  );
create policy ticket_links_insert on public.ticket_links for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (select 1 from public.tickets t where t.id = source_id and public.can_work_on_project(t.project_id))
    and exists (select 1 from public.tickets t where t.id = target_id and public.can_work_on_project(t.project_id))
  );
create policy ticket_links_delete on public.ticket_links for delete to authenticated
  using (
    exists (select 1 from public.tickets t where t.id = source_id and public.can_work_on_project(t.project_id))
    and exists (select 1 from public.tickets t where t.id = target_id and public.can_work_on_project(t.project_id))
  );

alter publication supabase_realtime add table public.ticket_links;

-- -----------------------------------------------------------------------------
-- 6. Tableau de bord : mêmes calculs, sans les Epics (décision 4 du plan V2)
-- -----------------------------------------------------------------------------
create or replace function public.get_dashboard(p_project_id uuid default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_role public.user_role;
  v_today date := (now() at time zone 'Europe/Paris')::date;
  v_week_start date;
  v_month_start date;
  v_cards jsonb;
  v_open_by_project jsonb;
  v_hours_by_project jsonb;
  v_weekly jsonb;
begin
  v_week_start := v_today - (extract(isodow from v_today)::int - 1);
  v_month_start := date_trunc('month', v_today)::date;

  select role into v_role from public.profiles where id = auth.uid();
  if v_role is null or v_role not in ('membre', 'super_admin') then
    raise exception 'Le tableau de bord est réservé aux membres et aux super admins.';
  end if;

  -- Un projet filtré doit être visible : sinon on ne révèle rien (même pas qu'il existe).
  if p_project_id is not null and not exists (select 1 from public.projects where id = p_project_id) then
    raise exception 'Ce projet est introuvable ou vous n’y avez pas accès.';
  end if;

  select jsonb_build_object(
    'open', count(*) filter (where status <> 'fait'),
    'new_requests_week', count(*) filter (where source = 'helpdesk' and (created_at at time zone 'Europe/Paris')::date >= v_week_start),
    'urgent_open', count(*) filter (where priority = 'urgente' and status <> 'fait'),
    'blocked', count(*) filter (where status = 'bloque')
  ) into v_cards
  from public.tickets
  where issue_type <> 'epic' and (p_project_id is null or project_id = p_project_id);

  v_cards := v_cards || jsonb_build_object('month_minutes', (
    select coalesce(sum(duration_minutes), 0)::int
    from public.time_entries
    where work_date >= v_month_start and work_date < (v_month_start + interval '1 month')::date
      and (p_project_id is null or project_id = p_project_id)
  ));

  -- Tickets ouverts par projet : les projets actifs (même à zéro) et les archivés qui ont encore des tickets ouverts.
  select coalesce(jsonb_agg(jsonb_build_object('project_id', x.id, 'name', x.name, 'open', x.n) order by x.n desc, x.name), '[]'::jsonb)
  into v_open_by_project
  from (
    select p.id, p.name, count(t.id)::int as n
    from public.projects p
    left join public.tickets t on t.project_id = p.id and t.status <> 'fait' and t.issue_type <> 'epic'
    where p_project_id is null or p.id = p_project_id
    group by p.id, p.name, p.status
    having p.status = 'actif' or count(t.id) > 0
  ) x;

  -- Heures du mois par projet (« Hors projet » à part). Le nom n'est lisible que si le projet l'est.
  select coalesce(jsonb_agg(jsonb_build_object('project_id', h.project_id, 'name', h.name, 'minutes', h.minutes) order by h.minutes desc, h.name), '[]'::jsonb)
  into v_hours_by_project
  from (
    select te.project_id,
           case when te.project_id is null then 'Hors projet' else coalesce(p.name, 'Projet non accessible') end as name,
           sum(te.duration_minutes)::int as minutes
    from public.time_entries te
    left join public.projects p on p.id = te.project_id
    where te.work_date >= v_month_start
      and te.work_date < (v_month_start + interval '1 month')::date
      and (p_project_id is null or te.project_id = p_project_id)
    group by te.project_id, p.name
  ) h;

  -- Tickets créés et résolus par semaine, sur les 8 dernières semaines (la semaine en cours comprise).
  select jsonb_agg(jsonb_build_object(
           'week_start', w.d,
           'created', (select count(*) from public.tickets t
                       where t.issue_type <> 'epic' and (p_project_id is null or t.project_id = p_project_id)
                         and (t.created_at at time zone 'Europe/Paris')::date >= w.d
                         and (t.created_at at time zone 'Europe/Paris')::date < w.d + 7),
           'resolved', (select count(*) from public.tickets t
                        where t.issue_type <> 'epic' and (p_project_id is null or t.project_id = p_project_id)
                          and t.resolved_at is not null
                          and (t.resolved_at at time zone 'Europe/Paris')::date >= w.d
                          and (t.resolved_at at time zone 'Europe/Paris')::date < w.d + 7)
         ) order by w.d)
  into v_weekly
  from (select v_week_start - 7 * g as d from generate_series(0, 7) g) w;

  return jsonb_build_object(
    'scope', case when v_role = 'super_admin' then 'tous' else 'mes_projets' end,
    'week_start', v_week_start,
    'month_start', v_month_start,
    'cards', v_cards,
    'open_by_project', v_open_by_project,
    'hours_by_project', v_hours_by_project,
    'weekly', v_weekly
  );
end;
$$;


-- -----------------------------------------------------------------------------
-- 7. « Signaler » : le ticket reçoit aussi le nouveau type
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
  v_issue text;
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
  v_issue := case v_type when 'bug' then 'bug' when 'evolution' then 'story' else 'tache' end;
  select coalesce(nullif(btrim(full_name), ''), email), email into v_name, v_email from public.profiles where id = v_uid;

  insert into public.tickets (project_id, title, description, status, priority, source, ticket_type, issue_type, requester_id, requester_name, requester_email)
  values (
    v_project,
    left('[' || v_label || '] ' || regexp_replace(split_part(v_desc, E'\n', 1), '\s+', ' ', 'g'), 200),
    v_desc || case when v_page <> '' then E'\n\n—\nPage concernée : ' || v_page else '' end,
    'a_faire', 'normale', 'interne', v_type, v_issue, v_uid, v_name, v_email
  )
  returning ticket_number into v_number;
  return v_number;
end;
$$;
