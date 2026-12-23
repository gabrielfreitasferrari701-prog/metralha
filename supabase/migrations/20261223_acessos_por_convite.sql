-- Acessos por convite, com permissão por pessoa. Administradores continuam como estavam.
create table public.acessos (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null, nome text not null, telefone text,
  funcoes text[] not null default '{}', perms jsonb not null default '{}',
  status text not null default 'ativo' check (status in ('ativo','pausado','encerrado')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  updated_by uuid, visto_em timestamptz
);
create table public.convites (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique, email text not null, nome text not null, telefone text,
  funcoes text[] not null, perms jsonb not null,
  criado_por uuid, criado_nome text, criado_em timestamptz not null default now(), expira_em timestamptz not null,
  usado_em timestamptz, usado_por uuid, aparelho text, cancelado_em timestamptz
);
create table public.acesso_historico (
  id bigint generated always as identity primary key,
  user_id uuid, email text not null, autor uuid, autor_nome text, acao text not null, em timestamptz not null default now()
);
-- Só a função do servidor lê e grava estas tabelas.
alter table public.acessos enable row level security;
alter table public.convites enable row level security;
alter table public.acesso_historico enable row level security;
revoke all on public.acessos, public.convites, public.acesso_historico from anon, authenticated;

-- Papéis soltos de quem não é administrador deixam de valer: o acesso agora vem do convite.
update public.org_memberships m set active = false where m.active and m.role <> 'admin'
  and not exists(select 1 from public.org_memberships a where a.org_id = m.org_id and a.user_id = m.user_id and a.role = 'admin' and a.active);

create or replace function metralha_private.pode(p_areas text[], p_nivel int) returns boolean
language sql stable security definer set search_path = '' as $$
  select metralha_private.has_role('org-metralha', array['admin','tesouraria'])
    or exists(select 1 from public.acessos a, unnest(p_areas) x
      where a.user_id = (select auth.uid()) and a.status = 'ativo' and coalesce((a.perms->'areas'->>x)::int, 0) >= p_nivel);
$$;
revoke all on function metralha_private.pode(text[], int) from public, anon;
grant execute on function metralha_private.pode(text[], int) to authenticated;

-- O pacote inteiro de dados só para administrador. Os demais passam pela função "painel", que filtra.
drop policy "workspace_leitura_equipe" on public.metralha_workspaces;
drop policy "Authenticated users can update workspace" on public.metralha_workspaces;
drop policy "Authenticated users can insert workspace" on public.metralha_workspaces;
create policy workspace_leitura_admin on public.metralha_workspaces for select to authenticated using (metralha_private.has_role('org-metralha', array['admin']));
create policy workspace_grava_admin on public.metralha_workspaces for update to authenticated using (metralha_private.has_role('org-metralha', array['admin'])) with check (metralha_private.has_role('org-metralha', array['admin']));
create policy workspace_cria_admin on public.metralha_workspaces for insert to authenticated with check (metralha_private.has_role('org-metralha', array['admin']));

drop policy "payment_proofs_select_members" on public.payment_proofs;
drop policy "Directors can update payment proofs" on public.payment_proofs;
create policy payment_proofs_ler on public.payment_proofs for select to authenticated using (metralha_private.pode(array['financeiro','eventos','lojinha'], 2));
create policy payment_proofs_revisar on public.payment_proofs for update to authenticated using (metralha_private.pode(array['financeiro','eventos','lojinha'], 2)) with check (metralha_private.pode(array['financeiro','eventos','lojinha'], 2));

-- Comprovantes: os do financeiro só para quem vê o Financeiro.
drop policy comprovantes_membros_ler on storage.objects;
drop policy comprovantes_membros_enviar on storage.objects;
create policy comprovantes_membros_ler on storage.objects for select to authenticated using (bucket_id = 'comprovantes' and (
  metralha_private.pode(array['financeiro'], 1) or (coalesce((storage.foldername(name))[2], '') in ('eventos','lojinha','pdv','esportes') and metralha_private.pode(array['lojinha','eventos','viagens','esportes','maquininha'], 1))));
create policy comprovantes_membros_enviar on storage.objects for insert to authenticated with check (bucket_id = 'comprovantes' and (storage.foldername(name))[1] = 'org-metralha' and (
  metralha_private.pode(array['financeiro'], 2) or (coalesce((storage.foldername(name))[2], '') in ('eventos','lojinha','pdv','esportes') and metralha_private.pode(array['lojinha','eventos','viagens','esportes','maquininha'], 2))));

-- A função "painel" usa a chave de serviço (aplicada como acessos_permissao_servidor).
grant select, insert, update, delete on public.acessos, public.convites, public.acesso_historico to service_role;
