-- Lot C (fiche ticket) : type, échéance, estimation, historique des changements, temps passé.
-- Migration ADDITIVE : on ajoute des colonnes et une table ; rien d'existant n'est modifié ni supprimé.

-- -----------------------------------------------------------------------------
-- 1. Trois champs facultatifs sur les tickets
-- -----------------------------------------------------------------------------
alter table public.tickets
  add column ticket_type text,
  add column due_date date,
  add column estimate_minutes integer;

alter table public.tickets
  add constraint tickets_type_check check (ticket_type is null or ticket_type in ('tache', 'bug', 'evolution', 'support', 'autre')),
  add constraint tickets_estimate_check check (estimate_minutes is null or (estimate_minutes > 0 and estimate_minutes <= 60000 and estimate_minutes % 15 = 0));

comment on column public.tickets.ticket_type is 'Type du ticket (tâche, bug, évolution, support, autre). Distinct de la catégorie validée après l''analyse de l''IA.';
comment on column public.tickets.due_date is 'Échéance (facultative).';
comment on column public.tickets.estimate_minutes is 'Temps prévu, par pas de 15 minutes (1 000 h maximum).';

-- Droits par colonne (la table n'a pas de droit global) : lecture, création et modification comme les autres champs « métier ».
-- Les politiques RLS existantes décident toujours QUI peut lire ou modifier un ticket.
grant select (ticket_type, due_date, estimate_minutes) on public.tickets to authenticated;
grant insert (ticket_type, due_date, estimate_minutes) on public.tickets to authenticated;
grant update (ticket_type, due_date, estimate_minutes) on public.tickets to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Historique des changements (écrit par un trigger, jamais par l'application)
-- -----------------------------------------------------------------------------
create table public.ticket_events (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  -- Nom au moment du changement (reste lisible même si le compte est supprimé) ; vide = action du système.
  actor_name text,
  kind text not null check (kind in ('cree', 'statut', 'priorite', 'assigne', 'type', 'echeance', 'estimation', 'categorie', 'titre')),
  from_value text,
  to_value text,
  created_at timestamptz not null default now()
);

comment on table public.ticket_events is 'Historique des changements d''un ticket. Écrit par le trigger log_ticket_events ; lisible par l''équipe du projet (jamais par un collaborateur).';

create index ticket_events_ticket on public.ticket_events (ticket_id, created_at);

alter table public.ticket_events enable row level security;
revoke all on public.ticket_events from anon, authenticated;
grant select on public.ticket_events to authenticated;

-- Lecture : super admins et membres du projet du ticket. Aucune politique d'écriture : personne ne peut écrire depuis l'application.
create policy ticket_events_select_team on public.ticket_events
  for select to authenticated
  using (
    exists (
      select 1 from public.tickets t
      where t.id = ticket_events.ticket_id and public.can_work_on_project(t.project_id)
    )
  );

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
  return new;
end;
$$;

create trigger tickets_log_events
  after insert or update on public.tickets
  for each row execute function public.log_ticket_events();

-- Les tickets existants reçoivent leur ligne « créé » (l'historique des changements passés n'existe pas : il démarre aujourd'hui).
insert into public.ticket_events (ticket_id, kind, to_value, created_at)
select id, 'cree', source::text, created_at from public.tickets;

-- -----------------------------------------------------------------------------
-- 3. Temps passé sur un ticket (total seulement)
-- -----------------------------------------------------------------------------
-- Les heures de chacun restent privées (règle M5) : cette fonction ne renvoie QUE le total, pour la barre « temps passé sur prévu ».
create or replace function public.ticket_time_spent(p_ticket_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  pid uuid;
begin
  select project_id into pid from public.tickets where id = p_ticket_id and deleted_at is null;
  if pid is null or not public.can_work_on_project(pid) then
    raise exception 'Vous n''avez pas accès à ce ticket.';
  end if;
  return coalesce((select sum(duration_minutes) from public.time_entries where ticket_id = p_ticket_id), 0)::integer;
end;
$$;

revoke all on function public.ticket_time_spent(uuid) from public, anon;
grant execute on function public.ticket_time_spent(uuid) to authenticated;
