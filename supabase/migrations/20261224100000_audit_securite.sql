-- Audit de sécurité (Claude Code, 17 déc. 2026) : droits d'exécution, fonction de purge, index et politiques.
-- Migration additive : aucune table ni colonne modifiée, aucune règle d'accès élargie (les droits ne font que se resserrer).

-- 1. Les fonctions de déclenchement ne sont pas faites pour être appelées à la main : plus aucun rôle de l'API ne peut les exécuter.
--    (Un déclencheur continue de fonctionner : le droit EXECUTE n'est vérifié qu'à la création du déclencheur.)
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prorettype in ('trigger'::regtype, 'event_trigger'::regtype)
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
  end loop;
end;
$$;

-- 2. Purge de la corbeille : réservée à la tâche planifiée (ou au serveur) et, depuis l'application, aux super admins « à la main ».
--    On ne se fie plus à une seule vérification du rôle de la requête : sans personne connectée, l'appelant doit être la base elle-même.
create or replace function public.purge_expired_trash(p_trigger text default 'planifie')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int;
begin
  if auth.uid() is not null then
    -- Appel depuis l'application : super admin seulement, et seulement « à la main ».
    if p_trigger <> 'manuel' or not public.is_super_admin() then
      raise exception 'Seule une super admin peut lancer cette tâche.';
    end if;
  elsif coalesce(auth.role(), '') <> 'service_role' and session_user not in ('postgres', 'supabase_admin') then
    -- Sans personne connectée : seuls la tâche pg_cron, le serveur et l'administration de la base sont admis.
    raise exception 'Seule une super admin ou la tâche planifiée peut lancer cette tâche.';
  end if;
  delete from public.tickets where deleted_at is not null and deleted_at < now() - interval '30 days';
  get diagnostics n = row_count;
  insert into public.automation_runs (task, trigger, status, result, people_count, started_by)
  values (
    'purge_corbeille', case when p_trigger = 'manuel' then 'manuel' else 'planifie' end, 'ok',
    case when n = 0 then 'Aucun ticket à supprimer : la corbeille ne contient rien de plus ancien que 30 jours.'
         else n || case when n > 1 then ' tickets supprimés définitivement' else ' ticket supprimé définitivement' end || ' (à la corbeille depuis plus de 30 jours).' end,
    n, case when p_trigger = 'manuel' then auth.uid() end
  );
  return n;
end;
$$;

-- 3. Secrets internes : aucun accès depuis l'API (RLS activée + refus explicite + plus aucun droit sur la table).
revoke all on public.internal_secrets from anon, authenticated;
drop policy if exists internal_secrets_no_access on public.internal_secrets;
create policy internal_secrets_no_access on public.internal_secrets for all to anon, authenticated using (false) with check (false);

-- 4. Performance : un index sur chaque clé étrangère signalée par le conseiller.
create index if not exists automation_runs_started_by_idx on public.automation_runs (started_by);
create index if not exists notifications_ticket_id_idx on public.notifications (ticket_id);
create index if not exists projects_created_by_idx on public.projects (created_by);
create index if not exists ticket_comments_author_id_idx on public.ticket_comments (author_id);
create index if not exists ticket_events_actor_id_idx on public.ticket_events (actor_id);
create index if not exists tickets_deleted_by_idx on public.tickets (deleted_by);
create index if not exists time_entries_ticket_id_idx on public.time_entries (ticket_id);

-- 5. Performance : (select auth.uid()) est calculé une fois par requête et non une fois par ligne. Même règle d'accès qu'avant.
drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
