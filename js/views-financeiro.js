import {renderAging} from './views-aging.js';
import {commitLocal} from './local-commit.js';
import {viewCostAllocation,viewViability,viewConsolidated} from './views-finance-costs.js';
import {reconcileCandidates,reconcileIssue,resolveReconciliation,ignoreReconciliation,monthClosing,saveMonthClosing,closingChanges,refundTransition,validFinDate,departmentFinance,transparencyReport,partnershipSources,linkPartnershipCommitment,budgetOverview,CASH_SCENARIOS,cashProjection,financialPerformance,saveFinancialGoals} from './finance-ops.js';
import {commitShopOrder} from './shop-core.js';
import { fmtBRL, esc } from './store.js';
import { uid, todayIso, parseDate, fmtDate, shortCode, copyText, sum, badge, statusBadge, kpi, filterChips, emptyState, confirmDialog, compressImage, readFileAsDataUrl, downloadCsvRows, printDocument, lineChart, barChart, donutChart, hbars, progress, toggle, waLink, openProofModal } from './ui.js';
import { ACCOUNT_TYPES, accountType, txDate, txKind, accById, accOfTx, postTx, undoTx, monthlySeries, canSeeBalance, queueSalesRecon, parseStatement, guessCategory, round2, addMonths, daysBetween, currentMember, memberRoles, permsForRoles, allowedRoutes } from './members-core.js';
import { installmentLink, paymentLinkUrl, recordSalePayment, pixCheckoutCardHtml, bindPixCheckoutCard } from './sales-extras.js';
import { orderFinance, commitOrder } from './events-core.js';
import { updatePaymentProofStatus } from './supabase.js';

const FIN_GROUPS=[
 ['Visão geral',[['rotina','Rotina da Tesouraria'],['projecao','Projeção de caixa'],['vencimentos','Vencimentos por idade']]],
 ['Movimentações',[['extrato','Extrato'],['receber','A receber'],['pagar','A pagar']]],
 ['Conferência',[['conciliacao','Conciliação'],['reembolsos','Reembolsos']]],
 ['Gestão',[['planejamento','Planejamento'],['diretorias','Diretorias'],['prestacao','Prestação de contas'],['parcerias','Parcerias'],['relatorios','Relatórios'],['metas','Metas e resultados'],['custos','Custos por operação'],['viabilidade','Rentabilidade'],['consolidado','Consolidado']]],
 ['Configurações',[['contas','Contas'],['config','Categorias e ajustes']]]
];
const TABS=FIN_GROUPS.flatMap(g=>g[1]);

const cleanFilter = () => ({ kind: 'all', acc: '', cat: '', period: 'month', q: '', from: '', to: '', center: '', sort: 'recentes' });
let f = cleanFilter(), chosenTx = new Set();
const finNorm = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
const centers = state => [...new Set(['Geral', ...Object.keys(state.rolePerms || {}).filter(r=>r !== 'Membro'), ...(state.finCenters || []), ...(state.transactions || []).map(t=>t.center||'Geral'), ...(state.finObligations || []).map(o=>o.center||'Geral')])];
const centerOpts = (state, selected='Geral') => centers(state).map(c=>`<option ${c===selected?'selected':''}>${esc(c)}</option>`).join('');
const originLabel = t => !t.origin ? 'Manual' : t.origin.startsWith('conciliacao:') ? 'Conciliação' : t.origin.startsWith('obrigacao:') ? 'Conta a pagar/receber' : t.origin.startsWith('reembolso:') ? 'Reembolso' : t.origin.startsWith('ev:') ? 'Evento' : t.origin.startsWith('shop:') ? 'Lojinha' : t.origin.startsWith('link:') ? 'Link Pix' : 'Integrado';
const finWritable = state => { const role = globalThis.sessionStorage?.getItem('metralha_view_as') || ''; const me=currentMember(state); return role ? !!permsForRoles(state,[role]).financeiro : !me || !!permsForRoles(state,memberRoles(me),me.isAdmin).financeiro; };
const openObligations = (state, kind) => (state.finObligations || []).filter(o=>o.kind===kind && !o.cancelled);
const remaining = o => round2(Math.max(0,Number(o.amount || 0)-sum(o.payments || [],p=>p.amount)));
const closedMonth = (state,key) => (state.finClosings || {})[key];
const dateKey = (d) => String(d || '').slice(0,7);
let repMonths = 6, rbFilter = 'Pendente', rcvFilter = 'abertos', rcvQuery='';
const obQuery={in:'',out:''};

export function collectReceivables(state, today = todayIso()) {
  const items = [];
  for (const ev of state.events || []) {
    if(ev.cancelled)continue;
    for (const o of ev.orders || []) {
      if (!['Pendente','Aprovado'].includes(o.status)) continue;
      if (o.installments?.length) {
        for (const inst of o.installments) {
          const late = inst.status !== 'Pago' && inst.due && parseDate(inst.due) && inst.due < today;
          items.push({
            kind: 'event_inst',
            key: `${ev.id}.${o.id}.${inst.n}`,
            title: `${ev.name} • Parcela ${inst.n}/${o.installments.length}`,
            payer: o.buyer,
            phone: o.phone || '',
            code: o.code,
            amount: Number(inst.amount || 0),
            due: inst.due || '',
            status: inst.status === 'Pago' ? 'Pago' : inst.status === 'Em análise' ? 'Em análise' : late ? 'Atrasado' : 'A vencer',
            proof: inst.proof || '',
            paidAt: inst.paidAt || '',
            link: installmentLink(ev, o, inst.n),
            ev, o, inst
          });
        }
      }
    }
  }
  for (const o of state.orders || []) {
    if (!['Pendente','Aprovado'].includes(o.status)) continue;
    if (o.installments?.length) {
      for (const inst of o.installments) {
        const late = inst.status !== 'Pago' && inst.due && parseDate(inst.due) && inst.due < today;
        items.push({
          kind: 'shop_inst',
          key: `shop.${o.id}.${inst.n}`,
          title: `Lojinha #${o.code} • Parcela ${inst.n}/${o.installments.length}`,
          payer: o.buyer || o.customer || 'Cliente',
          phone: o.whatsapp || o.phone || '',
          code: o.code,
          amount: Number(inst.amount || 0),
          due: inst.due || '',
          status: inst.status === 'Pago' ? 'Pago' : inst.status === 'Em análise' ? 'Em análise' : late ? 'Atrasado' : 'A vencer',
          proof: inst.proof || '',
          paidAt: inst.paidAt || '',
          link: paymentLinkUrl(o.code),
          o, inst
        });
      }
    }
  }
  for (const lk of state.paymentLinks || []) {
    if(!['Pendente','Em análise','Pago'].includes(lk.status))continue;
    const late = lk.status !== 'Pago' && lk.due && parseDate(lk.due) && lk.due < today;
    items.push({
      kind: 'pay_link',
      key: `link:${lk.code}`,
      title: lk.title,
      payer: lk.payerName || 'Link aberto',
      phone: lk.payerWhatsapp || '',
      code: lk.code,
      amount: Number(lk.amount || 0),
      due: lk.due || '',
      status: lk.status === 'Pago' ? 'Pago' : lk.status === 'Em análise' ? 'Em análise' : late ? 'Atrasado' : 'A vencer',
      proof: lk.proof || '',
      paidAt: lk.paidAt || '',
      link: paymentLinkUrl(lk.code),
      lk
    });
  }
  return items.sort((a, b) => (a.status === 'Em análise' ? -1 : 0) - (b.status === 'Em análise' ? -1 : 0) || String(a.due).localeCompare(String(b.due)));
}

export function renderFinanceiro(ctx) {
  const { state, navigate } = ctx;
  const writable = finWritable(state);
  const subtab = !writable?'prestacao':TABS.some(([id])=>id===ctx.subtab)?ctx.subtab:!ctx.subtab?'rotina':'extrato';
  const views = { vencimentos:c=>renderAging(c,financeRoutine(c.state).rows),custos:viewCostAllocation,viabilidade:viewViability,consolidado:viewConsolidated,projecao:viewProjection,metas:viewGoals,diretorias:viewDepartments,prestacao:viewTransparency,parcerias:viewPartnerships,rotina:viewFinanceRoutine, extrato: viewLedger, receber: ctx=>{const a=viewReceivables(ctx),b=viewObligations(ctx,'in');return {html:b.html+'<div style="margin-top:16px;">'+a.html+'</div>',bind:r=>{a.bind?.(r);b.bind?.(r);}};}, pagar: ctx=>viewObligations(ctx,'out'), planejamento: viewPlanning, conciliacao: viewRecon, reembolsos: viewReimb, relatorios: viewReports, contas: viewAccounts, config: viewConfig };
  const v = (views[subtab] || viewLedger)(ctx);
  const pendRec = (state.reconciliations || []).filter(r => r.status === 'Pendente').length;
  const pendRb = (state.reimbursements || []).filter(r => r.status === 'Pendente' || r.status === 'Aprovado').length;
  const rcvOpen = collectReceivables(state).filter(x => x.status !== 'Pago').length + openObligations(state,'in').filter(o=>remaining(o)>0).length;
  const payOpen = openObligations(state,'out').filter(o=>remaining(o)>0).length;
  const bal=totalBal(state);
  const activeGroup=FIN_GROUPS.find(g=>g[1].some(([id])=>id===subtab))||FIN_GROUPS[0];
  const countBy={receber:rcvOpen,pagar:payOpen,conciliacao:pendRec,reembolsos:pendRb};
  const tabLabel=(id,label)=>label+(countBy[id]?' ('+countBy[id]+')':'');
  const tab=(id,label)=>`<button class="subtab-btn ${subtab===id?'active':''}" data-subtab="${id}" ${subtab===id?'aria-current="page"':''}>${tabLabel(id,label)}</button>`;
  const navigation=writable?`<nav class="fin-navigation" aria-label="Áreas financeiras"><div class="fin-mobile-nav"><label for="finMobileSection">Área financeira</label><select class="select" id="finMobileSection">${FIN_GROUPS.map(([label,items])=>`<optgroup label="${label}">${items.map(([id,title])=>`<option value="${id}" ${id===subtab?'selected':''}>${tabLabel(id,title)}</option>`).join('')}</optgroup>`).join('')}</select></div><div class="fin-group-nav">${FIN_GROUPS.map(([label,items])=>{const active=items===activeGroup[1];const n=items.reduce((sum,[id])=>sum+(countBy[id]||0),0);return `<button class="fin-group-btn ${active?'active':''}" data-subtab="${active?subtab:items[0][0]}" aria-pressed="${active}">${label}${n?` <span class="fin-group-count">${n}</span>`:''}</button>`;}).join('')}</div><div class="subtabs fin-tabs">${activeGroup[1].map(([id,title])=>tab(id,title)).join('')}</div></nav>`:`<div class="subtabs fin-tabs">${tab('prestacao','Prestação de contas')}</div>`;
  return {
    html: `<div class="page-hero"><div><h1>Gestão Financeira</h1><p>${!writable?'Relatório agregado · sem detalhes de contas ou lançamentos':`${canSeeBalance(state) ? `Saldo consolidado ${fmtBRL(bal)} • ` : ''}${state.accounts.filter(a => a.active !== false).length} contas${rcvOpen ? ` • ${rcvOpen} parcela(s)/cobrança(s) a receber` : ''}${pendRec ? ` • ${pendRec} p/ conciliar` : ''}`}</p></div>${writable ? '<div class="hero-actions"><button class="btn btn-glass" id="finNewLink">🔗 Gerar link Pix</button><button class="btn btn-white" id="finNewTx">+ Nova transação</button></div>' : ''}</div>
    ${navigation}${!writable ? '<p class="fin-readonly">Acesso de transparência · somente leitura</p>' : ''}${v.html}`,
    bind(root) {
      root.querySelector('#finMobileSection')?.addEventListener('change',e=>navigate('financeiro',e.target.value));
      root.querySelectorAll('[data-subtab]').forEach(b => b.addEventListener('click', () => navigate('financeiro', b.dataset.subtab)));
      root.querySelector('#finNewTx')?.addEventListener('click', () => txForm(ctx, null));
      root.querySelector('#finNewLink')?.addEventListener('click', () => openNewPayLinkModal(ctx));
      v.bind?.(root);
      if (!writable) root.querySelectorAll('#fTransfer,#fImport,#fBulk,#fSelectAll,[data-fsel],[data-etx],[data-dtx],[data-go]').forEach(el=>{el.disabled=true; el.hidden=true;});
    }
  };
}

