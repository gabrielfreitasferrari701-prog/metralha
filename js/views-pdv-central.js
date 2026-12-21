// Telas da tesouraria no Caixa e maquininha: painel dos cobradores, central de cobranças e banco simulado.
import {fmtBRL,esc} from './store.js';
import {kpi,badge,emptyState,fmtDate,downloadCsvRows,printDocument,todayIso} from './ui.js';
import {visibleEvents} from './members-core.js';
import {pdvChargeOpen,pdvActor} from './pdv-core.js';
import {BANK_SCENARIOS,ISSUE_INFO,analyzeBank,simulateBankEvent,processBankFeed} from './bank-sim.js';
import {collectorReport,chargeRows,chargeTotals,filterChargeRows,pdvPoints,pdvCollectors,PAY_GROUPS,localDay} from './pdv-reports.js';

const FILTER_KEY='metralha_pdv_central_v1';
const blankFilters=()=>({q:'',status:'Todas',collector:'',pay:'',eventId:'',point:'',from:'',to:''});
function loadFilters(){try{return {...blankFilters(),...JSON.parse(localStorage.getItem(FILTER_KEY)||'{}')};}catch{return blankFilters();}}
let filters=loadFilters(),collectorOpen='',chargeLimit=50,historyLimit=30,bankFilter='Todas',bankLimit=50,bankDraft={scenario:'correto',chargeId:'',payer:'',amount:'',originalId:''};
function saveFilters(){try{localStorage.setItem(FILTER_KEY,JSON.stringify(filters));}catch{/* filtros continuam na sessão */}}
const sevKind=s=>s==='danger'?'danger':s==='warning'?'warning':s==='info'?'info':'success';
const issueBadges=list=>list.map(i=>badge(i.label,sevKind(i.severity))).join(' ');
const statusKind=s=>s==='Aprovado'?'success':['Aguardando','Processando','Em análise'].includes(s)?'warning':s==='Expirado'?'neutral':'danger';

