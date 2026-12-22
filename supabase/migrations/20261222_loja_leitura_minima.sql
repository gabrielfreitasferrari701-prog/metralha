-- A loja deixa de ler o workspace inteiro. Tudo abaixo devolve só o necessário (lista de campos permitidos).
create or replace function metralha_private.campos(o jsonb, nomes text[]) returns jsonb language sql immutable set search_path='' as
$$ select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(case when jsonb_typeof(o)='object' then o else '{}'::jsonb end) e where e.key = any(nomes) $$;
create or replace function metralha_private.sem(o jsonb) returns jsonb language sql immutable set search_path='' as
$$ select o - 'notes' - 'history' - 'log' - 'isAdmin' - 'roles' - 'role' $$;
create or replace function metralha_private.lista(a jsonb) returns setof jsonb language sql immutable set search_path='' as
$$ select value from jsonb_array_elements(case when jsonb_typeof(a)='array' then a else '[]'::jsonb end) $$;
create or replace function metralha_private.dig(t text) returns text language sql immutable set search_path='' as
$$ select regexp_replace(coalesce(t,''), '\D', '', 'g') $$;
create or replace function metralha_private.nome_curto(n text) returns text language sql immutable set search_path='' as
$$ select case when position(' ' in btrim(coalesce(n,'')))>0 then split_part(btrim(n),' ',1)||' '||left(regexp_replace(btrim(n),'^.*\s',''),1)||'.' else btrim(coalesce(n,'')) end $$;
create or replace function metralha_private.dados() returns jsonb language sql stable security definer set search_path='' as
$$ select data from public.metralha_workspaces where id='org-metralha' $$;
create or replace function metralha_private.evento_publico(ev jsonb) returns jsonb language sql immutable set search_path='' as
$$ select metralha_private.campos(ev, array['id','name','endAt','startAt','image','imagePos','imageFit','theme','photos','mapsUrl','location','cancelled','description','maxPerOrder','capacity','showInStore','published','salesEnabled','serviceFeePct','passFeeToBuyer','absorbPdvFee','mpAutoReceive','ticketTypes','combos'])
  || jsonb_build_object('promoters', coalesce((select jsonb_agg(metralha_private.campos(p, array['id','code','active'])) from metralha_private.lista(ev->'promoters') p),'[]'::jsonb),
     'doorStaff','[]'::jsonb,'transactions','[]'::jsonb,
     'orders', jsonb_build_array(jsonb_build_object('id','_reservados','status','Aprovado','tickets',
        coalesce((select jsonb_agg('{}'::jsonb) from metralha_private.lista(ev->'orders') o, metralha_private.lista(o->'tickets') t where o->>'status'='Aprovado' or (o->>'status'='Pendente' and o->>'reserved'='true')),'[]'::jsonb)))) $$;
create or replace function metralha_private.viagem_publica(t jsonb) returns jsonb language sql immutable set search_path='' as
$$ select metralha_private.campos(t, array['id','city','kind','name','slug','year','image','imagePos','imageFit','photos','venue','active','addons','endDate','notices','askShirt','packages','salesEnd','schedule','semester','askHealth','departure','returnTrip','organizer','organizerEmail','published','cancelled','startDate','salesStart','busCapacity','description','docsDeadline','pricePackage','pricePackageBus','refundPolicy','requiredDocs','allowWaitlist','askModalities','maxInstallments','postPurchaseMsg','committeeDeadline'])
  || jsonb_build_object('transactions','[]'::jsonb,'tasks','[]'::jsonb,
     'buses', coalesce((select jsonb_agg(metralha_private.campos(b, array['id','name','seats','layout'])) from metralha_private.lista(t->'buses') b),'[]'::jsonb),
     'rooms', coalesce((select jsonb_agg(metralha_private.campos(q, array['id','name','capacity'])) from metralha_private.lista(t->'rooms') q),'[]'::jsonb),
     'registrations', coalesce((select jsonb_agg(metralha_private.campos(r, array['status','packageId','busId']) || jsonb_build_object('id','_reservado','payments','[]'::jsonb,'docs','{}'::jsonb)) from metralha_private.lista(t->'registrations') r where coalesce(r->>'status','')<>'Cancelada'),'[]'::jsonb)) $$;