const totalBal = (state) => state.accounts.filter(a => a.active !== false).reduce((s, a) => s + Number(a.balance || 0), 0);
const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const accOpts = (state, sel = '', excl = '') => state.accounts.filter(a => a.active !== false && a.id !== excl).map(a => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${accountType(a).icon} ${esc(a.name)}</option>`).join('');
const catOpts = (state, sel = '') => state.finCategories.map(c => `<option ${c === sel ? 'selected' : ''}>${esc(c)}</option>`).join('');

function periodRange(p) {
  const now = new Date(); const y = now.getFullYear(), m = now.getMonth();
  const d = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  if (p === 'month') return [d(new Date(y, m, 1)), d(new Date(y, m + 1, 0))];
  if (p === 'last') return [d(new Date(y, m - 1, 1)), d(new Date(y, m, 0))];
  if (p === '3m') return [d(new Date(y, m - 2, 1)), d(new Date(y, m + 1, 0))];
  if (p === 'year') return [`${y}-01-01`, `${y}-12-31`];
  if (p === 'custom') return [f.from || '0000-01-01', f.to || '9999-12-31'];
  return ['0000-01-01', '9999-12-31'];
}

/* Visão de rotina: compromissos e cobranças em aberto, sem somar vendas ao extrato. */
export function financeRoutine(state,today=todayIso(),days=7){
  const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))&&!!parseDate(v);
  const start=parseDate(today);if(!start)throw Error('Data de referência inválida.');
  const end=new Date(start);end.setDate(end.getDate()+days);
  const until=monthKey(end)+'-'+String(end.getDate()).padStart(2,'0');
  const rows=[];
  for(const o of state.finObligations||[]){
    if(o.cancelled||!['in','out'].includes(o.kind)||remaining(o)<=0)continue;
    rows.push({key:'ob:'+o.id,kind:o.kind,title:o.title,party:o.party,amount:remaining(o),due:o.due,source:'Compromisso',route:o.kind==='in'?'receber':'pagar',filter:'abertas',needsApproval:o.kind==='out'&&!o.approved,review:false});
  }
  for(const x of collectReceivables(state,today)){
    if(x.status==='Pago'||!Number.isFinite(x.amount)||x.amount<=0)continue;
    rows.push({key:x.key,kind:'in',title:x.title,party:x.payer,amount:x.amount,due:x.due,source:x.kind==='pay_link'?'Link Pix':'Parcela',route:'receber',filter:x.status==='Em análise'?'analise':'abertos',review:x.status==='Em análise'});
  }
  for(const x of rows)x.bucket=!validDate(x.due)?'semdata':x.due<today?'vencido':x.due===today?'hoje':x.due<=until?'proximo':'futuro';
  const buckets=['vencido','hoje','proximo','futuro','semdata'];
  rows.sort((a,b)=>buckets.indexOf(a.bucket)-buckets.indexOf(b.bucket)||String(a.due||'').localeCompare(String(b.due||''))||String(a.title||'').localeCompare(String(b.title||'')));
  const scope=rows.filter(x=>['vencido','hoje','proximo'].includes(x.bucket));
  const totals=kind=>Object.fromEntries(buckets.map(k=>[k,round2(sum(rows.filter(x=>x.kind===kind&&x.bucket===k),x=>x.amount))]));
  const reviews=rows.filter(x=>x.review), approvals=rows.filter(x=>x.needsApproval);
  const recon=(state.reconciliations||[]).filter(r=>r.status==='Pendente');
  const refunds=(state.reimbursements||[]).filter(r=>['Pendente','Aprovado'].includes(r.status));
  return {today,until,rows,scope,totalsIn:totals('in'),totalsOut:totals('out'),incoming:round2(sum(scope.filter(x=>x.kind==='in'),x=>x.amount)),outgoing:round2(sum(scope.filter(x=>x.kind==='out'),x=>x.amount)),reviews,approvals,recon,refunds,undated:rows.filter(x=>x.bucket==='semdata')};
}
let routineDays=7,routineFilter='all';
function viewFinanceRoutine(ctx){
  const {state,navigate,rerender}=ctx;
  const d=financeRoutine(state,todayIso(),routineDays), visible=d.scope.filter(x=>routineFilter==='all'||x.kind===routineFilter);
  const priorities=[
    ['receber','analise','Comprovantes aguardando conferência',d.reviews.length,sum(d.reviews,x=>x.amount)],
    ['pagar','aprovacao','Contas aguardando aprovação',d.approvals.length,sum(d.approvals,x=>x.amount)],
    ['conciliacao','','Movimentos a conciliar',d.recon.length,null],
    ['reembolsos','','Reembolsos pendentes ou aprovados',d.refunds.length,null]
  ];
  const group=(key,label)=>{const list=visible.filter(x=>x.bucket===key);return list.length?`<section class="fin-routine-group"><h3>${label} <span class="text-dim">(${list.length})</span></h3>${list.map(x=>`<article class="fin-routine-row"><div class="fin-routine-desc"><strong>${esc(x.title)}</strong><small>${esc(x.party||'Sem responsável')} · ${esc(x.source)} · ${fmtDate(x.due)}</small><div class="fin-routine-status">${x.review?badge('Em análise','accent'):x.needsApproval?badge('Em aprovação','warning'):key==='vencido'?badge('Vencido','danger'):key==='hoje'?badge('Hoje','warning'):''}</div></div><div class="fin-routine-amount ${x.kind==='in'?'text-success':'text-danger'}"><strong class="tabular">${x.kind==='in'?'+':'−'} ${fmtBRL(x.amount)}</strong><small>${x.kind==='in'?'A receber':'A pagar'}</small></div><button class="btn btn-secondary btn-sm" data-fin-jump="${x.route}" data-fin-filter="${x.filter}" data-fin-query="${esc(x.title)}" data-fin-source="${esc(x.source)}">Conferir</button></article>`).join('')}</section>`:'';};
  return {html:`<div class="fin-routine"><div class="card fin-routine-intro"><div class="card-header fin-flex"><div><div class="card-title">Rotina da Tesouraria</div><div class="card-subtitle">${fmtDate(d.today)} · Dados demonstrativos · nenhuma movimentação automática</div></div><div style="display:flex;gap:6px;flex-wrap:wrap;"><button class="btn btn-secondary btn-sm" data-fin-jump="extrato">Extrato →</button><button class="btn btn-secondary btn-sm" data-fin-jump="diretorias">Diretorias</button><button class="btn btn-secondary btn-sm" data-fin-jump="prestacao">Prestação de contas</button><button class="btn btn-secondary btn-sm" data-fin-jump="parcerias">Parcerias</button><button class="btn btn-secondary btn-sm" data-fin-jump="projecao">Projeção</button><button class="btn btn-secondary btn-sm" data-fin-jump="metas">Metas</button></div></div><div class="grid-3">${kpi('A receber vencido',fmtBRL(d.totalsIn.vencido),'Parcelas, links e cobranças manuais','warning')}${kpi('A pagar vencido',fmtBRL(d.totalsOut.vencido),'Saldo de compromissos','danger')}${kpi('Resultado do dia',fmtBRL(round2(sum((state.transactions||[]).filter(t=>txDate(t)===d.today&&txKind(t)!=='transfer'),t=>Number(t.amount)||0))),'Lançamentos de hoje, sem transferências')}</div></div>
    <div class="card"><div class="card-header"><div><div class="card-title">Prioridades de conferência</div><div class="card-subtitle">Pendências de toda a operação, independentemente do vencimento.</div></div></div><div class="fin-routine-priorities">${priorities.map(([route,f,label,count,amount])=>`<button class="fin-routine-task" data-fin-jump="${route}" data-fin-filter="${f}"><span><strong>${esc(label)}</strong><small>${amount===null?'Abrir fila':fmtBRL(amount)}</small></span><span class="fin-routine-count ${count?'text-warning':''}">${count} <span aria-hidden="true">›</span></span></button>`).join('')}</div></div>
    <div class="card"><div class="card-header fin-flex"><div><div class="card-title">Agenda de vencimentos</div><div class="card-subtitle">Vencidos e previstos até ${fmtDate(d.until)}. Não inclui vendas avulsas pendentes, conciliações ou reembolsos.</div></div>${filterChips([{id:'7',label:'7 dias'},{id:'30',label:'30 dias'}],String(routineDays),'data-fin-days')}</div><div class="grid-3">${kpi('Entradas previstas',fmtBRL(d.incoming),'Inclui vencidas, não é dinheiro recebido','success')}${kpi('Saídas previstas',fmtBRL(d.outgoing),'Inclui contas ainda em aprovação','danger')}${kpi('Diferença prevista',fmtBRL(round2(d.incoming-d.outgoing)),'Entradas menos saídas no recorte',d.incoming>=d.outgoing?'success':'danger')}</div><div class="fin-flex" style="margin-top:14px;">${filterChips([{id:'all',label:'Tudo'},{id:'in',label:'A receber'},{id:'out',label:'A pagar'}],routineFilter,'data-fin-kind')}<button class="btn btn-secondary btn-sm" id="routineCsv">Exportar agenda CSV</button></div>${group('vencido','Vencidos')}${group('hoje','Hoje')}${group('proximo','Próximos dias')}${!visible.length?emptyState('📅','Nenhum vencimento neste período','Altere o prazo ou confira os módulos de recebimento e pagamento.'):''}${d.undated.length?`<p class="text-warning">${d.undated.length} compromisso(s) ou cobrança(s) sem data válida: não entram nesta previsão. Confira na origem.</p>`:''}</div></div>`,bind(root){
    root.querySelectorAll('[data-fin-days]').forEach(b=>b.onclick=()=>{routineDays=Number(b.dataset.finDays);rerender();});
    root.querySelectorAll('[data-fin-kind]').forEach(b=>b.onclick=()=>{routineFilter=b.dataset.finKind;rerender();});
    root.querySelectorAll('[data-fin-jump]').forEach(b=>b.onclick=()=>{
      const route=b.dataset.finJump,filter=b.dataset.finFilter,query=b.dataset.finQuery||'';
      if(route==='receber'){rcvFilter=filter==='analise'?'analise':'abertos';obligationFilters.in='abertas';rcvQuery=b.dataset.finSource==='Compromisso'?'':query;obQuery.in=b.dataset.finSource==='Compromisso'?query:'';if(rcvQuery)obQuery.in='';}
      if(route==='pagar'){obligationFilters.out=filter==='aprovacao'?'aprovacao':'abertas';obQuery.out=query;}
      if(route==='reembolsos')rbFilter='Todos';
      if(route==='conciliacao'){reconFilter='pending';reconQuery='';}
      navigate('financeiro',route);
    });
    root.querySelector('#routineCsv').onclick=()=>downloadCsvRows('agenda-financeira-'+d.today+'.csv',['Tipo','Descrição','Responsável','Origem','Vencimento','Saldo','Situação'],visible.map(x=>[x.kind==='in'?'A receber':'A pagar',x.title,x.party,x.source,x.due,x.amount,x.review?'Em análise':x.needsApproval?'Em aprovação':x.bucket==='vencido'?'Vencido':'Em aberto']));
  }};
}

/* ---------------- Extrato ---------------- */
function viewLedger(ctx) {
  const { state, persist, toast, rerender, openModal, closeModal } = ctx;
  const bal = totalBal(state); const accs = state.accounts.filter(a => a.active !== false);
  const series = monthlySeries(state, 2); const cur = series[1], prev = series[0];
  const CB = canSeeBalance(state);
  const [from, to] = periodRange(f.period);
  const ql = finNorm(f.q);
  const list = (state.transactions || []).filter(t => {
    const d = txDate(t); if (d < from || d > to) return false;
    if (f.kind !== 'all' && txKind(t) !== f.kind) return false;
    if (f.acc && accOfTx(state, t)?.id !== f.acc && t.toAccountId !== f.acc) return false;
    if (f.cat && t.category !== f.cat) return false;
    if (f.center && (t.center || 'Geral') !== f.center) return false;
    return !ql || ql.split(/\s+/).every(word=>[t.desc,t.category,t.notes,t.account,t.toAccount,t.center,originLabel(t),t.origin,fmtBRL(t.amount),t.amount,fmtDate(d)].some(x=>finNorm(x).includes(word)));
  }).sort((a,b)=>f.sort==='antigos'?txDate(a).localeCompare(txDate(b)):f.sort==='valor'?Math.abs(Number(b.amount))-Math.abs(Number(a.amount)):txDate(b).localeCompare(txDate(a)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  chosenTx = new Set([...chosenTx].filter(id=>list.some(t=>t.id===id)));
  const writable = finWritable(state);
  const inSum = list.filter(t => txKind(t) === 'in').reduce((s, t) => s + Number(t.amount || 0), 0);
  const outSum = list.filter(t => txKind(t) === 'out').reduce((s, t) => s - Number(t.amount || 0), 0);
  const pendRec = (state.reconciliations || []).filter(r => r.status === 'Pendente');
  const mpWarn = accs.filter(a => a.kind === 'mp' && (!a.connected || (a.tokenExpires && daysBetween(todayIso(), a.tokenExpires) <= 15)));
  const low = canSeeBalance(state) ? (state.finSettings?.lowBalanceAlert || 0) : 0;
  const diff = prev.net ? Math.round(((cur.net - prev.net) / Math.abs(prev.net)) * 100) : 0;
  return {
    html: `<div class="grid-2" style="margin-bottom:16px;">
      ${CB ? `<div class="kpi-card"><div class="kpi-label">Saldo total</div><div class="kpi-value tabular text-success">${fmtBRL(bal)}</div><div style="display:flex;height:7px;border-radius:999px;overflow:hidden;gap:2px;margin:6px 0;">${accs.map(a => `<div title="${esc(a.name)}" style="width:${Math.max(3, bal > 0 ? Math.max(0, a.balance) / bal * 100 : 0)}%;background:${a.color || '#888'};"></div>`).join('')}</div><div style="display:flex;gap:10px;flex-wrap:wrap;font-size:11.5px;color:var(--text-secondary);">${accs.map(a => `<span><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${a.color || '#888'};margin-right:4px;"></span>${esc(a.name.split('—')[0].trim())}: <strong class="tabular">${fmtBRL(a.balance)}</strong></span>`).join('')}</div></div>` : '<div class="kpi-card"><div class="kpi-label">Saldo em caixa</div><div class="kpi-value" style="font-size:18px;">🔒 Restrito</div><div class="kpi-meta">Só Tesouraria e Presidência veem o saldo.</div></div>'}
      <div class="kpi-card"><div class="kpi-label">Resultado do mês</div><div class="kpi-value tabular ${cur.net >= 0 ? 'text-success' : 'text-danger'}">${fmtBRL(cur.net)}</div><div class="kpi-meta">Entradas ${fmtBRL(cur.revenue)} • Saídas ${fmtBRL(cur.expense)}${prev.net ? ` • ${diff >= 0 ? '▲' : '▼'} ${Math.abs(diff)}% vs. mês passado` : ''}</div></div></div>
    ${pendRec.length ? `<div class="card" style="margin-bottom:12px;padding:12px 16px;border-color:rgba(245,208,24,.4);background:rgba(245,208,24,.08);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;"><div><strong class="text-warning">Conciliação pendente</strong><div class="text-muted" style="font-size:12.5px;">${pendRec.length} movimento(s) de vendas / extrato aguardando revisão.</div></div><button class="btn btn-sm" style="background:var(--gold);color:#080b18;" data-go="conciliacao">Conciliar agora</button></div>` : ''}
    ${mpWarn.map(a => `<div class="card" style="margin-bottom:12px;padding:12px 16px;border-color:rgba(239,68,68,.4);background:rgba(239,68,68,.07);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;"><div><strong class="text-danger">${esc(a.name)}: ${a.connected ? 'autorização vence em breve' : 'desconectado'}</strong><div class="text-muted" style="font-size:12.5px;">Reconecte para continuar recebendo Pix e cartão.</div></div><button class="btn btn-danger btn-sm" data-go="contas">Reconectar</button></div>`).join('')}
    ${low && accs.some(a => a.balance < low && a.kind !== 'cash') ? `<div class="card" style="margin-bottom:12px;padding:10px 16px;border-color:rgba(245,208,24,.3);"><span class="text-warning">⚠</span> Conta abaixo de ${fmtBRL(low)}: ${accs.filter(a => a.balance < low && a.kind !== 'cash').map(a => esc(a.name)).join(', ')}</div>` : ''}
    <div class="card">
      <div class="card-header" style="flex-wrap:wrap;gap:8px;"><input class="input" id="fq" placeholder="Buscar descrição, valor, categoria..." aria-label="Buscar no extrato" value="${esc(f.q)}" style="max-width:280px;flex:1;"/>
        <div style="display:flex;gap:6px;flex-wrap:wrap;"><select aria-label="Período" class="select" id="fper" style="width:auto;">${[['month', 'Este mês'], ['last', 'Mês passado'], ['3m', 'Últimos 3 meses'], ['year', 'Este ano'], ['all', 'Tudo'], ['custom', 'Personalizado']].map(([v, l]) => `<option value="${v}" ${f.period === v ? 'selected' : ''}>${l}</option>`).join('')}</select>${f.period === 'custom' ? `<input class="input" type="date" id="ffrom" value="${f.from}" style="width:auto;"/><input class="input" type="date" id="fto" value="${f.to}" style="width:auto;"/>` : ''}<select aria-label="Conta" class="select" id="facc" style="width:auto;"><option value="">Todas as contas</option>${accOpts(state, f.acc)}</select><select aria-label="Categoria" class="select" id="fcat" style="width:auto;"><option value="">Todas as categorias</option>${catOpts(state, f.cat)}</select><select class="select" id="fcenter" aria-label="Centro de custos"><option value="">Todos os centros</option>${centerOpts(state,f.center)}</select><select class="select" id="fsort" aria-label="Ordenar">${[['recentes','Mais recentes'],['antigos','Mais antigos'],['valor','Maior valor']].map(([v,l])=>`<option value="${v}" ${f.sort===v?'selected':''}>${l}</option>`).join('')}</select><button class="btn btn-ghost btn-sm" id="fReset">Limpar filtros</button></div></div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">${filterChips([{ id: 'all', label: 'Tudo' }, { id: 'in', label: 'Entradas' }, { id: 'out', label: 'Saídas' }, { id: 'transfer', label: 'Transferências' }], f.kind, 'data-fk')}<div style="display:flex;gap:6px;flex-wrap:wrap;"><button class="btn btn-secondary btn-sm" id="fTransfer">⇄ Transferir</button><button class="btn btn-secondary btn-sm" id="fImport">Importar extrato</button><button class="btn btn-secondary btn-sm" id="fCsv">CSV (seleção)</button><button class="btn btn-secondary btn-sm" id="fPdf">PDF</button></div></div>
      ${writable ? `<div class="fin-bulk"><label><input type="checkbox" id="fSelectAll" ${chosenTx.size&&chosenTx.size===list.length?'checked':''}/> Selecionar todos visíveis</label><span id="fSelected">${chosenTx.size} selecionado(s)</span><button class="btn btn-secondary btn-sm" id="fBulk" ${chosenTx.size?'':'disabled'}>Editar seleção</button></div>` : ''}
      <div style="display:flex;gap:16px;font-size:12.5px;margin:10px 0;flex-wrap:wrap;"><span>${list.length} lançamento(s)</span><span class="text-success">Entradas <strong class="tabular">${fmtBRL(inSum)}</strong></span><span class="text-danger">Saídas <strong class="tabular">${fmtBRL(outSum)}</strong></span><span>Resultado <strong class="tabular">${fmtBRL(inSum - outSum)}</strong></span></div>
      ${list.length ? `<div class="table-wrap"><table class="data-table ledger-table"><thead><tr>${writable?'<th aria-label="Selecionar"></th>':''}<th>Data</th><th>Descrição</th><th>Conta</th><th>Categoria</th><th style="text-align:right;">Valor</th><th></th></tr></thead><tbody>${list.map(t => { const k = txKind(t); return `<tr>${writable?`<td><input type="checkbox" aria-label="Selecionar ${esc(t.desc)}" data-fsel="${esc(t.id)}" ${chosenTx.has(t.id)?'checked':''}/></td>`:''}<td data-label="Data">${fmtDate(txDate(t))}</td><td data-label="Descrição"><strong>${esc(t.desc)}</strong><div class="text-dim" style="font-size:11px;">${esc(originLabel(t))} · ${esc(t.center||'Geral')}</div>${t.notes ? `<div class="text-dim" style="font-size:11.5px;">${esc(t.notes)}</div>` : ''}${t.attachment ? ` <button type="button" class="btn btn-ghost btn-xs" data-tx-proof="${t.id}" style="padding:2px 6px;font-size:11px;">📎 Ver anexo</button>` : ''}</td><td data-label="Conta" class="text-muted" style="font-size:12.5px;">${esc(accOfTx(state, t)?.name || t.account || '—')}${k === 'transfer' ? ` → ${esc(accById(state, t.toAccountId)?.name || t.toAccount || '')}` : ''}</td><td data-label="Categoria">${badge(t.category || '—', k === 'transfer' ? 'accent' : 'neutral')}</td><td data-label="Valor" class="tabular" style="text-align:right;"><strong class="${k === 'transfer' ? '' : t.amount >= 0 ? 'text-success' : 'text-danger'}">${k === 'transfer' ? '⇄ ' + fmtBRL(Math.abs(t.amount)) : (t.amount >= 0 ? '+' : '') + fmtBRL(t.amount)}</strong></td><td><div class="pill-btns"><button class="btn btn-ghost btn-xs" data-info-tx="${esc(t.id)}">Detalhes</button>${writable?`<button class="btn btn-ghost btn-xs" data-etx="${esc(t.id)}">Editar</button>${!t.origin?`<button class="btn btn-ghost btn-xs" aria-label="Excluir lançamento" data-dtx="${esc(t.id)}">✕</button>`:''}`:''}</div></td></tr>`; }).join('')}</tbody></table></div>` : emptyState('🧾', 'Nada no período', 'Mude os filtros ou lance uma transação.')}
    </div>`,
    bind(root) {
      const q = root.querySelector('#fq');
      let timer;
      function applySearch() {
        clearTimeout(timer);
        if (!q.isConnected) return;
        const focused = document.activeElement === q;
        const cursor = q.selectionStart;
        f.q = q.value;
        rerender();
        if (focused) {
          const field = root.querySelector('#fq');
          field.focus({ preventScroll: true });
          field.setSelectionRange(cursor, cursor);
        }
      }
      q.addEventListener('input', () => {
        clearTimeout(timer);
        f.q = q.value;
        timer = setTimeout(applySearch, 220);
      });
      q.addEventListener('keydown', event => {
        if (event.key === 'Enter') applySearch();
      });
      root.querySelector('#fper')?.addEventListener('change', (e) => { f.period = e.target.value; rerender(); });
      root.querySelector('#ffrom')?.addEventListener('change', (e) => { f.from = e.target.value; rerender(); });
      root.querySelector('#fto')?.addEventListener('change', (e) => { f.to = e.target.value; rerender(); });
      root.querySelector('#facc')?.addEventListener('change', (e) => { f.acc = e.target.value; rerender(); });
      root.querySelector('#fcat')?.addEventListener('change', (e) => { f.cat = e.target.value; rerender(); });
      root.querySelector('#fcenter')?.addEventListener('change',e=>{f.center=e.target.value;rerender();});
      root.querySelector('#fsort')?.addEventListener('change',e=>{f.sort=e.target.value;rerender();});
      root.querySelector('#fReset')?.addEventListener('click',()=>{f=cleanFilter();chosenTx.clear();rerender();});
      const syncSelection=()=>{ const boxes=[...root.querySelectorAll('[data-fsel]')]; chosenTx=new Set(boxes.filter(x=>x.checked).map(x=>x.dataset.fsel)); const all=root.querySelector('#fSelectAll'); if(all){all.checked=boxes.length>0&&chosenTx.size===boxes.length;all.indeterminate=chosenTx.size>0&&chosenTx.size<boxes.length;} const n=root.querySelector('#fSelected');if(n)n.textContent=chosenTx.size+' selecionado(s)'; const b=root.querySelector('#fBulk');if(b)b.disabled=!chosenTx.size; };
      root.querySelectorAll('[data-fsel]').forEach(b=>b.addEventListener('change',syncSelection));
      root.querySelector('#fSelectAll')?.addEventListener('change',e=>{root.querySelectorAll('[data-fsel]').forEach(b=>b.checked=e.target.checked);syncSelection();});
      root.querySelector('#fBulk')?.addEventListener('click',()=>{
        if(!writable||!chosenTx.size)return;
        openModal('Editar lançamentos selecionados',`<form id="bulkTx"><p class="text-muted">${chosenTx.size} lançamento(s). Valores e saldos não serão alterados.</p><div class="form-group"><label class="form-label">Categoria</label><select class="select" name="cat"><option value="">Manter atual</option>${catOpts(state)}</select></div><div class="form-group"><label class="form-label">Centro de custos</label><select class="select" name="center"><option value="">Manter atual</option>${centerOpts(state,'')}</select></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Aplicar à seleção</button></div></form>`,m=>m.querySelector('#bulkTx').addEventListener('submit',e=>{e.preventDefault();const fd=new FormData(e.target);for(const t of list.filter(t=>chosenTx.has(t.id))){if(fd.get('cat')&&txKind(t)!=='transfer')t.category=fd.get('cat');if(fd.get('center'))t.center=fd.get('center');(t.history ||= []).unshift({at:new Date().toISOString(),by:state.user?.name||'Diretoria',text:'Classificação em lote'});}chosenTx.clear();persist();closeModal();rerender();toast('Classificação atualizada.');}));
      });
      root.querySelectorAll('[data-info-tx]').forEach(b=>b.addEventListener('click',()=>{const t=list.find(x=>x.id===b.dataset.infoTx);if(!t)return;openModal('Detalhes do lançamento',`<p><strong>${esc(t.desc)}</strong></p><p>${fmtDate(txDate(t))} · ${fmtBRL(t.amount)}</p><p>Origem: ${esc(originLabel(t))} · ${esc(t.origin||'Manual')}</p><p>Centro de custos: ${esc(t.center||'Geral')}</p><p>Conta: ${esc(accOfTx(state,t)?.name||t.account||'—')}</p><p>${esc(t.notes||'Sem observações')}</p><h3>Histórico</h3>${(t.history||[]).slice(0,20).map(h=>`<p>${fmtDate(h.at,true)} · ${esc(h.by)} · ${esc(h.text)}</p>`).join('')||'<p class="text-dim">Nenhuma edição registrada.</p>'}`);}));
      root.querySelectorAll('[data-fk]').forEach(b => b.addEventListener('click', () => { f.kind = b.dataset.fk; rerender(); }));
      root.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => ctx.navigate('financeiro', b.dataset.go)));
      root.querySelector('#fTransfer')?.addEventListener('click', () => txForm(ctx, null, 'transfer'));
      root.querySelector('#fImport')?.addEventListener('click', () => importForm(ctx));
      root.querySelectorAll('[data-tx-proof]').forEach(b => b.addEventListener('click', () => { const t = state.transactions.find(x => x.id === b.dataset.txProof); if (t?.attachment) openProofModal(openModal, t.attachment, { title: 'Comprovante do lançamento', subtitle: `${t.desc} • ${fmtBRL(t.amount)}` }); }));
      root.querySelectorAll('[data-etx]').forEach(b => b.addEventListener('click', () => txForm(ctx, state.transactions.find(t => t.id === b.dataset.etx))));
      root.querySelectorAll('[data-dtx]').forEach(b => b.addEventListener('click', () => { const t = state.transactions.find(x => x.id === b.dataset.dtx); confirmDialog(openModal, closeModal, 'Apagar transação', `Apagar "${t.desc}"? O saldo da conta volta ao que era.`, () => { undoTx(state, t); state.transactions = state.transactions.filter(x => x.id !== t.id); persist(); toast('Transação apagada e saldo ajustado.'); rerender(); }, 'Apagar'); }));
      const exportRows = () => list.filter(t=>!chosenTx.size||chosenTx.has(t.id)).map(t => [fmtDate(txDate(t)), t.desc, txKind(t) === 'transfer' ? 'Transferência' : t.amount >= 0 ? 'Entrada' : 'Saída', accOfTx(state, t)?.name || t.account || '', t.toAccount || '', t.category, String(t.amount).replace('.', ','), t.notes || '', originLabel(t), t.center||'Geral']);
      root.querySelector('#fCsv')?.addEventListener('click', () => { downloadCsvRows(`extrato-metralha-${todayIso()}.csv`, ['Data', 'Descrição', 'Tipo', 'Conta', 'Conta destino', 'Categoria', 'Valor', 'Observação', 'Origem', 'Centro de custos'], exportRows()); toast('CSV exportado.'); });
      root.querySelector('#fPdf')?.addEventListener('click', () => printDocument('Extrato — Atlética Metralha', `<h1>Extrato financeiro</h1><p>Atlética Metralha • A.A.A.P.H.K. • ${fmtDate(from === '0000-01-01' ? '' : from)} a ${fmtDate(to === '9999-12-31' ? todayIso() : to)}</p><p>Entradas ${fmtBRL(inSum)} • Saídas ${fmtBRL(outSum)} • Resultado ${fmtBRL(inSum - outSum)} • ${canSeeBalance(state) ? 'Saldo atual ' + fmtBRL(bal) : ''}</p><table><thead><tr><th>Data</th><th>Descrição</th><th>Conta</th><th>Categoria</th><th>Valor</th></tr></thead><tbody>${list.map(t => `<tr><td>${fmtDate(txDate(t))}</td><td>${esc(t.desc)}</td><td>${esc(accOfTx(state, t)?.name || '')}</td><td>${esc(t.category)}</td><td style="text-align:right">${fmtBRL(t.amount)}</td></tr>`).join('')}</tbody></table>`));
    }
  };
}

export function txForm(ctx, t, forceKind = '') {
  const { state, openModal, closeModal, persist, toast, rerender } = ctx;
  if (!finWritable(state)) return;
  if (t?.origin) { openModal('Editar classificação',`<form id="linkedTx"><p class="text-muted">Lançamento vinculado a ${esc(originLabel(t))}. Valor, data e conta são controlados pela origem.</p><div class="form-group"><label class="form-label">Categoria</label><select name="cat" class="select">${catOpts(state,t.category)}</select></div><div class="form-group"><label class="form-label">Centro de custos</label><select name="center" class="select">${centerOpts(state,t.center||'Geral')}</select></div><div class="form-group"><label class="form-label">Observação</label><textarea name="notes" class="textarea">${esc(t.notes||'')}</textarea></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`,m=>m.querySelector('#linkedTx').addEventListener('submit',e=>{e.preventDefault();const fd=new FormData(e.target);if(txKind(t)!=='transfer')t.category=fd.get('cat');t.center=fd.get('center');t.notes=fd.get('notes');(t.history||=[]).unshift({at:new Date().toISOString(),by:state.user?.name||'Diretoria',text:'Classificação editada'});persist();closeModal();rerender();toast('Lançamento atualizado.');}));return; }
  const k0 = forceKind || (t ? txKind(t) : 'out');
  let attach = t?.attachment || '';
  openModal(t ? 'Editar transação' : k0 === 'transfer' ? 'Transferir entre contas' : 'Nova transação', `<form id="txf">
    <div class="seg" data-seg="kind" style="margin-bottom:12px;">${[['in', 'Entrada'], ['out', 'Saída'], ['transfer', 'Transferência']].map(([v, l]) => `<button type="button" class="${k0 === v ? 'active' : ''}" data-v="${v}">${l}</button>`).join('')}</div><input type="hidden" name="kind" value="${k0}"/>
    <div class="form-group"><label class="form-label">Descrição *</label><input class="input" name="desc" value="${esc(t?.desc || '')}" required placeholder="Ex.: Compra de bolas para o futsal"/></div>
    <div class="grid-3"><div class="form-group"><label class="form-label">Valor (R$) *</label><input class="input" type="number" step="0.01" min="0.01" name="amount" value="${t ? Math.abs(t.amount) : ''}" required/></div><div class="form-group"><label class="form-label">Data</label><input class="input" type="date" name="date" value="${t ? txDate(t) : todayIso()}"/></div><div class="form-group" id="catBox"><label class="form-label">Categoria</label><select class="select" name="category">${catOpts(state, t?.category)}</select></div></div>
    <div class="grid-2"><div class="form-group"><label class="form-label" id="accLbl">Conta</label><select class="select" name="accountId">${accOpts(state, t ? accOfTx(state, t)?.id : (state.storeConfig?.receivingAccountId || ''))}</select></div><div class="form-group" id="toBox"><label class="form-label">Conta de destino</label><select class="select" name="toAccountId">${accOpts(state, t?.toAccountId)}</select></div></div>
    <div class="form-group"><label class="form-label">Centro de custos</label><select class="select" name="center">${centerOpts(state,t?.center||'Geral')}</select></div><div class="form-group"><label class="form-label">Observação</label><input class="input" name="notes" value="${esc(t?.notes || '')}"/></div>
    <div class="form-group"><label class="form-label">Comprovante / nota fiscal</label><div style="display:flex;gap:8px;align-items:center;"><input type="file" id="txAtt" accept="image/*,application/pdf"/><span id="attInfo" class="text-dim" style="font-size:12px;">${attach ? 'anexo salvo' : ''}</span></div></div>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">${t ? 'Salvar' : 'Lançar'}</button></div></form>`, (r) => {
    const sync = () => { const k = r.querySelector('[name=kind]').value; r.querySelector('#toBox').style.display = k === 'transfer' ? '' : 'none'; r.querySelector('#catBox').style.display = k === 'transfer' ? 'none' : ''; r.querySelector('#accLbl').textContent = k === 'transfer' ? 'Sai da conta' : k === 'in' ? 'Entra na conta' : 'Sai da conta'; };
    r.querySelectorAll('[data-seg] button').forEach(b => b.addEventListener('click', () => { r.querySelectorAll('[data-seg] button').forEach(x => x.classList.toggle('active', x === b)); r.querySelector('[name=kind]').value = b.dataset.v; sync(); }));
    sync();
    r.querySelector('#txAtt').addEventListener('change', async (e) => { const fl = e.target.files[0]; if (!fl) return; if (fl.size > 4 * 1048576) { toast('Arquivo acima de 4 MB.'); return; } attach = fl.type.startsWith('image/') ? await compressImage(fl, 1200) : await readFileAsDataUrl(fl); r.querySelector('#attInfo').textContent = fl.name; });
    r.querySelector('#txf').addEventListener('submit', (e) => {
      e.preventDefault(); const fd = new FormData(e.target); const kind = fd.get('kind'); const amount = Math.abs(Number(fd.get('amount')));
      if (!Number.isFinite(amount)||amount<=0||!String(fd.get('desc')).trim()||!accById(state,fd.get('accountId'))||(kind==='transfer'&&!accById(state,fd.get('toAccountId')))) {toast('Confira o valor, descrição e contas.');return;}
      if (kind === 'transfer' && fd.get('accountId') === fd.get('toAccountId')) { toast('Escolha contas diferentes.'); return; }
      const data = { date: fd.get('date') || todayIso(), desc: String(fd.get('desc')).trim(), category: fd.get('category'), accountId: fd.get('accountId'), toAccountId: kind === 'transfer' ? fd.get('toAccountId') : '', amount: kind === 'out' ? -amount : amount, kind, notes: fd.get('notes'), attachment: attach };
      const h={at:new Date().toISOString(),by:state.user?.name||'Diretoria',text:t?'Editado (valor anterior '+fmtBRL(t.amount)+')':'Criado manualmente'};
      if (t) { undoTx(state,t); const n=postTx(state,data); state.transactions.shift();Object.assign(t,{...n,id:t.id,createdAt:t.createdAt,origin:t.origin||'',center:fd.get('center'),history:[h,...(t.history||[])]});}
      else {const n=postTx(state,data);n.center=fd.get('center');n.history=[h];}
      persist(); closeModal(); toast(t ? 'Transação atualizada.' : kind === 'transfer' ? 'Transferência registrada.' : 'Lançado.'); rerender();
    });
  });
}

