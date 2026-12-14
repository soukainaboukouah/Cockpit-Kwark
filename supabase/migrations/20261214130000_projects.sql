-- =============================================================================
-- M2 - Projets : table projects et lien avec project_members
-- =============================================================================

create type public.project_status as enum ('actif', 'archive');

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  status public.project_status not null default 'actif',
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  constraint projects_name_length check (char_length(btrim(name)) between 1 and 100),
  constraint projects_description_length check (char_length(description) <= 2000)
);

comment on table public.projects is 'Projets Kwark. Ils ne se suppriment pas : ils passent au statut « archive ».';

-- Deux projets ne peuvent pas porter le même nom (sans tenir compte des majuscules).
create unique index projects_name_unique on public.projects (lower(btrim(name)));

-- La relation préparée à l'étape M1 devient une vraie clé étrangère.
alter table public.project_members
  add constraint project_members_project_id_fkey
  foreign key (project_id) references public.projects (id) on delete cascade;

-- RLS activée dès la création : sans politique, personne n'a accès (les politiques
-- arrivent dans la migration « rls_projects »).
alter table public.projects enable row level security;

-- Droits de base. Pas de DELETE : un projet ne se supprime jamais.
revoke all on public.projects from anon, authenticated;
grant select on public.projects to authenticated;
grant insert (name, description) on public.projects to authenticated;
grant update (name, description, status) on public.projects to authenticated;
