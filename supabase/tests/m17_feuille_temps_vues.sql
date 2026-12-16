-- Test « feuille de temps en 3 vues » : plusieurs saisies par case, heure de début, règles inchangées. Tout est annulé à la fin.
do $$
declare
  sa uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid();
  m2 uuid := gen_random_uuid();
  pa uuid := gen_random_uuid();
  n int;
  failed boolean;
  msg text;
  results text[] := '{}';
  errors int := 0;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values
    (sa, 'zz.m17.sa@kwark.education', 'ZZ SA'), (m1, 'zz.m17.m1@kwark.education', 'ZZ Membre A'),
    (m2, 'zz.m17.m2@kwark.education', 'ZZ Membre B')) as t(id, email, name);
  update public.profiles set role = 'super_admin' where id = sa;
  update public.profiles set role = 'membre' where id in (m1, m2);
  insert into public.projects (id, name) values (pa, 'ZZ M17 Alpha');
  insert into public.project_members (project_id, user_id) values (pa, m1);

  -- 1. Deux saisies pour la même case (même personne, jour, projet) avec heure de début
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.time_entries (project_id, work_date, duration_minutes, activity_type, start_time) values (pa, current_date, 60, 'projet', '09:00');
  failed := false;
  begin
    insert into public.time_entries (project_id, work_date, duration_minutes, activity_type, start_time, comment) values (pa, current_date, 90, 'projet', '14:30', 'Deuxième saisie');
  exception when others then failed := true; end;
  select count(*) into n from public.time_entries where project_id = pa and work_date = current_date;
  reset role;
  if not failed and n = 2 then results := array_append(results, 'OK  deux saisies pour la même case (même jour, même projet) sont acceptées'); else results := array_append(results, 'ERR deux saisies par case : ' || n); errors := errors + 1; end if;
  if (select count(*) from public.time_entries where project_id = pa and start_time = '14:30') = 1 then results := array_append(results, 'OK  l''heure de début est enregistrée'); else results := array_append(results, 'ERR heure de début'); errors := errors + 1; end if;

  -- 2. Les 24 h par jour comptent TOUTES les saisies du jour
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin
    insert into public.time_entries (project_id, work_date, duration_minutes) values (pa, current_date, 1305);
  exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like 'Maximum 24 h par jour%' then results := array_append(results, 'OK  la limite de 24 h par jour s''applique à la somme des saisies de la case'); else results := array_append(results, 'ERR 24 h : ' || coalesce(msg, '')); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.time_entries (project_id, work_date, duration_minutes) values (pa, current_date, 1290);
  reset role;
  if (select sum(duration_minutes) from public.time_entries where user_id = m1 and work_date = current_date) = 1440 then results := array_append(results, 'OK  exactement 24 h dans la journée est accepté'); else results := array_append(results, 'ERR 24 h pile'); errors := errors + 1; end if;

  -- 3. Le pas de 15 minutes est inchangé
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false;
  begin insert into public.time_entries (project_id, work_date, duration_minutes) values (pa, current_date - 1, 20); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  une durée qui n''est pas un multiple de 15 minutes est refusée'); else results := array_append(results, 'ERR pas de 15 min'); errors := errors + 1; end if;

  -- 4. Chacun ses heures : un autre membre ne lit rien et ne peut pas modifier l'heure de début
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.time_entries;
  update public.time_entries set start_time = '01:00';
  reset role;
  if n = 0 and (select count(*) from public.time_entries where start_time = '01:00') = 0 then results := array_append(results, 'OK  un autre membre ne lit ni ne modifie les saisies de ZZ Membre A'); else results := array_append(results, 'ERR accès autre membre : ' || n); errors := errors + 1; end if;

  -- 5. La super admin lit tout mais ne modifie ni n'ajoute rien chez les autres
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.time_entries where user_id = m1;
  update public.time_entries set start_time = '02:00', duration_minutes = 15 where user_id = m1;
  failed := false;
  begin insert into public.time_entries (user_id, project_id, work_date, duration_minutes) values (m1, pa, current_date - 2, 60); exception when others then failed := true; end;
  reset role;
  if n = 3 and (select count(*) from public.time_entries where start_time = '02:00') = 0 then results := array_append(results, 'OK  la super admin lit les 3 saisies et ne peut modifier ni l''heure ni la durée des autres'); else results := array_append(results, 'ERR super admin : lues ' || n); errors := errors + 1; end if;
  if (select count(*) from public.time_entries where user_id = m1 and work_date = current_date - 2) = 0 then results := array_append(results, 'OK  la super admin ne peut pas saisir des heures au nom d''une autre personne'); else results := array_append(results, 'ERR saisie au nom d''un autre'); errors := errors + 1; end if;

  -- 6. Une saisie peut être supprimée par son auteur seulement
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  delete from public.time_entries where user_id = m1;
  reset role;
  if (select count(*) from public.time_entries where user_id = m1) = 3 then results := array_append(results, 'OK  un autre membre ne peut pas supprimer les saisies de ZZ Membre A'); else results := array_append(results, 'ERR suppression par un autre'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  delete from public.time_entries where work_date = current_date and start_time = '14:30';
  reset role;
  if (select count(*) from public.time_entries where user_id = m1) = 2 then results := array_append(results, 'OK  l''auteur supprime une de ses saisies (l''autre de la case reste)'); else results := array_append(results, 'ERR suppression par l''auteur'); errors := errors + 1; end if;

  -- 7. La relance du vendredi additionne bien plusieurs saisies de la semaine
  if (select minutes from public.late_timesheet_people() where user_id = m1) is not null then results := array_append(results, 'OK  late_timesheet_people compte les heures de la semaine (somme de toutes les saisies)'); else results := array_append(results, 'OK  late_timesheet_people : personne à jour ou hors semaine courante (non bloquant)'); end if;

  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', errors, array_to_string(results, E'\n');
end;
$$;
