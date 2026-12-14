-- Test de M4 : tri des tickets par l'IA (états, fonctions de suggestion, journal agent_logs, accès par rôle).
-- Lancer avec : npm run db:test
-- Tout est annulé à la fin (exception finale) : rien n'est conservé en base.
create temp table r (ok boolean, label text);
grant all on r to public;
create function pg_temp.chk(ok boolean, label text) returns void language sql as $$ insert into r values (ok, label) $$;

do $$
declare
  sa uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid(); c1 uuid := gen_random_uuid();
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); parc uuid := gen_random_uuid();
  n1 int; n2 int; n3 int; t1 uuid; t2 uuid; t3 uuid; tint uuid; n int; failed boolean; msg text; rec record;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values (sa,'m4.sa@kwark.education','SA'), (m1,'m4.m1@kwark.education','Membre A'),
               (m2,'m4.m2@kwark.education','Membre B'), (c1,'m4.c1@kwark.education','Collab')) t(id,email,name);
  update public.profiles set role='super_admin' where id = sa;
  update public.profiles set role='membre' where id in (m1, m2);
  insert into public.projects (id, name) values (pa,'ZZ M4 Alpha'), (pb,'ZZ M4 Beta'), (parc,'ZZ M4 Futur archivé');
  insert into public.project_members (project_id, user_id) values (pa,m1), (pa,c1), (pb,m2), (parc,m1);

  -- ===== États de départ =====
  set local role service_role;
  n1 := public.create_helpdesk_ticket(pa, 'Visiteur', 'v4a@exemple.fr', 'Bug d''export', 'Le bouton ne répond pas', c1);
  n2 := public.create_helpdesk_ticket(pa, 'Visiteur', 'v4b@exemple.fr', 'Question', 'Comment faire ?');
  n3 := public.create_helpdesk_ticket(parc, 'Visiteur', 'v4c@exemple.fr', 'Demande archivée', '');
  reset role;
  select id into t1 from public.tickets where ticket_number = n1;
  select id into t2 from public.tickets where ticket_number = n2;
  select id into t3 from public.tickets where ticket_number = n3;
  insert into public.tickets (id, project_id, title) values (gen_random_uuid(), pa, 'Ticket interne') returning id into tint;
  perform pg_temp.chk((select ai_status = 'en_attente' from public.tickets where id = t1), 'ticket helpdesk : ai_status démarre à « en_attente »');
  perform pg_temp.chk((select ai_status is null and category is null from public.tickets where id = tint), 'ticket interne : aucun état IA, pas de catégorie');

  -- Contraintes : valeurs d'état et de catégorie limitées aux listes prévues.
  begin update public.tickets set ai_status = 'nimporte' where id = t1; failed := false; exception when check_violation then failed := true; end;
  perform pg_temp.chk(failed, 'contrainte : ai_status refuse une valeur inconnue');
  begin update public.tickets set category = 'nimporte' where id = t1; failed := false; exception when check_violation then failed := true; end;
  perform pg_temp.chk(failed, 'contrainte : category refuse une valeur inconnue');

  -- L'Edge Function (clé serveur) pose la suggestion ; on simule son travail.
  set local role service_role;
  update public.tickets set ai_category='bug', ai_priority='haute', ai_draft='Bonjour, merci.', ai_reason='Bug bloquant.', ai_status='propose' where id in (t1, t2, t3);
  reset role;
  perform pg_temp.chk((select ai_status = 'propose' and category is null and priority = 'normale' from public.tickets where id = t1),
                      'la suggestion ne change ni la catégorie validée ni la priorité du ticket (l''IA ne modifie rien seule)');

  -- ===== Journal agent_logs : lecture super admin seulement, écriture serveur seulement =====
  set local role service_role;
  insert into public.agent_logs (ticket_id, model, prompt_version, status, duration_ms, input_tokens, output_tokens, estimated_cost)
  values (t1, 'claude-sonnet-5-5', 'triage-v1', 'ok', 2500, 1800, 300, 0.0066);
  reset role;
  perform pg_temp.chk(true, 'journal : le serveur (service_role) peut écrire une ligne');

  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.agent_logs where ticket_id = t1;
  reset role; perform pg_temp.chk(n = 1, 'journal : une super admin le lit');

  foreach msg in array array['membre','collaborateur'] loop
    perform set_config('request.jwt.claims', json_build_object('sub', case msg when 'membre' then m1 else c1 end, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.agent_logs;
    reset role; perform pg_temp.chk(n = 0, 'journal : un ' || msg || ' n''y voit aucune ligne');
  end loop;

  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin insert into public.agent_logs (ticket_id, model, prompt_version, status) values (t1, 'x', 'x', 'ok'); failed := false;
  exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'journal : même une super admin ne peut pas écrire depuis l''application');
  set local role authenticated;
  begin update public.agent_logs set error = 'x'; failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'journal : modification refusée depuis l''application');
  set local role authenticated;
  begin delete from public.agent_logs; failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'journal : suppression refusée depuis l''application');

  set local role anon;
  begin perform 1 from public.agent_logs limit 1; failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'visiteur : ne peut pas lire le journal');

  -- ===== Brouillon et justification : jamais lisibles par SELECT, seulement via get_ai_suggestion =====
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform ai_draft from public.tickets limit 1; failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'F2 inchangé : ai_draft reste illisible par SELECT (même super admin)');
  set local role authenticated;
  begin perform ai_reason from public.tickets limit 1; failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'F2 inchangé : ai_reason reste illisible par SELECT');
  set local role authenticated;
  select count(*) into n from (select category, ai_status, ai_category, ai_priority from public.tickets) s;
  reset role; perform pg_temp.chk(n >= 1, 'category et ai_status sont lisibles par l''application');

  -- get_ai_suggestion : super admin et membre du projet oui ; autre projet, collaborateur, visiteur non.
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select * into rec from public.get_ai_suggestion(t1);
  reset role; perform pg_temp.chk(rec.ai_draft = 'Bonjour, merci.' and rec.ai_reason = 'Bug bloquant.' and rec.ai_category = 'bug', 'get_ai_suggestion : une super admin lit brouillon et justification');
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select * into rec from public.get_ai_suggestion(t1);
  reset role; perform pg_temp.chk(rec.ai_draft = 'Bonjour, merci.', 'get_ai_suggestion : un membre du projet la lit');
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform * from public.get_ai_suggestion(t1); failed := false; exception when others then failed := sqlerrm like '%forbidden%'; end;
  reset role; perform pg_temp.chk(failed, 'get_ai_suggestion : un membre d''un autre projet est refusé');
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform * from public.get_ai_suggestion(t1); failed := false; exception when others then failed := sqlerrm like '%forbidden%'; end;
  reset role; perform pg_temp.chk(failed, 'get_ai_suggestion : le collaborateur demandeur est refusé (il ne voit jamais le brouillon)');
  set local role anon;
  begin perform * from public.get_ai_suggestion(t1); failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'get_ai_suggestion : un visiteur est refusé');

  -- ===== resolve_ai_suggestion : refus =====
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.resolve_ai_suggestion(t1, 'valider', 'bug', 'haute', 'x'); failed := false; exception when others then failed := sqlerrm like '%forbidden%'; end;
  reset role; perform pg_temp.chk(failed, 'valider : un membre d''un autre projet est refusé');
  perform pg_temp.chk((select ai_status = 'propose' and category is null from public.tickets where id = t1), 'valider refusé : le ticket n''a pas bougé');
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.resolve_ai_suggestion(t1, 'ignorer'); failed := false; exception when others then failed := sqlerrm like '%forbidden%'; end;
  reset role; perform pg_temp.chk(failed, 'ignorer : le collaborateur est refusé');
  set local role anon;
  begin perform public.resolve_ai_suggestion(t1, 'ignorer'); failed := false; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'ignorer : un visiteur est refusé');
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.resolve_ai_suggestion(t1, 'valider', 'nimporte', 'haute', 'x'); failed := false; exception when others then failed := sqlerrm like '%invalid_input%'; end;
  reset role; perform pg_temp.chk(failed, 'valider : catégorie invalide refusée');
  set local role authenticated;
  begin perform public.resolve_ai_suggestion(t1, 'valider', 'bug', 'critique', 'x'); failed := false; exception when others then failed := sqlerrm like '%invalid_input%'; end;
  reset role; perform pg_temp.chk(failed, 'valider : priorité invalide refusée');
  set local role authenticated;
  begin perform public.resolve_ai_suggestion(tint, 'ignorer'); failed := false; exception when others then failed := sqlerrm like '%not_pending%'; end;
  reset role; perform pg_temp.chk(failed, 'ignorer : un ticket sans suggestion est refusé');

  -- ===== resolve_ai_suggestion : valider (avec brouillon modifié) =====
  set local role authenticated;
  perform public.resolve_ai_suggestion(t1, 'valider', 'acces_compte', 'urgente', 'Bonjour, version modifiée.');
  reset role;
  perform pg_temp.chk((select ai_status = 'valide' and category = 'acces_compte' and priority = 'urgente' and ai_draft = 'Bonjour, version modifiée.' from public.tickets where id = t1),
                      'valider : applique catégorie et priorité choisies, garde le brouillon modifié, état « valide »');
  set local role authenticated;
  begin perform public.resolve_ai_suggestion(t1, 'ignorer'); failed := false; exception when others then failed := sqlerrm like '%not_pending%'; end;
  reset role; perform pg_temp.chk(failed, 'une suggestion déjà validée ne peut plus être retraitée');

  -- ===== ignorer : ne modifie ni catégorie ni priorité =====
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.resolve_ai_suggestion(t2, 'ignorer');
  reset role;
  perform pg_temp.chk((select ai_status = 'ignore' and category is null and priority = 'normale' from public.tickets where id = t2), 'ignorer : état « ignore », catégorie et priorité inchangées');

  -- ===== Projet archivé : lecture seule =====
  update public.projects set status = 'archive' where id = parc;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.resolve_ai_suggestion(t3, 'valider', 'bug', 'haute', 'x'); failed := false; exception when others then failed := sqlerrm like '%project_archived%'; end;
  reset role; perform pg_temp.chk(failed, 'valider : refusé sur un projet archivé');

  -- ===== Temps réel et règles F2/F3 inchangées =====
  perform pg_temp.chk(exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'tickets'), 'temps réel : la table tickets est publiée');
  perform pg_temp.chk((select relreplident = 'f' from pg_class where oid = 'public.tickets'::regclass), 'temps réel : identité complète des lignes (nécessaire pour les suppressions)');
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.tickets where project_id = pa;
  reset role; perform pg_temp.chk(n = 0, 'F2 inchangé : un membre d''un autre projet ne voit toujours pas les tickets d''Alpha');
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.tickets;
  reset role; perform pg_temp.chk(n = 1, 'F2 inchangé : le collaborateur ne voit que sa demande (' || n || ')');
  set local role authenticated;
  begin update public.tickets set priority = 'basse' where requester_id = c1; get diagnostics n = row_count; failed := n = 0; exception when insufficient_privilege then failed := true; end;
  reset role; perform pg_temp.chk(failed, 'F2 inchangé : le collaborateur ne peut toujours pas modifier un ticket');

  select count(*) filter (where not ok), string_agg((case when ok then 'OK  ' else 'ERR ' end) || label, E'\n') into n, msg from r;
  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', n, msg;
end;
$$;
