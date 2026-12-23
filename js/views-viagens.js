import {renderTripOps} from './views-operacao.js';
import { renderRestituicoes } from './views-restituicoes.js';
import { TIERS, LOTES, configOf } from './restitution-core.js';
/* Minhas Viagens: Intermed, jogos e congressos. Pacotes com vagas e preço de sócio, adicionais, inscrições com
   documentos, parcelas e lista de espera, envio à comissão, ônibus com mapa de assentos e check-in de embarque,
   quartos, programação com avisos por WhatsApp, tarefas da comissão e financeiro da viagem. */
import { fmtBRL, esc, renderQrSvg, siteUrl } from './store.js';
import { proofLinks, uid, todayIso, fmtDate, kpi, badge, toggleRow, emptyState, filterChips, waLink, downloadCsvRows, printDocument, pct, compressImage, readFileAsDataUrl, confirmDialog, openDrawer, closeDrawer, donutChart, hbars, copyText, sum, money, MONTHS_SHORT, WEEKDAYS_LONG, parseDate, photoManagerHtml, bindPhotoManager, bindLiveSearch } from './ui.js';
import { TRIP_KINDS, SHIRT_SIZES, TRIP_FIN_CATEGORIES, COMMITTEE, regPaid, regDue, regTotal, pkgOf, activeRegs, tripStatus, tripDateLabel, salesOpen, pkgSold, pkgLeft, needsBus, needsRoom, seatIssue, docStatus, tripStats, buildRegistration, addPayment, logReg, autoSeats, autoRooms, newTrip, addonPrice, REG_LOTS, REG_CATEGORIES, REBATE_TYPES, cpfDigits, formatCpf, cpfDuplicate, rebateOff, paymentFee } from './trips-core.js';
import { postTx } from './members-core.js';

let listFilter = 'Próximas';
let regFilter = 'Todas';
let regSearch = '';
let regDebtOnly = false;
let regSel = new Set();
let busSel = '';
let busMode = 'mapa';
let checkDir = 'go';
let checkSearch = '';

const TRIP_NAV = [
  { id:'geral', label:'Visão geral', tabs:[] },
  { id:'inscricoes', label:'Inscritos', tabs:[['inscricoes','Inscrições'],['documentos','Documentos'],['restituicoes','Restituições']] },
  { id:'onibus', label:'Logística', tabs:[['onibus','Ônibus e Embarque'],['quartos','Quartos']] },
  { id:'programacao', label:'Operação', tabs:[['programacao','Programação e Avisos'],['tarefas','Tarefas'],['checklist','Checklist']] },
  { id:'financeiro', label:'Financeiro & Config', tabs:[['financeiro','Financeiro'],['config','Pacotes e Config']] }
];
const STATUS_KIND = { Confirmada: 'success', Pendente: 'warning', 'Lista de espera': 'info', Cancelada: 'danger' };
const DOC_KIND = { Aprovado: 'success', 'Em análise': 'warning', Faltando: 'neutral', Recusado: 'danger' };
const COM_KIND = { 'Não enviado': 'neutral', Enviado: 'info', 'Confirmado pela comissão': 'success', 'Pendência': 'danger' };

export function renderViagens(ctx) {
  const { state, navigate } = ctx;
  state.trips = state.trips || [];
  let subtab = ctx.subtab || 'geral';
  const trip = state.trips.find(t => t.id === state.activeTripId) || state.trips[0];
  if (!trip) subtab = 'lista';
  if (subtab === 'quartos' && !trip?.manageLodging) subtab = 'onibus';
  const views = { restituicoes: (c, t) => renderRestituicoes(c, t, { canConfig: true }), lista: viewList, geral: viewOverview, inscricoes: viewRegs, documentos: viewDocs, onibus: viewBus, programacao: viewSchedule, tarefas: viewTasks, checklist: renderTripOps, quartos: viewRooms, financeiro: viewFinance, config: viewConfig };
  if (!views[subtab]) subtab='geral';
  const v = views[subtab](ctx, trip);
  const group = TRIP_NAV.find(g=>g.id===subtab||g.tabs.some(([id])=>id===subtab));
  const tabs = group?.tabs.filter(([id])=>id!=='quartos'||trip?.manageLodging)||[];
  const isList=subtab==='lista';
  const header=isList
    ? `<header class="trip-header"><div><h1>Minhas Viagens</h1><p>${state.trips.length} viagem(ns)</p></div><button class="btn btn-primary" id="tpNew">+ Nova viagem</button></header>`
    : `<header class="trip-header"><div><div class="trip-title"><h1>${esc(trip.name)}</h1>${badge(tripStatus(trip),trip.cancelled?'danger':'neutral')}</div><p>${esc(trip.kind||'')} • ${esc(tripDateLabel(trip))}${trip.city?' • '+esc(trip.city):''} • ${salesOpen(trip)?'Inscrições abertas':'Inscrições fechadas'}</p></div><div class="trip-actions"><button class="btn btn-secondary btn-sm" id="tpSwitch">← Trocar viagem</button><a class="btn btn-ghost btn-sm trip-plain-link" href="/?viagem=${encodeURIComponent(trip.id)}" target="_blank" rel="noopener">Ver página pública</a></div></header>`;
  return {
    html: `<div class="trips-admin">${header}${isList?'':`<nav class="subtabs trip-nav" aria-label="Viagem">${TRIP_NAV.map(g=>`<button class="subtab-btn ${g===group?'active':''}" data-subtab="${g.id}" aria-current="${g===group?'page':'false'}">${g.label}</button>`).join('')}</nav>${tabs.length>1?`<nav class="trip-subnav" aria-label="Seções">${tabs.map(([id,label])=>`<button class="trip-tab ${subtab===id?'active':''}" aria-pressed="${subtab===id}" data-subtab="${id}">${label}</button>`).join('')}</nav>`:''}`}<div class="trip-stack">${v.html}</div></div>`,
    bind(root) {
      root.querySelectorAll('[data-subtab]').forEach(b => b.addEventListener('click', () => navigate('viagens', b.dataset.subtab)));
      root.querySelector('.trip-nav .active')?.scrollIntoView({inline:'center',block:'nearest'});
      root.querySelector('#tpSwitch')?.addEventListener('click', () => navigate('viagens', 'lista'));
      root.querySelector('#tpNew')?.addEventListener('click', () => openNewTrip(ctx));
      root.querySelectorAll('[data-trip-position]').forEach(img=>{img.style.objectPosition=img.dataset.tripPosition||'center';});
      v.bind?.(root);
    }
  };
}

function openNewTrip(ctx) {
  const {state,persist,toast,navigate,openModal,closeModal}=ctx;
  openModal('Nova viagem', `<form id="tripNewForm" class="trip-form"><div class="form-group"><label for="tripNewName">Nome</label><input class="input" id="tripNewName" name="name" required/></div><div class="form-group"><label>Tipo</label><select class="input" name="kind">${TRIP_KINDS.map(k=>`<option>${esc(k)}</option>`).join('')}</select></div><div class="form-group"><label>Cidade</label><input class="input" name="city" required/></div><div class="form-group"><label>Data de início</label><input class="input" type="date" name="startDate" required/></div><div class="form-group"><label>Data de fim</label><input class="input" type="date" name="endDate" required/></div><div class="trip-modal-actions"><button type="button" class="btn btn-secondary" id="tripNewCancel">Cancelar</button><button class="btn btn-primary">Criar viagem</button></div></form>`,m=>{
    m.querySelector('#tripNewCancel').onclick=closeModal;
    m.querySelector('#tripNewForm').onsubmit=e=>{
      e.preventDefault();const fd=new FormData(e.target),name=String(fd.get('name')).trim(),city=String(fd.get('city')).trim();
      if(!name||!city)return toast('Preencha nome e cidade.','error');
      if(fd.get('endDate')<fd.get('startDate'))return toast('A data de fim é antes do início.','error');
      const t=newTrip(name);Object.assign(t,{kind:fd.get('kind'),city,startDate:fd.get('startDate'),endDate:fd.get('endDate')});
      state.trips.unshift(t);state.activeTripId=t.id;if(persist()===false)return;closeModal();toast('Viagem criada. Configure os pacotes e abra as inscrições.');navigate('viagens','config');
    };
  });
}

/* ---------------- Lista ---------------- */
function viewList(ctx) {
  const { state, persist, toast, navigate, openModal, closeModal } = ctx;
  const groups = { Próximas: state.trips.filter(t => ['Próxima', 'Acontecendo'].includes(tripStatus(t))), 'Já rolaram': state.trips.filter(t => tripStatus(t) === 'Já rolou'), Canceladas: state.trips.filter(t => t.cancelled) };
  const list = groups[listFilter] || [];
  return {
    html: `${filterChips(Object.entries(groups).map(([k, v]) => ({ id: k, label: k, count: v.length })), listFilter)}
    ${list.length ? `<div class="trip-list">${list.map(t=>{ const st=tripStats(t),cap=sum(t.packages||[],p=>p.capacity||0);return `<article class="card trip-list-row">
      <div class="trip-list-cover ${t.image?'':'ph-stripes'}">${t.image?`<img src="${esc(t.image)}" alt="" class="${t.imageFit==='contain'?'trip-image-contain':''}" data-trip-position="${esc(t.imagePos||'center')}"/>`:''}</div>
      <div class="trip-list-info"><div class="trip-title"><strong>${esc(t.name)}</strong>${badge(tripStatus(t),t.cancelled?'danger':'neutral')}</div><div class="trip-meta">${esc(t.kind||'')} • ${esc(tripDateLabel(t))}${t.city?' • '+esc(t.city):''}</div><div class="trip-list-stats">${st.total} inscritos${cap?' de '+cap:''} • <strong class="text-success tabular">${fmtBRL(st.revenue)}</strong>${st.waitlist?' • '+st.waitlist+' na espera':''} • ${salesOpen(t)?'Inscrições abertas':'Inscrições fechadas'}</div><progress class="trip-progress" max="100" value="${cap?Math.min(100,pct(st.total,cap)):st.total?100:0}" aria-label="Vagas preenchidas"></progress></div>
      <div class="trip-actions"><button class="btn btn-primary btn-sm" data-open-tp="${t.id}">Gerenciar</button><div class="trip-secondary-actions"><button class="trip-text-action" data-dup-tp="${t.id}">Duplicar</button><button class="trip-text-action trip-danger-action" data-del-tp="${t.id}">Excluir</button></div></div>
    </article>`;}).join('')}</div>` : emptyState('', 'Nenhuma viagem aqui', 'Nada por enquanto.')}`,
    bind(root) {
      root.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => { listFilter = b.dataset.filter; ctx.rerender(); }));
      root.querySelector('#tpNew2')?.addEventListener('click', () => root.ownerDocument.getElementById('tpNew')?.click());
      root.querySelectorAll('[data-open-tp]').forEach(b => b.addEventListener('click', () => { state.activeTripId = b.dataset.openTp; if(persist()===false)return; navigate('viagens', 'geral'); }));
      root.querySelectorAll('[data-dup-tp]').forEach(b => b.addEventListener('click', () => {
        const src = state.trips.find(t => t.id === b.dataset.dupTp);
        const c = JSON.parse(JSON.stringify(src)); Object.assign(c, { id: uid('trip'), name: src.name + ' (cópia)', registrations: [], transactions: [], notices: [], cancelled: false, active: false, published: false });
        c.tasks = (c.tasks || []).map(t => ({ ...t, id: uid('tk'), done: false }));
        state.trips.unshift(c); state.activeTripId = c.id; if(persist()===false)return; toast('Viagem duplicada com pacotes, ônibus, programação e tarefas.'); navigate('viagens', 'config');
      }));
      root.querySelectorAll('[data-del-tp]').forEach(b => b.addEventListener('click', () => {
        const t = state.trips.find(x => x.id === b.dataset.delTp);
        confirmDialog(openModal, closeModal, 'Apagar viagem?', `“${esc(t.name)}” e ${(t.registrations || []).length} inscrições serão apagadas. Isso não pode ser desfeito.`, () => { state.trips = state.trips.filter(x => x !== t); if (state.activeTripId === t.id) state.activeTripId = state.trips[0]?.id || ''; if(persist()===false)return; toast('Viagem apagada.'); ctx.rerender(); }, 'Apagar');
      }));
    }
  };
}

/* ---------------- Visão geral ---------------- */
function countdown(trip) {
  const d = parseDate(trip.departure?.date || trip.startDate); if (!d) return '';
  const days = Math.ceil((d - new Date(todayIso() + 'T00:00:00')) / 86400000);
  return days > 0 ? `${days} dia${days > 1 ? 's' : ''} para a saída` : days === 0 ? 'Saída hoje!' : '';
}
function alertsFor(trip, s) {
  const out = []; const today = todayIso();
  const near = (d) => d && d >= today && (parseDate(d) - new Date(today)) / 86400000 <= 7;
  if (s.pending) out.push(['warning', `${s.pending} inscrição(ões) aguardando pagamento ou aprovação.`, 'inscricoes']);
  if (s.docsPending) out.push(['warning', `${s.docsPending} inscrito(s) com documentos faltando, recusados ou para conferir${trip.docsDeadline ? ` • prazo ${fmtDate(trip.docsDeadline)}` : ''}.`, 'documentos']);
  if (s.committeePending) out.push([near(trip.committeeDeadline) ? 'danger' : 'info', `${s.committeePending} confirmado(s) ainda não enviados à comissão${trip.committeeDeadline ? ` • prazo ${fmtDate(trip.committeeDeadline)}` : ''}.`, 'inscricoes']);
  if (s.busNeed > s.seats) out.push(['danger', `Faltam ${s.busNeed - s.seats} lugares nos ônibus: ${s.busNeed} pessoas para ${s.seats} assentos.`, 'onibus']);
  else if (s.busNeed > s.busAssigned) out.push(['info', `${s.busNeed - s.busAssigned} passageiro(s) sem assento definido.`, 'onibus']);
  const late = (trip.tasks || []).filter(t => !t.done && t.due && t.due < today).length;
  if (late) out.push(['danger', `${late} tarefa(s) da comissão atrasada(s).`, 'tarefas']);
  if (s.waitlist) out.push(['info', `${s.waitlist} pessoa(s) na lista de espera.`, 'inscricoes']);
  return out;
}
function viewOverview(ctx, trip) {
  const s = tripStats(trip);
  const cd = countdown(trip);
  const alerts = alertsFor(trip, s);
  const byPkg = (trip.packages || []).map(p => ({ label: p.name, value: pkgSold(trip, p) }));
  const turmas = {}; activeRegs(trip).filter(r => r.status !== 'Lista de espera').forEach(r => { const k = r.turma || 'Sem turma'; turmas[k] = (turmas[k] || 0) + 1; });
  const docsOk = activeRegs(trip).filter(r => r.status !== 'Lista de espera' && docStatus(trip, r) === 'Aprovado').length;
  const steps = [
    ['Inscrições', s.total ? `${s.confirmed}/${s.total} confirmadas` : 'Ninguém ainda', s.total && s.confirmed === s.total],
    ['Documentos', `${docsOk}/${s.total} aprovados`, s.total && docsOk === s.total],
    ['Comissão', `${s.confirmed - s.committeePending}/${s.confirmed} enviados`, s.confirmed && !s.committeePending],
    ['Ônibus', `${s.busAssigned}/${s.busNeed} com assento`, s.busNeed ? s.busAssigned === s.busNeed : true],
    ['Embarque', `${s.checkGo}/${s.busNeed} na ida`, s.busNeed && s.checkGo === s.busNeed]
  ];
  return {
    html: `<div class="grid-4 trip-section-gap" >${kpi('Inscritos', s.total, `${s.confirmed} confirmados • ${s.pending} pendentes${s.waitlist ? ` • ${s.waitlist} na espera` : ''}`)}${kpi('Recebido', fmtBRL(s.revenue), `${fmtBRL(s.toReceive)} a receber`, 'success')}${kpi('Resultado da viagem', fmtBRL(s.result), `custos ${fmtBRL(s.costs)}`, s.result >= 0 ? 'success' : 'danger')}${kpi('Saída', cd || fmtDate(trip.departure?.date) || 'A definir', trip.departure?.time ? `${esc(trip.departure.time)} • ${esc(trip.departure.place || '')}` : '')}</div>
    ${alerts.length ? `<div class="card trip-section-gap" ><div class="card-header"><div class="card-title">O que precisa de atenção</div></div><div class="stack-16">${alerts.map(([k, t, go]) => `<div class="product-item trip-alert-row" ><div class="trip-alert-content">${badge(k === 'danger' ? 'Urgente' : k === 'warning' ? 'Pendente' : 'Aviso', k)}<span>${esc(t)}</span></div><button class="btn btn-secondary btn-sm" data-subtab="${go}">Resolver</button></div>`).join('')}</div></div>` : `<div class="card trip-all-clear" ><strong>Tudo em dia.</strong> <span class="text-dim">Nenhuma pendência nesta viagem.</span></div>`}
    <div class="card trip-section-gap" ><div class="card-header"><div><div class="card-title">Jornada da viagem</div><div class="card-subtitle">Do pagamento ao embarque</div></div></div>
      <div class="trip-steps">${steps.map(([t, d, ok], i) => `<div class="trip-step ${ok ? 'ok' : ''}"><span class="trip-step-n">${ok ? 'OK' : i + 1}</span><strong>${t}</strong><span class="text-dim">${esc(d)}</span></div>`).join('')}</div></div>
    <div class="grid-2 trip-section-gap" >
      <div class="card"><div class="card-header"><div class="card-title">Vagas por pacote</div></div><div class="stack-16">${(trip.packages || []).map(p => { const sold = pkgSold(trip, p); return `<div><div class="trip-package-stock"><strong>${esc(p.name)}</strong><span class="tabular">${sold}${p.capacity ? ` / ${p.capacity}` : ''} ${p.capacity && pkgLeft(trip, p) === 0 ? badge('Esgotado', 'danger') : ''}</span></div>${p.capacity ? `<progress class="trip-progress" max="100" value="${Math.min(100, pct(sold, p.capacity))}" aria-label="Progresso"></progress>` : '<div class="text-dim trip-meta-small" >sem limite de vagas</div>'}</div>`; }).join('') || '<span class="text-dim">Sem pacotes.</span>'}</div></div>
      <div class="card"><div class="card-header"><div class="card-title">Inscritos por pacote</div></div>${byPkg.some(x => x.value) ? donutChart(byPkg, { fmt: v => `${v} pessoa${v === 1 ? '' : 's'}`, totalLabel: 'Inscritos' }) : '<p class="text-dim">Sem inscrições ainda.</p>'}</div>
    </div>
    <div class="grid-2">
      <div class="card"><div class="card-header"><div class="card-title">Por turma</div></div>${Object.keys(turmas).length ? hbars(Object.entries(turmas).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value })), { fmt: v => String(v) }) : '<p class="text-dim">—</p>'}</div>
      <div class="card"><div class="card-header"><div class="card-title">Próximos passos da programação</div><button class="btn btn-secondary btn-sm" data-subtab="programacao">Ver tudo</button></div><div class="stack-16">${(trip.schedule || []).slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 5).map(x => `<div class="product-item trip-split-row" ><div><strong>${esc(x.title)}</strong><div class="text-dim trip-meta" >${esc(x.place || '')}</div></div><span class="tabular text-dim">${fmtDate(x.date)} ${esc(x.time || '')}</span></div>`).join('') || '<p class="text-dim">Monte a programação da viagem.</p>'}</div></div>
    </div>`
  };
}