create or replace function public.loja_catalogo() returns jsonb language sql stable security definer set search_path='' as
$$
with x as (select metralha_private.dados() d),
kit as (select k->>'productId' id from x, metralha_private.lista(d->'products') p, metralha_private.lista(p->'kitItems') k),
conta as (select a from x, metralha_private.lista(d->'accounts') a where coalesce(a->>'pixKey','')<>'' and coalesce(a->>'active','true')<>'false'
          order by (a->>'id' = d->'storeConfig'->>'receivingAccountId') desc nulls last limit 1)
select metralha_private.campos(d, array['_mig','activeOrgId','siteContent','siteLists','siteNav','sitePages','siteExtra','siteHome'])
 || jsonb_build_object(
  'products', coalesce((select jsonb_agg(metralha_private.campos(p, array['id','img','sku','name','emoji','isKit','price','promo','stock','colors','images','options','category','featured','kitItems','published','sortOrder','collection','socioPrice','description','stockControl','limitPerOrder','socioDiscount','stockByOption'])) from metralha_private.lista(d->'products') p where coalesce(p->>'published','false')='true' or p->>'id' in (select id from kit)),'[]'::jsonb),
  'storeConfig', metralha_private.campos(d->'storeConfig', array['cnpj','slug','slogan','autoPix','logoImg','tagline','isOnline','bannerImg','acceptCard','publicLinks','primaryColor','maxInstallments','requireApproval','pickupInstructions','receivingAccountId']),
  'accounts', coalesce((select jsonb_agg(jsonb_build_object('id',a->'id','pixKey',a->'pixKey','name','Atlética Metralha','type','','active',true,'balance',0)) from conta),'[]'::jsonb),
  'events', coalesce((select jsonb_agg(metralha_private.evento_publico(e)) from metralha_private.lista(d->'events') e where coalesce(e->>'published','true')<>'false' and coalesce(e->>'showInStore','true')<>'false'),'[]'::jsonb),
  'trips', coalesce((select jsonb_agg(metralha_private.viagem_publica(t)) from metralha_private.lista(d->'trips') t where coalesce(t->>'published','true')<>'false'),'[]'::jsonb),
  'sports', coalesce((select jsonb_agg(metralha_private.campos(s, array['id','kind','name','slug','icon','coach','image','imagePos','imageFit','photos','location','modality','schedule','directors','instagram','published','description','publicSignup','requireAttestation'])
      || jsonb_build_object('trainings', coalesce((select jsonb_agg(metralha_private.campos(tr, array['id','date','time','place','location','title','weekday','start','end','cancelled'])) from metralha_private.lista(s->'trainings') tr),'[]'::jsonb))) from metralha_private.lista(d->'sports') s),'[]'::jsonb),
  'athletes', coalesce((select jsonb_agg(metralha_private.campos(a, array['teamIds','naipe'])) from metralha_private.lista(d->'athletes') a),'[]'::jsonb),
  'forms', coalesce((select jsonb_agg(metralha_private.campos(f, array['id','kind','slug','limit','title','active','fields','closesAt','description','responsesCount']) || jsonb_build_object('responses','[]'::jsonb)) from metralha_private.lista(d->'forms') f where coalesce(f->>'active','true')<>'false'),'[]'::jsonb),
  'plans', coalesce((select jsonb_agg(p - 'membersCount') from metralha_private.lista(d->'plans') p where coalesce(p->>'active','true')<>'false' and coalesce(p->>'published','true')<>'false' and coalesce(p->>'showOnStore','true')<>'false'),'[]'::jsonb),
  -- vagas dos planos com limite: só marcadores, sem nome de ninguém
  'members', coalesce((select jsonb_agg(jsonb_build_object('id','_vaga','planId',m->'planId','socio',true,'status','Ativo','validUntil',m->'validUntil')) from metralha_private.lista(d->'members') m where coalesce(m->>'socio','false')='true' and exists (select 1 from metralha_private.lista(d->'plans') p where p->>'id'=m->>'planId' and coalesce(nullif(p->>'maxMembers',''),'0')::numeric>0)),'[]'::jsonb),
  'partners', coalesce((select jsonb_agg(p - 'coupon') from metralha_private.lista(d->'partners') p where coalesce(p->>'active','true')<>'false' and coalesce(p->>'showOnStore','true')<>'false'),'[]'::jsonb),
  'orgs', coalesce((select jsonb_agg(metralha_private.campos(o, array['id','name','initials','subtitle','institution','code'])) from metralha_private.lista(d->'orgs') o),'[]'::jsonb),
  'orders','[]'::jsonb,'transactions','[]'::jsonb,'paymentLinks','[]'::jsonb,'coupons','[]'::jsonb,'bannedMembers','[]'::jsonb,'cardValidations','[]'::jsonb,
  'reconciliations','[]'::jsonb,'reimbursements','[]'::jsonb,'audit','[]'::jsonb,'financialHistory','[]'::jsonb,'suppliers','[]'::jsonb,'purchaseOrders','[]'::jsonb,
  'stockMovements','[]'::jsonb,'sportRequests','[]'::jsonb,'polls','[]'::jsonb,'agenda','[]'::jsonb,'posMachineProducts','[]'::jsonb,'pagbankTerminals','[]'::jsonb,'orgDocs','[]'::jsonb)
