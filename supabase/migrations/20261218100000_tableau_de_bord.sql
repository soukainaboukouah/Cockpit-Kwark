-- =============================================================================
-- M6 - Tableau de bord : tous les chiffres sont calculés par la base
-- =============================================================================
-- La fonction get_dashboard est en « security invoker » : elle s'exécute avec les droits de la
-- personne connectée, donc les règles d'accès (RLS) de F2 et F5 s'appliquent toutes seules :
--   - super admin : tous les tickets, toutes les heures de l'équipe ;
--   - membre : les tickets de SES projets et SES propres heures (la RLS des heures le garantit) ;
--   - collaborateur : refusé (il n'a pas de tableau de bord) ;
--   - visiteur non connecté : pas le droit d'appeler la fonction.
-- Aucune règle de F1 à F5 n'est modifiée.
--
-- Semaines : du lundi au dimanche, à l'heure de Paris. Mois : mois civil en cours.
-- Paramètre p_project_id : filtre sur un projet (refusé si le projet n'est pas visible).

create or replace function public.get_dashboard(p_project_id uuid default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_role public.user_role;
  v_today date := (now() at time zone 'Europe/Paris')::date;
  v_week_start date;
  v_month_start date;
  v_cards jsonb;
  v_open_by_project jsonb;
  v_hours_by_project jsonb;
  v_weekly jsonb;
begin
  v_week_start := v_today - (extract(isodow from v_today)::int - 1);
  v_month_start := date_trunc('month', v_today)::date;

  select role into v_role from public.profiles where id = auth.uid();
  if v_role is null or v_role not in ('membre', 'super_admin') then
    raise exception 'Le tableau de bord est réservé aux membres et aux super admins.';
  end if;

  -- Un projet filtré doit être visible : sinon on ne révèle rien (même pas qu'il existe).
  if p_project_id is not null and not exists (select 1 from public.projects where id = p_project_id) then
    raise exception 'Ce projet est introuvable ou vous n’y avez pas accès.';
  end if;

  select jsonb_build_object(
    'open', count(*) filter (where status <> 'fait'),
    'new_requests_week', count(*) filter (where source = 'helpdesk' and (created_at at time zone 'Europe/Paris')::date >= v_week_start),
    'urgent_open', count(*) filter (where priority = 'urgente' and status <> 'fait'),
    'blocked', count(*) filter (where status = 'bloque')
  ) into v_cards
  from public.tickets
  where p_project_id is null or project_id = p_project_id;

  v_cards := v_cards || jsonb_build_object('month_minutes', (
    select coalesce(sum(duration_minutes), 0)::int
    from public.time_entries
    where work_date >= v_month_start and work_date < (v_month_start + interval '1 month')::date
      and (p_project_id is null or project_id = p_project_id)
  ));

  -- Tickets ouverts par projet : les projets actifs (même à zéro) et les archivés qui ont encore des tickets ouverts.
  select coalesce(jsonb_agg(jsonb_build_object('project_id', x.id, 'name', x.name, 'open', x.n) order by x.n desc, x.name), '[]'::jsonb)
  into v_open_by_project
  from (
    select p.id, p.name, count(t.id)::int as n
    from public.projects p
    left join public.tickets t on t.project_id = p.id and t.status <> 'fait'
    where p_project_id is null or p.id = p_project_id
    group by p.id, p.name, p.status
    having p.status = 'actif' or count(t.id) > 0
  ) x;

  -- Heures du mois par projet (« Hors projet » à part). Le nom n'est lisible que si le projet l'est.
  select coalesce(jsonb_agg(jsonb_build_object('project_id', h.project_id, 'name', h.name, 'minutes', h.minutes) order by h.minutes desc, h.name), '[]'::jsonb)
  into v_hours_by_project
  from (
    select te.project_id,
           case when te.project_id is null then 'Hors projet' else coalesce(p.name, 'Projet non accessible') end as name,
           sum(te.duration_minutes)::int as minutes
    from public.time_entries te
    left join public.projects p on p.id = te.project_id
    where te.work_date >= v_month_start
      and te.work_date < (v_month_start + interval '1 month')::date
      and (p_project_id is null or te.project_id = p_project_id)
    group by te.project_id, p.name
  ) h;

  -- Tickets créés et résolus par semaine, sur les 8 dernières semaines (la semaine en cours comprise).
  select jsonb_agg(jsonb_build_object(
           'week_start', w.d,
           'created', (select count(*) from public.tickets t
                       where (p_project_id is null or t.project_id = p_project_id)
                         and (t.created_at at time zone 'Europe/Paris')::date >= w.d
                         and (t.created_at at time zone 'Europe/Paris')::date < w.d + 7),
           'resolved', (select count(*) from public.tickets t
                        where (p_project_id is null or t.project_id = p_project_id)
                          and t.resolved_at is not null
                          and (t.resolved_at at time zone 'Europe/Paris')::date >= w.d
                          and (t.resolved_at at time zone 'Europe/Paris')::date < w.d + 7)
         ) order by w.d)
  into v_weekly
  from (select v_week_start - 7 * g as d from generate_series(0, 7) g) w;

  return jsonb_build_object(
    'scope', case when v_role = 'super_admin' then 'tous' else 'mes_projets' end,
    'week_start', v_week_start,
    'month_start', v_month_start,
    'cards', v_cards,
    'open_by_project', v_open_by_project,
    'hours_by_project', v_hours_by_project,
    'weekly', v_weekly
  );
end;
$$;

comment on function public.get_dashboard(uuid) is 'Chiffres du tableau de bord (security invoker : les règles d''accès RLS s''appliquent). Réservé aux membres et super admins.';

revoke all on function public.get_dashboard(uuid) from public, anon;
grant execute on function public.get_dashboard(uuid) to authenticated;
