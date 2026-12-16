-- Test de M5 : feuilles de temps (contrôles en base et règles d'accès pour les 4 rôles :
-- super admin, membre, collaborateur, visiteur non connecté).
-- Lancer avec : npm run db:test
-- Tout est annulé à la fin (exception finale) : rien n'est conservé en base.
create temp table r (ok boolean, label text);
grant all on r to public;
create function pg_temp.chk(ok boolean, label text) returns void language sql as $$ insert into r values (ok, label) $$;

-- Exécute une écriture en tant que la personne donnée (null = visiteur non connecté) ; renvoie « ok:<lignes> » ou « err:<message> ».
create function pg_temp.run(uid uuid, q text) returns text language plpgsql as $$
declare n int; res text;
begin
  if uid is null then
    perform set_config('request.jwt.claims', '', true);
    set local role anon;
  else
    perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
    set local role authenticated;
  end if;
  begin
    execute q;
    get diagnostics n = row_count;
    res := 'ok:' || n;
  exception when others then
    res := 'err:' || sqlerrm;
  end;
  reset role;
  return res;
end $$;

-- Compte les lignes d'une requête de lecture, en tant que la personne donnée.
create function pg_temp.cnt(uid uuid, q text) returns text language plpgsql as $$
declare n int; res text;
begin
  if uid is null then
    perform set_config('request.jwt.claims', '', true);
    set local role anon;
  else
    perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
    set local role authenticated;
  end if;
  begin
    execute 'select count(*) from (' || q || ') s' into n;
    res := n::text;
  exception when others then
    res := 'err:' || sqlerrm;
  end;
  reset role;
  return res;
end $$;

