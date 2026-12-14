-- Test de M3 : helpdesk public (création + limite), notifications, accès par rôle et visiteur sans compte.
-- Lancer avec : npm run db:test
-- Tout est annulé à la fin (exception finale) : rien n'est conservé en base.
create temp table r (ok boolean, label text);
grant all on r to public;
create function pg_temp.chk(ok boolean, label text) returns void language sql as $$ insert into r values (ok, label) $$;

do $$
declare
  sa uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid();
  c1 uuid := gen_random_uuid(); c3 uuid := gen_random_uuid();
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); px uuid := gen_random_uuid();
  n int; num int; t1 uuid; tint uuid; nsa uuid; nm1 uuid; failed boolean; msg text; i int;
  rec record;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values (sa,'m3.sa@kwark.education','SA'), (m1,'m3.m1@kwark.education','Membre A'), (m2,'m3.m2@kwark.education','Membre B'),
               (c1,'m3.c1@kwark.education','Collab Un'), (c3,'m3.c3@kwark.education','Collab Rattaché')) t(id,email,name);
  update public.profiles set role='super_admin' where id = sa;
  update public.profiles set role='membre' where id in (m1, m2);
  insert into public.projects (id, name) values (pa,'ZZ M3 Alpha'), (pb,'ZZ M3 Beta');
  insert into public.projects (id, name, status) values (px,'ZZ M3 Archivé','archive');
  insert into public.project_members (project_id, user_id) values (pa,m1), (pa,c3), (pb,m2);

  -- ===== Visiteur sans compte (rôle anon) : ne lit rien, n'appelle aucune fonction =====
  set local role anon;
  begin perform 1 from public.tickets limit 1; failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'visiteur : ne peut pas lire les tickets');
  set local role anon;
  begin perform 1 from public.projects limit 1; failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'visiteur : ne peut pas lire la table projects');
  set local role anon;
  begin perform 1 from public.notifications limit 1; failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'visiteur : ne peut pas lire les notifications');
  set local role anon;
  begin perform 1 from public.profiles limit 1; failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'visiteur : ne peut pas lire les profils');
  set local role anon;
  begin perform public.list_helpdesk_projects(); failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'visiteur : ne peut pas appeler list_helpdesk_projects directement');
  set local role anon;
  begin perform public.create_helpdesk_ticket(pa,'X','x@y.fr','t','d'); failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'visiteur : ne peut pas appeler create_helpdesk_ticket directement (donc pas de contournement de la limite)');
  set local role anon;
  begin insert into public.tickets (project_id, title) values (pa, 'intrus'); failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'visiteur : ne peut pas créer de ticket directement');

  -- ===== Un utilisateur connecté n'appelle pas non plus ces fonctions =====
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.create_helpdesk_ticket(pa,'X','x@y.fr','t','d'); failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'connecté (même super admin) : ne peut pas appeler create_helpdesk_ticket directement');

  -- ===== Fonctions du helpdesk (appelées comme le fait l'Edge Function : rôle service_role) =====
  set local role service_role;
  select count(*) into n from public.list_helpdesk_projects() where id in (pa, pb, px);
  reset role; perform pg_temp.chk(n = 2, format('liste du helpdesk : seulement les projets actifs, sans le projet archivé (%s)', n));

  set local role service_role;
  num := public.create_helpdesk_ticket(pa, '  Visiteur Test  ', 'Visiteur@Exemple.FR', ' Mon problème ', 'Détails');
  reset role;
  select id into t1 from public.tickets where ticket_number = num;
  perform pg_temp.chk(num >= 1001, 'création helpdesk : renvoie un numéro de ticket (' || num || ')');
  perform pg_temp.chk((select source = 'helpdesk' and status = 'a_faire' and priority = 'normale' and consent_at is not null
                         and requester_id is null and requester_name = 'Visiteur Test' and requester_email = 'visiteur@exemple.fr' and title = 'Mon problème'
                       from public.tickets where id = t1),
                      'création helpdesk : source helpdesk, statut à faire, priorité normale, consentement daté, données nettoyées');

  set local role service_role;
  begin perform public.create_helpdesk_ticket(px, 'V', 'a@b.fr', 't', 'd'); failed := false; exception when others then failed := true; get stacked diagnostics msg = message_text; end;
  reset role; perform pg_temp.chk(failed and msg = 'project_unavailable', 'création helpdesk : projet archivé refusé');
  set local role service_role;
  begin perform public.create_helpdesk_ticket(gen_random_uuid(), 'V', 'a@b.fr', 't', 'd'); failed := false; exception when others then failed := true; get stacked diagnostics msg = message_text; end;
  reset role; perform pg_temp.chk(failed and msg = 'project_unavailable', 'création helpdesk : projet inconnu refusé');
  set local role service_role;
  begin perform public.create_helpdesk_ticket(pa, '', 'a@b.fr', 't', 'd'); failed := false; exception when others then failed := true; get stacked diagnostics msg = message_text; end;
  reset role; perform pg_temp.chk(failed and msg = 'invalid_input', 'création helpdesk : nom vide refusé');
  set local role service_role;
  begin perform public.create_helpdesk_ticket(pa, 'V', 'a@b.fr', '   ', 'd'); failed := false; exception when others then failed := true; get stacked diagnostics msg = message_text; end;
  reset role; perform pg_temp.chk(failed and msg = 'invalid_input', 'création helpdesk : titre vide refusé');

  -- Limite : 5 demandes par heure et par e-mail (insensible à la casse). Visiteur@Exemple.FR en a déjà 1.
  set local role service_role;
  for i in 1..4 loop perform public.create_helpdesk_ticket(pa, 'Visiteur', 'VISITEUR@exemple.fr', 'Demande ' || i, ''); end loop;
  begin perform public.create_helpdesk_ticket(pa, 'Visiteur', 'visiteur@exemple.fr', 'Sixième', ''); failed := false; exception when others then failed := true; get stacked diagnostics msg = message_text; end;
  reset role; perform pg_temp.chk(failed and msg = 'rate_limit_exceeded', 'limite : la 6e demande en une heure pour le même e-mail est refusée');
  perform pg_temp.chk((select count(*) = 5 from public.tickets where requester_email = 'visiteur@exemple.fr'), 'limite : exactement 5 tickets créés pour cet e-mail');
  set local role service_role;
  begin perform public.create_helpdesk_ticket(pb, 'Autre', 'autre@exemple.fr', 'Autre personne', ''); failed := false; exception when others then failed := true; end;
  reset role; perform pg_temp.chk(not failed, 'limite : un autre e-mail n''est pas bloqué');
  -- Une demande vieille de plus d'une heure ne compte plus.
  -- (le trigger fige created_at : on le coupe le temps de vieillir deux tickets, tout est annulé à la fin)
  alter table public.tickets disable trigger tickets_before_write;
  update public.tickets set created_at = now() - interval '2 hours' where requester_email = 'visiteur@exemple.fr' and title in ('Demande 1', 'Mon problème');
  alter table public.tickets enable trigger tickets_before_write;
  set local role service_role;
  begin perform public.create_helpdesk_ticket(pa, 'Visiteur', 'visiteur@exemple.fr', 'Après une heure', ''); failed := false; exception when others then failed := true; end;
  reset role; perform pg_temp.chk(not failed, 'limite : les demandes de plus d''une heure ne comptent plus');

  -- Collaborateur connecté : requester_id rempli → la demande apparaît dans « Mes demandes ».
  set local role service_role;
  num := public.create_helpdesk_ticket(pa, 'Collab Un', 'm3.c1@kwark.education', 'Demande du collaborateur', '', c1);
  reset role;
  select id into t1 from public.tickets where ticket_number = num;
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.tickets where requester_id = c1 and id = t1;
  reset role; perform pg_temp.chk(n = 1, 'collaborateur connecté : sa demande apparaît dans « Mes demandes »');
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform consent_at from public.tickets limit 1; failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'la date de consentement n''est pas lisible depuis l''application');

  -- ===== Notifications créées par le trigger (ticket c1 ci-dessus dans le projet Alpha) =====
  select id into nsa from public.notifications where user_id = sa and ticket_id = t1;
  select id into nm1 from public.notifications where user_id = m1 and ticket_id = t1;
  perform pg_temp.chk(nsa is not null, 'notifications : la super admin est notifiée');
  perform pg_temp.chk(nm1 is not null, 'notifications : le membre du projet est notifié');
  perform pg_temp.chk(not exists (select 1 from public.notifications where ticket_id = t1 and user_id = m2), 'notifications : un membre d''un autre projet n''est pas notifié');
  perform pg_temp.chk(not exists (select 1 from public.notifications where ticket_id = t1 and user_id in (c1, c3)), 'notifications : aucun collaborateur n''est notifié (même rattaché au projet, même demandeur)');
  perform pg_temp.chk((select count(*) = 1 from public.notifications where ticket_id = t1 and user_id = sa) and (select count(*) = 1 from public.notifications where ticket_id = t1 and user_id = m1), 'notifications : exactement une par destinataire');
  perform pg_temp.chk((select count(*) = (select count(*) from public.profiles where role = 'super_admin') + 1 from public.notifications where ticket_id = t1), 'notifications : toutes les super admins + le membre du projet, personne d''autre');
  perform pg_temp.chk((select message like 'Nouvelle demande #' || num || ' (ZZ M3 Alpha) : Demande du collaborateur' from public.notifications where id = nm1), 'notifications : message lisible avec numéro, projet et titre');

  -- Un ticket interne ne notifie personne.
  insert into public.tickets (id, project_id, title) values (gen_random_uuid(), pa, 'Ticket interne') returning id into tint;
  perform pg_temp.chk(not exists (select 1 from public.notifications where ticket_id = tint), 'notifications : un ticket interne ne crée aucune notification');

  -- ===== Règles d'accès : chacun ne voit et ne modifie que les siennes =====
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) filter (where user_id <> m1), count(*) filter (where user_id = m1) into n, i from public.notifications;
  reset role; perform pg_temp.chk(n = 0 and i > 0, 'membre : ne voit que ses notifications');

  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.notifications where user_id <> m2;
  reset role; perform pg_temp.chk(n = 0, 'autre membre : ne voit pas celles des autres');

  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.notifications;
  reset role; perform pg_temp.chk(n = 0, 'collaborateur : ne voit aucune notification');

  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.notifications where user_id <> sa;
  reset role; perform pg_temp.chk(n = 0, 'super admin : ne voit que ses propres notifications (pas celles des autres)');

  -- m1 marque la sienne comme lue, pas celle de la super admin, et ne peut rien d'autre.
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.notifications set read_at = now() where id = nm1;
  get diagnostics n = row_count;
  reset role; perform pg_temp.chk(n = 1 and (select read_at is not null from public.notifications where id = nm1), 'membre : marque sa notification comme lue');

  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.notifications set read_at = now() where id = nsa;
  get diagnostics n = row_count;
  reset role; perform pg_temp.chk(n = 0 and (select read_at is null from public.notifications where id = nsa), 'membre : ne peut pas marquer comme lue la notification d''une autre personne');

  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin update public.notifications set message = 'piraté' where id = nm1; failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'membre : ne peut pas modifier le message d''une notification');
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin update public.notifications set user_id = sa where id = nm1; failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'membre : ne peut pas réattribuer une notification à quelqu''un d''autre');
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin insert into public.notifications (user_id, type, message) values (m1, 'nouveau_ticket_helpdesk', 'faux'); failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'membre : ne peut pas fabriquer de notification');
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin delete from public.notifications where id = nm1; failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'membre : ne peut pas supprimer de notification');

  -- « Tout marquer comme lu » ne touche que les siennes (m2 reçoit une notification pour un ticket du projet Beta).
  set local role service_role;
  perform public.create_helpdesk_ticket(pb, 'Visiteur Beta', 'beta@exemple.fr', 'Demande Beta', '');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.notifications set read_at = now() where read_at is null;
  reset role;
  perform pg_temp.chk(not exists (select 1 from public.notifications where user_id = sa and read_at is null), 'super admin : « tout marquer comme lu » marque toutes les siennes');
  perform pg_temp.chk(exists (select 1 from public.notifications where user_id = m2 and read_at is null),
                      'super admin : « tout marquer comme lu » ne touche pas celles des autres');

  -- ===== Temps réel et visibilité des tickets/projets inchangée pour les rôles (règles F2) =====
  perform pg_temp.chk(exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'notifications'), 'temps réel : la table notifications est publiée');

  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.tickets where project_id = pa;
  reset role; perform pg_temp.chk(n = 0, 'F2 inchangé : un membre d''un autre projet ne voit toujours pas les tickets helpdesk d''Alpha');

  select count(*) filter (where not ok), string_agg((case when ok then 'OK  ' else 'ERR ' end) || label, E'\n') into n, msg from r;
  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', n, msg;
end;
$$;