from x
$$;

create or replace function public.loja_cupom(p_codigo text) returns jsonb language sql stable security definer set search_path='' as
$$ select metralha_private.campos(c, array['id','code','type','value','uses','active','maxUses','minValue','unlimited','validUntil','discountPct','onePerPerson']) || jsonb_build_object('usedBy','[]'::jsonb)
   from metralha_private.lista(metralha_private.dados()->'coupons') c where upper(c->>'code')=upper(btrim(p_codigo)) limit 1 $$;

create or replace function public.loja_carteirinha(p_codigo text) returns jsonb language sql stable security definer set search_path='' as
$$ select metralha_private.campos(m, array['id','cardCode','socio','status','cardRevoked','validUntil','plan','planId']) || jsonb_build_object('name', metralha_private.nome_curto(m->>'name'))
   from metralha_private.lista(metralha_private.dados()->'members') m where coalesce(m->>'cardCode','')<>'' and upper(m->>'cardCode')=upper(btrim(p_codigo)) limit 1 $$;

create or replace function metralha_private.pedido_minimo(o jsonb) returns jsonb language sql immutable set search_path='' as
$$ select metralha_private.campos(o, array['id','code','status','reason','payment','total','subtotal','discount','items','createdAt','date','reserved','awaitingCredit','channel'])
  || jsonb_build_object('buyer', metralha_private.nome_curto(coalesce(o->>'buyer',o->>'customer')),
     'installments', (select jsonb_agg(metralha_private.campos(i, array['n','amount','due','status','paidAt']) || jsonb_build_object('partials', coalesce((select jsonb_agg(metralha_private.campos(q, array['amount','at'])) from metralha_private.lista(i->'partials') q),'[]'::jsonb))) from metralha_private.lista(o->'installments') i),
     'partials', coalesce((select jsonb_agg(metralha_private.campos(q, array['amount','at'])) from metralha_private.lista(o->'partials') q),'[]'::jsonb)) $$;

create or replace function public.loja_ingresso(p_codigo text) returns jsonb language sql stable security definer set search_path='' as
$$ select jsonb_build_object('events', jsonb_build_array(jsonb_build_object('id',e->'id','event', metralha_private.evento_publico(e),
     'orders', jsonb_build_array(metralha_private.pedido_minimo(o) || jsonb_build_object('tickets', jsonb_build_array(t - 'cpf' - 'email' - 'phone'))))))
   from metralha_private.lista(metralha_private.dados()->'events') e, metralha_private.lista(e->'orders') o, metralha_private.lista(o->'tickets') t
   where upper(t->>'code')=upper(btrim(p_codigo)) limit 1 $$;