do $$
declare
  sa uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid();
  c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid();
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); parc uuid := gen_random_uuid(); pz uuid := gen_random_uuid();
  ta uuid := gen_random_uuid(); tb uuid := gen_random_uuid(); tc uuid := gen_random_uuid(); tdel uuid := gen_random_uuid();
  e_m1 uuid; e_c1 uuid; e_big uuid; res text; n int; v int;
  d text := '2026-12-14';  -- un lundi
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values (sa,'m5.sa@kwark.education','SA'), (m1,'m5.m1@kwark.education','Membre A'), (m2,'m5.m2@kwark.education','Membre B'),
               (c1,'m5.c1@kwark.education','Collab Un'), (c2,'m5.c2@kwark.education','Collab Deux')) t(id,email,name);
  update public.profiles set role='super_admin' where id = sa;
  update public.profiles set role='membre' where id in (m1, m2);
  insert into public.projects (id, name) values (pa,'ZZ M5 Alpha'), (pb,'ZZ M5 Beta'), (pz,'ZZ M5 Futur archivé');
  insert into public.projects (id, name, status) values (parc,'ZZ M5 Archivé','archive');
  insert into public.project_members (project_id, user_id) values (pa,m1), (pb,m2), (parc,m1), (pz,m1);
  insert into public.tickets (id, project_id, title) values (ta, pa, 'T Alpha'), (tb, pb, 'T Beta'), (tdel, pa, 'T à supprimer');
  insert into public.tickets (id, project_id, title, source, requester_id, requester_name, requester_email)
    values (tc, pa, 'Demande de Collab Un', 'helpdesk', c1, 'Collab Un', 'm5.c1@kwark.education');

  -- ===== Création : qui peut saisir où =====
  res := pg_temp.run(m1, format('insert into public.time_entries (project_id, work_date, duration_minutes) values (%L, %L, 480)', pa, d));
  perform pg_temp.chk(res = 'ok:1', 'membre : saisit sur son projet (' || res || ')');
  res := pg_temp.run(m1, format('insert into public.time_entries (project_id, work_date, duration_minutes) values (%L, %L, 60)', pb, d));
  perform pg_temp.chk(res like 'err:%row-level security%', 'membre : refusé sur un projet qui n''est pas le sien (' || res || ')');
  res := pg_temp.run(m1, format('insert into public.time_entries (activity_label, work_date, duration_minutes) values (%L, %L, 60)', 'Réunion', d));
  perform pg_temp.chk(res = 'ok:1', 'membre : saisit « Hors projet » avec un libellé libre (' || res || ')');
  res := pg_temp.run(c1, format('insert into public.time_entries (project_id, work_date, duration_minutes) values (%L, %L, 120)', pa, d));
  perform pg_temp.chk(res = 'ok:1', 'collaborateur : saisit sur un projet actif (' || res || ')');
  res := pg_temp.run(c1, format('insert into public.time_entries (project_id, work_date, duration_minutes) values (%L, %L, 60)', pb, d));
  perform pg_temp.chk(res = 'ok:1', 'collaborateur : saisit sur n''importe quel projet actif (' || res || ')');
  res := pg_temp.run(c1, format('insert into public.time_entries (activity_label, work_date, duration_minutes) values (%L, %L, 30)', 'Formation', d));
  perform pg_temp.chk(res = 'ok:1', 'collaborateur : saisit « Hors projet » (' || res || ')');
  res := pg_temp.run(sa, format('insert into public.time_entries (project_id, work_date, duration_minutes) values (%L, %L, 90)', pb, d));
  perform pg_temp.chk(res = 'ok:1', 'super admin : saisit sur n''importe quel projet (' || res || ')');
  res := pg_temp.run(null, format('insert into public.time_entries (activity_label, work_date, duration_minutes) values (%L, %L, 60)', 'X', d));
  perform pg_temp.chk(res like 'err:%', 'visiteur non connecté : ne peut pas saisir (' || res || ')');

  -- ===== Contrôles en base =====
  res := pg_temp.run(m1, format('insert into public.time_entries (activity_label, work_date, duration_minutes) values (null, %L, 60)', d));
  perform pg_temp.chk(res like 'err:%libellé%', 'hors projet sans libellé : refusé avec un message en français (' || res || ')');
  res := pg_temp.run(m1, format('insert into public.time_entries (activity_label, work_date, duration_minutes) values (%L, %L, 60)', '   ', d));
  perform pg_temp.chk(res like 'err:%libellé%', 'hors projet avec libellé vide (espaces) : refusé (' || res || ')');
  res := pg_temp.run(m1, format('insert into public.time_entries (activity_label, work_date, duration_minutes) values (%L, %L, 20)', 'Autre', d));
  perform pg_temp.chk(res like 'err:%multiple de 15%', 'durée de 20 minutes : refusée (pas de 15 minutes) (' || res || ')');
  res := pg_temp.run(m1, format('insert into public.time_entries (activity_label, work_date, duration_minutes) values (%L, %L, 0)', 'Autre', d));
  perform pg_temp.chk(res like 'err:%supérieure à zéro%', 'durée nulle : refusée (' || res || ')');
  res := pg_temp.run(m1, format('insert into public.time_entries (activity_label, work_date, duration_minutes) values (%L, %L, -15)', 'Autre', d));
  perform pg_temp.chk(res like 'err:%', 'durée négative : refusée (' || res || ')');
  res := pg_temp.run(m1, format('insert into public.time_entries (activity_label, work_date, duration_minutes) values (%L, %L, 1500)', 'Autre', d));
  perform pg_temp.chk(res like 'err:%24 heures%', 'plus de 24 h en une saisie : refusé (' || res || ')');
  res := pg_temp.run(m1, format('insert into public.time_entries (project_id, work_date, duration_minutes) values (%L, %L, 60)', pa, d));
  -- Depuis la feuille de temps en 3 vues, une case peut porter plusieurs saisies (la limite de 24 h les additionne toutes).
  perform pg_temp.chk(res = 'ok:1', 'deux saisies pour la même case : acceptées (' || res || ')');
  res := pg_temp.run(m1, format('delete from public.time_entries where user_id = %L and project_id = %L and work_date = %L and duration_minutes = 60', m1, pa, d));
  perform pg_temp.chk(res = 'ok:1', 'la saisie ajoutée à la même case est supprimée pour la suite du test (' || res || ')');
  res := pg_temp.run(m1, format('insert into public.time_entries (project_id, work_date, duration_minutes) values (%L, %L, 60)', parc, d));
  perform pg_temp.chk(res like 'err:%archivé%', 'membre : pas de saisie sur un projet archivé (' || res || ')');
  res := pg_temp.run(c1, format('insert into public.time_entries (project_id, work_date, duration_minutes) values (%L, %L, 60)', parc, d));
  perform pg_temp.chk(res like 'err:%archivé%', 'collaborateur : pas de saisie sur un projet archivé (' || res || ')');
  res := pg_temp.run(sa, format('insert into public.time_entries (project_id, work_date, duration_minutes) values (%L, %L, 60)', parc, d));
  perform pg_temp.chk(res like 'err:%archivé%', 'super admin : pas de saisie sur un projet archivé (' || res || ')');

  -- 24 h par personne et par jour (m1 a déjà 8 h + 1 h = 9 h = 540 min ce jour-là)
  res := pg_temp.run(m1, format('insert into public.time_entries (activity_label, work_date, duration_minutes) values (%L, %L, 900)', 'Atelier long', d));
  perform pg_temp.chk(res = 'ok:1', 'jusqu''à exactement 24 h dans la journée : accepté (' || res || ')');
  res := pg_temp.run(m1, format('insert into public.time_entries (activity_label, work_date, duration_minutes) values (%L, %L, 15)', 'Un quart d''heure de trop', d));
  perform pg_temp.chk(res like 'err:%Maximum 24 h par jour : 24 h sont déjà saisies le 14/12/2026.', '24 h + 15 min dans la journée : refusé, message lisible (' || res || ')');
  select id into e_m1 from public.time_entries where user_id = m1 and project_id = pa and work_date = d::date;
  res := pg_temp.run(m1, format('update public.time_entries set duration_minutes = 600 where id = %L', e_m1));
  perform pg_temp.chk(res like 'err:%Maximum 24 h%', 'modifier une saisie pour dépasser 24 h : refusé (' || res || ')');
  res := pg_temp.run(m1, format('update public.time_entries set duration_minutes = 240 where id = %L', e_m1));
  perform pg_temp.chk(res = 'ok:1', 'réduire une saisie : accepté (' || res || ')');
  res := pg_temp.run(c1, format('insert into public.time_entries (activity_label, work_date, duration_minutes) values (%L, %L, 1260)', 'Autre personne, même jour', d));
  perform pg_temp.chk(res like 'err:%3,5 h sont déjà%', 'la limite est par personne : c1 a déjà 3 h 30 ce jour-là (' || res || ')');
  res := pg_temp.run(c1, format('insert into public.time_entries (activity_label, work_date, duration_minutes) values (%L, %L, 1200)', 'Autre', '2026-12-15'));
  perform pg_temp.chk(res = 'ok:1', 'un autre jour a son propre plafond de 24 h (' || res || ')');

  -- ===== Tickets =====
  res := pg_temp.run(m1, format('insert into public.time_entries (project_id, ticket_id, work_date, duration_minutes) values (%L, %L, %L, 60)', pa, ta, '2026-12-16'));
  perform pg_temp.chk(res = 'ok:1', 'membre : saisit sur un ticket de son projet (' || res || ')');
  res := pg_temp.run(m1, format('insert into public.time_entries (project_id, ticket_id, work_date, duration_minutes) values (%L, %L, %L, 60)', pa, tb, '2026-12-16'));
  perform pg_temp.chk(res like 'err:%', 'membre : refusé sur le ticket d''un autre projet (' || res || ')');
  res := pg_temp.run(m1, format('insert into public.time_entries (ticket_id, activity_label, work_date, duration_minutes) values (%L, %L, %L, 60)', ta, 'X', '2026-12-16'));
  perform pg_temp.chk(res like 'err:%', 'un ticket sans projet : refusé (' || res || ')');
  res := pg_temp.run(c1, format('insert into public.time_entries (project_id, ticket_id, work_date, duration_minutes) values (%L, %L, %L, 60)', pa, tc, '2026-12-16'));
  perform pg_temp.chk(res = 'ok:1', 'collaborateur : saisit sur sa propre demande (' || res || ')');
  res := pg_temp.run(c1, format('insert into public.time_entries (project_id, ticket_id, work_date, duration_minutes) values (%L, %L, %L, 60)', pa, ta, '2026-12-16'));
  perform pg_temp.chk(res like 'err:%', 'collaborateur : refusé sur un ticket qui n''est pas sa demande (' || res || ')');

  -- ===== Lecture : chacun ses heures, les super admins lisent tout =====
  perform pg_temp.chk(pg_temp.cnt(m1, 'select 1 from public.time_entries where user_id <> auth.uid()') = '0', 'membre : ne lit aucune heure d''une autre personne');
  perform pg_temp.chk(pg_temp.cnt(m1, 'select 1 from public.time_entries where user_id = auth.uid()')::int >= 4, 'membre : lit ses propres heures');
  perform pg_temp.chk(pg_temp.cnt(m2, 'select 1 from public.time_entries') = '0', 'autre membre sans saisie : ne voit rien, même sur son projet');
  perform pg_temp.chk(pg_temp.cnt(c1, 'select 1 from public.time_entries where user_id <> auth.uid()') = '0', 'collaborateur : ne lit aucune heure d''une autre personne');
  perform pg_temp.chk(pg_temp.cnt(c1, 'select 1 from public.time_entries where user_id = auth.uid()')::int >= 4, 'collaborateur : lit ses propres heures');
  perform pg_temp.chk(pg_temp.cnt(c2, 'select 1 from public.time_entries') = '0', 'collaborateur sans saisie : ne voit rien');
  select count(*) into n from public.time_entries;  -- toutes les lignes de la base, y compris les vraies saisies
  perform pg_temp.chk(pg_temp.cnt(sa, 'select 1 from public.time_entries')::int = n, 'super admin : lit les heures de tout le monde (' || n || ' lignes)');
  perform pg_temp.chk(pg_temp.cnt(null, 'select 1 from public.time_entries') like 'err:%', 'visiteur non connecté : lecture refusée');

  -- ===== Modification / suppression : uniquement les siennes =====
  select id into e_c1 from public.time_entries where user_id = c1 and activity_label = 'Formation';
  res := pg_temp.run(m1, format('update public.time_entries set duration_minutes = 15 where id = %L', e_c1));
  perform pg_temp.chk(res = 'ok:0', 'membre : ne modifie pas les heures d''un collaborateur (' || res || ')');
  res := pg_temp.run(m1, format('delete from public.time_entries where id = %L', e_c1));
  perform pg_temp.chk(res = 'ok:0', 'membre : ne supprime pas les heures d''un collaborateur (' || res || ')');
  res := pg_temp.run(c1, format('update public.time_entries set duration_minutes = 15 where id = %L', e_m1));
  perform pg_temp.chk(res = 'ok:0', 'collaborateur : ne modifie pas les heures d''un membre (' || res || ')');
  res := pg_temp.run(sa, format('update public.time_entries set duration_minutes = 15 where id = %L', e_m1));
  perform pg_temp.chk(res = 'ok:0', 'super admin : ne modifie PAS les heures d''une autre personne (' || res || ')');
  res := pg_temp.run(sa, format('update public.time_entries set comment = %L where id = %L', 'pirate', e_c1));
  perform pg_temp.chk(res = 'ok:0', 'super admin : ne modifie pas un commentaire d''une autre personne (' || res || ')');
  res := pg_temp.run(sa, format('delete from public.time_entries where id = %L', e_m1));
  perform pg_temp.chk(res = 'ok:0', 'super admin : ne supprime PAS les heures d''une autre personne (' || res || ')');
  perform pg_temp.chk((select duration_minutes from public.time_entries where id = e_m1) = 240, 'les heures de la personne sont restées intactes');
  res := pg_temp.run(m1, format('update public.time_entries set user_id = %L where id = %L', c1, e_m1));
  perform pg_temp.chk(res like 'err:%permission denied%', 'on ne peut pas changer le propriétaire d''une saisie (' || res || ')');
  res := pg_temp.run(m1, format('insert into public.time_entries (user_id, activity_label, work_date, duration_minutes) values (%L, %L, %L, 60)', c1, 'Au nom d''un autre', '2026-12-17'));
  perform pg_temp.chk(res like 'err:%permission denied%', 'on ne peut pas saisir au nom d''une autre personne (' || res || ')');
  res := pg_temp.run(m1, format('update public.time_entries set project_id = %L where id = %L', pb, e_m1));
  perform pg_temp.chk(res like 'err:%row-level security%', 'membre : ne déplace pas une saisie vers un projet qui n''est pas le sien (' || res || ')');
  res := pg_temp.run(m1, format('update public.time_entries set comment = %L where id = %L', '  réunion de cadrage  ', e_m1));
  perform pg_temp.chk(res = 'ok:1' and (select comment from public.time_entries where id = e_m1) = 'réunion de cadrage', 'modifier son commentaire : accepté, espaces retirés (' || res || ')');
  res := pg_temp.run(m1, format('delete from public.time_entries where id = %L', e_m1));
  perform pg_temp.chk(res = 'ok:1', 'membre : supprime ses propres heures (' || res || ')');
  res := pg_temp.run(null, format('delete from public.time_entries where id = %L', e_c1));
  perform pg_temp.chk(res like 'err:%', 'visiteur non connecté : suppression refusée (' || res || ')');

  -- ===== Projet archivé après coup, ticket supprimé =====
  insert into public.time_entries (user_id, project_id, work_date, duration_minutes) values (m1, pz, '2026-12-18', 60) returning id into e_big;
  update public.projects set status = 'archive' where id = pz;
  res := pg_temp.run(m1, format('update public.time_entries set duration_minutes = 120 where id = %L', e_big));
  perform pg_temp.chk(res like 'err:%archivé%', 'projet archivé après coup : on ne change plus les heures (' || res || ')');
  res := pg_temp.run(m1, format('update public.time_entries set comment = %L where id = %L', 'note', e_big));
  perform pg_temp.chk(res = 'ok:1', 'projet archivé : le commentaire reste modifiable (' || res || ')');
  res := pg_temp.run(m1, format('delete from public.time_entries where id = %L', e_big));
  perform pg_temp.chk(res = 'ok:1', 'projet archivé : on peut retirer ses propres heures (' || res || ')');
  insert into public.time_entries (user_id, project_id, ticket_id, work_date, duration_minutes) values (m1, pa, tdel, '2026-12-19', 30);
  delete from public.tickets where id = tdel;
  perform pg_temp.chk((select ticket_id is null and project_id = pa from public.time_entries where user_id = m1 and work_date = '2026-12-19'), 'ticket supprimé : les heures restent, rattachées au projet');

  -- ===== Liste des projets où saisir =====
  perform pg_temp.chk(pg_temp.cnt(m1, 'select 1 from public.list_timesheet_projects() where name like ''ZZ M5%''') = '1', 'liste des projets : le membre ne voit que son projet actif (' || pg_temp.cnt(m1, 'select 1 from public.list_timesheet_projects() where name like ''ZZ M5%''') || ')');
  perform pg_temp.chk(pg_temp.cnt(c2, 'select 1 from public.list_timesheet_projects() where name like ''ZZ M5%''') = '2', 'liste des projets : le collaborateur voit tous les projets actifs, pas les archivés (' || pg_temp.cnt(c2, 'select 1 from public.list_timesheet_projects() where name like ''ZZ M5%''') || ')');
  perform pg_temp.chk(pg_temp.cnt(sa, 'select 1 from public.list_timesheet_projects() where name like ''ZZ M5%''') = '2', 'liste des projets : le super admin voit tous les projets actifs');
  perform pg_temp.chk(pg_temp.cnt(null, 'select 1 from public.list_timesheet_projects()') like 'err:%', 'liste des projets : refusée au visiteur non connecté');
  perform pg_temp.chk(pg_temp.cnt(null, 'select 1 from public.projects') like 'err:%', 'les visiteurs ne lisent toujours pas la table projects');
  -- le collaborateur lit les noms via la fonction, mais toujours pas la table projects
  perform pg_temp.chk(pg_temp.cnt(c2, 'select 1 from public.projects') = '0', 'F2 inchangé : le collaborateur ne lit toujours pas la table projects');

  select count(*) filter (where not ok), string_agg((case when ok then 'OK  ' else 'ERR ' end) || label, E'\n') into n, res from r;
  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', n, res;
end;
$$;
