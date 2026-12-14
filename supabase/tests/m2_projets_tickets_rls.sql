-- Test des règles d'accès de M2 (projets, tickets, commentaires), avec les trois rôles.
-- Lancer avec : npm run db:test
-- Tout le test est annulé à la fin (exception finale) : rien n'est conservé en base.
do $$
declare
  sa uuid := gen_random_uuid();  m1 uuid := gen_random_uuid();  m2 uuid := gen_random_uuid();
  c1 uuid := gen_random_uuid();  c2 uuid := gen_random_uuid();  c3 uuid := gen_random_uuid();
  pa uuid := gen_random_uuid();  pb uuid := gen_random_uuid();  px uuid := gen_random_uuid();
  ta1 uuid := gen_random_uuid(); ta2 uuid := gen_random_uuid(); tb1 uuid := gen_random_uuid(); tdel uuid := gen_random_uuid();
  cm1 uuid := gen_random_uuid(); cc1 uuid := gen_random_uuid(); cm2 uuid := gen_random_uuid(); cnew uuid := gen_random_uuid();
  n int; num1 int; num2 int; failed boolean; msg text; v text; ts1 timestamptz; ts2 timestamptz;
  results text[] := '{}'; errors int := 0;
begin
  -- ===== Jeu d'essai (créé en tant que propriétaire : la RLS ne s'applique pas) =====
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values
    (sa, 'm2.sa@kwark.education', 'SA Un'),       (m1, 'm2.m1@kwark.education', 'Membre A'),
    (m2, 'm2.m2@kwark.education', 'Membre B'),    (c1, 'm2.c1@kwark.education', 'Collab Un'),
    (c2, 'm2.c2@kwark.education', 'Collab Deux'), (c3, 'm2.c3@kwark.education', 'Collab Rattaché')
  ) as t(id, email, name);
  update public.profiles set role = 'super_admin' where id = sa;
  update public.profiles set role = 'membre' where id in (m1, m2);

  insert into public.projects (id, name) values (pa, 'ZZ Test Alpha'), (pb, 'ZZ Test Beta');
  insert into public.projects (id, name, status) values (px, 'ZZ Test Archivé', 'archive');
  -- c3 est un collaborateur rattaché à Alpha par erreur : il ne doit obtenir aucun droit.
  insert into public.project_members (project_id, user_id) values (pa, m1), (pa, c3), (pb, m2);

  insert into public.tickets (id, project_id, title, assignee_id) values (ta1, pa, 'A1', m1);
  insert into public.tickets (id, project_id, title, source, requester_id, requester_name, requester_email)
    values (ta2, pa, 'A2 demande', 'helpdesk', c1, 'Collab Un', 'm2.c1@kwark.education');
  insert into public.tickets (id, project_id, title) values (tb1, pb, 'B1');
  insert into public.ticket_comments (id, ticket_id, author_id, body) values
    (cm1, ta1, m1, 'Commentaire de Membre A'), (cc1, ta2, c1, 'Commentaire du demandeur'), (cm2, tb1, m2, 'Commentaire de Membre B');

  -- ============================ PROJETS ============================
  -- projets : super admin voit tous les projets
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.projects where id in (pa, pb, px);
  reset role;
  if n = 3 then results := array_append(results, 'OK  projets : super admin voit tous les projets');
  else results := array_append(results, format('ERR projets : super admin voit tous les projets (%s)', n)); errors := errors + 1; end if;

  -- projets : membre ne voit que ses projets
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.projects where id in (pa, pb, px);
  reset role;
  if n = 1 then results := array_append(results, 'OK  projets : membre ne voit que ses projets');
  else results := array_append(results, format('ERR projets : membre ne voit que ses projets (%s)', n)); errors := errors + 1; end if;

  -- projets : autre membre ne voit que le sien
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.projects where id in (pa, pb, px);
  reset role;
  if n = 1 then results := array_append(results, 'OK  projets : autre membre ne voit que le sien');
  else results := array_append(results, format('ERR projets : autre membre ne voit que le sien (%s)', n)); errors := errors + 1; end if;

  -- projets : collaborateur ne voit aucun projet
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.projects where id in (pa, pb, px);
  reset role;
  if n = 0 then results := array_append(results, 'OK  projets : collaborateur ne voit aucun projet');
  else results := array_append(results, format('ERR projets : collaborateur ne voit aucun projet (%s)', n)); errors := errors + 1; end if;

  -- projets : collaborateur rattaché à un projet ne le voit pas non plus
  perform set_config('request.jwt.claims', json_build_object('sub', c3, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.projects where id in (pa, pb, px);
  reset role;
  if n = 0 then results := array_append(results, 'OK  projets : collaborateur rattaché à un projet ne le voit pas non plus');
  else results := array_append(results, format('ERR projets : collaborateur rattaché à un projet ne le voit pas non plus (%s)', n)); errors := errors + 1; end if;

  -- projets : visiteur non connecté refusé
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  failed := false; msg := '';
  begin perform count(*) from public.projects; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  projets : visiteur non connecté refusé');
  else results := array_append(results, format('ERR projets : visiteur non connecté refusé (%s)', msg)); errors := errors + 1; end if;

  -- projets : super admin peut créer un projet
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.projects (name, description) values ('ZZ Test Nouveau', 'x'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if not failed then results := array_append(results, 'OK  projets : super admin peut créer un projet');
  else results := array_append(results, format('ERR projets : super admin peut créer un projet (%s)', msg)); errors := errors + 1; end if;

  -- projets : membre ne peut pas créer un projet
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.projects (name) values ('ZZ Pirate'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  projets : membre ne peut pas créer un projet');
  else results := array_append(results, format('ERR projets : membre ne peut pas créer un projet (%s)', msg)); errors := errors + 1; end if;

  -- projets : collaborateur ne peut pas créer un projet
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.projects (name) values ('ZZ Pirate 2'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  projets : collaborateur ne peut pas créer un projet');
  else results := array_append(results, format('ERR projets : collaborateur ne peut pas créer un projet (%s)', msg)); errors := errors + 1; end if;

  -- projets : deux projets de même nom refusés (majuscules ignorées)
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.projects (name) values ('zz test alpha'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%projects_name_unique%' then results := array_append(results, 'OK  projets : deux projets de même nom refusés (majuscules ignorées)');
  else results := array_append(results, format('ERR projets : deux projets de même nom refusés (majuscules ignorées) (%s)', msg)); errors := errors + 1; end if;

  -- projets : membre peut modifier la description de son projet
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.projects set description = 'Modifié' where id = pa;
  get diagnostics n = row_count;
  reset role;
  if n = 1 then results := array_append(results, 'OK  projets : membre peut modifier la description de son projet');
  else results := array_append(results, format('ERR projets : membre peut modifier la description de son projet (%s)', n)); errors := errors + 1; end if;

  -- projets : membre ne peut pas modifier le projet d'un autre
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.projects set description = 'Piraté' where id = pb;
  get diagnostics n = row_count;
  reset role;
  if n = 0 then results := array_append(results, 'OK  projets : membre ne peut pas modifier le projet d''un autre');
  else results := array_append(results, format('ERR projets : membre ne peut pas modifier le projet d''un autre (%s)', n)); errors := errors + 1; end if;

  -- projets : collaborateur rattaché ne peut pas modifier le projet
  perform set_config('request.jwt.claims', json_build_object('sub', c3, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.projects set description = 'Piraté' where id = pa;
  get diagnostics n = row_count;
  reset role;
  if n = 0 then results := array_append(results, 'OK  projets : collaborateur rattaché ne peut pas modifier le projet');
  else results := array_append(results, format('ERR projets : collaborateur rattaché ne peut pas modifier le projet (%s)', n)); errors := errors + 1; end if;

  -- projets : membre ne peut pas archiver son projet
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin update public.projects set status = 'archive' where id = pa; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%super admin%' then results := array_append(results, 'OK  projets : membre ne peut pas archiver son projet');
  else results := array_append(results, format('ERR projets : membre ne peut pas archiver son projet (%s)', msg)); errors := errors + 1; end if;

  -- projets : super admin peut archiver un projet
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.projects set status = 'archive' where id = pa;
  get diagnostics n = row_count;
  reset role;
  if n = 1 then results := array_append(results, 'OK  projets : super admin peut archiver un projet');
  else results := array_append(results, format('ERR projets : super admin peut archiver un projet (%s)', n)); errors := errors + 1; end if;

  -- projets : super admin peut le réactiver
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.projects set status = 'actif' where id = pa;
  get diagnostics n = row_count;
  reset role;
  if n = 1 then results := array_append(results, 'OK  projets : super admin peut le réactiver');
  else results := array_append(results, format('ERR projets : super admin peut le réactiver (%s)', n)); errors := errors + 1; end if;

  -- projets : suppression impossible, même pour une super admin
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin delete from public.projects where id = pa; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%permission denied%' then results := array_append(results, 'OK  projets : suppression impossible, même pour une super admin');
  else results := array_append(results, format('ERR projets : suppression impossible, même pour une super admin (%s)', msg)); errors := errors + 1; end if;

  -- ============================ TICKETS ============================
  -- tickets : super admin voit tous les tickets
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.tickets where id in (ta1, ta2, tb1);
  reset role;
  if n = 3 then results := array_append(results, 'OK  tickets : super admin voit tous les tickets');
  else results := array_append(results, format('ERR tickets : super admin voit tous les tickets (%s)', n)); errors := errors + 1; end if;

  -- tickets : membre ne voit que les tickets de son projet
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.tickets where id in (ta1, ta2, tb1);
  reset role;
  if n = 2 then results := array_append(results, 'OK  tickets : membre ne voit que les tickets de son projet');
  else results := array_append(results, format('ERR tickets : membre ne voit que les tickets de son projet (%s)', n)); errors := errors + 1; end if;

  -- tickets : autre membre ne voit que les siens
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.tickets where id in (ta1, ta2, tb1);
  reset role;
  if n = 1 then results := array_append(results, 'OK  tickets : autre membre ne voit que les siens');
  else results := array_append(results, format('ERR tickets : autre membre ne voit que les siens (%s)', n)); errors := errors + 1; end if;

  -- tickets : collaborateur ne voit que la demande qu'il a faite
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.tickets where id in (ta1, ta2, tb1);
  reset role;
  if n = 1 then results := array_append(results, 'OK  tickets : collaborateur ne voit que la demande qu''il a faite');
  else results := array_append(results, format('ERR tickets : collaborateur ne voit que la demande qu''il a faite (%s)', n)); errors := errors + 1; end if;

  -- tickets : autre collaborateur ne voit rien
  perform set_config('request.jwt.claims', json_build_object('sub', c2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.tickets where id in (ta1, ta2, tb1);
  reset role;
  if n = 0 then results := array_append(results, 'OK  tickets : autre collaborateur ne voit rien');
  else results := array_append(results, format('ERR tickets : autre collaborateur ne voit rien (%s)', n)); errors := errors + 1; end if;

  -- tickets : collaborateur rattaché au projet ne voit rien (pas demandeur)
  perform set_config('request.jwt.claims', json_build_object('sub', c3, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.tickets where id in (ta1, ta2, tb1);
  reset role;
  if n = 0 then results := array_append(results, 'OK  tickets : collaborateur rattaché au projet ne voit rien (pas demandeur)');
  else results := array_append(results, format('ERR tickets : collaborateur rattaché au projet ne voit rien (pas demandeur) (%s)', n)); errors := errors + 1; end if;

  -- tickets : visiteur non connecté refusé
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  failed := false; msg := '';
  begin perform count(*) from public.tickets; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  tickets : visiteur non connecté refusé');
  else results := array_append(results, format('ERR tickets : visiteur non connecté refusé (%s)', msg)); errors := errors + 1; end if;

  -- tickets : membre peut créer un ticket dans son projet
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.tickets (project_id, title, priority) values (pa, 'ZZ nouveau ticket', 'haute'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if not failed then results := array_append(results, 'OK  tickets : membre peut créer un ticket dans son projet');
  else results := array_append(results, format('ERR tickets : membre peut créer un ticket dans son projet (%s)', msg)); errors := errors + 1; end if;

  select count(*) into n from public.tickets where title = 'ZZ nouveau ticket' and ticket_number >= 1001 and status = 'a_faire' and source = 'interne';
  if n = 1 then results := array_append(results, 'OK  tickets : numéro lisible attribué (≥ 1001), statut « à faire », source « interne »');
  else results := array_append(results, format('ERR tickets : numéro lisible attribué (≥ 1001), statut « à faire », source « interne » (%s)', n)); errors := errors + 1; end if;

  -- tickets : membre ne peut pas créer un ticket dans le projet d'un autre
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.tickets (project_id, title) values (pb, 'ZZ intrus'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%row-level security%' then results := array_append(results, 'OK  tickets : membre ne peut pas créer un ticket dans le projet d''un autre');
  else results := array_append(results, format('ERR tickets : membre ne peut pas créer un ticket dans le projet d''un autre (%s)', msg)); errors := errors + 1; end if;

  -- tickets : impossible de créer un ticket dans un projet archivé
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.tickets (project_id, title) values (px, 'ZZ archivé'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%row-level security%' then results := array_append(results, 'OK  tickets : impossible de créer un ticket dans un projet archivé');
  else results := array_append(results, format('ERR tickets : impossible de créer un ticket dans un projet archivé (%s)', msg)); errors := errors + 1; end if;

  -- tickets : collaborateur ne peut pas créer de ticket
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.tickets (project_id, title) values (pa, 'ZZ collab'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%row-level security%' then results := array_append(results, 'OK  tickets : collaborateur ne peut pas créer de ticket');
  else results := array_append(results, format('ERR tickets : collaborateur ne peut pas créer de ticket (%s)', msg)); errors := errors + 1; end if;

  -- tickets : collaborateur rattaché ne peut pas créer de ticket
  perform set_config('request.jwt.claims', json_build_object('sub', c3, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.tickets (project_id, title) values (pa, 'ZZ collab rattaché'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%row-level security%' then results := array_append(results, 'OK  tickets : collaborateur rattaché ne peut pas créer de ticket');
  else results := array_append(results, format('ERR tickets : collaborateur rattaché ne peut pas créer de ticket (%s)', msg)); errors := errors + 1; end if;

  -- tickets : la source ne se choisit pas depuis l'application
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.tickets (project_id, title, source) values (pa, 'ZZ source', 'helpdesk'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%permission denied%' then results := array_append(results, 'OK  tickets : la source ne se choisit pas depuis l''application');
  else results := array_append(results, format('ERR tickets : la source ne se choisit pas depuis l''application (%s)', msg)); errors := errors + 1; end if;

  -- tickets : membre peut passer un ticket en « fait »
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set status = 'fait' where id = ta1; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if not failed then results := array_append(results, 'OK  tickets : membre peut passer un ticket en « fait »');
  else results := array_append(results, format('ERR tickets : membre peut passer un ticket en « fait » (%s)', msg)); errors := errors + 1; end if;

  select resolved_at is not null into failed from public.tickets where id = ta1;
  if failed then results := array_append(results, 'OK  tickets : resolved_at se remplit en passant à « fait »');
  else results := array_append(results, format('ERR tickets : resolved_at se remplit en passant à « fait » (%s)', failed::text)); errors := errors + 1; end if;

  select resolved_at into ts1 from public.tickets where id = ta1;
  -- tickets : modifier le titre d'un ticket « fait »
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set title = 'A1 renommé' where id = ta1; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if not failed then results := array_append(results, 'OK  tickets : modifier le titre d''un ticket « fait »');
  else results := array_append(results, format('ERR tickets : modifier le titre d''un ticket « fait » (%s)', msg)); errors := errors + 1; end if;

  select resolved_at into ts2 from public.tickets where id = ta1;
  if ts1 = ts2 then results := array_append(results, 'OK  tickets : resolved_at ne bouge pas tant que le ticket reste « fait »');
  else results := array_append(results, format('ERR tickets : resolved_at ne bouge pas tant que le ticket reste « fait » (%s)', ts1::text || ' / ' || ts2::text)); errors := errors + 1; end if;

  -- tickets : membre peut rouvrir un ticket
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set status = 'en_cours' where id = ta1; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if not failed then results := array_append(results, 'OK  tickets : membre peut rouvrir un ticket');
  else results := array_append(results, format('ERR tickets : membre peut rouvrir un ticket (%s)', msg)); errors := errors + 1; end if;

  select resolved_at is null into failed from public.tickets where id = ta1;
  if failed then results := array_append(results, 'OK  tickets : resolved_at se vide quand le ticket sort de « fait »');
  else results := array_append(results, format('ERR tickets : resolved_at se vide quand le ticket sort de « fait » (%s)', failed::text)); errors := errors + 1; end if;

  -- tickets : membre ne peut pas modifier le ticket d'un autre projet
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.tickets set title = 'Piraté' where id = tb1;
  get diagnostics n = row_count;
  reset role;
  if n = 0 then results := array_append(results, 'OK  tickets : membre ne peut pas modifier le ticket d''un autre projet');
  else results := array_append(results, format('ERR tickets : membre ne peut pas modifier le ticket d''un autre projet (%s)', n)); errors := errors + 1; end if;

  -- tickets : collaborateur demandeur est en lecture seule
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.tickets set title = 'Piraté' where id = ta2;
  get diagnostics n = row_count;
  reset role;
  if n = 0 then results := array_append(results, 'OK  tickets : collaborateur demandeur est en lecture seule');
  else results := array_append(results, format('ERR tickets : collaborateur demandeur est en lecture seule (%s)', n)); errors := errors + 1; end if;

  -- tickets : collaborateur rattaché est en lecture seule
  perform set_config('request.jwt.claims', json_build_object('sub', c3, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.tickets set title = 'Piraté' where id = ta1;
  get diagnostics n = row_count;
  reset role;
  if n = 0 then results := array_append(results, 'OK  tickets : collaborateur rattaché est en lecture seule');
  else results := array_append(results, format('ERR tickets : collaborateur rattaché est en lecture seule (%s)', n)); errors := errors + 1; end if;

  -- tickets : assigné hors projet refusé
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set assignee_id = m2 where id = ta1; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%faire partie du projet%' then results := array_append(results, 'OK  tickets : assigné hors projet refusé');
  else results := array_append(results, format('ERR tickets : assigné hors projet refusé (%s)', msg)); errors := errors + 1; end if;

  -- tickets : assigné membre du projet accepté
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set assignee_id = m1, priority = 'urgente' where id = ta1; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if not failed then results := array_append(results, 'OK  tickets : assigné membre du projet accepté');
  else results := array_append(results, format('ERR tickets : assigné membre du projet accepté (%s)', msg)); errors := errors + 1; end if;

  -- tickets : le numéro ne se modifie pas
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set ticket_number = 1 where id = ta1; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%ticket_number%' then results := array_append(results, 'OK  tickets : le numéro ne se modifie pas');
  else results := array_append(results, format('ERR tickets : le numéro ne se modifie pas (%s)', msg)); errors := errors + 1; end if;

  -- tickets : colonne ai_draft non modifiable
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set ai_draft = 'x' where id = ta1; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%permission denied%' then results := array_append(results, 'OK  tickets : colonne ai_draft non modifiable');
  else results := array_append(results, format('ERR tickets : colonne ai_draft non modifiable (%s)', msg)); errors := errors + 1; end if;

  -- tickets : colonne ai_draft non lisible par un membre
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin perform ai_draft from public.tickets where id = ta1; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%permission denied%' then results := array_append(results, 'OK  tickets : colonne ai_draft non lisible par un membre');
  else results := array_append(results, format('ERR tickets : colonne ai_draft non lisible par un membre (%s)', msg)); errors := errors + 1; end if;

  -- tickets : colonne ai_reason non lisible par le collaborateur demandeur
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin perform ai_reason from public.tickets where id = ta2; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%permission denied%' then results := array_append(results, 'OK  tickets : colonne ai_reason non lisible par le collaborateur demandeur');
  else results := array_append(results, format('ERR tickets : colonne ai_reason non lisible par le collaborateur demandeur (%s)', msg)); errors := errors + 1; end if;

  -- tickets : membre ne peut pas supprimer un ticket
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  delete from public.tickets where id = ta1;
  get diagnostics n = row_count;
  reset role;
  if n = 0 then results := array_append(results, 'OK  tickets : membre ne peut pas supprimer un ticket');
  else results := array_append(results, format('ERR tickets : membre ne peut pas supprimer un ticket (%s)', n)); errors := errors + 1; end if;

  -- tickets : collaborateur ne peut pas supprimer sa demande
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  delete from public.tickets where id = ta2;
  get diagnostics n = row_count;
  reset role;
  if n = 0 then results := array_append(results, 'OK  tickets : collaborateur ne peut pas supprimer sa demande');
  else results := array_append(results, format('ERR tickets : collaborateur ne peut pas supprimer sa demande (%s)', n)); errors := errors + 1; end if;

  insert into public.tickets (id, project_id, title) values (tdel, pa, 'ZZ à supprimer');
  -- tickets : super admin peut supprimer un ticket
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  delete from public.tickets where id = tdel;
  get diagnostics n = row_count;
  reset role;
  if n = 1 then results := array_append(results, 'OK  tickets : super admin peut supprimer un ticket');
  else results := array_append(results, format('ERR tickets : super admin peut supprimer un ticket (%s)', n)); errors := errors + 1; end if;

  insert into public.tickets (project_id, title) values (pa, 'ZZ num 1') returning ticket_number into num1;
  insert into public.tickets (project_id, title) values (pa, 'ZZ num 2') returning ticket_number into num2;
  if num2 = num1 + 1 then results := array_append(results, 'OK  tickets : les numéros se suivent (+1) et sont uniques');
  else results := array_append(results, format('ERR tickets : les numéros se suivent (+1) et sont uniques (%s)', num1 || ' → ' || num2)); errors := errors + 1; end if;

  -- ========================== COMMENTAIRES ==========================
  -- commentaires : super admin lit tous les commentaires
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.ticket_comments where id in (cm1, cc1, cm2);
  reset role;
  if n = 3 then results := array_append(results, 'OK  commentaires : super admin lit tous les commentaires');
  else results := array_append(results, format('ERR commentaires : super admin lit tous les commentaires (%s)', n)); errors := errors + 1; end if;

  -- commentaires : membre lit ceux des tickets de son projet
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.ticket_comments where id in (cm1, cc1, cm2);
  reset role;
  if n = 2 then results := array_append(results, 'OK  commentaires : membre lit ceux des tickets de son projet');
  else results := array_append(results, format('ERR commentaires : membre lit ceux des tickets de son projet (%s)', n)); errors := errors + 1; end if;

  -- commentaires : autre membre ne lit que ceux de son projet
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.ticket_comments where id in (cm1, cc1, cm2);
  reset role;
  if n = 1 then results := array_append(results, 'OK  commentaires : autre membre ne lit que ceux de son projet');
  else results := array_append(results, format('ERR commentaires : autre membre ne lit que ceux de son projet (%s)', n)); errors := errors + 1; end if;

  -- commentaires : collaborateur lit ceux de sa demande
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.ticket_comments where id in (cm1, cc1, cm2);
  reset role;
  if n = 1 then results := array_append(results, 'OK  commentaires : collaborateur lit ceux de sa demande');
  else results := array_append(results, format('ERR commentaires : collaborateur lit ceux de sa demande (%s)', n)); errors := errors + 1; end if;

  -- commentaires : autre collaborateur ne lit rien
  perform set_config('request.jwt.claims', json_build_object('sub', c2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.ticket_comments where id in (cm1, cc1, cm2);
  reset role;
  if n = 0 then results := array_append(results, 'OK  commentaires : autre collaborateur ne lit rien');
  else results := array_append(results, format('ERR commentaires : autre collaborateur ne lit rien (%s)', n)); errors := errors + 1; end if;

  -- commentaires : collaborateur rattaché ne lit rien
  perform set_config('request.jwt.claims', json_build_object('sub', c3, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.ticket_comments where id in (cm1, cc1, cm2);
  reset role;
  if n = 0 then results := array_append(results, 'OK  commentaires : collaborateur rattaché ne lit rien');
  else results := array_append(results, format('ERR commentaires : collaborateur rattaché ne lit rien (%s)', n)); errors := errors + 1; end if;

  -- commentaires : visiteur non connecté refusé
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  failed := false; msg := '';
  begin perform count(*) from public.ticket_comments; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  commentaires : visiteur non connecté refusé');
  else results := array_append(results, format('ERR commentaires : visiteur non connecté refusé (%s)', msg)); errors := errors + 1; end if;

  -- commentaires : le collaborateur demandeur peut commenter sa demande
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.ticket_comments (ticket_id, author_id, body) values (ta2, c1, 'Merci de votre retour'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if not failed then results := array_append(results, 'OK  commentaires : le collaborateur demandeur peut commenter sa demande');
  else results := array_append(results, format('ERR commentaires : le collaborateur demandeur peut commenter sa demande (%s)', msg)); errors := errors + 1; end if;

  select author_name into v from public.ticket_comments where body = 'Merci de votre retour';
  if v = 'Collab Un' then results := array_append(results, 'OK  commentaires : le nom de l''auteur est rempli par le serveur');
  else results := array_append(results, format('ERR commentaires : le nom de l''auteur est rempli par le serveur (%s)', coalesce(v, 'null'))); errors := errors + 1; end if;

  -- commentaires : le collaborateur ne peut pas commenter la demande d'un autre
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.ticket_comments (ticket_id, author_id, body) values (ta1, c1, 'intrus'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%row-level security%' then results := array_append(results, 'OK  commentaires : le collaborateur ne peut pas commenter la demande d''un autre');
  else results := array_append(results, format('ERR commentaires : le collaborateur ne peut pas commenter la demande d''un autre (%s)', msg)); errors := errors + 1; end if;

  -- commentaires : un membre d'un autre projet ne peut pas commenter
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.ticket_comments (ticket_id, author_id, body) values (ta1, m2, 'intrus'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%row-level security%' then results := array_append(results, 'OK  commentaires : un membre d''un autre projet ne peut pas commenter');
  else results := array_append(results, format('ERR commentaires : un membre d''un autre projet ne peut pas commenter (%s)', msg)); errors := errors + 1; end if;

  -- commentaires : un membre peut commenter un ticket de son projet
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.ticket_comments (ticket_id, author_id, body) values (ta2, m1, 'Nous regardons'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if not failed then results := array_append(results, 'OK  commentaires : un membre peut commenter un ticket de son projet');
  else results := array_append(results, format('ERR commentaires : un membre peut commenter un ticket de son projet (%s)', msg)); errors := errors + 1; end if;

  -- commentaires : une super admin peut commenter
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.ticket_comments (ticket_id, author_id, body) values (ta1, sa, 'Suivi'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if not failed then results := array_append(results, 'OK  commentaires : une super admin peut commenter');
  else results := array_append(results, format('ERR commentaires : une super admin peut commenter (%s)', msg)); errors := errors + 1; end if;

  -- commentaires : impossible de commenter au nom d'un autre
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.ticket_comments (ticket_id, author_id, body) values (ta1, m2, 'usurpation'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%row-level security%' then results := array_append(results, 'OK  commentaires : impossible de commenter au nom d''un autre');
  else results := array_append(results, format('ERR commentaires : impossible de commenter au nom d''un autre (%s)', msg)); errors := errors + 1; end if;

  -- commentaires : le nom de l'auteur ne peut pas être imposé
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.ticket_comments (ticket_id, author_id, body, author_name) values (ta1, m1, 'x', 'Faux nom'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%permission denied%' then results := array_append(results, 'OK  commentaires : le nom de l''auteur ne peut pas être imposé');
  else results := array_append(results, format('ERR commentaires : le nom de l''auteur ne peut pas être imposé (%s)', msg)); errors := errors + 1; end if;

  -- commentaires : un commentaire vide est refusé
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; msg := '';
  begin insert into public.ticket_comments (ticket_id, author_id, body) values (ta1, m1, '   '); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%ticket_comments_body_length%' then results := array_append(results, 'OK  commentaires : un commentaire vide est refusé');
  else results := array_append(results, format('ERR commentaires : un commentaire vide est refusé (%s)', msg)); errors := errors + 1; end if;

  -- commentaires : chacun peut modifier son propre commentaire
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.ticket_comments set body = 'Édité' where id = cm1;
  get diagnostics n = row_count;
  reset role;
  if n = 1 then results := array_append(results, 'OK  commentaires : chacun peut modifier son propre commentaire');
  else results := array_append(results, format('ERR commentaires : chacun peut modifier son propre commentaire (%s)', n)); errors := errors + 1; end if;

  -- commentaires : on ne modifie pas le commentaire d'un autre (membre)
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.ticket_comments set body = 'Piraté' where id = cc1;
  get diagnostics n = row_count;
  reset role;
  if n = 0 then results := array_append(results, 'OK  commentaires : on ne modifie pas le commentaire d''un autre (membre)');
  else results := array_append(results, format('ERR commentaires : on ne modifie pas le commentaire d''un autre (membre) (%s)', n)); errors := errors + 1; end if;

  -- commentaires : on ne modifie pas le commentaire d'un autre (super admin)
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.ticket_comments set body = 'Piraté' where id = cm1;
  get diagnostics n = row_count;
  reset role;
  if n = 0 then results := array_append(results, 'OK  commentaires : on ne modifie pas le commentaire d''un autre (super admin)');
  else results := array_append(results, format('ERR commentaires : on ne modifie pas le commentaire d''un autre (super admin) (%s)', n)); errors := errors + 1; end if;

  -- commentaires : on ne supprime pas le commentaire d'un autre (membre)
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  delete from public.ticket_comments where id = cc1;
  get diagnostics n = row_count;
  reset role;
  if n = 0 then results := array_append(results, 'OK  commentaires : on ne supprime pas le commentaire d''un autre (membre)');
  else results := array_append(results, format('ERR commentaires : on ne supprime pas le commentaire d''un autre (membre) (%s)', n)); errors := errors + 1; end if;

  -- commentaires : on ne supprime pas le commentaire d'un autre (super admin)
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  delete from public.ticket_comments where id = cm1;
  get diagnostics n = row_count;
  reset role;
  if n = 0 then results := array_append(results, 'OK  commentaires : on ne supprime pas le commentaire d''un autre (super admin)');
  else results := array_append(results, format('ERR commentaires : on ne supprime pas le commentaire d''un autre (super admin) (%s)', n)); errors := errors + 1; end if;

  -- commentaires : chacun peut supprimer son propre commentaire
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  delete from public.ticket_comments where id = cm1;
  get diagnostics n = row_count;
  reset role;
  if n = 1 then results := array_append(results, 'OK  commentaires : chacun peut supprimer son propre commentaire');
  else results := array_append(results, format('ERR commentaires : chacun peut supprimer son propre commentaire (%s)', n)); errors := errors + 1; end if;

  -- commentaires : le collaborateur peut supprimer son propre commentaire
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  delete from public.ticket_comments where id = cc1;
  get diagnostics n = row_count;
  reset role;
  if n = 1 then results := array_append(results, 'OK  commentaires : le collaborateur peut supprimer son propre commentaire');
  else results := array_append(results, format('ERR commentaires : le collaborateur peut supprimer son propre commentaire (%s)', n)); errors := errors + 1; end if;

  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', errors, array_to_string(results, E'\n');
end;
$$;