function importForm(ctx) {
  const {state,openModal,closeModal,persist,toast}=ctx;
  openModal('Importar extrato de demonstração', `<form id="imf"><p class="text-muted">OFX ou CSV (data; descrição; valor). Revise a prévia antes de enviar à conciliação. Não use extratos reais neste protótipo.</p><div class="form-group"><label class="form-label">Conta do extrato</label><select class="select" name="acc">${accOpts(state)}</select></div><div class="form-group"><input type="file" name="file" accept=".ofx,.csv,.txt" required/></div><div id="imPrev"></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary" id="imAction">Analisar arquivo</button></div></form>`,m=>{
    const form=m.querySelector('#imf'),prev=m.querySelector('#imPrev'),action=m.querySelector('#imAction');let staged=null,busy=false;
    function reset(){staged=null;prev.innerHTML='';action.textContent='Analisar arquivo';}
    form.elements.acc.onchange=reset;form.elements.file.onchange=reset;
    function dedup(rows,accId){
      const entries=[...(state.reconciliations||[]),...(state.transactions||[])].filter(x=>x.accountId===accId);
      const key=p=>p.fitid?'id:'+p.fitid:`${txDate(p)}|${round2(p.amount)}|${finNorm(p.desc)}`;
      const existing=new Set(entries.map(key));const valid=[];
      for(const p of rows){const k=key(p);if(existing.has(k))continue;existing.add(k);valid.push(p);}
      return valid;
    }
    form.onsubmit=async e=>{e.preventDefault();if(busy)return;const fd=new FormData(form),file=fd.get('file'),accId=fd.get('acc');if(!file?.size||!accById(state,accId)){toast('Escolha arquivo e conta.');return;}
      if(staged){const rows=dedup(staged.rows,accId);for(const p of rows)(state.reconciliations||=[]).unshift({id:uid('rec'),date:p.date,desc:p.desc,amount:p.amount,kind:p.amount>=0?'in':'out',category:guessCategory(p.desc,p.amount),accountId:accId,toAccountId:'',status:'Pendente',fitid:p.fitid||'',source:file.name});persist();closeModal();toast(rows.length+' movimentos enviados à conciliação.');ctx.navigate('financeiro','conciliacao');return;}
      if(file.size>5*1024*1024){toast('Arquivo acima de 5 MB.');return;}
      busy=true;action.disabled=true;try{const rows=parseStatement(await file.text());if(!rows.length){prev.innerHTML='<p class="text-danger">Nenhum lançamento reconhecido.</p>';return;}if(rows.length>3000){prev.innerHTML='<p class="text-danger">Limite de 3.000 lançamentos por arquivo.</p>';return;}
      const valid=dedup(rows,accId);prev.innerHTML=`<p><strong>${valid.length} novos · ${rows.length-valid.length} repetidos</strong></p><p class="text-muted">Entradas: ${fmtBRL(sum(valid.filter(p=>p.amount>0),p=>p.amount))} · Saídas: ${fmtBRL(sum(valid.filter(p=>p.amount<0),p=>-p.amount))}</p><div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Descrição</th><th>Valor</th></tr></thead><tbody>${valid.slice(0,12).map(p=>`<tr><td>${fmtDate(p.date)}</td><td>${esc(p.desc)}</td><td>${fmtBRL(p.amount)}</td></tr>`).join('')}</tbody></table></div>${valid.length>12?'<p class="text-dim">Prévia dos primeiros 12 movimentos.</p>':''}`;
      if(valid.length){staged={rows:valid};action.textContent='Enviar à conciliação';}}catch{prev.textContent='Não foi possível ler o arquivo.';}finally{busy=false;action.disabled=false;}
    };
  });
}

/* ---------------- A receber (Parcelas & Links de Cobrança Pix) ---------------- */
function openNewPayLinkModal(ctx) {
  const { state, openModal, closeModal, persist, toast, navigate, rerender } = ctx;
  openModal('🔗 Gerar Link de Cobrança Pix', `<form id="plForm">
    <p class="text-muted" style="font-size:12.5px;margin-bottom:12px;">Cria uma cobrança demonstrativa com QR Pix e comprovante. Não efetue pagamentos reais.</p>
    <div class="form-group"><label class="form-label">Descrição da cobrança *</label><input class="input" name="title" required placeholder="Ex.: Cota Patrocínio Automotivo / Rateio Kit Bateria"/></div>
    <div class="grid-3"><div class="form-group"><label class="form-label">Valor (R$) *</label><input class="input" type="number" step="0.01" min="0.5" name="amount" required/></div><div class="form-group"><label class="form-label">Vencimento</label><input class="input" type="date" name="due" value="${todayIso()}"/></div><div class="form-group"><label class="form-label">Categoria</label><select class="select" name="category">${catOpts(state, 'Eventos')}</select></div></div>
    <div class="grid-2"><div class="form-group"><label class="form-label">Nome do pagador</label><input class="input" name="payerName" placeholder="Ex.: João Silva"/></div><div class="form-group"><label class="form-label">WhatsApp</label><input class="input" name="payerWhatsapp" placeholder="(65) 99999-9999"/></div></div>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Criar link Pix</button></div></form>`, (m) => {
    m.querySelector('#plForm').addEventListener('submit', (e) => {
      e.preventDefault(); const fd = new FormData(e.target);
      const code = 'PIX-' + shortCode().slice(0, 6);
      const lk = { id: uid('pl'), demoPayment:true, code, title: String(fd.get('title')).trim(), amount: round2(fd.get('amount')), due: fd.get('due') || todayIso(), category: fd.get('category') || 'Outras receitas', payerName: String(fd.get('payerName') || '').trim(), payerWhatsapp: String(fd.get('payerWhatsapp') || '').trim(), status: 'Pendente', proof: '', createdAt: new Date().toISOString() };
      (state.paymentLinks = state.paymentLinks || []).unshift(lk);
      persist(); closeModal();
      const url = paymentLinkUrl(code);
      openModal('Link Pix demonstrativo pronto', `${pixCheckoutCardHtml(state, { amount: lk.amount, txid: code, description: lk.title })}
        <div class="form-group"><label class="form-label">Link público para enviar ao pagador</label><div style="display:flex;gap:6px;"><input class="input" readonly value="${esc(url)}" id="plOutUrl"/><button type="button" class="btn btn-primary btn-sm" id="plCopyBtn">🔗 Copiar link</button></div></div>
        <div class="modal-footer">${lk.payerWhatsapp ? `<a class="btn btn-secondary btn-sm" target="_blank" rel="noopener" href="${waLink(lk.payerWhatsapp, `Oi ${lk.payerName.split(' ')[0] || ''}! 🦁 Segue o link de demonstração da Atlética Metralha para pagamento via Pix (${lk.title} — ${fmtBRL(lk.amount)}) e envio do comprovante:\n${url}`)}">📲 Enviar no WhatsApp</a>` : ''}<button class="btn btn-primary btn-sm" data-close-modal>Concluir</button></div>`, (m2) => {
        bindPixCheckoutCard(m2, toast);
        m2.querySelector('#plCopyBtn')?.addEventListener('click', () => copyText(url, toast));
      });
      navigate('financeiro', 'receber'); rerender();
    });
  });
}

function viewReceivables(ctx) {
  const { state, persist, toast, rerender, openModal, closeModal } = ctx;
  const all = collectReceivables(state);
  const openItems = all.filter(x => x.status !== 'Pago');
  const reviewItems = all.filter(x => x.status === 'Em análise');
  const lateItems = all.filter(x => x.status !== 'Pago' && x.due && parseDate(x.due) && x.due < todayIso());
  const paidItems = all.filter(x => x.status === 'Pago');
  const match = (x) => {
    if (rcvFilter === 'abertos') return x.status !== 'Pago';
    if (rcvFilter === 'analise') return x.status === 'Em análise';
    if (rcvFilter === 'atrasados') return x.status !== 'Pago' && x.due && parseDate(x.due) && x.due < todayIso();
    if (rcvFilter === 'pagos') return x.status === 'Pago';
    return true;
  };
  const list = all.filter(match);
  return {
    html: `<div class="grid-4" style="margin-bottom:14px;">
      ${kpi('Total a receber', fmtBRL(sum(openItems, x => x.amount)), `${openItems.length} parcela(s) / link(s) em aberto`, 'warning')}
      ${kpi('Comprovantes em análise', reviewItems.length, reviewItems.length ? `${fmtBRL(sum(reviewItems, x => x.amount))} aguardando aprovação` : 'nenhum pendente agora', reviewItems.length ? 'accent' : '')}
      ${kpi('Em atraso', fmtBRL(sum(lateItems, x => x.amount)), `${lateItems.length} vencida(s)`, lateItems.length ? 'danger' : '')}
      ${kpi('Parcelas/links quitados', fmtBRL(sum(paidItems, x => x.amount)), `${paidItems.length} baixa(s) no caixa`, 'success')}
    </div>
    <div class="card">
      <div class="card-header" style="flex-wrap:wrap;gap:8px;">
        ${filterChips([
          { id: 'abertos', label: 'Em aberto', count: openItems.length },
          { id: 'analise', label: 'Comprovante enviado', count: reviewItems.length },
          { id: 'atrasados', label: 'Atrasados', count: lateItems.length },
          { id: 'pagos', label: 'Quitados', count: paidItems.length },
          { id: 'todos', label: 'Todos', count: all.length }
        ], rcvFilter, 'data-rcvf')}
        <div class="pill-btns">
          <button class="btn btn-secondary btn-sm" id="rcvSync">🔄 Buscar comprovantes enviados</button>
          <button class="btn btn-primary btn-sm" id="rcvNewLink">🔗 + Link de cobrança Pix</button>
        </div>
      </div>
      <div class="fin-flex" style="margin-bottom:12px;"><input class="input" id="rcvQuery" aria-label="Buscar parcelas e links" placeholder="Buscar pagador, código ou descrição" value="${esc(rcvQuery)}"/><span id="rcvCount" class="text-muted"></span></div>
      ${list.length ? `<div class="table-wrap"><table class="data-table fin-receivable-table"><thead><tr><th>Pagador</th><th>Origem / Parcela</th><th>Vencimento</th><th style="text-align:right;">Valor</th><th>Situação</th><th style="text-align:right;">Ações</th></tr></thead><tbody>
        ${list.map(it => `<tr data-rcvsearch="${esc(finNorm([it.payer,it.code,it.title,it.phone,it.amount].join(' ')))}" style="${it.status === 'Em análise' ? 'background:rgba(56,189,248,.06);' : ''}">
          <td data-label="Pagador"><strong>${esc(it.payer)}</strong><div class="text-dim" style="font-size:11.5px;">#${esc(it.code)}${it.phone ? ` • ${esc(it.phone)}` : ''}</div></td>
          <td data-label="Origem / parcela"><strong>${esc(it.title)}</strong>${it.proof ? `<div style="margin-top:4px;"><button type="button" class="btn btn-secondary btn-xs" data-rcv-view="${esc(it.key)}">👁️ Ver comprovante</button></div>` : ''}</td>
          <td data-label="Vencimento" style="white-space:nowrap;">${fmtDate(it.due)}</td>
          <td data-label="Valor" class="tabular" style="text-align:right;white-space:nowrap;"><strong>${fmtBRL(it.amount)}</strong></td>
          <td data-label="Situação">${statusBadge(it.status)}</td>
          <td data-label="Ações"><div class="pill-btns" style="justify-content:flex-end;flex-wrap:wrap;">
            ${it.status === 'Pago'
              ? (it.proof ? `<button type="button" class="btn btn-ghost btn-xs" data-rcv-view="${esc(it.key)}">📎 Ver</button>` : '<span class="text-dim" style="font-size:11.5px;">Quitado</span>')
              : `${it.status === 'Em análise' ? `<button type="button" class="btn btn-success btn-xs" data-rcv-ok="${esc(it.key)}">✔ Aprovar</button><button type="button" class="btn btn-danger btn-xs" data-rcv-no="${esc(it.key)}" title="Recusar comprovante">✕</button>` : `<button type="button" class="btn btn-ghost btn-xs" data-rcv-copy="${esc(it.link)}" title="Copiar link de pagamento com QR Pix">🔗 Link</button><a class="btn btn-secondary btn-xs" target="_blank" rel="noopener" href="${waLink(it.phone, `Oi ${String(it.payer).split(' ')[0]}! 🦁 Segue o link de demonstração da Atlética Metralha referente a ${it.title} (${fmtBRL(it.amount)}, vencimento ${fmtDate(it.due)}):\n${it.link}`)}" style="text-decoration:none;">📲 Cobrar</a><button type="button" class="btn btn-success btn-xs" data-rcv-ok="${esc(it.key)}">✔ Baixa</button>`}
                 ${it.kind === 'pay_link' ? `<button type="button" class="btn btn-ghost btn-xs" data-rcv-edit="${esc(it.lk.id)}" title="Editar link">✏️</button><button type="button" class="btn btn-ghost btn-xs" data-rcv-del="${esc(it.lk.id)}" title="Apagar link">🗑</button>` : ''}`}
          </div></td>
        </tr>`).join('')}
      </tbody></table></div>` : emptyState('🏦', 'Nenhuma parcela ou cobrança neste filtro', 'Parcelas de Pix parcelado e links avulsos aparecem automaticamente aqui.')}
    </div>`,
    bind(root) {
      const search=root.querySelector('#rcvQuery');const apply=()=>{let n=0;const words=finNorm(search.value).split(/\s+/).filter(Boolean);root.querySelectorAll('[data-rcvsearch]').forEach(tr=>{tr.hidden=!words.every(w=>tr.dataset.rcvsearch.includes(w));if(!tr.hidden)n++;});root.querySelector('#rcvCount').textContent=n+' resultado(s)';};search.addEventListener('input',()=>{rcvQuery=search.value;apply();});apply();
      root.querySelectorAll('[data-rcvf]').forEach(b => b.addEventListener('click', () => { rcvFilter = b.dataset.rcvf; rerender(); }));
      root.querySelector('#rcvSync')?.addEventListener('click', () => ctx.syncIncomingProofs?.(false));
      root.querySelector('#rcvNewLink')?.addEventListener('click', () => openNewPayLinkModal(ctx));
      root.querySelectorAll('[data-rcv-view]').forEach(b => b.addEventListener('click', () => {
        const it = all.find(x => x.key === b.dataset.rcvView);
        if (it?.proof) openProofModal(openModal, it.proof, { title: `Comprovante — ${it.title}`, subtitle: `${it.payer} • ${fmtBRL(it.amount)}` });
      }));
      root.querySelectorAll('[data-rcv-copy]').forEach(b => b.addEventListener('click', () => copyText(b.dataset.rcvCopy, toast)));
      root.querySelectorAll('[data-rcv-edit]').forEach(b => b.addEventListener('click', () => {
        const lk = (state.paymentLinks || []).find(x => x.id === b.dataset.rcvEdit); if (!lk) return;
        openModal('Editar link de cobrança Pix', `<form id="plEditForm">
          <div class="form-group"><label class="form-label">Descrição *</label><input class="input" name="title" required value="${esc(lk.title || '')}"/></div>
          <div class="grid-2"><div class="form-group"><label class="form-label">Valor (R$) *</label><input class="input" type="number" step="0.01" min="0.5" name="amount" required value="${lk.amount}"/></div><div class="form-group"><label class="form-label">Vencimento</label><input class="input" type="date" name="due" value="${esc(lk.due || todayIso())}"/></div></div>
          <div class="grid-2"><div class="form-group"><label class="form-label">Nome do pagador</label><input class="input" name="payerName" value="${esc(lk.payerName || '')}"/></div><div class="form-group"><label class="form-label">WhatsApp</label><input class="input" name="payerWhatsapp" value="${esc(lk.payerWhatsapp || '')}"/></div></div>
          <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar alterações</button></div>
        </form>`, (m) => m.querySelector('#plEditForm').addEventListener('submit', (e) => {
          e.preventDefault(); const fd = new FormData(e.target);
          Object.assign(lk, { title: String(fd.get('title')).trim(), amount: round2(fd.get('amount')), due: String(fd.get('due') || todayIso()), payerName: String(fd.get('payerName') || '').trim(), payerWhatsapp: String(fd.get('payerWhatsapp') || '').trim() });
          persist(); closeModal(); toast('Link de cobrança atualizado!'); rerender();
        }));
      }));
      root.querySelectorAll('[data-rcv-del]').forEach(b => b.addEventListener('click', () => {
        const lk = (state.paymentLinks || []).find(x => x.id === b.dataset.rcvDel);
        confirmDialog(openModal, closeModal, 'Apagar link de cobrança', `Tem certeza que deseja apagar o link "${lk?.title || ''}" (${fmtBRL(lk?.amount || 0)})? Essa ação não pode ser desfeita.`, () => {
          state.paymentLinks = (state.paymentLinks || []).filter(x => x.id !== b.dataset.rcvDel);
          persist(); toast('Link apagado.'); rerender();
        }, 'Apagar');
      }));
      root.querySelectorAll('[data-rcv-no]').forEach(b => b.addEventListener('click', () => {
        const it = all.find(x => x.key === b.dataset.rcvNo); if (!it) return;
        if (it.kind === 'event_inst' || it.kind === 'shop_inst') { if (it.inst.proofId) updatePaymentProofStatus(it.inst.proofId, 'Recusado'); it.inst.status = 'Pendente'; }
        else if (it.lk) { if (it.lk.proofId) updatePaymentProofStatus(it.lk.proofId, 'Recusado'); it.lk.status = 'Pendente'; }
        persist(); toast('Comprovante recusado. Cobrança voltou para Em aberto.'); rerender();
      }));
      root.querySelectorAll('[data-rcv-ok]').forEach(b => b.addEventListener('click', () => {
        const it = all.find(x => x.key === b.dataset.rcvOk); if (!it) return;
        const doApprove = (proofData = '') => {
          if(it.lk ? !['Pendente','Em análise'].includes(it.lk.status) : !['Pendente','Aprovado'].includes(it.o?.status)||it.inst?.status==='Pago'||it.ev?.cancelled){toast('Cobrança indisponível ou já liquidada.');return;}
          if(it.o?.status==='Pendente'&&it.inst?.n!==1){toast('Confirme a entrada antes das demais parcelas.');return;}
          if(!Number.isFinite(it.amount)||it.amount<=0||!state.accounts?.length){toast('Revise o valor e a conta de recebimento.');return;}
          if (it.kind === 'event_inst') {
            if(it.o.status==='Pendente'&&!it.o.reserved){try{commitOrder(it.ev,it.o);}catch(err){toast(err.message);return;}}
            if (proofData) it.inst.proof = proofData;
            it.inst.status = 'Pago'; it.inst.paidAt = new Date().toISOString();
            recordSalePayment(state, { pay: 'Pix', amount: it.inst.amount, desc: `Parcela ${it.inst.n}/${it.o.installments.length} — ${it.ev.name} #${it.o.code} (${it.o.buyer})`, category: 'Eventos', origin: `ev:${it.ev.id}:${it.o.id}:p${it.inst.n}`, proof: it.inst.proof || '' });
            if (it.inst.n === 1 && it.o.status === 'Pendente') { it.o.status = 'Aprovado'; it.o.reason = ''; it.o.proof ||= it.inst.proof || ''; }
            if (it.inst.proofId) updatePaymentProofStatus(it.inst.proofId, 'Aprovado');
          } else if (it.kind === 'shop_inst') {
            if(it.inst.n===1&&it.o.status==='Pendente'){try{commitShopOrder(state,it.o,1);}catch(err){toast(err.message);return;}}
            if (proofData) it.inst.proof = proofData;
            it.inst.status = 'Pago'; it.inst.paidAt = new Date().toISOString();
            const nm = it.o.buyer || it.o.customer || 'Cliente';
            recordSalePayment(state, { pay: 'Pix', amount: it.inst.amount, desc: `Parcela ${it.inst.n}/${it.o.installments.length} — Lojinha #${it.o.code} (${nm})`, category: 'Vendas Lojinha', origin: `shop:${it.o.id}:p${it.inst.n}`, proof: it.inst.proof || '' });
            if (it.inst.n === 1 && it.o.status === 'Pendente') { it.o.status = 'Aprovado'; it.o.reason = ''; it.o.proof ||= it.inst.proof || ''; }
            if (it.inst.proofId) updatePaymentProofStatus(it.inst.proofId, 'Aprovado');
          } else if (it.lk) {
            if (proofData) it.lk.proof = proofData;
            it.lk.status = 'Pago'; it.lk.paidAt = new Date().toISOString();
            recordSalePayment(state, { pay: 'Pix', amount: it.lk.amount, desc: `Link Pix #${it.lk.code} — ${it.lk.title}${it.lk.payerName ? ` (${it.lk.payerName})` : ''}`, category: it.lk.category || 'Outras receitas', origin: `link:${it.lk.code}`, proof: it.lk.proof || '' });
            if (it.lk.proofId) updatePaymentProofStatus(it.lk.proofId, 'Aprovado');
          }
          persist(); closeModal(); toast(`Baixa confirmada: ${fmtBRL(it.amount)} creditado no Caixa e lançado no Extrato!`); rerender();
        };
        if (it.proof) {
          const isPdf = /^data:application\/pdf/i.test(it.proof) || /\.pdf(\?|$)/i.test(it.proof);
          openModal(`Confirmar recebimento — ${fmtBRL(it.amount)}`, `<p class="text-muted" style="font-size:13px;margin-bottom:10px;"><strong>${esc(it.payer)}</strong> • ${esc(it.title)}</p><div style="background:#0a0f1f;border:1px solid var(--border);border-radius:12px;padding:10px;text-align:center;margin-bottom:12px;">${isPdf ? `<div style="padding:18px;color:#cbd5e1;">📄 Arquivo PDF anexado</div>` : `<img src="${esc(it.proof)}" alt="Comprovante" style="max-height:320px;max-width:100%;border-radius:10px;object-fit:contain;background:#fff;"/>`}</div><div class="modal-footer" style="justify-content:space-between;"><button type="button" class="btn btn-ghost btn-sm" id="btnExpandProof">🔍 Ampliar / Baixar</button><div style="display:flex;gap:8px;"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button type="button" class="btn btn-success" id="btnConfirmProofNow">✔ Confirmar no Caixa e Extrato</button></div></div>`, (m) => {
            m.querySelector('#btnExpandProof')?.addEventListener('click', () => openProofModal(openModal, it.proof, { title: `Comprovante — ${it.title}`, subtitle: `${it.payer} • ${fmtBRL(it.amount)}` }));
            m.querySelector('#btnConfirmProofNow')?.addEventListener('click', () => doApprove());
          }, true);
        } else {
          openModal(`Dar baixa em ${esc(it.title)}`, `<form id="manualRcvForm"><p class="text-muted" style="font-size:13px;margin-bottom:10px;">Pagador: <strong>${esc(it.payer)}</strong> • Valor: <strong>${fmtBRL(it.amount)}</strong></p><div class="form-group"><label class="form-label">Anexar comprovante (opcional)</label><input class="input" type="file" id="rcvProofIn" accept="image/*,application/pdf"/></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-success">✔ Confirmar recebimento e lançar no Extrato</button></div></form>`, (m) => {
            let pr = '';
            m.querySelector('#rcvProofIn')?.addEventListener('change', async (evIn) => { const fl = evIn.target.files[0]; if (fl) pr = fl.type.startsWith('image/') ? await compressImage(fl, 1200) : await readFileAsDataUrl(fl); });
            m.querySelector('#manualRcvForm').addEventListener('submit', (e) => { e.preventDefault(); doApprove(pr); });
          });
        }
      }));
    }
  };
}

