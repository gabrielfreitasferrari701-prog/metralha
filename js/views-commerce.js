import { bindLiveSearch } from './ui.js';
import {esc,fmtBRL} from './store.js';
import {kpi,downloadCsvRows,todayIso,fmtDate} from './ui.js';
const cents=v=>Math.round(Number(v||0)*100);
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function commerceSummary(state,month=''){
 const orders=(state.orders||[]).filter(o=>(!month||String(o.createdAt||'').startsWith(month))&&o.status==='Aprovado');
 const products=new Map(),customers=new Map();let total=0,unknown=0;
 for(const o of orders){
  total+=cents(o.total);
  const lines=(o.lineItems||[]).filter(l=>Number.isSafeInteger(Number(l.qty))&&Number(l.qty)>0);
  const gross=lines.reduce((s,l)=>s+Math.max(0,cents(l.unit)*Number(l.qty)),0);let assigned=0;
  for(const [i,l] of lines.entries()){
   const id=l.productId||l.name, p=state.products?.find(x=>x.id===id), qty=Number(l.qty);
   const amount=gross>0&&i===lines.length-1?cents(o.total)-assigned:gross>0?Math.floor(cents(o.total)*Math.max(0,cents(l.unit)*qty)/gross):0;assigned+=amount;
   const row=products.get(id)||{id,name:p?.name||l.name||'Produto',collection:p?.collection||'—',qty:0,amount:0,knownCost:0,unknown:0,orders:new Set()};
   row.qty+=qty;row.amount+=amount;row.orders.add(o.id);
   // Use only captured cost from the sale line, never the current catalog cost.
   const c=l.unitCost;if(c===null||c===undefined||c===''||!Number.isFinite(Number(c))||Number(c)<0){row.unknown+=qty;unknown+=qty;}else row.knownCost+=cents(c)*qty;
   products.set(id,row);
  }
  const email=norm(o.email),phone=String(o.whatsapp||o.phone||'').replace(/\D/g,'');
  const key=email?'email:'+email:phone.length>=10?'phone:'+phone:'order:'+o.id;
  const c=customers.get(key)||{key,name:o.buyer||o.customer||'Comprador',email,phone,orders:[],amount:0,last:''};
  c.amount+=cents(o.total);c.orders.push(o);if(String(o.createdAt||'')>c.last)c.last=String(o.createdAt);customers.set(key,c);
 }
 return {total,orders:orders.length,unknown,unallocated:total-[...products.values()].reduce((s,p)=>s+p.amount,0),products:[...products.values()].sort((a,b)=>b.amount-a.amount),customers:[...customers.values()].sort((a,b)=>b.amount-a.amount)};
}
let month='',query='',mode='products',page=0;
export function renderCommerce(ctx){
 const {state,rerender,openModal}=ctx,m=month||todayIso().slice(0,7),d=commerceSummary(state,m),data=mode==='products'?d.products:d.customers;
 const filtered=data.filter(r=>norm([r.name,r.collection,r.email,r.phone].join(' ')).includes(norm(query)));const last=Math.max(0,Math.ceil(filtered.length/15)-1);page=Math.min(last,page);
 const pageRows=filtered.slice(page*15,page*15+15);
 const brl=c=>fmtBRL(c/100);
 const freight=(state.purchaseOrders||[]).filter(p=>p.status!=='Cancelado'&&String(p.completedDate||p.date||'').startsWith(m)).reduce((s,p)=>s+cents(p.freightCost),0),gross=d.products.reduce((s,r)=>s+(r.unknown?0:r.amount-r.knownCost),0);
 return {html:`<div class="grid-4">${kpi('Vendas aprovadas',brl(d.total),'Valor dos pedidos, não caixa')}${kpi('Pedidos',d.orders)}${kpi('Identificações de compradores',d.customers.length,'Email, telefone ou pedido')}${kpi('Unidades sem custo histórico',d.unknown,'Margem não calculada quando falta custo')}</div>
 <section class="card" style="margin-top:14px"><div class="card-header"><div class="card-title">Desempenho comercial</div><button class="btn btn-secondary btn-sm" id="comCsv">Exportar seleção</button></div>
 <div class="order-tools"><button class="btn ${mode==='products'?'btn-primary':'btn-secondary'}" data-commerce-mode="products">Produtos</button><button class="btn ${mode==='customers'?'btn-primary':'btn-secondary'}" data-commerce-mode="customers">Compradores</button><input type="month" class="input" id="comMonth" aria-label="Mês de referência" value="${esc(m)}"><input class="input" id="comQuery" placeholder="Buscar" aria-label="Buscar na análise" value="${esc(query)}"></div>
 <p class="text-dim">${mode==='products'?'Descontos distribuídos proporcionalmente entre os produtos. Margem sobre custo histórico, antes de taxas e despesas. Pedidos estornados não entram.':'Agrupamento por e-mail ou telefone informado. Sem identificador, mantém pedido separado. Não altera cadastros nem pagamentos.'}${d.unallocated?' Valor sem item detalhado: '+brl(d.unallocated)+'.':''}${mode==='products'&&freight?' Frete de compras do mês: '+brl(freight)+'. Margem bruta dos itens com custo, menos o frete: '+brl(gross-freight)+'.':''}</p>
 <div class="stack-16">${pageRows.map((r,i)=>mode==='products'?`<article class="pick-card"><strong>${esc(r.name)}</strong><div class="text-dim">${esc(r.collection)} · ${r.qty} un. · ${r.orders.size} pedido(s)</div><div class="order-tools"><strong>${brl(r.amount)}</strong><span>${r.unknown?'Custo incompleto ('+r.unknown+' un.)':'Margem bruta estimada '+brl(r.amount-r.knownCost)}</span></div></article>`:`<article class="pick-card"><strong>${esc(r.name)}</strong><div class="text-dim">${r.orders.length} pedido(s) · ${brl(r.amount)} · ${r.last?fmtDate(r.last):'Sem data'}</div><button class="btn btn-secondary btn-sm" data-commerce-detail="${i}">Ver histórico</button></article>`).join('')||'<p class="text-dim">Nenhum resultado neste período.</p>'}</div>
 <div class="order-tools" style="margin-top:14px"><button class="btn btn-secondary btn-sm" id="comPrev" ${page===0?'disabled':''}>Anterior</button><span>${filtered.length} resultado(s) · página ${page+1} de ${last+1}</span><button class="btn btn-secondary btn-sm" id="comNext" ${page===last?'disabled':''}>Próxima</button></div></section>`,
 bind(root){root.querySelector('#comMonth').onchange=e=>{month=e.target.value;page=0;rerender();};bindLiveSearch(root.querySelector('#comQuery'),value=>{query=value;page=0;},rerender);root.querySelectorAll('[data-commerce-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.commerceMode;page=0;rerender();});root.querySelector('#comPrev').onclick=()=>{page--;rerender();};root.querySelector('#comNext').onclick=()=>{page++;rerender();};root.querySelectorAll('[data-commerce-detail]').forEach(b=>b.onclick=()=>{const r=pageRows[Number(b.dataset.commerceDetail)];openModal('Histórico de '+esc(r.name),r.orders.map(o=>`<div class="order-line"><div><strong>#${esc(o.code||o.id)}</strong><div class="text-dim">${fmtDate(o.createdAt)} · ${esc(o.items||'')}</div></div><strong>${fmtBRL(o.total)}</strong></div>`).join(''));});root.querySelector('#comCsv').onclick=()=>mode==='products'?downloadCsvRows('produtos-'+m+'.csv',['Produto','Coleção','Unidades','Vendas aprovadas','Custo conhecido','Unidades sem custo'],filtered.map(r=>[r.name,r.collection,r.qty,r.amount/100,r.knownCost/100,r.unknown])):downloadCsvRows('compradores-'+m+'.csv',['Comprador','Pedidos','Vendas aprovadas','Último pedido'],filtered.map(r=>[r.name,r.orders.length,r.amount/100,r.last]));}};
}
