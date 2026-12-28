-- Test V2 lot 1 : types, story points, sous-tickets, liens, corbeille et tableau de bord, rôle par rôle.
-- Lancer avec : npm run db:test   (tout est annulé à la fin : rien n'est conservé en base)
do $$
declare
  sa uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid();   -- membre du projet Alpha
  m2 uuid := gen_random_uuid();   -- membre du projet Beta seulement
  co uuid := gen_random_uuid();   -- collaborateur, demandeur de « demande » et « demande2 »
  pa uuid := gen_random_uuid();
  pb uuid := gen_random_uuid();
  epic uuid := gen_random_uuid();
  story uuid := gen_random_uuid();
  tache uuid := gen_random_uuid();
  bug uuid := gen_random_uuid();
  demande uuid := gen_random_uuid();
  demande2 uuid := gen_random_uuid();
  tb uuid := gen_random_uuid();
  s1 uuid; s2 uuid; s3 uuid;
  n int;
  failed boolean;
  msg text;
  results text[] := '{}';
  errors int := 0;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values
    (sa, 'zz.m19.sa@kwark.education', 'ZZ SA'), (m1, 'zz.m19.m1@kwark.education', 'ZZ Membre A'),
    (m2, 'zz.m19.m2@kwark.education', 'ZZ Membre B'), (co, 'zz.m19.co@kwark.education', 'ZZ Collab')) as t(id, email, name);
  update public.profiles set role = 'super_admin' where id = sa;
  update public.profiles set role = 'membre' where id in (m1, m2);
  insert into public.projects (id, name) values (pa, 'ZZ M19 Alpha'), (pb, 'ZZ M19 Beta');
  insert into public.project_members (project_id, user_id) values (pa, m1), (pb, m2);
  insert into public.tickets (id, project_id, title) values (tache, pa, 'ZZ tache');
  insert into public.tickets (id, project_id, title, issue_type) values
    (epic, pa, 'ZZ epic', 'epic'), (story, pa, 'ZZ story', 'story'), (bug, pa, 'ZZ bug', 'bug'), (tb, pb, 'ZZ beta', 'tache');
  insert into public.tickets (id, project_id, title, source, requester_id, requester_name, requester_email)
    values (demande, pa, 'ZZ demande', 'helpdesk', co, 'ZZ Collab', 'zz.m19.co@kwark.education'),
           (demande2, pb, 'ZZ demande 2', 'helpdesk', co, 'ZZ Collab', 'zz.m19.co@kwark.education');

  -- 1. Valeurs par défaut et contrôles simples
  if (select issue_type = 'tache' and parent_id is null and story_points is null from public.tickets where id = tache) then results := array_append(results, 'OK  un ticket créé sans précision est une Tâche, sans parent ni points'); else results := array_append(results, 'ERR un ticket créé sans précision est une Tâche, sans parent ni points'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set story_points = 5 where id = story; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, '    ' || msg); end if;
  if not failed and (select story_points from public.tickets where id = story) = 5 then results := array_append(results, 'OK  un membre du projet estime un ticket à 5 points'); else results := array_append(results, 'ERR un membre du projet estime un ticket à 5 points'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set story_points = 4 where id = story; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  4 points refusé (hors échelle de Fibonacci)'); else results := array_append(results, 'ERR 4 points refusé (hors échelle de Fibonacci)'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set issue_type = 'inconnu' where id = story; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  type inconnu refusé'); else results := array_append(results, 'ERR type inconnu refusé'); errors := errors + 1; end if;

  -- 2. Hiérarchie
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set parent_id = epic where id in (story, bug); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, '    ' || msg); end if;
  if not failed and (select count(*) from public.tickets where parent_id = epic) = 2 then results := array_append(results, 'OK  une Story et un Bug se rattachent à une Epic'); else results := array_append(results, 'ERR une Story et un Bug se rattachent à une Epic'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin insert into public.tickets (project_id, title, issue_type, parent_id) values (pa, 'ZZ sous 1', 'sous_tache', story), (pa, 'ZZ sous 2', 'sous_tache', story), (pa, 'ZZ sous 3', 'sous_tache', tache); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, '    ' || msg); end if;
  if not failed then results := array_append(results, 'OK  un membre crée des sous-tâches sur une Story et une Tâche'); else results := array_append(results, 'ERR un membre crée des sous-tâches sur une Story et une Tâche'); errors := errors + 1; end if;
  select id into s1 from public.tickets where project_id = pa and title = 'ZZ sous 1';
  select id into s2 from public.tickets where project_id = pa and title = 'ZZ sous 2';
  select id into s3 from public.tickets where project_id = pa and title = 'ZZ sous 3';
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin insert into public.tickets (project_id, title, issue_type) values (pa, 'ZZ x', 'sous_tache'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%doit être rattachée%' then results := array_append(results, 'OK  une sous-tâche sans parent est refusée'); else results := array_append(results, 'ERR une sous-tâche sans parent est refusée'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin insert into public.tickets (project_id, title, issue_type, parent_id) values (pa, 'ZZ x', 'sous_tache', epic); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%Story, une Tâche ou un Bug%' then results := array_append(results, 'OK  une sous-tâche directement sous une Epic est refusée'); else results := array_append(results, 'ERR une sous-tâche directement sous une Epic est refusée'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin insert into public.tickets (project_id, title, issue_type, parent_id) values (pa, 'ZZ x', 'sous_tache', s1); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  une sous-tâche de sous-tâche est refusée'); else results := array_append(results, 'ERR une sous-tâche de sous-tâche est refusée'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin insert into public.tickets (project_id, title, issue_type, parent_id) values (pa, 'ZZ x', 'epic', epic); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%Epic ne peut pas avoir%' then results := array_append(results, 'OK  une Epic avec un parent est refusée'); else results := array_append(results, 'ERR une Epic avec un parent est refusée'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set parent_id = story where id = tache; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%doit être une Epic%' then results := array_append(results, 'OK  une Tâche rattachée à une Story est refusée'); else results := array_append(results, 'ERR une Tâche rattachée à une Story est refusée'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set parent_id = tache where id = tache; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  un ticket n''est jamais son propre parent'); else results := array_append(results, 'ERR un ticket n''est jamais son propre parent'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set parent_id = epic where id = tb; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%même projet%' then results := array_append(results, 'OK  un parent d''un autre projet est refusé, même à une super admin'); else results := array_append(results, 'ERR un parent d''un autre projet est refusé, même à une super admin'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set issue_type = 'epic', parent_id = null where id = story; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%a des sous-tâches%' then results := array_append(results, 'OK  une Story qui a des sous-tâches ne devient pas une Epic'); else results := array_append(results, 'ERR une Story qui a des sous-tâches ne devient pas une Epic'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set issue_type = 'story' where id = epic; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%contient des tickets%' then results := array_append(results, 'OK  une Epic qui contient des tickets ne change pas de type'); else results := array_append(results, 'ERR une Epic qui contient des tickets ne change pas de type'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set issue_type = 'bug' where id = tache; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, '    ' || msg); end if;
  if not failed and (select issue_type from public.tickets where id = tache) = 'bug' then results := array_append(results, 'OK  une Tâche avec sous-tâche peut devenir un Bug'); else results := array_append(results, 'ERR une Tâche avec sous-tâche peut devenir un Bug'); errors := errors + 1; end if;

  -- 3. Rôles sur les nouveaux champs
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set story_points = 13 where id = story; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, '    ' || msg); end if;
  if (select story_points from public.tickets where id = story) = 5 then results := array_append(results, 'OK  un membre d''un autre projet ne modifie pas les points (aucune ligne touchée)'); else results := array_append(results, 'ERR un membre d''un autre projet ne modifie pas les points (aucune ligne touchée)'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin insert into public.tickets (project_id, title, issue_type, parent_id) values (pa, 'ZZ x', 'sous_tache', story); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  un membre d''un autre projet ne crée pas de sous-tâche'); else results := array_append(results, 'ERR un membre d''un autre projet ne crée pas de sous-tâche'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', co, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin update public.tickets set issue_type = 'epic' where id = demande; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, '    ' || msg); end if;
  if (select issue_type from public.tickets where id = demande) = 'tache' then results := array_append(results, 'OK  un collaborateur ne change pas le type de sa demande'); else results := array_append(results, 'ERR un collaborateur ne change pas le type de sa demande'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', co, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.tickets where project_id = pa;
  reset role;
  if n = 1 then results := array_append(results, 'OK  un collaborateur ne voit que sa demande (ni Epic ni sous-tâches)'); else results := array_append(results, 'ERR un collaborateur ne voit que sa demande (ni Epic ni sous-tâches)'); errors := errors + 1; end if;

  -- 4. Historique
  if exists (select 1 from public.ticket_events where ticket_id = story and kind = 'points' and to_value = '5' and actor_id = m1) then results := array_append(results, 'OK  l''historique note les story points et leur auteur'); else results := array_append(results, 'ERR l''historique note les story points et leur auteur'); errors := errors + 1; end if;
  if exists (select 1 from public.ticket_events e where e.ticket_id = story and kind = 'parent' and to_value = (select ticket_number::text from public.tickets where id = epic)) then results := array_append(results, 'OK  l''historique note le rattachement à l''Epic'); else results := array_append(results, 'ERR l''historique note le rattachement à l''Epic'); errors := errors + 1; end if;
  if exists (select 1 from public.ticket_events where ticket_id = tache and kind = 'type' and from_value = 'tache' and to_value = 'bug') then results := array_append(results, 'OK  l''historique note le changement de type'); else results := array_append(results, 'ERR l''historique note le changement de type'); errors := errors + 1; end if;

  -- 5. Liens
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin insert into public.ticket_links (source_id, target_id, kind) values (story, bug, 'bloque'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, '    ' || msg); end if;
  if not failed and (select created_by from public.ticket_links where source_id = story) = m1 then results := array_append(results, 'OK  un membre lie deux tickets de son projet'); else results := array_append(results, 'ERR un membre lie deux tickets de son projet'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin insert into public.ticket_links (source_id, target_id, kind) values (story, bug, 'bloque'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  le même lien deux fois est refusé'); else results := array_append(results, 'ERR le même lien deux fois est refusé'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin insert into public.ticket_links (source_id, target_id, kind) values (bug, story, 'bloque'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  le lien inverse du même type est refusé (une ligne par lien)'); else results := array_append(results, 'ERR le lien inverse du même type est refusé (une ligne par lien)'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin insert into public.ticket_links (source_id, target_id, kind) values (story, story, 'lie'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  un ticket ne se lie pas à lui-même'); else results := array_append(results, 'ERR un ticket ne se lie pas à lui-même'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin insert into public.ticket_links (source_id, target_id, kind) values (story, bug, 'aime'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  type de lien inconnu refusé'); else results := array_append(results, 'ERR type de lien inconnu refusé'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin insert into public.ticket_links (source_id, target_id, kind) values (story, tb, 'lie'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  un membre ne lie pas un ticket d''un projet qu''il ne voit pas'); else results := array_append(results, 'ERR un membre ne lie pas un ticket d''un projet qu''il ne voit pas'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin insert into public.ticket_links (source_id, target_id, kind, created_by) values (story, tache, 'lie', sa); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  on ne crée pas un lien au nom d''une autre personne'); else results := array_append(results, 'ERR on ne crée pas un lien au nom d''une autre personne'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin insert into public.ticket_links (source_id, target_id, kind) values (story, tb, 'lie'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, '    ' || msg); end if;
  if not failed then results := array_append(results, 'OK  une super admin lie deux tickets de projets différents'); else results := array_append(results, 'ERR une super admin lie deux tickets de projets différents'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.ticket_links where source_id = story;
  reset role;
  if n = 2 then results := array_append(results, 'OK  une super admin voit les deux liens'); else results := array_append(results, 'ERR une super admin voit les deux liens'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.ticket_links where source_id = story;
  reset role;
  if n = 1 then results := array_append(results, 'OK  le membre ne voit pas le lien vers un projet qu''il ne voit pas'); else results := array_append(results, 'ERR le membre ne voit pas le lien vers un projet qu''il ne voit pas'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.ticket_links where source_id = story;
  reset role;
  if n = 0 then results := array_append(results, 'OK  un membre de l''autre projet ne voit aucun des deux liens'); else results := array_append(results, 'ERR un membre de l''autre projet ne voit aucun des deux liens'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', co, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.ticket_links where source_id = story;
  reset role;
  if n = 0 then results := array_append(results, 'OK  un collaborateur ne voit aucun lien'); else results := array_append(results, 'ERR un collaborateur ne voit aucun lien'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', co, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin insert into public.ticket_links (source_id, target_id, kind) values (demande, demande2, 'lie'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  un collaborateur ne lie pas ses propres demandes'); else results := array_append(results, 'ERR un collaborateur ne lie pas ses propres demandes'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin update public.ticket_links set kind = 'lie' where source_id = story; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  un lien ne se modifie pas'); else results := array_append(results, 'ERR un lien ne se modifie pas'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m2, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin delete from public.ticket_links where source_id = story; exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, '    ' || msg); end if;
  if (select count(*) from public.ticket_links where source_id = story) = 2 then results := array_append(results, 'OK  un membre de l''autre projet ne supprime pas ces liens'); else results := array_append(results, 'ERR un membre de l''autre projet ne supprime pas ces liens'); errors := errors + 1; end if;
  set local role anon;
  failed := false; begin perform count(*) from public.ticket_links; exception when others then failed := true; end;
  reset role;
  if failed then results := array_append(results, 'OK  un visiteur ne lit pas les liens'); else results := array_append(results, 'ERR un visiteur ne lit pas les liens'); errors := errors + 1; end if;

  -- 6. Tableau de bord : les Epics ne comptent pas
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  select (public.get_dashboard(pa) -> 'cards' ->> 'open')::int into n;
  reset role;
  if n = (select count(*) from public.tickets where project_id = pa and issue_type <> 'epic' and status <> 'fait') then results := array_append(results, 'OK  le tableau de bord compte les tickets ouverts sans les Epics'); else results := array_append(results, 'ERR le tableau de bord compte les tickets ouverts sans les Epics'); errors := errors + 1; end if;

  -- 7. Corbeille
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin perform public.trash_ticket(s2); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, '    ' || msg); end if;
  if not failed and (select deleted_at is null from public.tickets where id = story) then results := array_append(results, 'OK  une sous-tâche se supprime seule'); else results := array_append(results, 'ERR une sous-tâche se supprime seule'); errors := errors + 1; end if;
  -- (Dans un test tout se passe à la même heure : on vieillit cette suppression pour la distinguer de celle du parent.)
  update public.tickets set deleted_at = now() - interval '1 day' where id = s2;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin perform public.trash_ticket(story); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, '    ' || msg); end if;
  if not failed and (select deleted_at = (select deleted_at from public.tickets where id = story) from public.tickets where id = s1) then results := array_append(results, 'OK  supprimer un parent emmène ses sous-tâches'); else results := array_append(results, 'ERR supprimer un parent emmène ses sous-tâches'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.ticket_links where source_id = story;
  reset role;
  if n = 0 then results := array_append(results, 'OK  les liens d''un ticket à la corbeille ne s''affichent plus'); else results := array_append(results, 'ERR les liens d''un ticket à la corbeille ne s''affichent plus'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin perform public.restore_ticket(s1); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed and msg like '%Restaurez d’abord%' then results := array_append(results, 'OK  une sous-tâche ne se restaure pas sans son parent'); else results := array_append(results, 'ERR une sous-tâche ne se restaure pas sans son parent'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin insert into public.tickets (project_id, title, issue_type, parent_id) values (pa, 'ZZ x', 'sous_tache', story); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, 'OK  pas de nouvelle sous-tâche sur un ticket à la corbeille'); else results := array_append(results, 'ERR pas de nouvelle sous-tâche sur un ticket à la corbeille'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin perform public.restore_ticket(story); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, '    ' || msg); end if;
  if not failed and (select deleted_at is null from public.tickets where id = s1) and (select deleted_at is not null from public.tickets where id = s2) then results := array_append(results, 'OK  restaurer le parent ramène les sous-tâches parties avec lui, pas les autres'); else results := array_append(results, 'ERR restaurer le parent ramène les sous-tâches parties avec lui, pas les autres'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin perform public.trash_ticket(epic); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, '    ' || msg); end if;
  if not failed and (select parent_id is null and deleted_at is null from public.tickets where id = story) and (select parent_id is null and deleted_at is null from public.tickets where id = bug) then results := array_append(results, 'OK  supprimer une Epic détache ses tickets sans les supprimer'); else results := array_append(results, 'ERR supprimer une Epic détache ses tickets sans les supprimer'); errors := errors + 1; end if;

  -- 8. Suppression définitive
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin perform public.trash_ticket(tache); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, '    ' || msg); end if;
  if not failed then results := array_append(results, 'OK  (préparation) un ticket et sa sous-tâche à la corbeille'); else results := array_append(results, 'ERR (préparation) un ticket et sa sous-tâche à la corbeille'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin perform public.purge_ticket(tache); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, '    ' || msg); end if;
  if not failed and not exists (select 1 from public.tickets where id in (tache, s3)) then results := array_append(results, 'OK  supprimer définitivement un parent supprime ses sous-tâches'); else results := array_append(results, 'ERR supprimer définitivement un parent supprime ses sous-tâches'); errors := errors + 1; end if;
  update public.tickets set deleted_at = now() - interval '40 days' where id in (story, s1, s2, epic);
  perform set_config('request.jwt.claims', '', true);
  failed := false; begin perform public.purge_expired_trash('planifie'); exception when others then failed := true; msg := sqlerrm; end;
  if not failed and not exists (select 1 from public.tickets where id in (story, s1, s2, epic)) and exists (select 1 from public.tickets where id = bug) then results := array_append(results, 'OK  la purge automatique supprime parents et sous-tâches ensemble, sans erreur'); else results := array_append(results, 'ERR la purge automatique supprime parents et sous-tâches ensemble, sans erreur'); errors := errors + 1; end if;
  insert into public.tickets (id, project_id, title, issue_type) values (epic, pa, 'ZZ epic 2', 'epic');
  update public.tickets set parent_id = epic where id = bug;
  delete from public.tickets where id = epic;
  if (select parent_id is null from public.tickets where id = bug) then results := array_append(results, 'OK  supprimer directement une Epic en base détache ses tickets'); else results := array_append(results, 'ERR supprimer directement une Epic en base détache ses tickets'); errors := errors + 1; end if;

  -- 9. « Signaler » pose le nouveau type
  perform set_config('request.jwt.claims', json_build_object('sub', co, 'role', 'authenticated')::text, true); set local role authenticated;
  failed := false; msg := '';
  begin n := public.report_platform_issue('bug', 'ZZ test lot 1'); exception when others then failed := true; msg := sqlerrm; end;
  reset role;
  if failed then results := array_append(results, '    ' || msg); end if;
  if not failed and (select issue_type from public.tickets where ticket_number = n) = 'bug' then results := array_append(results, 'OK  « Signaler » un bug crée un ticket de type Bug'); else results := array_append(results, 'ERR « Signaler » un bug crée un ticket de type Bug'); errors := errors + 1; end if;

  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', errors, array_to_string(results, E'\n');
end;
$$;
