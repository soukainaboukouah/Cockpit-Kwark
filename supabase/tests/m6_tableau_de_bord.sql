-- Test de M6 : tableau de bord (get_dashboard) pour les 4 profils : super admin, membre,
-- collaborateur, visiteur non connecté. Vérifie surtout l'isolation : un membre ne voit
-- jamais les chiffres d'un projet qui n'est pas le sien, ni les heures des autres.
-- Lancer avec : npm run db:test
-- Tout est annulé à la fin (exception finale) : rien n'est conservé en base.
create temp table r (ok boolean, label text);
grant all on r to public;
create function pg_temp.chk(ok boolean, label text) returns void language sql as $$ insert into r values (ok, label) $$;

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
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    execute 'select count(*) from (' || q || ') s' into n;
    res := n::text;
  exception when others then
    res := 'err:' || sqlerrm;
  end;
  reset role;
  return res;
end $$;

-- Appelle get_dashboard en tant que la personne donnée ; renvoie le JSON, ou {"error": "…"}.
create function pg_temp.dash(uid uuid, pid uuid default null) returns jsonb language plpgsql as $$
declare res jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    res := public.get_dashboard(pid);
  exception when others then
    res := jsonb_build_object('error', sqlerrm);
  end;
  reset role;
  return res;
end $$;

create function pg_temp.card(d jsonb, k text) returns int language sql as $$ select (d->'cards'->>k)::int $$;
create function pg_temp.names(d jsonb, k text) returns text language sql as $$
  select coalesce(string_agg(e->>'name', ',' order by e->>'name'), '') from jsonb_array_elements(d->k) e where e->>'name' like 'ZZ M6%' or e->>'name' in ('Hors projet', 'Projet non accessible') $$;

