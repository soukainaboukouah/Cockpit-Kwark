-- =============================================================================
-- M2 - Règles d'accès (RLS) des projets
-- =============================================================================

-- Lecture : une super admin voit tous les projets ; un membre voit ceux dont il fait partie.
-- Un collaborateur ne voit aucun projet.
create policy "projects_select"
  on public.projects for select
  to authenticated
  using ((select public.can_work_on_project(id)));

-- Création : super admins uniquement.
create policy "projects_insert"
  on public.projects for insert
  to authenticated
  with check ((select public.is_super_admin()));

-- Modification (nom, description) : super admins et membres du projet.
create policy "projects_update"
  on public.projects for update
  to authenticated
  using ((select public.can_work_on_project(id)))
  with check ((select public.can_work_on_project(id)));

-- Pas de politique DELETE (et aucun droit DELETE) : les projets s'archivent, ils ne se suppriment pas.

-- Archiver ou réactiver un projet : super admins uniquement (même si le droit de
-- modification existe pour les membres, le changement de statut leur est refusé).
create or replace function public.projects_protect_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() = 'authenticated'
     and new.status is distinct from old.status
     and not public.is_super_admin() then
    raise exception 'Seule une super admin peut archiver ou réactiver un projet.';
  end if;
  return new;
end;
$$;

create trigger projects_protect_status
  before update on public.projects
  for each row execute function public.projects_protect_status();
