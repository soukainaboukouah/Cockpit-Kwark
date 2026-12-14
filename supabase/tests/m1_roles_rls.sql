-- Test des règles d'accès de M1 (profiles, project_members).
-- Lancer avec : npm run db:test
-- Tout le test est annulé à la fin (exception finale) : rien n'est conservé en base.
do $$
declare
  sa1 uuid := gen_random_uuid();
  sa2 uuid := gen_random_uuid();
  m1  uuid := gen_random_uuid();
  m2  uuid := gen_random_uuid();
  c1  uuid := gen_random_uuid();
  x1  uuid := gen_random_uuid();
  p1  uuid := gen_random_uuid();
  p2  uuid := gen_random_uuid();
  test_ids uuid[];
  n int;
  failed boolean;
  results text[] := '{}';
  errors int := 0;
begin
  test_ids := array[sa1, sa2, m1, m2, c1, x1];

  -- Utilisateurs de test (le trigger crée les profils)
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values
    (sa1, 'test.sa1@kwark.education', 'SA Un'),
    (sa2, 'test.sa2@kwark.education', 'SA Deux'),
    (m1,  'test.m1@kwark.education',  'Membre Un'),
    (m2,  'test.m2@kwark.education',  'Membre Deux'),
    (c1,  'test.c1@kwark.education',  'Collab Un'),
    (x1,  'TEST.X1@Kwark.Education',  'Membre Trois')
  ) as t(id, email, name);

  select count(*) into n from public.profiles where id = any(test_ids);
  if n = 6 then results := array_append(results, 'OK  profils créés automatiquement (6)');
  else results := array_append(results, format('ERR profils créés : %s au lieu de 6', n)); errors := errors + 1; end if;

  select count(*) into n from public.profiles where id = x1 and email = 'test.x1@kwark.education' and role = 'collaborateur';
  if n = 1 then results := array_append(results, 'OK  e-mail mis en minuscules, rôle par défaut collaborateur');
  else results := array_append(results, 'ERR e-mail/rôle par défaut'); errors := errors + 1; end if;

  -- Refus d'une adresse hors domaine
  failed := false;
  begin
    insert into auth.users (id, instance_id, aud, role, email)
    values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pirate@gmail.com');
  exception when others then failed := true;
  end;
  if failed then results := array_append(results, 'OK  adresse @gmail.com refusée par la base');
  else results := array_append(results, 'ERR adresse @gmail.com acceptée'); errors := errors + 1; end if;

  -- Rôles (depuis l'éditeur SQL : autorisé)
  update public.profiles set role = 'super_admin' where id in (sa1, sa2);
  update public.profiles set role = 'membre' where id in (m1, m2, x1);

  -- Depuis M2, project_members pointe vers de vrais projets.
  insert into public.projects (id, name) values (p1, 'ZZ Test F1 Un'), (p2, 'ZZ Test F1 Deux');
  insert into public.project_members (project_id, user_id) values (p1, m1), (p1, c1), (p1, x1), (p2, m2);

  -- ---------- Collaborateur ----------
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.profiles where id = any(test_ids);
  if n = 1 then results := array_append(results, 'OK  collaborateur : ne voit que son profil');
  else results := array_append(results, format('ERR collaborateur voit %s profils', n)); errors := errors + 1; end if;
  select count(*) into n from public.project_members;
  if n = 1 then results := array_append(results, 'OK  collaborateur : ne voit que ses propres projets');
  else results := array_append(results, format('ERR collaborateur voit %s appartenances', n)); errors := errors + 1; end if;
  failed := false;
  begin update public.profiles set role = 'super_admin' where id = c1; exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  collaborateur : ne peut pas changer son rôle');
  else results := array_append(results, 'ERR collaborateur a changé son rôle'); errors := errors + 1; end if;
  failed := false;
  begin update public.profiles set email = 'autre@kwark.education' where id = c1; exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  collaborateur : ne peut pas changer son e-mail');
  else results := array_append(results, 'ERR collaborateur a changé son e-mail'); errors := errors + 1; end if;
  update public.profiles set full_name = 'Collab Renommé' where id = c1;
  get diagnostics n = row_count;
  if n = 1 then results := array_append(results, 'OK  collaborateur : peut modifier son nom');
  else results := array_append(results, 'ERR collaborateur ne peut pas modifier son nom'); errors := errors + 1; end if;
  reset role;

  -- ---------- Membre ----------
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.profiles where id = any(test_ids);
  if n = 3 then results := array_append(results, 'OK  membre : voit son profil + les 2 personnes de son projet');
  else results := array_append(results, format('ERR membre voit %s profils au lieu de 3', n)); errors := errors + 1; end if;
  select count(*) into n from public.profiles where id in (m2, sa1, sa2);
  if n = 0 then results := array_append(results, 'OK  membre : ne voit pas les personnes hors de ses projets');
  else results := array_append(results, 'ERR membre voit des personnes hors projet'); errors := errors + 1; end if;
  select count(*) into n from public.project_members;
  if n = 3 then results := array_append(results, 'OK  membre : voit les membres de son projet');
  else results := array_append(results, format('ERR membre voit %s appartenances', n)); errors := errors + 1; end if;
  update public.profiles set full_name = 'Piraté' where id = c1;
  get diagnostics n = row_count;
  if n = 0 then results := array_append(results, 'OK  membre : ne peut pas modifier le profil d''un autre');
  else results := array_append(results, 'ERR membre a modifié un autre profil'); errors := errors + 1; end if;
  failed := false;
  begin update public.profiles set role = 'super_admin' where id = m1; exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  membre : ne peut pas changer son rôle');
  else results := array_append(results, 'ERR membre a changé son rôle'); errors := errors + 1; end if;
  failed := false;
  begin insert into public.project_members (project_id, user_id) values (p2, m1); exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  membre : ne peut pas s''ajouter à un projet');
  else results := array_append(results, 'ERR membre s''est ajouté à un projet'); errors := errors + 1; end if;
  reset role;

  -- ---------- Super admin ----------
  perform set_config('request.jwt.claims', json_build_object('sub', sa1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.profiles where id = any(test_ids);
  if n = 6 then results := array_append(results, 'OK  super admin : voit tous les profils');
  else results := array_append(results, format('ERR super admin voit %s profils', n)); errors := errors + 1; end if;
  update public.profiles set role = 'collaborateur' where id = m2;
  get diagnostics n = row_count;
  if n = 1 then results := array_append(results, 'OK  super admin : peut changer un rôle');
  else results := array_append(results, 'ERR super admin ne peut pas changer un rôle'); errors := errors + 1; end if;
  insert into public.project_members (project_id, user_id) values (p2, c1);
  delete from public.project_members where project_id = p2 and user_id = c1;
  get diagnostics n = row_count;
  if n = 1 then results := array_append(results, 'OK  super admin : peut ajouter/retirer une personne d''un projet');
  else results := array_append(results, 'ERR super admin projets'); errors := errors + 1; end if;
  -- Retirer la dernière super admin est impossible (on ignore d'éventuelles vraies super admins)
  update public.profiles set role = 'membre' where id = sa2;
  if not exists (select 1 from public.profiles where role = 'super_admin' and id <> sa1) then
    failed := false;
    begin update public.profiles set role = 'membre' where id = sa1; exception when others then failed := true; end;
    if failed then results := array_append(results, 'OK  impossible de retirer la dernière super admin');
    else results := array_append(results, 'ERR la dernière super admin a pu être retirée'); errors := errors + 1; end if;
  else
    results := array_append(results, 'OK  (test « dernière super admin » ignoré : d''autres super admins existent)');
  end if;
  reset role;

  -- ---------- Visiteur non connecté ----------
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  failed := false;
  begin select count(*) into n from public.profiles; exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  visiteur non connecté : aucun accès aux profils');
  else results := array_append(results, 'ERR visiteur non connecté a accès aux profils'); errors := errors + 1; end if;
  reset role;

  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', errors, array_to_string(results, E'\n');
end;
$$;