do $$
declare
  sa uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid();
  c1 uuid := gen_random_uuid(); m3 uuid := gen_random_uuid();
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); parc uuid := gen_random_uuid(); pvide uuid := gen_random_uuid();
  t_old uuid := gen_random_uuid();
  base jsonb; d jsonb; res text; n int; month1 date := date_trunc('month', now() at time zone 'Europe/Paris')::date;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values (sa,'m6.sa@kwark.education','SA'), (m1,'m6.m1@kwark.education','Membre A'), (m2,'m6.m2@kwark.education','Membre B'),
               (c1,'m6.c1@kwark.education','Collab Un'), (m3,'m6.m3@kwark.education','Membre sans projet')) t(id,email,name);
  update public.profiles set role='super_admin' where id = sa;
  update public.profiles set role='membre' where id in (m1, m2, m3);

  -- État de départ de la base (pour comparer par différence : la base contient déjà de vraies données).
  base := pg_temp.dash(sa);
  perform pg_temp.chk(base ? 'cards' and base->>'scope' = 'tous', 'super admin : le tableau de bord répond (portée « tous »)');

  insert into public.projects (id, name) values (pa,'ZZ M6 Alpha'), (pb,'ZZ M6 Beta'), (pvide,'ZZ M6 Vide');
  insert into public.projects (id, name, status) values (parc,'ZZ M6 Archivé avec ticket','archive');
  insert into public.project_members (project_id, user_id) values (pa,m1), (pb,m2);
  -- Alpha : 3 ouverts (1 urgent, 1 bloqué), 1 fait ; une demande du helpdesk. Beta : 2 ouverts (1 urgent). Archivé : 1 ouvert.
  insert into public.tickets (project_id, title, status, priority) values
    (pa, 'A urgent', 'en_cours', 'urgente'), (pa, 'A bloqué', 'bloque', 'normale'), (pa, 'A fait', 'fait', 'basse'),
    (pb, 'B urgent', 'a_faire', 'urgente'), (pb, 'B normal', 'a_faire', 'normale'),
    (parc, 'Arc ouvert', 'a_faire', 'basse');
  insert into public.tickets (project_id, title, source, requester_name, requester_email, consent_at) values (pa, 'A helpdesk', 'helpdesk', 'Visiteur', 'v@exemple.test', now());
  -- Un ticket ancien (créé il y a 3 semaines, résolu il y a 2 semaines), pour vérifier le découpage par semaine.
  insert into public.tickets (id, project_id, title, status) values (t_old, pa, 'A ancien', 'fait');
  alter table public.tickets disable trigger tickets_before_write;
  update public.tickets set created_at = now() - interval '21 days', resolved_at = now() - interval '14 days' where id = t_old;
  alter table public.tickets enable trigger tickets_before_write;

  insert into public.time_entries (user_id, project_id, work_date, duration_minutes) values
    (m1, pa, month1, 120), (m2, pb, month1, 60), (sa, pa, month1, 45);
  insert into public.time_entries (user_id, project_id, activity_label, work_date, duration_minutes) values (sa, null, 'Réunion', month1, 30);
  -- Heures du mois précédent : ne comptent pas dans « heures du mois ».
  insert into public.time_entries (user_id, project_id, work_date, duration_minutes) values (m1, pa, (month1 - 10), 480);

  -- ===== Super admin : tout =====
  d := pg_temp.dash(sa);
  perform pg_temp.chk(pg_temp.card(d,'open') - pg_temp.card(base,'open') = 6, 'super admin : tickets ouverts = 3 (Alpha) + 2 (Beta) + 1 (archivé) (+' || (pg_temp.card(d,'open') - pg_temp.card(base,'open')) || ')');
  perform pg_temp.chk(pg_temp.card(d,'urgent_open') - pg_temp.card(base,'urgent_open') = 2, 'super admin : tickets urgents ouverts');
  perform pg_temp.chk(pg_temp.card(d,'blocked') - pg_temp.card(base,'blocked') = 1, 'super admin : tickets bloqués');
  perform pg_temp.chk(pg_temp.card(d,'new_requests_week') - pg_temp.card(base,'new_requests_week') = 1, 'super admin : nouvelles demandes de la semaine (helpdesk uniquement)');
  perform pg_temp.chk(pg_temp.card(d,'month_minutes') - pg_temp.card(base,'month_minutes') = 255, 'super admin : heures du mois = toute l''équipe (120+60+45+30), sans le mois précédent (+' || (pg_temp.card(d,'month_minutes') - pg_temp.card(base,'month_minutes')) || ' min)');
  perform pg_temp.chk(pg_temp.names(d,'open_by_project') = 'ZZ M6 Alpha,ZZ M6 Archivé avec ticket,ZZ M6 Beta,ZZ M6 Vide', 'super admin : tickets ouverts par projet = actifs (même à zéro) + archivé qui a un ticket ouvert (' || pg_temp.names(d,'open_by_project') || ')');
  perform pg_temp.chk(pg_temp.names(d,'hours_by_project') = 'Hors projet,ZZ M6 Alpha,ZZ M6 Beta', 'super admin : heures par projet, avec « Hors projet » (' || pg_temp.names(d,'hours_by_project') || ')');
  perform pg_temp.chk(jsonb_array_length(d->'weekly') = 8, 'courbes : 8 semaines');
  perform pg_temp.chk((d->'weekly'->7->>'week_start')::date = (d->>'week_start')::date, 'courbes : la dernière semaine est la semaine en cours (un lundi)');
  perform pg_temp.chk(extract(isodow from (d->>'week_start')::date) = 1, 'la semaine commence un lundi');

  -- ===== Filtre par projet (super admin) =====
  d := pg_temp.dash(sa, pa);
  perform pg_temp.chk(pg_temp.card(d,'open') = 3 and pg_temp.card(d,'urgent_open') = 1 and pg_temp.card(d,'blocked') = 1 and pg_temp.card(d,'new_requests_week') = 1, 'filtre Alpha : 3 ouverts, 1 urgent, 1 bloqué, 1 demande (' || (d->'cards')::text || ')');
  perform pg_temp.chk(pg_temp.card(d,'month_minutes') = 165, 'filtre Alpha : heures du mois = 120 + 45');
  perform pg_temp.chk(jsonb_array_length(d->'open_by_project') = 1 and pg_temp.names(d,'hours_by_project') = 'ZZ M6 Alpha', 'filtre Alpha : un seul projet dans les graphiques');
  perform pg_temp.chk((d->'weekly'->7->>'created')::int = 4 and (d->'weekly'->7->>'resolved')::int = 1, 'courbes (Alpha) : semaine en cours = 4 créés (dont 1 helpdesk), 1 résolu (' || (d->'weekly'->7)::text || ')');
  perform pg_temp.chk((d->'weekly'->4->>'created')::int = 1 and (d->'weekly'->5->>'resolved')::int = 1, 'courbes (Alpha) : ticket créé il y a 3 semaines et résolu il y a 2 semaines, dans les bonnes semaines');

  -- ===== Membre : seulement ses projets et ses heures =====
  d := pg_temp.dash(m1);
  perform pg_temp.chk(d->>'scope' = 'mes_projets', 'membre : portée « mes projets »');
  perform pg_temp.chk(pg_temp.card(d,'open') = 3 and pg_temp.card(d,'urgent_open') = 1 and pg_temp.card(d,'blocked') = 1, 'membre A : ne compte que les tickets d''Alpha (' || (d->'cards')::text || ')');
  perform pg_temp.chk(pg_temp.names(d,'open_by_project') = 'ZZ M6 Alpha', 'membre A : ne voit ni Beta, ni l''archivé, ni Vide dans les graphiques (' || pg_temp.names(d,'open_by_project') || ')');
  perform pg_temp.chk(pg_temp.card(d,'month_minutes') = 120 and pg_temp.names(d,'hours_by_project') = 'ZZ M6 Alpha', 'membre A : seulement SES heures (120 min), pas les 45 min de la super admin sur le même projet');
  d := pg_temp.dash(m2);
  perform pg_temp.chk(pg_temp.card(d,'open') = 2 and pg_temp.card(d,'urgent_open') = 1 and pg_temp.card(d,'blocked') = 0 and pg_temp.card(d,'month_minutes') = 60, 'membre B : ne voit que Beta (' || (d->'cards')::text || ')');
  d := pg_temp.dash(m3);
  perform pg_temp.chk(pg_temp.card(d,'open') = 0 and pg_temp.card(d,'month_minutes') = 0 and d->'open_by_project' = '[]'::jsonb, 'membre sans projet : tout est à zéro, rien à voir');
  d := pg_temp.dash(m1, pb);
  perform pg_temp.chk(d->>'error' like '%introuvable%', 'membre A filtre sur Beta (pas le sien) : refusé (' || coalesce(d->>'error', 'aucune erreur') || ')');
  d := pg_temp.dash(m1, pvide);
  perform pg_temp.chk(d->>'error' like '%introuvable%', 'membre A filtre sur un projet dont il n''est pas membre : refusé');
  d := pg_temp.dash(m1, gen_random_uuid());
  perform pg_temp.chk(d->>'error' like '%introuvable%', 'filtre sur un projet inexistant : même message que pour un projet interdit');

  -- ===== Collaborateur et visiteur : refusés =====
  d := pg_temp.dash(c1);
  perform pg_temp.chk(d->>'error' like '%réservé%', 'collaborateur : accès refusé (' || coalesce(d->>'error', 'aucune erreur') || ')');
  res := pg_temp.run(null, 'select public.get_dashboard()');
  perform pg_temp.chk(res like 'err:%', 'visiteur non connecté : appel refusé (' || res || ')');

  -- ===== F2 et F5 inchangés =====
  perform pg_temp.chk(pg_temp.run(m1, format('update public.time_entries set duration_minutes = 15 where user_id = %L and work_date = %L and project_id = %L and duration_minutes = 120', sa, month1, pa)) = 'ok:0', 'F5 inchangé : un membre ne modifie toujours pas les heures des autres');
  perform pg_temp.chk(pg_temp.cnt(m1, format('select 1 from public.tickets where project_id = %L', pb)) = '0', 'F2 inchangé : un membre ne lit aucun ticket de Beta');

  select count(*) filter (where not ok), string_agg((case when ok then 'OK  ' else 'ERR ' end) || label, E'\n') into n, res from r;
  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', n, res;
end;
$$;
