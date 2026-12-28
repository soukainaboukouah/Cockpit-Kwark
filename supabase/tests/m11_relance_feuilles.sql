-- Test de la relance des feuilles de temps (M11) : journal des automatisations, secret interne, liste des retards.
-- Lancer avec : npm run db:test
-- Tout le test est annulé à la fin (exception finale) : rien n'est conservé en base.
do $$
declare
  sa uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid();
  m2 uuid := gen_random_uuid();
  dm uuid := gen_random_uuid();
  p uuid := gen_random_uuid();
  n int;
  failed boolean;
  results text[] := '{}';
  errors int := 0;
  monday date := date_trunc('week', (now() at time zone 'Europe/Paris'))::date;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values
    (sa, 'zz.m11.sa@kwark.education', 'ZZ SA'),
    (m1, 'zz.m11.retard@kwark.education', 'ZZ Retard'),
    (m2, 'zz.m11.ajour@kwark.education', 'ZZ A jour'),
    (dm, 'demo.zz11@kwark.education', 'Demo ZZ')) as t(id, email, name);
  update public.profiles set role = 'super_admin' where id = sa;
  update public.profiles set role = 'membre' where id in (m1, m2);
  insert into public.time_entries (user_id, activity_label, work_date, duration_minutes)
  values (m1, 'Réunion', monday, 120),
    (m2, 'Réunion', monday, 420), (m2, 'Réunion', monday + 1, 420), (m2, 'Réunion', monday + 2, 420), (m2, 'Réunion', monday + 3, 420), (m2, 'Réunion', monday + 4, 420);
  -- V2 lot 4 : c'est la soumission de la semaine qui compte, plus le nombre d'heures.
  insert into public.timesheet_weeks (user_id, week_start, status, submitted_at) values (m2, monday, 'soumise', now());

  -- 1. Qui est en retard ? (service_role seulement)
  set local role service_role;
  select count(*) into n from public.late_timesheet_people() where email = 'zz.m11.retard@kwark.education' and minutes = 120;
  if n = 1 then results := array_append(results, 'OK  une personne à 2 h sur 35 h est en retard'); else results := array_append(results, 'ERR retardataire non listé'); errors := errors + 1; end if;
  select count(*) into n from public.late_timesheet_people() where email = 'zz.m11.ajour@kwark.education';
  if n = 0 then results := array_append(results, 'OK  une personne qui a soumis sa semaine n''est pas relancée'); else results := array_append(results, 'ERR personne à jour relancée'); errors := errors + 1; end if;
  reset role;
  update public.timesheet_weeks set status = 'a_corriger' where user_id = m2;
  set local role service_role;
  select count(*) into n from public.late_timesheet_people() where email = 'zz.m11.ajour@kwark.education' and minutes = 2100;
  if n = 1 then results := array_append(results, 'OK  à 35 h mais non soumise (ou renvoyée) : relancée'); else results := array_append(results, 'ERR semaine renvoyée non relancée'); errors := errors + 1; end if;
  select count(*) into n from public.late_timesheet_people() where email like 'demo.%';
  if n = 0 then results := array_append(results, 'OK  les comptes de démonstration sont ignorés'); else results := array_append(results, 'ERR compte de démo relancé'); errors := errors + 1; end if;
  select count(*) into n from public.late_timesheet_people() where user_id = sa and minutes = 0;
  if n = 1 then results := array_append(results, 'OK  une personne sans aucune heure est relancée'); else results := array_append(results, 'ERR personne à 0 h non relancée'); errors := errors + 1; end if;
  insert into public.automation_runs (task, trigger, status, result) values ('relance_feuilles_de_temps', 'manuel', 'ok', 'essai');
  reset role;

  -- 2. Le journal : lecture super admin seulement, écriture serveur seulement
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.automation_runs;
  if n >= 1 then results := array_append(results, 'OK  une super admin lit le journal des automatisations'); else results := array_append(results, 'ERR super admin ne lit pas le journal'); errors := errors + 1; end if;
  failed := false;
  begin insert into public.automation_runs (task, trigger, status, result) values ('relance_feuilles_de_temps', 'manuel', 'ok', 'x'); exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  une super admin ne peut pas écrire dans le journal'); else results := array_append(results, 'ERR écriture du journal permise'); errors := errors + 1; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.automation_runs;
  if n = 0 then results := array_append(results, 'OK  un membre ne voit pas le journal'); else results := array_append(results, 'ERR membre voit le journal'); errors := errors + 1; end if;
  failed := false;
  begin perform 1 from public.internal_secrets limit 1; exception when insufficient_privilege then failed := true; end;
  if failed then results := array_append(results, 'OK  le secret interne est illisible depuis l''application'); else results := array_append(results, 'ERR secret interne lisible'); errors := errors + 1; end if;
  failed := false;
  begin perform * from public.late_timesheet_people(); exception when insufficient_privilege then failed := true; end;
  if failed then results := array_append(results, 'OK  la liste des retards est réservée au serveur'); else results := array_append(results, 'ERR liste des retards appelable'); errors := errors + 1; end if;
  failed := false;
  begin perform public.run_timesheet_reminders_cron(); exception when insufficient_privilege then failed := true; end;
  if failed then results := array_append(results, 'OK  la tâche planifiée n''est pas appelable depuis l''application'); else results := array_append(results, 'ERR tâche planifiée appelable'); errors := errors + 1; end if;
  reset role;

  -- 3. Le visiteur anonyme
  set local role anon;
  failed := false;
  begin perform 1 from public.automation_runs limit 1; exception when insufficient_privilege then failed := true; end;
  if failed then results := array_append(results, 'OK  un visiteur non connecté n''a aucun accès au journal'); else results := array_append(results, 'ERR visiteur lit le journal'); errors := errors + 1; end if;
  reset role;

  -- 4. La notification de relance est acceptée, et lue seulement par son destinataire
  insert into public.notifications (user_id, type, message) values (m1, 'relance_feuille_de_temps', 'essai');
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.notifications where type = 'relance_feuille_de_temps';
  if n = 0 then results := array_append(results, 'OK  la relance n''est lue que par son destinataire'); else results := array_append(results, 'ERR relance lue par un autre'); errors := errors + 1; end if;
  reset role;

  -- 5. La tâche planifiée existe
  select count(*) into n from cron.job where jobname = 'relance-feuilles-de-temps' and schedule = '0 14,15 * * 5' and active;
  if n = 1 then results := array_append(results, 'OK  tâche pg_cron « vendredi 16 h » active'); else results := array_append(results, 'ERR tâche pg_cron absente'); errors := errors + 1; end if;

  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', errors, array_to_string(results, E'\n');
end;
$$;
