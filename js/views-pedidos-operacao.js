import {esc,renderQrSvg} from './store.js';
import {badge,statusBadge,kpi,filterChips,fmtDate,emptyState,downloadCsvRows,copyText,printDocument,confirmDialog} from './ui.js';
import {pickedQty,readyQty,remainingQty,isMadeToOrder,pickupAvailable,pickupStatus,orderBalance,orderStage,setLineReady,deliverOrder,orderLog} from './shop-core.js';

let query='',filter='Em aberto',productionQuery='';
export function focusPickup(code){query=String(code);filter='Todos';}
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function matchesOrder(o,q){
 q=norm(q).replace(/^metralha-retirada:/,'').replace(/^#/,'');
 return !q||norm([o.code,o.buyer,o.customer,o.whatsapp,o.phone,o.items,...(o.lineItems||[]).map(li=>li.name)].join(' ')).includes(q)||
 (/^\d{4,}$/.test(q)&&String(o.whatsapp||o.phone||'').replace(/\D/g,'').includes(q));
}
export function renderPickup(ctx){
 const {state,persist,rerender,toast}=ctx;
 const all=state.orders.filter(o=>o.status==='Aprovado'),st=o=>pickupStatus(o);
 const group=(o,f)=>f==='Todos'||(f==='Em aberto'?st(o)!=='Concluído':f==='Pronto'?o.lineItems?.some(li=>pickupAvailable(state,o,li)>0):st(o)===f);
 const list=all.filter(o=>group(o,filter)&&matchesOrder(o,query));
 return {html:`<div class="grid-4" style="margin-bottom:16px;">${kpi('A retirar',all.filter(o=>st(o)!=='Concluído').length)}${kpi('Liberados',all.filter(o=>group(o,'Pronto')).length,'Com itens prontos e quitados','success')}${kpi('Retirada parcial',all.filter(o=>st(o)==='Parcial').length)}${kpi('Concluídos',all.filter(o=>st(o)==='Concluído').length)}</div>
 <div class="card"><div class="card-header"><div><div class="card-title">Balcão de retirada</div><div class="card-subtitle">Confirme o comprador e as unidades antes de entregar.</div></div><button class="btn btn-secondary btn-sm" id="pkStock">Estoque</button></div>
 <form id="pkSearch" class="order-tools"><input class="input" id="pkQ" placeholder="Código, nome, WhatsApp ou QR lido" value="${esc(query)}"/><button class="btn btn-primary btn-sm">Buscar</button><button type="button" class="btn btn-secondary btn-sm" id="pkClear">Limpar</button></form>
 ${filterChips(['Em aberto','Pronto','Pendente','Parcial','Concluído','Todos'].map(id=>({id,label:id,count:all.filter(o=>group(o,id)).length})),filter)}
 <p class="text-dim" style="font-size:12px;margin:10px 0;">${esc(state.storeConfig.pickupInstructions||'')}</p>
 <div class="stack-16">${list.map(o=>{const can=o.lineItems?.some(li=>pickupAvailable(state,o,li)>0);return `<div class="pick-card" data-pick-card="${esc(o.id)}"><div class="order-tools"><div style="flex:1"><strong>${esc(o.buyer||o.customer)}</strong><div class="text-dim">#${esc(o.code)} • ${esc(o.whatsapp||o.phone||'')}</div></div>${statusBadge(st(o))} ${badge(orderStage(state,o),can?'success':'warn')}<button class="btn btn-secondary btn-xs" data-qr="${esc(o.id)}">Código / QR</button></div>
 ${(o.lineItems||[]).map((li,i)=>`<div class="order-line"><div><strong>${esc(li.name)}</strong><div class="text-dim">Retiradas ${pickedQty(li)}/${li.qty} • Prontas para retirar: ${pickupAvailable(state,o,li)}${li.pickedBy?' • Última retirada: '+esc(li.pickedBy):''}</div></div>${pickupAvailable(state,o,li)>0?`<label>Entregar agora<input type="number" class="input" data-qty="${i}" min="0" max="${pickupAvailable(state,o,li)}" step="1" value="0" inputmode="numeric"/></label>`:''}</div>`).join('')}
 ${can?`<div class="order-tools"><input class="input" data-recipient placeholder="Nome de quem retira" value="${esc(o.pickedUpByOther?o.otherPersonName||'':o.buyer||o.customer||'')}"/><button class="btn btn-secondary btn-sm" data-fill>Selecionar prontas</button><button class="btn btn-success btn-sm" data-deliver>Confirmar retirada</button></div>`:''}
 ${orderBalance(o)>0?'<p class="text-warning">Retirada bloqueada até a quitação.</p>':''}
 ${(o.pickupLog||[]).length?`<details><summary>Histórico de retiradas</summary>${o.pickupLog.map(l=>`<div class="text-dim">${fmtDate(l.at,true)} • ${esc(l.text)}</div>`).join('')}</details>`:''}</div>`;}).join('')||emptyState('📦','Nenhuma retirada neste filtro','Altere os filtros ou consulte os pedidos.')}</div></div>`,
 bind(root){
 root.querySelector('#pkStock').onclick=()=>ctx.navigate('lojinha','estoque');
 root.querySelector('#pkSearch').onsubmit=e=>{e.preventDefault();query=root.querySelector('#pkQ').value;filter='Todos';rerender();};
 root.querySelector('#pkClear').onclick=()=>{query='';filter='Em aberto';rerender();};
 root.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;rerender();});
 root.querySelectorAll('[data-pick-card]').forEach(card=>{const o=all.find(o=>o.id===card.dataset.pickCard);card.querySelector('[data-qr]').onclick=()=>{
 const code='METRALHA-RETIRADA:'+o.code;
 ctx.openModal('Código de retirada',`<div style="text-align:center"><h3>#${esc(o.code)}</h3><p>${esc(o.buyer||o.customer)}</p><div style="display:inline-block;background:white;padding:12px;border-radius:8px">${renderQrSvg(code,180)}</div><p class="text-dim">Use o código no balcão. A retirada depende de conferência.</p></div><div class="modal-footer"><button class="btn btn-secondary" id="pkCopy">Copiar código</button><button class="btn btn-primary" id="pkPrint">Imprimir</button></div>`,m=>{m.querySelector('#pkCopy').onclick=()=>copyText(code,toast);m.querySelector('#pkPrint').onclick=()=>printDocument('Retirada #'+o.code,`<h2>${esc(o.buyer||o.customer)}</h2><p>#${esc(o.code)}</p>${renderQrSvg(code,180)}`);});};
 card.querySelector('[data-fill]')?.addEventListener('click',()=>card.querySelectorAll('[data-qty]').forEach(i=>i.value=i.max));
 card.querySelector('[data-deliver]')?.addEventListener('click',()=>{const qty={};card.querySelectorAll('[data-qty]').forEach(i=>qty[i.dataset.qty]=i.value);const recipient=card.querySelector('[data-recipient]').value.trim();const total=Object.values(qty).reduce((s,n)=>s+Number(n||0),0);if(!total||!recipient){toast('Informe as unidades e quem está retirando.');return;}confirmDialog(ctx.openModal,ctx.closeModal,'Confirmar retirada',`Registrar ${total} unidade(s) para ${recipient}? Confira a entrega física.`,()=>{try{deliverOrder(state,o,qty,recipient);persist();toast('Retirada registrada.');rerender();}catch(e){toast(e.message);}},'Confirmar entrega',false);});});
 }};
}

