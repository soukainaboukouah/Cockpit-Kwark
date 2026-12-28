-- Test « Mon profil » : informations personnelles, préférences, droits. Tout est annulé à la fin.
do $$
declare
  sa uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid();
  m2 uuid := gen_random_uuid();
  n int;
  v text;
  failed boolean;
  results text[] := '{}';
  errors int := 0;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values
    (sa, 'zz.m16.sa@kwark.education', 'ZZ Admin Test'), (m1, 'zz.m16.m1@kwark.education', 'ZZ Jean Dupont-Martin'),
    (m2, 'zz.m16.m2@kwark.education', 'ZZ Autre')) as t(id, email, name);
  update public.profiles set role = 'super_admin' where id = sa;
  update public.profiles set role = 'membre' where id in (m1, m2);

  -- 1. Reprise : prénom / nom déduits du nom complet à la création
  select first_name || '|' || last_name into v from public.profiles where id = m1;
  if v = 'ZZ|Jean Dupont-Martin' then results := array_append(results, 'OK  prénom et nom déduits du nom complet à la création'); else results := array_append(results, 'ERR déduction : ' || v); errors := errors + 1; end if;
  select weekly_target_minutes::text || '|' || notify_assignment_email::text || '|' || notify_reminder_email::text || '|' || landing_page into v from public.profiles where id = m1;
  if v = '2100|true|true|auto' then results := array_append(results, 'OK  valeurs par défaut : 35 h, e-mails activés, page d''arrivée automatique'); else results := array_append(results, 'ERR défauts : ' || v); errors := errors + 1; end if;

  -- 2. Chacun modifie SON profil ; le nom affiché suit
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.profiles set first_name = 'Jeanne', last_name = 'Durand', job_title = 'Cheffe de projet', weekly_target_minutes = 1800, notify_assignment_email = false, landing_page = 'tickets' where id = m1;
  select full_name || '|' || job_title || '|' || weekly_target_minutes || '|' || notify_assignment_email || '|' || landing_page into v from public.profiles where id = m1;
  reset role;
  if v = 'Jeanne Durand|Cheffe de projet|1800|false|tickets' then results := array_append(results, 'OK  une personne modifie son prénom, son nom, son poste et ses préférences ; le nom affiché suit'); else results := array_append(results, 'ERR modification : ' || v); errors := errors + 1; end if;

  -- 3. Elle ne change toujours ni son rôle ni son e-mail
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false;
  begin update public.profiles set role = 'super_admin' where id = m1; exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  elle ne peut pas changer son propre rôle'); else results := array_append(results, 'ERR rôle modifiable'); errors := errors + 1; end if;

  -- 4. Un autre membre ne modifie pas ce profil
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.profiles set job_title = 'Piraté' where id = m1;
  get diagnostics n = row_count;
  reset role;
  if n = 0 and (select job_title from public.profiles where id = m1) = 'Cheffe de projet' then results := array_append(results, 'OK  un autre membre ne peut pas modifier le profil de quelqu''un d''autre'); else results := array_append(results, 'ERR modification par un tiers (' || n || ')'); errors := errors + 1; end if;

  -- 5. Une super admin non plus (poste, préférences), mais elle corrige un nom affiché
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false;
  begin update public.profiles set job_title = 'Piraté' where id = m1; exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  une super admin ne modifie pas le poste ni les préférences d''une autre personne'); else results := array_append(results, 'ERR super admin a modifié le poste'); errors := errors + 1; end if;
  failed := false;
  begin update public.profiles set weekly_target_minutes = 600 where id = m1; exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  ni son objectif d''heures'); else results := array_append(results, 'ERR objectif modifié par une super admin'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.profiles set full_name = 'Jeanne Durand-Petit' where id = m1;
  select first_name || '|' || last_name into v from public.profiles where id = m1;
  reset role;
  if v = 'Jeanne|Durand-Petit' then results := array_append(results, 'OK  une super admin corrige un nom affiché : prénom et nom suivent'); else results := array_append(results, 'ERR nom corrigé : ' || v); errors := errors + 1; end if;

  -- 6. Contraintes
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false;
  begin update public.profiles set weekly_target_minutes = 100 where id = m1; exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  un objectif qui n''est pas un multiple de 15 minutes est refusé'); else results := array_append(results, 'ERR objectif 100 min accepté'); errors := errors + 1; end if;
  failed := false;
  begin update public.profiles set landing_page = 'ailleurs' where id = m1; exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  une page d''arrivée inconnue est refusée'); else results := array_append(results, 'ERR page inconnue acceptée'); errors := errors + 1; end if;
  failed := false;
  begin update public.profiles set job_title = repeat('x', 81) where id = m1; exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  un intitulé de plus de 80 caractères est refusé'); else results := array_append(results, 'ERR intitulé trop long accepté'); errors := errors + 1; end if;

  -- 7. V2 lot 4 : la relance ne dépend plus de l'objectif, seulement de la soumission de la semaine
  update public.profiles set weekly_target_minutes = 60 where id = m1;
  insert into public.time_entries (user_id, activity_label, work_date, duration_minutes) values (m1, 'ZZ test', (now() at time zone 'Europe/Paris')::date, 60);
  select count(*) into n from public.late_timesheet_people() where user_id = m1;
  if n = 1 then results := array_append(results, 'OK  objectif atteint mais semaine non soumise : relancée'); else results := array_append(results, 'ERR relance absente malgré la semaine non soumise'); errors := errors + 1; end if;
  insert into public.timesheet_weeks (user_id, week_start, status) values (m1, date_trunc('week', now() at time zone 'Europe/Paris')::date, 'soumise');
  select count(*) into n from public.late_timesheet_people() where user_id = m1;
  if n = 0 then results := array_append(results, 'OK  semaine soumise : plus de relance'); else results := array_append(results, 'ERR relance malgré la soumission'); errors := errors + 1; end if;

  -- 6. Une personne qui n'a qu'un prénom (ou qu'un nom) garde un nom affiché
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.profiles set first_name = 'Mono', last_name = '' where id = m2;
  select full_name into v from public.profiles where id = m2;
  reset role;
  if v = 'Mono' then results := array_append(results, 'OK  un prénom seul (nom vide) donne le nom affiché « Mono »'); else results := array_append(results, 'ERR prénom seul : ' || coalesce(v, 'NULL')); errors := errors + 1; end if;

  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', errors, array_to_string(results, E'\n');
end $$;
