-- =============================================================================
-- M5 - Règles d'accès (RLS) des feuilles de temps
-- =============================================================================

-- Sur quels projets une personne peut saisir des heures :
--  - sans projet (« Hors projet ») : tout le monde ;
--  - super admin : tous les projets ; collaborateur : tous les projets actifs (le trigger vérifie « actif ») ;
--  - membre : seulement SES projets.
create or replace function public.can_log_time_on_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_project_id is null
    or public.is_super_admin()
    or public.current_user_role() = 'collaborateur'
    or (public.current_user_role() = 'membre' and public.is_project_member(p_project_id));
$$;
revoke all on function public.can_log_time_on_project(uuid) from public, anon;
grant execute on function public.can_log_time_on_project(uuid) to authenticated;

-- Lecture : chacun lit ses heures ; les super admins lisent celles de tout le monde (lecture seule).
create policy "time_entries_select"
  on public.time_entries for select
  to authenticated
  using (user_id = (select auth.uid()) or (select public.is_super_admin()));

-- Création : uniquement pour soi, sur un projet autorisé, et un ticket que l'on peut lire.
create policy "time_entries_insert"
  on public.time_entries for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and (select public.can_log_time_on_project(project_id))
    and (ticket_id is null or (select public.can_read_ticket(ticket_id)))
  );

-- Modification et suppression : uniquement ses propres heures (une super admin ne modifie pas celles des autres).
create policy "time_entries_update"
  on public.time_entries for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (select public.can_log_time_on_project(project_id))
    and (ticket_id is null or (select public.can_read_ticket(ticket_id)))
  );

create policy "time_entries_delete"
  on public.time_entries for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Liste des projets où l'on peut saisir (noms seulement). Nécessaire car un collaborateur
-- ne lit pas la table projects. Renvoie aussi les projets archivés où la personne a déjà des heures,
-- pour pouvoir afficher leur nom dans sa grille.
-- -----------------------------------------------------------------------------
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
      (p.status = 'actif' and public.can_log_time_on_project(p.id))
      or exists (select 1 from public.time_entries te where te.project_id = p.id and te.user_id = auth.uid())
    )
  order by lower(p.name);
$$;
revoke all on function public.list_timesheet_projects() from public, anon;
grant execute on function public.list_timesheet_projects() to authenticated;