export function applyNext(ctx,next){
 const previous={...ctx.state};Object.assign(ctx.state,next);
 if(ctx.persist()===false){Object.assign(ctx.state,previous);throw Error('Não foi possível salvar. Nada foi alterado.');}
}
function filterLabel(state){
 const ev=filters.eventId&&(state.events||[]).find(e=>e.id===filters.eventId),who=filters.collector&&pdvCollectors(state).find(c=>c.id===filters.collector);
 return ['Período: '+(filters.from||filters.to?(filters.from?fmtDate(filters.from):'início')+' a '+(filters.to?fmtDate(filters.to):'hoje'):'todo o histórico'),'Evento: '+(ev?.name||'todos'),'Ponto: '+(filters.point||'todos'),'Cobrador: '+(who?.name||'todos')].join(' · ');
}
function filtersHtml(state,{status=false,search=false}={}){
 const events=visibleEvents(state).filter(e=>!e.cancelled||(state.pdvCharges||[]).some(c=>c.eventId===e.id));
 return `<div class="pdvc-filters">${search?`<input class="input pdvc-q" data-pf="q" value="${esc(filters.q)}" placeholder="Referência, cliente, pagador ou cobrador" aria-label="Buscar cobranças"/>`:''}
 ${status?`<select class="select" data-pf="status" aria-label="Situação">${['Todas','Abertas','Divergentes','A conferir','Conciliado','Aprovado','Recusado','Cancelado','Expirado'].map(s=>`<option ${filters.status===s?'selected':''}>${s}</option>`).join('')}</select>`:''}
 <select class="select" data-pf="collector" aria-label="Cobrador"><option value="">Cobrador: todos</option>${pdvCollectors(state).map(c=>`<option value="${esc(c.id)}" ${filters.collector===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select>
 ${status?`<select class="select" data-pf="pay" aria-label="Forma de pagamento"><option value="">Pagamento: todos</option>${PAY_GROUPS.map(([k])=>`<option ${filters.pay===k?'selected':''}>${k}</option>`).join('')}</select>`:''}
 <select class="select" data-pf="eventId" aria-label="Evento"><option value="">Evento: todos</option>${events.map(e=>`<option value="${esc(e.id)}" ${filters.eventId===e.id?'selected':''}>${esc(e.name)}</option>`).join('')}</select>
 <select class="select" data-pf="point" aria-label="Ponto de venda"><option value="">Ponto: todos</option>${pdvPoints(state).map(p=>`<option ${filters.point===p?'selected':''}>${esc(p)}</option>`).join('')}</select>
 <label class="pdvc-date"><span>De</span><input class="input" type="date" data-pf="from" value="${esc(filters.from)}"/></label><label class="pdvc-date"><span>Até</span><input class="input" type="date" data-pf="to" value="${esc(filters.to)}"/></label>
 <button class="btn btn-ghost btn-sm" type="button" data-pf-clear>Limpar filtros</button></div>`;
}
function bindFilters(root,ctx){
 root.querySelectorAll('[data-pf]').forEach(el=>{const apply=()=>{filters[el.dataset.pf]=el.value;chargeLimit=50;historyLimit=30;saveFilters();ctx.rerender();};
  if(el.dataset.pf==='q'){el.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();apply();}});el.addEventListener('change',apply);}else el.addEventListener('change',apply);});
 root.querySelector('[data-pf-clear]')?.addEventListener('click',()=>{filters=blankFilters();saveFilters();collectorOpen='';ctx.rerender();});
}

/* ---------------- Fase 04: painel dos cobradores ---------------- */
const COMPARE_HEAD=['Cobrador','Cobranças','Cobrado','Recebido','Pix','Débito','Crédito','Dinheiro','Taxas','Estornos','Pendentes','Recusadas','Canceladas','Não conciliado','Dif. fechamento','Turnos','Pontos'];
const compareRow=p=>[p.name,p.chargeCount,p.charged,p.received,p.byPay.Pix,p.byPay['Débito'],p.byPay['Crédito'],p.byPay.Dinheiro,p.fee,p.refunded,p.pendingCount,p.refused,p.cancelled,p.unreconciled,p.closingDiff,p.shifts,p.points.join(', ')];
export function viewCollectors(ctx,{embedded=false}={}){
 const {state,rerender}=ctx,report=collectorReport(state,filters),t=report.totals;
 const focus=report.list.find(p=>p.id===(collectorOpen||filters.collector));
 const money=v=>fmtBRL(v);
 const compare=report.list.length?`<div class="table-wrap pdvc-desktop"><table class="data-table pdvc-compare"><thead><tr>${COMPARE_HEAD.slice(0,16).map(h=>`<th>${h}</th>`).join('')}<th></th></tr></thead><tbody>${report.list.map(p=>`<tr class="${p.divergences||p.closingDiff?'pdvc-alert':''}"><td><strong>${esc(p.name)}</strong>${p.openShifts?'<div>'+badge('Turno aberto','success')+'</div>':''}</td><td>${p.chargeCount}</td><td>${money(p.charged)}</td><td><b>${money(p.received)}</b></td><td>${money(p.byPay.Pix)}</td><td>${money(p.byPay['Débito'])}</td><td>${money(p.byPay['Crédito'])}</td><td>${money(p.byPay.Dinheiro)}</td><td>${money(p.fee)}</td><td>${money(p.refunded)}</td><td>${p.pendingCount}</td><td>${p.refused}</td><td>${p.cancelled}</td><td class="${p.unreconciled?'text-warning':''}">${money(p.unreconciled)}</td><td class="${p.closingDiff?'text-danger':''}">${money(p.closingDiff)}</td><td>${p.shifts}</td><td><button class="btn btn-secondary btn-sm" type="button" data-collector-open="${esc(p.id)}">Abrir painel</button></td></tr>`).join('')}</tbody></table></div>
 <div class="pdvc-cards pdvc-mobile">${report.list.map(p=>`<div class="pdvc-card ${p.divergences||p.closingDiff?'pdvc-alert':''}"><div class="pdvc-card-head"><strong>${esc(p.name)}</strong>${p.openShifts?badge('Turno aberto','success'):''}</div><div class="pdvc-mini"><span>Cobrado<b>${money(p.charged)}</b></span><span>Recebido<b>${money(p.received)}</b></span><span>Pendentes<b>${p.pendingCount}</b></span><span>Não conciliado<b>${money(p.unreconciled)}</b></span></div><button class="btn btn-secondary" type="button" data-collector-open="${esc(p.id)}">Abrir painel</button></div>`).join('')}</div>`:emptyState('🧾','Nenhuma operação neste filtro','As cobranças, vendas e turnos de cada cobrador aparecem aqui.');
 return {html:`${embedded?'':filtersHtml(state)}
 ${embedded?'':`<div class="grid-4 pdvc-kpis">${kpi('Total cobrado',money(t.charged),t.chargeCount+' cobrança(s) e vendas')}${kpi('Recebido líquido',money(t.received),'Após taxas e estornos','success')}${kpi('Pendente',money(t.pendingAmount),'Cobranças em aberto','warning')}${kpi('Não conciliado',money(t.unreconciled),t.divergences+' divergência(s)',t.unreconciled?'warning':'')}</div>`}
 ${focus?collectorPanelHtml(state,focus):''}
 <div class="card"><div class="card-header"><div><div class="card-title">${embedded?'Resumo por cobrador':'Comparação entre cobradores'}</div><div class="card-subtitle">${esc(filterLabel(state))}</div></div><div class="pill-btns"><button class="btn btn-secondary btn-sm" type="button" id="collCsv">CSV</button><button class="btn btn-secondary btn-sm" type="button" id="collPdf">PDF</button></div></div>${compare}</div>`,
 bind(root){
  if(!embedded)bindFilters(root,ctx);
  root.querySelectorAll('[data-collector-open]').forEach(b=>b.onclick=()=>{collectorOpen=b.dataset.collectorOpen;historyLimit=30;rerender();requestAnimationFrame(()=>document.getElementById('collectorPanel')?.scrollIntoView({block:'start'}));});
  root.querySelector('#collClose')?.addEventListener('click',()=>{collectorOpen='';if(filters.collector){filters.collector='';saveFilters();}rerender();});
  root.querySelector('#collMore')?.addEventListener('click',()=>{historyLimit+=50;rerender();});
  root.querySelector('#collCsv').onclick=()=>downloadCsvRows('cobradores-metralha-'+todayIso()+'.csv',['Atlética Metralha','Filtros',...COMPARE_HEAD],report.list.map(p=>['Atlética Metralha',filterLabel(state),...compareRow(p)]).concat([['Atlética Metralha','TOTAL','',t.chargeCount,t.charged,t.received,'','','','',t.fee,t.refunded,'','','',t.unreconciled,t.closingDiff,'','']]));
  root.querySelector('#collPdf').onclick=()=>printDocument('Atlética Metralha — Comparação entre cobradores',`<p>${esc(filterLabel(state))}</p><p>Gerado em ${new Date().toLocaleString('pt-BR',{timeZone:'America/Cuiaba'})} · dados demonstrativos</p><table><tr>${['Cobrador','Cobranças','Cobrado','Recebido','Taxas','Estornos','Pendentes','Não conciliado','Dif. fechamento','Turnos'].map(h=>`<th>${h}</th>`).join('')}</tr>${report.list.map(p=>`<tr><td>${esc(p.name)}</td><td>${p.chargeCount}</td><td>${fmtBRL(p.charged)}</td><td>${fmtBRL(p.received)}</td><td>${fmtBRL(p.fee)}</td><td>${fmtBRL(p.refunded)}</td><td>${p.pendingCount}</td><td>${fmtBRL(p.unreconciled)}</td><td>${fmtBRL(p.closingDiff)}</td><td>${p.shifts}</td></tr>`).join('')}<tr><td>TOTAL</td><td>${t.chargeCount}</td><td>${fmtBRL(t.charged)}</td><td>${fmtBRL(t.received)}</td><td>${fmtBRL(t.fee)}</td><td>${fmtBRL(t.refunded)}</td><td></td><td>${fmtBRL(t.unreconciled)}</td><td>${fmtBRL(t.closingDiff)}</td><td></td></tr></table>`);
  if(focus){
   root.querySelector('#collOneCsv').onclick=()=>downloadCsvRows('cobrador-'+focus.name.normalize('NFD').replace(/[^\w]+/g,'-').toLowerCase()+'-'+todayIso()+'.csv',['Atlética Metralha','Cobrador','Filtros','Data','Tipo','Referência','Detalhe','Valor','Situação'],focus.history.map(h=>['Atlética Metralha',focus.name,filterLabel(state),h.at,h.type,h.ref,h.detail,h.amount,h.status+(h.issues?.length?' · '+h.issues.map(i=>i.label).join(', '):'')]).concat([['Atlética Metralha',focus.name,'RESUMO','','Cobrado',focus.chargeCount+' operações','',focus.charged,''],['Atlética Metralha',focus.name,'RESUMO','','Recebido líquido','','',focus.received,''],['Atlética Metralha',focus.name,'RESUMO','','Taxas','','',focus.fee,''],['Atlética Metralha',focus.name,'RESUMO','','Estornos','','',focus.refunded,''],['Atlética Metralha',focus.name,'RESUMO','','Não conciliado','','',focus.unreconciled,''],['Atlética Metralha',focus.name,'RESUMO','','Diferenças de fechamento','','',focus.closingDiff,'']]));
   root.querySelector('#collOnePdf').onclick=()=>printDocument('Atlética Metralha — Painel do cobrador '+focus.name,collectorPdfHtml(state,focus));
  }
 }};
}
function collectorMetrics(p){return [['Total cobrado',fmtBRL(p.charged),p.chargeCount+' operação(ões)'],['Recebido líquido',fmtBRL(p.received),'Após taxas e estornos'],['Cobranças aprovadas',p.approved,p.directSales?p.directSales+' venda(s) direta(s)':''],['Pendentes',p.pendingCount,fmtBRL(p.pendingAmount)],['Recusadas',p.refused,''],['Canceladas',p.cancelled,p.expired?p.expired+' expirada(s)':''],['Taxas',fmtBRL(p.fee),''],['Estornos',fmtBRL(p.refunded),''],['Turnos',p.shifts,p.openShifts?'1 aberto':''],['Não conciliado',fmtBRL(p.unreconciled),p.divergences+' divergência(s)'],['Diferenças de fechamento',fmtBRL(p.closingDiff),p.closings+' fechamento(s)'+(p.pendingReviews?' · '+p.pendingReviews+' a conferir':'')]];}
function collectorPanelHtml(state,p){
 const hist=p.history.slice(0,historyLimit);
 return `<div class="card pdvc-panel" id="collectorPanel"><div class="card-header"><div><div class="card-title">Painel de ${esc(p.name)}</div><div class="card-subtitle">${esc(filterLabel(state))}</div></div><div class="pill-btns"><button class="btn btn-secondary btn-sm" type="button" id="collOneCsv">CSV</button><button class="btn btn-secondary btn-sm" type="button" id="collOnePdf">PDF</button><button class="btn btn-ghost btn-sm" type="button" id="collClose">Fechar painel</button></div></div>
 <div class="pdvc-metrics">${collectorMetrics(p).map(([l,v,m])=>`<div class="pdvc-metric"><small>${l}</small><b>${v}</b>${m?`<span>${esc(String(m))}</span>`:''}</div>`).join('')}</div>
 <div class="pdvc-split"><div><strong>Por forma de pagamento</strong>${PAY_GROUPS.map(([k])=>`<div class="pdv-charge-line"><span>${k}</span><b>${fmtBRL(p.byPay[k]||0)}</b></div>`).join('')}</div><div><strong>Pontos de venda utilizados</strong>${p.points.length?p.points.map(x=>`<div class="pdv-charge-line"><span>${esc(x)}</span></div>`).join(''):'<p class="text-dim">Nenhum ponto registrado.</p>'}</div></div>
 <strong class="pdvc-subtitle">Histórico individual (${p.history.length})</strong>
 ${hist.length?`<div class="pdvc-history">${hist.map(h=>`<div class="pdvc-hrow"><span class="pdvc-htype">${esc(h.type)}</span><div><b>${esc(h.ref)}</b><div class="text-dim">${esc(h.detail)}</div></div><div class="tabular">${fmtBRL(h.amount)}</div><div>${badge(h.status,statusKind(h.status))}${h.issues?.length?`<div class="pdvc-issues">${issueBadges(h.issues)}</div>`:''}</div><small class="text-dim">${fmtDate(h.at,true)}</small></div>`).join('')}</div>${p.history.length>hist.length?`<button class="btn btn-secondary btn-sm" type="button" id="collMore">Mostrar mais (${p.history.length-hist.length})</button>`:''}`:emptyState('','Sem histórico neste filtro','')}</div>`;
}
function collectorPdfHtml(state,p){
 return `<p>${esc(filterLabel(state))}</p><p>Gerado em ${new Date().toLocaleString('pt-BR',{timeZone:'America/Cuiaba'})} · dados demonstrativos</p><h2>Resumo</h2><table><tr><th>Indicador</th><th>Valor</th><th>Detalhe</th></tr>${collectorMetrics(p).map(([l,v,m])=>`<tr><td>${l}</td><td>${v}</td><td>${esc(String(m||''))}</td></tr>`).join('')}${PAY_GROUPS.map(([k])=>`<tr><td>Recebido em ${k}</td><td>${fmtBRL(p.byPay[k]||0)}</td><td></td></tr>`).join('')}<tr><td>Pontos de venda</td><td>${p.points.length}</td><td>${esc(p.points.join(', '))}</td></tr></table><h2>Histórico</h2><table><tr><th>Data</th><th>Tipo</th><th>Referência</th><th>Detalhe</th><th>Valor</th><th>Situação</th></tr>${p.history.map(h=>`<tr><td>${fmtDate(h.at,true)}</td><td>${esc(h.type)}</td><td>${esc(h.ref)}</td><td>${esc(h.detail)}</td><td>${fmtBRL(h.amount)}</td><td>${esc(h.status+(h.issues?.length?' · '+h.issues.map(i=>i.label).join(', '):''))}</td></tr>`).join('')}</table>`;
}

/* ---------------- Fase 05: central de cobranças ---------------- */
export function viewChargeCentral(ctx,openCharge){
 const {state,rerender,navigate,toast}=ctx,now=Date.now(),bank=analyzeBank(state,now),all=chargeRows(state,now,bank);
 const rows=filterChargeRows(all,filters,now).sort((a,b)=>Number(b.divergent)-Number(a.divergent)||Number(Boolean(b.pending))-Number(Boolean(a.pending))||String(b.charge.createdAt).localeCompare(String(a.charge.createdAt)));
 const t=chargeTotals(rows),shown=rows.slice(0,chargeLimit),unprocessed=(state.bankFeed||[]).filter(r=>!r.processedAt).length;
 const line=r=>{const c=r.charge;return `<div class="pdv-charge-row pdvc-row ${r.divergent?'pdvc-divergent':''} ${r.pending?'pdvc-open':''}"><div><strong>${esc(c.code)}</strong>${r.attempts>1?` <span class="badge badge-neutral">${c.attempt||1}ª tentativa</span>`:''}<div class="text-dim">${esc(c.operator)} · ${esc(c.point||'Caixa geral')} · ${fmtDate(c.createdAt,true)}</div></div><div>${esc(c.pay)}<div class="text-dim">Cliente: ${esc(c.buyer)}${c.payerName&&c.payerName!==c.buyer&&c.payerName!=='Não identificado'?' · pagador: '+esc(c.payerName):''}</div></div><strong class="tabular">${fmtBRL(c.amount)}</strong><div>${badge(r.status,statusKind(r.status))}${r.recon?`<div class="text-dim">${esc(r.recon)}</div>`:''}${r.issues.length?`<div class="pdvc-issues">${issueBadges(r.issues)}</div>`:''}</div><button class="btn btn-secondary btn-sm" type="button" data-charge-open="${esc(c.id)}">${r.pending?'Acompanhar':'Detalhes'}</button></div>`;};
 return {html:`<div class="grid-4 pdv-charge-kpis pdvc-kpis">${kpi('Cobrado',fmtBRL(t.charged),t.count+' cobrança(s)')}${kpi('Aprovado',fmtBRL(t.approved),'Pagamentos confirmados','success')}${kpi('Recebido líquido',fmtBRL(t.received),'Creditado no extrato','success')}${kpi('Pendente',fmtBRL(t.pending),t.open+' aguardando','warning')}</div>
 <div class="pdvc-strip">${badge(t.expired+' expirada(s)','neutral')} ${badge(t.divergent+' com divergência',t.divergent?'danger':'success')} ${badge(fmtBRL(t.unreconciled)+' não conciliado',t.unreconciled?'warning':'success')}<span class="text-dim pdvc-live" id="centralLive" data-t="${now}">Atualizado ${new Date(now).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}</span></div>
 <div class="card"><div class="card-header"><div><div class="card-title">Central de cobranças</div><div class="card-subtitle">Divergências e cobranças abertas primeiro. Os filtros ficam salvos neste aparelho.</div></div><div class="pill-btns"><button class="btn btn-secondary btn-sm" id="chargeExport" type="button">CSV</button></div></div>
 ${filtersHtml(state,{status:true,search:true})}
 <div class="pdv-charge-list">${shown.length?shown.map(line).join(''):emptyState('','Nenhuma cobrança neste filtro','Crie uma venda Pix ou cartão no ponto de venda.')}</div>
 ${rows.length>shown.length?`<button class="btn btn-secondary pdvc-more" type="button" id="chargeMore">Mostrar mais ${Math.min(50,rows.length-shown.length)} de ${rows.length-shown.length}</button>`:''}</div>`,
 bind(root){
  bindFilters(root,ctx);
  root.querySelectorAll('[data-charge-open]').forEach(b=>b.onclick=()=>openCharge(ctx,b.dataset.chargeOpen));
  root.querySelector('#chargeMore')?.addEventListener('click',()=>{chargeLimit+=50;rerender();});
  root.querySelector('#centralProcess')?.addEventListener('click',()=>{try{const r=processBankFeed(ctx.state);applyNext(ctx,r.next);rerender();toast(outcomeText(r.results));}catch(e){toast(e.message);}});
  root.querySelector('#chargeExport').onclick=()=>downloadCsvRows('cobrancas-metralha-'+todayIso()+'.csv',['Atlética Metralha','Código','Tentativa','Criada em','Expira em','Cobrador','Vendedor','Ponto','Evento','Cliente','Pagador','Pagamento','Valor','Total da venda','Situação','Retorno bancário','Divergências','Venda','Conta destino','Referência','Recebido líquido','Conciliação','Conciliado por','Filtros'],rows.map(r=>{const c=r.charge;return ['Atlética Metralha',c.code,c.attempt||1,c.createdAt,c.expiresAt,c.operator,c.sellerName||'',c.point||'',(state.events||[]).find(e=>e.id===c.eventId)?.name||'',c.buyer,c.payerName||'',c.pay,c.amount,c.total,r.status,r.bank.rows.join(' '),r.issues.map(i=>i.label).join(' | '),c.saleCode||'',c.accountName||'',c.paymentReference||'',c.received??'',r.recon,c.reconciledBy||'',filterLabel(state)];}));
  // Atualização periódica enquanto houver cobrança aberta, sem atrapalhar quem está digitando.
  if(all.some(r=>r.pending)){const timer=setInterval(()=>{if(!document.getElementById('centralLive')||document.getElementById('centralLive').dataset.t!==String(now)){clearInterval(timer);return;}if(!document.getElementById('modalRoot')?.classList.contains('hidden')||root.contains(document.activeElement)&&/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName))return;clearInterval(timer);rerender();},15000);}
 }};
}
// Aba Conferência: cobranças e divergências em cima, resumo por cobrador embaixo, com os mesmos filtros.
export function viewConference(ctx,openCharge){
 const central=viewChargeCentral(ctx,openCharge),coll=viewCollectors(ctx,{embedded:true});
 return {html:central.html+coll.html,bind(root){central.bind(root);coll.bind(root);}};
}
export function outcomeText(results){
 if(!results.length)return 'Nenhum retorno pendente.';
 const n=k=>results.filter(r=>r.outcome===k).length;
 return [n('aprovou')&&n('aprovou')+' aprovada(s) pelo banco',n('vinculou')&&n('vinculou')+' vinculada(s)',n('retido')&&n('retido')+' retida(s) por divergência',n('estorno')&&n('estorno')+' estorno(s) registrado(s)',n('erro')&&n('erro')+' com erro'].filter(Boolean).join(' · ')+'.';
}

/* ---------------- Fase 06: banco simulado ---------------- */
const BANK_FILTERS=['Todas','Corretas','Divergentes','Sem cobrança','Duplicados','Estornos','Retidas'];
export function viewBankSim(ctx,openCharge){
 const {state,rerender,toast}=ctx,now=Date.now(),an=analyzeBank(state,now),t=an.totals;
 const list=an.rows.filter(r=>bankFilter==='Todas'||(bankFilter==='Corretas'&&!r.issues.some(i=>i.severity!=='info'))||(bankFilter==='Divergentes'&&r.issues.some(i=>i.severity!=='info'))||(bankFilter==='Sem cobrança'&&!r.charge&&r.kind==='pagamento')||(bankFilter==='Duplicados'&&r.issues.some(i=>i.code==='duplicado'))||(bankFilter==='Estornos'&&r.kind==='estorno')||(bankFilter==='Retidas'&&r.row.outcome==='retido'));
 const shown=list.slice(0,bankLimit),open=(state.pdvCharges||[]).filter(c=>pdvChargeOpen(c,now)),paidRows=(state.bankFeed||[]).filter(r=>r.status==='PAGO'&&r.reference);
 const missing=(state.pdvCharges||[]).filter(c=>an.charges.get(c.id)?.issues.some(i=>i.code==='sem_recebimento'));
 const sc=bankDraft.scenario,needsCharge=!['sem_cobranca','estorno'].includes(sc),chargeChoices=sc==='duplicado'?(state.pdvCharges||[]).filter(c=>paidRows.some(r=>r.reference===c.code)):sc==='atrasado'?(state.pdvCharges||[]).filter(c=>c.status!=='Aprovado'):open;
 const unprocessed=(state.bankFeed||[]).filter(r=>!r.processedAt).length;
 const outcomeLabel={aprovou:'Aprovou a cobrança',vinculou:'Vinculado à aprovação manual',retido:'Retido para conferência',estorno:'Estorno registrado',erro:'Erro ao aprovar'};
 return {html:`<div class="card pdvc-bank-note"><strong>Fonte bancária independente · demonstração</strong><div class="text-dim">Representa o retorno que virá do PagBank. O sistema só aprova uma cobrança quando o retorno confere em referência, valor, conta e prazo. Nenhum dinheiro é movimentado.</div></div>
 <div class="grid-4 pdvc-kpis">${kpi('Transações no banco',t.count,fmtBRL(t.gross)+' bruto')}${kpi('Taxas cobradas',fmtBRL(t.fee),'Líquido '+fmtBRL(t.net))}${kpi('Retornos corretos',t.correct,'Aprovam sozinhos','success')}${kpi('Divergências',t.divergent,t.unknown+' sem cobrança · '+t.duplicated+' duplicado(s)',t.divergent?'danger':'')}</div>
 <div class="pdvc-split pdvc-bank-top"><div class="card"><div class="card-title">Simular retorno do banco</div><form id="bankSimForm" class="pdvc-bank-form">
  <div class="form-group"><label class="form-label">Cenário</label><select class="select" name="scenario">${BANK_SCENARIOS.map(([id,l])=>`<option value="${id}" ${sc===id?'selected':''}>${l}</option>`).join('')}</select></div>
  ${needsCharge?`<div class="form-group"><label class="form-label">Cobrança enviada ao banco</label><select class="select" name="chargeId" required><option value="">${chargeChoices.length?'Selecione':'Nenhuma cobrança disponível para este cenário'}</option>${chargeChoices.slice(0,200).map(c=>`<option value="${esc(c.id)}" ${bankDraft.chargeId===c.id?'selected':''}>${esc(c.code)} · ${esc(c.operator)} · ${fmtBRL(c.amount)} · ${esc(c.buyer)}</option>`).join('')}</select></div>`:''}
  ${sc==='estorno'?`<div class="form-group"><label class="form-label">Transação paga</label><select class="select" name="originalId" required><option value="">Selecione</option>${paidRows.slice(0,200).map(r=>`<option value="${esc(r.id)}" ${bankDraft.originalId===r.id?'selected':''}>${esc(r.id)} · ${esc(r.reference)} · ${fmtBRL(r.gross)}</option>`).join('')}</select></div>`:''}
  ${['terceiro','sem_cobranca','correto'].includes(sc)?`<div class="form-group"><label class="form-label">Pagador ${sc==='correto'?'(opcional)':''}</label><input class="input" name="payer" value="${esc(bankDraft.payer)}" placeholder="${sc==='terceiro'?'Ex.: mãe do comprador':'Nome no banco'}"/></div>`:''}
  ${['sem_cobranca','estorno','inferior','superior'].includes(sc)?`<div class="form-group"><label class="form-label">${sc==='estorno'?'Valor do estorno (vazio = total)':sc==='sem_cobranca'?'Valor recebido':'Diferença em R$ (vazio = 10%)'}</label><input class="input" name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" value="${esc(bankDraft.amount)}" ${sc==='sem_cobranca'?'required':''}/></div>`:''}
  <button class="btn btn-primary" type="submit">Enviar retorno do banco</button></form></div>
  <div class="card"><div class="card-title">Cobranças aprovadas sem recebimento bancário (${missing.length})</div>${missing.length?missing.slice(0,30).map(c=>`<div class="pdv-charge-line"><span>${esc(c.code)} · ${esc(c.operator)}<small class="text-dim"> ${esc(c.manualReason?'manual: '+c.manualReason:'sem retorno')}</small></span><button class="btn btn-ghost btn-xs" type="button" data-charge-open="${esc(c.id)}">${fmtBRL(c.amount)}</button></div>`).join(''):'<p class="text-dim">Todas as aprovações têm retorno do banco.</p>'}${unprocessed?`<button class="btn btn-secondary btn-sm" type="button" id="bankProcess">Processar ${unprocessed} pendente(s)</button>`:''}</div></div>
 <div class="card"><div class="card-header"><div><div class="card-title">Extrato bancário simulado</div><div class="card-subtitle">Cada linha é analisada contra as cobranças do sistema.</div></div><div class="pill-btns"><select class="select" id="bankFilter" aria-label="Filtrar análise">${BANK_FILTERS.map(f=>`<option ${bankFilter===f?'selected':''}>${f}</option>`).join('')}</select><button class="btn btn-secondary btn-sm" type="button" id="bankCsv">CSV</button></div></div>
 ${shown.length?`<div class="pdv-charge-list">${shown.map(r=>{const x=r.row;return `<div class="pdvc-bank-row ${r.severity==='danger'?'pdvc-divergent':''}"><div><strong>${esc(x.id)}</strong><div class="text-dim">${fmtDate(x.at,true)} · ${esc(x.method)} · ${esc(x.accountName||'')}</div></div><div>${x.reference?`<button class="btn btn-ghost btn-xs" type="button" ${r.charge?`data-charge-open="${esc(r.charge.id)}"`:'disabled'}>${esc(x.reference)}</button>`:'<span class="text-dim">Sem referência</span>'}<div class="text-dim">Pagador: ${esc(x.payer)}</div></div><div class="tabular"><b class="${x.status==='ESTORNADO'?'text-danger':''}">${x.status==='ESTORNADO'?'−':''}${fmtBRL(x.gross)}</b><div class="text-dim">taxa ${fmtBRL(x.fee)} · líq. ${fmtBRL(x.net)}</div></div><div>${badge(r.label,sevKind(r.severity))}<div class="pdvc-issues">${r.issues.filter(i=>i.label!==r.label&&!(i.severity==='info'&&r.label.startsWith('Correto'))).map(i=>badge(i.label,sevKind(i.severity))).join(' ')}</div><div class="text-dim">${esc(r.issues.map(i=>i.detail).filter(Boolean).join(' · '))}</div></div><div class="text-dim">${esc(outcomeLabel[x.outcome]||'Aguardando processamento')}</div></div>`;}).join('')}</div>${list.length>shown.length?`<button class="btn btn-secondary pdvc-more" type="button" id="bankMore">Mostrar mais (${list.length-shown.length})</button>`:''}`:emptyState('🏦','Nenhuma transação bancária neste filtro','Use o simulador para enviar retornos do banco.')}</div>`,
 bind(root){
  const f=root.querySelector('#bankSimForm');
  f.elements.scenario.onchange=e=>{bankDraft={...bankDraft,scenario:e.target.value,amount:''};rerender();};
  f.addEventListener('input',()=>{for(const k of ['chargeId','payer','amount','originalId'])if(f.elements[k])bankDraft[k]=f.elements[k].value;});
  f.onsubmit=e=>{e.preventDefault();const v=Object.fromEntries(new FormData(f));try{const sim=simulateBankEvent(ctx.state,v);const done=processBankFeed(sim.next);applyNext(ctx,done.next);bankDraft={...bankDraft,chargeId:'',payer:'',amount:'',originalId:''};rerender();toast('Retorno '+sim.row.id+': '+outcomeText(done.results));}catch(err){toast(err.message);}};
  root.querySelector('#bankFilter').onchange=e=>{bankFilter=e.target.value;bankLimit=50;rerender();};
  root.querySelector('#bankMore')?.addEventListener('click',()=>{bankLimit+=50;rerender();});
  root.querySelector('#bankProcess')?.addEventListener('click',()=>{try{const r=processBankFeed(ctx.state);applyNext(ctx,r.next);rerender();toast(outcomeText(r.results));}catch(e){toast(e.message);}});
  root.querySelectorAll('[data-charge-open]').forEach(b=>b.onclick=()=>openCharge(ctx,b.dataset.chargeOpen));
  root.querySelector('#bankCsv').onclick=()=>downloadCsvRows('banco-simulado-metralha-'+todayIso()+'.csv',['Atlética Metralha','Transação','Referência','Pagador','Data e hora','Valor bruto','Taxa','Valor líquido','Conta creditada','Modalidade','Situação','Original','Análise','Detalhes','Tratamento','Fonte'],list.map(r=>{const x=r.row;return ['Atlética Metralha',x.id,x.reference,x.payer,x.at,x.gross,x.fee,x.net,x.accountName,x.method,x.status,x.originalId||'',r.issues.map(i=>i.label).join(' | ')||'Correto',r.issues.map(i=>i.detail).filter(Boolean).join(' | '),outcomeLabel[x.outcome]||'Pendente',x.source];}));
 }};
}

// Detalhe bancário dentro da cobrança: simulação de retorno, vínculo e divergências.
export function chargeBankHtml(state,c,now=Date.now()){
 const an=analyzeBank(state,now),info=an.charges.get(c.id)||{rows:[],issues:[]},open=pdvChargeOpen(c,now);
 const rows=(state.bankFeed||[]).filter(r=>info.rows.includes(r.id));
 const sims=[['correto','Pagamento correto'],['terceiro','Pago por terceiro'],['inferior','Valor menor'],['superior','Valor maior'],['conta','Outra conta'],['taxa','Taxa diferente'],['atrasado','Após expirar']];
 return `<div class="pdv-summary pdvc-bankbox"><strong>Retorno bancário</strong>${rows.length?rows.map(r=>`<div class="pdv-charge-line"><span>${esc(r.id)} · ${esc(r.status)} · ${esc(r.payer)}</span><b>${r.status==='ESTORNADO'?'−':''}${fmtBRL(r.gross)}</b></div>`).join(''):'<div class="text-dim">Nenhum retorno do banco para esta cobrança.</div>'}${info.issues.length?`<div class="pdvc-issues">${issueBadges(info.issues)}</div><div class="text-dim">${esc(info.issues.map(i=>i.detail&&i.label+': '+i.detail).filter(Boolean).join(' · '))}</div>`:''}
 ${open?`<div class="pdvc-sim"><small class="text-dim">Simular o que o banco devolve:</small><div class="pdvc-sim-btns">${sims.map(([id,l])=>`<button type="button" class="btn ${id==='correto'?'btn-success':'btn-secondary'} btn-sm" data-bank-sim="${id}">${l}</button>`).join('')}</div></div>`:''}
 ${!open&&rows.some(r=>r.status==='PAGO')?`<div class="pdvc-sim-btns"><button type="button" class="btn btn-secondary btn-sm" data-bank-sim="duplicado">Simular pagamento duplicado</button>${rows.some(r=>r.status==='PAGO'&&r.id===c.bankTxId)?'<button type="button" class="btn btn-secondary btn-sm" data-bank-sim="estorno">Simular estorno bancário</button>':''}</div>`:''}</div>`;
}
export function bindChargeBank(m,ctx,c,reopen){
 m.querySelectorAll('[data-bank-sim]').forEach(b=>b.onclick=()=>{try{const scenario=b.dataset.bankSim,payer=m.querySelector('#chargePayer')?.value||'';const sim=simulateBankEvent(ctx.state,{scenario,chargeId:c.id,payer,originalId:scenario==='estorno'?c.bankTxId:''});const done=processBankFeed(sim.next);applyNext(ctx,done.next);ctx.rerender();reopen();ctx.toast('Banco: '+outcomeText(done.results));}catch(err){ctx.toast(err.message);}});
}

// Aviso persistente no painel: cobranças aguardando continuam visíveis fora do caixa.
export function syncPdvWatch(state,navigate,route){
 let el=document.getElementById('pdvWatch');
 const open=(state.pdvCharges||[]).filter(c=>pdvChargeOpen(c)),mine=open.filter(c=>c.cobradorId===pdvActor(state).id);
 if(!open.length||route==='maquininha'||route==='pdv'){el?.remove();return;}
 if(!el){el=document.createElement('button');el.id='pdvWatch';el.type='button';el.className='pdvc-watch';el.addEventListener('click',()=>{filters={...filters,status:'Abertas'};saveFilters();navigate('maquininha','cobrancas');});document.body.appendChild(el);}
 el.innerHTML=`<span class="pdvc-watch-dot"></span><span><b>${open.length}</b> cobrança${open.length>1?'s':''} aguardando${mine.length?` · ${mine.length} sua${mine.length>1?'s':''}`:''}</span>`;
 el.setAttribute('aria-label',open.length+' cobranças aguardando pagamento. Abrir central de cobranças');
}
export const _test={localDay};