/* ---------------- Conciliação ---------------- */
let reconFilter='pending',reconQuery='';
function viewRecon(ctx) {
 const {state,persist,toast,rerender,openModal,closeModal}=ctx;

 const all=state.reconciliations||[],pend=all.filter(r=>r.status==='Pendente');
 const candidates=new Map(pend.map(r=>[r.id,reconcileCandidates(state,r)]));
 const possible=pend.filter(r=>candidates.get(r.id).length);
 const list=all.filter(r=>reconFilter==='all'||reconFilter==='pending'&&r.status==='Pendente'||reconFilter==='matches'&&r.status==='Pendente'&&candidates.get(r.id)?.length||reconFilter==='done'&&r.status==='Conciliado'||reconFilter==='ignored'&&r.status==='Ignorado').sort((a,b)=>String(txDate(b)).localeCompare(txDate(a)));
 const desc=r=>r.confirmOnly?'Venda já registrada':r.source?'Extrato importado':'Movimento demonstrativo';
 return {html:`<div class="grid-3" style="margin-bottom:14px;">${kpi('A conferir',pend.length,'Movimentos pendentes','warning')}${kpi('Possíveis correspondências',possible.length,'Conferir antes de lançar','accent')}${kpi('Conciliados',all.filter(r=>r.status==='Conciliado').length,'Histórico registrado','success')}</div><div class="card"><div class="card-header fin-flex"><div><div class="card-title">Conciliação financeira</div><div class="card-subtitle">Protótipo sem sincronização bancária. Compare os dados e vincule ao extrato existente ou registre um movimento novo.</div></div><div class="pill-btns"><button class="btn btn-secondary btn-sm" id="rcImport">Importar OFX/CSV</button><button class="btn btn-primary btn-sm" id="rcRefresh">Atualizar fila</button></div></div><div class="fin-flex">${filterChips([{id:'pending',label:'Pendentes',count:pend.length},{id:'matches',label:'Possíveis correspondências',count:possible.length},{id:'done',label:'Conciliados'},{id:'ignored',label:'Ignorados'},{id:'all',label:'Todos'}],reconFilter,'data-rcfilter')}<input class="input" id="rcQuery" aria-label="Buscar conciliação" placeholder="Buscar descrição, referência ou valor" value="${esc(reconQuery)}"/></div><p class="text-dim" id="rcCount"></p><div class="fin-recon-list">${list.map(r=>{const n=candidates.get(r.id)?.length||0,issue=r.status==='Pendente'?reconcileIssue(state,r):'';return `<article class="fin-recon-row" data-recon-search="${esc(finNorm([r.desc,r.ref,r.source,r.amount,fmtBRL(r.amount),accById(state,r.accountId)?.name].join(' ')))}"><div><strong>${esc(r.desc)}</strong><small>${fmtDate(txDate(r))} · ${esc(desc(r))} · ${esc(accById(state,r.accountId)?.name||'Conta não definida')}</small><div class="fin-routine-status">${r.status!=='Pendente'?badge(r.status,r.status==='Conciliado'?'success':'neutral'):issue?badge('Revisar dados','danger'):n?badge(n+' possível(is) vínculo(s)','warning'):badge(r.confirmOnly?'Vínculo necessário':'Sem correspondência','neutral')}</div>${r.resolution?'<small>'+esc(r.resolution)+(r.resolutionReason?' · '+esc(r.resolutionReason):'')+'</small>':''}</div><strong class="tabular ${Number(r.amount)>=0?'text-success':'text-danger'}">${fmtBRL(r.amount)}</strong><div class="pill-btns">${r.status==='Pendente'?'<button class="btn btn-primary btn-sm" data-rc-review="'+esc(r.id)+'">Conferir</button><button class="btn btn-ghost btn-sm" data-rc-ignore="'+esc(r.id)+'">Ignorar</button>':r.status==='Ignorado'?'<button class="btn btn-secondary btn-sm" data-rcback="'+esc(r.id)+'">Reabrir</button>':'<button class="btn btn-secondary btn-sm" data-rc-review="'+esc(r.id)+'">Detalhes</button>'}</div></article>`;}).join('')||emptyState('✅','Nada neste filtro','Importe um extrato fictício ou atualize a fila.')}</div></div>`,bind(root){
  const find=id=>all.find(r=>r.id===id);
  const search=root.querySelector('#rcQuery'),apply=()=>{const words=finNorm(search.value).split(/\s+/).filter(Boolean);let n=0;root.querySelectorAll('[data-recon-search]').forEach(e=>{e.hidden=!words.every(w=>e.dataset.reconSearch.includes(w));if(!e.hidden)n++;});root.querySelector('#rcCount').textContent=n+' movimento(s) exibido(s)';};
  search.oninput=()=>{reconQuery=search.value;apply();};apply();
  root.querySelectorAll('[data-rcfilter]').forEach(b=>b.onclick=()=>{reconFilter=b.dataset.rcfilter;rerender();});
  root.querySelector('#rcImport').onclick=()=>importForm(ctx);root.querySelector('#rcRefresh').onclick=()=>{let n;try{n=commitLocal(state,persist,()=>queueSalesRecon(state));}catch(err){return toast(err.message);}toast(n?n+' registro(s) atualizado(s).':'Fila atualizada.');rerender();};
  root.querySelectorAll('[data-rc-review]').forEach(b=>b.onclick=()=>{const r=find(b.dataset.rcReview);if(r)reconForm(ctx,r);});
  root.querySelectorAll('[data-rc-ignore]').forEach(b=>b.onclick=()=>{const r=find(b.dataset.rcIgnore);openModal('Ignorar movimento',`<form id="rcIgnoreForm"><p>${esc(r.desc)} · ${fmtBRL(r.amount)}</p><label class="form-label">Motivo *</label><textarea class="textarea" name="reason" required></textarea><div class="modal-footer"><button class="btn btn-secondary" type="button" data-close-modal>Cancelar</button><button class="btn btn-primary">Ignorar movimento</button></div></form>`,m=>m.querySelector('#rcIgnoreForm').onsubmit=e=>{e.preventDefault();try{ignoreReconciliation(state,r,new FormData(e.target).get('reason'));}catch(err){toast(err.message);return;}persist();closeModal();rerender();});});
  root.querySelectorAll('[data-rcback]').forEach(b=>b.onclick=()=>{const r=find(b.dataset.rcback);if(r?.status!=='Ignorado')return;r.status='Pendente';(r.history||=[]).unshift({at:new Date().toISOString(),by:state.user?.name||'Diretoria',text:'Reaberto para conferência'});persist();rerender();});
 }};
}
function reconForm(ctx,r){
 const {state,openModal,closeModal,persist,rerender,toast}=ctx;
 const history=()=> (r.history||[]).map(h=>`<p class="text-dim">${fmtDate(h.at,true)} · ${esc(h.by)} · ${esc(h.text)}</p>`).join('');
 if(r.status!=='Pendente'){const t=(state.transactions||[]).find(t=>t.id===r.txId);openModal('Detalhes da conciliação',`<h3>${esc(r.desc)}</h3><p>${fmtBRL(r.amount)} · ${fmtDate(txDate(r))}</p><p>${esc(r.resolution||r.status)} · ${esc(r.confirmedBy||'')}</p>${t?`<p>Extrato: ${esc(t.desc)} · ${fmtBRL(t.amount)}</p>`:''}${history()}`);return;}
 const cand=reconcileCandidates(state,r),issue=reconcileIssue(state,r);
 openModal('Conferir movimento',`<form id="rcResolve"><div class="grid-2"><div class="form-group"><label class="form-label">Data</label><input class="input" type="date" name="date" value="${esc(txDate(r))}" required/></div><div class="form-group"><label class="form-label">Valor absoluto (R$)</label><input class="input" type="number" min=".01" step=".01" name="amount" value="${Math.abs(Number(r.amount)||0)}" required/></div></div><div class="form-group"><label class="form-label">Descrição</label><input class="input" name="desc" value="${esc(r.desc)}" required/></div><div class="grid-2"><div class="form-group"><label class="form-label">Tipo</label><select class="select" name="kind">${[['in','Entrada'],['out','Saída'],['transfer','Transferência']].map(([v,l])=>`<option value="${v}" ${r.kind===v?'selected':''}>${l}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Conta</label><select class="select" name="accountId"><option value="">Selecione</option>${accOpts(state,r.accountId)}</select></div></div><div class="grid-2"><div class="form-group" id="rcCat"><label class="form-label">Categoria</label><select class="select" name="category">${catOpts(state,r.category)}</select></div><div class="form-group" id="rcTo"><label class="form-label">Conta de destino</label><select class="select" name="toAccountId"><option value="">Selecione</option>${accOpts(state,r.toAccountId)}</select></div></div><button type="button" class="btn btn-secondary btn-sm" id="rcSaveReview">Salvar dados e atualizar correspondências</button>${issue?'<p class="text-warning">'+esc(issue)+'</p>':''}${r.proof?'<button type="button" class="btn btn-secondary btn-sm" id="rcProof">Ver comprovante</button>':''}<hr/><h3>Comparar com o extrato</h3><p class="text-muted">Sugestões por referência ou mesma conta, tipo, valor e até três dias de diferença. A escolha é manual.</p>${cand.length?`<div class="stack-16">${cand.map(t=>`<label class="fin-recon-candidate"><input type="radio" name="tx" value="${esc(t.id)}"/><span><strong>${esc(t.desc)}</strong><small>${fmtDate(txDate(t))} · ${fmtBRL(t.amount)} · ${esc(accOfTx(state,t)?.name||'Conta desconhecida')}</small>${(state.reconciliations||[]).some(q=>q!==r&&q.status==='Conciliado'&&!q.confirmOnly&&q.txId===t.id)?'<small class="text-warning">Já vinculado a outro movimento</small>':''}${Math.round(Number(t.amount)*100)!==Math.round((r.kind==='in'?1:-1)*Math.abs(Number(r.amount))*100)||accOfTx(state,t)?.id!==r.accountId?'<small class="text-danger">Dados divergentes</small>':''}</span></label>`).join('')}</div>`:'<p class="text-dim">Nenhum lançamento compatível encontrado.</p>'}${!r.confirmOnly?`<div class="form-group"><label class="form-label">Justificativa para lançamento separado (obrigatória se houver possível vínculo)</label><input class="input" name="reason" placeholder="Ex.: duas compras do mesmo valor"/></div>`:'<p class="text-warning">Venda já contabilizada: a conciliação não gera outra receita.</p>'}<div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>${cand.length?'<button type="button" class="btn btn-success" id="rcLink">Vincular sem alterar saldo</button>':''}${!r.confirmOnly?'<button type="button" class="btn btn-primary" id="rcNewTx">Registrar novo lançamento</button>':''}</div></form>`,m=>{
  const form=m.querySelector('#rcResolve');const fields=['date','amount','desc','kind','accountId','toAccountId','category'];let dirty=false;
  const sync=()=>{m.querySelector('#rcTo').hidden=form.elements.kind.value!=='transfer';m.querySelector('#rcCat').hidden=form.elements.kind.value==='transfer';};
  sync();for(const f of fields)form.elements[f].addEventListener('input',()=>{dirty=true;sync();});
  m.querySelector('#rcSaveReview').onclick=()=>{if(!form.reportValidity())return;const fd=new FormData(form);const data={date:fd.get('date'),desc:String(fd.get('desc')).trim(),amount:(fd.get('kind')==='in'?1:-1)*Math.abs(Number(fd.get('amount'))),kind:fd.get('kind'),category:fd.get('category'),accountId:fd.get('accountId'),toAccountId:fd.get('kind')==='transfer'?fd.get('toAccountId'):''};const error=reconcileIssue(state,{...r,...data});if(error){toast(error);return;}Object.assign(r,data);(r.history||=[]).unshift({at:new Date().toISOString(),by:state.user?.name||'Diretoria',text:'Dados revisados manualmente'});persist();closeModal();rerender();reconForm(ctx,r);};
  m.querySelector('#rcProof')?.addEventListener('click',()=>openProofModal(openModal,r.proof,{title:'Comprovante da conciliação'}));
  const resolve=mode=>{if(dirty){toast('Salve os dados revisados antes de conciliar.');return;}const fd=new FormData(form);try{resolveReconciliation(state,r,{mode,txId:fd.get('tx'),reason:fd.get('reason')});}catch(err){toast(err.message);return;}persist();closeModal();rerender();toast('Movimento conciliado.');};
  m.querySelector('#rcLink')?.addEventListener('click',()=>resolve('link'));m.querySelector('#rcNewTx')?.addEventListener('click',()=>resolve('new'));
 });
}

/* ---------------- Reembolsos ---------------- */
function viewReimb(ctx) {
  const { state, persist, toast, rerender, openModal, closeModal } = ctx;
  const all = state.reimbursements || [];
  const counts = Object.fromEntries(['Pendente', 'Aprovado', 'Pago', 'Recusado','Cancelado'].map(s => [s, all.filter(r => r.status === s).length]));
  const list = all.filter(r => rbFilter === 'Todos' || r.status === rbFilter).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const owed = sum(all.filter(r=>r.status==='Aprovado'),r=>Number(r.amount)||0),requested=sum(all.filter(r=>r.status==='Pendente'),r=>Number(r.amount)||0);
  return {
    html: `<div class="grid-3" style="margin-bottom:14px;">${kpi('Aprovados a pagar', fmtBRL(owed), counts.Aprovado+' pedido(s)', 'warning')}${kpi('Aguardando aprovação',fmtBRL(requested),counts.Pendente+' solicitação(ões)')}${kpi('Pagos este mês', fmtBRL(all.filter(r => r.status === 'Pago' && (r.paidAt || '').startsWith(monthKey())).reduce((s, r) => s + r.amount, 0)), '', 'success')}</div>
    <div class="card"><div class="card-header" style="flex-wrap:wrap;gap:8px;">${filterChips([{ id: 'Pendente', label: 'Pendentes', count: counts.Pendente }, { id: 'Aprovado', label: 'Aprovados', count: counts.Aprovado }, { id: 'Pago', label: 'Pagos', count: counts.Pago }, { id: 'Recusado', label: 'Recusados', count: counts.Recusado }, { id:'Cancelado',label:'Cancelados',count:counts.Cancelado },{ id: 'Todos', label: 'Todos' }], rbFilter, 'data-rbf')}<button class="btn btn-primary btn-sm" id="rbNew">+ Solicitar reembolso</button></div>
      <div class="stack-16" style="margin-top:10px;">${list.map(r => `<div class="product-item" style="justify-content:space-between;flex-wrap:wrap;align-items:flex-start;"><div style="min-width:220px;flex:1;"><strong>${esc(r.requester)}</strong> <span class="text-dim" style="font-size:12px;">• ${fmtDate(r.date)} • ${esc(r.category || '')}</span><div class="text-muted" style="font-size:12.5px;">${esc(r.desc)}</div>${r.pixKey ? `<div class="text-dim" style="font-size:11.5px;">Pix: ${esc(r.pixKey)}</div>` : ''}${r.reason ? `<div class="text-danger" style="font-size:11.5px;">Motivo: ${esc(r.reason)}</div>` : ''}${r.status === 'Pago' ? `<div class="text-dim" style="font-size:11.5px;">Pago em ${fmtDate(r.paidAt)} de ${esc(accById(state, r.paidFromId)?.name || 'conta')}</div>` : ''}${r.attachment ? `<button type="button" class="btn btn-ghost btn-xs" data-rb-proof="${r.id}" style="padding:2px 6px;font-size:11.5px;margin-top:4px;">📎 Ver nota / comprovante</button>` : '<span class="text-warning" style="font-size:11.5px;">Sem nota anexada</span>'}</div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><strong class="tabular">${fmtBRL(r.amount)}</strong>${statusBadge(r.status)}${r.status === 'Pendente' ? `<button class="btn btn-secondary btn-xs" data-rbok="${r.id}">Aprovar</button><button class="btn btn-ghost btn-xs" data-rbno="${r.id}">Recusar</button>` : ''}${r.status === 'Aprovado' ? `<button class="btn btn-primary btn-xs" data-rbpay="${r.id}">Registrar baixa</button>` : ''}${r.paymentProof?'<button class="btn btn-secondary btn-xs" data-rb-paid-proof="'+esc(r.id)+'">Comprovante da baixa</button>':''}<button class="btn btn-ghost btn-xs" data-rb-history="${esc(r.id)}">Histórico</button>${r.phone ? `<a class="btn btn-ghost btn-xs" target="_blank" rel="noopener" href="${waLink(r.phone, `Oi! Sobre seu reembolso de ${fmtBRL(r.amount)} (${r.desc}): status ${r.status}.`)}">WhatsApp</a>` : ''}${r.status==='Pendente'?`<button class="btn btn-ghost btn-xs" data-rbedit="${r.id}">Editar</button><button class="btn btn-ghost btn-xs" data-rbdel="${r.id}">Cancelar</button>`:''}</div></div>`).join('') || emptyState('🧾', 'Nada neste filtro', 'Diretores pedem reembolso de compras feitas para a Atlética.')}</div></div>`,
    bind(root) {
      root.querySelectorAll('[data-rbf]').forEach(b => b.addEventListener('click', () => { rbFilter = b.dataset.rbf; rerender(); }));
      root.querySelector('#rbNew')?.addEventListener('click', () => rbForm(ctx, null));
      root.querySelectorAll('[data-rb-proof]').forEach(b => b.addEventListener('click', () => { const r = all.find(x => x.id === b.dataset.rbProof); if (r?.attachment) openProofModal(openModal, r.attachment, { title: `Nota / Comprovante — ${r.requester}`, subtitle: `${r.desc} • ${fmtBRL(r.amount)}` }); }));
      root.querySelectorAll('[data-rbedit]').forEach(b => b.addEventListener('click', () => rbForm(ctx, all.find(x => x.id === b.dataset.rbedit))));
      const find=id=>all.find(r=>r.id===id);
      root.querySelectorAll('[data-rb-paid-proof]').forEach(b=>b.onclick=()=>{const r=find(b.dataset.rbPaidProof);if(r?.paymentProof)openProofModal(openModal,r.paymentProof,{title:'Comprovante da baixa'});});
      root.querySelectorAll('[data-rb-history]').forEach(b=>b.onclick=()=>{const r=find(b.dataset.rbHistory);openModal('Histórico do reembolso',`<p><strong>${esc(r.desc)}</strong> · ${fmtBRL(r.amount)}</p><p>${esc(r.status)}${r.approvedBy?' · aprovado por '+esc(r.approvedBy):''}</p>${r.paidTxId?'<p>Extrato: '+esc(r.paidTxId)+'</p>':''}${(r.history||[]).map(h=>`<p>${fmtDate(h.at,true)} · ${esc(h.by)} · ${esc(h.text)}</p>`).join('')||'<p class="text-dim">Sem histórico anterior.</p>'}`);});
      const reasonForm=(r,action,title)=>{openModal(title,`<form id="rbReason"><p>${esc(r.requester)} · ${esc(r.desc)} · ${fmtBRL(r.amount)}</p>${action==='approve'&&!r.attachment?'<p class="text-warning">Pedido sem nota fiscal. Justifique a aprovação.</p>':''}<label class="form-label">Motivo ${action!=='approve'||!r.attachment?'*':'(opcional)'}</label><textarea class="textarea" name="reason" ${action!=='approve'||!r.attachment?'required':''}></textarea><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Voltar</button><button class="btn btn-primary">Confirmar</button></div></form>`,m=>m.querySelector('#rbReason').onsubmit=e=>{e.preventDefault();try{refundTransition(state,r,action,{reason:new FormData(e.target).get('reason')});}catch(err){toast(err.message);return;}persist();closeModal();rerender();toast('Pedido atualizado.');});};
      root.querySelectorAll('[data-rbdel]').forEach(b=>b.onclick=()=>reasonForm(find(b.dataset.rbdel),'cancel','Cancelar reembolso'));
      root.querySelectorAll('[data-rbok]').forEach(b=>b.onclick=()=>reasonForm(find(b.dataset.rbok),'approve','Aprovar reembolso'));
      root.querySelectorAll('[data-rbno]').forEach(b=>b.onclick=()=>reasonForm(find(b.dataset.rbno),'reject','Recusar reembolso'));
      root.querySelectorAll('[data-rbpay]').forEach(b=>b.onclick=()=>{const r=find(b.dataset.rbpay);openModal('Registrar baixa de reembolso',`<form id="pp"><p><strong>${esc(r.requester)} · ${fmtBRL(r.amount)}</strong></p><p class="text-muted">Registro demonstrativo: não realiza transferência bancária.</p><div class="form-group"><label class="form-label">Conta de origem</label><select class="select" name="acc">${accOpts(state,state.accounts.find(a=>a.kind==='bank')?.id)}</select></div><div class="form-group"><label class="form-label">Data da baixa</label><input class="input" type="date" name="d" required max="${todayIso()}" value="${todayIso()}"/></div><div class="form-group"><label class="form-label">Comprovante da baixa (opcional, PDF/imagem até 2 MB)</label><input name="proof" type="file" accept="image/*,application/pdf"/><span id="rbPaidInfo" class="text-dim"></span></div><div class="modal-footer"><button class="btn btn-secondary" type="button" data-close-modal>Cancelar</button><button class="btn btn-primary">Confirmar baixa</button></div></form>`,m=>{const form=m.querySelector('#pp');let proof='',loading=false;form.elements.proof.onchange=async e=>{const f=e.target.files[0];if(!f)return;if(f.size>2097152||!(/^(image\/|application\/pdf$)/.test(f.type))){e.target.value='';toast('Escolha PDF ou imagem de até 2 MB.');return;}loading=true;try{proof=await readFileAsDataUrl(f);m.querySelector('#rbPaidInfo').textContent=f.name;}catch{toast('Não foi possível ler o arquivo.');}finally{loading=false;}};form.onsubmit=e=>{e.preventDefault();if(loading)return;const fd=new FormData(form);try{refundTransition(state,r,'pay',{accountId:fd.get('acc'),date:fd.get('d'),proof});}catch(err){toast(err.message);return;}persist();closeModal();rerender();toast('Baixa registrada no extrato.');};});});

    }
  };
}
function rbForm(ctx, r) {
  const { state, openModal, closeModal, persist, toast, rerender } = ctx;
  let attach = r?.attachment || '',loading=false;
  openModal(r ? 'Editar reembolso' : 'Solicitar reembolso', `<form id="rbf"><div class="grid-2"><div class="form-group"><label class="form-label">Quem pagou *</label><input class="input" name="req" value="${esc(r?.requester || state.user.name)}" required/></div><div class="form-group"><label class="form-label">WhatsApp</label><input class="input" name="phone" value="${esc(r?.phone || '')}"/></div></div>
    <div class="form-group"><label class="form-label">O que foi comprado *</label><input class="input" name="desc" value="${esc(r?.desc || '')}" required/></div>
    <div class="grid-3"><div class="form-group"><label class="form-label">Valor (R$) *</label><input class="input" type="number" step="0.01" min="0.01" name="val" value="${r?.amount ?? ''}" required/></div><div class="form-group"><label class="form-label">Data da compra</label><input class="input" type="date" name="date" value="${r?.date || todayIso()}"/></div><div class="form-group"><label class="form-label">Categoria</label><select class="select" name="cat">${catOpts(state, r?.category || 'Operacional')}</select></div></div>
    <div class="form-group"><label class="form-label">Chave Pix para receber</label><input class="input" name="pix" value="${esc(r?.pixKey || '')}"/></div>
    <div class="form-group"><label class="form-label">Nota fiscal / comprovante</label><input type="file" id="rbAtt" accept="image/*,application/pdf"/> <span id="rbInfo" class="text-dim" style="font-size:12px;">${attach ? 'anexo salvo' : ''}</span></div>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">${r ? 'Salvar' : 'Enviar pedido'}</button></div></form>`, (m) => {
    m.querySelector('#rbAtt').addEventListener('change', async (e) => { const fl=e.target.files[0];if(!fl)return;if(fl.size>2097152||!(/^(image\/|application\/pdf$)/.test(fl.type))){e.target.value='';toast('Escolha PDF ou imagem de até 2 MB.');return;}loading=true;try{attach=await readFileAsDataUrl(fl);m.querySelector('#rbInfo').textContent=fl.name;}catch{toast('Não foi possível ler o arquivo.');}finally{loading=false;} });
    m.querySelector('#rbf').addEventListener('submit', (e) => {
      e.preventDefault();if(loading){toast('Aguarde o anexo.');return;} const fd = new FormData(e.target);
      const data = { requester: fd.get('req'), phone: fd.get('phone'), desc: fd.get('desc'), amount: Number(fd.get('val')), date: fd.get('date'), category: fd.get('cat'), pixKey: fd.get('pix'), attachment: attach };
      if(!String(data.requester).trim()||!String(data.desc).trim()||!Number.isFinite(data.amount)||data.amount<=0||!validFinDate(data.date)||data.date>todayIso()||r&&r.status!=='Pendente'){toast('Revise os dados do pedido.');return;}
      data.amount=round2(data.amount);const h={at:new Date().toISOString(),by:state.user?.name||'Diretoria',text:r?'Pedido editado':'Pedido criado'};
      if(r){Object.assign(r,data);(r.history||=[]).unshift(h);}else (state.reimbursements||=[]).unshift({id:uid('rb'),status:'Pendente',reason:'',paidFromId:'',paidAt:'',history:[h],...data});
      persist(); closeModal(); toast(r ? 'Reembolso salvo.' : 'Pedido de reembolso enviado.'); rerender();
    });
  });
}