/* ---------------- Inscrições ---------------- */
function regMatches(trip, r) {
  if (regFilter === 'Todas' && r.status === 'Cancelada') return false;
  if (!['Todas', 'Docs pendentes', 'Não enviados', 'Devendo', 'Pendências'].includes(regFilter) && r.status !== regFilter) return false;
  if (regFilter === 'Docs pendentes' && (r.status === 'Cancelada' || docStatus(trip, r) === 'Aprovado')) return false;
  if (regFilter === 'Não enviados' && !(r.status === 'Confirmada' && ['Não enviado', 'Pendência'].includes(r.committeeStatus))) return false;
  if (regFilter === 'Devendo' && !(r.status !== 'Cancelada' && r.status !== 'Lista de espera' && regDue(r) > 0)) return false;
  if (regFilter==='Pendências' && (r.status==='Cancelada'||(docStatus(trip,r)==='Aprovado' && !(r.status==='Confirmada' && ['Não enviado','Pendência'].includes(r.committeeStatus))))) return false;
  if(regDebtOnly && (r.status==='Cancelada'||r.status==='Lista de espera'||regDue(r)<=0))return false;
  const q = regSearch.trim().toLowerCase();
  return !q || [r.name, r.email, r.cpf, r.turma, r.code, r.whatsapp].some(v => String(v || '').toLowerCase().includes(q));
}
function regsCsv(trip, list, name) {
  downloadCsvRows(name, ['Código', 'Nome', 'CPF', 'RG', 'Nascimento', 'E-mail', 'WhatsApp', 'Turma', 'Gênero', 'Camiseta', 'Modalidades', 'Pacote', 'Adicionais', 'Valor', 'Pago', 'Status', 'Documentos', 'Comissão', 'Ônibus', 'Assento', 'Quarto', 'Contato de emergência', 'Saúde', 'Lote', 'Categoria', 'Day Use', 'Responsável', 'Facial', 'Crachá', 'Abatimento', 'Extra de ônibus'],
    list.map(r => [r.code, r.name, r.cpf, r.rg, r.birth, r.email, r.whatsapp, r.turma, r.gender, r.shirtSize, (r.modalities || []).join(', '), pkgOf(trip, r)?.name || '', (r.addons || []).map(id => trip.addons.find(a => a.id === id)?.name).filter(Boolean).join(', '), r.amount, regPaid(r), r.status, docStatus(trip, r), r.committeeStatus, trip.buses.find(b => b.id === r.busId)?.name || '', r.seat, trip.rooms.find(x => x.id === r.roomId)?.name || '', `${r.emergencyName || ''} ${r.emergencyPhone || ''}`.trim(), r.healthNotes, r.lot || '', r.category || '', r.isDayUse ? r.dayUseDate || 'Sim' : '', r.responsibleMember || '', r.facialOk ? 'Sim' : 'Não', r.badgeDelivered ? 'Sim' : 'Não', r.rebateType ? `${r.rebateType} ${r.rebateAmount}` : '', r.busExtraStatus ? `${r.busExtraAmount} ${r.busExtraStatus}` : '']));
}
function viewRegs(ctx, trip) {
  const { state, persist, toast, openModal, closeModal } = ctx;
  const all = trip.registrations || [];
  const list = all.filter(r => regMatches(trip, r)).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  regSel = new Set([...regSel].filter(id => list.some(r => r.id === id)));
  const cnt = (f) => { const keep = regFilter; regFilter = f; const n = all.filter(r => regMatches(trip, r)).length; regFilter = keep; return n; };
  const filters = ['Todas', 'Confirmada', 'Pendente', 'Pendências', 'Lista de espera', 'Cancelada'];
  return {
    html: `<div class="card trip-reg-card">
      <div class="trip-reg-header"><div><h2 class="card-title">Inscrições</h2><div class="card-subtitle">${list.length} de ${all.length} inscrições · ${regSel.size} selecionada(s)</div></div><button class="btn btn-primary btn-sm" id="rgAdd">+ Inscrição manual</button></div>
      <div class="trip-reg-toolbar"><input class="input" id="rgSearch" aria-label="Buscar inscrições" placeholder="Buscar nome, CPF, código…" value="${esc(regSearch)}"/><div class="trip-reg-exports"><button class="btn btn-secondary btn-sm" id="rgCsv">Exportar CSV</button><button class="btn btn-secondary btn-sm" id="rgPdf">Lista em PDF</button></div></div>
      ${filterChips(filters.map(f => ({ id: f, label: f === 'Todas' ? 'Ativas' : f === 'Confirmada' ? 'Confirmadas' : f === 'Pendente' ? 'Pendentes' : f === 'Cancelada' ? 'Canceladas' : f==='Pendências'?'Pendência doc/comissão':f==='Lista de espera'?'Espera':f, count: cnt(f) })), regFilter, 'data-rf')}
      <label class="trip-debt-filter"><input type="checkbox" id="rgDebt" ${regDebtOnly?"checked":""}/> Só com saldo a pagar</label>
      <div class="bulk-bar trip-bulk-bar" ${regSel.size?"":"hidden"}><strong>${regSel.size} selecionada(s)</strong><button class="btn btn-primary btn-sm" id="rgSend">Enviar à comissão</button><button class="btn btn-secondary btn-sm" id="rgCommOk">Marcar confirmado pela comissão</button><button class="btn btn-secondary btn-sm" id="rgRemind">Lembrar no WhatsApp</button><button class="btn btn-secondary btn-sm" id="rgSelCsv">CSV das selecionadas</button></div>
      ${list.length ? `<div class="trip-reg-select"><label><input type="checkbox" id="rgAll" ${regSel.size && regSel.size === list.length ? 'checked' : ''}/> Selecionar inscrições exibidas</label></div><div class="trip-reg-table-wrap"><table class="trip-reg-table"><colgroup><col class="reg-col-check"><col class="reg-col-person"><col class="reg-col-package"><col class="reg-col-pay"><col class="reg-col-doc"><col class="reg-col-committee"><col class="reg-col-bus"><col class="reg-col-status"></colgroup><thead><tr><th scope="col" aria-label="Seleção"></th><th>Inscrito</th><th>Pacote</th><th>Pagamento</th><th>Documentos</th><th>Comissão</th><th>Ônibus</th><th>Status</th></tr></thead><tbody>
        ${list.map(r => { const due = regDue(r); const bus = trip.buses.find(b => b.id === r.busId); return `<tr class="clickable" data-reg="${esc(r.id)}"><td data-stop="1" class="reg-check"><input type="checkbox" aria-label="Selecionar ${esc(r.name)}" data-sel="${esc(r.id)}" ${regSel.has(r.id) ? 'checked' : ''}/></td>
          <td class="reg-person"><button class="reg-person-button" data-stop="1" data-reg-open="${esc(r.id)}">${esc(r.name)}</button>${r.socio ? ' ' + badge('Sócio', 'success') : ''}<div class="text-dim trip-meta-small" >${esc(r.code)} • ${esc(r.turma || '—')}</div></td>
          <td class="reg-package" data-label="Pacote">${esc(pkgOf(trip, r)?.name || '—')}${r.addons?.length ? `<div class="text-dim trip-note-small" >+${r.addons.length} adicional(is)</div>` : ''}</td>
          <td class="tabular reg-pay" data-label="Pagamento"><strong>${fmtBRL(regPaid(r))}</strong><div class="trip-note-small ${due > 0 ? 'text-warning' : 'text-success'}">${due > 0 ? `falta ${fmtBRL(due)}` : 'quitado'}${r.installments > 1 ? ` • ${(r.payments || []).length}/${r.installments}x` : ''}</div></td>
          <td class="reg-doc" data-label="Documentos">${badge(docStatus(trip, r), DOC_KIND[docStatus(trip, r)])}</td><td class="reg-committee" data-label="Comissão">${badge(r.committeeStatus, COM_KIND[r.committeeStatus])}</td>
          <td class="reg-bus" data-label="Ônibus">${needsBus(trip, r) ? (bus ? `${esc(bus.name)}${r.seat ? ` • ${esc(r.seat)}` : ''}` : '<span class="text-warning">sem ônibus</span>') : '<span class="text-dim">—</span>'}</td><td class="reg-status" data-label="Status">${badge(r.status, STATUS_KIND[r.status])}</td></tr>`; }).join('')}
      </tbody></table></div>` : emptyState('', 'Nenhuma inscrição aqui', 'Divulgue a página pública da viagem ou adicione inscrições manualmente.')}
    </div>`,
    bind(root) {
      root.querySelectorAll('[data-rf]').forEach(b => b.addEventListener('click', () => { regFilter = b.dataset.rf; ctx.rerender(); }));
      bindLiveSearch(root.querySelector('#rgSearch'),v=>{regSearch=v;},ctx.rerender);
      root.querySelector('#rgDebt').onchange=e=>{regDebtOnly=e.target.checked;ctx.rerender();};
      root.querySelector('#rgCsv')?.addEventListener('click', () => regsCsv(trip, list, `inscricoes-${trip.slug || trip.id}.csv`));
      root.querySelector('#rgSelCsv')?.addEventListener('click', () => regsCsv(trip, list.filter(r => regSel.has(r.id)), `selecionadas-${trip.slug || trip.id}.csv`));
      root.querySelector('#rgPdf')?.addEventListener('click', () => printDocument(`Inscritos — ${trip.name}`, `<h1>${esc(trip.name)}</h1><p>${esc(tripDateLabel(trip))} • ${list.length} inscritos</p><table><thead><tr><th>#</th><th>Nome</th><th>CPF</th><th>Turma</th><th>Pacote</th><th>Status</th><th>Assento</th><th>Quarto</th></tr></thead><tbody>${list.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td>${esc(r.cpf || '')}</td><td>${esc(r.turma || '')}</td><td class="reg-package" data-label="Pacote">${esc(pkgOf(trip, r)?.name || '')}</td><td>${esc(r.status)}</td><td>${esc(r.seat || '')}</td><td>${esc(trip.rooms.find(x => x.id === r.roomId)?.name || '')}</td></tr>`).join('')}</tbody></table>`));
      root.querySelector('#rgAll')?.addEventListener('change', (e) => { regSel = e.target.checked ? new Set(list.map(r => r.id)) : new Set(); ctx.rerender(); });
      root.querySelectorAll('[data-sel]').forEach(c => c.addEventListener('change', () => { c.checked ? regSel.add(c.dataset.sel) : regSel.delete(c.dataset.sel); ctx.rerender(); }));
      root.querySelectorAll('tr[data-reg]').forEach(tr => tr.addEventListener('click', (e) => { if (e.target.closest('[data-stop]')) return; openRegDrawer(ctx, trip, trip.registrations.find(r => r.id === tr.dataset.reg)); }));
      root.querySelectorAll('[data-reg-open]').forEach(b=>b.onclick=()=>openRegDrawer(ctx,trip,trip.registrations.find(r=>r.id===b.dataset.regOpen)));
      root.querySelector('#rgAdd')?.addEventListener('click', () => manualRegModal(ctx, trip));
      const sel = () => trip.registrations.filter(r => regSel.has(r.id));
      root.querySelector('#rgSend')?.addEventListener('click', () => {
        const ok = sel().filter(r => r.status === 'Confirmada'); const skip = sel().length - ok.length;
        if (!ok.length) return toast('Só inscrições confirmadas podem ir para a comissão.', 'error');
        ok.forEach(r => { r.committeeStatus = 'Enviado'; logReg(r, 'Dados enviados à comissão organizadora', state.user.name); });
        regsCsv(trip, ok, `comissao-${trip.slug || trip.id}-${todayIso()}.csv`);
        const body = `Olá! Segue a lista de ${ok.length} atleta(s) da Atlética Metralha (Medicina UFMT) para ${trip.name}. A planilha está em anexo.`;
        if(persist()===false)return; regSel.clear(); ctx.rerender();
        openModal('Enviado à comissão', `<p>${ok.length} inscrição(ões) marcada(s) como <strong>Enviado</strong>${skip ? ` (${skip} ignorada(s) por não estarem confirmadas)` : ''}. A planilha no formato da comissão foi baixada.</p>${trip.organizerEmail ? `<p>Envie para <strong>${esc(trip.organizerEmail)}</strong> com o texto abaixo:</p>` : '<p>Envie para a comissão com o texto abaixo:</p>'}<textarea class="input" rows="3" readonly>${esc(body)}</textarea><div class="trip-modal-actions"><button class="btn btn-secondary" id="cpBody">Copiar texto</button>${trip.organizerEmail ? `<a class="btn btn-primary trip-plain-link"  href="mailto:${esc(trip.organizerEmail)}?subject=${encodeURIComponent('Inscrições Metralha — ' + trip.name)}&body=${encodeURIComponent(body)}">Abrir e-mail</a>` : ''}</div>`, (m) => m.querySelector('#cpBody').addEventListener('click', () => copyText(body, toast)));
      });
      root.querySelector('#rgCommOk')?.addEventListener('click', () => { sel().forEach(r => { r.committeeStatus = 'Confirmado pela comissão'; logReg(r, 'Comissão confirmou a inscrição', state.user.name); }); if(persist()===false)return; toast('Marcadas como confirmadas pela comissão.'); regSel.clear(); ctx.rerender(); });
      root.querySelector('#rgRemind')?.addEventListener('click', () => {
        const rows = sel().map(r => { const due = regDue(r); const ds = docStatus(trip, r); const parts = []; if (due > 0) parts.push(`falta pagar ${fmtBRL(due)}`); if (ds !== 'Aprovado') parts.push(ds === 'Recusado' ? 'um documento foi recusado e precisa ser reenviado' : 'faltam documentos'); const text = `Oi, ${r.name.split(' ')[0]}! Aqui é da Metralha sobre a sua inscrição na viagem ${trip.name} (${r.code}): ${parts.join(' e ') || 'está tudo certo, até lá!'}. Acesse ${siteUrl()}/?viagem=${trip.id} para resolver.`; return { r, text }; });
        openModal('Lembretes por WhatsApp', `<p class="text-dim">Cada botão abre o WhatsApp com a mensagem pronta para você enviar.</p><div class="stack-16">${rows.map(({ r, text }) => `<div class="product-item trip-split-row" ><div><strong>${esc(r.name)}</strong><div class="text-dim trip-meta" >${esc(text.slice(0, 90))}…</div></div>${r.whatsapp ? `<a class="btn btn-primary btn-sm trip-plain-link" target="_blank" rel="noopener"  href="${waLink(r.whatsapp, text)}">Abrir</a>` : '<span class="text-dim">sem WhatsApp</span>'}</div>`).join('')}</div>`);
      });
    }
  };
}

function regFormFields(trip, r = {}) {
  const pk = (trip.packages || []).filter(p => p.active !== false);
  return `<div class="form-grid">
    <div class="form-group"><label>Nome completo</label><input class="input" name="name" required value="${esc(r.name || '')}"/></div>
    <div class="form-group"><label>CPF</label><input class="input" name="cpf" value="${esc(formatCpf(r.cpf))}" inputmode="numeric" placeholder="000.000.000-00"/></div>
    <div class="form-group"><label>RG</label><input class="input" name="rg" value="${esc(r.rg || '')}"/></div>
    <div class="form-group"><label>Nascimento</label><input class="input" type="date" name="birth" value="${esc(r.birth || '')}"/></div>
    <div class="form-group"><label>E-mail</label><input class="input" type="email" name="email" value="${esc(r.email || '')}"/></div>
    <div class="form-group"><label>WhatsApp</label><input class="input" name="whatsapp" value="${esc(r.whatsapp || '')}"/></div>
    <div class="form-group"><label>Turma</label><input class="input" name="turma" value="${esc(r.turma || '')}" placeholder="ex.: Turma 64"/></div>
    <div class="form-group"><label>Gênero</label><select class="input" name="gender">${['', 'Feminino', 'Masculino', 'Outro'].map(g => `<option ${r.gender === g ? 'selected' : ''} value="${g}">${g || '—'}</option>`).join('')}</select></div>
    <div class="form-group"><label>Camiseta</label><select class="input" name="shirtSize"><option value="">—</option>${SHIRT_SIZES.map(z => `<option ${r.shirtSize === z ? 'selected' : ''}>${z}</option>`).join('')}</select></div>
    <div class="form-group"><label>Modalidades (separe por vírgula)</label><input class="input" name="modalities" value="${esc((r.modalities || []).join(', '))}"/></div>
    <div class="form-group"><label>Contato de emergência</label><input class="input" name="emergencyName" value="${esc(r.emergencyName || '')}"/></div>
    <div class="form-group"><label>Telefone de emergência</label><input class="input" name="emergencyPhone" value="${esc(r.emergencyPhone || '')}"/></div>
    <div class="form-group trip-full-field" ><label>Saúde (alergias, remédios, restrições)</label><input class="input" name="healthNotes" value="${esc(r.healthNotes || '')}"/></div>
    ${r.id ? '' : `${participationFields()}<div class="form-group"><label>Pacote</label><select class="input" name="packageId">${pk.map(p => `<option value="${p.id}">${esc(p.name)} — ${fmtBRL(p.price)}${pkgLeft(trip, p) === 0 ? ' (lotado: entra na espera)' : ''}</option>`).join('')}</select></div>
    <div class="form-group"><label>Já pagou (R$)</label><input class="input" name="paid" inputmode="decimal" placeholder="0,00"/></div>
    <div class="form-group"><label>Parcelas</label><select class="input" name="installments">${Array.from({ length: trip.maxInstallments || 1 }, (_, i) => `<option>${i + 1}</option>`).join('')}</select></div>
    <div class="form-group"><label>Conta que recebeu</label><select class="input" name="accountId"><option value="">Não lançar no financeiro</option>${'%ACC%'}</select></div>
    ${trip.addons?.length ? `<div class="form-group trip-full-field" ><label>Adicionais</label><div class="trip-action-wrap">${trip.addons.map(a => `<label class="opt-chip"><input type="checkbox" name="addons" value="${a.id}"/> ${esc(a.name)} (${fmtBRL(a.price)})</label>`).join('')}</div></div>` : ''}
    <div class="form-group trip-full-field" >${toggleRow('socio', 'É sócio da Metralha', 'Aplica o preço de sócio do pacote', false)}</div>`}
  </div>`;
}
function participationFields(r = {}) {
  const opt = (list, cur) => `<option value="">—</option>${list.map(x => `<option ${cur === x ? 'selected' : ''}>${x}</option>`).join('')}`;
  return `<div class="form-group"><label>Lote</label><select class="input" name="lot">${opt(REG_LOTS, r.lot)}</select></div>
    <div class="form-group"><label>Categoria</label><select class="input" name="category">${opt(REG_CATEGORIES, r.category)}</select></div>
    <label class="opt-chip trip-full-field"><input type="checkbox" name="isDayUse" ${r.isDayUse ? 'checked' : ''}/> Day Use (vai só um dia)</label>
    <div class="form-group"><label>Data do Day Use</label><input class="input" type="date" name="dayUseDate" value="${esc(r.dayUseDate || '')}"/></div>
    <div class="form-group"><label>Membro responsável</label><input class="input" name="responsibleMember" value="${esc(r.responsibleMember || '')}" placeholder="Quem convidou ou responde pela pessoa"/></div>`;
}
function readParticipation(fd) {
  const day = fd.get('isDayUse') === 'on';
  return { lot: String(fd.get('lot') || ''), category: String(fd.get('category') || ''), isDayUse: day, dayUseDate: day ? String(fd.get('dayUseDate') || '') : '', responsibleMember: String(fd.get('responsibleMember') || '').trim() };
}
function extrasForm(r) {
  return `<div class="single-column">${participationFields(r)}
    <label class="opt-chip"><input type="checkbox" name="facialOk" ${r.facialOk ? 'checked' : ''}/> Facial cadastrada</label>
    <label class="opt-chip"><input type="checkbox" name="badgeDelivered" ${r.badgeDelivered ? 'checked' : ''}/> Crachá / pulseira entregue</label>
    <div class="form-group"><label>Abatimento</label><select class="input" name="rebateType">${REBATE_TYPES.map(([v, l]) => `<option value="${v}" ${(r.rebateType || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="form-group"><label>Valor do abatimento (R$)</label><input class="input" name="rebateAmount" inputmode="decimal" value="${r.rebateAmount ? String(r.rebateAmount).replace('.', ',') : ''}" placeholder="0,00"/></div>
    <div class="form-group"><label>Taxa extra de ônibus (R$)</label><input class="input" name="busExtraAmount" inputmode="decimal" value="${r.busExtraAmount ? String(r.busExtraAmount).replace('.', ',') : ''}" placeholder="0,00"/></div>
    <div class="form-group"><label>Situação da taxa extra</label><select class="input" name="busExtraStatus">${[['', 'Sem taxa extra'], ['Pendente', 'Pendente (aparece em A receber)'], ['Pago', 'Já paga']].map(([v, l]) => `<option value="${v}" ${(r.busExtraStatus || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
  </div>`;
}
function readRegForm(fd) {
  const o = {}; ['name', 'cpf', 'rg', 'birth', 'email', 'whatsapp', 'turma', 'gender', 'shirtSize', 'emergencyName', 'emergencyPhone', 'healthNotes'].forEach(k => o[k] = String(fd.get(k) || '').trim());
  o.modalities = String(fd.get('modalities') || '').split(',').map(x => x.trim()).filter(Boolean); return o;
}
function manualRegModal(ctx, trip) {
  const { state, persist, toast, openModal, closeModal } = ctx;
  const acc = (state.accounts || []).map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('');
  openModal('Nova inscrição', `<form id="mrForm">${regFormFields(trip).replace('%ACC%', acc)}<div class="trip-form-actions"><button type="button" class="btn btn-secondary" id="mrCancel">Cancelar</button><button class="btn btn-primary">Salvar inscrição</button></div></form>`, (m) => {
    m.querySelector('#mrCancel').addEventListener('click', closeModal);
    m.querySelector('#mrForm').addEventListener('submit', (e) => {
      e.preventDefault(); const fd = new FormData(e.target);
      let r; try { r = buildRegistration(trip, { ...readRegForm(fd), ...readParticipation(fd), packageId: fd.get('packageId'), addons: fd.getAll('addons'), installments: fd.get('installments') }, { isSocio: fd.get('socio') === 'on', channel: 'Manual' }); } catch(err){return toast(err.message,'error');}
      const paid = money(fd.get('paid'));
      if(paid>regDue(r) || paid<0 || paid>0 && r.status==='Lista de espera') return toast('Valor incompatível com o saldo ou lista de espera.','error');
      logReg(r, `Inscrição manual criada${r.status === 'Lista de espera' ? ' (pacote lotado: lista de espera)' : ''}`, state.user.name);
      if (paid > 0 && r.status !== 'Lista de espera') { addPayment(r, { amount: paid, method: 'Manual' }); logReg(r, `Pagamento de ${fmtBRL(paid)} registrado`, state.user.name); if (fd.get('accountId')) postTx(state, { desc: `Viagem ${trip.name} — ${r.name}`, category: 'Viagens', accountId: fd.get('accountId'), amount: paid, kind: 'in', origin: `trip:${trip.id}` }); }
      trip.registrations.push(r); if(persist()===false)return; closeModal(); toast(r.status === 'Lista de espera' ? 'Pacote lotado: inscrição entrou na lista de espera.' : 'Inscrição criada.'); ctx.rerender();
    });
  }, true);
}

export function openRegDrawer(ctx, trip, r) {
  const { state, persist, toast, openModal, closeModal } = ctx;
  const save = (msg) => { if(persist()===false)return; if (msg) toast(msg); closeDrawer(); ctx.rerender(); openRegDrawer(ctx, trip, r); };
  const pkg = pkgOf(trip, r); const due = regDue(r);
  const docs = trip.requiredDocs || [];
  const html = `<div class="drawer-head"><div class="trip-detail-row"><div class="avatar">${esc((r.name || '?').split(' ').map(w => w[0]).slice(0, 2).join(''))}</div><div><strong class="trip-text-large">${esc(r.name)}</strong><div class="text-dim trip-meta" >${esc(r.code)} • ${esc(r.turma || 'sem turma')} • via ${esc(r.channel || 'Site')}</div></div></div><button class="btn btn-ghost btn-sm" id="drClose">Fechar</button></div>
  <div class="drawer-body trip-gap-16" >
    <div class="trip-compact-actions">${badge(r.status, STATUS_KIND[r.status])}${badge('Docs: ' + docStatus(trip, r), DOC_KIND[docStatus(trip, r)])}${badge('Comissão: ' + r.committeeStatus, COM_KIND[r.committeeStatus])}${r.socio ? badge('Sócio', 'success') : ''}</div>
    ${cpfDuplicate(trip, r.cpf, r.id) && r.status !== 'Cancelada' ? `<div class="fin-notice">CPF repetido: também está na inscrição de ${esc(cpfDuplicate(trip, r.cpf, r.id).name)} (${esc(cpfDuplicate(trip, r.cpf, r.id).code)}).</div>` : ''}
    <div class="card trip-panel-padding" ><div class="trip-summary-row"><div><strong>${esc(pkg?.name || 'Sem pacote')}</strong>${(r.addons || []).length ? `<div class="text-dim trip-meta" >+ ${r.addons.map(id => esc(trip.addons.find(a => a.id === id)?.name || '')).join(', ')}</div>` : ''}</div><strong class="tabular">${fmtBRL(r.amount)}</strong></div>
      <progress class="trip-progress trip-pay-progress" max="100" value="${pct(regPaid(r), regTotal(r) || 1)}" aria-label="Progresso"></progress>
      <div class="trip-payment-summary"><span>Pago ${fmtBRL(regPaid(r))}${r.installments > 1 ? ` • ${(r.payments || []).length} de ${r.installments} parcelas` : ''}</span><span class="${due > 0 ? 'text-warning' : 'text-success'}">${due > 0 ? `Falta ${fmtBRL(due)}` : 'Quitado'}</span></div>
      ${(r.payments || []).length ? `<div  class="stack-16 trip-drawer-caption">${r.payments.map(p => `<div class="trip-summary-row"><span>${fmtDate(p.date)} • ${esc(p.method)}${p.note ? ` • ${esc(p.note)}` : ''}</span><span class="tabular">${fmtBRL(p.amount)} <button class="btn btn-ghost btn-sm" data-delpay="${p.id}" title="Estornar">Estornar</button></span></div>`).join('')}</div>` : ''}
      ${due > 0 && r.status !== 'Cancelada' ? `<button class="btn btn-primary btn-sm trip-full-action" id="drPay" >Registrar pagamento</button>` : ''}</div>
    <div class="card trip-detail-panel"><div class="trip-qr-header"><div class="card-title">Participação e extras</div><button class="btn btn-ghost btn-sm" id="drPart">Editar</button></div>
      <div class="kv-grid">${[['Lote', r.lot], ['Categoria', r.category], ['Day Use', r.isDayUse ? (r.dayUseDate ? fmtDate(r.dayUseDate) : 'Sim') : 'Não'], ['Responsável', r.responsibleMember], ['Facial', r.facialOk ? 'Cadastrada' : 'Pendente'], ['Crachá', r.badgeDelivered ? 'Entregue' : 'Pendente'], ['Abatimento', r.rebateType ? `${r.rebateType} de ${fmtBRL(r.rebateAmount || 0)}` : ''], ['Extra de ônibus', r.busExtraStatus ? `${fmtBRL(r.busExtraAmount || 0)} (${r.busExtraStatus.toLowerCase()})` : ''], ['Taxas estimadas', (r.payments || []).some(p => p.fee) ? fmtBRL(sum(r.payments, p => Number(p.fee || 0))) : '']].map(([k, v]) => `<div><span class="text-dim">${k}</span><div>${esc(v || '—')}</div></div>`).join('')}</div></div>
    <div><div class="card-title trip-space-bottom-8" >Documentos</div><div class="stack-16">${docs.map(d => { const f = r.docs?.[d.id]; return `<div class="product-item trip-split-gap" ><div><strong class="trip-body-text">${esc(d.label)}</strong>${d.required ? '' : ' <span class="text-dim">(opcional)</span>'}<div class="text-dim trip-meta-small" >${f ? `${esc(f.name)}${f.reason ? ` • recusado: ${esc(f.reason)}` : ''}` : 'não enviado'}</div></div><div class="trip-inline-controls">${f ? `${badge(f.status, DOC_KIND[f.status])}${f.data ? `<button class="btn btn-ghost btn-sm" data-viewdoc="${d.id}">Ver</button>` : ''}${f.status !== 'Aprovado' ? `<button class="btn btn-secondary btn-sm" data-okdoc="${d.id}">Aprovar</button>` : ''}${f.status !== 'Recusado' ? `<button class="btn btn-ghost btn-sm" data-nodoc="${d.id}">Recusar</button>` : ''}` : ''}<label class="btn btn-ghost btn-sm trip-clickable" >Anexar<input type="file" hidden accept="image/*,application/pdf" data-updoc="${d.id}"/></label></div></div>`; }).join('') || '<span class="text-dim">Nenhum documento exigido.</span>'}</div></div>
    <div class="grid-2 trip-gap-10" >
      <div class="form-group"><label>Status</label><select class="input" id="drStatus">${['Pendente', 'Confirmada', 'Lista de espera', 'Cancelada'].map(s => `<option ${r.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      <div class="form-group"><label>Comissão</label><select class="input" id="drComm">${COMMITTEE.map(s => `<option ${r.committeeStatus === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      <div class="form-group"><label>Pacote</label><select class="input" id="drPkg">${trip.packages.map(p => `<option value="${p.id}" ${p.id === r.packageId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
      ${needsBus(trip, r) ? `<div class="form-group"><label>Ônibus e assento</label><div class="trip-action-group"><select class="input" id="drBus"><option value="">—</option>${trip.buses.map(b => `<option value="${b.id}" ${b.id === r.busId ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select><input class="input trip-narrow-field" id="drSeat"  value="${esc(r.seat || '')}" placeholder="nº"/></div></div>` : ''}
      ${needsRoom(trip, r) ? `<div class="form-group"><label>Quarto</label><select class="input" id="drRoom"><option value="">—</option>${trip.rooms.map(x => `<option value="${x.id}" ${x.id === r.roomId ? 'selected' : ''}>${esc(x.name)} (${activeRegs(trip).filter(y => y.roomId === x.id).length}/${x.capacity})</option>`).join('')}</select></div>` : ''}
    </div>
    ${r.proofLinks?.length ? `<div class="card trip-detail-panel"><div class="card-title">Comprovantes da planilha</div><div class="trip-action-group">${proofLinks(r.proofLinks)}</div></div>` : ''}
    <div class="card trip-detail-panel" ><div class="trip-qr-header"><div class="card-title">Dados do inscrito</div><button class="btn btn-ghost btn-sm" id="drEdit">Editar</button></div>
      <div class="kv-grid">${[['CPF', formatCpf(r.cpf)], ['RG', r.rg], ['Nascimento', fmtDate(r.birth)], ['E-mail', r.email], ['WhatsApp', r.whatsapp], ['Gênero', r.gender], ['Camiseta', r.shirtSize], ['Modalidades', (r.modalities || []).join(', ')], ['Emergência', `${r.emergencyName || ''} ${r.emergencyPhone || ''}`], ['Saúde', r.healthNotes]].map(([k, v]) => `<div><span class="text-dim">${k}</span><div>${esc(v || '—')}</div></div>`).join('')}</div></div>
    <div class="trip-detail-row"><div class="trip-qr-surface">${renderQrSvg(r.code, 84)}</div><div class="text-dim trip-meta" >QR do embarque e da portaria do alojamento. Check-in: ida ${r.checkin?.go ? ' ' + fmtDate(r.checkin.go, true) : '—'} • volta ${r.checkin?.back ? ' ' + fmtDate(r.checkin.back, true) : '—'}</div></div>
    <div class="trip-compact-actions">${r.whatsapp ? `<a class="btn btn-secondary btn-sm trip-plain-link"  target="_blank" rel="noopener" href="${waLink(r.whatsapp, `Oi, ${(r.name || '').split(' ')[0]}! Aqui é da Metralha sobre sua inscrição na viagem ${trip.name} (${r.code}).`)}">WhatsApp</a>` : ''}${r.status === 'Lista de espera' ? '<button class="btn btn-primary btn-sm" id="drPromote">Liberar vaga</button>' : ''}${r.status !== 'Cancelada' ? '<button class="btn btn-danger btn-sm" id="drCancel">Cancelar inscrição</button>' : ''}</div>
    <div><div class="card-title trip-space-bottom-6" >Histórico</div><div class="stack-16 trip-meta" >${(r.history || []).map(h => `<div><span class="text-dim">${fmtDate(h.at, true)}</span> • ${esc(h.text)}${h.by ? ` <span class="text-dim">(${esc(h.by)})</span>` : ''}</div>`).join('') || '<span class="text-dim">Sem registros.</span>'}</div></div>
  </div>`;
  openDrawer(html, (d) => {
    d.querySelector('#drClose').addEventListener('click', closeDrawer);
    const by = state.user.name;
    d.querySelector('#drPart').addEventListener('click', () => { closeDrawer(); openModal('Participação e extras', `<form id="ptForm">${extrasForm(r)}<div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (m) => m.querySelector('#ptForm').addEventListener('submit', (e) => {
      e.preventDefault(); const fd = new FormData(e.target);
      const rebateType = String(fd.get('rebateType') || ''), rebateAmount = rebateType ? money(fd.get('rebateAmount')) : 0;
      const busExtraStatus = String(fd.get('busExtraStatus') || ''), busExtraAmount = busExtraStatus ? money(fd.get('busExtraAmount')) : 0;
      if (rebateType && !(rebateAmount > 0)) return toast('Informe o valor do abatimento.', 'error');
      if (busExtraStatus && !(busExtraAmount > 0)) return toast('Informe o valor da taxa extra.', 'error');
      const amount = Math.round((Number(r.amount || 0) + rebateOff(r) - rebateOff({ rebateType, rebateAmount })) * 100) / 100;
      if (amount < 0 || amount - Number(r.restitution?.abatimentoApplied || 0) < regPaid(r)) return toast('O desconto deixa o valor abaixo do que já foi pago.', 'error');
      if (r.busExtraStatus === 'Pago' && r.charges?.extra?.paidAt && (busExtraStatus !== 'Pago' || busExtraAmount !== Number(r.busExtraAmount))) return toast('A taxa extra já foi baixada no financeiro. Estorne o lançamento antes de mudar.', 'error');
      if (r.charges?.extra?.partials?.length && busExtraAmount < sum(r.charges.extra.partials, p => Number(p.amount || 0))) return toast('A taxa extra já tem pagamento parcial maior que esse valor.', 'error');
      Object.assign(r, readParticipation(fd), { facialOk: fd.get('facialOk') === 'on', badgeDelivered: fd.get('badgeDelivered') === 'on', rebateType, rebateAmount, busExtraStatus, busExtraAmount, amount });
      if (r.status === 'Pendente' && regDue(r) <= 0) r.status = 'Confirmada';
      logReg(r, 'Participação e extras atualizados', by); if (persist() === false) return; closeModal(); toast('Dados salvos.'); ctx.rerender(); openRegDrawer(ctx, trip, r);
    }), true); });
    d.querySelector('#drStatus').addEventListener('change', (e) => { const old = r.status, next=e.target.value; if(next==='Confirmada' && regDue(r)>0 || ['Lista de espera','Cancelada'].includes(old) && !['Lista de espera','Cancelada'].includes(next) && (!pkgOf(trip,r) || pkgLeft(trip,pkgOf(trip,r))<=0)){e.target.value=old;return toast('Verifique pagamento e disponibilidade de vaga.','error');} r.status = next; logReg(r, `Status: ${old} → ${r.status}`, by); if (r.status === 'Cancelada') { r.busId = ''; r.seat = ''; r.roomId = ''; } save('Status atualizado.'); });
    d.querySelector('#drComm').addEventListener('change', (e) => { r.committeeStatus = e.target.value; logReg(r, `Comissão: ${r.committeeStatus}`, by); save('Atualizado.'); });
    d.querySelector('#drPkg').addEventListener('change', (e) => { const p = trip.packages.find(x => x.id === e.target.value); if(!p || p.active===false || p.id!==r.packageId && pkgLeft(trip,p)<=0 && r.status!=='Lista de espera'){e.target.value=r.packageId;return toast('Pacote indisponível.','error');} const newAmount = Math.round(((r.socio && p.socioPrice ? Number(p.socioPrice) : Number(p.price)) + addonPrice(trip, r.addons) - rebateOff(r)) * 100) / 100; if(newAmount<regPaid(r)){e.target.value=r.packageId;return toast('Valor abaixo do que já foi pago.','error');} r.packageId=p.id;r.amount=newAmount; if (!p.includesBus) { r.busId = ''; r.seat = ''; } if (!p.includesLodging) r.roomId = ''; logReg(r, `Pacote trocado para ${p.name} (${fmtBRL(r.amount)})`, by); save('Pacote trocado e valor recalculado.'); });
    const bus = d.querySelector('#drBus'), seat = d.querySelector('#drSeat');
    const saveSeat = () => { const s = seat.value.trim(); const b = trip.buses.find(x => x.id === bus.value); if (s && b && (Number(s) < 1 || Number(s) > Number(b.seats))) return toast(`Esse ônibus tem assentos de 1 a ${b.seats}.`, 'error'); if (s && activeRegs(trip).some(x => x !== r && x.busId === bus.value && String(x.seat) === s)) return toast('Esse assento já está ocupado.', 'error'); r.busId = bus.value; r.seat = bus.value ? s : ''; logReg(r, `Assento: ${b?.name || '—'} ${r.seat}`, by); save('Assento salvo.'); };
    bus?.addEventListener('change', saveSeat); seat?.addEventListener('change', saveSeat);
    d.querySelector('#drRoom')?.addEventListener('change', (e) => { const room = trip.rooms.find(x => x.id === e.target.value); if (room && activeRegs(trip).filter(x => x.roomId === room.id && x !== r).length >= room.capacity) return toast('Quarto cheio.', 'error'); r.roomId = e.target.value; logReg(r, `Quarto: ${room?.name || '—'}`, by); save('Quarto salvo.'); });
    d.querySelectorAll('[data-delpay]').forEach(b => b.addEventListener('click', () => { const p = r.payments.find(x => x.id === b.dataset.delpay); r.payments = r.payments.filter(x => x !== p); logReg(r, `Pagamento de ${fmtBRL(p.amount)} estornado`, by); save('Pagamento removido.'); }));
    d.querySelector('#drPay')?.addEventListener('click', () => {
      closeDrawer();
      const acc = (state.accounts || []).map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('');
      const parcela = r.installments > 1 ? Math.min(regDue(r), Math.round(r.amount / r.installments * 100) / 100) : regDue(r);
      openModal('Registrar pagamento', `<form id="pyForm"><div class="form-grid"><div class="form-group"><label>Valor</label><input class="input" name="amount" value="${parcela.toFixed(2).replace('.', ',')}"/></div><div class="form-group"><label>Forma</label><select class="input" name="method">${['Pix', 'Cartão', 'Dinheiro', 'Transferência'].map(x => `<option>${x}</option>`).join('')}</select></div><div class="form-group"><label>Data</label><input class="input" type="date" name="date" value="${todayIso()}"/></div><div class="form-group"><label>Lançar na conta</label><select class="input" name="accountId"><option value="">Não lançar</option>${acc}</select></div><div class="form-group trip-full-field" ><label>Observação</label><input class="input" name="note"/></div></div><div class="trip-dialog-actions"><button class="btn btn-primary">Registrar</button></div></form>`, (m) => m.querySelector('#pyForm').addEventListener('submit', (e) => {
        e.preventDefault(); const fd = new FormData(e.target); const v = money(fd.get('amount')); if (!(v > 0)) return toast('Informe o valor.', 'error');
        const was = r.status; try { addPayment(r, { amount: v, method: fd.get('method'), date: fd.get('date'), note: fd.get('note') }); const fee = paymentFee(pkgOf(trip, r), fd.get('method'), v); if (fee) r.payments.at(-1).fee = fee; } catch(err){return toast(err.message,'error');} logReg(r, `Pagamento de ${fmtBRL(v)} (${fd.get('method')})${was !== r.status ? ' • inscrição confirmada' : ''}`, by);
        if (fd.get('accountId')) postTx(state, { date: fd.get('date'), desc: `Viagem ${trip.name} — ${r.name}`, category: 'Viagens', accountId: fd.get('accountId'), amount: v, kind: 'in', origin: `trip:${trip.id}` });
        if(persist()===false)return; closeModal(); toast(regDue(r) <= 0 ? 'Quitado! Inscrição confirmada.' : 'Pagamento registrado.'); ctx.rerender(); openRegDrawer(ctx, trip, r);
      }));
    });
    d.querySelectorAll('[data-okdoc]').forEach(b => b.addEventListener('click', () => { const f = r.docs[b.dataset.okdoc]; f.status = 'Aprovado'; f.reason = ''; logReg(r, `Documento aprovado: ${docs.find(x => x.id === b.dataset.okdoc)?.label}`, by); save('Documento aprovado.'); }));
    d.querySelectorAll('[data-nodoc]').forEach(b => b.addEventListener('click', () => { closeDrawer(); refuseDocModal(ctx, trip, r, b.dataset.nodoc, () => openRegDrawer(ctx, trip, r)); }));
    d.querySelectorAll('[data-viewdoc]').forEach(b => b.addEventListener('click', () => { const f = r.docs[b.dataset.viewdoc]; closeDrawer(); openModal(esc(f.name), f.data.startsWith('data:image') ? `<img src="${f.data}" class="trip-proof-image"/>` : `<p><a href="${f.data}" download="${esc(f.name)}">Baixar arquivo</a></p>`, null, true); }));
    d.querySelectorAll('[data-updoc]').forEach(inp => inp.addEventListener('change', async () => { const file = inp.files[0]; if (!file) return; const data = file.type.startsWith('image/') ? await compressImage(file, 1400, 0.8) : await readFileAsDataUrl(file); r.docs[inp.dataset.updoc] = { name: file.name, data, status: 'Aprovado', at: new Date().toISOString() }; logReg(r, `Documento anexado pela diretoria: ${file.name}`, by); save('Documento anexado e aprovado.'); }));
    d.querySelector('#drEdit').addEventListener('click', () => { closeDrawer(); openModal('Editar dados', `<form id="edForm">${regFormFields(trip, r)}<div class="trip-modal-footer"><button class="btn btn-primary">Salvar</button></div></form>`, (m) => m.querySelector('#edForm').addEventListener('submit', (e) => { e.preventDefault(); const data = readRegForm(new FormData(e.target)); const cpf = cpfDigits(data.cpf); if (cpf !== cpfDigits(r.cpf)) { if (cpf && cpf.length !== 11) return toast('CPF precisa ter 11 dígitos.', 'error'); const other = cpfDuplicate(trip, cpf, r.id); if (other) return toast(`CPF já usado por ${other.name} (${other.code}).`, 'error'); data.cpf = cpf; } else data.cpf = r.cpf; Object.assign(r, data); logReg(r, 'Dados editados', by); if(persist()===false)return; closeModal(); toast('Dados salvos.'); ctx.rerender(); openRegDrawer(ctx, trip, r); }), true); });
    d.querySelector('#drPromote')?.addEventListener('click', () => { if(!pkgOf(trip,r)||pkgLeft(trip,pkgOf(trip,r))<=0) return toast('Ainda não há vaga.','error'); r.status = 'Pendente'; logReg(r, 'Saiu da lista de espera: vaga liberada', by); save('Vaga liberada! Avise a pessoa para pagar.'); });
    d.querySelector('#drCancel')?.addEventListener('click', () => { closeDrawer(); confirmDialog(openModal, closeModal, 'Cancelar inscrição?', `A inscrição de ${esc(r.name)} será cancelada e o assento e o quarto ficam livres. ${regPaid(r) ? `Ela já pagou ${fmtBRL(regPaid(r))}: faça o reembolso em Financeiro › Reembolsos se for o caso.` : ''}`, () => {
      r.status = 'Cancelada'; r.busId = ''; r.seat = ''; r.roomId = ''; logReg(r, 'Inscrição cancelada', by);
      const next = (trip.registrations || []).filter(x => x.status === 'Lista de espera' && x.packageId === r.packageId).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''))[0];
      const promoted=next && pkgOf(trip,next) && pkgLeft(trip,pkgOf(trip,next))>0; if (promoted) { next.status = 'Pendente'; logReg(next, 'Vaga liberada automaticamente (cancelamento)', by); }
      if(persist()===false)return; toast(promoted ? `Cancelada. ${next.name} saiu da lista de espera.` : 'Inscrição cancelada.'); ctx.rerender();
    }, 'Cancelar inscrição'); });
  }, 520);
}
function refuseDocModal(ctx, trip, r, docId, after) {
  const { persist, toast, openModal, closeModal, state } = ctx;
  const reasons = ['Imagem ilegível', 'Documento vencido', 'Documento errado', 'Matrícula de outro semestre', 'Falta o verso'];
  openModal('Recusar documento', `<form id="rfForm"><div class="trip-toolbar-wrap">${reasons.map(x => `<button type="button" class="btn btn-secondary btn-sm" data-rs="${x}">${x}</button>`).join('')}</div><input class="input" name="reason" placeholder="Motivo (a pessoa vê na página da viagem)" required/><div class="trip-modal-footer"><button class="btn btn-danger">Recusar</button></div></form>`, (m) => {
    m.querySelectorAll('[data-rs]').forEach(b => b.addEventListener('click', () => { m.querySelector('[name=reason]').value = b.dataset.rs; }));
    m.querySelector('#rfForm').addEventListener('submit', (e) => { e.preventDefault(); const reason = new FormData(e.target).get('reason'); const f = r.docs[docId]; f.status = 'Recusado'; f.reason = reason; logReg(r, `Documento recusado: ${reason}`, state.user.name); if(persist()===false)return; closeModal(); toast('Documento recusado. A pessoa pode reenviar pela página da viagem.'); ctx.rerender(); after?.(); });
  });
}

/* ---------------- Documentos ---------------- */
function viewDocs(ctx, trip) {
  const { persist, toast, state } = ctx;
  const regs = activeRegs(trip).filter(r => r.status !== 'Lista de espera');
  const docs = trip.requiredDocs || [];
  const queue = []; regs.forEach(r => docs.forEach(d => { const f = r.docs?.[d.id]; if (f && f.status === 'Em análise') queue.push({ r, d, f }); }));
  const missing = regs.filter(r => docStatus(trip, r) === 'Faltando' || docStatus(trip, r) === 'Recusado');
  return {
    html: `<div class="grid-4 trip-section-gap" >${kpi('Para conferir', queue.length, 'arquivos enviados aguardando', queue.length ? 'warning' : '')}${kpi('Faltando ou recusados', missing.length, 'inscritos', missing.length ? 'danger' : '')}${kpi('Tudo aprovado', regs.filter(r => docStatus(trip, r) === 'Aprovado').length, `de ${regs.length} inscritos`, 'success')}${kpi('Prazo', trip.docsDeadline ? fmtDate(trip.docsDeadline) : 'Sem prazo', 'para enviar documentos')}</div>
    <div class="card trip-section-gap" ><div class="card-header"><div><div class="card-title">Fila de conferência</div><div class="card-subtitle">Aprove ou recuse cada arquivo. Quem tiver documento recusado vê o motivo e reenvia pela página da viagem.</div></div>${queue.length ? '<button class="btn btn-secondary btn-sm" id="dqAll">Aprovar todos</button>' : ''}</div>
      ${queue.length ? `<div class="doc-grid">${queue.map(({ r, d, f }, i) => `<div class="doc-card"><div class="doc-prev">${f.data?.startsWith('data:image') ? `<img src="${f.data}" alt=""/>` : `<span>Arquivo</span>`}</div><strong class="trip-body-text">${esc(r.name)}</strong><div class="text-dim trip-meta-small" >${esc(d.label)} • ${esc(f.name)}</div><div class="trip-doc-actions">${f.data?`<button class="btn btn-secondary btn-sm" data-qview="${i}">Ver arquivo</button>`:''}<button class="btn btn-primary btn-sm trip-grow" data-qok="${i}">Aprovar</button><button class="btn btn-secondary btn-sm" data-qno="${i}">Recusar</button></div></div>`).join('')}</div>` : emptyState('', 'Nada para conferir', 'Todos os documentos enviados já foram analisados.')}</div>
    <div class="card"><div class="card-header"><div class="card-title">Quem ainda precisa enviar</div>${missing.some(r => r.whatsapp) ? '<button class="btn btn-secondary btn-sm" id="dqRemind">Cobrar todos no WhatsApp</button>' : ''}</div>
      ${missing.length ? `<div class="trip-doc-list">${missing.map(r=>`<article class="trip-doc-row"><div><strong>${esc(r.name)}</strong><div class="trip-meta">${esc(r.turma||'')}</div></div><div class="trip-doc-statuses">${docs.map(d=>{const f=r.docs?.[d.id];return `<div><span class="trip-meta">${esc(d.label)}</span>${f?badge(f.status,DOC_KIND[f.status]):badge(d.required?'Faltando':'Opcional','neutral')}</div>`;}).join('')}</div>${r.whatsapp?`<a class="btn btn-secondary btn-sm trip-plain-link" target="_blank" rel="noopener" href="${waLink(r.whatsapp,`Oi, ${r.name.split(' ')[0]}! Faltam documentos da sua inscrição na viagem ${trip.name}. Envie por aqui: ${siteUrl()}/?viagem=${trip.id}`)}">Cobrar</a>`:''}</article>`).join('')}</div>` : '<p class="text-dim">Ninguém com pendência. </p>'}</div>`,
    bind(root) {
      root.querySelectorAll('[data-qview]').forEach(b=>b.onclick=()=>{const {f}=queue[b.dataset.qview];ctx.openModal(esc(f.name),f.data.startsWith('data:image')?`<img src="${esc(f.data)}" class="trip-proof-image" alt="Documento enviado"/>`:`<p><a href="${esc(f.data)}" download="${esc(f.name)}">Baixar arquivo</a></p>`,null,true);});
      root.querySelectorAll('[data-qok]').forEach(b => b.addEventListener('click', () => { const { r, d, f } = queue[b.dataset.qok]; f.status = 'Aprovado'; logReg(r, `Documento aprovado: ${d.label}`, state.user.name); if(persist()===false)return; toast('Aprovado.'); ctx.rerender(); }));
      root.querySelectorAll('[data-qno]').forEach(b => b.addEventListener('click', () => { const { r, d } = queue[b.dataset.qno]; refuseDocModal(ctx, trip, r, d.id); }));
      root.querySelector('#dqAll')?.addEventListener('click', () => { queue.forEach(({ r, d, f }) => { f.status = 'Aprovado'; logReg(r, `Documento aprovado: ${d.label}`, state.user.name); }); if(persist()===false)return; toast(`${queue.length} documentos aprovados.`); ctx.rerender(); });
      root.querySelector('#dqRemind')?.addEventListener('click', () => { regSel = new Set(missing.map(r => r.id)); regFilter = 'Pendências'; regDebtOnly=false; regSearch=''; ctx.navigate('viagens', 'inscricoes'); setTimeout(() => document.getElementById('rgRemind')?.click(), 50); });
    }
  };
}

/* ---------------- Ônibus ---------------- */
function seatMap(trip, bus, onlyView = false) {
  const occ = {}; activeRegs(trip).filter(r => r.busId === bus.id && r.seat).forEach(r => occ[String(r.seat)] = r);
  const perRow = bus.layout === '2+1' ? 3 : 4; const rows = Math.ceil(Number(bus.seats || 0) / perRow);
  let html = '<div class="bus-map"><div class="bus-front"> Frente • motorista</div>';
  let n = 1;
  for (let i = 0; i < rows; i++) {
    html += '<div class="bus-row">';
    for (let c = 0; c < perRow; c++) {
      if (c === 2) html += '<div class="bus-aisle"></div>';
      if (n > Number(bus.seats)) { html += '<div class="bus-seat empty"></div>'; continue; }
      const r = occ[String(n)];
      const chk = r && (checkDir === 'go' ? r.checkin?.go : r.checkin?.back);
      html += `<button type="button" class="bus-seat ${r ? 'taken' : ''} ${chk ? 'checked' : ''}" ${onlyView ? 'disabled' : ''} data-seat="${n}" title="${r ? esc(r.name) : 'Livre'}"><span>${n}</span>${r ? `<small>${esc(r.name.split(' ')[0])}</small>` : ''}</button>`;
      n++;
    }
    html += '</div>';
  }
  return html + '</div>';
}
function viewBus(ctx, trip) {
  const { state, persist, toast, openModal, closeModal } = ctx;
  const buses = trip.buses || [];
  const bus = buses.find(b => b.id === busSel) || buses[0];
  const s = tripStats(trip);
  const need = activeRegs(trip).filter(r => r.status !== 'Lista de espera' && needsBus(trip, r));
  const noSeat = need.filter(r => !r.busId || !r.seat);
  const pax = bus ? need.filter(r => r.busId === bus.id).sort((a, b) => Number(a.seat || 999) - Number(b.seat || 999)) : [];
  const q = checkSearch.trim().toLowerCase();
  const chkList = need.filter(r => !q || [r.name, r.code, r.cpf].some(v => String(v || '').toLowerCase().includes(q)));
  const key = checkDir;
  return {
    html: `<div class="grid-4 trip-section-gap" >${kpi('Passageiros', s.busNeed, 'inscritos com ônibus')}${kpi('Assentos', s.seats, `${buses.length} ônibus`, s.seats < s.busNeed ? 'danger' : '')}${kpi('Sem assento', noSeat.length, 'aguardando distribuição', noSeat.length ? 'warning' : 'success')}${kpi('Embarcados', `${key === 'go' ? s.checkGo : s.checkBack}/${s.busNeed}`, key === 'go' ? 'na ida' : 'na volta')}</div>
    <nav class="trip-subnav trip-bus-tabs" aria-label="Ônibus">${[['mapa', 'Mapa'], ['embarque', 'Embarque'], ['frota', 'Frota']].map(([id,l])=>`<button class="trip-tab ${busMode===id?'active':''}" aria-pressed="${busMode===id}" data-bm="${id}">${l}</button>`).join('')}</nav>
    ${busMode === 'frota' ? `<div class="card"><div class="card-header"><div class="card-title">Ônibus</div><button class="btn btn-primary btn-sm" id="bsAdd">+ Novo ônibus</button></div>${buses.length ? `<div class="trip-fleet-list">${buses.map(b=>`<article class="trip-fleet-row"><div><strong>${esc(b.name)}</strong><div class="trip-meta">${b.seats} lugares • ${esc(b.layout||'2+2')}${b.company?' • '+esc(b.company):''}${b.plate?' • '+esc(b.plate):''}</div><div class="trip-meta">${esc(b.driver||'Motorista a definir')}${b.phone?' • '+esc(b.phone):''}</div></div><div>${progressMini(need.filter(r=>r.busId===b.id).length,b.seats)}</div><div class="trip-secondary-actions"><button class="trip-text-action" data-bsed="${b.id}">Editar</button><button class="trip-text-action trip-danger-action" data-bsdel="${b.id}">Excluir</button></div></article>`).join('')}</div>` : emptyState('', 'Nenhum ônibus', 'Cadastre o ônibus contratado para montar o mapa de assentos.')}</div>`
    : busMode === 'embarque' ? `<div class="card"><div class="card-header trip-wrap-header" ><div><div class="card-title">Check-in de embarque</div><div class="card-subtitle">Confirme quem entrou no ônibus. Ninguém fica para trás.</div></div><div class="trip-filter-actions">${filterChips([{ id: 'go', label: `Ida (${s.checkGo})` }, { id: 'back', label: `Volta (${s.checkBack})` }], key, 'data-cd')}</div></div>
      <input class="input trip-space-bottom-12" id="ckSearch" placeholder="Buscar por nome, código ou CPF (ou leia o QR)" value="${esc(checkSearch)}" />
      <progress class="trip-progress trip-board-progress" max="100" value="${pct(key === 'go' ? s.checkGo : s.checkBack, s.busNeed || 1)}" aria-label="Progresso"></progress>
      <div class="stack-16">${chkList.sort((a, b) => (a.busId || '').localeCompare(b.busId || '') || Number(a.seat || 999) - Number(b.seat || 999)).map(r => { const on = r.checkin?.[key]; return `<div class="product-item trip-checkin-row ${on?'trip-checked':''}"><div><strong>${esc(r.name)}</strong><div class="text-dim trip-meta" >${esc(buses.find(b => b.id === r.busId)?.name || 'sem ônibus')} • assento ${esc(r.seat || '—')} • ${esc(r.code)}${r.healthNotes ? ` • Saúde: ${esc(r.healthNotes)}` : ''}</div></div><button class="btn ${on ? 'btn-secondary' : 'btn-primary'} btn-sm" data-ck="${r.id}">${on ? 'Desfazer embarque' : 'Embarcou'}</button></div>`; }).join('') || '<p class="text-dim">Ninguém encontrado.</p>'}</div>
      ${need.length - (key === 'go' ? s.checkGo : s.checkBack) > 0 ? `<div class="trip-space-top-14"><button class="btn btn-secondary btn-sm" id="ckMissing">Quem falta (${need.length - (key === 'go' ? s.checkGo : s.checkBack)})</button></div>` : ''}</div>`
    : `${buses.length ? `<div class="grid-2 trip-align-start" >
      <div class="card"><div class="card-header trip-compact-header" ><div><div class="card-title">${esc(bus.name)}</div><div class="card-subtitle">${pax.filter(r => r.seat).length} de ${bus.seats} assentos • clique num assento para escolher ou trocar o passageiro</div></div>${buses.length > 1 ? `<select class="input input-sm trip-auto-width" id="bsPick" >${buses.map(b => `<option value="${b.id}" ${b.id === bus.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>` : ''}</div>${seatMap(trip, bus)}
        <div  class="text-dim trip-bus-legend"><span><i class="bus-dot"></i> livre</span><span><i class="bus-dot taken"></i> ocupado</span><span><i class="bus-dot checked"></i> embarcou (${key === 'go' ? 'ida' : 'volta'})</span></div></div>
      <div class="stack-16"><div class="card"><div class="card-header"><div><div class="card-title">Sem assento (${noSeat.length})</div><div class="card-subtitle">Distribua por ordem de inscrição ou clique num assento livre</div></div>${noSeat.length ? '<button class="btn btn-primary btn-sm" id="bsAuto">Distribuir automaticamente</button>' : ''}</div>
        ${noSeat.length ? `<div class="stack-16">${noSeat.map(r => `<div class="product-item trip-split-row" ><span><strong>${esc(r.name)}</strong> <span class="text-dim trip-meta" >${esc(r.turma || '')}</span></span>${badge(r.status, STATUS_KIND[r.status])}</div>`).join('')}</div>` : '<p class="text-dim">Todo mundo tem assento. </p>'}</div>
        <div class="card"><div class="card-header"><div class="card-title">Lista de passageiros</div><div class="trip-action-group"><button class="btn btn-secondary btn-sm" id="bsPrint">Imprimir (ANTT)</button><button class="btn btn-secondary btn-sm" id="bsCsv">CSV</button></div></div><p class="text-dim trip-compact-note" >Lista com nome, RG e CPF por assento, no formato exigido pela empresa de ônibus e pela fiscalização.</p></div></div>
    </div>` : emptyState('', 'Nenhum ônibus cadastrado', 'Cadastre o ônibus contratado para montar o mapa de assentos.', '<button class="btn btn-primary" id="bsAdd">+ Novo ônibus</button>')}`}`,
    bind(root) {
      root.querySelectorAll('[data-bm]').forEach(b => b.addEventListener('click', () => { busMode = b.dataset.bm; ctx.rerender(); }));
      root.querySelectorAll('[data-cd]').forEach(b => b.addEventListener('click', () => { checkDir = b.dataset.cd; ctx.rerender(); }));
      root.querySelector('#bsPick')?.addEventListener('change', (e) => { busSel = e.target.value; ctx.rerender(); });
      const busForm = (b = {}) => openModal(b.id ? 'Editar ônibus' : 'Novo ônibus', `<form id="bsForm"><div class="form-grid"><div class="form-group"><label>Nome</label><input class="input" name="name" required value="${esc(b.name || `Ônibus ${buses.length + 1}`)}"/></div><div class="form-group"><label>Lugares</label><input class="input" type="number" name="seats" min="1" max="80" required value="${b.seats || 46}"/></div><div class="form-group"><label>Disposição</label><select class="input" name="layout">${['2+2', '2+1'].map(x => `<option ${b.layout === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div><div class="form-group"><label>Empresa</label><input class="input" name="company" value="${esc(b.company || '')}"/></div><div class="form-group"><label>Placa</label><input class="input" name="plate" value="${esc(b.plate || '')}"/></div><div class="form-group"><label>Motorista</label><input class="input" name="driver" value="${esc(b.driver || '')}"/></div><div class="form-group"><label>Telefone</label><input class="input" name="phone" value="${esc(b.phone || '')}"/></div><div class="form-group"><label>Valor do contrato (R$)</label><input class="input" name="cost" value="${b.cost ? String(b.cost).replace('.', ',') : ''}" placeholder="lança como custo da viagem"/></div></div><div class="trip-modal-footer"><button class="btn btn-primary">Salvar</button></div></form>`, (m) => m.querySelector('#bsForm').addEventListener('submit', (e) => {
        e.preventDefault(); const fd = new FormData(e.target); const o = { name: fd.get('name'), seats: Number(fd.get('seats')), layout: fd.get('layout'), company: fd.get('company'), plate: fd.get('plate'), driver: fd.get('driver'), phone: fd.get('phone'), cost: money(fd.get('cost')) };
        if (b.id) { if (need.some(r => r.busId === b.id && Number(r.seat) > o.seats)) return toast('Há passageiros em assentos acima desse número. Mude-os antes.', 'error'); Object.assign(b, o); }
        else { const nb = { id: uid('bus'), ...o }; trip.buses.push(nb); busSel = nb.id; if (o.cost > 0) (trip.transactions = trip.transactions || []).unshift({ id: uid('ttx'), date: todayIso(), desc: `Contrato ${o.name}${o.company ? ' — ' + o.company : ''}`, category: 'Ônibus / transporte', kind: 'out', amount: o.cost }); }
        if(persist()===false)return; closeModal(); toast('Ônibus salvo.'); ctx.rerender();
      }));
      root.querySelector('#bsAdd')?.addEventListener('click', () => busForm());
      root.querySelectorAll('[data-bsed]').forEach(b => b.addEventListener('click', () => busForm(buses.find(x => x.id === b.dataset.bsed))));
      root.querySelectorAll('[data-bsdel]').forEach(b => b.addEventListener('click', () => { const bb = buses.find(x => x.id === b.dataset.bsdel); confirmDialog(openModal, closeModal, 'Remover ônibus?', `Os ${need.filter(r => r.busId === bb.id).length} passageiros dele ficam sem assento.`, () => { trip.buses = trip.buses.filter(x => x !== bb); trip.registrations.forEach(r => { if (r.busId === bb.id) { r.busId = ''; r.seat = ''; } }); if(persist()===false)return; ctx.rerender(); }, 'Remover'); }));
      root.querySelector('#bsAuto')?.addEventListener('click', () => { const n = autoSeats(trip); if(persist()===false)return; toast(n ? `${n} passageiro(s) receberam assento.` : 'Não há assentos livres suficientes.', n ? 'success' : 'error'); ctx.rerender(); });
      root.querySelectorAll('[data-seat]').forEach(btn => btn.addEventListener('click', () => {
        const seat = btn.dataset.seat; const cur = need.find(r => r.busId === bus.id && String(r.seat) === seat);
        const opts = need.filter(r => r !== cur).sort((a, b) => (!a.seat ? -1 : 1) - (!b.seat ? -1 : 1) || a.name.localeCompare(b.name));
        openModal(`${esc(bus.name)} • assento ${seat}`, `${cur ? `<p>Ocupado por <strong>${esc(cur.name)}</strong>.</p><button class="btn btn-secondary btn-sm" id="stFree">Liberar assento</button><hr/>` : ''}<p class="text-dim">${cur ? 'Trocar com' : 'Colocar'}:</p><input class="input trip-space-bottom-8" id="stQ" placeholder="Buscar…" /><div class="stack-16 trip-seat-picker" >${opts.map(r => `<button type="button" class="product-item trip-seat-option"  data-pick="${r.id}" data-nm="${esc(r.name.toLowerCase())}"><span><strong>${esc(r.name)}</strong> <span class="text-dim trip-meta" >${esc(r.turma || '')}</span></span><span class="text-dim trip-meta" >${r.seat ? `${esc(buses.find(b => b.id === r.busId)?.name || '')} • ${esc(r.seat)}` : 'sem assento'}</span></button>`).join('')}</div>`, (m) => {
          m.querySelector('#stFree')?.addEventListener('click', () => { cur.seat = ''; cur.busId = ''; logReg(cur, `Assento ${seat} liberado`, state.user.name); if(persist()===false)return; closeModal(); ctx.rerender(); });
          m.querySelector('#stQ').addEventListener('input', (e) => { const v = e.target.value.toLowerCase(); m.querySelectorAll('[data-pick]').forEach(x => x.style.display = x.dataset.nm.includes(v) ? '' : 'none'); });
          m.querySelectorAll('[data-pick]').forEach(x => x.addEventListener('click', () => {
            const r = need.find(y => y.id === x.dataset.pick);
            if (cur) { cur.busId = r.busId; cur.seat = r.seat; logReg(cur, `Trocou de assento com ${r.name}`, state.user.name); }
            r.busId = bus.id; r.seat = seat; logReg(r, `Assento ${bus.name} • ${seat}`, state.user.name);
            if(persist()===false)return; closeModal(); toast(cur ? 'Assentos trocados.' : 'Assento definido.'); ctx.rerender();
          }));
        });
      }));
      const paxRows = () => pax.filter(r => r.seat).map(r => [r.seat, r.name, r.rg, r.cpf, fmtDate(r.birth), r.whatsapp]);
      root.querySelector('#bsCsv')?.addEventListener('click', () => downloadCsvRows(`passageiros-${bus.name}.csv`, ['Assento', 'Nome', 'RG', 'CPF', 'Nascimento', 'Telefone'], paxRows()));
      root.querySelector('#bsPrint')?.addEventListener('click', () => printDocument(`Lista de passageiros — ${bus.name}`, `<h1>Lista de passageiros</h1><p><strong>${esc(trip.name)}</strong> • ${esc(bus.name)}${bus.company ? ` • ${esc(bus.company)}` : ''}${bus.plate ? ` • placa ${esc(bus.plate)}` : ''}${bus.driver ? ` • motorista ${esc(bus.driver)}` : ''}</p><p>Saída: ${fmtDate(trip.departure?.date)} ${esc(trip.departure?.time || '')} — ${esc(trip.departure?.place || '')}<br/>Destino: ${esc(trip.city || '')}</p><table><thead><tr><th>Assento</th><th>Nome</th><th>RG</th><th>CPF</th><th>Nascimento</th><th>Telefone</th></tr></thead><tbody>${paxRows().map(r => `<tr>${r.map(c => `<td>${esc(c || '')}</td>`).join('')}</tr>`).join('')}</tbody></table><p class="trip-print-signature">Responsável: ______________________________</p>`));
      const ck = root.querySelector('#ckSearch');
      ck?.addEventListener('keydown', (e) => { if (e.key !== 'Enter') return; const r = need.find(x => x.code.toLowerCase() === ck.value.trim().toLowerCase()); if (r) { e.preventDefault();e.stopImmediatePropagation(); if(r.status!=='Confirmada'||seatIssue(trip,r)||regDue(r)>0) return toast('Inscrição, pagamento ou assento pendente.','error'); if(r.checkin?.[key]) return toast('Embarque já registrado.'); r.checkin = r.checkin || {}; logReg(r,'Embarque '+key,state.user.name); r.checkin[key] = new Date().toISOString(); checkSearch = ''; if(persist()===false)return; toast(`${r.name} embarcou.`); ctx.rerender(); } });
      bindLiveSearch(ck,v=>{checkSearch=v;},ctx.rerender);
      root.querySelectorAll('[data-ck]').forEach(b => b.addEventListener('click', () => { const r = need.find(x => x.id === b.dataset.ck); r.checkin = r.checkin || {}; if (r.checkin[key]) {delete r.checkin[key];logReg(r,'Embarque revertido '+key,state.user.name);} else {if(r.status!=='Confirmada'||seatIssue(trip,r)||regDue(r)>0) return toast('Inscrição, pagamento ou assento pendente.','error'); r.checkin[key] = new Date().toISOString();logReg(r,'Embarque '+key,state.user.name);} if(persist()===false)return; ctx.rerender(); }));
      root.querySelector('#ckMissing')?.addEventListener('click', () => { const miss = need.filter(r => !r.checkin?.[key]); openModal(`Faltam ${miss.length} na ${key === 'go' ? 'ida' : 'volta'}`, `<div class="stack-16">${miss.map(r => `<div class="product-item trip-split-row" ><span><strong>${esc(r.name)}</strong> <span class="text-dim trip-meta" >assento ${esc(r.seat || '—')}</span></span>${r.whatsapp ? `<a class="btn btn-primary btn-sm trip-plain-link"  target="_blank" rel="noopener" href="${waLink(r.whatsapp, `${r.name.split(' ')[0]}, o ônibus da Metralha está saindo! Cadê você? `)}">Chamar</a>` : ''}</div>`).join('')}</div>`); });
    }
  };
}
function progressMini(a, b) { return `<div class="trip-progress-summary"><progress class="trip-progress trip-progress-mini ${a>b?'trip-progress-danger':''}" max="100" value="${Math.min(100, pct(a, b || 1))}" aria-label="Progresso"></progress><span class="tabular trip-meta" >${a}/${b}</span></div>`; }

/* ---------------- Hospedagem ---------------- */
function viewRooms(ctx, trip) {
  const { state, persist, toast, openModal, closeModal } = ctx;
  const s = tripStats(trip);
  const need = activeRegs(trip).filter(r => r.status !== 'Lista de espera' && needsRoom(trip, r));
  const noRoom = need.filter(r => !r.roomId);
  return {
    html: `<div class="grid-4 trip-section-gap" >${kpi('Precisam de quarto', s.roomNeed, 'pelo pacote escolhido')}${kpi('Vagas', s.beds, `${(trip.rooms || []).length} quartos`, s.beds < s.roomNeed ? 'danger' : '')}${kpi('Alocados', s.roomAssigned, `${pct(s.roomAssigned, s.roomNeed || 1)}%`, 'success')}${kpi('Sem quarto', noRoom.length, '', noRoom.length ? 'warning' : '')}</div>
    <div class="card trip-section-gap" ><div class="card-header trip-compact-header" ><div><div class="card-title">Quartos e alojamentos</div><div class="card-subtitle">A distribuição automática respeita gênero do quarto e agrupa por turma</div></div><div class="trip-compact-actions"><button class="btn btn-secondary btn-sm" id="rmBulk">+ Vários quartos</button><button class="btn btn-secondary btn-sm" id="rmAdd">+ Quarto</button>${noRoom.length && trip.rooms.length ? '<button class="btn btn-primary btn-sm" id="rmAuto">Distribuir automaticamente</button>' : ''}<button class="btn btn-secondary btn-sm" id="rmPrint">Imprimir rooming list</button></div></div>
      ${trip.rooms.length ? `<div class="room-grid">${trip.rooms.map(room => { const occ = need.filter(r => r.roomId === room.id); return `<div class="room-card ${occ.length >= room.capacity ? 'full' : ''}"><div class="trip-room-heading"><strong>${esc(room.name)}</strong><span class="tabular text-dim trip-meta" >${occ.length}/${room.capacity}</span></div><div class="text-dim trip-room-meta" >${esc(room.gender || 'Misto')}${room.place ? ` • ${esc(room.place)}` : ''}</div>
        <div class="room-beds">${Array.from({ length: room.capacity }, (_, i) => occ[i] ? `<div class="room-bed on"><span>${esc(occ[i].name)}</span><button class="btn btn-ghost btn-sm" data-rmout="${occ[i].id}" title="Tirar do quarto">Retirar</button></div>` : `<div class="room-bed"><select class="input input-sm" data-rmin="${room.id}"><option value="">+ vaga livre</option>${noRoom.filter(r => !room.gender || room.gender === 'Misto' || !r.gender || r.gender === room.gender).map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join('')}</select></div>`).join('')}</div>
        <div class="trip-room-actions"><button class="btn btn-ghost btn-sm" data-rmed="${room.id}">Editar</button><button class="btn btn-ghost btn-sm" data-rmdel="${room.id}">Remover</button></div></div>`; }).join('')}</div>` : emptyState('', 'Nenhum quarto cadastrado', 'Cadastre os quartos do hotel ou do alojamento para distribuir a galera.')}</div>
    ${noRoom.length ? `<div class="card"><div class="card-header"><div class="card-title">Sem quarto (${noRoom.length})</div></div><div class="trip-compact-actions">${noRoom.map(r => `<span class="badge badge-neutral">${esc(r.name)}${r.gender ? ` • ${esc(r.gender[0])}` : ''}${r.turma ? ` • ${esc(r.turma)}` : ''}</span>`).join('')}</div></div>` : ''}`,
    bind(root) {
      const roomForm = (room = {}) => openModal(room.id ? 'Editar quarto' : 'Novo quarto', `<form id="rmForm"><div class="form-grid"><div class="form-group"><label>Nome</label><input class="input" name="name" required value="${esc(room.name || `Quarto ${trip.rooms.length + 1}`)}"/></div><div class="form-group"><label>Vagas</label><input class="input" type="number" min="1" max="60" name="capacity" value="${room.capacity || 4}"/></div><div class="form-group"><label>Gênero</label><select class="input" name="gender">${['Misto', 'Feminino', 'Masculino'].map(g => `<option ${room.gender === g ? 'selected' : ''}>${g}</option>`).join('')}</select></div><div class="form-group"><label>Local</label><input class="input" name="place" value="${esc(room.place || '')}" placeholder="Hotel, bloco, andar…"/></div></div><div class="trip-modal-footer"><button class="btn btn-primary">Salvar</button></div></form>`, (m) => m.querySelector('#rmForm').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); const o = { name: fd.get('name'), capacity: Number(fd.get('capacity')), gender: fd.get('gender'), place: fd.get('place') }; if (room.id) Object.assign(room, o); else trip.rooms.push({ id: uid('rm'), ...o }); if(persist()===false)return; closeModal(); toast('Quarto salvo.'); ctx.rerender(); }));
      root.querySelector('#rmAdd')?.addEventListener('click', () => roomForm());
      root.querySelector('#rmBulk')?.addEventListener('click', () => openModal('Criar vários quartos', `<form id="rbForm"><div class="form-grid"><div class="form-group"><label>Quantidade</label><input class="input" type="number" name="n" min="1" max="60" value="6"/></div><div class="form-group"><label>Vagas por quarto</label><input class="input" type="number" name="cap" min="1" value="4"/></div><div class="form-group"><label>Gênero</label><select class="input" name="gender"><option>Misto</option><option>Feminino</option><option>Masculino</option></select></div><div class="form-group"><label>Prefixo</label><input class="input" name="prefix" value="Quarto"/></div></div><div class="trip-modal-footer"><button class="btn btn-primary">Criar</button></div></form>`, (m) => m.querySelector('#rbForm').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); const start = trip.rooms.length; for (let i = 1; i <= Number(fd.get('n')); i++) trip.rooms.push({ id: uid('rm'), name: `${fd.get('prefix')} ${start + i}`, capacity: Number(fd.get('cap')), gender: fd.get('gender'), place: '' }); if(persist()===false)return; closeModal(); toast('Quartos criados.'); ctx.rerender(); })));
      root.querySelector('#rmAuto')?.addEventListener('click', () => { const n = autoRooms(trip); if(persist()===false)return; toast(n ? `${n} pessoa(s) alocada(s).` : 'Sem vagas compatíveis.', n ? 'success' : 'error'); ctx.rerender(); });
      root.querySelectorAll('[data-rmin]').forEach(sel => sel.addEventListener('change', () => { const r = need.find(x => x.id === sel.value); if (!r) return; r.roomId = sel.dataset.rmin; logReg(r, `Quarto: ${trip.rooms.find(x => x.id === r.roomId)?.name}`, state.user.name); if(persist()===false)return; ctx.rerender(); }));
      root.querySelectorAll('[data-rmout]').forEach(b => b.addEventListener('click', () => { const r = need.find(x => x.id === b.dataset.rmout); r.roomId = ''; if(persist()===false)return; ctx.rerender(); }));
      root.querySelectorAll('[data-rmed]').forEach(b => b.addEventListener('click', () => roomForm(trip.rooms.find(x => x.id === b.dataset.rmed))));
      root.querySelectorAll('[data-rmdel]').forEach(b => b.addEventListener('click', () => { const room=trip.rooms.find(x=>x.id===b.dataset.rmdel);if(!room)return;confirmDialog(openModal,closeModal,'Excluir quarto?',`${room.name}: ${need.filter(r=>r.roomId===room.id).length} pessoa(s) ficarão sem quarto.`,()=>{trip.rooms=trip.rooms.filter(x=>x!==room);trip.registrations.forEach(r=>{if(r.roomId===room.id)r.roomId='';});if(persist()===false)return;toast('Quarto removido.');ctx.rerender();},'Excluir'); }));
      root.querySelector('#rmPrint')?.addEventListener('click', () => printDocument(`Rooming list — ${trip.name}`, `<h1>Rooming list</h1><p>${esc(trip.name)} • ${esc(tripDateLabel(trip))}</p>${trip.rooms.map(room => `<h3>${esc(room.name)} <small>(${esc(room.gender || 'Misto')})</small></h3><ol>${need.filter(r => r.roomId === room.id).map(r => `<li>${esc(r.name)} — ${esc(r.turma || '')} ${r.healthNotes ? `• saúde: ${esc(r.healthNotes)}` : ''}</li>`).join('') || '<li>—</li>'}</ol>`).join('')}`));
    }
  };
}

