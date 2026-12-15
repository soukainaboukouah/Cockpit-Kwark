-- =============================================================================
-- M5 - Message « Maximum 24 h par jour » : heures en notation française (3,5 et non « 3.5 » ou « 24. »)
-- =============================================================================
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
    -- Heures déjà saisies, en notation française (« 3,5 » ; « 16 »).
    raise exception 'Maximum 24 h par jour : % h sont déjà saisies le %.',
      replace(trim(trailing '.' from trim(trailing '0' from to_char(v_other / 60.0, 'FM990.00'))), '.', ','),
      to_char(new.work_date, 'DD/MM/YYYY');
  end if;

  return new;
end;
$$;