export function renderProduction(ctx){
 const {state,persist,rerender,toast}=ctx;
 const rows=[];for(const o of state.orders.filter(o=>o.status==='Aprovado'))for(const [i,li] of (o.lineItems||[]).entries())if(isMadeToOrder(state,li)&&remainingQty(li)>0)rows.push({o,li,i,p:state.products.find(p=>p.id===li.productId)});
 const filtered=rows.filter(r=>matchesOrder(r.o,productionQuery)||norm([r.p?.collection,r.p?.name,r.li.color,r.li.option].join(' ')).includes(norm(productionQuery)));
 const groups=new Map();for(const r of filtered){const {o,li,p}=r,k=JSON.stringify([li.productId||li.name,li.option,li.color]);const g=groups.get(k)||{name:p?.name||li.name,option:li.option||'Único',color:li.color||'—',supplier:state.suppliers?.find(s=>s.id===p?.supplierId)?.name||'—',due:0,ready:0,rows:[]};g.due+=Math.max(0,li.qty-readyQty(state,o,li));g.ready+=readyQty(state,o,li)-pickedQty(li);g.rows.push(r);groups.set(k,g);}
 const list=[...groups.values()].sort((a,b)=>a.name.localeCompare(b.name));
 return {html:`<div class="grid-3" style="margin-bottom:16px;">${kpi('Unidades a produzir',list.reduce((s,g)=>s+g.due,0))}${kpi('Prontas a entregar',list.reduce((s,g)=>s+g.ready,0))}${kpi('Variantes',list.length)}</div><div class="card"><div class="card-header"><div><div class="card-title">Encomendas e produção</div><div class="card-subtitle">Pedidos aprovados sob encomenda, agrupados por produto, tamanho e cor.</div></div><button class="btn btn-secondary btn-sm" id="prodCsv">Exportar produção</button></div><form id="prodSearch" class="order-tools"><input class="input" id="prodQ" placeholder="Produto, coleção, comprador ou código" value="${esc(productionQuery)}"/><button class="btn btn-primary btn-sm">Buscar</button></form><div class="stack-16">${list.map(g=>`<div class="pick-card"><div class="order-tools"><div style="flex:1"><strong>${esc(g.name)}</strong><div class="text-dim">${esc(g.option)} • ${esc(g.color)} • Fornecedor: ${esc(g.supplier)}</div></div>${badge(g.due+' a produzir','warn')} ${badge(g.ready+' prontas','success')}</div>${g.rows.map(({o,li,i})=>`<div class="order-line"><div><strong>#${esc(o.code)} • ${esc(o.buyer||o.customer)}</strong><div class="text-dim">${li.qty} solicitadas • ${pickedQty(li)} retiradas • ${li.productionStarted?'Em acompanhamento':'A preparar'}</div></div><label>Total pronto<input class="input" type="number" min="${pickedQty(li)}" max="${li.qty}" value="${readyQty(state,o,li)}" step="1" data-ready="${esc(o.id)}|${i}"/></label><button class="btn btn-secondary btn-sm" data-save-ready="${esc(o.id)}|${i}">Salvar</button></div>`).join('')}</div>`).join('')||emptyState('📦','Nenhuma encomenda em aberto','Pedidos de produtos sob encomenda aparecerão aqui.')}</div></div>`,
 bind(root){root.querySelector('#prodSearch').onsubmit=e=>{e.preventDefault();productionQuery=root.querySelector('#prodQ').value;rerender();};root.querySelector('#prodCsv').onclick=()=>downloadCsvRows('encomendas-metralha.csv',['Produto','Opção','Cor','Fornecedor','A produzir','Prontas'],list.map(g=>[g.name,g.option,g.color,g.supplier,g.due,g.ready]));root.querySelectorAll('[data-save-ready]').forEach(b=>b.onclick=()=>{const r=rows.find(r=>r.o.id+'|'+r.i===b.dataset.saveReady);const input=b.parentElement.querySelector('[data-ready]');try{setLineReady(state,r.o,r.li,input.value);persist();toast('Produção atualizada.');rerender();}catch(e){toast(e.message);}});}
 };
}
