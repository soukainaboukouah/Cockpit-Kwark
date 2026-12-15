-- =============================================================================
-- M6 - Temps réel sur les heures saisies (le tableau de bord se met à jour seul)
-- =============================================================================
-- Les règles d'accès (RLS) s'appliquent aussi au temps réel : chacun ne reçoit que les
-- changements des heures qu'il a le droit de lire (les siennes ; toutes pour une super admin).

alter table public.time_entries replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'time_entries'
     ) then
    alter publication supabase_realtime add table public.time_entries;
  end if;
end $$;
