-- =============================================================================
-- M1 - Connexion et rôles
-- Profils utilisateurs, rôles, appartenance aux projets et règles d'accès (RLS).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Rôles
-- -----------------------------------------------------------------------------
create type public.user_role as enum ('super_admin', 'membre', 'collaborateur');

-- -----------------------------------------------------------------------------
-- 2. Table profiles (1 ligne par compte, id = auth.users.id)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text not null unique,
  role public.user_role not null default 'collaborateur',
  created_at timestamptz not null default now(),
  constraint profiles_email_kwark check (email = lower(email) and email like '%@kwark.education')
);

comment on table public.profiles is 'Profil de chaque compte Cockpit Kwark (id = auth.users.id).';

-- -----------------------------------------------------------------------------
-- 3. Table project_members (la table projects arrivera à l''étape suivante :
--    la clé étrangère vers projects(id) sera ajoutée à ce moment-là)
-- -----------------------------------------------------------------------------
create table public.project_members (
  project_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create index project_members_user_id_idx on public.project_members (user_id);

comment on table public.project_members is 'Qui participe à quel projet. FK vers projects ajoutée avec la table projects.';

-- -----------------------------------------------------------------------------
-- 4. Fonctions utilitaires pour les règles d'accès
--    SECURITY DEFINER : elles lisent les tables sans repasser par la RLS
--    (évite les boucles infinies entre politiques).
-- -----------------------------------------------------------------------------
create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select role = 'super_admin' from public.profiles where id = auth.uid()), false);
$$;

-- Vrai si l'utilisateur connecté et la personne donnée partagent au moins un projet.
create or replace function public.shares_project_with(other_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.project_members mine
    join public.project_members theirs on theirs.project_id = mine.project_id
    where mine.user_id = auth.uid()
      and theirs.user_id = other_user
  );
$$;

-- Vrai si l'utilisateur connecté fait partie du projet donné.
create or replace function public.is_project_member(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.project_members
    where project_id = p_project_id and user_id = auth.uid()
  );
$$;

revoke all on function public.current_user_role() from public, anon;
revoke all on function public.is_super_admin() from public, anon;
revoke all on function public.shares_project_with(uuid) from public, anon;
revoke all on function public.is_project_member(uuid) from public, anon;
grant execute on function public.current_user_role() to authenticated;
grant execute on function public.is_super_admin() to authenticated;
grant execute on function public.shares_project_with(uuid) to authenticated;
grant execute on function public.is_project_member(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Création automatique du profil à la création d'un compte
--    + refus de toute adresse hors @kwark.education (dernier rempart côté base).
--    Le rôle par défaut est "collaborateur" ; l'Edge Function invite-user
--    (ou une super admin) le change ensuite.
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null or lower(new.email) not like '%@kwark.education' then
    raise exception 'Seules les adresses @kwark.education peuvent avoir un compte Cockpit Kwark.';
  end if;

  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), '')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 6. Protection des champs sensibles du profil
--    - seul(e) une super admin change un rôle (l'éditeur SQL et le serveur aussi) ;
--    - personne ne modifie son id ni son e-mail depuis l'application ;
--    - on ne peut pas retirer la dernière super admin.
-- -----------------------------------------------------------------------------
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- 'authenticated' = requête venant de l'application ; null = éditeur SQL ; 'service_role' = serveur
  caller_role text := auth.role();
begin
  if new.id is distinct from old.id then
    raise exception 'L''identifiant d''un profil ne peut pas être modifié.';
  end if;

  if caller_role = 'authenticated' then
    if new.email is distinct from old.email then
      raise exception 'L''adresse e-mail ne peut pas être modifiée depuis l''application.';
    end if;
    if new.role is distinct from old.role and not public.is_super_admin() then
      raise exception 'Seule une super admin peut modifier un rôle.';
    end if;
  end if;

  if old.role = 'super_admin' and new.role <> 'super_admin' then
    if not exists (
      select 1 from public.profiles where role = 'super_admin' and id <> old.id
    ) then
      raise exception 'Impossible : il doit rester au moins une super admin.';
    end if;
  end if;

  return new;
end;
$$;

create trigger protect_profile_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- -----------------------------------------------------------------------------
-- 7. Droits d'accès de base (les politiques RLS affinent ensuite ligne par ligne)
-- -----------------------------------------------------------------------------
revoke all on public.profiles from anon, authenticated;
revoke all on public.project_members from anon, authenticated;

grant select, update (full_name, role) on public.profiles to authenticated;
grant select, insert, delete on public.project_members to authenticated;

-- -----------------------------------------------------------------------------
-- 8. RLS : profiles
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;

-- Lecture :
--  - chacun lit son propre profil ;
--  - une super admin lit tout ;
--  - un membre lit les profils des personnes de ses projets ;
--  - un collaborateur ne voit que son profil (cas 1 uniquement).
create policy "profiles_select"
  on public.profiles for select
  to authenticated
  using (
    id = (select auth.uid())
    or (select public.is_super_admin())
    or ((select public.current_user_role()) = 'membre' and public.shares_project_with(id))
  );

-- Modification : son propre profil, ou n'importe lequel pour une super admin.
-- (Le changement de rôle est en plus contrôlé par le trigger protect_profile_fields.)
create policy "profiles_update"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()) or (select public.is_super_admin()))
  with check (id = (select auth.uid()) or (select public.is_super_admin()));

-- Pas de politique insert/delete : les profils sont créés par le trigger
-- et supprimés avec le compte (cascade).

-- -----------------------------------------------------------------------------
-- 9. RLS : project_members
-- -----------------------------------------------------------------------------
alter table public.project_members enable row level security;

-- Lecture : ses propres appartenances ; tout pour une super admin ;
-- un membre voit qui participe à ses projets.
create policy "project_members_select"
  on public.project_members for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select public.is_super_admin())
    or ((select public.current_user_role()) = 'membre' and public.is_project_member(project_id))
  );

-- Ajout / retrait : super admin uniquement.
create policy "project_members_insert"
  on public.project_members for insert
  to authenticated
  with check ((select public.is_super_admin()));

create policy "project_members_delete"
  on public.project_members for delete
  to authenticated
  using ((select public.is_super_admin()));