create or replace function public.loja_parcela(p_chave text) returns jsonb language sql stable security definer set search_path='' as
$$ with k as (select split_part(p_chave,'.',1) ev, split_part(p_chave,'.',2) ord, split_part(p_chave,'.',3) n), x as (select metralha_private.dados() d)
   select case when k.ev='shop' then
     (select jsonb_build_object('orders', jsonb_build_array(metralha_private.pedido_minimo(o))) from metralha_private.lista(x.d->'orders') o where o->>'id'=k.ord and exists(select 1 from metralha_private.lista(o->'installments') i where i->>'n'=k.n) limit 1)
   else
     (select jsonb_build_object('events', jsonb_build_array(jsonb_build_object('id',e->'id','event',metralha_private.evento_publico(e),'orders',jsonb_build_array(metralha_private.pedido_minimo(o)||'{"tickets":[]}'::jsonb))))
      from metralha_private.lista(x.d->'events') e, metralha_private.lista(e->'orders') o where e->>'id'=k.ev and o->>'id'=k.ord and exists(select 1 from metralha_private.lista(o->'installments') i where i->>'n'=k.n) limit 1)
   end from k, x $$;

create or replace function public.loja_link(p_codigo text) returns jsonb language sql stable security definer set search_path='' as
$$ select jsonb_build_object('paymentLinks', jsonb_build_array(metralha_private.campos(l, array['id','code','title','amount','due','status','demoPayment'])
     || jsonb_build_object('payerName', metralha_private.nome_curto(l->>'payerName'), 'partials', coalesce((select jsonb_agg(metralha_private.campos(q, array['amount','at'])) from metralha_private.lista(l->'partials') q),'[]'::jsonb))))
   from metralha_private.lista(metralha_private.dados()->'paymentLinks') l where upper(l->>'code')=upper(btrim(p_codigo)) limit 1 $$;

-- Portaria: só com o link secreto da equipe (evento.token) ativo.
create or replace function public.loja_portaria(p_chave text) returns jsonb language sql stable security definer set search_path='' as
$$ select jsonb_build_object('events', jsonb_build_array(jsonb_build_object('id',e->'id','replace', metralha_private.evento_publico(e)
     || jsonb_build_object('doorStaff', jsonb_build_array(s - 'whatsapp'), 'orders', coalesce((select jsonb_agg(metralha_private.pedido_minimo(o) || jsonb_build_object('buyer',o->'buyer','tickets',coalesce(o->'tickets','[]'::jsonb))) from metralha_private.lista(e->'orders') o),'[]'::jsonb)))))
   from metralha_private.lista(metralha_private.dados()->'events') e, metralha_private.lista(e->'doorStaff') s
   where e->>'id'=split_part(p_chave,'.',1) and coalesce(s->>'token','')<>'' and s->>'token'=split_part(p_chave,'.',2)
     and coalesce(s->>'status','')<>'Revogado' and coalesce(s->>'active','true')<>'false'
     and (coalesce(s->>'expiresAt','')='' or (s->>'expiresAt')::timestamptz > now()) limit 1 $$;

create table if not exists public.loja_sessoes (token_hash text primary key, member_id text not null, expira timestamptz not null);
create table if not exists public.loja_tentativas (ident text not null, quando timestamptz not null default now());
alter table public.loja_sessoes enable row level security;
alter table public.loja_tentativas enable row level security;
revoke all on public.loja_sessoes, public.loja_tentativas from anon, authenticated;

create or replace function metralha_private.conta_do_socio(p_id text) returns jsonb language sql stable security definer set search_path='' as
$$
with x as (select metralha_private.dados() d),
m as (select m, lower(btrim(coalesce(m->>'email',''))) email, metralha_private.dig(m->>'cpf') cpf, right(metralha_private.dig(m->>'phone'),11) fone from x, metralha_private.lista(d->'members') m where m->>'id'=p_id limit 1),
ped as (select o from x, m, metralha_private.lista(d->'orders') o where (m.email<>'' and lower(btrim(o->>'email'))=m.email) or (m.cpf<>'' and metralha_private.dig(o->>'cpf')=m.cpf) or (length(m.fone)>=10 and right(metralha_private.dig(o->>'whatsapp'),11)=m.fone)),
ev as (select e, jsonb_agg(metralha_private.sem(o)) os from x, m, metralha_private.lista(d->'events') e, metralha_private.lista(e->'orders') o
   where (m.email<>'' and lower(btrim(o->>'email'))=m.email) or (m.cpf<>'' and metralha_private.dig(o->>'cpf')=m.cpf) or (length(m.fone)>=10 and right(metralha_private.dig(o->>'phone'),11)=m.fone)
      or (m.cpf<>'' and exists(select 1 from metralha_private.lista(o->'tickets') t where metralha_private.dig(t->>'cpf')=m.cpf)) group by e),
