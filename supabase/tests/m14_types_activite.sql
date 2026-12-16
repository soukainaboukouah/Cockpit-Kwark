-- Test du lot D : type d'activité, client, lieu, facturable sur les heures. Tout est annulé à la fin.
do $$
declare
  sa uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid();
  m2 uuid := gen_random_uuid();
  c1 uuid := gen_random_uuid();
  pa uuid := gen_random_uuid();
  tk uuid := gen_random_uuid();
  n int;
  v text;
  failed boolean;
  results text[] := '{}';
  errors int := 0;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values
    (sa, 'zz.m15.sa@kwark.education', 'ZZ SA'), (m1, 'zz.m15.m1@kwark.education', 'ZZ Membre A'),
    (m2, 'zz.m15.m2@kwark.education', 'ZZ Membre B'), (c1, 'zz.m15.c1@kwark.education', 'ZZ Collab')) as t(id, email, name);
  update public.profiles set role = 'super_admin' where id = sa;
  update public.profiles set role = 'membre' where id in (m1, m2);
  insert into public.projects (id, name) values (pa, 'ZZ M15 Alpha');
  insert into public.project_members (project_id, user_id) values (pa, m1);
  insert into public.tickets (id, project_id, title) values (tk, pa, 'ZZ T1');

  -- 1. Type par défaut d'après le contenu (saisie sans type)
  insert into public.time_entries (user_id, project_id, ticket_id, work_date, duration_minutes) values (m1, pa, tk, current_date, 60);
  insert into public.time_entries (user_id, project_id, work_date, duration_minutes) values (m1, pa, current_date, 60);
  insert into public.time_entries (user_id, activity_label, work_date, duration_minutes) values (m1, 'Réunion d''équipe', current_date, 60);
  select string_agg(coalesce(activity_type, '?'), ',' order by coalesce(ticket_id::text, 'z'), coalesce(project_id::text, 'z')) into v from public.time_entries where user_id = m1;
  if v like '%ticket%' and v like '%projet%' and v like '%tache%' then results := array_append(results, 'OK  une saisie sans type reçoit ticket / projet / tâche selon son contenu'); else results := array_append(results, 'ERR types par défaut : ' || v); errors := errors + 1; end if;
  if (select count(*) from public.time_entries where user_id = m1 and billable) = 0 then results := array_append(results, 'OK  « facturable » vaut Non par défaut'); else results := array_append(results, 'ERR facturable par défaut'); errors := errors + 1; end if;

  -- 2. Un membre saisit avec type, client, lieu, facturable
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.time_entries (project_id, work_date, duration_minutes, activity_type, client, location, billable) values (pa, current_date - 1, 120, 'salon', 'Educatech', 'Paris', true);
  select count(*) into n from public.time_entries where activity_type = 'salon' and client = 'Educatech' and location = 'Paris' and billable;
  reset role;
  if n = 1 then results := array_append(results, 'OK  un membre saisit des heures avec type, client, lieu et facturable'); else results := array_append(results, 'ERR saisie avec champs'); errors := errors + 1; end if;

  -- 3. Contraintes
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false;
  begin insert into public.time_entries (project_id, work_date, duration_minutes, activity_type) values (pa, current_date - 2, 60, 'inconnu'); exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  un type inconnu est refusé'); else results := array_append(results, 'ERR type inconnu accepté'); errors := errors + 1; end if;
  failed := false;
  begin insert into public.time_entries (project_id, work_date, duration_minutes, client) values (pa, current_date - 3, 60, repeat('x', 81)); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  un client de plus de 80 caractères est refusé'); else results := array_append(results, 'ERR client trop long accepté'); errors := errors + 1; end if;

  -- 4. Les règles d'accès ne changent pas : on ne lit que SES heures, la super admin lit tout sans pouvoir modifier celles des autres
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.time_entries;
  reset role;
  if n = 0 then results := array_append(results, 'OK  un autre membre ne lit ni type, ni client, ni heures de ZZ Membre A'); else results := array_append(results, 'ERR lecture de ' || n || ' lignes'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.time_entries where user_id = m1;
  update public.time_entries set client = 'Piraté', billable = true where user_id = m1;
  reset role;
  if n = 4 and (select count(*) from public.time_entries where client = 'Piraté') = 0 then results := array_append(results, 'OK  la super admin lit les 4 saisies et ne peut modifier ni client ni facturable des autres'); else results := array_append(results, 'ERR super admin : lues ' || n); errors := errors + 1; end if;

  -- 5. Un collaborateur saisit sur un projet actif avec un type, mais pas sur un projet archivé
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.time_entries (project_id, work_date, duration_minutes, activity_type, billable) values (pa, current_date, 30, 'avant_vente', true);
  reset role;
  if (select count(*) from public.time_entries where user_id = c1 and activity_type = 'avant_vente') = 1 then results := array_append(results, 'OK  un collaborateur saisit avec un type sur un projet actif'); else results := array_append(results, 'ERR collaborateur'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.projects set status = 'archive' where id = pa;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false;
  begin insert into public.time_entries (project_id, work_date, duration_minutes, activity_type) values (pa, current_date - 5, 60, 'projet'); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  la règle « pas de saisie sur un projet archivé » est inchangée'); else results := array_append(results, 'ERR saisie sur projet archivé permise'); errors := errors + 1; end if;

  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', errors, array_to_string(results, E'\n');
end;
$$;
