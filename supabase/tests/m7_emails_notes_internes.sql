-- Test de M7 : notes internes / réponses envoyées par e-mail, journal des e-mails, notification d'assignation.
-- Lancer avec : npm run db:test
-- Tout est annulé à la fin (exception finale) : rien n'est conservé en base.
create temp table r (ok boolean, label text);
grant all on r to public;
create function pg_temp.chk(ok boolean, label text) returns void language sql as $$ insert into r values (ok, label) $$;

do $$
declare
  sa uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid(); m3 uuid := gen_random_uuid();
  c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid();
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid();
  t uuid; n int; failed boolean; cid_note uuid; cid_mail uuid; cid_mine uuid; rows int;
  msg text;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values (sa,'m7.sa@kwark.education','SA'), (m1,'m7.m1@kwark.education','Membre Un'), (m2,'m7.m2@kwark.education','Membre Deux'),
               (m3,'m7.m3@kwark.education','Membre Trois'), (c1,'m7.c1@kwark.education','Collab Un'), (c2,'m7.c2@kwark.education','Collab Deux')) v(id,email,name);
  update public.profiles set role='super_admin' where id = sa;
  update public.profiles set role='membre' where id in (m1, m2, m3);
  insert into public.projects (id, name) values (pa,'ZZ M7 Alpha'), (pb,'ZZ M7 Beta');
  insert into public.project_members (project_id, user_id) values (pa,m1), (pa,m3), (pb,m2);
  -- Un ticket du projet Alpha demandé par le collaborateur c1.
  insert into public.tickets (project_id, title, requester_id) values (pa, 'ZZ M7 Ticket', c1) returning id into t;

  -- ===== Commentaires existants et par défaut : visibles du demandeur (public) =====
  perform pg_temp.chk((select column_default like '%public%' from information_schema.columns
                       where table_schema='public' and table_name='ticket_comments' and column_name='visibility'),
                      'commentaires : la visibilité par défaut est « public » (les commentaires existants restent visibles comme avant)');

  -- ===== Un membre écrit une note interne et un commentaire public =====
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.ticket_comments (ticket_id, author_id, body, visibility) values (t, m1, 'Note réservée à l''équipe', 'interne') returning id into cid_note;
  insert into public.ticket_comments (ticket_id, author_id, body, visibility) values (t, m1, 'Commentaire visible', 'public') returning id into cid_mine;
  reset role;
  perform pg_temp.chk(cid_note is not null and cid_mine is not null, 'membre du projet : peut écrire une note interne et un commentaire public');

  -- ===== Trace d'envoi : écrite par le serveur seulement =====
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.ticket_comments (ticket_id, author_id, body, email_status, emailed_to) values (t, m1, 'Faux envoi', 'envoye', 'x@y.fr');
    failed := false;
  exception when others then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'membre : ne peut pas écrire lui-même « envoyé par e-mail » (trace réservée au serveur)');

  set local role service_role;
  insert into public.ticket_comments (ticket_id, author_id, body, visibility, email_status, emailed_to)
    values (t, m1, 'Réponse envoyée', 'public', 'envoye', 'demandeur@exemple.fr') returning id into cid_mail;
  reset role;
  perform pg_temp.chk((select author_name = 'Membre Un' from public.ticket_comments where id = cid_mail),
                      'réponse par e-mail : le nom de l''auteur est rempli par le serveur');

  -- ===== Modification : pas après un envoi par e-mail =====
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.ticket_comments set body = 'Réponse modifiée après envoi' where id = cid_mail;
  get diagnostics rows = row_count;
  reset role; perform pg_temp.chk(rows = 0, 'une réponse déjà envoyée par e-mail ne peut plus être modifiée');
  set local role authenticated;
  update public.ticket_comments set body = 'Commentaire corrigé' where id = cid_mine;
  get diagnostics rows = row_count;
  reset role; perform pg_temp.chk(rows = 1, 'un commentaire normal reste modifiable par son auteur');

  -- ===== Le collaborateur demandeur ne lit jamais les notes internes =====
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.ticket_comments where ticket_id = t and visibility = 'interne';
  reset role; perform pg_temp.chk(n = 0, 'collaborateur demandeur : ne voit aucune note interne');
  set local role authenticated;
  select count(*) into n from public.ticket_comments where ticket_id = t;
  reset role; perform pg_temp.chk(n = 2, format('collaborateur demandeur : voit les commentaires publics et les réponses envoyées (%s sur 2)', n));
  set local role authenticated;
  begin
    insert into public.ticket_comments (ticket_id, author_id, body, visibility) values (t, c1, 'Je tente une note interne', 'interne');
    failed := false;
  exception when others then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'collaborateur : ne peut pas écrire de note interne');
  set local role authenticated;
  insert into public.ticket_comments (ticket_id, author_id, body) values (t, c1, 'Merci pour votre aide');
  reset role; perform pg_temp.chk(true, 'collaborateur demandeur : peut toujours répondre (commentaire public)');

  -- ===== Autres personnes : aucun accès =====
  perform set_config('request.jwt.claims', json_build_object('sub', c2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.ticket_comments where ticket_id = t;
  reset role; perform pg_temp.chk(n = 0, 'autre collaborateur : ne voit aucun commentaire de ce ticket');
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.ticket_comments where ticket_id = t;
  reset role; perform pg_temp.chk(n = 0, 'membre d''un autre projet : ne voit ni les notes ni les réponses');
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.ticket_comments where ticket_id = t;
  reset role; perform pg_temp.chk(n = 4, format('super admin : voit tous les commentaires, notes internes comprises (%s sur 4)', n));

  -- ===== Journal des e-mails =====
  set local role service_role;
  insert into public.email_logs (kind, ticket_id, to_email, subject, status, error)
    values ('reponse_demandeur', t, 'demandeur@exemple.fr', 'Votre demande', 'echec', 'Resend 403 : test'),
           ('accuse_reception', t, 'demandeur@exemple.fr', 'Reçue', 'envoye', null);
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.email_logs where ticket_id = t;
  reset role; perform pg_temp.chk(n = 2, format('journal des e-mails : une super admin le lit (%s)', n));
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.email_logs;
  reset role; perform pg_temp.chk(n = 0, 'journal des e-mails : un membre ne lit rien');
  set local role authenticated;
  begin insert into public.email_logs (kind, to_email, subject, status) values ('assignation','a@b.fr','x','envoye'); failed := false; exception when others then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'journal des e-mails : personne ne peut y écrire depuis l''application');
  set local role anon;
  begin perform 1 from public.email_logs limit 1; failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'journal des e-mails : un visiteur ne le lit pas');

  -- ===== Notification d'assignation =====
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.tickets set assignee_id = m3 where id = t;
  reset role;
  perform pg_temp.chk((select count(*) = 1 from public.notifications where user_id = m3 and ticket_id = t and type = 'assignation'
                         and message like 'Membre Un vous a assigné le ticket #%'),
                      'assignation par un membre : la personne assignée reçoit une notification');
  set local role authenticated;
  update public.tickets set assignee_id = m1 where id = t;
  reset role;
  perform pg_temp.chk(not exists (select 1 from public.notifications where user_id = m1 and type = 'assignation'),
                      'auto-assignation : aucune notification');
  set local role authenticated;
  update public.tickets set assignee_id = m3 where id = t;
  update public.tickets set title = 'ZZ M7 Ticket renommé' where id = t;
  reset role;
  perform pg_temp.chk((select count(*) = 2 from public.notifications where user_id = m3 and type = 'assignation'),
                      'ré-assignation à la même personne : nouvelle notification ; changer le titre : aucune');

  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  set local role service_role;
  update public.tickets set assignee_id = null where id = t;
  update public.tickets set assignee_id = m3 where id = t;
  reset role;
  perform pg_temp.chk((select count(*) = 2 from public.notifications where user_id = m3 and type = 'assignation'),
                      'écriture serveur sans personne connectée (scripts, démo) : aucune notification');

  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.notifications where user_id = m3;
  reset role; perform pg_temp.chk(n = 0, 'notification d''assignation : visible seulement de la personne assignée');

  select count(*) filter (where not ok), string_agg((case when ok then 'OK  ' else 'ERR ' end) || label, E'\n') into n, msg from r;
  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', n, msg;
end;
$$;