vg as (select t, jsonb_agg(metralha_private.sem(r)) rs from x, m, metralha_private.lista(d->'trips') t, metralha_private.lista(t->'registrations') r
   where (m.email<>'' and lower(btrim(r->>'email'))=m.email) or (m.cpf<>'' and metralha_private.dig(r->>'cpf')=m.cpf) or (length(m.fone)>=10 and right(metralha_private.dig(coalesce(r->>'whatsapp',r->>'phone')),11)=m.fone) group by t)
select jsonb_build_object(
  'members', jsonb_build_array(metralha_private.sem(m.m)),
  'orders', coalesce((select jsonb_agg(metralha_private.sem(o)) from ped),'[]'::jsonb),
  'events', coalesce((select jsonb_agg(jsonb_build_object('id',e->'id','event',metralha_private.evento_publico(e),'orders',os)) from ev),'[]'::jsonb),
  'trips', coalesce((select jsonb_agg(jsonb_build_object('id',t->'id','trip',metralha_private.viagem_publica(t),'registrations',rs)) from vg),'[]'::jsonb),
  'partners', coalesce((select jsonb_agg(p) from x, metralha_private.lista(d->'partners') p where coalesce(p->>'active','true')<>'false' and coalesce(p->>'showOnStore','true')<>'false'),'[]'::jsonb))
from m
$$;

create or replace function public.loja_entrar(p_ident text, p_fone text) returns jsonb language plpgsql security definer set search_path='' as
$$
declare v_ident text := lower(btrim(coalesce(p_ident,''))); v_fone text := right(metralha_private.dig(p_fone),8); v_id text; v_token text;
begin
  if v_ident='' or length(v_fone)<8 then return jsonb_build_object('error','dados'); end if;
  delete from public.loja_tentativas where quando < now() - interval '1 day';
  if (select count(*) from public.loja_tentativas where ident=v_ident and quando > now() - interval '1 hour') >= 8 then return jsonb_build_object('error','limite'); end if;
  insert into public.loja_tentativas(ident) values (v_ident);
  select m->>'id' into v_id from metralha_private.lista(metralha_private.dados()->'members') m
   where (lower(btrim(m->>'email'))=v_ident or lower(m->>'cardCode')=v_ident) and right(metralha_private.dig(m->>'phone'),8)=v_fone and coalesce(m->>'status','')<>'Recusado' limit 1;
  if v_id is null then return jsonb_build_object('error','naoencontrado'); end if;
  delete from public.loja_tentativas where ident=v_ident;
  delete from public.loja_sessoes where expira < now();
  v_token := replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  insert into public.loja_sessoes values (encode(sha256(convert_to(v_token,'UTF8')),'hex'), v_id, now() + interval '30 days');
  return metralha_private.conta_do_socio(v_id) || jsonb_build_object('token', v_token);
end $$;

create or replace function public.loja_conta(p_token text) returns jsonb language sql stable security definer set search_path='' as
$$ select metralha_private.conta_do_socio(s.member_id) from public.loja_sessoes s where s.token_hash=encode(sha256(convert_to(coalesce(p_token,''),'UTF8')),'hex') and s.expira>now() $$;
create or replace function public.loja_sair(p_token text) returns void language sql security definer set search_path='' as
$$ delete from public.loja_sessoes where token_hash=encode(sha256(convert_to(coalesce(p_token,''),'UTF8')),'hex') $$;

revoke all on all functions in schema metralha_private from anon;
revoke execute on function metralha_private.dados(), metralha_private.conta_do_socio(text) from public, anon, authenticated;
revoke execute on function public.loja_catalogo(), public.loja_cupom(text), public.loja_carteirinha(text), public.loja_ingresso(text), public.loja_parcela(text), public.loja_link(text), public.loja_portaria(text), public.loja_entrar(text,text), public.loja_conta(text), public.loja_sair(text) from public;
grant execute on function public.loja_catalogo(), public.loja_cupom(text), public.loja_carteirinha(text), public.loja_ingresso(text), public.loja_parcela(text), public.loja_link(text), public.loja_portaria(text), public.loja_entrar(text,text), public.loja_conta(text), public.loja_sair(text) to anon, authenticated;
