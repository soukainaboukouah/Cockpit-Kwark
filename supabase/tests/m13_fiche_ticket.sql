-- Test du lot C (fiche ticket) : champs type / échéance / estimation, historique, temps passé.
-- Lancer avec : npm run db:test. Tout est annulé à la fin : rien n'est conservé en base.
do $$
declare
  sa uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid();   -- membre du projet Alpha
  m2 uuid := gen_random_uuid();   -- membre du projet Beta seulement
  c1 uuid := gen_random_uuid();   -- collaborateur, demandeur du ticket A2
  pa uuid := gen_random_uuid();
  pb uuid := gen_random_uuid();
  ta1 uuid := gen_random_uuid();
  ta2 uuid := gen_random_uuid();
  n int;
  v int;
  failed boolean;
  results text[] := '{}';
  errors int := 0;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values
    (sa, 'zz.m14.sa@kwark.education', 'ZZ SA'), (m1, 'zz.m14.m1@kwark.education', 'ZZ Membre A'),
    (m2, 'zz.m14.m2@kwark.education', 'ZZ Membre B'), (c1, 'zz.m14.c1@kwark.education', 'ZZ Collab')) as t(id, email, name);
  update public.profiles set role = 'super_admin' where id = sa;
  update public.profiles set role = 'membre' where id in (m1, m2);
  insert into public.projects (id, name) values (pa, 'ZZ M14 Alpha'), (pb, 'ZZ M14 Beta');
  insert into public.project_members (project_id, user_id) values (pa, m1), (pb, m2);
  insert into public.tickets (id, project_id, title) values (ta1, pa, 'ZZ A1');
  insert into public.tickets (id, project_id, title, source, requester_id, requester_name, requester_email)
    values (ta2, pa, 'ZZ A2', 'helpdesk', c1, 'ZZ Collab', 'zz.m14.c1@kwark.education');

  -- 1. Un membre renseigne type, échéance, estimation ; l'historique les enregistre avec son nom
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.tickets set ticket_type = 'bug', due_date = current_date + 7, estimate_minutes = 480, status = 'en_cours', assignee_id = m1 where id = ta1;
  select count(*) into n from public.ticket_events where ticket_id = ta1 and kind in ('type', 'echeance', 'estimation', 'statut', 'assigne') and actor_name = 'ZZ Membre A';
  reset role;
  if n = 5 then results := array_append(results, 'OK  un membre renseigne type, échéance, estimation : 5 lignes d''historique à son nom'); else results := array_append(results, 'ERR historique incomplet (' || n || ' sur 5)'); errors := errors + 1; end if;

  -- 2. Un changement vers la même valeur n'écrit rien
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v from public.ticket_events where ticket_id = ta1;
  update public.tickets set ticket_type = 'bug', status = 'en_cours' where id = ta1;
  select count(*) into n from public.ticket_events where ticket_id = ta1;
  reset role;
  if n = v then results := array_append(results, 'OK  une modification sans changement n''ajoute rien à l''historique'); else results := array_append(results, 'ERR ligne d''historique en trop'); errors := errors + 1; end if;

  -- 3. Contraintes : type inconnu, estimation hors pas de 15 minutes
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false;
  begin update public.tickets set ticket_type = 'inconnu' where id = ta1; exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  un type inconnu est refusé'); else results := array_append(results, 'ERR type inconnu accepté'); errors := errors + 1; end if;
  failed := false;
  begin update public.tickets set estimate_minutes = 20 where id = ta1; exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  une estimation qui n''est pas un multiple de 15 minutes est refusée'); else results := array_append(results, 'ERR estimation à 20 min acceptée'); errors := errors + 1; end if;
  failed := false;
  begin update public.tickets set estimate_minutes = 60015 where id = ta1; exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  une estimation au-delà de 1 000 h est refusée'); else results := array_append(results, 'ERR estimation de 1 000 h acceptée'); errors := errors + 1; end if;

  -- 4. L'historique est illisible pour un collaborateur et pour un membre d'un autre projet
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.ticket_events;
  reset role;
  if n = 0 then results := array_append(results, 'OK  un collaborateur ne lit aucun historique (même celui de sa demande)'); else results := array_append(results, 'ERR collaborateur lit ' || n || ' lignes'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.ticket_events where ticket_id in (ta1, ta2);
  reset role;
  if n = 0 then results := array_append(results, 'OK  un membre d''un autre projet ne lit pas l''historique'); else results := array_append(results, 'ERR membre étranger lit l''historique'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.ticket_events where ticket_id = ta1;
  reset role;
  if n >= 6 then results := array_append(results, 'OK  la super admin lit tout l''historique'); else results := array_append(results, 'ERR super admin : ' || n || ' lignes'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.ticket_events where ticket_id = ta1;
  reset role;
  if n >= 6 then results := array_append(results, 'OK  un membre lit l''historique des tickets de son projet'); else results := array_append(results, 'ERR membre : ' || n || ' lignes'); errors := errors + 1; end if;

  -- 5. Personne n'écrit dans l'historique depuis l'application
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false;
  begin insert into public.ticket_events (ticket_id, kind) values (ta1, 'statut'); exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  personne ne peut écrire dans l''historique (même une super admin)'); else results := array_append(results, 'ERR écriture dans l''historique permise'); errors := errors + 1; end if;
  failed := false;
  begin delete from public.ticket_events where ticket_id = ta1; exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  personne ne peut effacer l''historique'); else results := array_append(results, 'ERR suppression de l''historique permise'); errors := errors + 1; end if;

  -- 6. Temps passé : total seulement, sans exposer les heures des autres
  insert into public.time_entries (user_id, project_id, ticket_id, work_date, duration_minutes) values (m1, pa, ta1, current_date, 120), (sa, pa, ta1, current_date, 60);
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select public.ticket_time_spent(ta1) into v;
  select count(*) into n from public.time_entries where ticket_id = ta1;
  reset role;
  if v = 180 and n = 1 then results := array_append(results, 'OK  le total du ticket (180 min) est visible d''un membre, qui ne lit toujours que SES heures (1 ligne)'); else results := array_append(results, 'ERR total ' || v || ' / lignes lues ' || n); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false;
  begin perform public.ticket_time_spent(ta1); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  un membre d''un autre projet n''obtient pas le total'); else results := array_append(results, 'ERR total lu par un étranger'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false;
  begin perform public.ticket_time_spent(ta2); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  un collaborateur n''obtient pas le temps passé, même sur sa demande'); else results := array_append(results, 'ERR collaborateur lit le temps passé'); errors := errors + 1; end if;
  set local role anon;
  failed := false;
  begin perform public.ticket_time_spent(ta1); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  un visiteur non connecté n''obtient pas le total'); else results := array_append(results, 'ERR visiteur lit le total'); errors := errors + 1; end if;

  -- 7. Un collaborateur ne modifie pas les nouveaux champs de sa demande
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.tickets set due_date = current_date + 1, ticket_type = 'bug' where id = ta2;
  get diagnostics n = row_count;
  reset role;
  if n = 0 then results := array_append(results, 'OK  un collaborateur ne peut pas modifier échéance ni type'); else results := array_append(results, 'ERR collaborateur modifie ' || n || ' ligne(s)'); errors := errors + 1; end if;

  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', errors, array_to_string(results, E'\n');
end;
$$;
