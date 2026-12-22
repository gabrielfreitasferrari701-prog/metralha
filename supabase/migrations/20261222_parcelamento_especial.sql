-- Parcelamento especial em Pix: tabelas, funções e pasta que só admin e tesouraria leem.
create table public.special_plans (
  id uuid primary key default gen_random_uuid(),
  org_id text not null default 'org-metralha' references public.organizations(id),
  token text not null unique default replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),
  person_name text not null check (length(btrim(person_name))>1),
  phone text not null default '',
  origin text not null default 'Outro',
  description text not null check (length(btrim(description))>0),
  total_cents bigint not null check (total_cents>0),
  notes text not null default '',
  status text not null default 'ativo' check (status in ('ativo','cancelado')),
  link_active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.special_installments (
  id uuid primary key default gen_random_uuid(),
  org_id text not null default 'org-metralha' references public.organizations(id),
  plan_id uuid not null references public.special_plans(id),
  number int not null check (number>=0),
  due_date date not null,
  amount_cents bigint not null check (amount_cents>0),
  status text not null default 'pendente' check (status in ('pendente','em_analise','pago')),
  proofs jsonb not null default '[]'::jsonb,
  submitted_at timestamptz,
  paid_on date,
  ledger_tx_id text,
  reviewed_by uuid,
  updated_at timestamptz not null default now(),
  unique (plan_id, number)
);
alter table public.special_plans enable row level security;
alter table public.special_installments enable row level security;
revoke all on public.special_plans, public.special_installments from anon, authenticated;
grant select, insert, update on public.special_plans, public.special_installments to authenticated;
create policy especial_financeiro on public.special_plans for all to authenticated
  using (metralha_private.has_role(org_id, array['admin','tesouraria'])) with check (metralha_private.has_role(org_id, array['admin','tesouraria']));
create policy especial_financeiro on public.special_installments for all to authenticated
  using (metralha_private.has_role(org_id, array['admin','tesouraria'])) with check (metralha_private.has_role(org_id, array['admin','tesouraria']));
create trigger touch before update on public.special_plans for each row execute function metralha_private.touch();
create trigger touch before update on public.special_installments for each row execute function metralha_private.touch();
create trigger audit after insert or update or delete on public.special_plans for each row execute function metralha_private.audit();
create trigger audit after insert or update or delete on public.special_installments for each row execute function metralha_private.audit();

-- cria plano e parcelas de uma vez; roda com o login de quem chama, então o RLS vale
create function public.esp_criar(p_plano jsonb, p_parcelas jsonb) returns uuid
language plpgsql security invoker set search_path to '' as $$
declare v_id uuid; v_total bigint;
begin
  select coalesce(sum((x->>'amount_cents')::bigint),0) into v_total from jsonb_array_elements(p_parcelas) x;
  if v_total<=0 or jsonb_array_length(p_parcelas)>61 then raise exception 'Parcelas inválidas'; end if;
  insert into public.special_plans(person_name,phone,origin,description,total_cents,notes)
  values (btrim(p_plano->>'person_name'), coalesce(p_plano->>'phone',''), coalesce(p_plano->>'origin','Outro'), btrim(p_plano->>'description'), v_total, coalesce(p_plano->>'notes',''))
  returning id into v_id;
  insert into public.special_installments(plan_id,number,due_date,amount_cents)
  select v_id, (x->>'number')::int, (x->>'due_date')::date, (x->>'amount_cents')::bigint from jsonb_array_elements(p_parcelas) x;
  return v_id;
end $$;
revoke all on function public.esp_criar(jsonb,jsonb) from public, anon;
grant execute on function public.esp_criar(jsonb,jsonb) to authenticated;

-- o que a pessoa do link enxerga: só o próprio parcelamento, sem telefone, observações ou arquivos
create function public.esp_ver(p_token text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('nome', split_part(p.person_name,' ',1), 'descricao', p.description, 'total_cents', p.total_cents,
    'parcelas', (select jsonb_agg(jsonb_build_object('id',i.id,'number',i.number,'due_date',i.due_date,'amount_cents',i.amount_cents,'status',i.status,'paid_on',i.paid_on) order by i.number) from public.special_installments i where i.plan_id=p.id))
  from public.special_plans p where length(p_token)=64 and p.token=p_token and p.status='ativo' and p.link_active;
$$;
revoke all on function public.esp_ver(text) from public;
grant execute on function public.esp_ver(text) to anon, authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('parcelamentos','parcelamentos',false,5242880,array['image/jpeg','image/png','image/webp','application/pdf']) on conflict (id) do nothing;
create policy parcelamentos_financeiro_ler on storage.objects for select to authenticated
  using (bucket_id='parcelamentos' and metralha_private.has_role('org-metralha', array['admin','tesouraria']));
create policy parcelamentos_financeiro_enviar on storage.objects for insert to authenticated
  with check (bucket_id='parcelamentos' and metralha_private.has_role('org-metralha', array['admin','tesouraria']) and (storage.foldername(name))[1]='org-metralha');

grant select on public.special_plans to service_role;
grant select, update on public.special_installments to service_role;

-- vínculo com o item de origem (pedido, inscrição, associação); só o financeiro lê
alter table public.special_plans add column if not exists link jsonb not null default '{}'::jsonb;
create or replace function public.esp_criar(p_plano jsonb, p_parcelas jsonb) returns uuid
language plpgsql security invoker set search_path to '' as $$
declare v_id uuid; v_total bigint;
begin
  select coalesce(sum((x->>'amount_cents')::bigint),0) into v_total from jsonb_array_elements(p_parcelas) x;
  if v_total<=0 or jsonb_array_length(p_parcelas)>61 then raise exception 'Parcelas inválidas'; end if;
  insert into public.special_plans(person_name,phone,origin,description,total_cents,notes,link)
  values (btrim(p_plano->>'person_name'), coalesce(p_plano->>'phone',''), coalesce(p_plano->>'origin','Outro'), btrim(p_plano->>'description'), v_total, coalesce(p_plano->>'notes',''), coalesce(p_plano->'link','{}'::jsonb))
  returning id into v_id;
  insert into public.special_installments(plan_id,number,due_date,amount_cents)
  select v_id, (x->>'number')::int, (x->>'due_date')::date, (x->>'amount_cents')::bigint from jsonb_array_elements(p_parcelas) x;
  return v_id;
end $$;
