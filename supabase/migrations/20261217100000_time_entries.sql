-- =============================================================================
-- M5 - Feuilles de temps : table time_entries et contrôles côté base
-- =============================================================================
-- Une ligne = les heures d'une personne, un jour, sur un projet (ou un ticket, ou « Hors projet »).

create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  project_id uuid references public.projects (id) on delete cascade,
  ticket_id uuid references public.tickets (id) on delete set null,
  -- Libellé libre (« Réunion », « Formation »…) : obligatoire quand il n'y a pas de projet.
  activity_label text,
  work_date date not null,
  duration_minutes integer not null,
  comment text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint time_entries_duration_step check (duration_minutes > 0 and duration_minutes <= 1440 and duration_minutes % 15 = 0),
  constraint time_entries_label_required check (project_id is not null or char_length(btrim(coalesce(activity_label, ''))) > 0),
  constraint time_entries_label_length check (activity_label is null or char_length(activity_label) <= 80),
  constraint time_entries_comment_length check (char_length(comment) <= 500),
  constraint time_entries_ticket_needs_project check (ticket_id is null or project_id is not null)
);

comment on table public.time_entries is 'Heures saisies. Durée par pas de 15 minutes, 24 h maximum par personne et par jour (trigger).';

-- Une seule ligne par personne, jour et « ligne de la grille » (projet + ticket, ou libellé hors projet).
create unique index time_entries_one_per_cell on public.time_entries (
  user_id,
  work_date,
  coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(ticket_id, '00000000-0000-0000-0000-000000000000'::uuid),
  lower(coalesce(activity_label, ''))
);
create index time_entries_user_date on public.time_entries (user_id, work_date);
create index time_entries_project on public.time_entries (project_id);

-- -----------------------------------------------------------------------------
-- Contrôles à l'écriture : propriétaire figé, libellé, projet actif, ticket du bon projet,
-- 24 h maximum par jour. Les messages sont en français : l'application les affiche tels quels.
-- -----------------------------------------------------------------------------
create or replace function public.time_entries_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_other integer;
  v_ticket_project uuid;
begin
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id then
      raise exception 'Une saisie de temps ne peut pas changer de personne.';
    end if;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();

  new.activity_label := nullif(btrim(coalesce(new.activity_label, '')), '');
  new.comment := btrim(coalesce(new.comment, ''));
  -- Sur un projet, le libellé libre n'a pas de sens : on l'efface.
  if new.project_id is not null then
    new.activity_label := null;
  elsif new.activity_label is null then
    raise exception 'Indiquez un libellé pour une ligne « Hors projet » (par exemple Réunion ou Formation).';
  end if;

  if new.duration_minutes is null or new.duration_minutes <= 0 then
    raise exception 'La durée doit être supérieure à zéro.';
  end if;
  if new.duration_minutes % 15 <> 0 then
    raise exception 'La durée doit être un multiple de 15 minutes (par exemple 0,25 ; 1,5 ou 1h30).';
  end if;
  if new.duration_minutes > 1440 then
    raise exception 'Une journée ne peut pas dépasser 24 heures.';
  end if;

  if new.ticket_id is not null then
    select project_id into v_ticket_project from public.tickets where id = new.ticket_id;
    if v_ticket_project is distinct from new.project_id then
      raise exception 'Ce ticket n’appartient pas au projet choisi.';
    end if;
  end if;

  -- Pas de saisie sur un projet archivé (création, ou déplacement d'une saisie vers un projet archivé).
  if new.project_id is not null
     and (tg_op = 'INSERT'
          or new.project_id is distinct from old.project_id
          or new.work_date is distinct from old.work_date
          or new.duration_minutes is distinct from old.duration_minutes)
     and not public.project_is_active(new.project_id) then
    raise exception 'Ce projet est archivé : on ne peut plus y saisir d’heures.';
  end if;

  -- 24 h maximum par personne et par jour. Le verrou évite que deux saisies simultanées dépassent la limite.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || new.work_date::text, 0));
  select coalesce(sum(duration_minutes), 0) into v_other
    from public.time_entries
    where user_id = new.user_id and work_date = new.work_date and id <> new.id;
  if v_other + new.duration_minutes > 1440 then
    raise exception 'Maximum 24 h par jour : % h sont déjà saisies le %.',
      trim(to_char(v_other / 60.0, 'FM990.99')), to_char(new.work_date, 'DD/MM/YYYY');
  end if;

  return new;
end;
$$;

create trigger time_entries_before_write
  before insert or update on public.time_entries
  for each row execute function public.time_entries_before_write();

-- RLS activée dès la création ; les politiques arrivent dans la migration suivante.
alter table public.time_entries enable row level security;

revoke all on public.time_entries from anon, authenticated;
grant select, delete on public.time_entries to authenticated;
-- user_id n'est pas listé : il prend toujours la valeur de la personne connectée (auth.uid()).
grant insert (project_id, ticket_id, activity_label, work_date, duration_minutes, comment) on public.time_entries to authenticated;
grant update (project_id, ticket_id, activity_label, work_date, duration_minutes, comment) on public.time_entries to authenticated;
