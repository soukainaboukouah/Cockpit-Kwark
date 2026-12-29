-- =============================================================================
-- V2 lot 4 - Feuilles de temps : soumettre sa semaine, la faire valider, verrou.
-- Migration additive : deux tables, un déclencheur de verrou, quatre fonctions. Aucune saisie n'est modifiée.
-- Une semaine sans ligne dans timesheet_weeks est un brouillon : les semaines passées restent donc modifiables.
-- Avant d'appliquer : npm run db:backup.
-- =============================================================================
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check
  check (type in ('nouveau_ticket_helpdesk', 'assignation', 'relance_feuille_de_temps', 'mention', 'piece_jointe',
                  'feuille_validee', 'feuille_a_corriger', 'feuille_rouverte'));
-- Semaine concernée : la cloche ouvre directement la bonne feuille.
alter table public.notifications add column week_start date;

create table public.timesheet_weeks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  status text not null default 'brouillon' check (status in ('brouillon', 'soumise', 'validee', 'a_corriger')),
  comment text not null default '' check (char_length(comment) <= 500),
  review_comment text not null default '' check (char_length(review_comment) <= 500),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewer_name text not null default '',
  reminded_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, week_start)
);
comment on table public.timesheet_weeks is
  'État de la semaine d''une personne (lundi). Sans ligne = brouillon. Écrite seulement par submit_, review_ et reopen_timesheet_week (et reminded_at par le serveur).';
create index timesheet_weeks_status_idx on public.timesheet_weeks (status, week_start);
create index timesheet_weeks_reviewed_by_idx on public.timesheet_weeks (reviewed_by);

-- Historique : chaque changement d'état, avec son auteur. self_review = semaine validée par sa propre auteure (seule super admin).
create table public.timesheet_week_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  week_start date not null,
  action text not null check (action in ('soumise', 'validee', 'a_corriger', 'rouverte')),
  actor_id uuid references public.profiles (id) on delete set null,
  actor_name text not null default '',
  comment text not null default '',
  minutes integer not null default 0,
  self_review boolean not null default false,
  created_at timestamptz not null default now()
);
create index timesheet_week_events_week_idx on public.timesheet_week_events (user_id, week_start, created_at);
create index timesheet_week_events_actor_idx on public.timesheet_week_events (actor_id);

alter table public.timesheet_weeks enable row level security;
alter table public.timesheet_week_events enable row level security;
revoke all on public.timesheet_weeks, public.timesheet_week_events from anon, authenticated;
grant select on public.timesheet_weeks, public.timesheet_week_events to authenticated;
create policy timesheet_weeks_select on public.timesheet_weeks for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_super_admin()));
create policy timesheet_week_events_select on public.timesheet_week_events for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_super_admin()));

-- -----------------------------------------------------------------------------
-- Verrou : aucune saisie créée, modifiée ou supprimée dans une semaine soumise ou validée
-- -----------------------------------------------------------------------------
create or replace function public.assert_week_open(p_user uuid, p_day date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_monday date := date_trunc('week', p_day)::date;
  v_status text;
begin
  -- Même verrou que submit_timesheet_week : une saisie ne peut pas se glisser pendant la soumission.
  perform pg_advisory_xact_lock(hashtextextended('semaine' || p_user::text || v_monday::text, 0));
  select status into v_status from public.timesheet_weeks where user_id = p_user and week_start = v_monday;
  if v_status = 'soumise' then
    raise exception 'La semaine du % est soumise : elle est verrouillée jusqu’à sa validation.', to_char(v_monday, 'DD/MM/YYYY');
  elsif v_status = 'validee' then
    raise exception 'La semaine du % est validée : seule une super admin peut la rouvrir.', to_char(v_monday, 'DD/MM/YYYY');
  end if;
end;
$$;

create or replace function public.time_entries_week_lock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Opération déclenchée en cascade par une clé étrangère (suppression définitive d'un ticket, d'un compte) : on laisse passer.
  if pg_trigger_depth() > 1 then return coalesce(new, old); end if;
  if tg_op in ('UPDATE', 'DELETE') then perform public.assert_week_open(old.user_id, old.work_date); end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.work_date is distinct from old.work_date) then
    perform public.assert_week_open(new.user_id, new.work_date);
  end if;
  return coalesce(new, old);