/* ---------------- Relatórios ---------------- */
function viewReports(ctx) {
  const { state, toast } = ctx;
  const s = monthlySeries(state, repMonths);
  const rev = s.reduce((a, m) => a + m.revenue, 0), exp = s.reduce((a, m) => a + m.expense, 0), net = rev - exp;
  const margin = rev ? Math.round(net / rev * 100) : 0;
  const start = s[0].key + '-01';
  const endMonth = s[s.length - 1].key;
  const txs = (state.transactions || []).filter(t => txKind(t) !== 'transfer' && txDate(t) >= start && txDate(t).slice(0, 7) <= endMonth);
  const group = (sign) => { const m = {}; txs.filter(t => sign > 0 ? t.amount > 0 : t.amount < 0).forEach(t => { m[t.category || 'Outros'] = (m[t.category || 'Outros'] || 0) + Math.abs(t.amount); }); return Object.entries(m).map(([label, value]) => ({ label, value: round2(value) })).sort((a, b) => b.value - a.value); };
  const revCats = group(1), expCats = group(-1);
  const revCatsSum = sum(revCats, c => c.value);
  const evRes = (state.events || []).map(ev => {
    const receipts=sum((ev.orders||[]).filter(o=>!['Estornado','Rejeitado'].includes(o.status)),o=>orderFinance(o).paidNet);
    const direct=(ev.transactions||[]).filter(t=>!t.origin&&!t.orderId&&!/venda|ingresso|pedido/i.test(t.desc||''));
    const inc=receipts+sum(direct.filter(t=>t.kind==='in'),t=>Math.abs(Number(t.amount)));
    const out=sum((ev.transactions||[]).filter(t=>t.kind==='out'),t=>Math.abs(Number(t.amount)));
    return {label:ev.name,value:round2(inc-out)};
  }).sort((a,b)=>b.value-a.value).slice(0,8);
  const centerResults=[...new Set(txs.map(t=>t.center||'Geral'))].map(c=>({label:c,value:round2(sum(txs.filter(t=>(t.center||'Geral')===c),t=>Number(t.amount)))})).sort((a,b)=>b.value-a.value);
  const resultList=items=>items.length?items.map(x=>'<div class="fin-flex" style="padding:8px 0;border-bottom:1px solid var(--border-subtle)"><span>'+esc(x.label)+'</span><strong class="'+(x.value<0?'text-danger':'text-success')+'">'+fmtBRL(x.value)+'</strong></div>').join(''): '<p class="text-dim">Nenhum resultado registrado.</p>';

  const productRows=new Map();
  for(const o of (state.orders||[]).filter(o=>o.status==='Aprovado'&&dateKey(o.createdAt||o.date)>=s[0].key&&dateKey(o.createdAt||o.date)<=endMonth)){
    for(const li of o.lineItems||[]){const product=(state.products||[]).find(p=>p.id===li.productId||p.name===String(li.name||'').replace(/\s*\([^)]*\)\s*$/,''));const key=product?.id||li.name||'Produto';const row=productRows.get(key)||{name:product?.name||li.name||'Produto',qty:0,cost:0,rev:0,complete:true};const q=Number(li.qty||0),unit=li.unitPrice??li.unit??li.price, cost=li.unitCost??product?.unitCost??product?.costPrice??product?.cost;row.qty+=q;if(unit!=null&&cost!=null&&Number.isFinite(Number(unit))&&Number.isFinite(Number(cost))){row.rev+=q*Number(unit);row.cost+=q*Number(cost);}else row.complete=false;productRows.set(key,row);}
  }
  const productTable=[...productRows.values()].sort((a,b)=>b.qty-a.qty);
  const best = s.slice().sort((a, b) => b.net - a.net)[0], worst = s.slice().sort((a, b) => a.net - b.net)[0];
  const last = s[s.length - 1], prev = s[s.length - 2];
  const insights = [
    revCats[0] && `Entre os lançamentos detalhados no extrato, a maior origem foi <strong>${esc(revCats[0].label)}</strong> (${Math.round(revCats[0].value / (revCatsSum || 1) * 100)}% das entradas categorizadas).`,
    expCats[0] && `O maior gasto foi com <strong>${esc(expCats[0].label)}</strong>: ${fmtBRL(expCats[0].value)}.`,
    best && `Melhor mês: <strong>${best.label}</strong> (${fmtBRL(best.net)}). ${worst && worst.net < 0 ? `Pior: <strong>${worst.label}</strong> fechou no vermelho (${fmtBRL(worst.net)}).` : ''}`,
    prev && prev.expense ? `Despesas de ${last.label} ${last.expense > prev.expense ? 'subiram' : 'caíram'} ${Math.abs(Math.round((last.expense - prev.expense) / prev.expense * 100))}% em relação a ${prev.label}.` : '',
    margin < 10 && rev ? 'A margem está apertada: vale revisar custos de eventos e fornecedores.' : ''
  ].filter(Boolean);
  return {
    html: `<div class="card-header" style="margin-bottom:12px;">${filterChips([{ id: '3', label: '3 meses' }, { id: '6', label: '6 meses' }, { id: '12', label: '12 meses' }], String(repMonths), 'data-rm')}<div class="pill-btns"><button class="btn btn-secondary btn-sm" id="repCsv">Exportar CSV</button><button class="btn btn-secondary btn-sm" id="repPdf">Exportar PDF</button></div></div>
    <div class="${canSeeBalance(state) ? 'grid-4' : 'grid-3'}" style="margin-bottom:14px;">${kpi('Receitas', fmtBRL(rev), '', 'success')}${kpi('Despesas', fmtBRL(exp), '', 'danger')}${kpi('Resultado', fmtBRL(net), `margem ${margin}%`, net >= 0 ? 'success' : 'danger')}${canSeeBalance(state) ? kpi('Patrimônio hoje', fmtBRL(totalBal(state))) : ''}</div>
    ${canSeeBalance(state) ? `<div class="card" style="margin-bottom:14px;"><div class="card-header"><div class="card-title">Evolução do patrimônio</div></div>${lineChart(s.map(m => ({ label: m.label, value: m.equity })), { color: '#10b981' })}</div>` : ''}
    <div class="card" style="margin-bottom:14px;"><div class="card-header"><div class="card-title">Receitas x despesas por mês</div><div class="text-dim" style="font-size:12px;"><span style="color:#10b981">■</span> receitas <span style="color:#ef4444">■</span> despesas</div></div>${barChart(s.map(m => ({ label: m.label, values: [m.revenue, m.expense] })))}</div>
    <div class="grid-2" style="margin-bottom:14px;"><div class="card"><div class="card-header"><div class="card-title">Origem das receitas</div></div>${donutChart(revCats, { colors: ['#10b981', '#38bdf8', '#f5d018', '#a78bfa', '#fb923c', '#14b8a6', '#ec4899'] })}</div><div class="card"><div class="card-header"><div class="card-title">Distribuição dos gastos</div></div>${donutChart(expCats)}</div></div>
    <div class="grid-2"><div class="card"><div class="card-header"><div class="card-title">Insights</div></div><ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.7;">${insights.map(i => `<li>${i}</li>`).join('')}</ul></div><div class="card"><div class="card-header"><div class="card-title">Resultado por evento</div><div class="card-subtitle">Histórico completo de cada evento, receitas líquidas registradas menos despesas.</div></div>${resultList(evRes)}</div></div><div class="card" style="margin-top:14px;"><div class="card-title">Resultado por centro de custos · período selecionado</div>${resultList(centerResults)}</div><div class="card" style="margin-top:14px;"><div class="card-header"><div><div class="card-title">Produtos · volume e margem bruta</div><div class="card-subtitle">Pedidos aprovados no período. Margem só aparece quando há preço de venda e custo unitário registrados; não inclui despesas indiretas.</div></div></div>${productTable.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Produto</th><th>Unidades</th><th>Margem bruta estimada</th></tr></thead><tbody>${productTable.map(p=>`<tr><td>${esc(p.name)}</td><td>${p.qty}</td><td>${p.complete?fmtBRL(p.rev-p.cost):'Dados de custo/preço ausentes'}</td></tr>`).join('')}</tbody></table></div>`:'<p class="text-dim">Nenhum pedido com itens detalhados no período.</p>'}</div>`,
    bind(root) {
      root.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => { repMonths = +b.dataset.rm; ctx.rerender(); }));
      root.querySelector('#repCsv')?.addEventListener('click', () => { downloadCsvRows('relatorio-financeiro-metralha.csv', ['Mês', 'Receitas', 'Despesas', 'Resultado', ...(canSeeBalance(state)?['Patrimônio']:[])], s.map(m => [m.key, m.revenue, m.expense, m.net, ...(canSeeBalance(state)?[m.equity]:[])].map(v => String(v).replace('.', ',')))); toast('CSV exportado.'); });
      root.querySelector('#repPdf')?.addEventListener('click', () => printDocument('Relatório financeiro — Metralha', `<h1>Relatório financeiro</h1><p>Atlética Metralha • últimos ${repMonths} meses • gerado em ${fmtDate(todayIso())}</p><p>Receitas ${fmtBRL(rev)} • Despesas ${fmtBRL(exp)} • Resultado ${fmtBRL(net)} (margem ${margin}%) • ${canSeeBalance(state) ? 'Patrimônio ' + fmtBRL(totalBal(state)) : ''}</p><h2>Por mês</h2><table><thead><tr><th>Mês</th><th>Receitas</th><th>Despesas</th><th>Resultado</th></tr></thead><tbody>${s.map(m => `<tr><td>${m.label}</td><td>${fmtBRL(m.revenue)}</td><td>${fmtBRL(m.expense)}</td><td>${fmtBRL(m.net)}</td></tr>`).join('')}</tbody></table><h2>Receitas por origem</h2><table>${revCats.map(c => `<tr><td>${esc(c.label)}</td><td>${fmtBRL(c.value)}</td></tr>`).join('')}</table><h2>Gastos por categoria</h2><table>${expCats.map(c => `<tr><td>${esc(c.label)}</td><td>${fmtBRL(c.value)}</td></tr>`).join('')}</table><h2>Insights</h2><ul>${insights.map(i => `<li>${i}</li>`).join('')}</ul>`));
    }
  };
}

/* ---------------- Contas ---------------- */
function viewAccounts(ctx) {
  const { state, persist, toast, rerender, openModal, closeModal } = ctx;
  const recv = state.storeConfig?.receivingAccountId;
  return {
    html: `<div class="card-header" style="margin-bottom:12px;"><div><div class="card-title">Contas (${state.accounts.length})</div><div class="card-subtitle">${canSeeBalance(state) ? `Saldo consolidado <strong class="text-success tabular">${fmtBRL(totalBal(state))}</strong>` : '🔒 Saldos visíveis só para Tesouraria e Presidência'}</div></div><button class="btn btn-primary btn-sm" id="accNew">+ Nova conta</button></div>
    <div class="grid-2">${state.accounts.map(a => { const t = accountType(a); const n = (state.transactions || []).filter(x => accOfTx(state, x)?.id === a.id || x.toAccountId === a.id).length; const exp = a.kind === 'mp' && a.tokenExpires ? daysBetween(todayIso(), a.tokenExpires) : null; return `<div class="card" style="border-left:4px solid ${a.color || '#888'};${a.active === false ? 'opacity:.55;' : ''}"><div style="display:flex;justify-content:space-between;gap:10px;"><div><div style="font-size:22px;">${t.icon}</div><strong>${esc(a.name)}</strong><div class="text-dim" style="font-size:12px;">${esc(t.label)}${a.bank ? ' • ' + esc(a.bank) : ''}${a.pixKey ? ' • Pix ' + esc(a.pixKey) : ''}</div></div><div style="text-align:right;"><div class="tabular" style="font-size:22px;font-weight:800;color:${a.balance >= 0 ? '#34d399' : '#f87171'};">${canSeeBalance(state) ? fmtBRL(a.balance) : '🔒'}</div><div class="text-dim" style="font-size:11.5px;">${n} lançamento(s)</div></div></div>
      ${a.kind === 'mp' ? `<div style="margin-top:10px;padding:10px;border-radius:10px;background:var(--bg-elevated);font-size:12.5px;">${a.connected ? `<span class="text-success">● Conectado</span> como ${esc(a.mpUser || 'conta MP')}${exp !== null ? ` • autorização ${exp > 0 ? `vence em ${exp} dia(s)` : 'vencida'}` : ''}<div class="text-dim" style="font-size:11.5px;">Integração simulada: a conexão real com o Mercado Pago entra quando a conta da Atlética for autorizada.</div>` : '<span class="text-danger">● Desconectado</span> — vendas por Pix/cartão não entram automaticamente.'}</div>` : ''}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;gap:8px;flex-wrap:wrap;"><div>${recv === a.id ? badge('Recebe loja e eventos', 'success') : `<button class="btn btn-ghost btn-xs" data-recv="${a.id}">Usar para receber vendas</button>`}</div><div class="pill-btns">${a.kind === 'mp' ? `<button class="btn btn-secondary btn-xs" data-mp="${a.id}">${a.connected ? 'Reconectar' : 'Conectar'}</button>${a.connected ? `<button class="btn btn-ghost btn-xs" data-mpoff="${a.id}">Desconectar</button>` : ''}` : ''}<button class="btn btn-ghost btn-xs" data-adj="${a.id}">Ajustar saldo</button><button class="btn btn-secondary btn-xs" data-aedit="${a.id}">Editar</button>${state.accounts.length > 1 ? `<button class="btn btn-ghost btn-xs" data-adel="${a.id}">✕</button>` : ''}</div></div></div>`; }).join('')}</div>`,
    bind(root) {
      root.querySelector('#accNew')?.addEventListener('click', () => accForm(ctx, null));
      root.querySelectorAll('[data-aedit]').forEach(b => b.addEventListener('click', () => accForm(ctx, accById(state, b.dataset.aedit))));
      root.querySelectorAll('[data-recv]').forEach(b => b.addEventListener('click', () => { state.storeConfig.receivingAccountId = b.dataset.recv; persist(); toast('Loja e eventos passam a receber nesta conta.'); rerender(); }));
      root.querySelectorAll('[data-mp]').forEach(b => b.addEventListener('click', () => { const a = accById(state, b.dataset.mp); openModal('Conectar Mercado Pago', `<p class="text-muted" style="font-size:13px;">Na versão final, este botão abre a tela de autorização do Mercado Pago e a Atlética entra com a própria conta. Por enquanto a conexão é <strong>simulada</strong>: nada é cobrado e nenhum dado sai daqui.</p><div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary" id="mpOk">Simular autorização</button></div>`, (m) => m.querySelector('#mpOk').addEventListener('click', () => { a.connected = true; a.connectedAt = todayIso(); a.tokenExpires = addMonths(todayIso(), 6); a.mpUser = a.mpUser || 'A.A.A.P.H.K. (simulado)'; persist(); closeModal(); toast('Mercado Pago conectado (simulado) por 6 meses.'); rerender(); })); }));
      root.querySelectorAll('[data-mpoff]').forEach(b => b.addEventListener('click', () => { const a = accById(state, b.dataset.mpoff); a.connected = false; persist(); toast('Desconectado.'); rerender(); }));
      root.querySelectorAll('[data-adj]').forEach(b => b.addEventListener('click', () => { const a = accById(state, b.dataset.adj); openModal(`Ajustar saldo — ${esc(a.name)}`, `<form id="aj"><p class="text-muted" style="font-size:12.5px;">Informe o saldo real (do banco ou contado na caixinha). A diferença vira um lançamento de ajuste no extrato.</p><div class="form-group"><label class="form-label">Saldo real (R$)</label><input class="input" type="number" step="0.01" name="v" value="${a.balance}" required/></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Ajustar</button></div></form>`, (m) => m.querySelector('#aj').addEventListener('submit', (e) => { e.preventDefault(); const v = Number(new FormData(e.target).get('v')); const d = round2(v - a.balance); if (d) postTx(state, { desc: `Ajuste de saldo — ${a.name}`, category: 'Operacional', accountId: a.id, amount: d, notes: 'Conferência de saldo' }); persist(); closeModal(); toast(d ? `Ajuste de ${fmtBRL(d)} lançado.` : 'Saldo já estava certo.'); rerender(); })); }));
      root.querySelectorAll('[data-adel]').forEach(b => b.addEventListener('click', () => { const a = accById(state, b.dataset.adel); confirmDialog(openModal, closeModal, 'Apagar conta', a.balance ? `A conta tem ${fmtBRL(a.balance)}. Transfira o saldo antes, ou desative a conta em Editar.` : `Apagar ${a.name}? Os lançamentos antigos continuam no extrato.`, () => { if (a.balance || (state.transactions||[]).some(t=>t.accountId===a.id||t.toAccountId===a.id)|| (state.finObligations||[]).some(o=>(o.payments||[]).some(p=>p.accountId===a.id))){toast('Conta com histórico: desative em vez de apagar.');return;} state.accounts = state.accounts.filter(x => x.id !== a.id); persist(); rerender(); }, 'Apagar'); }));
    }
  };
}
function accForm(ctx, a) {
  const { state, openModal, closeModal, persist, toast, rerender } = ctx;
  openModal(a ? 'Editar conta' : 'Nova conta', `<form id="af"><div class="form-group"><label class="form-label">Tipo</label><div class="grid-2" style="gap:8px;">${ACCOUNT_TYPES.map(t => `<label class="opt-chip" style="align-items:flex-start;"><input type="radio" name="kind" value="${t.id}" ${(a?.kind || 'bank') === t.id ? 'checked' : ''}/> <span><strong>${t.icon} ${t.label}</strong><br/><span class="text-dim" style="font-size:11px;">${t.hint}</span></span></label>`).join('')}</div></div>
    <div class="form-group"><label class="form-label">Nome *</label><input class="input" name="name" value="${esc(a?.name || '')}" required placeholder="Ex.: Sicredi — Atlética Metralha"/></div>
    <div class="grid-2"><div class="form-group"><label class="form-label">Banco / instituição</label><input class="input" name="bank" value="${esc(a?.bank || '')}"/></div><div class="form-group"><label class="form-label">Chave Pix</label><input class="input" name="pixKey" value="${esc(a?.pixKey || '')}"/></div></div>
    <div class="grid-2">${a ? '' : '<div class="form-group"><label class="form-label">Saldo inicial (R$)</label><input class="input" type="number" step="0.01" name="balance" value="0"/></div>'}<div class="form-group"><label class="form-label">Cor</label><input class="input" type="color" name="color" value="${a?.color || '#10b981'}" style="height:40px;"/></div></div>
    <div class="toggle-row"><strong>Conta ativa (entra no saldo total)</strong>${toggle('active', a ? a.active !== false : true)}</div>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (r) => r.querySelector('#af').addEventListener('submit', (e) => {
    e.preventDefault(); const fd = new FormData(e.target);
    const data = { kind: fd.get('kind'), name: String(fd.get('name')).trim(), bank: fd.get('bank'), pixKey: fd.get('pixKey'), color: fd.get('color'), active: fd.has('active'), type: accountType({ kind: fd.get('kind') }).label };
    if (a) { const old = a.name; Object.assign(a, data); if (old !== a.name) (state.transactions || []).forEach(t => { if (t.account === old) t.account = a.name; if (t.toAccount === old) t.toAccount = a.name; }); }
    else state.accounts.push({ id: uid('acc'), balance: Number(fd.get('balance')) || 0, connected: false, ...data });
    persist(); closeModal(); toast('Conta salva.'); rerender();
  }), true);
}

/* ---------------- Categorias e ajustes ---------------- */
function viewConfig(ctx) {
  const { state, persist, toast, rerender } = ctx;
  const used = (c) => [...(state.transactions || []),...(state.finObligations||[])].filter(t => t.category === c).length;
  const fs = state.finSettings;
  return {
    html: `<div class="grid-2"><div class="card"><div class="card-header"><div class="card-title">Categorias (${state.finCategories.length})</div></div><form id="cf" style="display:flex;gap:8px;margin-bottom:12px;"><input class="input" name="c" placeholder="Nova categoria (ex.: Bateria, Uniformes)" required/><button class="btn btn-primary btn-sm">Adicionar</button></form><div class="stack-16" style="gap:6px;">${state.finCategories.map(c => `<div class="product-item" style="justify-content:space-between;padding:8px 12px;"><span><strong>${esc(c)}</strong> <span class="text-dim" style="font-size:11.5px;">${used(c)} lançamento(s)</span></span><div class="pill-btns"><button class="btn btn-ghost btn-xs" data-cren="${esc(c)}">Renomear</button><button class="btn btn-ghost btn-xs" data-cdel="${esc(c)}">✕</button></div></div>`).join('')}</div></div>
      <div class="card"><div class="card-header"><div class="card-title">Ajustes</div></div><form id="sf" class="stack-16">
        <div class="toggle-row"><div><strong>Transparência financeira</strong><div class="text-dim" style="font-size:12px;">Libera somente a prestação de contas mensal agregada para os cargos marcados.</div></div>${toggle('transparency', fs.transparency)}</div>
        <div class="opt-list">${Object.keys(state.rolePerms || {}).filter(r => r !== 'Presidência').map(r => `<label class="opt-chip"><input type="checkbox" name="roles" value="${esc(r)}" ${fs.transparencyRoles?.includes(r) ? 'checked' : ''}/> ${esc(r)}</label>`).join('')}</div>
        <div class="grid-2"><div class="form-group"><label class="form-label">Alerta de saldo baixo (R$)</label><input class="input" type="number" step="0.01" name="low" value="${fs.lowBalanceAlert || 0}"/></div><div class="form-group"><label class="form-label">Meta de resultado por mês (R$)</label><input class="input" type="number" step="0.01" name="goal" value="${fs.monthlyGoal || 0}"/></div></div>
        ${fs.monthlyGoal ? `<div><div style="display:flex;justify-content:space-between;font-size:12.5px;"><span>Meta do mês</span><strong>${fmtBRL(monthlySeries(state, 1)[0].net)} de ${fmtBRL(fs.monthlyGoal)}</strong></div>${progress(Math.round(monthlySeries(state, 1)[0].net / fs.monthlyGoal * 100), 'green')}</div>` : ''}
        <div><button class="btn btn-primary btn-sm">Salvar ajustes</button></div></form></div></div>`,
    bind(root) {
      root.querySelector('#cf')?.addEventListener('submit', (e) => { e.preventDefault(); const c = String(new FormData(e.target).get('c')).trim(); if (!c || state.finCategories.includes(c)) return; state.finCategories.push(c); persist(); toast('Categoria criada.'); rerender(); });
      root.querySelectorAll('[data-cdel]').forEach(b => b.addEventListener('click', () => { const c = b.dataset.cdel; if (used(c)) { toast('Categoria em uso: renomeie ou mova os lançamentos antes.'); return; } state.finCategories = state.finCategories.filter(x => x !== c); persist(); rerender(); }));
      root.querySelectorAll('[data-cren]').forEach(b => b.addEventListener('click', () => { const old = b.dataset.cren; ctx.openModal('Renomear categoria', `<form id="rn"><input class="input" name="n" value="${esc(old)}" required/><p class="text-dim" style="font-size:12px;">Os lançamentos com esta categoria são atualizados juntos.</p><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (m) => m.querySelector('#rn').addEventListener('submit', (e) => { e.preventDefault(); const n = String(new FormData(e.target).get('n')).trim(); if (!n) return; state.finCategories = [...new Set(state.finCategories.map(x => x === old ? n : x))]; [...(state.transactions || []), ...(state.reconciliations || []), ...(state.reimbursements || []), ...(state.finObligations || [])].forEach(t => { if (t.category === old) t.category = n; }); persist(); ctx.closeModal(); rerender(); })); }));
      root.querySelector('#sf')?.addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); Object.assign(fs, { transparency: fd.has('transparency'), transparencyRoles: fd.getAll('roles'), lowBalanceAlert: Number(fd.get('low')) || 0, monthlyGoal: Number(fd.get('goal')) || 0 }); persist(); toast('Ajustes salvos.'); rerender(); });
    }
  };
}

