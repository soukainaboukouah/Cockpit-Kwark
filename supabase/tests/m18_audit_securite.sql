-- Test de l'audit de sécurité : droits d'exécution, search_path, purge, secrets internes, index, politiques.
-- Lancer avec : npm run db:test   (tout est annulé à la fin : rien n'est conservé en base)
do $$
declare
  sa uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid();   -- membre du projet Alpha
  m2 uuid := gen_random_uuid();   -- membre du projet Beta seulement
  c1 uuid := gen_random_uuid();   -- collaborateur
  pa uuid := gen_random_uuid();
  pb uuid := gen_random_uuid();
  ta uuid := gen_random_uuid();
  n int;
  failed boolean;
  msg text;
  results text[] := '{}';
  errors int := 0;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values
    (sa, 'zz.m18.sa@kwark.education', 'ZZ SA'), (m1, 'zz.m18.m1@kwark.education', 'ZZ Membre A'),
    (m2, 'zz.m18.m2@kwark.education', 'ZZ Membre B'), (c1, 'zz.m18.c1@kwark.education', 'ZZ Collab')) as t(id, email, name);
  update public.profiles set role = 'super_admin' where id = sa;
  update public.profiles set role = 'membre' where id in (m1, m2);
  insert into public.projects (id, name) values (pa, 'ZZ M18 Alpha'), (pb, 'ZZ M18 Beta');
  insert into public.project_members (project_id, user_id) values (pa, m1), (pb, m2);
  insert into public.tickets (id, project_id, title) values (ta, pa, 'ZZ A');

  -- 1. Fonctions de déclenchement : plus exécutables par l'API
  select count(*) into n
  from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
  where ns.nspname = 'public' and p.prorettype in ('trigger'::regtype, 'event_trigger'::regtype)
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('public', p.oid, 'execute'));
  if n = 0 then results := array_append(results, 'OK  aucune fonction de déclenchement n''est exécutable par anon, authenticated ou public'); else results := array_append(results, 'ERR ' || n || ' fonction(s) de déclenchement exécutable(s)'); errors := errors + 1; end if;

  -- 2. Le visiteur anonyme ne peut exécuter AUCUNE fonction du schéma public
  select count(*) into n
  from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
  where ns.nspname = 'public' and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('public', p.oid, 'execute'));
  if n = 0 then results := array_append(results, 'OK  le visiteur non connecté (anon) ne peut exécuter aucune fonction du schéma public'); else results := array_append(results, 'ERR anon peut exécuter ' || n || ' fonction(s)'); errors := errors + 1; end if;

  -- 3. Toute fonction SECURITY DEFINER a un search_path fixe
  select count(*) into n
  from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
  where ns.nspname = 'public' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');
  if n = 0 then results := array_append(results, 'OK  toutes les fonctions SECURITY DEFINER ont un search_path fixe'); else results := array_append(results, 'ERR ' || n || ' fonction(s) SECURITY DEFINER sans search_path'); errors := errors + 1; end if;

  -- 4. La politique des tickets en corbeille est RESTRICTIVE
  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'tickets' and policyname = 'tickets_hide_deleted' and permissive = 'RESTRICTIVE';
  if n = 1 then results := array_append(results, 'OK  tickets_hide_deleted est une politique RESTRICTIVE'); else results := array_append(results, 'ERR tickets_hide_deleted n''est pas restrictive'); errors := errors + 1; end if;

  -- 5. purge_expired_trash : membre, collaborateur et visiteur refusés ; super admin seulement « à la main » ; tâche planifiée admise
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; begin perform public.purge_expired_trash('manuel'); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  un membre ne peut pas lancer la purge (même « manuel »)'); else results := array_append(results, 'ERR un membre lance la purge'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; begin perform public.purge_expired_trash('manuel'); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  un collaborateur ne peut pas lancer la purge'); else results := array_append(results, 'ERR un collaborateur lance la purge'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; begin perform public.purge_expired_trash('planifie'); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  même une super admin ne peut pas se faire passer pour la tâche planifiée'); else results := array_append(results, 'ERR une super admin lance la purge « planifie »'); errors := errors + 1; end if;
  set local role authenticated;
  failed := false; begin perform public.purge_expired_trash('manuel'); exception when others then failed := true; end;
  reset role;
  if not failed then results := array_append(results, 'OK  une super admin peut lancer la purge « à la main »'); else results := array_append(results, 'ERR la super admin ne peut pas lancer la purge'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  failed := false; begin perform public.purge_expired_trash('planifie'); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  un visiteur non connecté ne peut pas lancer la purge'); else results := array_append(results, 'ERR un visiteur lance la purge'); errors := errors + 1; end if;
  begin perform public.purge_expired_trash('planifie'); results := array_append(results, 'OK  la tâche planifiée (base, sans personne connectée) peut lancer la purge');
  exception when others then results := array_append(results, 'ERR la tâche planifiée est refusée : ' || sqlerrm); errors := errors + 1; end;

  -- 6. Fonctions appelées par l'application : contrôle du rôle et du projet de l'appelant
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; begin perform public.trash_ticket(ta); exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  un membre d''un autre projet ne peut pas mettre le ticket à la corbeille'); else results := array_append(results, 'ERR trash_ticket hors projet'); errors := errors + 1; end if;
  failed := false; begin perform public.ticket_time_spent(ta); exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  ticket_time_spent refusé hors projet'); else results := array_append(results, 'ERR ticket_time_spent hors projet'); errors := errors + 1; end if;
  failed := false; begin perform * from public.project_time_spent(pa); exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  project_time_spent refusé hors projet'); else results := array_append(results, 'ERR project_time_spent hors projet'); errors := errors + 1; end if;
  failed := false; begin perform * from public.get_ai_suggestion(ta); exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  get_ai_suggestion refusé hors projet'); else results := array_append(results, 'ERR get_ai_suggestion hors projet'); errors := errors + 1; end if;
  failed := false; begin perform public.resolve_ai_suggestion(ta, 'ignorer'); exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  resolve_ai_suggestion refusé hors projet'); else results := array_append(results, 'ERR resolve_ai_suggestion hors projet'); errors := errors + 1; end if;
  failed := false; begin perform public.purge_ticket(ta); exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  purge_ticket réservé aux super admins'); else results := array_append(results, 'ERR purge_ticket par un membre'); errors := errors + 1; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; begin perform * from public.get_ai_suggestion(ta); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  un collaborateur ne lit pas les suggestions de l''IA'); else results := array_append(results, 'ERR get_ai_suggestion par un collaborateur'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  failed := false; begin perform public.report_platform_issue('bug', 'ZZ test', '/x'); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  « Signaler » refusé sans connexion'); else results := array_append(results, 'ERR report_platform_issue sans connexion'); errors := errors + 1; end if;

  -- 7. Secrets internes : illisibles pour tous les rôles de l'API
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false; begin perform count(*) from public.internal_secrets; exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  internal_secrets illisible même pour une super admin connectée'); else results := array_append(results, 'ERR internal_secrets lisible'); errors := errors + 1; end if;
  set local role anon;
  failed := false; begin perform count(*) from public.internal_secrets; exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  internal_secrets illisible pour un visiteur'); else results := array_append(results, 'ERR internal_secrets lisible par anon'); errors := errors + 1; end if;

  -- 8. Toutes les tables ont la RLS activée, et toutes les clés étrangères ont un index
  select count(*) into n from pg_class c join pg_namespace ns on ns.oid = c.relnamespace where ns.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  if n = 0 then results := array_append(results, 'OK  RLS activée sur toutes les tables'); else results := array_append(results, 'ERR ' || n || ' table(s) sans RLS'); errors := errors + 1; end if;
  select count(*) into n
  from pg_constraint k
  where k.contype = 'f' and k.connamespace = 'public'::regnamespace
    and not exists (select 1 from pg_index i where i.indrelid = k.conrelid and (i.indkey::int2[])[0:array_length(k.conkey, 1) - 1] = k.conkey);
  if n = 0 then results := array_append(results, 'OK  chaque clé étrangère a un index'); else results := array_append(results, 'ERR ' || n || ' clé(s) étrangère(s) sans index'); errors := errors + 1; end if;

  -- 9. Notifications : (select auth.uid()) et chacun ne voit que les siennes
  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'notifications' and qual ilike '%select auth.uid()%';
  if n >= 2 then results := array_append(results, 'OK  les politiques de notifications utilisent (select auth.uid())'); else results := array_append(results, 'ERR politiques de notifications'); errors := errors + 1; end if;
  insert into public.notifications (user_id, type, message) values (m1, 'assignation', 'ZZ test M18');
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.notifications where message = 'ZZ test M18';
  reset role;
  if n = 0 then results := array_append(results, 'OK  une personne ne voit pas les notifications d''une autre'); else results := array_append(results, 'ERR notification d''autrui visible'); errors := errors + 1; end if;

  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', errors, array_to_string(results, E'\n');
end;
$$;
