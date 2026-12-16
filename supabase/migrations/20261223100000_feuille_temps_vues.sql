-- Feuille de temps en 3 vues (jour / semaine / mois).
-- Migration ADDITIVE : une colonne ajoutée à time_entries, aucune table créée, aucune règle d'accès modifiée.
--  1. start_time : heure de début facultative d'une saisie (vue Jour).
--  2. Plusieurs saisies possibles pour la même personne, le même jour et la même ligne (projet / ticket / libellé) :
--     l'index UNIQUE « une saisie par case » est remplacé par un index ordinaire (mêmes colonnes, même rapidité de lecture).
--     Aucune donnée n'est touchée. Les contrôles restent ceux du trigger time_entries_before_write :
--     pas de 15 minutes, 24 h maximum par personne et par jour (somme de TOUTES les saisies du jour), pas de projet archivé.

alter table public.time_entries add column start_time time;

comment on column public.time_entries.start_time is 'Heure de début de la saisie (facultative, sans fuseau). Sert à ordonner la journée dans la vue Jour.';

-- Même règle que les autres champs d'une saisie : chacun écrit ses propres heures.
grant insert (start_time) on public.time_entries to authenticated;
grant update (start_time) on public.time_entries to authenticated;

drop index public.time_entries_one_per_cell;
create index time_entries_cell on public.time_entries (
  user_id,
  work_date,
  coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(ticket_id, '00000000-0000-0000-0000-000000000000'::uuid),
  lower(coalesce(activity_label, ''))
);
