-- =============================================================================
-- M4 - Lire et traiter la suggestion de l'IA (équipe uniquement)
-- =============================================================================
-- ai_draft (brouillon) et ai_reason (justification) ne sont lisibles par aucun droit de
-- colonne : un collaborateur qui lit sa propre demande ne doit pas les voir (règle M2).
-- L'équipe (super admins et membres du projet) y accède par ces deux fonctions.

create or replace function public.get_ai_suggestion(p_ticket_id uuid)
returns table (
  ai_category text,
  ai_priority public.ticket_priority,
  ai_draft text,
  ai_reason text,
  ai_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_project uuid;
begin
  select t.project_id into v_project from public.tickets t where t.id = p_ticket_id;
  if v_project is null or not public.can_work_on_project(v_project) then
    raise exception 'forbidden';
  end if;
  return query
    select t.ai_category, t.ai_priority, t.ai_draft, t.ai_reason, t.ai_status
    from public.tickets t where t.id = p_ticket_id;
end;
$$;

-- Valider (avec la catégorie, la priorité et le brouillon éventuellement modifiés) ou ignorer.
create or replace function public.resolve_ai_suggestion(
  p_ticket_id uuid,
  p_action text,
  p_category text default null,
  p_priority public.ticket_priority default null,
  p_draft text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project uuid;
  v_status text;
begin
  select t.project_id, t.ai_status into v_project, v_status from public.tickets t where t.id = p_ticket_id;
  if v_project is null or not public.can_work_on_project(v_project) then
    raise exception 'forbidden';
  end if;
  if not public.project_is_active(v_project) then
    raise exception 'project_archived';
  end if;
  if v_status is distinct from 'propose' then
    raise exception 'not_pending';
  end if;

  if p_action = 'valider' then
    if p_category is null or p_category not in ('bug', 'question_utilisation', 'evolution', 'acces_compte', 'autre')
       or p_priority is null then
      raise exception 'invalid_input';
    end if;
    if p_draft is not null and char_length(p_draft) > 10000 then
      raise exception 'invalid_input';
    end if;
    update public.tickets
       set category = p_category,
           priority = p_priority,
           ai_draft = coalesce(p_draft, ai_draft),
           ai_status = 'valide'
     where id = p_ticket_id;
  elsif p_action = 'ignorer' then
    update public.tickets set ai_status = 'ignore' where id = p_ticket_id;
  else
    raise exception 'invalid_input';
  end if;
end;
$$;

revoke all on function public.get_ai_suggestion(uuid) from public, anon;
revoke all on function public.resolve_ai_suggestion(uuid, text, text, public.ticket_priority, text) from public, anon;
grant execute on function public.get_ai_suggestion(uuid) to authenticated;
grant execute on function public.resolve_ai_suggestion(uuid, text, text, public.ticket_priority, text) to authenticated;
