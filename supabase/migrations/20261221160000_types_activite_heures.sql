-- Lot D (feuille de temps, version simplifiée) : type d'activité, client, lieu et « facturable » sur les saisies d'heures.
-- Migration ADDITIVE : quatre colonnes ajoutées à time_entries, aucune table créée, aucune règle d'accès modifiée.

alter table public.time_entries
  add column activity_type text,
  add column client text,
  add column location text,
  add column billable boolean not null default false;

alter table public.time_entries
  add constraint time_entries_activity_type_check check (
    activity_type is null or activity_type in
      ('ticket', 'projet', 'reunion', 'tache', 'salon', 'avant_vente', 'formation', 'deplacement', 'admin', 'absence', 'veille')
  ),
  add constraint time_entries_client_length check (client is null or char_length(client) <= 80),
  add constraint time_entries_location_length check (location is null or char_length(location) <= 80);

comment on column public.time_entries.activity_type is 'Type d''activité (11 types, palette fixe côté application) : ticket, projet, réunion, tâche, salon, avant-vente, formation, déplacement, administratif, absence, veille.';
comment on column public.time_entries.client is 'Client ou partenaire (facultatif).';
comment on column public.time_entries.location is 'Lieu (facultatif, surtout pour les salons et les déplacements).';
comment on column public.time_entries.billable is 'Facturable au client (faux par défaut) : sert aux exports et à la répartition.';

-- Même règle que les autres champs d'une saisie : chacun écrit ses propres heures (la lecture est déjà accordée sur toute la table).
grant insert (activity_type, client, location, billable) on public.time_entries to authenticated;
grant update (activity_type, client, location, billable) on public.time_entries to authenticated;

-- Une saisie sans type (ancien écran, import…) en reçoit un d'après ce qu'elle contient.
create or replace function public.time_entries_default_type()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.activity_type is null then
    new.activity_type := case
      when new.ticket_id is not null then 'ticket'
      when new.project_id is not null then 'projet'
      else 'tache'
    end;
  end if;
  return new;
end;
$$;

create trigger time_entries_default_type
  before insert on public.time_entries
  for each row execute function public.time_entries_default_type();

-- Les heures déjà saisies reçoivent leur type : « projet + ticket » → ticket, « projet » → projet, « Hors projet » d'après le libellé.
-- Le contrôle habituel est mis de côté pendant cette mise à jour : il ne doit ni retoucher la date de modification, ni relire les 24 h par jour.
alter table public.time_entries disable trigger time_entries_before_write;
update public.time_entries set activity_type = case
  when ticket_id is not null then 'ticket'
  when project_id is not null then 'projet'
  when lower(coalesce(activity_label, '')) ~ 'r[ée]union|comit[ée]|point |rdv|sync' then 'reunion'
  when lower(coalesce(activity_label, '')) ~ 'formation|cours|webinaire' then 'formation'
  when lower(coalesce(activity_label, '')) ~ 'd[ée]placement|trajet|voyage' then 'deplacement'
  when lower(coalesce(activity_label, '')) ~ 'cong[ée]|absence|rtt|maladie|vacances' then 'absence'
  when lower(coalesce(activity_label, '')) ~ 'salon|[ée]v[ée]nement|conf[ée]rence' then 'salon'
  when lower(coalesce(activity_label, '')) ~ 'avant.?vente|prospect|devis' then 'avant_vente'
  when lower(coalesce(activity_label, '')) ~ 'veille' then 'veille'
  when lower(coalesce(activity_label, '')) ~ 'admin|mail|notes? de frais|compta' then 'admin'
  else 'tache'
end
where activity_type is null;
alter table public.time_entries enable trigger time_entries_before_write;
