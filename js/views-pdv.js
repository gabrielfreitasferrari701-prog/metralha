import {parsePagBankCsv,postPagBankDemoRow} from './pdv-import.js';
import {executePdvSale,shiftSummary,closePdvShift,pdvAmounts,createPdvCharge,resolvePdvCharge,pdvChargeStatus,pdvChargeOpen,pdvActor,pdvActors,retryPdvCharge,reconcilePdvCharge,pdvReconciliationStatus,pdvSaleFinance,activePdvShift,openPdvShift,movePdvCash,reviewPdvShift} from './pdv-core.js';
import {downloadCsvRows,printDocument} from './ui.js';
/* Maquininha (aba própria com catálogo de produtos, contato direto WhatsApp, cálculo de taxa MDR e fechamento)
   + Motores de Ponto de Venda usados dentro de Eventos (viewPdvEventos) e Lojinha (viewPdvLojinha). */
import { visibleEvents, round2 } from './members-core.js';
import { fmtBRL, esc, renderQrSvg } from './store.js';
import { uid, shortCode, todayIso, fmtDate, kpi, badge, statusBadge, emptyState, waLink, compressImage, readFileAsDataUrl, copyText, sum, money, openProofModal, confirmDialog } from './ui.js';
import { makePlan, recordSalePayment, buildPixBrCode, resolveReceivingPixAccount, proofBoxHtml, bindProof, needsProof, ticketKitHtml, bindTicketKit, installmentsHtml, bindInstallments, paidSoFar, paymentLinkUrl, pixCheckoutCardHtml, bindPixCheckoutCard, MAX_INSTALLMENTS } from './sales-extras.js';
import { currentLot, lotPrice, buildOrder, commitOrder } from './events-core.js';
import { priceInfo, optionList, stockOf, totalStock, hasVariantStock, buildShopOrder, commitShopOrder, hasOptions } from './shop-core.js';
import { PAGBANK_WEBHOOK_URL, getPagBankStatus, fetchPagBankEvents, syncPagBankSales, markPagBankReconciled } from './supabase.js';

const MAQ_TABS = [
  ['cobrar', 'Ponto de venda'],
  ['cobrancas', 'Cobranças'],
  ['turnos','Vendas e turnos'],
  ['vendas', 'Conciliação PagBank']
];

const DEFAULT_RATES = { debito: 1.99, credito1x: 4.98, creditoParc: 9.9, pixMaq: 0.99 };
const DEFAULT_MAQ_PRODUCTS = [
  { id: 'mp-1', name: 'Cerveja Lata', category: 'Bar / Bebidas', price: 8, active: true, sold: 0 },
  { id: 'mp-2', name: 'Água Mineral', category: 'Bar / Bebidas', price: 5, active: true, sold: 0 },
  { id: 'mp-3', name: 'Refrigerante / Suco', category: 'Bar / Bebidas', price: 6, active: true, sold: 0 },
  { id: 'mp-4', name: 'Combo Drink / Dose', category: 'Bar / Bebidas', price: 20, active: true, sold: 0 }
];
const DEFAULT_TERMINALS = [
  { id: 'tm-1', name: 'Moderninha Smart — Bar 01', serial: '', model: 'Moderninha Smart 2', active: true },
  { id: 'tm-2', name: 'Moderninha Pro — Portaria / Lojinha', serial: '', model: 'Moderninha Pro 2', active: true }
];

// Estado local — PDV Eventos (usado dentro de Eventos -> Ponto de venda)
let evSelectedId = '';
let evChannel = 'PDV';
let evCart = {};
let evDraft = { buyer: '', cpf: '', phone: '', isSocio: false, promoterId: '', pay: 'Pix', instN: 2, cashIn: '' };
let evProof = '';
let evDone = null;

// Estado local — PDV Lojinha (usado dentro de Lojinha -> Ponto de venda)
let shopSearch = '';
let shopSocio = false;
let shopCart = [];
let shopDraft = { buyer: '', phone: '', pay: 'Pix', deliveredNow: true, cashIn: '' };
let shopDone = null;

// Estado local — Central PagBank
let pbStatus = { loaded: false, configured: false, env: 'production', webhookUrl: PAGBANK_WEBHOOK_URL };
let pbCloudRows = [];
let pbLoadedOnce = false;
let pbFilter = 'pendentes';
let pbChargeDraft = { desc: '', amount: '', eventId: '', category: 'Eventos', buyer: '', phone: '' };
let pbChargeResult = null;
let pbCatalogTab = 'maq'; // 'maq' | 'lojinha' | 'eventos'
let pbCart = []; // [{ key, name, unit, qty }]

function getMaqRates(state) { return { ...DEFAULT_RATES, ...(state.posConfig?.rates || {}) }; }
function ensureMaqProducts(state) {
  if (!Array.isArray(state.posMachineProducts)) state.posMachineProducts = DEFAULT_MAQ_PRODUCTS.map(p => ({ ...p }));
  return state.posMachineProducts;
}
function ensureTerminals(state) {
  if (!Array.isArray(state.pagbankTerminals)) state.pagbankTerminals = DEFAULT_TERMINALS.map(t => ({ ...t }));
  return state.pagbankTerminals;
}
export function renderMaquininha(ctx) {
  const { state, navigate, rerender } = ctx;
  const subtab = MAQ_TABS.some(([id]) => id === ctx.subtab) ? ctx.subtab : 'cobrar';
  ensureTerminals(state);
  if (!pbLoadedOnce) {
    pbLoadedOnce = true;
    Promise.all([getPagBankStatus(), fetchPagBankEvents(100)]).then(([st, evs]) => {
      pbStatus = { loaded: true, configured: Boolean(st?.configured), env: st?.env || 'production', webhookUrl: st?.webhookUrl || PAGBANK_WEBHOOK_URL };
      pbCloudRows = evs.data || [];
      rerender();
    });
  }

  const localImports = state.pagbankImported || [];
  const allRows = mergePagBankRows(pbCloudRows, localImports);
  const pendCount = allRows.filter(r => !r.reconciled && r.status === 'PAID').length;
  const shift=activePdvShift(state);
  const chargeCount=(state.pdvCharges||[]).filter(c=>pdvChargeOpen(c)).length;

  const views = { vendas: viewPbVendas, cobrar: viewPbCobrar, cobrancas: viewPdvCharges, turnos: viewPdvHistory };
  const v = (views[subtab] || viewPbVendas)(ctx, allRows);

  const hero = `<div class="page-hero maq-hero">
    <div>
      <h1>Caixa e maquininha</h1>
      <p>Vendas, cobranças e conferência de recebimentos.</p>
    </div>
    <div class="hero-actions">
      <button class="btn btn-white" id="pbQuick">+ Cobrar valor</button>
      ${shift?'<button class="btn btn-glass" id="pbCashMove">Movimentar caixa</button><button class="btn btn-glass" id="pbTopClose">Fechar turno</button>':'<button class="btn btn-glass" id="pbTopOpen">Abrir turno</button>'}
      ${subtab==='vendas'&&pbStatus.configured ? '<button class="btn btn-white" id="pbTopSync">Atualizar PagBank</button>' : ''}
    </div>
  </div>`;

  return {
    html: `${hero}
    <div class="subtabs" style="overflow-x:auto;">
      ${MAQ_TABS.map(([id, l]) => `<button class="subtab-btn ${subtab === id ? 'active' : ''}" data-subtab="${id}">${l}${id === 'vendas' && pendCount ? ` (${pendCount})` : id==='cobrancas'&&chargeCount ? ` (${chargeCount})` : ''}</button>`).join('')}
    </div>
    <div class="pdv-operator-bar"><span><small>Cobrador em operação · demonstração</small><strong>${esc(pdvActor(state).name)}</strong><small>${shift?'Turno aberto · '+esc(shift.point)+' · '+fmtDate(shift.openedAt,true):'Sem turno aberto'}</small></span><button class="btn btn-secondary btn-sm" id="pbChangeOperator">Trocar cobrador</button></div>
    ${v.html}`,
    bind(root) {
      root.querySelectorAll('[data-subtab]').forEach(b => b.addEventListener('click', () => navigate('maquininha', b.dataset.subtab)));
      root.querySelector('#pbTopClose')?.addEventListener('click', () => openMaqCloseModal(ctx, allRows));
      root.querySelector('#pbTopOpen')?.addEventListener('click',()=>openShiftModal(ctx));
      root.querySelector('#pbCashMove')?.addEventListener('click',()=>moveShiftModal(ctx));
      root.querySelector('#pbTopSync')?.addEventListener('click', () => runPagBankSync(ctx));
      root.querySelector('#pbQuick').onclick=()=>quickCharge(ctx);
      root.querySelector('#pbChangeOperator').onclick=()=>selectPdvActor(ctx);
      v.bind?.(root);
    }
  };
}
export const renderPdv = renderMaquininha;

function mergePagBankRows(cloud, local) {
  const map = new Map();
  for (const r of [...(cloud || []), ...(local || [])]) {
    const key = r.external_id || r.id;
    const prev = map.get(key);
    if (!prev) map.set(key, { ...r });
    else map.set(key, { ...r, ...prev, event_id:r.event_id||prev.event_id, reconciled: Boolean(prev.reconciled || r.reconciled) });
  }
  return [...map.values()].sort((a, b) => String(b.occurred_at || '').localeCompare(String(a.occurred_at || '')));
}

async function runPagBankSync(ctx) {
  const { toast, rerender } = ctx;
  toast('Sincronizando com PagBank...');
  const [st,res]=await Promise.all([getPagBankStatus(),syncPagBankSales()]);const evs=await fetchPagBankEvents(100);
  pbStatus = { loaded: true, configured: Boolean(st?.configured), env: st?.env || 'production', webhookUrl: st?.webhookUrl || PAGBANK_WEBHOOK_URL };
  pbCloudRows = evs.data || [];
  if (res?.configured) toast(`PagBank sincronizado! ${res.synced || 0} atualização(ões) e ${pbCloudRows.length} venda(s) na nuvem.`);
  else toast('Integração indisponível. Você pode importar o CSV da Moderninha.');
  rerender();
}