/* ---------------- Programação e avisos ---------------- */
function viewSchedule(ctx, trip) {
  const { state, persist, toast, openModal, closeModal } = ctx;
  const items = (trip.schedule || []).slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const days = {}; items.forEach(x => (days[x.date || 'Sem data'] = days[x.date || 'Sem data'] || []).push(x));
  const regs = activeRegs(trip).filter(r => r.status !== 'Lista de espera');
  const dayLabel = (d) => { const p = parseDate(d); return p ? `${WEEKDAYS_LONG[p.getDay()]}, ${p.getDate()} ${MONTHS_SHORT[p.getMonth()].toLowerCase()}` : d; };
  return {
    html: `<div class="grid-2 trip-align-start" >
      <div class="card"><div class="card-header"><div><div class="card-title">Programação</div><div class="card-subtitle">Aparece na página pública da viagem para quem se inscreveu</div></div><button class="btn btn-primary btn-sm" id="scAdd">+ Item</button></div>
        ${items.length ? Object.entries(days).map(([d, list]) => `<div class="sched-day"><div class="sched-day-label">${esc(dayLabel(d))}</div>${list.map(x => `<div class="sched-item"><span class="sched-time tabular">${esc(x.time || '--:--')}</span><div class="trip-grow"><strong>${esc(x.title)}</strong>${x.place ? `<div class="text-dim trip-meta" > ${esc(x.place)}</div>` : ''}${x.notes ? `<div class="text-dim trip-meta" >${esc(x.notes)}</div>` : ''}</div><button class="btn btn-ghost btn-sm" data-sced="${x.id}">Editar</button><button class="btn btn-ghost btn-sm" data-scdel="${x.id}">Excluir</button></div>`).join('')}</div>`).join('') : emptyState('', 'Sem programação', 'Adicione saída, chegada, jogos, festas e retorno.')}</div>
      <div class="stack-16"><div class="card"><div class="card-header"><div><div class="card-title">Enviar aviso</div><div class="card-subtitle">Mensagem para os inscritos pelo WhatsApp, com histórico</div></div></div>
        <form id="ntForm"><div class="form-group"><label>Para quem</label><select class="input" name="to"><option value="all">Todos os inscritos (${regs.length})</option><option value="conf">Só confirmados (${regs.filter(r => r.status === 'Confirmada').length})</option><option value="bus">Quem vai de ônibus (${regs.filter(r => needsBus(trip, r)).length})</option><option value="due">Quem está devendo (${regs.filter(r => regDue(r) > 0).length})</option><option value="docs">Documentos pendentes (${regs.filter(r => docStatus(trip, r) !== 'Aprovado').length})</option></select></div>
        <div class="trip-notice-templates">${[['Horário de saída', ` Saída para ${trip.name}: ${fmtDate(trip.departure?.date)} às ${trip.departure?.time || '--:--'}, em ${trip.departure?.place || ''}. Chegue 30 min antes com documento com foto!`], ['Lembrete de pagamento', ` Lembrete: a próxima parcela da viagem ${trip.name} vence esta semana. Pague pelo link da viagem.`], ['O que levar', ` Checklist para ${trip.name}: documento com foto, carteirinha da UFMT, camisa da Metralha, roupa de cama, remédios de uso pessoal e muita voz pra torcer!`]].map(([l, t]) => `<button type="button" class="trip-text-action" data-tpl="${esc(t)}">${l}</button>`).join('')}</div>
        <div class="form-group"><label>Mensagem</label><textarea class="input" name="text" rows="4" required placeholder="Escreva o aviso…"></textarea></div><div class="trip-submit-row"><button class="btn btn-primary">Preparar envio</button></div></form></div>
        <div class="card"><div class="card-header"><div class="card-title">Avisos enviados</div></div>${(trip.notices || []).length ? `<div class="stack-16">${trip.notices.map(n => `<div class="trip-body-text"><div class="text-dim trip-meta-small" >${fmtDate(n.at, true)} • ${n.count} pessoa(s) • ${esc(n.by || '')}</div>${esc(n.text)}</div>`).join('')}</div>` : '<p class="text-dim">Nenhum aviso ainda.</p>'}</div></div>
    </div>`,
    bind(root) {
      const form = (x = {}) => openModal(x.id ? 'Editar item' : 'Novo item da programação', `<form id="scForm"><div class="form-grid"><div class="form-group trip-full-field" ><label>Título</label><input class="input" name="title" required value="${esc(x.title || '')}"/></div><div class="form-group"><label>Data</label><input class="input" type="date" name="date" value="${esc(x.date || trip.startDate || '')}"/></div><div class="form-group"><label>Hora</label><input class="input" type="time" name="time" value="${esc(x.time || '')}"/></div><div class="form-group trip-full-field" ><label>Local</label><input class="input" name="place" value="${esc(x.place || '')}"/></div><div class="form-group trip-full-field" ><label>Observações</label><input class="input" name="notes" value="${esc(x.notes || '')}"/></div></div><div class="trip-modal-footer"><button class="btn btn-primary">Salvar</button></div></form>`, (m) => m.querySelector('#scForm').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); const o = Object.fromEntries(['title', 'date', 'time', 'place', 'notes'].map(k => [k, fd.get(k)])); if (x.id) Object.assign(x, o); else trip.schedule.push({ id: uid('sc'), ...o }); if(persist()===false)return; closeModal(); toast('Programação salva.'); ctx.rerender(); }));
      root.querySelector('#scAdd').addEventListener('click', () => form());
      root.querySelectorAll('[data-sced]').forEach(b => b.addEventListener('click', () => form(trip.schedule.find(x => x.id === b.dataset.sced))));
      root.querySelectorAll('[data-scdel]').forEach(b => b.addEventListener('click', () => { const item=trip.schedule.find(x=>x.id===b.dataset.scdel);if(!item)return;confirmDialog(openModal,closeModal,'Excluir item da programação?',item.title,()=>{trip.schedule=trip.schedule.filter(x=>x!==item);if(persist()===false)return;toast('Item removido.');ctx.rerender();},'Excluir'); }));
      root.querySelectorAll('[data-tpl]').forEach(b => b.addEventListener('click', () => { root.querySelector('#ntForm [name=text]').value = b.dataset.tpl; }));
      root.querySelector('#ntForm').addEventListener('submit', (e) => {
        e.preventDefault(); const fd = new FormData(e.target); const to = fd.get('to'); const text = String(fd.get('text'));
        const list = regs.filter(r => to === 'all' || (to === 'conf' && r.status === 'Confirmada') || (to === 'bus' && needsBus(trip, r)) || (to === 'due' && regDue(r) > 0) || (to === 'docs' && docStatus(trip, r) !== 'Aprovado'));
        (trip.notices = trip.notices || []).unshift({ id: uid('nt'), at: new Date().toISOString(), text, count: list.length, to, by: state.user.name }); if(persist()===false)return;
        openModal(`Enviar para ${list.length} pessoa(s)`, `<p class="text-dim">Cada botão abre o WhatsApp com o aviso pronto. Dica: cole também no grupo da viagem.</p><div class="trip-space-bottom-10"><button class="btn btn-secondary btn-sm" id="ntCopy">Copiar texto para o grupo</button></div><div class="stack-16 trip-notice-list" >${list.map(r => `<div class="product-item trip-split-row" ><span>${esc(r.name)}</span>${r.whatsapp ? `<a class="btn btn-primary btn-sm trip-plain-link"  target="_blank" rel="noopener" data-sent href="${waLink(r.whatsapp, `Oi, ${r.name.split(' ')[0]}! ${text}`)}">Abrir WhatsApp</a>` : '<span class="text-dim">sem WhatsApp</span>'}</div>`).join('')}</div>`, (m) => { m.querySelector('#ntCopy').addEventListener('click', () => copyText(text, toast)); m.querySelectorAll('[data-sent]').forEach(a => a.addEventListener('click', () => { a.textContent = 'Aberto'; a.classList.replace('btn-primary', 'btn-secondary'); })); });
        ctx.rerender();
      });
    }
  };
}

