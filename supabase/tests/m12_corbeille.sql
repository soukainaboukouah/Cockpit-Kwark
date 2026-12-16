-- Test de la corbeille des tickets (M13) : droits, invisibilité, restauration, purge.
-- Lancer avec : npm run db:test
-- Tout le test est annulé à la fin (exception finale) : rien n'est conservé en base.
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
  tb1 uuid := gen_random_uuid();
  n int;
  failed boolean;
  results text[] := '{}';
  errors int := 0;

begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values
    (sa, 'zz.m13.sa@kwark.education', 'ZZ SA'), (m1, 'zz.m13.m1@kwark.education', 'ZZ Membre A'),
    (m2, 'zz.m13.m2@kwark.education', 'ZZ Membre B'), (c1, 'zz.m13.c1@kwark.education', 'ZZ Collab')) as t(id, email, name);
  update public.profiles set role = 'super_admin' where id = sa;
  update public.profiles set role = 'membre' where id in (m1, m2);
  insert into public.projects (id, name) values (pa, 'ZZ M13 Alpha'), (pb, 'ZZ M13 Beta');
  insert into public.project_members (project_id, user_id) values (pa, m1), (pb, m2);
  insert into public.tickets (id, project_id, title) values (ta1, pa, 'ZZ A1'), (tb1, pb, 'ZZ B1');
  insert into public.tickets (id, project_id, title, source, requester_id, requester_name, requester_email)
    values (ta2, pa, 'ZZ A2', 'helpdesk', c1, 'ZZ Collab', 'zz.m13.c1@kwark.education');

  -- 1. Un membre met à la corbeille un ticket de SON projet
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.trash_ticket(ta1);
  select count(*) into n from public.tickets where id = ta1;
  reset role;
  if n = 0 then results := array_append(results, 'OK  un membre met un ticket de son projet à la corbeille (il disparaît de ses listes)'); else results := array_append(results, 'ERR ticket encore visible après suppression'); errors := errors + 1; end if;
  if (select deleted_by from public.tickets where id = ta1) = m1 then results := array_append(results, 'OK  la corbeille retient qui a supprimé'); else results := array_append(results, 'ERR deleted_by manquant'); errors := errors + 1; end if;

  -- 2. Pas sur le projet d'un autre
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false;
  begin perform public.trash_ticket(tb1); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  un membre ne peut pas supprimer un ticket d''un autre projet'); else results := array_append(results, 'ERR suppression d''un autre projet permise'); errors := errors + 1; end if;

  -- 3. Un collaborateur ne supprime rien, même son propre ticket
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false;
  begin perform public.trash_ticket(ta2); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  un collaborateur ne peut pas supprimer son ticket'); else results := array_append(results, 'ERR collaborateur supprime un ticket'); errors := errors + 1; end if;

  -- 4. Invisible pour tout le monde (super admin comprise) hors fonction list_trash
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.tickets where id = ta1;
  if n = 0 then results := array_append(results, 'OK  la super admin ne voit pas le ticket supprimé dans les listes'); else results := array_append(results, 'ERR super admin voit un ticket supprimé'); errors := errors + 1; end if;
  select count(*) into n from public.list_trash() where id = ta1;
  if n = 1 then results := array_append(results, 'OK  la super admin le retrouve dans la corbeille'); else results := array_append(results, 'ERR corbeille vide pour la super admin'); errors := errors + 1; end if;
  reset role;

  -- 5. Corbeille : un membre voit celle de ses projets seulement, un collaborateur rien
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.list_trash() where id = ta1;
  if n = 1 then results := array_append(results, 'OK  le membre voit dans la corbeille ses propres tickets supprimés'); else results := array_append(results, 'ERR membre ne voit pas sa corbeille'); errors := errors + 1; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.list_trash() where id = ta1;
  if n = 0 then results := array_append(results, 'OK  un membre d''un autre projet ne voit pas cette corbeille'); else results := array_append(results, 'ERR corbeille d''un autre projet visible'); errors := errors + 1; end if;
  failed := false;
  begin perform public.restore_ticket(ta1); exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  ... et ne peut pas le restaurer'); else results := array_append(results, 'ERR restauration par un autre projet'); errors := errors + 1; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.list_trash();
  if n = 0 then results := array_append(results, 'OK  un collaborateur ne voit aucune corbeille'); else results := array_append(results, 'ERR collaborateur voit une corbeille'); errors := errors + 1; end if;
  reset role;

  -- 6. Aucune écriture directe sur les colonnes de la corbeille
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false;
  begin update public.tickets set deleted_at = now() where id = ta2; exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  deleted_at ne se modifie pas par une requête directe'); else results := array_append(results, 'ERR deleted_at modifiable directement'); errors := errors + 1; end if;

  -- 7. Restauration
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.restore_ticket(ta1);
  select count(*) into n from public.tickets where id = ta1;
  reset role;
  if n = 1 and (select deleted_at is null and deleted_by is null from public.tickets where id = ta1) then results := array_append(results, 'OK  restauration : le ticket réapparaît, intact'); else results := array_append(results, 'ERR restauration'); errors := errors + 1; end if;

  -- 8. Suppression définitive : super admin seulement, et seulement depuis la corbeille
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.trash_ticket(ta1);
  failed := false;
  begin perform public.purge_ticket(ta1); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  un membre ne peut pas supprimer définitivement'); else results := array_append(results, 'ERR membre purge un ticket'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false;
  begin perform public.purge_ticket(tb1); exception when others then failed := true; end;
  if failed then results := array_append(results, 'OK  on ne purge pas un ticket qui n''est pas à la corbeille'); else results := array_append(results, 'ERR purge hors corbeille'); errors := errors + 1; end if;
  perform public.purge_ticket(ta1);
  reset role;
  if not exists (select 1 from public.tickets where id = ta1) then results := array_append(results, 'OK  la super admin supprime définitivement'); else results := array_append(results, 'ERR purge sans effet'); errors := errors + 1; end if;

  -- 9. Purge automatique : seulement au-delà de 30 jours, journalisée
  perform set_config('cockpit.trash', 'on', true);
  update public.tickets set deleted_at = now() - interval '31 days', deleted_by = sa where id = tb1;
  update public.tickets set deleted_at = now() - interval '5 days', deleted_by = sa where id = ta2;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);  -- le cron s'exécute côté serveur, sans personne connectée
  perform public.purge_expired_trash('planifie');
  if not exists (select 1 from public.tickets where id = tb1) and exists (select 1 from public.tickets where id = ta2) then results := array_append(results, 'OK  la purge supprime ce qui a plus de 30 jours, et seulement cela'); else results := array_append(results, 'ERR purge automatique'); errors := errors + 1; end if;
  select count(*) into n from public.automation_runs where task = 'purge_corbeille' and trigger = 'planifie';
  if n >= 1 then results := array_append(results, 'OK  la purge est écrite dans le journal des automatisations'); else results := array_append(results, 'ERR purge absente du journal'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  failed := false;
  begin perform public.purge_expired_trash('manuel'); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  un membre ne peut pas lancer la purge'); else results := array_append(results, 'ERR membre lance la purge'); errors := errors + 1; end if;

  -- 10. Le visiteur ne peut rien appeler
  set local role anon;
  failed := false;
  begin perform public.trash_ticket(ta2); exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  un visiteur non connecté ne peut pas supprimer'); else results := array_append(results, 'ERR visiteur supprime'); errors := errors + 1; end if;

  -- 11. La tâche planifiée existe
  select count(*) into n from cron.job where jobname = 'purge-corbeille' and active;
  if n = 1 then results := array_append(results, 'OK  tâche pg_cron « purge-corbeille » active'); else results := array_append(results, 'ERR tâche pg_cron absente'); errors := errors + 1; end if;

  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', errors, array_to_string(results, E'\n');
end;
$$;
