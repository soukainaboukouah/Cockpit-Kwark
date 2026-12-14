-- =============================================================================
-- M2 - Règles d'accès (RLS) des tickets et des commentaires
-- =============================================================================

-- ---------- Tickets ----------

-- Lecture : l'équipe du projet (super admins, membres) et le collaborateur demandeur.
create policy "tickets_select"
  on public.tickets for select
  to authenticated
  using (
    (select public.can_work_on_project(project_id))
    or requester_id = (select auth.uid())
  );

-- Création : équipe du projet, dans un projet actif.
create policy "tickets_insert"
  on public.tickets for insert
  to authenticated
  with check (
    (select public.can_work_on_project(project_id))
    and (select public.project_is_active(project_id))
  );

-- Modification : équipe du projet. Un collaborateur est en lecture seule.
create policy "tickets_update"
  on public.tickets for update
  to authenticated
  using ((select public.can_work_on_project(project_id)))
  with check ((select public.can_work_on_project(project_id)));

-- Suppression : super admins uniquement.
create policy "tickets_delete"
  on public.tickets for delete
  to authenticated
  using ((select public.is_super_admin()));

-- ---------- Commentaires ----------

-- Lecture : toute personne qui peut lire le ticket.
create policy "ticket_comments_select"
  on public.ticket_comments for select
  to authenticated
  using ((select public.can_read_ticket(ticket_id)));

-- Création : toute personne qui peut lire le ticket, et uniquement en son propre nom.
create policy "ticket_comments_insert"
  on public.ticket_comments for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and (select public.can_read_ticket(ticket_id))
  );

-- Modification et suppression : chacun ne touche qu'à ses propres commentaires.
create policy "ticket_comments_update"
  on public.ticket_comments for update
  to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));

create policy "ticket_comments_delete"
  on public.ticket_comments for delete
  to authenticated
  using (author_id = (select auth.uid()));