/* ---------------- Tarefas ---------------- */
function viewTasks(ctx, trip) {
  const { persist, toast, openModal, closeModal } = ctx;
  const tasks = trip.tasks || []; const today = todayIso();
  const open = tasks.filter(t => !t.done).sort((a, b) => (a.due || '9').localeCompare(b.due || '9')); const done = tasks.filter(t => t.done);
  const suggestions = ['Fechar contrato do ônibus', 'Enviar lista de atletas para a comissão', 'Contratar seguro viagem', 'Encomendar camisetas e abadás', 'Montar grupo de WhatsApp da viagem', 'Levar kit de primeiros socorros', 'Organizar instrumentos da bateria', 'Conferir uniformes por modalidade'].filter(s => !tasks.some(t => t.text === s));
  const row = (t) => `<div class="task-row ${t.done ? 'done' : ''}"><input type="checkbox" data-tk="${t.id}" ${t.done ? 'checked' : ''}/><div class="trip-grow"><span>${esc(t.text)}</span><div class="text-dim trip-meta-small" >${t.owner ? esc(t.owner) : 'Sem responsável'}${t.due ? ` • ${!t.done && t.due < today ? '<span class="text-danger">atrasada • </span>' : ''}${fmtDate(t.due)}` : ''}</div></div><button class="btn btn-ghost btn-sm" data-tkdel="${t.id}">Excluir</button></div>`;
  return {
    html: `<div class="card trip-section-gap" ><div class="card-header"><div><div class="card-title">Checklist da comissão</div><div class="card-subtitle">${done.length} de ${tasks.length} concluídas</div></div></div>${progressMini(done.length, tasks.length)}
      <form id="tkForm" class="trip-task-form"><input class="input trip-task-text" name="text" placeholder="Nova tarefa…" required /><input class="input trip-task-owner" name="owner" placeholder="Responsável" /><input class="input trip-task-date" type="date" name="due" /><button class="btn btn-primary">Adicionar</button></form>
      ${suggestions.length ? `<div class="trip-task-suggestions"><span class="text-dim trip-suggestion-label" >Sugestões:</span>${suggestions.slice(0, 6).map(s => `<button class="trip-text-action" data-sug="${esc(s)}">+ ${esc(s)}</button>`).join('')}</div>` : ''}
      <div>${open.map(row).join('') || '<p class="text-dim">Nenhuma tarefa aberta. </p>'}</div>
      ${done.length ? `<details class="trip-space-top-14"><summary class="text-dim">Concluídas (${done.length})</summary>${done.map(row).join('')}</details>` : ''}</div>`,
    bind(root) {
      root.querySelector('#tkForm').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); (trip.tasks = trip.tasks || []).push({ id: uid('tk'), text: fd.get('text'), owner: fd.get('owner'), due: fd.get('due'), done: false }); if(persist()===false)return; ctx.rerender(); });
      root.querySelectorAll('[data-sug]').forEach(b => b.addEventListener('click', () => { trip.tasks.push({ id: uid('tk'), text: b.dataset.sug, owner: '', due: '', done: false }); if(persist()===false)return; ctx.rerender(); }));
      root.querySelectorAll('[data-tk]').forEach(c => c.addEventListener('change', () => { const t = trip.tasks.find(x => x.id === c.dataset.tk); t.done = c.checked; if(persist()===false)return; if (c.checked) toast('Tarefa concluída'); ctx.rerender(); }));
      root.querySelectorAll('[data-tkdel]').forEach(b => b.addEventListener('click', () => { const task=trip.tasks.find(x=>x.id===b.dataset.tkdel);if(!task)return;confirmDialog(openModal,closeModal,'Excluir tarefa?',task.text,()=>{trip.tasks=trip.tasks.filter(x=>x!==task);if(persist()===false)return;toast('Tarefa removida.');ctx.rerender();},'Excluir'); }));
    }
  };
}

