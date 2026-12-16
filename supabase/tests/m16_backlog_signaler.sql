-- Test UX-3 : ordre du backlog, temps par ticket, projet interne et « Signaler ». Tout est annulé à la fin.
do $$
declare
  sa uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid();
  m2 uuid := gen_random_uuid();
  co uuid := gen_random_uuid();
  pj uuid := gen_random_uuid();
  t1 uuid; t2 uuid; t3 uuid;
  n int; v text; failed boolean;
  sys uuid;
  results text[] := '{}';
  errors int := 0;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values
    (sa, 'zz.m17.sa@kwark.education', 'ZZ Admin'), (m1, 'zz.m17.m1@kwark.education', 'ZZ Membre Un'),
    (m2, 'zz.m17.m2@kwark.education', 'ZZ Membre Deux'), (co, 'zz.m17.co@kwark.education', 'ZZ Collab')) as t(id, email, name);
  update public.profiles set role = 'super_admin' where id = sa;
  update public.profiles set role = 'membre' where id in (m1, m2);
  update public.profiles set role = 'collaborateur' where id = co;
  insert into public.projects (id, name, created_by) values (pj, 'ZZ Projet UX3', sa);
  insert into public.project_members (project_id, user_id) values (pj, m1);
  insert into public.tickets (project_id, title) values (pj, 'ZZ un') returning id into t1;
  insert into public.tickets (project_id, title) values (pj, 'ZZ deux') returning id into t2;
  insert into public.tickets (project_id, title) values (pj, 'ZZ trois') returning id into t3;
  insert into public.time_entries (user_id, project_id, ticket_id, work_date, duration_minutes) values (m1, pj, t1, current_date, 90);

  -- 1. Un membre du projet réordonne ; l'ordre est enregistré
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.reorder_tickets(pj, array[t3, t1, t2]);
  select string_agg(title, ',' order by position) into v from public.tickets where project_id = pj;
  reset role;
  if v = 'ZZ trois,ZZ un,ZZ deux' then results := array_append(results, 'OK  un membre du projet enregistre l''ordre du backlog'); else results := array_append(results, 'ERR ordre : ' || coalesce(v, 'NULL')); errors := errors + 1; end if;

  -- 2. Un membre d'un autre projet ne peut pas réordonner (la RLS ignore les lignes)
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.reorder_tickets(pj, array[t1, t2, t3]);
  reset role;
  select string_agg(title, ',' order by position) into v from public.tickets where project_id = pj;
  if v = 'ZZ trois,ZZ un,ZZ deux' then results := array_append(results, 'OK  un membre d''un autre projet ne change pas l''ordre'); else results := array_append(results, 'ERR autre projet : ' || v); errors := errors + 1; end if;

  -- 3. Temps passé : total pour l'équipe, refus à un étranger au projet
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select minutes into n from public.project_time_spent(pj) where ticket_id = t1;
  reset role;
  if n = 90 then results := array_append(results, 'OK  le total du temps passé est renvoyé à l''équipe du projet'); else results := array_append(results, 'ERR total : ' || coalesce(n::text, 'NULL')); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false;
  begin perform * from public.project_time_spent(pj); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  un membre d''un autre projet n''obtient pas le temps passé'); else results := array_append(results, 'ERR temps lisible par un étranger'); errors := errors + 1; end if;

  -- 4. Projet interne : visible du super admin seulement
  select id into sys from public.projects where is_system limit 1;
  if sys is not null then results := array_append(results, 'OK  le projet interne existe'); else results := array_append(results, 'ERR projet interne absent'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.projects where is_system;
  reset role;
  if n = 1 then results := array_append(results, 'OK  la super admin voit le projet interne'); else results := array_append(results, 'ERR super admin : ' || n); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.projects where is_system;
  reset role;
  if n = 0 then results := array_append(results, 'OK  un membre ne voit pas le projet interne'); else results := array_append(results, 'ERR membre voit le projet interne'); errors := errors + 1; end if;
  select count(*) into n from public.list_helpdesk_projects() where id = sys;
  if n = 0 then results := array_append(results, 'OK  le projet interne n''est pas proposé dans le formulaire public'); else results := array_append(results, 'ERR helpdesk liste le projet interne'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', co, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.list_timesheet_projects() where id = sys;
  reset role;
  if n = 0 then results := array_append(results, 'OK  le projet interne n''est pas proposé dans les feuilles de temps'); else results := array_append(results, 'ERR feuilles de temps listent le projet interne'); errors := errors + 1; end if;

  -- 5. Signaler : tous les rôles, au bon projet, au nom de la personne
  perform set_config('request.jwt.claims', json_build_object('sub', co, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select public.report_platform_issue('bug', E'Le bouton ne répond pas\nDétails', '/tickets') into n;
  reset role;
  select project_id::text || '|' || requester_id::text || '|' || ticket_type || '|' || source || '|' || (title like '[Bug] Le bouton ne répond pas%')::text || '|' || (description like '%Page concernée : /tickets')::text
    into v from public.tickets where ticket_number = n;
  if v = sys::text || '|' || co::text || '|bug|interne|true|true' then results := array_append(results, 'OK  un collaborateur signale un bug : ticket dans le projet interne, à son nom, page conservée'); else results := array_append(results, 'ERR signalement : ' || coalesce(v, 'NULL')); errors := errors + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', co, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.tickets where project_id = sys;
  reset role;
  if n = 1 then results := array_append(results, 'OK  le collaborateur ne lit que sa propre demande dans le projet interne'); else results := array_append(results, 'ERR le collaborateur lit ' || n || ' ticket(s)'); errors := errors + 1; end if;

  -- 6. Contrôles : type inconnu, description vide, limite de 10 par heure, visiteur sans compte
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; begin perform public.report_platform_issue('piratage', 'x', null); exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  type de retour inconnu refusé'); else results := array_append(results, 'ERR type inconnu accepté'); errors := errors + 1; end if;
  failed := false; begin perform public.report_platform_issue('idee', '   ', null); exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  description vide refusée'); else results := array_append(results, 'ERR description vide acceptée'); errors := errors + 1; end if;
  for i in 1..10 loop perform public.report_platform_issue('idee', 'Idée ' || i, null); end loop;
  failed := false; begin perform public.report_platform_issue('idee', 'Onzième', null); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  la limite de 10 retours par heure est appliquée'); else results := array_append(results, 'ERR limite non appliquée'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', '{}', true);
  set local role anon;
  failed := false; begin perform public.report_platform_issue('bug', 'x', null); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  un visiteur sans compte ne peut pas signaler'); else results := array_append(results, 'ERR visiteur accepté'); errors := errors + 1; end if;

  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', errors, array_to_string(results, E'\n');
end $$;
