-- =============================================================================
-- M4 - Journal de l'IA : une ligne par analyse (durée, jetons, coût estimé)
-- =============================================================================

create table public.agent_logs (
  id uuid primary key default gen_random_uuid(),
  -- Le journal est conservé même si le ticket est supprimé.
  ticket_id uuid references public.tickets (id) on delete set null,
  model text not null,
  prompt_version text not null,
  status text not null check (status in ('ok', 'echec')),
  duration_ms integer,
  input_tokens integer,
  output_tokens integer,
  -- Coût estimé en dollars (jetons × tarif du modèle) : une estimation, pas une facture.
  estimated_cost numeric(10, 6),
  error text,
  created_at timestamptz not null default now()
);

comment on table public.agent_logs is 'Journal des analyses de l''IA (une ligne par analyse). Écrit uniquement côté serveur.';

create index agent_logs_created_idx on public.agent_logs (created_at desc);
create index agent_logs_ticket_idx on public.agent_logs (ticket_id);

-- Lecture réservée aux super admins ; aucune écriture depuis l'application
-- (l'Edge Function écrit avec la clé secrète, côté serveur).
alter table public.agent_logs enable row level security;
revoke all on public.agent_logs from anon, authenticated;
grant select on public.agent_logs to authenticated;

create policy agent_logs_select_super_admin on public.agent_logs
  for select to authenticated using (public.is_super_admin());