/* ---------------- Financeiro ---------------- */
function viewFinance(ctx, trip) {
  const { state, persist, toast, openModal, closeModal } = ctx;
  const s = tripStats(trip);
  const txs = (trip.transactions || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const byCat = {}; txs.filter(t => t.kind === 'out').forEach(t => byCat[t.category] = (byCat[t.category] || 0) + Number(t.amount));
  const heads = s.total || 1;
  const costHead = s.costs / heads;
  const avgPrice = s.total ? sum(activeRegs(trip).filter(r => r.status !== 'Lista de espera'), r => r.amount) / s.total : 0;
  const breakEven = avgPrice ? Math.ceil(s.costs / avgPrice) : 0;
  const byPkg = (trip.packages || []).map(p => ({ label: p.name, value: sum(activeRegs(trip).filter(r => r.packageId === p.id), r => regPaid(r)) })).filter(x => x.value);
  return {
    html: `<div class="grid-4 trip-section-gap" >${kpi('Recebido dos inscritos', fmtBRL(s.revenue), `${fmtBRL(s.toReceive)} ainda a receber`, 'success')}${kpi('Custos da viagem', fmtBRL(s.costs), `${fmtBRL(costHead)} por pessoa`, 'danger')}${kpi('Resultado', fmtBRL(s.result), s.result >= 0 ? 'lucro para a atlética' : 'prejuízo até agora', s.result >= 0 ? 'success' : 'danger')}${kpi('Ponto de equilíbrio', breakEven ? `${breakEven} inscritos` : '—', breakEven ? (s.total >= breakEven ? 'Já atingido' : `faltam ${breakEven - s.total}`) : 'lance os custos')}</div>
    <div class="grid-2 trip-section-gap" >
      <div class="card"><div class="card-header"><div class="card-title">Para onde vai o dinheiro</div></div>${Object.keys(byCat).length ? donutChart(Object.entries(byCat).map(([label, value]) => ({ label, value })), { totalLabel: 'Custos', tone: 'bad' }) : '<p class="text-dim">Lance ônibus, hotel, taxa da comissão e outros custos.</p>'}</div>
      <div class="card"><div class="card-header"><div class="card-title">Receita por pacote</div></div>${byPkg.length ? hbars(byPkg) : '<p class="text-dim">Sem pagamentos ainda.</p>'}
        <div  class="stack-16 trip-finance-summary"><div class="trip-summary-row"><span>Projeção se todos pagarem</span><strong class="tabular">${fmtBRL(s.revenue + s.toReceive + s.otherIn - s.costs)}</strong></div><div class="trip-summary-row"><span>Margem por inscrito</span><strong class="tabular">${fmtBRL(avgPrice - costHead)}</strong></div></div></div>
    </div>
    <div class="card"><div class="card-header trip-compact-header" ><div><div class="card-title">Lançamentos da viagem</div><div class="card-subtitle">Custos e receitas extras (patrocínio, rifa). Os pagamentos dos inscritos entram sozinhos.</div></div><div class="trip-action-group"><button class="btn btn-secondary btn-sm" id="tfCsv">CSV</button><button class="btn btn-primary btn-sm" id="tfAdd">+ Lançamento</button></div></div>
      ${txs.length ? `<div class="trip-fin-list">${txs.map(t=>`<article class="trip-fin-row"><div><strong>${esc(t.desc)}</strong><div class="trip-meta">${fmtDate(t.date)}${t.posted?' • no caixa geral':''}</div></div><span class="text-dim">${esc(t.category)}</span><strong class="tabular ${t.kind==='out'?'text-danger':'text-success'}">${t.kind==='out'?'−':'+'}${fmtBRL(t.amount)}</strong><button class="trip-text-action trip-danger-action" data-tfdel="${t.id}">Excluir</button></article>`).join('')}</div>` : emptyState('', 'Nenhum lançamento', 'Registre os custos para saber o resultado real da viagem.')}</div>`,
    bind(root) {
      root.querySelector('#tfAdd').addEventListener('click', () => {
        const acc = (state.accounts || []).map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('');
        openModal('Novo lançamento da viagem', `<form id="tfForm"><div class="form-grid"><div class="form-group"><label>Tipo</label><select class="input" name="kind"><option value="out">Custo</option><option value="in">Receita extra</option></select></div><div class="form-group"><label>Valor</label><input class="input" name="amount" required inputmode="decimal"/></div><div class="form-group trip-full-field" ><label>Descrição</label><input class="input" name="desc" required/></div><div class="form-group"><label>Categoria</label><select class="input" name="category">${TRIP_FIN_CATEGORIES.map(c => `<option>${c}</option>`).join('')}<option>Patrocínio</option></select></div><div class="form-group"><label>Data</label><input class="input" type="date" name="date" value="${todayIso()}"/></div><div class="form-group trip-full-field" ><label>Também lançar no caixa geral</label><select class="input" name="accountId"><option value="">Não</option>${acc}</select></div></div><div class="trip-modal-footer"><button class="btn btn-primary">Salvar</button></div></form>`, (m) => m.querySelector('#tfForm').addEventListener('submit', (e) => {
          e.preventDefault(); const fd = new FormData(e.target); const amount = money(fd.get('amount')); if (!(amount > 0)) return toast('Informe o valor.', 'error');
          const t = { id: uid('ttx'), date: fd.get('date'), desc: fd.get('desc'), category: fd.get('category'), kind: fd.get('kind'), amount };
          if (fd.get('accountId')) { postTx(state, { date: t.date, desc: `${trip.name} — ${t.desc}`, category: 'Viagens', accountId: fd.get('accountId'), amount, kind: t.kind, origin: `trip:${trip.id}` }); t.posted = true; }
          (trip.transactions = trip.transactions || []).unshift(t); if(persist()===false)return; closeModal(); toast('Lançamento salvo.'); ctx.rerender();
        }));
      });
      root.querySelectorAll('[data-tfdel]').forEach(b => b.addEventListener('click', () => { const tx=trip.transactions.find(t=>t.id===b.dataset.tfdel);if(!tx)return;confirmDialog(openModal,closeModal,'Excluir lançamento?',`${tx.desc} (${fmtBRL(tx.amount)}). ${tx.posted?'O lançamento vinculado no caixa geral deve ser conferido separadamente.':'O resultado da viagem será recalculado.'}`,()=>{trip.transactions=trip.transactions.filter(t=>t!==tx);if(persist()===false)return;toast('Lançamento removido.');ctx.rerender();},'Excluir'); }));
      root.querySelector('#tfCsv').addEventListener('click', () => downloadCsvRows(`financeiro-${trip.slug || trip.id}.csv`, ['Data', 'Descrição', 'Categoria', 'Tipo', 'Valor'], [...txs.map(t => [t.date, t.desc, t.category, t.kind === 'out' ? 'Custo' : 'Receita', t.amount]), ...activeRegs(trip).flatMap(r => (r.payments || []).map(p => [p.date, `Inscrição ${r.name}`, 'Inscrições', 'Receita', p.amount]))]));
    }
  };
}

/* ---------------- Configurações ---------------- */
function restitutionCard(state, trip) {
  const c = configOf(trip);
  const num = (label, name, value) => `<div class="form-group"><label>${label}</label><input class="input" type="number" min="1" name="${name}" value="${value}"/></div>`;
  const date = (label, name, value) => `<div class="form-group"><label>${label}</label><input class="input" type="date" name="${name}" value="${esc(value)}"/></div>`;
  const reais = (label, name, value) => `<div class="form-group"><label>${label}</label><input class="input" inputmode="decimal" name="${name}" value="${String(value || 0).replace('.', ',')}"/></div>`;
  return `<details class="card rest-config" ${c.enabled ? 'open' : ''}><summary>Regras de Restituição (Esportes)</summary>
    <label class="opt-chip"><input type="checkbox" name="restEnabled" ${c.enabled ? 'checked' : ''}/> Ativar restituição por frequência nos treinos</label>
    <div class="form-grid">${date('Treinos de', 'restFrom', c.dateFrom)}${date('Até', 'restTo', c.dateTo)}
      <div class="form-group"><label>Critério</label><select class="input" name="restMode"><option value="pct" ${c.freqMode === 'pct' ? 'selected' : ''}>% mínimo de presença</option><option value="count" ${c.freqMode === 'count' ? 'selected' : ''}>Número mínimo de treinos</option></select></div>
      ${num('% mínimo', 'restPct', c.minPct)}${num('Nº mínimo de presenças', 'restCount', c.minCount)}${num('Mínimo de treinos realizados (no %)', 'restOccurred', c.minTrainingsOccurred)}${num('Modalidades para Poliatleta', 'restPoli', c.poliatletaMinTeams)}
      <div class="form-group"><label>Cálculo</label><select class="input" name="restCalc"><option value="package_diff" ${c.calcMode !== 'fixed' ? 'selected' : ''}>Diferença entre pacotes do mesmo lote</option><option value="fixed" ${c.calcMode === 'fixed' ? 'selected' : ''}>Valor fixo por categoria</option></select></div>
      ${reais('Fixo Atleta/Ritmista', 'restFixedAtleta', c.fixedAmounts['Atleta/Ritmista'])}${reais('Fixo Poliatleta', 'restFixedPoli', c.fixedAmounts.Poliatleta)}</div>
    <span class="field-help">Datas vazias: últimos 90 dias até o início da viagem. Equipes: nenhuma marcada vale todas.</span>
    <div class="rest-teams">${(state.sports || []).map(s => `<label class="opt-chip"><input type="checkbox" name="restTeams" value="${esc(s.id)}" ${c.teamIds.includes(s.id) ? 'checked' : ''}/> ${esc(s.name)}</label>`).join('')}</div></details>`;
}
function viewConfig(ctx, trip) {
  const { persist, toast, navigate } = ctx;
  const pkRow = (p) => `<div class="cfg-row" data-pk="${p.id}"><div class="form-grid"><div class="form-group"><label>Nome do pacote</label><input class="input" data-f="name" value="${esc(p.name)}"/></div><div class="form-group"><label>Preço</label><input class="input" data-f="price" value="${String(p.price || 0).replace('.', ',')}"/></div><div class="form-group"><label>Categoria do pacote</label><select class="input" data-f="tier"><option value="">Não definida</option>${TIERS.map(t => `<option ${p.tier === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div><div class="form-group"><label>Lote</label><select class="input" data-f="lote"><option value="">Sem lote</option>${[...new Set([...LOTES, p.lote].filter(Boolean))].map(l => `<option ${p.lote === l ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div><div class="form-group"><label>Preço de sócio</label><input class="input" data-f="socioPrice" value="${String(p.socioPrice || 0).replace('.', ',')}"/></div><div class="form-group"><label>Vagas (0 = sem limite)</label><input class="input" type="number" min="0" data-f="capacity" value="${p.capacity || 0}"/></div><div class="form-group"><label>Taxa do Pix (%)</label><input class="input" inputmode="decimal" data-f="pixFeePct" value="${String(p.pixFeePct || 0).replace('.', ',')}"/></div><div class="form-group"><label>Taxa do cartão (%)</label><input class="input" inputmode="decimal" data-f="cardFeePct" value="${String(p.cardFeePct || 0).replace('.', ',')}"/></div><div class="form-group trip-full-field" ><label>O que inclui</label><input class="input" data-f="desc" value="${esc(p.desc || '')}"/></div></div><div class="trip-package-options"><label class="opt-chip"><input type="checkbox" data-f="includesBus" ${p.includesBus ? 'checked' : ''}/> Inclui ônibus</label><label class="opt-chip"><input type="checkbox" data-f="includesLodging" ${p.includesLodging ? 'checked' : ''}/> Inclui hospedagem</label><label class="opt-chip"><input type="checkbox" data-f="active" ${p.active !== false ? 'checked' : ''}/> À venda</label><span class="text-dim trip-meta" >${pkgSold(trip, p)} vendidos</span><button type="button" class="btn btn-ghost btn-sm trip-push-right" data-pkdel="${p.id}" >Remover</button></div></div>`;
  const adRow = (a) => `<div class="cfg-row trip-addon-row" data-ad="${a.id}" ><div class="form-group trip-grow-wide" ><label>Adicional</label><input class="input" data-f="name" value="${esc(a.name)}"/></div><div class="form-group trip-grow" ><label>Preço</label><input class="input" data-f="price" value="${String(a.price || 0).replace('.', ',')}"/></div><button type="button" class="btn btn-ghost btn-sm" data-addel="${a.id}">Excluir</button></div>`;
  const dcRow = (d) => `<div class="cfg-row trip-cover-controls" data-dc="${d.id}" ><input class="input trip-grow" data-f="label" value="${esc(d.label)}" /><label class="opt-chip"><input type="checkbox" data-f="required" ${d.required ? 'checked' : ''}/> Obrigatório</label><button type="button" class="btn btn-ghost btn-sm" data-dcdel="${d.id}">Excluir</button></div>`;
  return {
    html: `<form id="tcForm" class="trip-config trip-stack">
      <section class="trip-config-section"><h2>Dados gerais e capa</h2>
      <div class="card"><div class="card-header"><div class="card-title">Dados da viagem</div></div><div class="form-grid">
        <div class="form-group trip-full-field" ><label>Nome</label><input class="input" name="name" required value="${esc(trip.name)}"/></div>
        <div class="form-group"><label>Tipo</label><select class="input" name="kind">${TRIP_KINDS.map(k => `<option ${trip.kind === k ? 'selected' : ''}>${k}</option>`).join('')}</select></div>
        <div class="form-group"><label>Cidade</label><input class="input" name="city" value="${esc(trip.city || '')}"/></div>
        <div class="form-group"><label>Local principal</label><input class="input" name="venue" value="${esc(trip.venue || '')}"/></div>
        <div class="form-group"><label>Organizador / comissão</label><input class="input" name="organizer" value="${esc(trip.organizer || '')}"/></div>
        <div class="form-group"><label>E-mail da comissão</label><input class="input" type="email" name="organizerEmail" value="${esc(trip.organizerEmail || '')}"/></div>
        <div class="form-group"><label>Início</label><input class="input" type="date" name="startDate" value="${esc(trip.startDate || '')}"/></div>
        <div class="form-group"><label>Fim</label><input class="input" type="date" name="endDate" value="${esc(trip.endDate || '')}"/></div>
        <div class="form-group trip-full-field" ><label>Descrição (aceita **negrito**)</label><textarea class="input" name="description" rows="3">${esc(trip.description || '')}</textarea></div>
        <div class="form-group trip-full-field" ><label>Capa</label><div class="trip-alert-content">${trip.image ? `<img src="${esc(trip.image)}" class="trip-cover-thumb"/>` : ''}<label class="btn btn-secondary btn-sm trip-clickable" >${trip.image ? 'Trocar' : 'Enviar'} imagem<input type="file" accept="image/*" hidden id="tcImg"/></label>${trip.image ? '<button type="button" class="btn btn-ghost btn-sm" id="tcImgDel">Remover</button>' : ''}${trip.image ? `<select class="input trip-cover-fit" name="imageFit"  title="Como a capa aparece no site"><option value="cover" ${trip.imageFit !== 'contain' ? 'selected' : ''}>Foto: preencher o cartão</option><option value="contain" ${trip.imageFit === 'contain' ? 'selected' : ''}>Logo/arte: mostrar inteira</option></select>` : ''}</div><span class="field-help">Use “mostrar inteira” para logos e artes com texto, que não podem ser cortadas.</span>${trip.image && trip.imageFit !== 'contain' ? (() => { const [x, y] = String(trip.imagePos || '50% 50%').split(' ').map(v => parseInt(v, 10)); return `<div class="trip-cover-framing"><div class="grid-2"><label class="form-label trip-range-label" >Enquadramento horizontal<input type="range" min="0" max="100" value="${x}" id="tcPosX" class="trip-full-range"/></label><label class="form-label trip-range-label" >Enquadramento vertical<input type="range" min="0" max="100" value="${y}" id="tcPosY" class="trip-full-range"/></label></div><img id="tcPosPrev" class="trip-cover-preview" alt="Prévia da capa" src="${esc(trip.image)}" data-trip-position="${esc(trip.imagePos||'50% 50%')}"/></div>`; })() : ''}</div>
      </div></div>
      <div class="card"><div class="card-header"><div class="card-title">Saída e retorno</div></div><div class="form-grid">
        <div class="form-group"><label>Data de saída</label><input class="input" type="date" name="depDate" value="${esc(trip.departure?.date || '')}"/></div><div class="form-group"><label>Hora</label><input class="input" type="time" name="depTime" value="${esc(trip.departure?.time || '')}"/></div><div class="form-group trip-full-field" ><label>Ponto de encontro</label><input class="input" name="depPlace" value="${esc(trip.departure?.place || '')}"/></div>
        <div class="form-group"><label>Data de retorno</label><input class="input" type="date" name="retDate" value="${esc(trip.returnTrip?.date || '')}"/></div><div class="form-group"><label>Hora</label><input class="input" type="time" name="retTime" value="${esc(trip.returnTrip?.time || '')}"/></div><div class="form-group trip-full-field" ><label>Local de retorno</label><input class="input" name="retPlace" value="${esc(trip.returnTrip?.place || '')}"/></div>
      </div></div>
      </section>
      <section class="trip-config-section"><h2>Pacotes e adicionais</h2>
      <div class="card"><label class="opt-chip"><input type="checkbox" name="manageLodging" ${trip.manageLodging?'checked':''}/> Gerenciar hospedagem e quartos (opcional)</label><div class="card-header"><div><div class="card-title">Pacotes</div><div class="card-subtitle">Cada pacote tem preço, preço de sócio, vagas e o que inclui (o ônibus liga o mapa de assentos)</div></div><button type="button" class="btn btn-secondary btn-sm" id="pkAdd">+ Pacote</button></div><div class="stack-16" id="pkList">${trip.packages.map(pkRow).join('')}</div></div>
      <div class="card"><div class="card-header"><div class="card-title">Adicionais</div><button type="button" class="btn btn-secondary btn-sm" id="adAdd">+ Adicional</button></div><div class="stack-16">${(trip.addons || []).map(adRow).join('') || '<p class="text-dim">Camiseta, abadá, seguro…</p>'}</div></div>
      </section>
      ${restitutionCard(ctx.state, trip)}
      <section class="trip-config-section"><h2>Documentos e prazos</h2><div class="card"><div class="card-header"><div class="card-title">Inscrições e prazos</div></div>
        ${toggleRow('active', 'Inscrições abertas', 'Mostra o botão de inscrição na página pública', trip.active)}
        ${toggleRow('published', 'Mostrar no site', 'A viagem aparece na aba Viagens do site', trip.published !== false)}
        ${toggleRow('allowWaitlist', 'Lista de espera', 'Quando um pacote lota, novas inscrições entram na fila e sobem sozinhas se alguém cancelar', trip.allowWaitlist !== false)}
        ${toggleRow('askShirt', 'Pedir tamanho de camiseta', '', trip.askShirt !== false)}${toggleRow('askModalities', 'Pedir modalidades que vai jogar', '', trip.askModalities !== false)}${toggleRow('askHealth', 'Pedir informações de saúde e contato de emergência', '', trip.askHealth !== false)}
        <div class="form-grid trip-space-top-12" ><div class="form-group"><label>Abrir em</label><input class="input" type="date" name="salesStart" value="${esc(trip.salesStart || '')}"/></div><div class="form-group"><label>Encerrar em</label><input class="input" type="date" name="salesEnd" value="${esc(trip.salesEnd || '')}"/></div><div class="form-group"><label>Prazo dos documentos</label><input class="input" type="date" name="docsDeadline" value="${esc(trip.docsDeadline || '')}"/></div><div class="form-group"><label>Prazo da comissão</label><input class="input" type="date" name="committeeDeadline" value="${esc(trip.committeeDeadline || '')}"/></div><div class="form-group"><label>Parcelas máximas</label><select class="input" name="maxInstallments">${[1, 2, 3, 4, 5, 6].map(n => `<option ${Number(trip.maxInstallments) === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
        <div class="form-group"><label>Política de cancelamento</label><textarea class="input" name="refundPolicy" rows="2">${esc(trip.refundPolicy || '')}</textarea></div>
        <div class="form-group"><label>Mensagem depois da inscrição</label><textarea class="input" name="postPurchaseMsg" rows="2">${esc(trip.postPurchaseMsg || '')}</textarea></div></div>
        <div class="card"><div class="card-header"><div class="card-title">Documentos exigidos</div><button type="button" class="btn btn-secondary btn-sm" id="dcAdd">+ Documento</button></div><div class="stack-16">${(trip.requiredDocs || []).map(dcRow).join('')}</div></div></section>
      ${photoManagerHtml(trip.photos || [], { cover: trip.image || '-', title: 'Fotos da viagem', hint: 'Antes da viagem, mostre edições anteriores; depois, as fotos da galera. Aparecem na página pública.' })}
      <div class="trip-config-footer"><button type="button" class="btn ${trip.cancelled ? 'btn-secondary' : 'btn-danger'}" id="tcCancel">${trip.cancelled ? 'Reativar viagem' : 'Cancelar viagem'}</button><button class="btn btn-primary">Salvar configurações</button></div>
    </form>`,
    bind(root) {
      const collect = () => {
        const f = root.querySelector('#tcForm'); const fd = new FormData(f);
        ['name', 'kind', 'city', 'venue', 'organizer', 'organizerEmail', 'startDate', 'endDate', 'description', 'salesStart', 'salesEnd', 'docsDeadline', 'committeeDeadline', 'refundPolicy', 'postPurchaseMsg'].forEach(k => trip[k] = String(fd.get(k) ?? '').trim());
        ['active', 'published', 'allowWaitlist', 'askShirt', 'askModalities', 'askHealth', 'manageLodging'].forEach(k => trip[k] = fd.get(k) === 'on');
        trip.maxInstallments = Number(fd.get('maxInstallments')) || 1;
        if (fd.has('imageFit')) trip.imageFit = fd.get('imageFit') === 'contain' ? 'contain' : 'cover';
        const px = root.querySelector('#tcPosX'), py = root.querySelector('#tcPosY'); if (px && py) trip.imagePos = `${px.value}% ${py.value}%`;
        trip.departure = { date: fd.get('depDate'), time: fd.get('depTime'), place: fd.get('depPlace') }; trip.returnTrip = { date: fd.get('retDate'), time: fd.get('retTime'), place: fd.get('retPlace') };
        trip.restitutionConfig = { enabled: fd.get('restEnabled') === 'on', dateFrom: fd.get('restFrom') || '', dateTo: fd.get('restTo') || '', freqMode: fd.get('restMode') === 'count' ? 'count' : 'pct', minPct: Math.min(100, Math.max(1, Number(fd.get('restPct')) || 75)), minCount: Math.max(1, Number(fd.get('restCount')) || 4), minTrainingsOccurred: Math.max(1, Number(fd.get('restOccurred')) || 1), poliatletaMinTeams: Math.max(2, Number(fd.get('restPoli')) || 2), calcMode: fd.get('restCalc') === 'fixed' ? 'fixed' : 'package_diff', fixedAmounts: { 'Atleta/Ritmista': money(fd.get('restFixedAtleta') || '0'), Poliatleta: money(fd.get('restFixedPoli') || '0') }, teamIds: fd.getAll('restTeams') };
        f.querySelectorAll('[data-pk]').forEach(row => { const p = trip.packages.find(x => x.id === row.dataset.pk); row.querySelectorAll('[data-f]').forEach(i => { const k = i.dataset.f; p[k] = i.type === 'checkbox' ? i.checked : ['price', 'socioPrice', 'pixFeePct', 'cardFeePct'].includes(k) ? money(i.value) : k === 'capacity' ? Number(i.value) || 0 : i.value; }); });
        f.querySelectorAll('[data-ad]').forEach(row => { const a = trip.addons.find(x => x.id === row.dataset.ad); row.querySelectorAll('[data-f]').forEach(i => a[i.dataset.f] = i.dataset.f === 'price' ? money(i.value) : i.value); });
        f.querySelectorAll('[data-dc]').forEach(row => { const d = trip.requiredDocs.find(x => x.id === row.dataset.dc); row.querySelectorAll('[data-f]').forEach(i => d[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value); });
      };
      const keep = (fn) => () => { collect(); fn(); if(persist()===false)return; ctx.rerender(); };
      root.querySelector('#tcForm').addEventListener('submit', (e) => { e.preventDefault(); collect(); if (trip.endDate && trip.startDate && trip.endDate < trip.startDate) return toast('A data de fim é antes do início.', 'error'); if(persist()===false)return; toast('Configurações salvas.'); ctx.rerender(); });
      root.querySelector('#pkAdd').addEventListener('click', keep(() => trip.packages.push({ id: uid('pk'), name: 'Novo pacote', desc: '', price: 0, socioPrice: 0, includesBus: false, includesLodging: false, capacity: 0, active: false })));
      root.querySelectorAll('[data-pkdel]').forEach(b => b.addEventListener('click', () => { const p = trip.packages.find(x => x.id === b.dataset.pkdel); if (pkgSold(trip, p)) return toast('Esse pacote já tem inscritos. Desmarque “À venda” em vez de remover.', 'error'); keep(() => { trip.packages = trip.packages.filter(x => x !== p); })(); }));
      root.querySelector('#adAdd').addEventListener('click', keep(() => (trip.addons = trip.addons || []).push({ id: uid('ad'), name: 'Camiseta oficial', price: 60 })));
      root.querySelectorAll('[data-addel]').forEach(b => b.addEventListener('click', keep(() => { trip.addons = trip.addons.filter(x => x.id !== b.dataset.addel); })));
      root.querySelector('#dcAdd').addEventListener('click', keep(() => trip.requiredDocs.push({ id: uid('doc'), label: 'Novo documento', required: true })));
      root.querySelectorAll('[data-dcdel]').forEach(b => b.addEventListener('click', keep(() => { trip.requiredDocs = trip.requiredDocs.filter(x => x.id !== b.dataset.dcdel); })));
      root.querySelector('#tcImg').addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; collect(); trip.image = await compressImage(f, 1400, 0.8); if(persist()===false)return; toast('Capa atualizada.'); ctx.rerender(); });
      root.querySelector('#tcImgDel')?.addEventListener('click', keep(() => { trip.image = ''; trip.imagePos = ''; }));
      const tcPos = () => { const pv = root.querySelector('#tcPosPrev'); if (pv) pv.style.objectPosition = `${root.querySelector('#tcPosX').value}% ${root.querySelector('#tcPosY').value}%`; };
      root.querySelector('#tcPosX')?.addEventListener('input', tcPos); root.querySelector('#tcPosY')?.addEventListener('input', tcPos);
      trip.photos = trip.photos || []; bindPhotoManager(root, trip.photos, () => { collect(); if(persist()===false)return; toast('Fotos atualizadas.'); ctx.rerender(); }, { toast, onCover: (u) => { trip.image = u; } });
      root.querySelector('#tcCancel').addEventListener('click', keep(() => { trip.cancelled = !trip.cancelled; if (trip.cancelled) trip.active = false; toast(trip.cancelled ? 'Viagem cancelada e inscrições fechadas.' : 'Viagem reativada.'); }));
    }
  };
}