/* Contas manuais: as baixas são registros de caixa, não instruções bancárias. */
let obligationFilters = { in: 'abertas', out: 'abertas' };
const obStatus = o => o.cancelled ? 'Cancelada' : !remaining(o) ? 'Liquidada' : o.kind==='out'&&!o.approved ? 'Em aprovação' : o.due<todayIso() ? 'Atrasada' : o.payments?.length ? 'Parcial' : 'A vencer';
const obLog = (state,o,text) => (o.history ||= []).unshift({at:new Date().toISOString(), by:state.user?.name||'Diretoria',text});
function viewObligations(ctx,kind) {
  const {state,persist,rerender,toast,openModal,closeModal}=ctx;
  const incoming=kind==='in', all=(state.finObligations||[]).filter(o=>o.kind===kind);
  const open=all.filter(o=>!o.cancelled&&remaining(o)>0);
  const filter=obligationFilters[kind];
  const list=all.filter(o=>filter==='todas'||(filter==='abertas'?!o.cancelled&&remaining(o)>0:filter==='atrasadas'?!o.cancelled&&remaining(o)>0&&o.due&&o.due<todayIso():filter==='aprovacao'?!o.cancelled&&remaining(o)>0&&!o.approved:!o.cancelled&&!remaining(o))).sort((a,b)=>a.due.localeCompare(b.due));
  const statusTone=s=>s==='Liquidada'?'success':s==='Atrasada'?'danger':s==='Em aprovação'?'warning':'neutral';
  return {html:`<section class="fin-obligations"><div class="grid-3" style="margin-bottom:14px;">${kpi(incoming?'A receber manual':'A pagar',fmtBRL(sum(open,remaining)),open.length+' em aberto','warning')}${kpi('Vencidas',fmtBRL(sum(open.filter(o=>o.due<todayIso()),remaining)),'Saldo pendente','danger')}${kpi('Liquidadas',fmtBRL(sum(all.filter(o=>!o.cancelled),o=>sum(o.payments||[],p=>p.amount))),'Baixas registradas','success')}</div>
    <div class="card"><div class="card-header fin-flex"><div><div class="card-title">${incoming?'Cobranças manuais':'Fornecedores e compromissos'}</div><div class="card-subtitle">Controle de vencimentos, parcelas e baixas de demonstração.</div></div><button class="btn btn-primary btn-sm" id="obNew">+ ${incoming?'Nova cobrança':'Nova conta a pagar'}</button></div>
    <div class="fin-flex">${filterChips([{id:'abertas',label:'Em aberto'},{id:'atrasadas',label:'Vencidas'},...(!incoming?[{id:'aprovacao',label:'Em aprovação'}]:[]),{id:'liquidadas',label:'Liquidadas'},{id:'todas',label:'Todas'}],filter,'data-obfilter')}<input class="input" id="obSearch" placeholder="Buscar descrição ou fornecedor" aria-label="Buscar compromissos" value="${esc(obQuery[kind])}"/></div>
    <div class="fin-ob-list">${list.map(o=>{const status=obStatus(o);return `<article class="fin-ob-row" data-obsearch="${esc(finNorm([o.title,o.party,o.category,o.center].join(' ')))}"><div><strong>${esc(o.title)}${o.part?' · '+esc(o.part):''}</strong><div class="text-dim">${esc(o.party)} · ${esc(o.category)} · ${esc(o.center||'Geral')}</div>${o.sourceLink?'<div class="text-dim">Origem: '+esc(o.sourceLink.title)+'</div>':''}<div class="text-muted">Vencimento: ${fmtDate(o.due)} · Total: ${fmtBRL(o.amount)}</div></div><div class="fin-ob-value"><strong class="tabular">${fmtBRL(remaining(o))}</strong>${badge(status,statusTone(status))}</div><div class="fin-flex fin-ob-actions"><button class="btn btn-secondary btn-xs" data-obdetails="${esc(o.id)}">Detalhes</button>${!o.cancelled&&remaining(o)>0?`${!incoming&&!o.approved?`<button class="btn btn-primary btn-xs" data-obapprove="${esc(o.id)}">Aprovar</button>`:`<button class="btn btn-primary btn-xs" data-obpay="${esc(o.id)}">Registrar baixa</button>`}${incoming?`<button class="btn btn-ghost btn-xs" data-obremind="${esc(o.id)}">Copiar lembrete</button>`:''}${!o.payments?.length?`${o.sourceLink?'':'<button class="btn btn-ghost btn-xs" data-obedit="'+esc(o.id)+'">Editar</button>'}<button class="btn btn-ghost btn-xs" data-obcancel="${esc(o.id)}">Cancelar</button>`:''}`:''}</div></article>`;}).join('')||emptyState('📋','Nada por aqui','Cadastre um compromisso ou altere o filtro.')}</div><p id="obNoMatch" class="text-muted" hidden>Nenhum resultado para a busca.</p></div></section>`,
    bind(root){
      const find=id=>all.find(o=>o.id===id);
      root.querySelector('#obNew')?.addEventListener('click',()=>obForm(ctx,kind));
      root.querySelectorAll('[data-obfilter]').forEach(b=>b.onclick=()=>{obligationFilters[kind]=b.dataset.obfilter;rerender();});
      const search=root.querySelector('#obSearch');const apply=()=>{let count=0;const words=finNorm(search.value).split(/\s+/).filter(Boolean);root.querySelectorAll('[data-obsearch]').forEach(x=>{x.hidden=!words.every(w=>x.dataset.obsearch.includes(w));if(!x.hidden)count++;});root.querySelector('#obNoMatch').hidden=count>0||!search.value;};search.addEventListener('input',()=>{obQuery[kind]=search.value;apply();});apply();
      root.querySelectorAll('[data-obedit]').forEach(b=>b.onclick=()=>obForm(ctx,kind,find(b.dataset.obedit)));
      root.querySelectorAll('[data-obapprove]').forEach(b=>b.onclick=()=>{const o=find(b.dataset.obapprove);if(!o||o.cancelled)return;o.approved=true;obLog(state,o,'Aprovada para baixa');persist();rerender();toast('Conta aprovada.');});
      root.querySelectorAll('[data-obpay]').forEach(b=>b.onclick=()=>obPay(ctx,find(b.dataset.obpay)));
      root.querySelectorAll('[data-obcancel]').forEach(b=>b.onclick=()=>{const o=find(b.dataset.obcancel);confirmDialog(openModal,closeModal,'Cancelar compromisso','O histórico será preservado. Nenhum movimento de caixa será feito.',()=>{if(o.payments?.length)return;o.cancelled=true;obLog(state,o,'Cancelada');persist();rerender();toast('Compromisso cancelado.');},'Cancelar compromisso');});
      root.querySelectorAll('[data-obremind]').forEach(b=>b.onclick=()=>{const o=find(b.dataset.obremind);copyText('Olá, '+o.party+'! Lembrete da Atlética Metralha: '+o.title+' — saldo de '+fmtBRL(remaining(o))+', vencimento '+fmtDate(o.due)+'.',toast);});
      root.querySelectorAll('[data-obdetails]').forEach(b=>b.onclick=()=>{const o=find(b.dataset.obdetails);openModal('Detalhes do compromisso',`<h3>${esc(o.title)}</h3><p>${esc(o.party)} · ${esc(o.phone||'Sem contato')}</p><p>${esc(o.notes||'Sem observações')}</p><p>Total: ${fmtBRL(o.amount)} · Saldo: ${fmtBRL(remaining(o))}</p>${o.attachment?'<button class="btn btn-secondary btn-sm" id="obProof">Ver anexo</button>':''}<h3>Baixas</h3>${(o.payments||[]).map(p=>`<p>${fmtDate(p.date)} · ${fmtBRL(p.amount)} · ${esc(accById(state,p.accountId)?.name||'Conta anterior')}</p>`).join('')||'<p class="text-dim">Nenhuma baixa registrada.</p>'}<h3>Histórico</h3>${(o.history||[]).map(h=>`<p class="text-muted">${fmtDate(h.at)} · ${esc(h.by)} · ${esc(h.text)}</p>`).join('')}`,m=>m.querySelector('#obProof')?.addEventListener('click',()=>openProofModal(openModal,o.attachment,{title:'Anexo do compromisso'})));});
    }};
}
function obForm(ctx,kind,o){
  const {state,openModal,closeModal,persist,rerender,toast}=ctx;
  if(!finWritable(state)||o?.payments?.length||o?.sourceLink)return;
  let attachment=o?.attachment||'';
  openModal(o?'Editar compromisso':kind==='in'?'Nova cobrança manual':'Nova conta a pagar',`<form id="obf">
    <div class="form-group"><label class="form-label">Descrição *</label><input class="input" name="title" required maxlength="140" value="${esc(o?.title||'')}"/></div>
    <div class="grid-2"><div class="form-group"><label class="form-label">${kind==='in'?'Pagador':'Fornecedor'} *</label><input class="input" name="party" required value="${esc(o?.party||'')}"/></div><div class="form-group"><label class="form-label">Contato</label><input class="input" name="phone" value="${esc(o?.phone||'')}"/></div></div>
    <div class="grid-2"><div class="form-group"><label class="form-label">Valor (R$) *</label><input class="input" type="number" name="amount" step=".01" min=".01" max="100000000" required value="${o?.amount||''}"/></div><div class="form-group"><label class="form-label">Primeiro vencimento *</label><input class="input" type="date" name="due" required value="${o?.due||todayIso()}"/></div></div>
    <div class="grid-2"><div class="form-group"><label class="form-label">Categoria</label><select class="select" name="category">${catOpts(state,o?.category||'Fornecedores')}</select></div><div class="form-group"><label class="form-label">Centro de custos</label><select class="select" name="center">${centerOpts(state,o?.center)}</select></div></div>
    ${o?'':`<div class="grid-2"><div class="form-group"><label class="form-label">Frequência</label><select class="select" name="mode"><option value="single">Única</option><option value="split">Parcelar valor total</option><option value="repeat">Mensal (valor por mês)</option></select></div><div class="form-group" id="obCount" hidden><label class="form-label">Quantidade (2 a 24)</label><input class="input" type="number" name="count" min="2" max="24" value="2"/></div></div>`}
    <div class="form-group"><label class="form-label">Observações</label><textarea class="textarea" name="notes">${esc(o?.notes||'')}</textarea></div><div class="form-group"><label class="form-label">Anexo (PDF ou imagem, até 2 MB)</label><input name="attachment" type="file" accept="image/*,application/pdf"/><span id="obFile" class="text-dim">${attachment?'Anexo salvo':''}</span></div>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar compromisso</button></div></form>`,m=>{
    const form=m.querySelector('#obf');let loading=false;
    form.elements.mode?.addEventListener('change',()=>m.querySelector('#obCount').hidden=form.elements.mode.value==='single');
    form.elements.attachment.onchange=async e=>{const file=e.target.files[0];if(!file)return;if(file.size>2*1024*1024||!(/^(image\/|application\/pdf$)/).test(file.type)){e.target.value='';toast('Escolha PDF ou imagem até 2 MB.');return;}loading=true;try{attachment=await readFileAsDataUrl(file);m.querySelector('#obFile').textContent=file.name;}catch{toast('Não foi possível ler o arquivo.');}finally{loading=false;}};
    form.onsubmit=e=>{e.preventDefault();if(loading){toast('Aguarde o anexo.');return;}const fd=new FormData(form), amount=Number(fd.get('amount')), cents=Math.round(amount*100), mode=fd.get('mode')||'single', count=mode==='single'?1:Number(fd.get('count'));
      const data={title:String(fd.get('title')).trim(),party:String(fd.get('party')).trim(),phone:fd.get('phone'),due:fd.get('due'),category:fd.get('category'),center:fd.get('center'),notes:fd.get('notes'),attachment};
      if(!data.title||!data.party||!data.due||!Number.isFinite(amount)||cents<1||!Number.isInteger(count)||count<1||count>24||(mode==='split'&&cents<count)){toast('Revise os dados e o valor das parcelas.');return;}
      if(o){Object.assign(o,data,{amount:round2(amount)});if(kind==='out')o.approved=false;obLog(state,o,'Compromisso editado'+(kind==='out'?'; requer nova aprovação':''));}
      else {const series=uid('serie');for(let i=0;i<count;i++){const partCents=mode==='split'?Math.floor(cents/count)+(i<cents%count?1:0):cents;const item={...data,id:uid('ob'),kind,amount:partCents/100,due:addMonths(data.due,i),series,part:count>1?`${i+1}/${count}`:'',approved:kind==='in',payments:[],createdAt:new Date().toISOString()};obLog(state,item,'Compromisso criado');(state.finObligations ||= []).push(item);}}
      persist();closeModal();rerender();toast(count>1?count+' compromissos cadastrados.':'Compromisso salvo.');};
  });
}
function obPay(ctx,o){
  const {state,openModal,closeModal,persist,rerender,toast}=ctx;
  if(!o||o.cancelled||!o.approved||!remaining(o))return;
  openModal('Registrar baixa de demonstração',`<form id="obpf"><p class="text-muted">Saldo: <strong>${fmtBRL(remaining(o))}</strong>. Este registro atualiza apenas o extrato; não envia nem recebe dinheiro.</p><div class="grid-2"><div class="form-group"><label class="form-label">Valor da baixa (R$)</label><input class="input" type="number" min=".01" max="${remaining(o)}" step=".01" required name="amount" value="${remaining(o)}"/></div><div class="form-group"><label class="form-label">Data</label><input class="input" type="date" required max="${todayIso()}" name="date" value="${todayIso()}"/></div></div><div class="form-group"><label class="form-label">Conta</label><select class="select" name="account" required>${accOpts(state)}</select></div><div class="modal-footer"><button class="btn btn-secondary" type="button" data-close-modal>Cancelar</button><button class="btn btn-primary">Confirmar baixa</button></div></form>`,m=>m.querySelector('#obpf').onsubmit=e=>{e.preventDefault();const fd=new FormData(e.target),a=Number(fd.get('amount')),acc=accById(state,fd.get('account')),d=fd.get('date');if(!Number.isFinite(a)||a<=0||round2(a)>remaining(o)||!acc||acc.active===false||!d||d>todayIso()||o.cancelled||!o.approved){toast('Revise valor, data e conta.');return;}const p={id:uid('baixa'),amount:round2(a),accountId:acc.id,date:d};const t=postTx(state,{date:d,desc:o.title+' — '+o.party,category:o.category,accountId:acc.id,amount:p.amount,kind:o.kind,origin:'obrigacao:'+o.id+':'+p.id,notes:o.notes,attachment:o.attachment});t.center=o.center;p.txId=t.id;(o.payments ||= []).push(p);obLog(state,o,'Baixa registrada: '+fmtBRL(a));persist();closeModal();rerender();toast('Baixa registrada no extrato.');});
}

