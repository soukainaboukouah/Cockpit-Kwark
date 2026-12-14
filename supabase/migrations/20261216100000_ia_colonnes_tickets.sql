-- =============================================================================
-- M4 - Tri des tickets par l'IA : colonnes et état d'analyse
-- =============================================================================
-- L'IA ne modifie JAMAIS un ticket seule : elle remplit seulement les colonnes
-- ai_* (déjà créées en M2). La catégorie et la priorité du ticket ne changent
-- que lorsqu'une personne de l'équipe valide la suggestion.

-- Catégorie validée par un humain (vide tant que personne n'a validé).
alter table public.tickets add column category text;
alter table public.tickets add constraint tickets_category_check
  check (category is null or category in ('bug', 'question_utilisation', 'evolution', 'acces_compte', 'autre'));

-- État de la suggestion : en_attente (analyse en cours), propose, valide, ignore, echec.
alter table public.tickets add constraint tickets_ai_status_check
  check (ai_status is null or ai_status in ('en_attente', 'propose', 'valide', 'ignore', 'echec'));
alter table public.tickets add constraint tickets_ai_category_check
  check (ai_category is null or ai_category in ('bug', 'question_utilisation', 'evolution', 'acces_compte', 'autre'));

comment on column public.tickets.category is 'Catégorie validée par une personne de l''équipe (peut venir de la suggestion de l''IA).';
comment on column public.tickets.ai_status is 'État de la suggestion de l''IA : en_attente, propose, valide, ignore, echec.';

-- La catégorie validée est lisible comme les autres champs du ticket ; elle ne se modifie
-- que par la fonction resolve_ai_suggestion (migration suivante), pas par un update direct.
grant select (category) on public.tickets to authenticated;

-- Un ticket venu du helpdesk démarre « en attente d'analyse » : l'écran affiche
-- « Analyse en cours… » dès sa création.
create or replace function public.tickets_set_ai_pending()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.source = 'helpdesk' and new.ai_status is null then
    new.ai_status := 'en_attente';
  end if;
  return new;
end;
$$;

create trigger tickets_set_ai_pending
  before insert on public.tickets
  for each row execute function public.tickets_set_ai_pending();
