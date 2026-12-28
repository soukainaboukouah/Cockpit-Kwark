-- Test V2 lot 4 : soumission, validation, verrou et réouverture des semaines, rôle par rôle.
-- Lancer avec : npm run db:test   (tout est annulé à la fin : rien n'est conservé en base)
do $$
declare
  sa uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); co uuid := gen_random_uuid();
  pa uuid := gen_random_uuid(); ti uuid := gen_random_uuid();
  w date := (date_trunc('week', now() at time zone 'Europe/Paris') - interval '7 days')::date;
  e1 uuid := gen_random_uuid(); e2 uuid := gen_random_uuid();
  n int; msg text; label text; r record;
  results text[] := '{}'; errors int := 0;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values (sa, 'zz.m22.sa@kwark.education', 'ZZ SA'), (s2, 'zz.m22.s2@kwark.education', 'ZZ SA Deux'),
    (m1, 'zz.m22.m1@kwark.education', 'ZZ Membre'), (co, 'zz.m22.co@kwark.education', 'ZZ Collab')) as t(id, email, name);
  update public.profiles set role = 'super_admin' where id in (sa, s2);
  update public.profiles set role = 'membre' where id = m1;
  insert into public.projects (id, name) values (pa, 'ZZ M22');
  insert into public.project_members (project_id, user_id) values (pa, m1);
  insert into public.tickets (id, project_id, title) values (ti, pa, 'ZZ ticket');
  insert into public.time_entries (id, user_id, project_id, ticket_id, work_date, duration_minutes) values (e1, m1, pa, ti, w, 120);
  insert into public.time_entries (id, user_id, activity_label, work_date, duration_minutes) values (e2, co, 'Support', w + 1, 60), (gen_random_uuid(), sa, 'Pilotage', w, 60);

  create temp table zz_steps (i int, who uuid, label text, q text, want text) on commit drop;
  insert into zz_steps values
    (1, m1, 'une semaine vide ne se soumet pas', format('select public.submit_timesheet_week(%L)', w - 7), 'refus:au moins une activité'),
    (2, m1, 'une semaine à venir non plus', format('select public.submit_timesheet_week(%L)', w + 14), 'refus:pas encore commencé'),
    (3, m1, 'une date qui n’est pas un lundi est refusée', format('select public.submit_timesheet_week(%L)', w + 1), 'refus:Semaine inconnue'),
    (4, m1, 'l’application n’écrit jamais l’état directement', format('insert into public.timesheet_weeks (user_id, week_start, status) values (%L, %L, ''validee'')', m1, w), 'refus:permission denied'),
    (5, m1, 'un membre soumet sa semaine incomplète, avec un commentaire', format('select public.submit_timesheet_week(%L, ''congé vendredi'')', w), '1'),
    (6, m1, 'pas deux fois', format('select public.submit_timesheet_week(%L)', w), 'refus:déjà soumise'),
    (7, m1, 'verrou : ajouter', format('insert into public.time_entries (project_id, work_date, duration_minutes) values (%L, %L, 60)', pa, w + 2), 'refus:verrouillée'),
    (8, m1, 'verrou : modifier', format('update public.time_entries set duration_minutes = 60 where id = %L', e1), 'refus:verrouillée'),
    (9, m1, 'verrou : supprimer', format('delete from public.time_entries where id = %L', e1), 'refus:verrouillée'),
    (10, m1, 'verrou : déplacer vers une autre semaine', format('update public.time_entries set work_date = %L where id = %L', w - 7, e1), 'refus:verrouillée'),
    (11, m1, 'les autres semaines restent libres', format('insert into public.time_entries (project_id, work_date, duration_minutes) values (%L, %L, 60)', pa, w + 7), '1'),
    (12, m1, 'verrou : amener une saisie dans la semaine soumise', format('update public.time_entries set work_date = %L where user_id = %L and work_date = %L', w, m1, w + 7), 'refus:verrouillée'),
    (13, co, 'un collaborateur soumet la sienne', format('select public.submit_timesheet_week(%L)', w), '1'),
    (14, co, 'il ne voit que son état', 'select 1 from public.timesheet_weeks', '1'),
    (15, co, 'et que son historique', 'select 1 from public.timesheet_week_events', '1'),
    (16, sa, 'une super admin voit les deux', format('select 1 from public.timesheet_weeks where user_id in (%L, %L)', m1, co), '2'),
    (20, m1, 'un membre ne valide pas', format('select public.review_timesheet_week(%L, %L, ''validee'')', co, w), 'refus:Seule une super admin'),
    (21, co, 'un collaborateur ne valide pas', format('select public.review_timesheet_week(%L, %L, ''validee'')', co, w), 'refus:Seule une super admin'),
    (22, m1, 'un membre ne rouvre pas', format('select public.reopen_timesheet_week(%L, %L)', m1, w), 'refus:Seule une super admin'),
    (23, sa, 'un renvoi demande un motif', format('select public.review_timesheet_week(%L, %L, ''a_corriger'', ''  '')', m1, w), 'refus:motif'),
    (24, sa, 'elle renvoie la semaine du membre', format('select public.review_timesheet_week(%L, %L, ''a_corriger'', ''Précisez mercredi'')', m1, w), '1'),
    (25, m1, 'la semaine renvoyée est modifiable', format('update public.time_entries set duration_minutes = 180 where id = %L', e1), '1'),
    (26, m1, 'puis soumise à nouveau', format('select public.submit_timesheet_week(%L)', w), '1'),
    (27, sa, 'puis validée', format('select public.review_timesheet_week(%L, %L, ''validee'')', m1, w), '1'),
    (28, sa, 'pas deux décisions', format('select public.review_timesheet_week(%L, %L, ''validee'')', m1, w), 'refus:pas en attente'),
    (29, m1, 'une semaine validée est verrouillée', format('delete from public.time_entries where id = %L', e1), 'refus:validée'),
    (30, sa, 'une super admin ne modifie toujours pas les heures des autres', format('update public.time_entries set duration_minutes = 60 where id = %L', e1), '0'),
    (31, sa, 'elle soumet la sienne', format('select public.submit_timesheet_week(%L)', w), '1'),
    (32, sa, 'elle ne valide pas sa propre semaine', format('select public.review_timesheet_week(%L, %L, ''validee'')', sa, w), 'refus:votre propre semaine'),
    (33, s2, 'une autre super admin la valide', format('select public.review_timesheet_week(%L, %L, ''validee'')', sa, w), '1'),
    (34, sa, 'elle rouvre la semaine du membre', format('select public.reopen_timesheet_week(%L, %L)', m1, w), '1'),
    (35, m1, 'la semaine rouverte est modifiable', format('update public.time_entries set duration_minutes = 120 where id = %L', e1), '1'),
    (36, m1, 'la liste des retardataires est réservée au serveur', format('select * from public.unsubmitted_timesheet_people(%L)', w), 'refus:permission denied');

  for r in select * from zz_steps order by i loop
    perform set_config('request.jwt.claims', json_build_object('sub', r.who, 'role', 'authenticated')::text, true);
    begin
      set local role authenticated;
      execute r.q; get diagnostics n = row_count; msg := n::text; label := '';
    exception when others then msg := 'refus'; label := sqlerrm; end;
    reset role;
    if msg = split_part(r.want, ':', 1) and (msg <> 'refus' or label like '%' || split_part(r.want, ':', 2) || '%') then results := array_append(results, 'OK  ' || r.label);
    else results := array_append(results, 'ERR ' || r.label || ' : ' || msg || ' ' || label); errors := errors + 1; end if;
  end loop;

  select count(*) into n from public.notifications where user_id = m1 and week_start = w and type in ('feuille_a_corriger', 'feuille_validee', 'feuille_rouverte');
  if n = 3 and exists (select 1 from public.notifications where user_id = m1 and type = 'feuille_a_corriger' and message like '%Précisez mercredi%')
    then results := array_append(results, 'OK  la personne est prévenue à chaque étape, avec le motif'); else results := array_append(results, 'ERR notifications : ' || n); errors := errors + 1; end if;
  select count(*) into n from public.timesheet_week_events where user_id = m1 and week_start = w;
  if n = 5 then results := array_append(results, 'OK  l’historique garde les 5 étapes'); else results := array_append(results, 'ERR historique : ' || n); errors := errors + 1; end if;

  -- Relance : même au-dessus de l'objectif, tant que la semaine n'est pas soumise
  update public.profiles set weekly_target_minutes = 60 where id = m1;
  if exists (select 1 from public.unsubmitted_timesheet_people(w) where user_id = m1 and minutes = 120) and not exists (select 1 from public.unsubmitted_timesheet_people(w) where user_id in (co, sa))
    then results := array_append(results, 'OK  relance : non soumise = relancée même avec ses heures ; soumise ou validée = tranquille'); else results := array_append(results, 'ERR relance'); errors := errors + 1; end if;

  -- Une seule super admin : elle peut valider la sienne, avec une trace
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  perform public.reopen_timesheet_week(sa, w);
  perform public.submit_timesheet_week(w);
  update public.profiles set role = 'membre' where role = 'super_admin' and id <> sa;
  begin perform public.review_timesheet_week(sa, w, 'validee'); msg := ''; exception when others then msg := sqlerrm; end;
  if msg = '' and exists (select 1 from public.timesheet_week_events where user_id = sa and action = 'validee' and self_review and actor_id = sa)
    then results := array_append(results, 'OK  seule super admin : validation de sa semaine possible, tracée'); else results := array_append(results, 'ERR auto-validation : ' || msg); errors := errors + 1; end if;

  -- Opérations automatiques : le verrou laisse passer les cascades
  update public.time_entries set ticket_id = ti, project_id = pa where id = e1;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); perform public.submit_timesheet_week(w);
  begin delete from public.tickets where id = ti; msg := ''; exception when others then msg := sqlerrm; end;
  if msg = '' and (select ticket_id is null and duration_minutes = 120 from public.time_entries where id = e1)
    then results := array_append(results, 'OK  supprimer définitivement un ticket ne bute pas sur une semaine soumise : les heures restent'); else results := array_append(results, 'ERR cascade ticket : ' || msg); errors := errors + 1; end if;
  begin delete from auth.users where id = m1; msg := ''; exception when others then msg := sqlerrm; end;
  if msg = '' and not exists (select 1 from public.time_entries where id = e1) then results := array_append(results, 'OK  supprimer un compte non plus'); else results := array_append(results, 'ERR cascade compte : ' || msg); errors := errors + 1; end if;

  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', errors, array_to_string(results, E'\n');
end $$;