let planningMonth='';
function viewPlanning(ctx){
 const {state,persist,rerender,toast,openModal,closeModal,navigate}=ctx;const month=planningMonth||monthKey(),d=budgetOverview(state,month);
 const budgets=state.finBudgets?.[month]||{},groups=d.rows.map(r=>r.center),rows=d.rows;
 const rev=d.totals.income,exp=d.totals.expense;const comparison=closingChanges(state,month),close=comparison.prior,snap=comparison.now;
 const val=n=>n===null?'Não definido':fmtBRL(n);
 const bold=(v)=>v===null?'—':fmtBRL(v);
 return {html:`<div class="card" style="margin-bottom:14px;"><div class="card-header fin-flex"><div><div class="card-title">Orçamento e fechamento</div><div class="card-subtitle">Planejamento por centro de custos, baseado no extrato.</div></div><input class="input" id="plMonth" aria-label="Mês do orçamento" type="month" value="${month}"/></div><div class="grid-3">${kpi('Orçamento definido',val(d.budgetTotal),d.definedCount+' de '+rows.length+' centros')}${kpi('Despesas registradas',fmtBRL(exp),'Todos os centros','danger')}${kpi('Disponível após compromissos',bold(d.availableTotal),'Somente centros com orçamento',d.availableTotal!==null&&d.availableTotal<0?'danger':'')}</div><div class="fin-notice">${fmtBRL(d.unbudgetedExpense)} em despesas e ${fmtBRL(d.unbudgetedPayable)} em compromissos de centros sem orçamento. Disponível = orçamento − despesas − compromissos a pagar do mês. Não representa saldo bancário.</div><div class="table-wrap"><table class="data-table fin-summary-table"><thead><tr><th>Centro</th><th>Orçamento</th><th>Entradas</th><th>Saídas</th><th>A pagar</th><th>Disponível</th></tr></thead><tbody>${rows.map(r=>`<tr><td data-label="Centro">${esc(r.center)}</td><td data-label="Orçamento"><button class="btn btn-secondary btn-xs" data-budget="${esc(r.center)}">${val(r.budget)} · Editar</button></td><td data-label="Entradas">${fmtBRL(r.income)}</td><td data-label="Saídas">${fmtBRL(r.expense)}</td><td data-label="A pagar">${fmtBRL(r.payable)}</td><td data-label="Disponível" class="${r.available===null?'text-muted':r.available<0?'text-danger':'text-success'}">${bold(r.available)}</td></tr>`).join('')}</tbody></table></div><div class="fin-flex" style="margin-top:14px;"><button class="btn btn-secondary btn-sm" id="plCenter">+ Centro de custos</button><button class="btn btn-secondary btn-sm" id="plCsv">Exportar CSV</button><button class="btn btn-secondary btn-sm" id="plPdf">PDF</button></div><div class="fin-flex" style="margin-top:14px;"><div>${close?badge(!comparison.changed?'Fechamento registrado':'Alterado após fechamento',!comparison.changed?'success':'warning')+' <span class="text-muted">'+esc(close.by)+' · '+fmtDate(close.at)+'</span>':badge('Sem fechamento','neutral')}<p class="text-dim" style="font-size:12px;">O fechamento guarda uma fotografia do mês; não bloqueia lançamentos.</p></div><button id="plCloseDetails" class="btn btn-secondary btn-sm">Conferir fechamento</button><button id="plCloseCsv" class="btn btn-secondary btn-sm">CSV do fechamento</button><button id="plClose" class="btn btn-primary btn-sm">${close?'Atualizar fechamento':'Registrar fechamento'}</button></div></div>
 <div class="card"><div class="card-header fin-flex"><div><div class="card-title">Projeção de caixa</div><div class="card-subtitle">Simule recebimentos e pagamentos futuros em diferentes cenários.</div></div><button class="btn btn-secondary" id="plProjection">Abrir projeção →</button></div></div>`,bind(root){
 root.querySelector('#plProjection').onclick=()=>navigate('financeiro','projecao');
 root.querySelector('#plMonth').onchange=e=>{if(e.target.value){planningMonth=e.target.value;rerender();}};
 root.querySelectorAll('[data-budget]').forEach(b=>b.onclick=()=>{const c=b.dataset.budget;openModal('Orçamento — '+c,`<form id="plb"><label class="form-label">Limite de despesas (R$)</label><input class="input" type="number" min="0" max="999999999" step=".01" name="v" value="${Object.hasOwn(budgets,c)?budgets[c]:''}"/><p class="text-muted">Deixe em branco para retirar o limite. Zero significa que não há autorização orçamentária para despesas.</p><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`,m=>m.querySelector('#plb').onsubmit=e=>{e.preventDefault();if(['__proto__','constructor','prototype'].includes(c))return;const raw=String(new FormData(e.target).get('v')||'').trim(),v=Number(raw);if(raw&&(!Number.isFinite(v)||v<0||v>999999999))return;const monthBudgets=((state.finBudgets||={})[month]||={});if(raw)monthBudgets[c]=round2(v);else delete monthBudgets[c];const ok=persist();closeModal();rerender();toast(ok===false?'Orçamento não salvo neste aparelho.':'Orçamento atualizado.');});});

 root.querySelector('#plCenter').onclick=()=>openModal('Novo centro de custos','<form id="plc"><label class="form-label">Nome</label><input class="input" name="c" required maxlength="80"/><div class="modal-footer"><button class="btn btn-primary">Criar</button></div></form>',m=>m.querySelector('#plc').onsubmit=e=>{e.preventDefault();const c=String(new FormData(e.target).get('c')).trim();if(!c||groups.includes(c)||['__proto__','constructor','prototype'].includes(c)){toast('Centro inválido ou já cadastrado.');return;}(state.finCenters||=[]).push(c);persist();closeModal();rerender();});
 root.querySelector('#plCloseDetails').onclick=()=>openModal('Conferência do mês — '+month,`<div class="grid-2">${kpi('Lançamentos',snap.count)}${kpi('Transferências',fmtBRL(snap.transfers),'Fora do resultado')}${kpi('Conciliações pendentes',snap.pending)}${kpi('Inconsistências de conta/valor',snap.exceptions)}</div>${close?'<p>Versão '+(close.version||1)+' · '+fmtDate(close.at,true)+'</p>':''}${close&&!close.entries?'<p class="text-warning">Fechamento legado: registre nova versão para comparar por lançamento.</p>':''}${close?.entries?`<h3>Alterações desde o fechamento</h3><p>${comparison.added.length} incluídos · ${comparison.removed.length} removidos · ${comparison.edited.length} editados</p>${[...comparison.added.map(t=>['Incluído',t]),...comparison.removed.map(t=>['Removido',t]),...comparison.edited.map(t=>['Editado',t])].map(([l,t])=>`<p>${l} · ${esc(t.desc)} · ${fmtBRL(t.cents/100)}</p>`).join('')}`:''}${close?.previous?.length?'<h3>Versões anteriores</h3>'+close.previous.map(v=>`<p>V${v.version} · ${fmtDate(v.at,true)} · ${esc(v.by)} · ${esc(v.note||'')}</p>`).join(''):''}`);
 root.querySelector('#plCloseCsv').onclick=()=>{const data=close?.entries?close:snap;downloadCsvRows('fechamento-'+month+(close?.entries?'-v'+close.version:'-atual')+'.csv',['Data','Descrição','Tipo','Valor','Conta ID','Destino ID','Categoria','Centro','Origem'],data.entries.map(t=>[t.date,t.desc,t.kind,t.cents/100,t.accountId,t.toAccountId,t.category,t.center,t.origin]));toast(close?.entries?'Versão registrada exportada.':'Extrato mensal atual exportado.');};
 root.querySelector('#plClose').onclick=()=>openModal('Registrar fechamento',`<form id="closeMonthForm"><p>${snap.count} lançamentos · ${snap.pending} conciliações pendentes · ${snap.exceptions} inconsistências indicativas.</p><p class="text-muted">Cria uma versão de conferência, sem bloquear o mês ou movimentar caixa.</p><label class="form-label">Observação ${snap.pending||snap.exceptions?'*':'(opcional)'}</label><textarea class="textarea" name="note" ${snap.pending||snap.exceptions?'required':''}></textarea><div class="modal-footer"><button class="btn btn-secondary" type="button" data-close-modal>Cancelar</button><button class="btn btn-primary">Registrar versão</button></div></form>`,m=>m.querySelector('#closeMonthForm').onsubmit=e=>{e.preventDefault();const note=String(new FormData(e.target).get('note')||'').trim();if((snap.pending||snap.exceptions)&&!note){toast('Informe a observação sobre as pendências.');return;}saveMonthClosing(state,month,note);persist();closeModal();rerender();toast('Fechamento registrado.');});
 root.querySelector('#plCsv').onclick=()=>downloadCsvRows('orcamento-'+month+'.csv',['Centro','Orçamento','Entradas','Saídas','A pagar','Disponível após compromissos'],rows.map(r=>[r.center,r.budget??'',r.income,r.expense,r.payable,r.available??'']));
 root.querySelector('#plPdf').onclick=()=>printDocument('Orçamento — Metralha',`<h1>Orçamento e fechamento · ${esc(month)}</h1><p>Receitas ${fmtBRL(rev)} · Despesas ${fmtBRL(exp)}. Disponível após compromissos em centros com orçamento.</p><table><thead><tr><th>Centro</th><th>Orçamento</th><th>Entradas</th><th>Saídas</th><th>A pagar</th><th>Disponível</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.center)}</td><td>${val(r.budget)}</td><td>${fmtBRL(r.income)}</td><td>${fmtBRL(r.expense)}</td><td>${fmtBRL(r.payable)}</td><td>${bold(r.available)}</td></tr>`).join('')}</tbody></table>`);

 }};
}


/* Controle por centro de custos (sem inferir diretoria a partir do nome de uma venda). */
let departmentMonth='',departmentQuery='',departmentFilter='all',transparencyMonth='',transparencySource='current',partFilter='all',partQuery='';
const monthInput=(id,label,value)=>`<input class="input" type="month" aria-label="${label}" id="${id}" value="${esc(value)}"/>`;
function viewDepartments(ctx){
 const {state,navigate,rerender,openModal,closeModal,persist,toast}=ctx,month=departmentMonth||monthKey(),d=departmentFinance(state,month);
 const rows=d.rows.filter(r=>(!departmentQuery||finNorm(r.center).includes(finNorm(departmentQuery)))&&(departmentFilter==='all'||departmentFilter==='movimento'&&(r.count||r.payable||r.receivable)||departmentFilter==='excedido'&&r.available!==null&&r.available<0||departmentFilter==='sem'&&r.budget===null));
 const sorted=[...rows].sort((a,b)=>Number(b.available!==null&&b.available<0)-Number(a.available!==null&&a.available<0)||b.expense+b.payable-a.expense-a.payable||a.center.localeCompare(b.center));
 const budgetText=r=>r.budget===null?'Não definido':fmtBRL(r.budget);
 return {html:`<div class="grid-3" style="margin-bottom:14px;">${kpi('Entradas registradas',fmtBRL(d.totals.income),'No mês selecionado','success')}${kpi('Despesas registradas',fmtBRL(d.totals.expense),'Sem transferências','danger')}${kpi('A pagar no mês',fmtBRL(d.totals.payable),'Inclui valores em aprovação','warning')}</div><div class="card"><div class="card-header fin-flex"><div><div class="card-title">Controle por diretoria</div><div class="card-subtitle">Classificação pelo centro de custos gravado no extrato e nos compromissos. Não altera lançamentos.</div></div>${monthInput('deptMonth','Mês por diretoria',month)}</div><div class="fin-flex">${filterChips([{id:'all',label:'Todas'},{id:'movimento',label:'Com movimentação'},{id:'excedido',label:'Acima do orçamento'},{id:'sem',label:'Sem orçamento'}],departmentFilter,'data-dept-filter')}<input class="input" id="deptQuery" aria-label="Buscar diretoria" placeholder="Buscar diretoria ou centro" value="${esc(departmentQuery)}"/><button class="btn btn-secondary btn-sm" id="deptCsv">Exportar CSV</button></div><div class="fin-dept-grid">${sorted.map(r=>`<article class="fin-dept-card"><div class="fin-flex"><strong>${esc(r.center)}</strong>${r.budget===null?badge('Sem orçamento','neutral'):r.available<0?badge('Acima do orçamento','danger'):badge('Dentro do orçamento','success')}</div><dl class="fin-dept-metrics"><div><dt>Orçamento</dt><dd>${budgetText(r)}</dd></div><div><dt>Receitas</dt><dd class="text-success">${fmtBRL(r.income)}</dd></div><div><dt>Despesas</dt><dd class="text-danger">${fmtBRL(r.expense)}</dd></div><div><dt>A pagar</dt><dd>${fmtBRL(r.payable)}</dd></div><div><dt>A receber manual</dt><dd>${fmtBRL(r.receivable)}</dd></div><div><dt>Saldo após compromissos</dt><dd class="${r.available===null?'':r.available<0?'text-danger':'text-success'}">${r.available===null?'—':fmtBRL(r.available)}</dd></div></dl>${r.unapproved?'<p class="text-warning">'+fmtBRL(r.unapproved)+' aguardando aprovação</p>':''}<div class="pill-btns"><button class="btn btn-secondary btn-sm" data-dept-ledger="${esc(r.center)}">Ver extrato</button><button class="btn btn-secondary btn-sm" data-dept-budget="${esc(r.center)}">Definir orçamento</button></div></article>`).join('')||emptyState('📋','Nenhum centro neste filtro','Altere a busca ou o filtro.')}</div><p class="text-dim" style="margin-top:12px;">Saldo após compromissos = orçamento menos despesas lançadas no mês e saldo de contas com vencimento no mesmo mês. Não é saldo bancário. ${d.undated?d.undated+' compromisso(s) sem data válida ficam fora do período.':''}</p></div>`,bind(root){
  root.querySelector('#deptMonth').onchange=e=>{if(e.target.value){departmentMonth=e.target.value;rerender();}};
  root.querySelector('#deptQuery').onchange=e=>{departmentQuery=e.target.value;rerender();};
  root.querySelectorAll('[data-dept-filter]').forEach(b=>b.onclick=()=>{departmentFilter=b.dataset.deptFilter;rerender();});
  root.querySelectorAll('[data-dept-ledger]').forEach(b=>b.onclick=()=>{f=cleanFilter();f.center=b.dataset.deptLedger;f.period='custom';f.from=month+'-01';const [y,m]=month.split('-').map(Number);f.to=month+'-'+String(new Date(y,m,0).getDate());chosenTx.clear();navigate('financeiro','extrato');});
  root.querySelectorAll('[data-dept-budget]').forEach(b=>b.onclick=()=>{const c=b.dataset.deptBudget,r=rows.find(x=>x.center===c);openModal('Orçamento — '+c,`<form id="deptBudget"><label class="form-label">Limite de despesas no mês ${esc(month)} (R$)</label><input class="input" type="number" min="0" step=".01" name="amount" value="${r.budget??''}" max="999999999"/><p class="text-muted">Em branco remove o orçamento; zero mantém um limite de R$ 0,00.</p><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar orçamento</button></div></form>`,m=>m.querySelector('#deptBudget').onsubmit=e=>{e.preventDefault();const raw=String(new FormData(e.target).get('amount')||'').trim(),n=Number(raw);if(raw&&(!Number.isFinite(n)||n<0||n>999999999)||['__proto__','constructor','prototype'].includes(c)){toast('Valor ou centro inválido.');return;}const b=((state.finBudgets||={})[month]||={});if(raw)b[c]=round2(n);else delete b[c];const ok=persist();closeModal();rerender();toast(ok===false?'Orçamento não salvo neste aparelho.':'Orçamento atualizado.');});});
  root.querySelector('#deptCsv').onclick=()=>downloadCsvRows('diretorias-'+month+'.csv',['Centro','Orçamento','Receitas','Despesas','A pagar','A receber manual','Em aprovação','Saldo após compromissos'],sorted.map(r=>[r.center,r.budget??'',r.income,r.expense,r.payable,r.receivable,r.unapproved,r.available??'']));
 }};
}
function viewTransparency(ctx){
 const {state,rerender,toast}=ctx,month=transparencyMonth||monthKey(),report=transparencyReport(state,month,transparencySource);
 const table=(title,rows)=>`<div class="card"><div class="card-header"><div class="card-title">${title}</div></div>${rows.length?`<div class="table-wrap"><table class="data-table fin-summary-table"><thead><tr><th>Grupo</th><th>Receitas</th><th>Despesas</th><th>Resultado</th></tr></thead><tbody>${rows.map(r=>`<tr><td data-label="Grupo">${esc(r.name)}</td><td data-label="Receitas" class="text-success">${fmtBRL(r.income)}</td><td data-label="Despesas" class="text-danger">${fmtBRL(r.expense)}</td><td data-label="Resultado">${fmtBRL(r.net)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="text-dim">Nenhum lançamento neste período.</p>'}</div>`;
 const source=report.source==='closed'?'Fechamento registrado · versão '+(report.version||1):'Extrato atual · não necessariamente fechado';
 const intro=`<h1>Prestação de contas — Atlética Metralha</h1><p>${esc(month)} · ${esc(source)} · Demonstração</p><p>Receitas ${fmtBRL(report.income)} · Despesas ${fmtBRL(report.expense)} · Resultado ${fmtBRL(report.net)}</p>`;
 return {html:`<div class="card" style="margin-bottom:14px;"><div class="card-header fin-flex"><div><div class="card-title">Prestação de contas mensal</div><div class="card-subtitle">Relatório interno agregado, sem saldos bancários, descrições de lançamentos, comprovantes ou dados de associados.</div></div>${monthInput('transMonth','Mês da prestação de contas',month)}</div><div class="fin-flex">${filterChips([{id:'current',label:'Extrato atual'},...(report.hasClosing?[{id:'closed',label:'Fechamento registrado'}]:[])],report.source,'data-trans-source')}<div class="pill-btns"><button class="btn btn-secondary btn-sm" id="transCsv">Exportar CSV</button><button class="btn btn-primary btn-sm" id="transPdf">Imprimir / PDF</button></div></div><p class="text-dim">${esc(source)}${report.source==='current'&&report.changed?' · Houve alterações após o fechamento':''}</p><div class="grid-3">${kpi('Receitas',fmtBRL(report.income),'Entradas lançadas','success')}${kpi('Despesas',fmtBRL(report.expense),'Saídas lançadas','danger')}${kpi('Resultado',fmtBRL(report.net),report.count+' lançamentos, sem transferências',report.net>=0?'success':'danger')}</div></div><div class="stack-16">${table('Receitas e despesas por categoria',report.categories)}${table('Resultado por diretoria / centro',report.centers)}</div><p class="text-dim" style="margin-top:14px;">Prestação demonstrativa baseada exclusivamente no extrato. Não publica informações no site público nem certifica os dados contábeis.</p>`,bind(root){
  root.querySelector('#transMonth').onchange=e=>{if(e.target.value){transparencyMonth=e.target.value;rerender();}};
  root.querySelectorAll('[data-trans-source]').forEach(b=>b.onclick=()=>{transparencySource=b.dataset.transSource;rerender();});
  root.querySelector('#transCsv').onclick=()=>{downloadCsvRows('prestacao-de-contas-'+month+'-'+report.source+'.csv',['Mês','Fonte','Agrupamento','Nome','Receitas','Despesas','Resultado'],[[month,source,'Total','Total',report.income,report.expense,report.net],...report.categories.map(r=>[month,source,'Categoria',r.name,r.income,r.expense,r.net]),...report.centers.map(r=>[month,source,'Centro',r.name,r.income,r.expense,r.net])]);toast('Relatório agregado exportado.');};
  root.querySelector('#transPdf').onclick=()=>printDocument('Prestação de contas '+month,intro+table('Categorias',report.categories)+table('Centros de custos',report.centers));
 }};
}
function viewPartnerships(ctx){
 const {state,navigate,rerender,openModal,closeModal,persist,toast}=ctx;
 const sources=partnershipSources(state),allowed=allowedRoutes(state,globalThis.sessionStorage?.getItem('metralha_view_as')||'');
 const list=sources.filter(x=>(partFilter==='all'||partFilter===x.type||partFilter==='pending'&&x.eligible&&(x.available===null?!x.linked.length:x.available>0))&&(!partQuery||finNorm([x.title,x.party,x.status,x.detail].join(' ')).includes(finNorm(partQuery))));
 return {html:`<div class="grid-3" style="margin-bottom:14px;">${kpi('Contratos vigentes',sources.filter(x=>x.type==='contract'&&x.eligible).length)}${kpi('Vencem ou vencidos',sources.filter(x=>x.renewal).length,'Contratos vigentes','warning')}${kpi('Pedidos a fornecedores',sources.filter(x=>x.type==='purchase'&&x.eligible).length)}</div><div class="card"><div class="card-header fin-flex"><div><div class="card-title">Parcerias e fornecedores</div><div class="card-subtitle">Use os registros existentes do Institucional e do Estoque. Vincule compromissos sem movimentar o caixa.</div></div><div class="pill-btns">${allowed.has('institucional')?'<button class="btn btn-secondary btn-sm" id="partInst">Patrocinadores e contratos</button>':''}${allowed.has('lojinha')?'<button class="btn btn-secondary btn-sm" id="partShop">Estoques e fornecedores</button>':''}</div></div><div class="fin-flex">${filterChips([{id:'all',label:'Todos'},{id:'contract',label:'Contratos'},{id:'purchase',label:'Fornecedores'},{id:'pending',label:'A vincular'}],partFilter,'data-part-filter')}<input class="input" id="partQuery" placeholder="Buscar contrato ou fornecedor" aria-label="Buscar parceria" value="${esc(partQuery)}"/></div><div class="fin-dept-grid">${list.map(x=>`<article class="fin-dept-card"><div class="fin-flex"><strong>${esc(x.title)}</strong>${badge(x.status||'Sem status',x.eligible?'success':'neutral')}${x.renewal?badge(x.renewal,'warning'):''}</div><p class="text-dim">${esc(x.party||'Contraparte não cadastrada')} · ${esc(x.detail)} · ${esc(x.department)}${x.due?' · '+fmtDate(x.due):''}</p><dl class="fin-dept-metrics"><div><dt>Referência</dt><dd>${x.reference===null?'Não informada':fmtBRL(x.reference)}</dd></div><div><dt>Compromissos vinculados</dt><dd>${fmtBRL(x.allocated)}</dd></div><div><dt>Liquidados</dt><dd>${fmtBRL(x.paid)}</dd></div><div><dt>Saldo em aberto</dt><dd>${fmtBRL(x.open)}</dd></div><div><dt>Referência não vinculada</dt><dd>${x.available===null?'—':fmtBRL(x.available)}</dd></div></dl><div class="pill-btns">${x.eligible&&(x.available===null||x.available>0)?'<button class="btn btn-primary btn-sm" data-part-add="'+esc(x.id)+'" data-part-type="'+x.type+'">Vincular compromisso</button>':''}${x.linked.length?'<button class="btn btn-secondary btn-sm" data-part-details="'+esc(x.id)+'" data-part-type="'+x.type+'">Ver vínculos ('+x.linked.length+')</button>':''}</div></article>`).join('')||emptyState('🤝','Nenhum registro neste filtro','Cadastre contratos em Institucional ou pedidos a fornecedores no estoque. Eles aparecerão aqui.')}</div><p class="text-dim" style="margin-top:12px;">Referências de contrato e pedidos não são receita nem despesa realizada. Só a baixa do compromisso aparece no extrato. Cancelamentos na origem não cancelam obrigações automaticamente.</p></div>`,bind(root){
  root.querySelector('#partInst')?.addEventListener('click',()=>navigate('institucional','patrocinadores'));
  root.querySelector('#partShop')?.addEventListener('click',()=>navigate('lojinha','estoque'));
  root.querySelector('#partQuery').onchange=e=>{partQuery=e.target.value;rerender();};
  root.querySelectorAll('[data-part-filter]').forEach(b=>b.onclick=()=>{partFilter=b.dataset.partFilter;rerender();});
  const find=(b,id)=>sources.find(x=>x.type===b.dataset.partType&&x.id===id);
  root.querySelectorAll('[data-part-details]').forEach(b=>b.onclick=()=>{const x=find(b,b.dataset.partDetails);openModal('Compromissos — '+x.title,`<p>${esc(x.party)} · ${fmtBRL(x.allocated)} vinculados</p>${x.linked.map(o=>`<div class="fin-routine-row"><div><strong>${esc(o.title)}</strong><small>${fmtDate(o.due)} · ${esc(obStatus(o))}</small></div><strong>${fmtBRL(remaining(o))}</strong><button class="btn btn-secondary btn-sm" data-linked-go="${esc(o.id)}">Abrir</button></div>`).join('')}`,m=>m.querySelectorAll('[data-linked-go]').forEach(btn=>btn.onclick=()=>{const o=x.linked.find(q=>q.id===btn.dataset.linkedGo);if(!o)return;obligationFilters[o.kind]='todas';obQuery[o.kind]=o.title;closeModal();navigate('financeiro',o.kind==='in'?'receber':'pagar');}));});
  root.querySelectorAll('[data-part-add]').forEach(b=>b.onclick=()=>{const x=find(b,b.dataset.partAdd),unlinked=(state.finObligations||[]).filter(o=>!o.cancelled&&!o.sourceLink&&(x.type!=='purchase'||o.kind==='out'));openModal('Vincular compromisso — '+x.title,`<form id="partLink"><p class="text-muted">Escolha um compromisso existente ou crie um novo registro. Não movimenta o caixa.</p><div class="form-group"><label class="form-label">Compromisso existente</label><select class="select" name="existingId"><option value="">Criar novo compromisso</option>${unlinked.map(o=>`<option value="${esc(o.id)}">${esc(o.title)} · ${fmtBRL(o.amount)} · ${fmtDate(o.due)}</option>`).join('')}</select></div><div id="partNew"><div class="form-group"><label class="form-label">Descrição</label><input class="input" name="title" value="${esc(x.title)}"/></div><div class="form-group"><label class="form-label">Contraparte</label><input class="input" name="party" value="${esc(x.party)}"/></div><div class="grid-2"><div class="form-group"><label class="form-label">Tipo</label><select class="select" name="kind">${x.type==='purchase'?'<option value="out">A pagar</option>':'<option value="in">A receber</option><option value="out">A pagar</option>'}</select></div><div class="form-group"><label class="form-label">Valor (R$)</label><input class="input" name="amount" type="number" step=".01" min=".01" value="${x.available!==null&&x.available>0?x.available:''}"/></div></div><div class="grid-2"><div class="form-group"><label class="form-label">Vencimento</label><input class="input" name="due" type="date" value="${validFinDate(x.due)?x.due:todayIso()}"/></div><div class="form-group"><label class="form-label">Centro de custos</label><select class="select" name="center">${centerOpts(state,x.department)}</select></div></div><div class="form-group"><label class="form-label">Categoria</label><select class="select" name="category">${catOpts(state,x.type==='purchase'?'Fornecedores':'Patrocínios')}</select></div></div>${x.available===null?'<p class="text-warning">Sem valor de referência: confirme o valor antes de vincular.</p>':'<p class="text-muted">Referência disponível para vínculo: '+fmtBRL(x.available)+'</p>'}<div class="modal-footer"><button class="btn btn-secondary" type="button" data-close-modal>Cancelar</button><button class="btn btn-primary">Vincular</button></div></form>`,m=>{const form=m.querySelector('#partLink');const sync=()=>{const hidden=!!form.elements.existingId.value;m.querySelector('#partNew').hidden=hidden;for(const el of m.querySelector('#partNew').querySelectorAll('input,select'))el.disabled=hidden;};form.elements.existingId.onchange=sync;sync();form.onsubmit=e=>{e.preventDefault();try{linkPartnershipCommitment(state,x.type,x.id,Object.fromEntries(new FormData(form)));}catch(err){toast(err.message);return;}persist();closeModal();rerender();toast('Compromisso vinculado sem movimentar saldo.');};});});
 }};
}

/* Projeções e metas são simulações sobre registros existentes. */
let cashDays=30,cashScenario='base',goalsMonth='';
function viewProjection(ctx){
 const {state,rerender,navigate}=ctx,today=todayIso(),routine=financeRoutine(state,today,cashDays);
 const p=cashProjection(state,routine.rows,{today,days:cashDays,scenario:cashScenario}),seeBalance=canSeeBalance(state);
 const scenarioDescription=rule=>`${rule.receive}% das entradas a vencer, ${rule.overdue}% das vencidas, ${rule.review}% em análise e ${rule.expense}% das saídas.`;
 // The graph shows period ends, while risk uses each individual day's closing.
 const points=p.blocks.map(b=>({label:fmtDate(b.to).slice(0,5),value:seeBalance?b.balance:b.flow}));
 const tripsPending=(state.trips||[]).filter(t=>!t.cancelled).reduce((n,t)=>n+(t.registrations||[]).filter(r=>!['Cancelada','Lista de espera'].includes(r.status)).reduce((v,r)=>v+Math.max(0,Number(r.amount||0)-sum(r.payments||[],x=>Number(x.amount)||0)),0),0);
 const rules=`<p class="text-muted">${scenarioDescription(p.rule)} Os percentuais são hipóteses fixas de simulação.</p>`;
 const columns=['Período','Entradas','Saídas',seeBalance?'Saldo projetado':'Fluxo acumulado'];
 const rows=p.blocks.map(b=>[fmtDate(b.from)+(b.from===b.to?'':' a '+fmtDate(b.to)),b.income,b.expense,seeBalance?b.balance:b.flow]);
 const alert=seeBalance?(p.negativeDate?`<div class="fin-projection-alert danger"><strong>Risco de saldo negativo em ${fmtDate(p.negativeDate)}</strong><span>Menor saldo diário estimado: ${fmtBRL(p.min)} em ${fmtDate(p.minDate)}.</span></div>`:`<div class="fin-projection-alert"><strong>Sem saldo negativo neste cenário</strong><span>Menor saldo diário estimado: ${fmtBRL(p.min)} em ${fmtDate(p.minDate)}.</span></div>`):'';
 return {html:`<div class="card fin-forecast"><div class="card-header fin-flex"><div><div class="card-title">Projeção de fluxo de caixa</div><div class="card-subtitle">${fmtDate(today)} a ${fmtDate(p.until)} · Simulação</div></div><button class="btn btn-secondary btn-sm" id="cashExport">Exportar CSV</button></div>
 <div class="fin-forecast-controls"><div><label class="form-label">Horizonte</label><div class="fin-horizon">${[30,60,90,180].map(n=>`<button class="btn ${cashDays===n?'btn-primary':'btn-secondary'}" data-cash-days="${n}" aria-pressed="${cashDays===n}">${n} dias</button>`).join('')}</div></div><div><label class="form-label" for="cashScenario">Cenário</label><select class="select" id="cashScenario">${Object.entries(CASH_SCENARIOS).map(([key,r])=>`<option value="${key}" ${key===cashScenario?'selected':''}>${r.label}</option>`).join('')}</select></div></div>${rules}
 <div class="grid-3 fin-forecast-kpis">${kpi('Entradas simuladas',fmtBRL(p.income),'Nominal: '+fmtBRL(p.nominalIncome),'success')}${kpi('Saídas simuladas',fmtBRL(p.expense),'Nominal: '+fmtBRL(p.nominalExpense),'danger')}${kpi(seeBalance?'Saldo final projetado':'Fluxo líquido previsto',fmtBRL(seeBalance?p.end:p.net),seeBalance?'Saldo atual: '+fmtBRL(p.start):'Entradas menos saídas', (seeBalance?p.end:p.net)<0?'danger':'success')}</div>${alert}
 <div class="fin-notice">Inclui vencidos no primeiro dia, compromissos em aprovação, parcelas e links cadastrados. Reembolsos aprovados sem vencimento são reservados no primeiro dia (${fmtBRL(p.reimbursements)} nominais). A projeção não confirma pagamentos nem cria lançamentos.</div>
 <div class="card-title" style="margin-top:18px;">${seeBalance?'Evolução do saldo projetado':'Evolução do fluxo acumulado'}</div>${lineChart(points,{height:195,color:'#35b78a'})}
 <div class="table-wrap"><table class="data-table fin-summary-table"><thead><tr>${columns.map(c=>'<th>'+c+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>`<tr><td data-label="${columns[0]}">${esc(r[0])}</td>${r.slice(1).map((v,i)=>`<td data-label="${columns[i+1]}">${fmtBRL(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
 <div class="card"><div class="card-header"><div class="card-title">Valores fora da projeção</div></div><div class="grid-3">${kpi('A receber sem data',fmtBRL(p.undatedIncome))}${kpi('A pagar sem data',fmtBRL(p.undatedExpense))}${kpi('Inscrições de viagem em aberto',fmtBRL(round2(tripsPending)),'Sem cronograma de vencimentos integrado')}</div><p class="text-muted">Pedidos avulsos pendentes, pagamentos sem data, reembolsos ainda não aprovados, conciliações e previsões de vendas futuras ficam fora da curva. Inscrições de viagem são exibidas separadamente e podem coincidir com compromissos manuais cadastrados. Cadastre apenas os compromissos que ainda não constam nas filas.</p><div class="fin-flex"><button class="btn btn-secondary btn-sm" data-cash-go="receber">Conferir recebíveis</button><button class="btn btn-secondary btn-sm" data-cash-go="pagar">Conferir pagamentos</button><button class="btn btn-secondary btn-sm" data-cash-go="reembolsos">Conferir reembolsos</button></div></div>`,
 bind(root){root.querySelectorAll('[data-cash-days]').forEach(b=>b.onclick=()=>{cashDays=Number(b.dataset.cashDays);rerender();});root.querySelector('#cashScenario').onchange=e=>{cashScenario=e.target.value;rerender();};root.querySelectorAll('[data-cash-go]').forEach(b=>b.onclick=()=>navigate('financeiro',b.dataset.cashGo));root.querySelector('#cashExport').onclick=()=>downloadCsvRows('projecao-'+today+'-'+cashDays+'d-'+cashScenario+'.csv',['Cenário','Início','Fim',...columns.slice(1)],p.blocks.map(b=>[p.rule.label,b.from,b.to,b.income,b.expense,seeBalance?b.balance:b.flow]));}
 };
}
function viewGoals(ctx){
 const {state,rerender,persist,toast,openModal,closeModal,navigate}=ctx,month=goalsMonth||monthKey(),p=financialPerformance(state,month);
 const label={income:'Meta de receitas',expense:'Limite de despesas',net:'Meta de resultado'};
 const actualLabel={income:'Receitas',expense:'Despesas',net:'Resultado'};
 const targetFormat=v=>v===null?'Não definida':fmtBRL(v);
 const ops=p.operations.filter(r=>r.count>0);
 const opTable=ops.length?`<div class="table-wrap"><table class="data-table fin-summary-table"><thead><tr><th>Operação</th><th>Entradas</th><th>Saídas</th><th>Resultado de caixa</th><th>Margem de caixa</th></tr></thead><tbody>${ops.map(r=>`<tr><td data-label="Operação">${esc(r.name)}</td><td data-label="Entradas" class="text-success">${fmtBRL(r.income)}</td><td data-label="Saídas">${fmtBRL(r.expense)}</td><td data-label="Resultado de caixa" class="${r.net<0?'text-danger':'text-success'}">${fmtBRL(r.net)}</td><td data-label="Margem de caixa">${r.margin===null?'—':r.margin.toLocaleString('pt-BR')+'%'}</td></tr>`).join('')}</tbody></table></div>`:'<p class="text-muted">Nenhum lançamento neste mês.</p>';
 return {html:`<div class="card"><div class="card-header fin-flex"><div><div class="card-title">Metas financeiras mensais</div><div class="card-subtitle">Acompanhamento pelo extrato realizado, sem transferências internas.</div></div><div class="fin-flex">${monthInput('goalMonth','Mês das metas',month)}<button class="btn btn-primary btn-sm" id="goalEdit">Editar metas</button></div></div>
 <div class="fin-goal-grid">${p.metrics.map(m=>`<article class="fin-goal-card"><div class="fin-flex"><strong>${label[m.key]}</strong>${badge(m.met===null?'Sem meta':m.met?(m.key==='expense'?'Dentro do limite':'Atingida'):(m.key==='expense'?'Acima do limite':'Abaixo da meta'),m.met===null?'neutral':m.met?'success':'warning')}</div><strong class="fin-goal-value">${fmtBRL(m.value)}</strong><small>${actualLabel[m.key]} no mês · Meta: ${targetFormat(m.target)}</small>${m.target!==null&&m.target>0?progress(m.value/m.target*100,m.key==='expense'&&!m.met?'danger':''):''}${m.delta===null?'':`<small class="${m.delta<0?'text-warning':'text-success'}">${m.key==='expense'?'Margem até o limite':'Diferença para a meta'}: ${fmtBRL(m.delta)}</small>`}</article>`).join('')}</div>
 <div class="fin-flex" style="margin-top:14px;"><button class="btn btn-secondary btn-sm" id="goalsCsv">Exportar metas CSV</button><button class="btn btn-secondary btn-sm" id="goalsBudget">Orçamento por diretoria →</button></div></div>
 <div class="card" style="margin-top:14px;"><div class="card-header fin-flex"><div><div class="card-title">Resultado por operação</div><div class="card-subtitle">Entradas e saídas do extrato classificadas pela origem ou categoria.</div></div><button class="btn btn-secondary btn-sm" id="operationCsv">Exportar CSV</button></div><div class="grid-3">${kpi('Receitas',fmtBRL(p.actual.income))}${kpi('Resultado realizado',fmtBRL(p.actual.net),'Regime de caixa',p.actual.net<0?'danger':'success')}${kpi('Margem de caixa',p.margin===null?'—':p.margin.toLocaleString('pt-BR')+'%','Resultado ÷ receitas')}</div>${opTable}<p class="fin-notice">A margem de caixa é um indicador parcial de rentabilidade. Despesas sem vínculo específico (por exemplo, fornecedores ou custos comuns) permanecem em Outros / sem classificação. A margem contábil completa exige custos de produtos, rateio e competência. Não soma resultados de pedidos, viagens ou eventos fora do extrato.</p><button class="btn btn-secondary btn-sm" id="goalsLedger">Abrir extrato para classificar →</button></div>`,
 bind(root){
 root.querySelector('#goalMonth').onchange=e=>{if(e.target.value){goalsMonth=e.target.value;rerender();}};
 root.querySelector('#goalEdit').onclick=()=>openModal('Metas — '+month,`<form id="goalsForm">${p.metrics.map(m=>`<div class="form-group"><label class="form-label" for="goal-${m.key}">${label[m.key]} (R$)</label><input class="input" id="goal-${m.key}" type="number" name="${m.key}" ${m.key==='net'?'min="-999999999"':'min="0"'} max="999999999" step=".01" value="${m.target??''}" placeholder="Sem meta"/></div>`).join('')}<p class="text-muted">Deixe em branco para remover uma meta. Zero é um valor válido.</p><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar metas</button></div></form>`,modal=>modal.querySelector('#goalsForm').onsubmit=e=>{e.preventDefault();try{saveFinancialGoals(state,month,Object.fromEntries(new FormData(e.target)));const ok=persist();closeModal();rerender();toast(ok===false?'Não foi possível salvar neste aparelho.':'Metas atualizadas.');}catch(err){toast(err.message);}});
 root.querySelector('#goalsCsv').onclick=()=>downloadCsvRows('metas-'+month+'.csv',['Indicador','Meta','Realizado','Diferença favorável'],p.metrics.map(m=>[label[m.key],m.target??'',m.value,m.delta??'']));
 root.querySelector('#operationCsv').onclick=()=>downloadCsvRows('operacoes-'+month+'.csv',['Operação','Entradas','Saídas','Resultado de caixa','Margem de caixa (%)'],ops.map(r=>[r.name,r.income,r.expense,r.net,r.margin??'']));
 root.querySelector('#goalsBudget').onclick=()=>{departmentMonth=month;navigate('financeiro','diretorias');};
 root.querySelector('#goalsLedger').onclick=()=>{f=cleanFilter();f.period='custom';f.from=month+'-01';const [y,m]=month.split('-').map(Number);f.to=month+'-'+String(new Date(y,m,0).getDate());chosenTx.clear();navigate('financeiro','extrato');};
 }};
}
