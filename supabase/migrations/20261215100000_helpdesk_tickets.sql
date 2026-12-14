-- =============================================================================
-- M3 - Helpdesk : consentement RGPD, création d'un ticket par le helpdesk public
-- =============================================================================
-- Un visiteur sans compte ne lit JAMAIS la base : le formulaire public passe par
-- l'Edge Function « submit-helpdesk », qui appelle les deux fonctions ci-dessous
-- avec la clé secrète (côté serveur). Elles ne sont appelables par personne d'autre.

alter table public.tickets add column consent_at timestamptz;
comment on column public.tickets.consent_at is
  'Date à laquelle le demandeur a accepté l''utilisation de ses données (case RGPD du helpdesk).';
-- consent_at n'est volontairement ajoutée à aucun droit de lecture/écriture de l'application :
-- elle est posée par la fonction ci-dessous et sert de preuve de consentement.

-- -----------------------------------------------------------------------------
-- Projets proposés dans le formulaire public : identifiant et nom seulement.
-- -----------------------------------------------------------------------------
create or replace function public.list_helpdesk_projects()
returns table (id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.name from public.projects p where p.status = 'actif' order by lower(p.name);
$$;

-- -----------------------------------------------------------------------------
-- Création d'un ticket helpdesk, avec la limite de 5 demandes par heure et par e-mail.
-- Tout se fait dans une seule transaction, verrouillée par e-mail : deux envois
-- simultanés ne peuvent pas dépasser la limite.
-- -----------------------------------------------------------------------------
create or replace function public.create_helpdesk_ticket(
  p_project_id uuid,
  p_name text,
  p_email text,
  p_title text,
  p_description text,
  p_requester_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_recent integer;
  v_number integer;
begin
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 100
     or char_length(v_email) not between 3 and 254
     or char_length(btrim(coalesce(p_title, ''))) not between 1 and 200
     or char_length(coalesce(p_description, '')) > 10000 then
    raise exception 'invalid_input';
  end if;

  if not exists (select 1 from public.projects where id = p_project_id and status = 'actif') then
    raise exception 'project_unavailable';
  end if;

  perform pg_advisory_xact_lock(hashtext('helpdesk:' || v_email));

  select count(*) into v_recent
  from public.tickets
  where source = 'helpdesk'
    and lower(requester_email) = v_email
    and created_at > now() - interval '1 hour';
  if v_recent >= 5 then
    raise exception 'rate_limit_exceeded';
  end if;

  insert into public.tickets
    (project_id, title, description, status, priority, source,
     requester_id, requester_name, requester_email, consent_at)
  values
    (p_project_id, btrim(p_title), btrim(coalesce(p_description, '')), 'a_faire', 'normale', 'helpdesk',
     p_requester_id, btrim(p_name), v_email, now())
  returning ticket_number into v_number;

  return v_number;
end;
$$;

revoke all on function public.list_helpdesk_projects() from public, anon, authenticated;
revoke all on function public.create_helpdesk_ticket(uuid, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.list_helpdesk_projects() to service_role;
grant execute on function public.create_helpdesk_ticket(uuid, text, text, text, text, uuid) to service_role;