end;
$$;
create trigger time_entries_a_week_lock before insert or update or delete on public.time_entries
  for each row execute function public.time_entries_week_lock();

-- -----------------------------------------------------------------------------
-- Soumettre, valider ou renvoyer, rouvrir
-- -----------------------------------------------------------------------------
create or replace function public.submit_timesheet_week(p_week date, p_comment text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_status text;
  v_minutes integer;
  v_comment text := btrim(coalesce(p_comment, ''));
begin
  if v_uid is null then raise exception 'Connexion requise.'; end if;
  if p_week is null or extract(isodow from p_week) <> 1 then raise exception 'Semaine inconnue.'; end if;
  if p_week > date_trunc('week', now() at time zone 'Europe/Paris')::date then
    raise exception 'Cette semaine n’a pas encore commencé.';
  end if;
  if char_length(v_comment) > 500 then raise exception 'Le commentaire est trop long (500 caractères maximum).'; end if;
  perform pg_advisory_xact_lock(hashtextextended('semaine' || v_uid::text || p_week::text, 0));
  select status into v_status from public.timesheet_weeks where user_id = v_uid and week_start = p_week;
  if v_status in ('soumise', 'validee') then raise exception 'Cette semaine est déjà soumise.'; end if;
  select coalesce(sum(duration_minutes), 0) into v_minutes from public.time_entries
  where user_id = v_uid and work_date >= p_week and work_date < p_week + 7;
  if v_minutes = 0 then raise exception 'Saisissez au moins une activité avant de soumettre (une absence compte aussi).'; end if;

  insert into public.timesheet_weeks as w (user_id, week_start, status, comment, submitted_at)
  values (v_uid, p_week, 'soumise', v_comment, now())
  on conflict (user_id, week_start) do update
    set status = 'soumise', comment = excluded.comment, submitted_at = now(), reviewed_at = null, reviewed_by = null, reviewer_name = '', updated_at = now();
  insert into public.timesheet_week_events (user_id, week_start, action, actor_id, actor_name, comment, minutes)
  select v_uid, p_week, 'soumise', v_uid, coalesce(nullif(btrim(full_name), ''), email), v_comment, v_minutes from public.profiles where id = v_uid;
end;
$$;

create or replace function public.review_timesheet_week(p_user uuid, p_week date, p_decision text, p_comment text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_status text;
  v_name text;
  v_minutes integer;
  v_comment text := btrim(coalesce(p_comment, ''));
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Seule une super admin peut valider une feuille de temps.'; end if;
  if p_decision is null or p_decision not in ('validee', 'a_corriger') then raise exception 'Décision inconnue.'; end if;
  if char_length(v_comment) > 500 then raise exception 'Le motif est trop long (500 caractères maximum).'; end if;
  if p_decision = 'a_corriger' and v_comment = '' then raise exception 'Indiquez le motif du renvoi : la personne doit savoir quoi corriger.'; end if;
  -- Personne ne valide sa propre semaine, sauf s'il n'existe qu'une seule super admin (tracé dans l'historique).
  if p_user = v_uid and (select count(*) from public.profiles where role = 'super_admin') > 1 then
    raise exception 'Vous ne pouvez pas valider votre propre semaine : demandez à une autre super admin.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('semaine' || p_user::text || p_week::text, 0));
  select status into v_status from public.timesheet_weeks where user_id = p_user and week_start = p_week;
  if v_status is distinct from 'soumise' then raise exception 'Cette semaine n’est pas en attente de validation. Rechargez la page.'; end if;

  select coalesce(nullif(btrim(full_name), ''), email) into v_name from public.profiles where id = v_uid;
  select coalesce(sum(duration_minutes), 0) into v_minutes from public.time_entries
  where user_id = p_user and work_date >= p_week and work_date < p_week + 7;
  update public.timesheet_weeks
  set status = p_decision, review_comment = v_comment, reviewed_at = now(), reviewed_by = v_uid, reviewer_name = v_name, updated_at = now()
  where user_id = p_user and week_start = p_week;
  insert into public.timesheet_week_events (user_id, week_start, action, actor_id, actor_name, comment, minutes, self_review)
  values (p_user, p_week, p_decision, v_uid, v_name, v_comment, v_minutes, p_user = v_uid);
  if p_user <> v_uid then
    insert into public.notifications (user_id, type, week_start, message)
    values (p_user, case p_decision when 'validee' then 'feuille_validee' else 'feuille_a_corriger' end, p_week,
      case p_decision
        when 'validee' then format('%s a validé votre semaine du %s.', v_name, to_char(p_week, 'DD/MM/YYYY'))
        else format('Votre semaine du %s est à corriger : %s', to_char(p_week, 'DD/MM/YYYY'), v_comment) end);
  end if;
end;
$$;

create or replace function public.reopen_timesheet_week(p_user uuid, p_week date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_status text;
  v_name text;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Seule une super admin peut rouvrir une semaine.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('semaine' || p_user::text || p_week::text, 0));
  select status into v_status from public.timesheet_weeks where user_id = p_user and week_start = p_week;
  if v_status is null or v_status not in ('soumise', 'validee') then raise exception 'Cette semaine est déjà ouverte.'; end if;
  select coalesce(nullif(btrim(full_name), ''), email) into v_name from public.profiles where id = v_uid;
  update public.timesheet_weeks
  set status = 'brouillon', review_comment = '', reviewed_at = null, reviewed_by = null, reviewer_name = '', submitted_at = null, updated_at = now()
  where user_id = p_user and week_start = p_week;
  insert into public.timesheet_week_events (user_id, week_start, action, actor_id, actor_name) values (p_user, p_week, 'rouverte', v_uid, v_name);
  if p_user <> v_uid then
    insert into public.notifications (user_id, type, week_start, message)
    values (p_user, 'feuille_rouverte', p_week, format('%s a rouvert votre semaine du %s : vous pouvez la modifier, puis la soumettre à nouveau.', v_name, to_char(p_week, 'DD/MM/YYYY')));
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Relance : toute personne qui n'a pas soumis sa semaine, même à 35 h (décision 10)
-- -----------------------------------------------------------------------------
create or replace function public.unsubmitted_timesheet_people(p_week date)
returns table (user_id uuid, email text, full_name text, minutes integer)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.email, p.full_name,
    coalesce((select sum(t.duration_minutes) from public.time_entries t where t.user_id = p.id and t.work_date >= p_week and t.work_date < p_week + 7), 0)::int
  from public.profiles p
  where p.email not like 'demo.%@kwark.education'
    and not exists (select 1 from public.timesheet_weeks w where w.user_id = p.id and w.week_start = p_week and w.status in ('soumise', 'validee'))
  order by p.full_name, p.email;
$$;

create or replace function public.late_timesheet_people()
returns table (user_id uuid, email text, full_name text, minutes integer)
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.unsubmitted_timesheet_people(date_trunc('week', now() at time zone 'Europe/Paris')::date);
$$;

revoke all on function public.assert_week_open(uuid, date), public.time_entries_week_lock(), public.unsubmitted_timesheet_people(date), public.late_timesheet_people()
  from public, anon, authenticated;
grant execute on function public.unsubmitted_timesheet_people(date), public.late_timesheet_people() to service_role;
revoke all on function public.submit_timesheet_week(date, text), public.review_timesheet_week(uuid, date, text, text), public.reopen_timesheet_week(uuid, date) from public, anon;
grant execute on function public.submit_timesheet_week(date, text), public.review_timesheet_week(uuid, date, text, text), public.reopen_timesheet_week(uuid, date) to authenticated;

alter publication supabase_realtime add table public.timesheet_weeks;
