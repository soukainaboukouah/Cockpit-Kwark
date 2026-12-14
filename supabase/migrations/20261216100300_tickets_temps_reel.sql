-- =============================================================================
-- M4 - Temps réel sur les tickets (Kanban, page Tickets et fiche se mettent à jour seuls)
-- =============================================================================
-- Les règles d'accès (RLS) s'appliquent aussi au temps réel : chacun ne reçoit que les
-- changements des tickets qu'il a le droit de lire. Les colonnes ai_draft et ai_reason
-- ne sont de toute façon lisibles par personne via l'application.

-- Identité complète pour que les suppressions soient aussi filtrées par projet.
alter table public.tickets replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tickets'
     ) then
    alter publication supabase_realtime add table public.tickets;
  end if;
end $$;