function openShiftModal(ctx,onOpened){
 const {state,openModal,toast,closeModal,rerender}=ctx;
 openModal('Abrir turno de caixa',`<div class="pdv-summary"><strong>${esc(pdvActor(state).name)}</strong><div>Fundo de troco já existente no caixa — não cria receita.</div></div><form id="pdvOpenForm"><div class="form-group"><label class="form-label">Ponto de venda</label><input class="input" name="point" list="pdvPoints" required placeholder="Ex.: Bar 01, Portaria 02"/><datalist id="pdvPoints"><option value="Caixa geral"/>${ensureTerminals(state).filter(t=>t.active!==false).map(t=>`<option value="${esc(t.name)}"/>`).join('')}</datalist></div><div class="form-group"><label class="form-label">Evento (opcional)</label><select class="select" name="eventId"><option value="">Operação geral</option>${visibleEvents(state).filter(e=>!e.cancelled).map(e=>`<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Fundo de troco (R$)</label><input class="input" name="openingCash" type="number" min="0" step=".01" value="0" required/></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Abrir caixa</button></div></form>`,m=>{
 const f=m.querySelector('#pdvOpenForm');f.onsubmit=e=>{e.preventDefault();try{const next=structuredClone(state);openPdvShift(next,{point:f.elements.point.value,eventId:f.elements.eventId.value,openingCash:f.elements.openingCash.value});applyPdvNext(ctx,next);closeModal();rerender();toast('Turno aberto.');onOpened?.();}catch(err){toast(err.message);}};
 });
}
function moveShiftModal(ctx){
 const t=shiftSummary(ctx.state);
 if(!t.shift){ctx.toast('Abra um turno primeiro.');return;}
 ctx.openModal('Movimentar dinheiro do caixa',`<div class="pdv-summary"><strong>${esc(t.shift.point)}</strong><div>Disponível esperado: ${fmtBRL(t.expectedCash)}</div><small>Movimentação física de numerário, sem gerar nova receita ou despesa no extrato.</small></div><form id="pdvMoveForm"><div class="form-group"><label class="form-label">Operação</label><select class="select" name="kind"><option>Sangria</option><option>Reforço</option></select></div><div class="form-group"><label class="form-label">Valor (R$)</label><input class="input" name="amount" type="number" min=".01" step=".01" required/></div><div class="form-group"><label class="form-label">Motivo / destino</label><input class="input" name="note" required placeholder="Ex.: entrega ao cofre da tesouraria"/></div><div class="modal-footer"><button class="btn btn-primary">Registrar movimentação</button></div></form>`,m=>{
 const f=m.querySelector('#pdvMoveForm');f.onsubmit=e=>{e.preventDefault();try{const next=structuredClone(ctx.state);movePdvCash(next,Object.fromEntries(new FormData(f)));applyPdvNext(ctx,next);ctx.closeModal();ctx.rerender();ctx.toast('Movimentação registrada.');}catch(err){ctx.toast(err.message);}};
 });
}
function openMaqCloseModal(ctx, rows) {
 const {state,openModal,closeModal,toast,rerender}=ctx,actor=pdvActor(state),t=shiftSummary(state,actor);
 const todayRows=rows.filter(r=>String(r.occurred_at||'').startsWith(todayIso())&&r.status==='PAID');
 openModal('Fechamento de turno — PDV',`<div class="pdv-summary"><strong>${esc(actor.name)} · ${esc(t.shift?.point||'Turno anterior')} • ${t.sales.length} venda(s)</strong><div>Recebido líquido: <b>${fmtBRL(t.received)}</b> • A receber: ${fmtBRL(t.pending)}</div><div>Fundo inicial: ${fmtBRL(t.openingCash)} · Vendas em dinheiro: ${fmtBRL(t.cash)}</div><div>Reforços: ${fmtBRL(t.reinforce)} · Sangrias: ${fmtBRL(t.withdraw)}</div><div>Dinheiro esperado: <b>${fmtBRL(t.expectedCash)}</b></div><div>Pix esperado: <b>${fmtBRL(t.pix)}</b> · Cartão bruto: <b>${fmtBRL(t.card)}</b></div></div>
 ${t.openCharges.length?`<div class="pdv-summary"><b>Fechamento bloqueado: ${t.openCharges.length} cobrança(s) em aberto.</b><button class="btn btn-secondary" id="pdvResolveOpen">Ver cobranças</button></div>`:''}
 <p class="text-dim">PagBank importado hoje (consulta separada): ${fmtBRL(sum(todayRows,r=>Number(r.gross_amount||0)))}. O fechamento registra diferenças, sem alterar o saldo.</p>
 <form id="pdvCloseForm"><div class="form-group"><label class="form-label">Dinheiro contado (incluindo fundo de troco)</label><input class="input" name="cash" type="number" step=".01" min="0" required placeholder="0,00"/></div><div class="form-group"><label class="form-label">Pix recebido no turno</label><input class="input" name="pix" type="number" step=".01" min="0" required placeholder="0,00"/></div><div class="form-group"><label class="form-label">Total bruto em cartão</label><input class="input" name="card" type="number" step=".01" min="0" required placeholder="0,00"/></div><div class="form-group"><label class="form-label">Justificativa se houver diferença</label><input class="input" name="note" placeholder="Informe o motivo"/></div><div id="pdvDiff" aria-live="polite"></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Voltar</button><button class="btn btn-primary" ${t.openCharges.length||(!t.shift&&!t.sales.length)?'disabled':''}>Salvar fechamento</button></div></form>`,m=>{
 const f=m.querySelector('#pdvCloseForm');m.querySelector('#pdvResolveOpen')?.addEventListener('click',()=>{closeModal();ctx.navigate('maquininha','cobrancas');});
 f.addEventListener('input',()=>{const c=f.elements.cash.value,d=f.elements.card.value,p=f.elements.pix.value;if(c!==''&&d!==''&&p!=='')m.querySelector('#pdvDiff').textContent='Diferenças: dinheiro '+fmtBRL(Number(c)-t.expectedCash)+' • Pix '+fmtBRL(Number(p)-t.pix)+' • cartão '+fmtBRL(Number(d)-t.card);});
 f.onsubmit=e=>{e.preventDefault();try{const next=structuredClone(state);closePdvShift(next,actor,f.elements.cash.value,f.elements.card.value,f.elements.note.value,f.elements.pix.value);applyPdvNext(ctx,next);closeModal();toast('Fechamento salvo. Aguardando conferência.');rerender();}catch(err){toast(err.message);}};
 });
}
function closingDetail(ctx,id){
 const c=(ctx.state.pdvClosings||[]).find(x=>x.id===id);if(!c)return;
 const rows=[['Dinheiro',c.expectedCash,c.physicalCash,c.cashDiff],['Pix',c.expectedPix,c.physicalPix,c.pixDiff],['Cartão',c.expectedCard,c.physicalCard,c.cardDiff]];
 const content=`<p>${esc(c.operator)} · ${esc(c.point||'Caixa geral')} · ${fmtDate(c.at,true)} · ${esc(c.eventName||'Operação geral')}</p><p>Fundo: ${fmtBRL(c.openingCash||0)} • Reforço: ${fmtBRL(c.reinforce||0)} • Sangria: ${fmtBRL(c.withdraw||0)}</p><div class="table-wrap"><table class="data-table"><thead><tr><th>Meio</th><th>Esperado</th><th>Contado</th><th>Diferença</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${r[0]}</td>${r.slice(1).map(v=>`<td>${v==null?'—':fmtBRL(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p>Recebido: ${fmtBRL(c.received)} · Pendente: ${fmtBRL(c.pending)}</p><p>${esc(c.note||'Sem observação')}</p><p>Conferência: ${esc(c.reviewStatus||'A conferir')}${c.reviewedBy?' · '+esc(c.reviewedBy):''} ${esc(c.reviewNote||'')}</p>${(c.movements||[]).map(m=>`<p>${esc(m.kind)} · ${fmtBRL(m.amount)} · ${esc(m.note)} · ${fmtDate(m.at,true)}</p>`).join('')}`;
 ctx.openModal('Fechamento de caixa',content+`<div class="modal-footer"><button class="btn btn-secondary" id="pdvClosePdf">PDF</button><button class="btn btn-secondary" id="pdvCloseCsv">CSV</button></div>${c.reviewStatus==='Conferido'?'':`<form id="pdvReviewForm"><div class="form-group"><label class="form-label">Conferência por ${esc(pdvActor(ctx.state).name)} (outro cobrador)</label><select class="select" name="action"><option>Conferido</option><option>Divergente</option></select></div><div class="form-group"><label class="form-label">Observação</label><input class="input" name="note"/></div><div class="modal-footer"><button class="btn btn-primary">Registrar conferência</button></div></form>`}`,m=>{
 m.querySelector('#pdvClosePdf').onclick=()=>printDocument('Fechamento de caixa — demonstração',content);
 m.querySelector('#pdvCloseCsv').onclick=()=>downloadCsvRows('fechamento-'+c.id+'.csv',['Cobrador','Ponto','Data','Meio','Esperado','Contado','Diferença','Conferência'],rows.map(r=>[c.operator,c.point,c.at,...r,c.reviewStatus]));
 const f=m.querySelector('#pdvReviewForm');if(f)f.onsubmit=e=>{e.preventDefault();try{const next=structuredClone(ctx.state);reviewPdvShift(next,id,f.elements.action.value,f.elements.note.value);applyPdvNext(ctx,next);ctx.rerender();closingDetail(ctx,id);ctx.toast('Conferência registrada.');}catch(err){ctx.toast(err.message);}};
 },true);
}
let historyDate='',historyPay='Todos',historySearch='';
function viewPdvHistory(ctx){
 const {state,rerender,openModal}=ctx,operator=pdvActor(state),t=shiftSummary(state,operator),sales=(state.pdvSales||[]).map(s=>pdvSaleFinance(state,s)).filter(s=>(!historyDate||s.date===historyDate)&&(historyPay==='Todos'||s.pay===historyPay)&&(!historySearch||[s.code,s.buyer,s.operator,...s.items.map(i=>i.name)].join(' ').toLowerCase().includes(historySearch.toLowerCase())));
 return {html:`<div class="grid-4" style="margin-bottom:14px">${kpi('Vendas no turno',t.sales.length)}${kpi('Recebido',fmtBRL(t.received),'Líquido registrado','success')}${kpi('Dinheiro esperado',fmtBRL(t.expectedCash))}${kpi('Pendente / a receber',fmtBRL(t.pending))}</div><div class="card" style="margin-bottom:14px"><div class="card-header"><div class="card-title">Caixas em operação</div></div>${(state.pdvShifts||[]).filter(x=>x.status==='Aberto').map(x=>`<div class="pdv-shift-row"><div><strong>${esc(x.operator)} · ${esc(x.point)}</strong><div class="text-dim">${esc(x.eventName||'Operação geral')} · Aberto ${fmtDate(x.openedAt,true)}</div></div><div>${badge('Aberto','success')}</div></div>`).join('')||emptyState('','Nenhum caixa aberto','Abra um turno para registrar novas vendas.')}</div><div class="card" style="margin-bottom:14px"><div class="card-header"><div><div class="card-title">Histórico de vendas do PDV</div><div class="card-subtitle">Vendas de demonstração · valores atualizados pelo extrato</div></div><button class="btn btn-secondary btn-sm" id="pdvExport">Exportar CSV</button></div><div class="pdv-tools"><input class="input" id="pdvHistoryQ" placeholder="Nome, produto, código ou cobrador" value="${esc(historySearch)}"/><input class="input" type="date" id="pdvHistoryDate" value="${esc(historyDate)}"/><select class="select" id="pdvHistoryPay">${['Todos',...PAY_METHODS.map(p=>p.id)].map(p=>`<option ${historyPay===p?'selected':''}>${esc(p)}</option>`).join('')}</select><button class="btn btn-secondary btn-sm" id="pdvHistoryClear">Limpar</button></div>
 ${sales.length?`<div class="table-wrap"><table class="data-table pdv-history-table"><thead><tr><th>Venda</th><th>Operador / cliente</th><th>Pagamento</th><th>Total</th><th>Recebido</th><th>Status</th><th></th></tr></thead><tbody>${sales.map(s=>`<tr><td>#${esc(s.code)}<div class="text-dim">${fmtDate(s.createdAt,true)}</div></td><td>${esc(s.operator)}<div class="text-dim">${esc(s.buyer)}</div></td><td>${esc(s.pay)}</td><td>${fmtBRL(s.total)}</td><td>${fmtBRL(s.received)}</td><td>${statusBadge(s.status)}</td><td><button class="btn btn-secondary btn-sm" data-pdv-detail="${esc(s.id)}">Detalhes</button>${s.chargeId?` <button class="btn btn-ghost btn-sm" data-history-charge="${esc(s.chargeId)}">Cobrança</button>`:''}</td></tr>`).join('')}</tbody></table></div>`:emptyState('🧾','Nenhuma venda neste filtro','Novas vendas feitas pelo PDV unificado aparecem aqui.')}</div>
 <div class="card"><div class="card-header"><div class="card-title">Fechamentos registrados</div></div>${(state.pdvClosings||[]).length?(state.pdvClosings||[]).map(c=>`<div class="pdv-shift-row"><div><strong>${fmtDate(c.at,true)} • ${esc(c.operator)}</strong><div class="text-dim">${c.count} vendas • ${fmtBRL(c.received)} recebido</div></div><div>${badge('Diferença dinheiro '+fmtBRL(c.cashDiff),c.cashDiff?'warn':'success')} ${badge('Diferença cartão '+fmtBRL(c.cardDiff),c.cardDiff?'warn':'success')}</div>${c.note?`<div class="text-dim">${esc(c.note)}</div>`:''}<div>${badge(c.reviewStatus||'A conferir',c.reviewStatus==='Conferido'?'success':'warning')} <button class="btn btn-secondary btn-sm" data-close-detail="${esc(c.id)}">Conferir / detalhes</button></div></div>`).join(''):emptyState('📋','Nenhum turno fechado','Use Fechar turno para registrar a conferência.')}</div>`,
 bind(root){root.querySelectorAll('[data-close-detail]').forEach(b=>b.onclick=()=>closingDetail(ctx,b.dataset.closeDetail));root.querySelectorAll('[data-history-charge]').forEach(b=>b.onclick=()=>chargeDetail(ctx,b.dataset.historyCharge));root.querySelector('#pdvHistoryQ').onchange=e=>{historySearch=e.target.value;rerender();};root.querySelector('#pdvHistoryDate').onchange=e=>{historyDate=e.target.value;rerender();};root.querySelector('#pdvHistoryPay').onchange=e=>{historyPay=e.target.value;rerender();};root.querySelector('#pdvHistoryClear').onclick=()=>{historyDate=historySearch='';historyPay='Todos';rerender();};root.querySelector('#pdvExport').onclick=()=>downloadCsvRows('vendas-pdv.csv',['Código','Data','Cobrador','Ponto','Turno','Cliente','Pagamento','Total','Taxa estimada','Recebido','Pendente','Estornado','Status'],sales.map(s=>[s.code,s.date,s.operator,s.point||'',s.shiftId||'',s.buyer,s.pay,s.total,s.fee,s.received,s.pending,s.refunded,s.status]));root.querySelectorAll('[data-pdv-detail]').forEach(b=>b.onclick=()=>{const s=sales.find(s=>s.id===b.dataset.pdvDetail);openModal('Venda #'+s.code,`<div class="pdv-summary">${s.items.map(i=>`<div>${i.qty}x ${esc(i.name)} — ${fmtBRL(i.sub)}</div>`).join('')}<p>Total ${fmtBRL(s.total)} • ${esc(s.pay)} • ${esc(s.status)}</p><p>Taxa ${fmtBRL(s.fee)} • Recebido ${fmtBRL(s.received)} • Pendente ${fmtBRL(s.pending)} • Estorno ${fmtBRL(s.refunded)}</p><p>Ponto: ${esc(s.point||'Caixa geral')} · Cobrador: ${esc(s.operator)}</p><p>Referências: ${esc(s.refs.map(r=>r.code).join(', ')||'Venda avulsa')}</p></div><div class="modal-footer"><button class="btn btn-secondary" id="pdvPrint">Imprimir resumo</button></div>`,m=>m.querySelector('#pdvPrint').onclick=()=>printDocument('Venda #'+s.code,`<p>${esc(s.buyer)} • ${esc(s.pay)} • ${fmtBRL(s.total)}</p>${s.items.map(i=>`<p>${i.qty}x ${esc(i.name)} — ${fmtBRL(i.sub)}</p>`).join('')}`));});}
 };
}
/* ---------------- 1. Vendas & Conciliação PagBank ---------------- */
function viewPbVendas(ctx, allRows) {
  const { state, persist, toast, rerender, navigate } = ctx;
  const events = visibleEvents(state).filter(e => !e.cancelled);
  const rates = getMaqRates(state);

  const paidRows = allRows.filter(r => r.status === 'PAID');
  const pendRows = paidRows.filter(r => !r.reconciled);
  const waitRows = allRows.filter(r => r.status === 'WAITING');
  const doneRows = allRows.filter(r => r.reconciled);

  const filtered = pbFilter === 'pendentes' ? pendRows : pbFilter === 'aguardando' ? waitRows : pbFilter === 'conciliadas' ? doneRows : allRows;
  const totGross = round2(sum(paidRows, r => Number(r.gross_amount || 0)));
  const totFee = round2(sum(paidRows, r => Number(r.fee_amount || 0)));
  const totNet = round2(sum(paidRows, r => Number(r.net_amount || 0)));

  return {
    html: `<div class="card" style="margin-bottom:14px;padding:12px 16px;border-color:${pbStatus.configured ? 'rgba(16,185,129,.45)' : 'rgba(245,208,24,.4)'};background:${pbStatus.configured ? 'rgba(16,185,129,.07)' : 'rgba(245,208,24,.07)'};display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
      <div>
        <strong>${pbStatus.configured ? 'Integração PagBank conectada' : 'Integração bancária ainda não configurada'}</strong>
        <div class="text-muted" style="font-size:12px;margin-top:2px;">
          ${pbStatus.configured
            ? `Ambiente: ${esc(pbStatus.env)} • Confira as transações importadas antes de conciliá-las.`
            : 'Importe um CSV de demonstração da Moderninha. A integração real será configurada pelo responsável técnico.'}
        </div>
      </div>
      <div class="pill-btns">
        <label class="btn btn-primary btn-sm" style="cursor:pointer;">📥 Importar CSV PagBank<input type="file" accept=".csv,.txt" id="pbCsvIn" hidden/></label>

      </div>
    </div>

    <div class="grid-4" style="margin-bottom:16px;">
      ${kpi('Aprovado PagBank (bruto)', fmtBRL(totGross), `${paidRows.length} venda(s)`)}
      ${kpi('Taxas PagBank', fmtBRL(totFee), 'MDR descontado', totFee ? 'warning' : '')}
      ${kpi('Líquido na conta', fmtBRL(totNet), 'pronto para o Extrato', 'success')}
      ${kpi('Aguardando lançar no caixa', pendRows.length, pendRows.length ? `${fmtBRL(sum(pendRows, r => Number(r.net_amount || 0)))} líquido` : 'tudo conciliado', pendRows.length ? 'accent' : '')}
    </div>

    <div class="card">
      <div class="card-header" style="flex-wrap:wrap;gap:8px;">
        <div class="pill-btns">
          ${[
            ['pendentes', `Para lançar no caixa (${pendRows.length})`],
            ['aguardando', `Aguardando pagamento (${waitRows.length})`],
            ['conciliadas', `No Extrato (${doneRows.length})`],
            ['todas', `Todas (${allRows.length})`]
          ].map(([id, l]) => `<button type="button" class="btn btn-xs ${pbFilter === id ? 'btn-primary' : 'btn-ghost'}" data-pbf="${id}">${l}</button>`).join('')}
        </div>
        ${pendRows.length ? `<button type="button" class="btn btn-success btn-sm" id="pbApproveAll">✔ Lançar todas (${pendRows.length}) no Extrato</button>` : ''}
      </div>

      ${filtered.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Origem / Descrição</th><th>Modalidade</th><th>Vincular Evento</th><th style="text-align:right;">Líquido</th><th>Status</th><th style="text-align:right;">Ações</th></tr></thead><tbody>
        ${filtered.map(r => `<tr>
          <td style="white-space:nowrap;">${fmtDate(r.occurred_at, true)}</td>
          <td>
            <strong>${esc(r.description || 'Venda PagBank')}</strong>
            <div class="text-dim" style="font-size:11.5px;">${esc(r.terminal_name || 'Moderninha PagBank')}${r.buyer_name ? ` • ${esc(r.buyer_name)}` : ''}${r.nsu ? ` • #${esc(r.nsu)}` : ''}</div>
          </td>
          <td>${badge(r.payment_method || 'Cartão', 'neutral')}</td>
          <td>
            <select class="select" data-pb-ev="${esc(r.external_id)}" style="padding:4px 8px;font-size:12px;min-width:140px;" ${r.reconciled ? 'disabled' : ''}>
              <option value="">Geral</option>
              ${events.map(e => `<option value="${e.id}" ${r.event_id === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}
            </select>
          </td>
          <td class="tabular" style="text-align:right;white-space:nowrap;">
            <strong class="text-success">${fmtBRL(r.net_amount)}</strong>
            <div class="text-dim" style="font-size:11px;">bruto ${fmtBRL(r.gross_amount)} (−${fmtBRL(r.fee_amount)})</div>
          </td>
          <td>${r.reconciled ? badge('No Extrato ✓', 'success') : r.status === 'PAID' ? badge('Pago PagBank', 'accent') : badge(r.status==='CLOSED'?'Encerrado':'Aguardando', 'warning')}</td>
          <td><div class="pill-btns" style="justify-content:flex-end;">
            ${r.buyer_phone ? `<a class="btn btn-ghost btn-xs" target="_blank" rel="noopener" href="${waLink(r.buyer_phone, `Oi${r.buyer_name ? ' ' + r.buyer_name.split(' ')[0] : ''}! 🦁 Comprovante PagBank da Atlética Metralha (${r.description} — ${fmtBRL(r.gross_amount)}).`)}" style="text-decoration:none;">📲</a>` : ''}
            ${!r.reconciled && r.status === 'PAID' ? `<button type="button" class="btn btn-success btn-xs" data-pb-post="${esc(r.external_id)}">✔ Lançar</button>` : ''}
          </div></td>
        </tr>`).join('')}
      </tbody></table></div>` : emptyState('📡', 'Nenhuma venda PagBank neste filtro', 'Importe o CSV exportado do app PagBank/PagVendas ou acompanhe cobranças de demonstração na aba Cobranças.')}
    </div>`,
    bind(root) {
      root.querySelectorAll('[data-pbf]').forEach(b => b.addEventListener('click', () => { pbFilter = b.dataset.pbf; rerender(); }));

      root.querySelector('#pbCsvIn')?.addEventListener('change', async (e) => {
        const fl = e.target.files[0]; if (!fl) return;
        try{
         if(fl.size>5*1048576)throw Error('Arquivo muito grande (máximo 5 MB).');
         const {rows:parsed,issues}=parsePagBankCsv(await fl.text());
         const seen=new Set([...(state.pagbankImported||[]),...pbCloudRows].map(x=>x.external_id));
         const fresh=parsed.filter(x=>!seen.has(x.external_id)),duplicates=parsed.length-fresh.length;
         ctx.openModal('Revisar importação de teste',`<div class="pdv-summary"><strong>${fresh.length} registros válidos · ${issues.length} erro(s) · ${duplicates} já importado(s)</strong><p>Importar não movimenta saldo. Somente registros pagos e validados poderão ser lançados.</p></div>${issues.length?`<div class="pdv-summary"><strong>Rejeitados</strong>${issues.slice(0,50).map(x=>`<p>Linha ${x.line}: ${esc(x.reason)}</p>`).join('')}${issues.length>50?'…':''}</div>`:''}<div class="pdv-summary">${fresh.slice(0,20).map(x=>`<div class="pdv-charge-line"><span>${esc(x.external_id)} · ${esc(x.status)}</span><b>${fmtBRL(x.gross_amount)}</b></div>`).join('')}</div><div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary" id="pbImportConfirm" ${fresh.length?'':'disabled'}>Importar válidos</button></div>`,m=>m.querySelector('#pbImportConfirm').onclick=()=>{try{const next=structuredClone(state);const list=(next.pagbankImported||=[]);const known=new Set([...list,...pbCloudRows].map(x=>x.external_id));let count=0;for(const row of fresh)if(!known.has(row.external_id)){list.unshift(row);known.add(row.external_id);count++;}applyPdvNext(ctx,next);ctx.closeModal();rerender();toast(count+' registro(s) importado(s).');}catch(err){toast(err.message);}});
        }catch(err){toast(err.message);}
        e.target.value='';
      });

      const postRow = async (r) => {
        if (!r || r.reconciled) return false;
        try{
         const result=postPagBankDemoRow(state,r);applyPdvNext(ctx,result.next);r.reconciled=true;
         const cl=pbCloudRows.find(x=>x.external_id===r.external_id);
         if(cl){cl.reconciled=true;try{await markPagBankReconciled(cl.id,r.event_id||'');}catch{toast('Lançado localmente; sincronização precisa ser conferida.');}}
         return true;
        }catch(err){toast(err.message);return false;}
      };

      root.querySelectorAll('[data-pb-ev]').forEach(sel => sel.addEventListener('change', () => {
        const key=sel.dataset.pbEv,value=sel.value,r=allRows.find(x=>x.external_id===key);
        try{const next=structuredClone(state),list=(next.pagbankImported||=[]);let loc=list.find(x=>x.external_id===key);
         if(!loc&&r){loc={...r};list.unshift(loc);}if(!loc)throw Error('Registro não encontrado.');loc.event_id=value;applyPdvNext(ctx,next);r.event_id=value;const cl=pbCloudRows.find(x=>x.external_id===key);if(cl)cl.event_id=value;
        }catch(err){toast(err.message);rerender();}
      }));

      root.querySelectorAll('[data-pb-post]').forEach(b => b.addEventListener('click', async () => {
        b.disabled=true;const r=allRows.find(x=>x.external_id===b.dataset.pbPost);
        if(await postRow(r)){toast(`Líquido ${fmtBRL(r.net_amount)} lançado no Extrato!`);rerender();}else b.disabled=false;
      }));

      root.querySelector('#pbApproveAll')?.addEventListener('click', async () => {
        const btn=root.querySelector('#pbApproveAll');btn.disabled=true;let n = 0;
        for (const r of pendRows) { if (await postRow(r)) n++; }
        toast(`${n} venda(s) PagBank lançada(s) no Extrato!`); rerender();
      });
    }
  };
}

let chargeFilter='Todas',chargeSearch='';
function chargeBadge(c){const status=pdvChargeStatus(c);return badge(c.pay==='Pix parcelado'&&status==='Aprovado'?'Parcela aprovada':status,status==='Aprovado'?'success':pdvChargeOpen(c)?'warning':status==='Recusado'||status==='Cancelado'?'danger':'neutral');}
function applyPdvNext(ctx,next){
 const previous={...ctx.state};Object.assign(ctx.state,next);
 if(ctx.persist()===false){Object.assign(ctx.state,previous);throw Error('Não foi possível salvar. Tente novamente.');}
}
function actorOptions(state,selected='',optional=false){return (optional?'<option value="">Não informado</option>':'')+pdvActors(state).map(a=>`<option value="${esc(a.id)}" ${a.id===selected?'selected':''}>${esc(a.name)}</option>`).join('');}
function selectPdvActor(ctx){
 ctx.openModal('Cobrador em operação',`<p class="text-dim">Identificação operacional de teste. Não substitui login individual.</p><form id="pdvActorForm"><div class="form-group"><label class="form-label">Quem está cobrando?</label><select class="select" name="actor">${actorOptions(ctx.state,pdvActor(ctx.state).id)}</select></div><div class="modal-footer"><button class="btn btn-primary">Confirmar cobrador</button></div></form>`,m=>{
 const f=m.querySelector('#pdvActorForm');f.onsubmit=e=>{e.preventDefault();try{applyPdvNext(ctx,{...ctx.state,pdvOperatorId:f.elements.actor.value});ctx.closeModal();ctx.rerender();ctx.toast('Cobrador atualizado.');}catch(err){ctx.toast(err.message);}};
 });
}
function quickCharge(ctx){
 if(!activePdvShift(ctx.state)){openShiftModal(ctx,()=>quickCharge(ctx));return;}
 const {state,openModal,toast,rerender}=ctx,terms=ensureTerminals(state).filter(t=>t.active!==false),account=state.accounts.find(a=>a.id===(state.storeConfig?.receivingAccountId||'acc-1')&&a.active!==false);
 openModal('Cobrar valor avulso',`<div class="pdv-summary"><strong>Cobrador: ${esc(pdvActor(state).name)}</strong><div>Destino simulado: ${esc(account?.name||'Conta indisponível')}</div><div>Caixa: ${esc(activePdvShift(state).point)}</div></div><form id="pdvQuickForm"><div class="form-group"><label class="form-label">Valor (R$)</label><input class="input" name="amount" type="number" min=".01" step=".01" required placeholder="0,00"/></div><div class="form-group"><label class="form-label">Motivo da cobrança</label><input class="input" name="desc" required placeholder="Ex.: contribuição ou consumo"/></div><div class="form-group"><label class="form-label">Cliente (opcional)</label><input class="input" name="buyer" placeholder="Nome do comprador"/></div><div class="form-group"><label class="form-label">Vendedor (se diferente ou identificado)</label><select class="select" name="seller">${actorOptions(state,'',true)}</select></div><div class="form-group"><label class="form-label">Pagamento</label><select class="select" name="pay">${['Pix','Débito','Crédito 1x','Crédito 2x+'].map(p=>`<option>${p}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Maquininha (cartão)</label><select class="select" name="point"><option value="">Sem maquininha (Pix)</option>${terms.map(t=>`<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select></div><div class="modal-footer"><button class="btn btn-primary">Gerar cobrança de teste</button></div></form>`,m=>{
 const f=m.querySelector('#pdvQuickForm');f.onsubmit=e=>{e.preventDefault();const v=f.elements,amount=Number(v.amount.value),point=terms.find(t=>t.id===v.point.value),seller=pdvActors(state).find(a=>a.id===v.seller.value);try{const result=createPdvCharge(state,{requireShift:true,items:[],extra:amount,expectedTotal:amount,customDesc:v.desc.value,buyer:v.buyer.value,seller,pay:v.pay.value,point:point?.name||'Caixa geral',terminalId:point?.id||'',rate:pdvFeeRate(getMaqRates(state),v.pay.value)});applyPdvNext(ctx,result.next);rerender();chargeDetail(ctx,result.charge.id);toast('Cobrança de teste criada.');}catch(err){toast(err.message);}};
 });
}
function chargeDetail(ctx,id){
 const {state,openModal,closeModal,toast,rerender,navigate}=ctx;
 const c=(state.pdvCharges||[]).find(x=>x.id===id);if(!c){toast('Cobrança não encontrada.');return;}
 const settled=(state.pdvSales||[]).find(s=>s.id===c.saleId),evRef=settled?.refs.find(r=>r.kind==='ev'),event=evRef&&state.events.find(e=>e.id===evRef.evId),eventOrder=event?.orders.find(o=>o.id===evRef.id);
 const reconciliation=pdvReconciliationStatus(state,c),status=pdvChargeStatus(c),waiting=pdvChargeOpen(c),pix=c.pay.startsWith('Pix'),qr='METRALHA-DEMO:'+c.code+':'+Math.round(c.amount*100);
 const term=(state.pagbankTerminals||[]).find(t=>t.id===c.terminalId);
 openModal('Cobrança '+esc(c.code),`<div class="pdv-charge-detail ${waiting?'is-waiting':''}" data-charge-id="${esc(c.id)}"><div class="pdv-charge-left">
 <div class="pdv-charge-amount"><div>${chargeBadge(c)} <span class="text-dim">Demonstração</span></div><strong data-charge-total>${fmtBRL(c.amount)}</strong><strong class="pdv-charge-operator">Cobrado por ${esc(c.operator)}</strong><span>${esc(c.pay)}${c.pay==='Pix parcelado'?' · primeira parcela':''} • ${esc(c.buyer)}</span></div>
 ${waiting? `<div class="pdv-charge-payment">${pix?`<div class="pdv-demo-qr">${renderQrSvg(qr,154)}</div><strong>QR de demonstração</strong><p class="text-dim">Não pagável em aplicativos bancários.</p><button type="button" class="btn btn-secondary btn-sm" id="chargeCopy">Copiar código de teste</button>`:`<strong>${esc(term?.name||'Maquininha')}</strong><p class="text-dim">Aguardando confirmação simulada do cartão. Não houve envio à maquininha real.</p>`}<div class="pdv-charge-timer" id="chargeTimer" aria-live="off"></div></div>` : ''}
 </div><div class="pdv-charge-right">
 ${waiting?`<div class="pdv-charge-actions"><strong>Resultado do pagamento</strong><p class="text-dim">Confirme apenas a simulação. O caixa só muda após aprovação.</p><div class="form-group"><label class="form-label">Nome do pagador (pode ser outra pessoa)</label><input class="input" id="chargePayer" placeholder="Não identificado"/></div><div class="pdv-charge-buttons"><button class="btn btn-success" type="button" data-charge-resolve="Aprovado">Simular aprovação</button>${status!=='Processando'?'<button class="btn btn-secondary" type="button" data-charge-resolve="Processando">Simular processamento</button>':''}${status!=='Em análise'?'<button class="btn btn-secondary" type="button" data-charge-resolve="Em análise">Simular análise</button>':''}<button class="btn btn-secondary" type="button" data-charge-resolve="Recusado">Simular recusa</button><button class="btn btn-ghost text-danger" type="button" data-charge-resolve="Cancelado">Cancelar cobrança</button></div></div>`:''}
 ${['Recusado','Cancelado','Expirado'].includes(status)?'<button type="button" class="btn btn-primary" id="chargeRetry">Nova tentativa</button>':''}
 ${status==='Aprovado'&&c.paymentReference?`<div class="pdv-summary"><strong>Recebimento de teste</strong><div>Pagador: ${esc(c.payerName)}</div><div>Confirmado por: ${esc(c.confirmedBy)}</div><div>Destino: ${esc(c.accountName)}</div><div>Referência: <code class="pdv-ref">${esc(c.paymentReference)}</code></div><div>Crédito líquido simulado: <b>${fmtBRL(c.received)}</b></div>${reconciliation==='Divergente'?`<div>${badge('Divergente','danger')} O lançamento vinculado não confere.</div>`:c.reconciledAt?`<div>${badge('Conciliado','success')} por ${esc(c.reconciledBy)}</div>`:`<button type="button" class="btn btn-primary" id="chargeReconcile">Conferir recebimento</button>`}</div>`:''}
 <div class="pdv-summary"><strong>Itens da venda</strong>${settled?`<div>Situação financeira: ${esc(pdvSaleFinance(state,settled).status)} • A receber: ${fmtBRL(pdvSaleFinance(state,settled).pending)} • Estornado: ${fmtBRL(pdvSaleFinance(state,settled).refunded)}</div>`:''}${c.items.map(i=>`<div class="pdv-charge-line"><span>${i.qty} × ${esc(i.name)}</span><strong>${fmtBRL(i.sub)}</strong></div>`).join('')}<div class="pdv-charge-line"><span>Total da venda</span><b>${fmtBRL(c.total)}</b></div><div>Conta de destino: ${esc(c.accountName||'Não registrada na cobrança antiga')}</div><div>Vendedor: ${esc(c.sellerName||'Não informado')}</div><div>Ponto: ${esc(c.point||term?.name||'Caixa geral')}</div><div>Tentativa ${c.attempt||1}${c.previousCode?' · anterior: '+esc(c.previousCode):''}</div><div class="text-dim">${fmtDate(c.createdAt,true)}</div>${c.saleCode?`<div>Venda vinculada: #${esc(c.saleCode)}</div>`:''}</div>
 ${c.history?.length?`<div class="pdv-summary"><strong>Histórico</strong>${c.history.map(h=>`<div class="pdv-charge-line"><span>${esc(h.status)} · ${esc(h.actor)}</span><small>${fmtDate(h.at,true)}</small></div>`).join('')}</div>`:''}
 ${event&&eventOrder?ticketKitHtml(event,eventOrder):''}
 ${c.draft?.proof?'<button type="button" class="btn btn-secondary" id="chargeProof">Ver comprovante anexado</button>':''}
 </div>
 <div class="modal-footer"><button class="btn btn-secondary" type="button" id="chargeRefresh">Atualizar</button><button class="btn btn-secondary" type="button" id="chargeQueue">Cobranças</button>${status==='Aprovado'?'<button class="btn btn-secondary" type="button" id="chargeReceipt">Imprimir resumo</button>':''}<button class="btn btn-primary" type="button" data-close-modal>Fechar</button></div></div>`,m=>{
 const el=m.querySelector('[data-charge-id]'),timer=m.querySelector('#chargeTimer');
 if(timer){let handle;const tick=()=>{if(!el.isConnected){clearInterval(handle);return;}const seconds=Math.max(0,Math.ceil((Date.parse(c.expiresAt)-Date.now())/1000));timer.textContent=seconds?'Expira em '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):'Cobrança expirada';if(!seconds){el.querySelectorAll('[data-charge-resolve]').forEach(b=>b.disabled=true);clearInterval(handle);}};handle=setInterval(tick,1000);tick();}
 if(event&&eventOrder)bindTicketKit(m,event,eventOrder,toast);
 m.querySelector('#chargeProof')?.addEventListener('click',()=>openProofModal(openModal,c.draft.proof,'Comprovante anexado'));
 m.querySelector('#chargeCopy')?.addEventListener('click',()=>copyText(qr,toast));
 m.querySelector('#chargeRefresh').onclick=()=>chargeDetail(ctx,id);
 m.querySelector('#chargeQueue').onclick=()=>{closeModal();navigate('maquininha','cobrancas');};
 m.querySelector('#chargeRetry')?.addEventListener('click',()=>{try{const r=retryPdvCharge(state,id);applyPdvNext(ctx,r.next);rerender();chargeDetail(ctx,r.charge.id);}catch(err){toast(err.message);}});
 m.querySelector('#chargeReconcile')?.addEventListener('click',()=>reconcileDetail(ctx,c));
 m.querySelector('#chargeReceipt')?.addEventListener('click',()=>printDocument('COMPROVANTE DEMONSTRATIVO — venda #'+c.saleCode,`<p>Sem pagamento bancário real.</p><p>Cobrador: ${esc(c.operator)} • Pagador: ${esc(c.payerName||'Não informado')} • Vendedor: ${esc(c.sellerName||'Não informado')}</p><p>Conta: ${esc(c.accountName||'Não registrada')} • Referência: ${esc(c.paymentReference||'Não registrada')} • Líquido: ${fmtBRL(c.received||0)}</p><p>${esc(c.code)} • ${esc(c.buyer)} • ${esc(c.pay)}</p><p>Valor confirmado: ${fmtBRL(c.amount)} • Total da venda: ${fmtBRL(c.total)}</p>${c.items.map(i=>`<p>${i.qty} × ${esc(i.name)} — ${fmtBRL(i.sub)}</p>`).join('')}`));
 m.querySelectorAll('[data-charge-resolve]').forEach(b=>b.onclick=()=>{try{const result=resolvePdvCharge(state,id,b.dataset.chargeResolve,Date.now(),{payer:m.querySelector('#chargePayer')?.value});applyPdvNext(ctx,result.next);rerender();chargeDetail(ctx,id);toast('Cobrança: '+result.charge.status+'.');}catch(err){toast(err.message);}});
 },true);
}
function reconcileDetail(ctx,c){
 ctx.openModal('Conferência de recebimento simulado',`<div class="pdv-summary"><strong>Extrato de teste · ${esc(c.accountName)}</strong><div>Referência: <code class="pdv-ref">${esc(c.paymentReference)}</code></div><div>Valor líquido: ${fmtBRL(c.received)}</div><div>Não é um extrato bancário real. A conciliação não movimenta o saldo novamente.</div></div><form id="pdvReconcileForm"><div class="form-group"><label class="form-label">Referência do recebimento</label><input class="input" name="reference" required/></div><div class="form-group"><label class="form-label">Valor líquido recebido</label><input class="input" name="amount" type="number" min="0" step=".01" required/></div><div class="form-group"><label class="form-label">Conta conferida</label><select class="select" name="accountId" required><option value="">Selecione a conta</option>${ctx.state.accounts.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}</select></div><div class="modal-footer"><button type="button" class="btn btn-secondary" id="pdvReconcileFill">Usar dados de teste</button><button class="btn btn-primary">Conciliar</button></div></form>`,m=>{
 const f=m.querySelector('#pdvReconcileForm'),v=f.elements;m.querySelector('#pdvReconcileFill').onclick=()=>{v.reference.value=c.paymentReference;v.amount.value=c.received;v.accountId.value=c.accountId;};f.onsubmit=e=>{e.preventDefault();try{const r=reconcilePdvCharge(ctx.state,c.id,{reference:v.reference.value,amount:v.amount.value,accountId:v.accountId.value});applyPdvNext(ctx,r.next);ctx.rerender();chargeDetail(ctx,c.id);ctx.toast('Recebimento conciliado sem duplicar o crédito.');}catch(err){ctx.toast(err.message);}};
 });
}
function viewPdvCharges(ctx){
 const {state,rerender,navigate}=ctx;
 const all=state.pdvCharges||[],waiting=all.filter(c=>pdvChargeOpen(c)),approved=all.filter(c=>pdvChargeStatus(c)==='Aprovado');
 const rows=all.filter(c=>(chargeFilter==='Todas'||pdvReconciliationStatus(state,c)===chargeFilter||pdvChargeStatus(c)===chargeFilter)&&[c.code,c.saleCode,c.buyer,c.pay,c.operator,c.payerName,c.sellerName,c.paymentReference,...(c.items||[]).map(i=>i.name)].join(' ').toLowerCase().includes(chargeSearch.toLowerCase()));
 return {html:`<div class="grid-3 pdv-charge-kpis">${kpi('Aguardando',waiting.length,fmtBRL(sum(waiting,c=>c.amount)),'warning')}${kpi('Pagamentos aprovados',approved.length,fmtBRL(sum(approved,c=>c.amount)),'success')}${kpi('A conferir / divergentes',approved.filter(c=>['A conferir','Divergente'].includes(pdvReconciliationStatus(state,c))).length,fmtBRL(sum(approved.filter(c=>['A conferir','Divergente'].includes(pdvReconciliationStatus(state,c))),c=>c.received)))}</div>
 <div class="card"><div class="card-header"><div><div class="card-title">Central de cobranças</div><div class="card-subtitle">Acompanhe pagamentos e confira o recebimento pelo código da cobrança.</div></div><div class="pill-btns"><button class="btn btn-secondary btn-sm" id="chargeExport" type="button">CSV</button><button class="btn btn-primary" id="chargeNew" type="button">+ Nova venda</button></div></div>
 <div class="pdv-charge-tools"><input class="input" id="chargeSearch" value="${esc(chargeSearch)}" placeholder="Buscar código, cliente, produto ou operador"/><select class="select" id="chargeFilter">${['Todas','Aguardando','Processando','Em análise','Aprovado','A conferir','Conciliado','Divergente','Recusado','Cancelado','Expirado'].map(s=>`<option ${chargeFilter===s?'selected':''}>${s}</option>`).join('')}</select><button class="btn btn-secondary" id="chargeSearchGo" type="button">Buscar</button><button class="btn btn-ghost" id="chargeClear" type="button">Limpar</button></div>
 <div class="pdv-charge-list">${rows.length?rows.map(c=>`<div class="pdv-charge-row"><div><strong>${esc(c.operator)}</strong><div class="text-dim">Cobrador · ${esc(c.code)} · ${fmtDate(c.createdAt,true)}</div></div><div>${esc(c.pay)}<div class="text-dim">Cliente: ${esc(c.buyer)}</div></div><strong class="tabular">${fmtBRL(c.amount)}</strong><div>${chargeBadge(c)}${c.status==='Aprovado'&&c.paymentReference?'<div class="text-dim">'+pdvReconciliationStatus(state,c)+'</div>':''}</div><button class="btn btn-secondary btn-sm" type="button" data-charge-open="${esc(c.id)}">${pdvChargeOpen(c)?'Reabrir cobrança':'Detalhes'}</button></div>`).join(''):emptyState('','Nenhuma cobrança neste filtro','Crie uma venda Pix ou cartão no ponto de venda.')}</div></div>`,
 bind(root){root.querySelector('#chargeExport').onclick=()=>downloadCsvRows('cobrancas-pdv.csv',['Código','Data','Cobrador','Vendedor','Cliente','Pagador','Pagamento','Valor','Total da venda','Situação','Venda vinculada','Conta destino','Referência','Recebido líquido','Conciliação','Conciliado por','Turno','Ponto','Ambiente'],rows.map(c=>[c.code,c.createdAt,c.operator,c.sellerName||'',c.buyer,c.payerName||'',c.pay,c.amount,c.total,pdvChargeStatus(c),c.saleCode||'',c.accountName||'',c.paymentReference||'',c.received??'',pdvReconciliationStatus(state,c),c.reconciledBy||'',c.shiftId||'',c.point||'','Demonstração']));root.querySelector('#chargeNew').onclick=()=>navigate('maquininha','cobrar');root.querySelector('#chargeFilter').onchange=e=>{chargeFilter=e.target.value;rerender();};const search=()=>{chargeSearch=root.querySelector('#chargeSearch').value;rerender();};root.querySelector('#chargeSearchGo').onclick=search;root.querySelector('#chargeSearch').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();search();}};root.querySelector('#chargeClear').onclick=()=>{chargeSearch='';chargeFilter='Todas';rerender();};root.querySelectorAll('[data-charge-open]').forEach(b=>b.onclick=()=>chargeDetail(ctx,b.dataset.chargeOpen));}};
}
/* ---------------- 2. Ponto de Venda Unificado (mesmo motor de Eventos e Lojinha) ---------------- */
function viewPbCobrar(ctx) {
  return renderUnifiedPdv(ctx, { defaultCatalog: 'maq' });
}

/* ============================================================================
   MOTOR ÚNICO DE PONTO DE VENDA (UNIFICADO: EVENTOS + LOJINHA + MAQUININHA)
   Usado identicamente em:
   - Eventos & Ingressos -> Ponto de venda (viewPdvEventos)
   - Lojinha da Metralha -> Ponto de venda (viewPdvLojinha)
   - Maquininha • PagBank -> Ponto de Venda Unificado (viewPbCobrar)
   ============================================================================ */
let uPdv = {
  lastCtx: '',
  catalog: 'eventos', // 'eventos' | 'lojinha' | 'maq'
  evId: '',
  channel: 'PDV', // 'PDV' | 'Externa'
  search: '',
  isSocio: false,
  items: [], // [{ key, kind: 'ev_lot'|'ev_combo'|'shop'|'maq', evId?, typeId?, comboId?, productId?, option?, prodId?, name, sub, unit, qty }]
  customDesc: '',
  customAmt: '',
  discount: '',
  buyer: '',
  cpf: '',
  phone: '',
  promoterId: '',
  pay: 'Pix',
  instN: 2,
  terminalId: '',
  deliveredNow: true,
  cashIn: '',
  proof: '',
  done: null, variants: {}
};

const PAY_METHODS = [
  { id: 'Pix', label: '⚡ Pix', hint: 'À vista / QR' },
  { id: 'Pix parcelado', label: '🗓️ Pix parcelado', hint: '2x a 4x' },
  { id: 'Débito', label: '💳 Débito', hint: 'Maquininha' },
  { id: 'Crédito 1x', label: '💳 Crédito 1x', hint: 'Maquininha' },
  { id: 'Crédito 2x+', label: '💳 Crédito parc.', hint: 'Maquininha' },
  { id: 'Dinheiro', label: '💵 Dinheiro', hint: 'Com troco' }
];

function pdvFeeRate(rates, pay) {
  if (pay === 'Débito') return Number(rates.debito || 0);
  if (pay === 'Crédito 1x') return Number(rates.credito1x || 0);
  if (pay === 'Crédito 2x+') return Number(rates.creditoParc || 0);
  return 0;
}

function renderUnifiedPdv(ctx, opts = {}) {
  const { state, persist, toast, rerender, openModal, closeModal } = ctx;
  const ctxKey = `${opts.defaultCatalog || 'maq'}:${opts.forcedEvId || ''}`;
  if (uPdv.lastCtx !== ctxKey) {
    uPdv.lastCtx = ctxKey;
    uPdv.catalog = opts.defaultCatalog || 'maq';
    if (opts.forcedEvId) uPdv.evId = opts.forcedEvId;
    uPdv.done = null;
  }

  const events = visibleEvents(state).filter(e => !e.cancelled);
  const maqProds = ensureMaqProducts(state);
  const terms = ensureTerminals(state).filter(t => t.active !== false);
  const rates = getMaqRates(state);
  const shopAll = (state.products || []).filter(p => p.published !== false);

  const activeEv = events.find(e => e.id === (uPdv.evId || opts.forcedEvId || state.activeEventId)) || events[0] || null;
  if (activeEv) uPdv.evId = activeEv.id;
  if (!uPdv.terminalId && terms[0]) uPdv.terminalId = terms[0].id;

  // ---------- TELA DE CONCLUSÃO UNIFICADA ----------
  if (uPdv.done) {
    const d = uPdv.done;
    const doneEv = d.evId ? state.events.find(e => e.id === d.evId) : null;
    const doneEvOrder = doneEv && d.evOrderId ? doneEv.orders.find(o => o.id === d.evOrderId) : null;
    const doneShopOrder = d.shopOrderId ? (state.orders || []).find(o => o.id === d.shopOrderId) : null;
    const receiptText = [
      `Oi${d.buyer ? ' ' + d.buyer.split(' ')[0] : ''}! 🦁`,
      `Resumo da sua compra na Atlética Metralha:`,
      ...(d.summaryItems || []).map(i => `• ${i.qty}x ${i.name} — ${fmtBRL(i.sub)}`),
      `Total: ${fmtBRL(d.total)} (${d.pay})`,
      d.pbResult?.url ? `\nPague ou envie o comprovante aqui:\n${d.pbResult.url}` : '',
      d.pbResult?.qrText ? `\nPix Copia e Cola:\n${d.pbResult.qrText}` : ''
    ].filter(Boolean).join('\n');

    return {
      html: `<div class="card" style="max-width:760px;margin:0 auto;">
        <div class="card-header" style="border-bottom:1px solid var(--border-subtle);padding-bottom:14px;margin-bottom:14px;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-size:24px;">${d.pending ? '📲' : '✅'}</span>
              <h3 style="margin:0;">${d.pending ? 'Pedido gerado — Aguardando pagamento' : 'Venda de demonstração registrada'}</h3>
            </div>
            <div class="text-dim" style="font-size:13px;margin-top:4px;">
              ${esc(d.buyer || 'Cliente balcão')} • ${esc(d.channel === 'Externa' ? 'Venda externa' : 'Caixa presencial')} • ${esc(d.pay)}
              ${d.fee > 0 ? ` • Taxa ${fmtBRL(d.fee)} (Líquido ${fmtBRL(d.net)})` : ''}
              ${d.change > 0 ? ` • Troco ${fmtBRL(d.change)}` : ''}
            </div>
          </div>
          <strong class="tabular text-success" style="font-size:22px;">${fmtBRL(d.total)}</strong>
        </div>

        <div style="background:var(--bg-elevated);border-radius:10px;padding:12px;margin-bottom:14px;font-size:13px;">
          ${(d.summaryItems || []).map(i => `<div style="display:flex;justify-content:space-between;padding:3px 0;"><span>${i.qty}x ${esc(i.name)}</span><strong class="tabular">${fmtBRL(i.sub)}</strong></div>`).join('')}
          ${d.discount > 0 ? `<div style="display:flex;justify-content:space-between;padding:3px 0;color:var(--success);"><span>Desconto</span><strong class="tabular">− ${fmtBRL(d.discount)}</strong></div>` : ''}
        </div>

        ${d.pbResult ? (
          d.pbResult.mode === 'pagbank_api'
            ? `<div style="text-align:center;background:#f8fafc;color:#0f172a;border-radius:14px;padding:16px;border:1px solid #cbd5e1;margin-bottom:14px;">
                <div style="font-size:11.5px;font-weight:700;color:#059669;text-transform:uppercase;">🟢 Pedido PagBank API #${esc(d.pbResult.referenceId)}</div>
                <div style="font-size:24px;font-weight:800;margin:4px 0;" class="tabular">${fmtBRL(d.pbResult.amount)}</div>
                <div style="display:inline-block;background:#fff;padding:8px;border-radius:12px;margin:6px 0;">${renderQrSvg(d.pbResult.qrText, 180)}</div>
                <div style="display:flex;gap:6px;margin-top:8px;">
                  <input readonly class="input" value="${esc(d.pbResult.qrText)}" style="font-family:monospace;font-size:11px;background:#fff;color:#0f172a;"/>
                  <button type="button" class="btn btn-primary btn-sm" id="uPdvCopyQr">Copiar Pix</button>
                </div>
              </div>`
            : `<div style="margin-bottom:14px;">
                ${pixCheckoutCardHtml(state, { amount: d.pbResult.amount, txid: d.pbResult.code, description: d.pbResult.desc })}
                <div class="form-group" style="margin-top:10px;"><label class="form-label">Link público com QR Pix + envio de comprovante</label>
                  <div style="display:flex;gap:6px;"><input class="input" readonly value="${esc(d.pbResult.url)}"/><button type="button" class="btn btn-secondary btn-sm" id="uPdvCopyUrl">🔗 Copiar link</button></div>
                </div>
              </div>`
        ) : ''}

        ${doneEv && doneEvOrder ? `<div style="margin-bottom:14px;">
          ${ticketKitHtml(doneEv, doneEvOrder)}
          ${doneEvOrder.installments ? `<div style="margin-top:12px;">Parcelas: ${doneEvOrder.installments.map(i=>fmtBRL(i.amount)+' ('+esc(i.status)+')').join(' • ')}</div>` : ''}
        </div>` : ''}

        ${doneShopOrder && doneShopOrder.installments ? `<div style="margin-bottom:14px;">Parcelas: ${doneShopOrder.installments.map(i=>fmtBRL(i.amount)+' ('+esc(i.status)+')').join(' • ')}</div>` : ''}

        <div class="pdv-bar" style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;justify-content:space-between;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${d.saleCode? `<button type="button" class="btn btn-secondary" id="uPdvReceipt">Imprimir resumo #${esc(d.saleCode)}</button>`:''}
            ${d.phone ? `<a class="btn btn-secondary" target="_blank" rel="noopener" href="${waLink(d.phone, receiptText)}">📲 Enviar no WhatsApp</a>` : ''}
            ${d.proof ? `<button type="button" class="btn btn-secondary" id="uPdvViewProof">📎 Ver comprovante</button>` : ''}
          </div>
          <button type="button" class="btn btn-primary" id="uPdvNewSale">＋ Nova venda</button>
        </div>
      </div>`,
      bind(root) {
        bindPixCheckoutCard(root, toast);
        if (doneEv && doneEvOrder) {
          bindTicketKit(root, doneEv, doneEvOrder, toast);
        }

        root.querySelector('#uPdvCopyQr')?.addEventListener('click', () => copyText(d.pbResult?.qrText || '', toast));
        root.querySelector('#uPdvCopyUrl')?.addEventListener('click', () => copyText(d.pbResult?.url || '', toast));
        root.querySelector('#uPdvViewProof')?.addEventListener('click', () => openProofModal(openModal, d.proof, `Comprovante — ${d.buyer || 'Venda'}`));
        root.querySelector('#uPdvReceipt')?.addEventListener('click',()=>printDocument('Venda de demonstração #'+d.saleCode,`<p>${esc(d.buyer)} • ${esc(d.pay)} • ${fmtBRL(d.total)}</p>${d.summaryItems.map(i=>`<p>${i.qty}x ${esc(i.name)} — ${fmtBRL(i.sub)}</p>`).join('')}`));
        root.querySelector('#uPdvNewSale')?.addEventListener('click', () => { uPdv.done = null; rerender(); });
      }
    };
  }

  // ---------- CÁLCULO DE PREÇOS & CARRINHO UNIFICADO ----------
  const resolvedItems = uPdv.items.map(it => {
    let unit = Number(it.unit || 0);
    if (it.kind === 'ev_lot') {
      const evObj = state.events.find(e => e.id === it.evId);
      const t = evObj?.ticketTypes.find(x => x.id === it.typeId);
      const l = t && currentLot(t, 'presencial');
      if (l) unit = lotPrice(l, uPdv.isSocio);
    } else if (it.kind === 'shop') {
      const p = (state.products || []).find(x => x.id === it.productId);
      if(p)unit=priceInfo(p,uPdv.isSocio).final;
    } else if(it.kind==='maq'){const p=maqProds.find(x=>x.id===it.prodId);if(p)unit=p.price;}
    return { ...it, unit, sub: round2(unit * it.qty) };
  });

  const extraAmt = Math.max(0, money(uPdv.customAmt));
  const rawSubtotal = round2(sum(resolvedItems, i => i.sub) + extraAmt);
  const discVal = Math.min(rawSubtotal, Math.max(0, money(uPdv.discount)));
  const total = round2(Math.max(0, rawSubtotal - discVal));
  const feePct = pdvFeeRate(rates, uPdv.pay);
  const feeAmt = round2(total * (feePct / 100));
  const netAmt = round2(total - feeAmt);
  const cashInNum = Math.max(0, money(uPdv.cashIn));
  const changeAmt = uPdv.pay === 'Dinheiro' && cashInNum > total ? round2(cashInNum - total) : 0;

  const hasEvItems = resolvedItems.some(i => i.kind === 'ev_lot' || i.kind === 'ev_combo');
  const hasShopItems = resolvedItems.some(i => i.kind === 'shop');
  const isCardPay = ['Débito', 'Crédito 1x', 'Crédito 2x+'].includes(uPdv.pay);
  const totalQty = sum(resolvedItems, i => i.qty) + (extraAmt > 0 ? 1 : 0);
  const qtyOf = (key) => uPdv.items.find(i => i.key === key)?.qty || 0;

  const openNewMaqProd = (product=null) => {
    openModal(product?'Editar produto':'+ Novo produto', `<form id="uMpForm">
      <div class="form-group"><label class="form-label">Nome do produto *</label><input class="input" name="name" required value="${esc(product?.name||'')}" placeholder="Nome do produto"/></div>
      <div class="grid-2">
        <div class="form-group"><label class="form-label">Preço (R$) *</label><input class="input" type="number" step="0.01" min="0.5" name="price" required value="${product?.price??''}"/></div>
        <div class="form-group"><label class="form-label">Categoria</label><select class="select" name="category">${['Bar / Bebidas', 'Fichas', 'Combos', 'Lojinha', 'Eventos'].map(c => `<option ${product?.category===c?'selected':''}>${c}</option>`).join('')}</select></div>
      </div>
      <label class="chip"><input type="checkbox" name="active" ${product?.active!==false?'checked':''}/> Disponível para venda</label>
      <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar produto</button></div>
    </form>`, (m) => {
      m.querySelector('#uMpForm').addEventListener('submit', (e) => {
        e.preventDefault(); const fd = new FormData(e.target);
        const name=String(fd.get('name')).trim(),price=round2(fd.get('price'));if(!name||price<.5){toast('Informe nome e preço válido.');return;}const fields={name,price,category:String(fd.get('category')||'Bar / Bebidas'),active:fd.has('active')};if(product)Object.assign(product,fields);else maqProds.unshift({id:uid('mp'),sold:0,...fields});
        if(persist()===false)return; closeModal(); toast('Produto adicionado!'); rerender();
      });
    });
  };

  const manageMaqProducts=()=>openModal('Produtos do caixa',`<div class="stack-16"><button class="btn btn-primary" id="newMaqProduct" type="button">+ Novo produto</button>${maqProds.map(p=>`<div class="pdv-charge-line"><div><strong>${esc(p.name)}</strong><div class="text-dim">${fmtBRL(p.price)} • ${p.active===false?'Pausado':'Ativo'}</div></div><button class="btn btn-secondary btn-sm" type="button" data-edit-mp="${esc(p.id)}">Editar</button></div>`).join('')}</div>`,m=>{m.querySelector('#newMaqProduct').onclick=()=>openNewMaqProd();m.querySelectorAll('[data-edit-mp]').forEach(b=>b.onclick=()=>openNewMaqProd(maqProds.find(p=>p.id===b.dataset.editMp)));});
  // ---------- CATÁLOGO ESQUERDO ----------
  const qLower = uPdv.search.trim().toLowerCase();
  let catalogHtml = '';

  if (uPdv.catalog === 'eventos') {
    if (!activeEv) {
      catalogHtml = emptyState('🎟️', 'Nenhum evento ativo', 'Crie um evento em Eventos & Ingressos para vender aqui.');
    } else {
      const lotsHtml = (activeEv.ticketTypes || []).map(t => {
        if (qLower && !t.name.toLowerCase().includes(qLower)) return '';
        const l = currentLot(t, 'presencial') || currentLot(t, 'online');
        const k = `evl:${activeEv.id}:${t.id}`;
        const q = qtyOf(k);
        const price = l ? lotPrice(l, uPdv.isSocio) : 0;
        const left = l ? (l.infinite?Infinity:Math.max(0,(l.qty||0)-(l.sold||0))) : 0;
        return `<div class="pdv-tile ${l ? '' : 'disabled'}" style="${q > 0 ? 'border-color:var(--accent);box-shadow:0 0 0 1px var(--accent);' : ''}">
          <strong>${esc(t.name)}</strong>
          <div class="text-dim" style="font-size:12px;">${l ? `${esc(l.name)} • ${left===Infinity?'ilimitado':left+' disp.'}` : 'Esgotado'}</div>
          <div class="tabular" style="font-weight:700;font-size:15px;margin:4px 0;">${l ? fmtBRL(price) : '—'}</div>
          ${l ? `<div class="qty-ctrl">
            <button type="button" data-u-evl="${esc(activeEv.id)}|${esc(t.id)}|-1">−</button>
            <span>${q}</span>
            <button type="button" data-u-evl="${esc(activeEv.id)}|${esc(t.id)}|1" ${q>=left?'disabled':''}>+</button>
          </div>` : ''}
        </div>`;
      }).join('');
      const combosHtml = (activeEv.combos || []).filter(c => c.active !== false && (!qLower || c.name.toLowerCase().includes(qLower))).map(c => {
        const k = `evc:${activeEv.id}:${c.id}`;
        const q = qtyOf(k);
        return `<div class="pdv-tile" style="${q > 0 ? 'border-color:var(--accent);box-shadow:0 0 0 1px var(--accent);' : ''}">
          <strong>🎁 ${esc(c.name)}</strong>
          <div class="text-dim" style="font-size:12px;">Combo promocional</div>
          <div class="tabular" style="font-weight:700;font-size:15px;margin:4px 0;">${fmtBRL(c.price)}</div>
          <div class="qty-ctrl">
            <button type="button" data-u-evc="${esc(activeEv.id)}|${esc(c.id)}|-1">−</button>
            <span>${q}</span>
            <button type="button" data-u-evc="${esc(activeEv.id)}|${esc(c.id)}|1">+</button>
          </div>
        </div>`;
      }).join('');
      catalogHtml = `
        <div class="form-group" style="margin-bottom:10px;">
          <select class="select" id="uPdvEvSel">${events.map(e => `<option value="${e.id}" ${e.id === activeEv.id ? 'selected' : ''}>🎉 ${esc(e.name)} (${fmtDate(e.date)})</option>`).join('')}</select>
        </div>
        <div class="pdv-grid">${lotsHtml}${combosHtml}</div>`;
    }
  } else if (uPdv.catalog === 'lojinha') {
    const filteredShop = shopAll.filter(p => !qLower || p.name.toLowerCase().includes(qLower) || (p.category || '').toLowerCase().includes(qLower));
    catalogHtml = filteredShop.length ? `<div class="pdv-grid">${filteredShop.map(p => {
      const pi = priceInfo(p);
      const price = priceInfo(p,uPdv.isSocio).final;
      const opts = optionList(p);
      const stk = totalStock(p);
      const totalProdQ = sum(uPdv.items.filter(i => i.kind === 'shop' && i.productId === p.id), i => i.qty);const selection=uPdv.variants[p.id]||{};
      return `<div class="pdv-tile ${stk <= 0 ? 'disabled' : ''}" style="${totalProdQ > 0 ? 'border-color:var(--accent);box-shadow:0 0 0 1px var(--accent);' : ''}">
        <strong>${esc(p.name)}</strong>
        <div class="text-dim" style="font-size:11.5px;">${esc(p.category || 'Lojinha')} • ${stk === Infinity ? 'Sob encomenda' : stk + ' est.'}</div>
        <div class="tabular" style="font-weight:700;font-size:15px;margin:4px 0;">${fmtBRL(price)}</div>
        ${opts.length>1 || opts[0]!=='Único' ? `<select class="select" data-u-shop-opt="${p.id}" style="min-height:32px;padding:4px 8px;font-size:12px;margin-bottom:6px;">
          ${opts.map(o => `<option value="${esc(o)}" ${selection.option===o?'selected':''}>${esc(o)} (${stk===Infinity?'encomenda':stockOf(p,o)})</option>`).join('')}
        </select>` : ''}
        ${p.colors?.length>1?`<select class="select" data-u-shop-color="${p.id}" aria-label="Cor de ${esc(p.name)}" style="min-height:32px;padding:4px 8px;font-size:12px;margin-bottom:6px;">${p.colors.map(c=>`<option value="${esc(c)}" ${selection.color===c?'selected':''}>${esc(c)}</option>`).join('')}</select>`:''}
        <div class="qty-ctrl">
          <button type="button" data-u-shop="${p.id}|-1">−</button>
          <span>${totalProdQ}</span>
          <button type="button" data-u-shop="${p.id}|1">+</button>
        </div>
      </div>`;
    }).join('')}</div>` : emptyState('👕', 'Nenhum produto encontrado', 'Limpe a busca ou cadastre produtos na Lojinha.');
  } else {
    const filteredMaq = maqProds.filter(p => p.active !== false && (!qLower || p.name.toLowerCase().includes(qLower) || (p.category || '').toLowerCase().includes(qLower)));
    catalogHtml = filteredMaq.length ? `<div class="pdv-grid">${filteredMaq.map(p => {
      const k = `maq:${p.id}`;
      const q = qtyOf(k);
      return `<div class="pdv-tile" style="${q > 0 ? 'border-color:var(--accent);box-shadow:0 0 0 1px var(--accent);' : ''}">
        <strong>${esc(p.name)}</strong>
        <div class="text-dim" style="font-size:11.5px;">${esc(p.category || 'Bar')}</div>
        <div class="tabular" style="font-weight:700;font-size:15px;margin:4px 0;">${fmtBRL(p.price)}</div>
        <div class="qty-ctrl">
          <button type="button" data-u-maq="${p.id}|-1" ${q===0?'disabled':''} aria-label="Diminuir ${esc(p.name)}">−</button>
          <span>${q}</span>
          <button type="button" data-u-maq="${p.id}|1" aria-label="Adicionar ${esc(p.name)}">+</button>
        </div>
      </div>`;
    }).join('')}</div>` : emptyState('📦', 'Nenhum produto da Maquininha', 'Abra Produtos do caixa para adicionar.');
  }

  return {
    html: `<div class="pdv-charge-strip"><div><strong>Cobranças em aberto</strong><span class="text-dim"> ${(state.pdvCharges||[]).filter(c=>pdvChargeOpen(c)).length} aguardando pagamento</span></div><div class="pill-btns">${activePdvShift(state)?`<span class="text-dim">${esc(activePdvShift(state).point)}</span>`:'<button class="btn btn-primary btn-sm" id="uPdvOpen" type="button">Abrir turno</button>'}<button class="btn btn-secondary btn-sm" id="uPdvCharges" type="button">Ver cobranças</button></div></div><div class="grid-2 pdv-unified" style="grid-template-columns:1.3fr 1fr;align-items:start;gap:16px;">
      <!-- ESQUERDA: CATÁLOGO UNIFICADO -->
      <div class="card">
        <div class="card-header" style="gap:8px;margin-bottom:12px;">
          <div>
            <div class="card-title">🛒 Ponto de Venda Unificado</div>
            <div class="card-subtitle">Eventos, Lojinha e Maquininha • demonstração</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <label class="chip" style="cursor:pointer;margin:0;"><input type="checkbox" id="uPdvSocio" ${uPdv.isSocio ? 'checked' : ''}/> Preço de sócio</label>
            <button type="button" class="btn btn-secondary btn-xs" id="uPdvAddProd">Produtos do caixa</button>
          </div>
        </div>

        <div class="seg" style="margin-bottom:10px;">
          <button type="button" class="${uPdv.catalog === 'eventos' ? 'active' : ''}" data-u-cat="eventos">🎟️ Ingressos</button>
          <button type="button" class="${uPdv.catalog === 'lojinha' ? 'active' : ''}" data-u-cat="lojinha">👕 Lojinha (${shopAll.length})</button>
          <button type="button" class="${uPdv.catalog === 'maq' ? 'active' : ''}" data-u-cat="maq">📦 Maquininha (${maqProds.length})</button>
        </div>

        <div style="margin-bottom:12px;">
          <div class="pdv-tools"><input class="input" id="uPdvSearch" value="${esc(uPdv.search)}" placeholder="Buscar ingresso, camiseta, caneca, bebida..."/><button class="btn btn-secondary btn-sm" type="button" id="uPdvSearchGo">Buscar</button><button class="btn btn-secondary btn-sm" type="button" id="uPdvSearchClear">Limpar</button></div>
        </div>

        ${catalogHtml}

        <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border-subtle);">
          <div class="form-label" style="margin-bottom:6px;">Somar valor avulso (opcional)</div>
          <div class="grid-2">
            <input class="input" id="uPdvCustomDesc" value="${esc(uPdv.customDesc)}" placeholder="Descrição (ex.: Combo especial)"/>
            <input class="input" type="number" step="0.01" min="0" id="uPdvCustomAmt" value="${esc(uPdv.customAmt)}" placeholder="Valor (R$)"/>
          </div><button type="button" class="btn btn-secondary btn-sm" id="uPdvApplyExtra" style="margin-top:8px">Aplicar valor avulso</button>
        </div>
      </div>

      <!-- DIREITA: FECHAMENTO COMPLETO -->
      <div class="card" id="uPdvCheckout">
        <div class="card-header" style="margin-bottom:10px;">
          <div>
            <div class="card-title">${uPdv.channel === 'Externa' ? '📲 Fechar Venda Externa' : '⚡ Fechar Caixa'}</div>
            <div class="card-subtitle">${totalQty} item(ns) no carrinho</div>
          </div>
          <strong class="tabular text-success" id="uPdvLiveTotal" style="font-size:22px;">${fmtBRL(total)}</strong>
        </div>

        <div class="seg" style="margin-bottom:12px;">
          <button type="button" class="${uPdv.channel === 'PDV' ? 'active' : ''}" data-u-ch="PDV">⚡ Caixa presencial</button>
          <button type="button" class="${uPdv.channel === 'Externa' ? 'active' : ''}" data-u-ch="Externa">📲 Venda externa (WhatsApp)</button>
        </div>

        ${(resolvedItems.length || extraAmt > 0) ? `<div style="background:var(--bg-elevated);border-radius:10px;padding:10px 12px;margin-bottom:12px;font-size:12.5px;">
          ${resolvedItems.map(i => `<div style="display:flex;justify-content:space-between;gap:8px;padding:2px 0;">
            <span>${i.qty}x ${esc(i.name)}${i.option ? ` (${esc(i.option)})` : ''}</span>
            <div style="display:flex;align-items:center;gap:7px"><strong class="tabular">${fmtBRL(i.sub)}</strong><button type="button" class="btn btn-ghost btn-xs" data-u-line-remove="${esc(i.key)}" aria-label="Remover ${esc(i.name)}">✕</button></div>
          </div>`).join('')}
          ${extraAmt > 0 ? `<div style="display:flex;justify-content:space-between;padding:2px 0;"><span>${esc(uPdv.customDesc || 'Valor avulso')}</span><strong class="tabular">${fmtBRL(extraAmt)}</strong></div>` : ''}
          <div id="uPdvDiscountLine" style="display:${discVal>0?'flex':'none'};justify-content:space-between;padding:2px 0;color:var(--success);"><span>Desconto</span><strong class="tabular">− ${fmtBRL(discVal)}</strong></div>
          <div style="text-align:right;margin-top:6px;"><button type="button" class="btn btn-ghost btn-xs" id="uPdvClear">Limpar carrinho</button></div>
        </div>` : ''}

        <form id="uPdvForm">
          <div class="grid-2">
            <div class="form-group"><label class="form-label">Vendedor (opcional)</label><select class="select" name="sellerId">${actorOptions(state,uPdv.sellerId||'',true)}</select><small class="text-dim">Cobrado por ${esc(pdvActor(state).name)}</small></div><div class="form-group"><label class="form-label">Comprador ${hasEvItems || uPdv.channel === 'Externa' ? '*' : ''}</label><input class="input" name="buyer" ${hasEvItems || uPdv.channel === 'Externa' ? 'required' : ''} value="${esc(uPdv.buyer)}" placeholder="Nome completo"/></div>
            <div class="form-group"><label class="form-label">WhatsApp</label><input class="input" name="phone" value="${esc(uPdv.phone)}" placeholder="(65) 99999-9999"/></div>
          </div>

          <div class="grid-2">
            ${hasEvItems ? `<div class="form-group"><label class="form-label">CPF do comprador</label><input class="input" name="cpf" value="${esc(uPdv.cpf)}" placeholder="000.000.000-00"/></div>` : `<div class="form-group"><label class="form-label">Desconto (R$)</label><input class="input" type="number" step="0.01" min="0" name="discount" value="${esc(uPdv.discount)}" placeholder="0,00"/></div>`}
            ${hasEvItems ? `<div class="form-group"><label class="form-label">Desconto (R$)</label><input class="input" type="number" step="0.01" min="0" name="discount" value="${esc(uPdv.discount)}" placeholder="0,00"/></div>` : (hasShopItems ? `<div class="form-group" style="display:flex;align-items:flex-end;padding-bottom:6px;"><label class="chip" style="cursor:pointer;margin:0;"><input type="checkbox" name="deliveredNow" ${uPdv.deliveredNow ? 'checked' : ''}/> Entregar produtos de pronta entrega agora</label></div>` : '<div></div>')}
          </div>

          ${hasEvItems && uPdv.channel === 'Externa' && (activeEv?.promoters || []).length ? `<div class="form-group">
            <label class="form-label">Promoter responsável</label>
            <select class="select" name="promoterId"><option value="">Diretoria / Caixa</option>${activeEv.promoters.map(pr => `<option value="${pr.id}" ${uPdv.promoterId === pr.id ? 'selected' : ''}>${esc(pr.name)}</option>`).join('')}</select>
          </div>` : ''}

          <div class="form-group">
            <label class="form-label">Forma de pagamento</label>
            <div class="pay-opts">
              ${PAY_METHODS.map(m => `<label class="pay-opt ${uPdv.pay === m.id ? 'active' : ''}" style="cursor:pointer;">
                <input type="radio" name="pay" value="${m.id}" ${uPdv.pay === m.id ? 'checked' : ''} class="pdv-payment-radio"/>
                <strong>${m.label}</strong>
                <span class="text-dim" style="font-size:11px;">${m.hint}</span>
              </label>`).join('')}
            </div>
          </div>

          ${uPdv.pay === 'Pix parcelado' ? `<div class="form-group" style="background:var(--bg-elevated);padding:10px 12px;border-radius:10px;">
            <label class="form-label">Número de parcelas Pix</label>
            <select class="select" name="instN">${[2, 3, 4].filter(n => n <= MAX_INSTALLMENTS).map(n => `<option value="${n}" ${Number(uPdv.instN) === n ? 'selected' : ''}>${n}x de ${fmtBRL(round2(total / n))}</option>`).join('')}</select>
            <div class="text-dim" style="font-size:11.5px;margin-top:4px;">A 1ª parcela recebida entra no caixa; restantes em Financeiro → A receber. Retirada da lojinha exige quitação.</div>
          </div>` : ''}

          ${isCardPay ? `<div class="form-group" style="background:var(--bg-elevated);padding:10px 12px;border-radius:10px;">
            <div class="grid-2">
              <div>
                <label class="form-label">Moderninha PagBank</label>
                <select class="select" name="terminalId">${terms.map(t => `<option value="${t.id}" ${uPdv.terminalId === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
              </div>
              <div style="display:flex;flex-direction:column;justify-content:center;">
                <div class="text-dim" style="font-size:11.5px;">Taxa MDR (${feePct.toFixed(2)}%): <strong id="uPdvLiveFee">− ${fmtBRL(feeAmt)}</strong></div>
                <div style="font-size:13px;color:var(--success);font-weight:700;" id="uPdvLiveNet">Líquido estimado: ${fmtBRL(netAmt)}</div>
              </div>
            </div>
          </div>` : ''}

          ${uPdv.pay === 'Dinheiro' ? `<div class="grid-2" style="background:var(--bg-elevated);padding:10px 12px;border-radius:10px;margin-bottom:12px;">
            <div class="form-group" style="margin:0;"><label class="form-label">Valor recebido (R$)</label><input class="input" type="number" step="0.01" name="cashIn" min="0" required value="${esc(uPdv.cashIn)}" placeholder="${total.toFixed(2)}"/></div>
            <div style="display:flex;flex-direction:column;justify-content:center;"><span class="text-dim" style="font-size:11.5px;">Troco a devolver</span><strong class="tabular" style="font-size:18px;color:var(--success);" id="uPdvLiveChange">${fmtBRL(changeAmt)}</strong></div>
          </div>` : ''}

          <div class="form-group">
            <label class="form-label">Comprovante de teste (anexo opcional)</label>
            <input class="input" type="file" accept="image/*,application/pdf" id="uPdvProofIn"/>
            ${uPdv.proof ? `<div style="display:flex;align-items:center;justify-content:space-between;margin-top:6px;font-size:12px;color:var(--success);">
              <span>📎 Comprovante anexado</span>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn btn-secondary btn-xs" id="uPdvPreviewProof">Ver</button>
                <button type="button" class="btn btn-ghost btn-xs" id="uPdvRemoveProof">Remover</button>
              </div>
            </div>` : ''}
          </div>

          <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">
            <button type="submit" class="btn btn-primary" style="width:100%;" id="uPdvSubmitBtn" ${total > 0 ? '' : 'disabled'}>
              ${uPdv.pay==='Dinheiro'?`Registrar dinheiro • ${fmtBRL(total)}`:`Gerar cobrança simulada • ${fmtBRL(total)}`}
            </button>
            <p class="text-dim" style="font-size:12px">Nenhuma cobrança será feita neste PDV de demonstração.</p>
          </div>
        </form>
      </div><button type="button" class="btn btn-primary pdv-mobile-checkout" id="uPdvJump">Carrinho • ${totalQty} itens • ${fmtBRL(total)}</button>
    </div>`,
    bind(root) {
      root.querySelector('#uPdvOpen')?.addEventListener('click',()=>openShiftModal(ctx));
      root.querySelector('#uPdvCharges').onclick=()=>ctx.navigate('maquininha','cobrancas');
      root.querySelector('#uPdvSocio')?.addEventListener('change', (e) => { uPdv.isSocio = e.target.checked; rerender(); });
      root.querySelector('#uPdvAddProd')?.addEventListener('click', manageMaqProducts);
      root.querySelectorAll('[data-u-cat]').forEach(b => b.addEventListener('click', () => { uPdv.catalog = b.dataset.uCat; rerender(); }));
      root.querySelectorAll('[data-u-ch]').forEach(b => b.addEventListener('click', () => { uPdv.channel = b.dataset.uCh; rerender(); }));
      root.querySelector('#uPdvEvSel')?.addEventListener('change', (e) => { uPdv.evId = e.target.value; rerender(); });
      const doSearch=()=>{uPdv.search=root.querySelector('#uPdvSearch').value;rerender();};
      root.querySelector('#uPdvSearchGo').onclick=doSearch;root.querySelector('#uPdvSearchClear').onclick=()=>{uPdv.search='';rerender();};
      root.querySelector('#uPdvSearch').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();doSearch();}};
      root.querySelector('#uPdvJump')?.addEventListener('click',()=>root.querySelector('#uPdvCheckout').scrollIntoView({behavior:'smooth'}));
      root.querySelectorAll('[data-u-line-remove]').forEach(b=>b.onclick=()=>{uPdv.items=uPdv.items.filter(i=>i.key!==b.dataset.uLineRemove);rerender();});
      root.querySelectorAll('[data-u-shop-opt],[data-u-shop-color]').forEach(sel=>sel.onchange=()=>{const id=sel.dataset.uShopOpt||sel.dataset.uShopColor,a=uPdv.variants[id]||={};if(sel.dataset.uShopOpt)a.option=sel.value;else a.color=sel.value;});
      
      root.querySelector('#uPdvApplyExtra').onclick=()=>{const amt=root.querySelector('#uPdvCustomAmt').value,desc=root.querySelector('#uPdvCustomDesc').value.trim();if(money(amt)>0&&!desc){toast('Informe a descrição do valor avulso.');return;}uPdv.customAmt=amt;uPdv.customDesc=desc;rerender();};
      root.querySelector('#uPdvClear')?.addEventListener('click', () => { uPdv.items = []; uPdv.customDesc = ''; uPdv.customAmt = ''; uPdv.discount = ''; rerender(); });

      const addDelta = (itemObj, delta) => {
        const ex = uPdv.items.find(x => x.key === itemObj.key);
        if(delta>0&&itemObj.evId&&uPdv.items.some(i=>i.evId&&i.evId!==itemObj.evId)){toast('Conclua um evento por venda.');return;}
        if (ex) {
          ex.qty += delta;
          if (ex.qty <= 0) uPdv.items = uPdv.items.filter(x => x.key !== itemObj.key);
        } else if (delta > 0) {
          uPdv.items.push({ ...itemObj, qty: 1 });
        }
        rerender();
      };

      root.querySelectorAll('[data-u-evl]').forEach(b => b.addEventListener('click', () => {
        const [evId, typeId, dStr] = b.dataset.uEvl.split('|');
        const evObj = state.events.find(e => e.id === evId);
        const t = evObj?.ticketTypes.find(x => x.id === typeId);
        const l = t && currentLot(t, 'presencial');
        if (!l) return;if(Number(dStr)>0&&!l.infinite&&qtyOf(`evl:${evId}:${typeId}`)>=l.qty-l.sold){toast('Lote sem disponibilidade.');return;}
        addDelta({ key: `evl:${evId}:${typeId}`, kind: 'ev_lot', evId, typeId, name: `${t.name} (${evObj.name})`, unit: lotPrice(l, uPdv.isSocio) }, Number(dStr));
      }));

      root.querySelectorAll('[data-u-evc]').forEach(b => b.addEventListener('click', () => {
        const [evId, comboId, dStr] = b.dataset.uEvc.split('|');
        const evObj = state.events.find(e => e.id === evId);
        const c = evObj?.combos?.find(x => x.id === comboId);
        if (!c) return;
        addDelta({ key: `evc:${evId}:${comboId}`, kind: 'ev_combo', evId, comboId, name: `${c.name} (${evObj.name})`, unit: c.price }, Number(dStr));
      }));

      root.querySelectorAll('[data-u-shop]').forEach(b => b.addEventListener('click', () => {
        const [prodId, dStr] = b.dataset.uShop.split('|');
        const p = (state.products || []).find(x => x.id === prodId);
        if (!p) return;
        const optEl = root.querySelector(`[data-u-shop-opt="${prodId}"]`);
        const opt = optEl ? optEl.value : (optionList(p)[0] || '');
        const pi = priceInfo(p);
        const unit=priceInfo(p,uPdv.isSocio).final,color=root.querySelector(`[data-u-shop-color="${prodId}"]`)?.value||p.colors?.[0]||'';const key=JSON.stringify(['shop',prodId,opt,color]);const count=sum(uPdv.items.filter(i=>i.kind==='shop'&&i.productId===prodId&&i.option===opt&&(!hasVariantStock(p)||i.color===color)),i=>i.qty);if(Number(dStr)>0&&p.limitPerOrder&&sum(uPdv.items.filter(i=>i.kind==='shop'&&i.productId===prodId),i=>i.qty)>=p.limitPerOrder){toast('Limite por pedido atingido.');return;}if(Number(dStr)>0&&count>=stockOf(p,opt,hasVariantStock(p)?color:undefined)){toast('Variante sem estoque suficiente.');return;}addDelta({key,kind:'shop',productId:prodId,option:opt,color,name:p.name+(color?' · '+color:''),unit},Number(dStr));
      }));

      root.querySelectorAll('[data-u-maq]').forEach(b => b.addEventListener('click', () => {
        const [prodId, dStr] = b.dataset.uMaq.split('|');
        const p = maqProds.find(x => x.id === prodId);
        if (!p) return;
        addDelta({ key: `maq:${prodId}`, kind: 'maq', prodId, name: p.name, unit: p.price }, Number(dStr));
      }));

      const f = root.querySelector('#uPdvForm');
      const syncForm = () => {
        if (!f) return;
        const fd = new FormData(f);
        uPdv.buyer = String(fd.get('buyer') || '');
        uPdv.sellerId = String(fd.get('sellerId') || '');
        uPdv.phone = String(fd.get('phone') || '');
        if (fd.has('cpf')) uPdv.cpf = String(fd.get('cpf') || '');
        if (fd.has('discount')) uPdv.discount = String(fd.get('discount') || '');
        if (fd.has('promoterId')) uPdv.promoterId = String(fd.get('promoterId') || '');
        if (fd.has('pay')) uPdv.pay = String(fd.get('pay') || 'Pix');
        if (fd.has('instN')) uPdv.instN = Number(fd.get('instN') || 2);
        if (fd.has('terminalId')) uPdv.terminalId = String(fd.get('terminalId') || '');
        if (fd.has('cashIn')) uPdv.cashIn = String(fd.get('cashIn') || '');
        const delChk = f.querySelector('[name="deliveredNow"]');
        if (delChk) uPdv.deliveredNow = delChk.checked;
      };
      const liveAmounts=()=>pdvAmounts(resolvedItems,extraAmt,money(uPdv.discount),pdvFeeRate(rates,uPdv.pay),money(uPdv.cashIn));
      const refreshAmounts=()=>{const a=liveAmounts(),set=(sel,v)=>{const el=root.querySelector(sel);if(el)el.textContent=v;};set('#uPdvLiveTotal',fmtBRL(a.total));set('#uPdvLiveFee','− '+fmtBRL(a.fee));set('#uPdvLiveNet','Líquido estimado: '+fmtBRL(a.net));set('#uPdvLiveChange',fmtBRL(a.change));set('#uPdvJump','Carrinho • '+totalQty+' itens • '+fmtBRL(a.total));const line=root.querySelector('#uPdvDiscountLine');if(line){line.style.display=a.discount>0?'flex':'none';line.querySelector('strong').textContent='− '+fmtBRL(a.discount);}const btn=root.querySelector('#uPdvSubmitBtn');btn.disabled=a.total<=0;btn.textContent=(uPdv.pay==='Dinheiro'?'Registrar dinheiro • ':'Gerar cobrança simulada • ')+fmtBRL(a.total);const inst=f.elements.instN;if(inst)for(const opt of inst.options)opt.textContent=opt.value+'x de '+fmtBRL(round2(a.total/Number(opt.value)));};
      f?.addEventListener('input',e=>{syncForm();if(['discount','cashIn'].includes(e.target.name))refreshAmounts();});
      f?.addEventListener('change', (e) => {syncForm();if(['pay','instN'].includes(e.target.name))rerender();else if(['discount','cashIn'].includes(e.target.name))refreshAmounts();});

      root.querySelector('#uPdvProofIn')?.addEventListener('change', async (e) => {
        const fl = e.target.files[0]; if (!fl) return;if(fl.size>3*1048576){toast('Comprovante deve ter até 3 MB.');return;}
        syncForm();
        uPdv.proof = /^image\//.test(fl.type) ? await compressImage(fl, 1200) : await readFileAsDataUrl(fl);
        rerender();
      });
      root.querySelector('#uPdvPreviewProof')?.addEventListener('click', () => openProofModal(openModal, uPdv.proof, 'Comprovante anexado'));
      root.querySelector('#uPdvRemoveProof')?.addEventListener('click', () => { uPdv.proof = ''; rerender(); });

      const buildDesc = () => [
        ...resolvedItems.map(i => `${i.qty}x ${i.name}${i.option ? ` (${i.option})` : ''}`),
        ...(extraAmt > 0 ? [uPdv.customDesc.trim() || 'Valor avulso'] : [])
      ].join(' + ') || 'Venda PDV Metralha';

      let busy=false;
      f?.addEventListener('submit',e=>{
        e.preventDefault();if(busy)return;syncForm();if(!activePdvShift(state)){openShiftModal(ctx);return;}
        const btn=root.querySelector('#uPdvSubmitBtn');busy=true;btn.disabled=true;
        try{
          if(String(root.querySelector('#uPdvCustomAmt').value)!==String(uPdv.customAmt)||String(root.querySelector('#uPdvCustomDesc').value)!==String(uPdv.customDesc)){throw Error('Aplique o valor avulso antes de gerar a cobrança.');}
          const a=liveAmounts(),draft={...uPdv,requireShift:true,seller:pdvActors(state).find(a=>a.id===uPdv.sellerId),point:terms.find(t=>t.id===uPdv.terminalId)?.name||'Caixa geral',items:resolvedItems,extra:extraAmt,discount:a.discount,rate:pdvFeeRate(rates,uPdv.pay),expectedTotal:a.total};
          if(uPdv.pay!=='Dinheiro'){
            const {next,charge}=createPdvCharge(state,draft);applyPdvNext(ctx,next);
            Object.assign(uPdv,{items:[],customDesc:'',customAmt:'',discount:'',proof:'',cashIn:'',buyer:'',cpf:'',phone:'',promoterId:'',sellerId:'',isSocio:false,deliveredNow:true,done:null});
            rerender();chargeDetail(ctx,charge.id);toast('Cobrança guardada. Você pode acompanhar em Cobranças.');return;
          }
          const {next,sale}=executePdvSale(state,draft);
          const previous={...state};Object.assign(state,next);if(persist()===false){Object.assign(state,previous);throw Error('Não foi possível salvar. O carrinho foi mantido.');}
          const evRef=sale.refs.find(r=>r.kind==='ev'),shopRef=sale.refs.find(r=>r.kind==='shop');
          uPdv.done={pending:sale.status==='Pendente',total:sale.total,net:sale.net,fee:sale.fee,discount:sale.discount,pay:sale.pay,channel:sale.channel,buyer:sale.buyer,phone:sale.phone,change:sale.change,proof:uPdv.proof,evId:evRef?.evId,evOrderId:evRef?.id,shopOrderId:shopRef?.id,saleCode:sale.code,summaryItems:sale.items};
          Object.assign(uPdv,{items:[],customDesc:'',customAmt:'',discount:'',proof:'',cashIn:'',buyer:'',cpf:'',phone:'',promoterId:'',sellerId:'',isSocio:false,deliveredNow:true,saleCode:''});
          toast(sale.status==='Pendente'?'Pedido pendente registrado.':'Venda simulada registrada: '+fmtBRL(sale.total));rerender();
        }catch(err){toast(err.message||'Erro ao registrar venda.');busy=false;btn.disabled=false;}
      });
    }
  };
}

export function viewPdvEventos(ctx, forcedEvId = '') {
  return renderUnifiedPdv(ctx, { defaultCatalog: 'eventos', forcedEvId });
}

export function viewPdvLojinha(ctx) {
  return renderUnifiedPdv(ctx, { defaultCatalog: 'lojinha' });
}
