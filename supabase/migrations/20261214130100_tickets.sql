-- =============================================================================
-- M2 - Tickets : table tickets, statuts, priorités, automatismes
-- =============================================================================

create type public.ticket_status as enum ('a_faire', 'en_cours', 'bloque', 'fait');
create type public.ticket_priority as enum ('basse', 'normale', 'haute', 'urgente');
create type public.ticket_source as enum ('interne', 'helpdesk');

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete restrict,
  -- Numéro lisible (#1001, #1002…), unique, attribué automatiquement.
  ticket_number integer generated always as identity (start with 1001) not null unique,
  title text not null,
  description text not null default '',
  status public.ticket_status not null default 'a_faire',
  priority public.ticket_priority not null default 'normale',
  source public.ticket_source not null default 'interne',
  assignee_id uuid references public.profiles (id) on delete set null,
  -- Demandeur : renseigné pour les tickets venant du helpdesk (étape F3).
  requester_id uuid references public.profiles (id) on delete set null,
  requester_name text,
  requester_email text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Colonnes réservées à l'assistant IA (étape F4) : vides pour l'instant.
  ai_category text,
  ai_priority public.ticket_priority,
  ai_draft text,
  ai_reason text,
  ai_status text,
  constraint tickets_title_length check (char_length(btrim(title)) between 1 and 200),
  constraint tickets_description_length check (char_length(description) <= 10000)
);

comment on table public.tickets is 'Tickets des projets (demandes internes ou venant du helpdesk).';

create index tickets_project_status_idx on public.tickets (project_id, status);
create index tickets_assignee_idx on public.tickets (assignee_id);
create index tickets_requester_idx on public.tickets (requester_id);

-- -----------------------------------------------------------------------------
-- Automatismes à chaque écriture :
--  - updated_at mis à jour ; id, numéro et date de création non modifiables ;
--  - resolved_at rempli quand le ticket passe en « fait », vidé quand il en sort ;
--  - la personne assignée doit faire partie du projet.
-- -----------------------------------------------------------------------------
create or replace function public.tickets_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    new.resolved_at := case when new.status = 'fait' then now() else null end;
  else
    new.id := old.id;
    new.ticket_number := old.ticket_number;
    new.created_at := old.created_at;
    new.updated_at := now();
    if new.status = 'fait' then
      new.resolved_at := case when old.status = 'fait' then old.resolved_at else now() end;
    else
      new.resolved_at := null;
    end if;
  end if;

  if new.assignee_id is not null
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id or new.project_id is distinct from old.project_id)
     and not exists (
       select 1 from public.project_members
       where project_id = new.project_id and user_id = new.assignee_id
     )
  then
    raise exception 'La personne assignée doit faire partie du projet.';
  end if;

  return new;
end;
$$;

create trigger tickets_before_write
  before insert or update on public.tickets
  for each row execute function public.tickets_before_write();

-- -----------------------------------------------------------------------------
-- RLS activée (les politiques arrivent dans la migration « rls_tickets_commentaires »)
-- et droits de base par colonne.
-- -----------------------------------------------------------------------------
alter table public.tickets enable row level security;

revoke all on public.tickets from anon, authenticated;

-- Lecture : toutes les colonnes SAUF ai_draft et ai_reason. Un collaborateur qui lit
-- ses propres demandes ne doit jamais voir les brouillons ni les justifications de l'IA.
-- (L'étape F4 les exposera à l'équipe par une fonction dédiée.)
grant select (
  id, project_id, ticket_number, title, description, status, priority, source,
  assignee_id, requester_id, requester_name, requester_email,
  resolved_at, created_at, updated_at, ai_category, ai_priority, ai_status
) on public.tickets to authenticated;

-- Création et modification : uniquement les champs « métier ». Le numéro, le projet,
-- la source, le demandeur et les colonnes IA ne se modifient pas depuis l'application.
grant insert (project_id, title, description, status, priority, assignee_id) on public.tickets to authenticated;
grant update (title, description, status, priority, assignee_id) on public.tickets to authenticated;
grant delete on public.tickets to authenticated;
