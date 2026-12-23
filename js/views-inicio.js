import {copyText} from './ui.js';
import {commitLocal} from './local-commit.js';
import {financeRoutine} from './views-financeiro.js';
import {renderWorkOps} from './views-diretoria.js';
/* Início (painel da diretoria) e Agenda.
   Início: cabeçalho, indicadores, pendências e próximos 14 dias, votação e lojinha.
   Agenda: navegação real por mês, visão mês/semana/lista, filtros por categoria, eventos e viagens juntos,
   treinos opcionais, detalhes do dia e exportação .ics para Google Agenda / iPhone. */
import { fmtBRL, totalBalance, esc, siteUrl } from './store.js';
import { MONTHS, WEEKDAYS, WEEKDAYS_LONG, parseDate, todayIso, downloadText, sum } from './ui.js';
import { eventStatus, eventDateLabel, orderFinance } from './events-core.js';
import { tripStatus, tripDateLabel, docStatus } from './trips-core.js';
import { memberStatus, canSeeBalance, queueSalesRecon, allowedRoutes, visibleEvents } from './members-core.js';

const pad2 = (n) => String(n).padStart(2, '0');
const isoOf = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoOf(d); };
const dShort = (iso) => { const d = new Date(iso + 'T12:00:00'); return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3).toLowerCase()}`; };
const stripEmoji = (s) => String(s || '').replace(/^[\p{Extended_Pictographic}\uFE0F\u200D]+\s*/u, '');

export const AG_CATS = { Evento: '#ef4444', Viagem: '#f97316', Esportes: '#10b981', Gestão: '#8b5cf6', Reunião: '#3b82f6', Lojinha: '#eab308', Outro: '#64748b' };
const catColor = (c) => AG_CATS[c] || AG_CATS.Outro;

/* Junta tudo o que acontece entre duas datas (ISO, inclusivas). */
export function agendaItems(state, from, to, { trainings = false } = {}) {
  const out = [];
  for (const a of state.agenda || []) if (a.date >= from && a.date <= to) out.push({ key: 'ag:' + a.id, date: a.date, time: a.time || '', title: a.title, cat: a.category || 'Outro', place: a.location || '', src: 'agenda', ref: a.id, vis: a.visibility || '',department:a.department||'Geral' });
  for (const ev of state.events || []) {
    const d = parseDate(ev.startAt); if (!d || ev.cancelled) continue; const iso = isoOf(d);
    if (iso >= from && iso <= to) out.push({ key: 'ev:' + ev.id, date: iso, time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}`, title: ev.name, cat: 'Evento', place: ev.location || '', src: 'event', ref: ev.id });
  }
  for (const t of state.trips || []) {
    if (t.cancelled || !t.startDate) continue; const end = t.endDate || t.startDate;
    const dep = t.departure || {};
    if (dep.date && dep.date >= from && dep.date <= to && dep.date !== t.startDate) out.push({ key: `trd:${t.id}`, date: dep.date, time: dep.time || '', title: `🚌 Saída • ${t.name}`, cat: 'Viagem', place: dep.place || '', src: 'trip', ref: t.id, main: true });
    for (let d = t.startDate > from ? t.startDate : from; d <= end && d <= to; d = addDays(d, 1)) out.push({ key: `tr:${t.id}:${d}`, date: d, time: d === t.startDate && dep.date === d ? (dep.time || '') : '', title: d === t.startDate ? `${t.name} • começa` : `${t.name} (dia ${Math.round((new Date(d) - new Date(t.startDate)) / 864e5) + 1})`, cat: 'Viagem', place: t.city || '', src: 'trip', ref: t.id, main: d === t.startDate });
  }
  if (trainings) for (const sp of state.sports || []) for (const s of sp.schedule || []) {
    for (let d = from; d <= to; d = addDays(d, 1)) if (new Date(d + 'T12:00:00').getDay() === Number(s.weekday)) out.push({ key: `sp:${sp.id}:${d}:${s.start}`, date: d, time: s.start || '', title: `${sp.icon || '🏅'} Treino ${sp.name}`, cat: 'Esportes', place: sp.location || '', src: 'sport', ref: sp.id });
  }
  for(const t of state.boardTasks||[]) if(t.status!=='Concluída' && t.due>=from && t.due<=to) out.push({key:'task:'+t.id,date:t.due,time:'',title:'Prazo: '+t.title,cat:'Gestão',place:t.department||'',src:'task',ref:t.id,vis:'Privado (Diretoria)',department:t.department||'Geral'});
  const seen = new Set(); const norm = (t) => String(t).toLowerCase().replace(/[^a-z0-9à-ú]/g, '');
  return out.filter(i => { const k = i.date + '|' + norm(i.title); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
}

/* Tudo que precisa de alguém da diretoria, com atalho para resolver. */
export function pendencias(state) {
  const today = todayIso(); const list = [];
  const add = (n, icon, title, hint, go, tone = 'warning', meta = {}) => {
    if (n > 0) list.push({ id: [go[0], go[1], icon, ...Object.values(go[2] || {})].join('|'), n, icon, title, hint, go, tone, ...meta });
  };
  const lateBoard=(state.boardTasks||[]).filter(t=>t.status!=='Concluída'&&t.due&&t.due<today);
  add(lateBoard.length,'📋','Tarefas da diretoria atrasadas',lateBoard.slice(0,2).map(t=>t.title).join(', '),['agenda','tarefas'],'danger');
  const pendOrders = (state.orders || []).filter(o => o.status === 'Pendente');
  add(pendOrders.length, '🛍️', 'Pedidos da Lojinha aguardando pagamento', `${fmtBRL(sum(pendOrders, o => o.total))} em aberto`, ['lojinha', 'pedidos']);
  const toPick = (state.orders || []).filter(o => o.status === 'Aprovado' && (o.lineItems || []).some(li => !li.pickedUp));
  add(toPick.length, '📦', 'Pedidos pagos esperando retirada', 'Marque a entrega no balcão', ['lojinha', 'retirada'], 'info');
  const memReq = (state.members || []).filter(m => m.status === 'Pendente');
  add(memReq.length, '🪪', 'Pedidos de associação para aprovar', memReq.slice(0, 2).map(m => m.name).join(', ') + (memReq.length > 2 ? '…' : ''), ['membros', 'pedidos']);
  for (const ev of state.events || []) { if (eventStatus(ev) !== 'Próximo') continue; const p = (ev.orders || []).filter(o => o.status === 'Pendente'); add(p.length, '🎟️', `Ingressos pendentes • ${ev.name}`, fmtBRL(sum(p, o => o.total)) + ' em aberto', ['eventos', 'pedidos', { activeEventId: ev.id }]); }
  for (const t of state.trips || []) {
    if (tripStatus(t) === 'Já rolou' || t.cancelled) continue; const regs = (t.registrations || []).filter(r => r.status !== 'Cancelada');
    add(regs.filter(r => docStatus(t, r) === 'Em análise').length, '📄', `Documentos para conferir • ${t.name}`, 'RG, atestado e termo enviados', ['viagens', 'documentos', { activeTripId: t.id }]);
    const late = (t.tasks || []).filter(k => !k.done && k.due && k.due < today);
    add(late.length, '⏰', `Tarefas atrasadas • ${t.name}`, late.map(k => k.text).slice(0, 2).join(', '), ['viagens', 'tarefas', { activeTripId: t.id }], 'danger', { due: late.map(k => k.due).sort()[0] });
    if (t.committeeDeadline && t.committeeDeadline >= today && t.committeeDeadline <= addDays(today, 10)) add(1, '🏁', `Prazo da comissão em ${dShort(t.committeeDeadline)} • ${t.name}`, 'Envie a lista de atletas', ['viagens', 'inscricoes', { activeTripId: t.id }], 'danger', { due: t.committeeDeadline });
  }
  const rb = (state.reimbursements || []).filter(r => r.status === 'Pendente' || r.status === 'Aprovado');
  add(rb.length, '💸', 'Reembolsos para aprovar ou pagar', `${fmtBRL(sum(rb, r => r.amount))} no total`, ['financeiro', 'reembolsos']);
  const lateInst = (state.events || []).flatMap(e => (e.orders || []).filter(o => o.status === 'Aprovado').flatMap(o => (o.installments || []).filter(i => i.status !== 'Pago' && i.due < todayIso()).map(i => ({ e, o, i }))));
  const reviewProofs = [
    ...(state.events || []).flatMap(e => (e.orders || []).flatMap(o => (o.installments || []).filter(i => i.status === 'Em análise'))),
    ...(state.paymentLinks || []).filter(l => l.status === 'Em análise')
  ];
  add(reviewProofs.length, '📎', 'Comprovantes de Pix enviados nos links', 'Confira e aprove o recebimento', ['financeiro', 'receber'], 'info');
  add(lateInst.length, '🗓️', 'Parcelas do Pix atrasadas', `${fmtBRL(sum(lateInst, x => x.i.amount))} para cobrar`, ['financeiro', 'receber'], 'danger', { due: lateInst.map(x => x.i.due).sort()[0] });
  const recon = (state.reconciliations || []).filter(r => r.status === 'Pendente');
  add(recon.length, '🏦', 'Pagamentos para conciliar', fmtBRL(sum(recon, r => Math.abs(r.amount || 0))) + ' para conferir no extrato', ['financeiro', 'conciliacao'], 'warning');
  add((state.sportRequests || []).filter(r => r.status === 'Pendente').length, '🏅', 'Pedidos para entrar em times', 'Atletas esperando aprovação', ['esportes', 'solicitacoes'], 'info');
  const renewal = (state.members || []).filter(m => memberStatus(m) === 'Ativo' && /^\d{4}-\d{2}-\d{2}$/.test(m.validUntil || '') && m.validUntil <= addDays(today, 30));
  add(renewal.length, '📅', 'Associações a vencer', 'Próximos 30 dias', ['membros', 'lista'], 'warning', { due: renewal.map(m => m.validUntil).sort()[0] });
  const low = (state.accounts || []).filter(a => a.active !== false).reduce((s, a) => s + Number(a.balance || 0), 0);
  if (canSeeBalance(state) && state.finSettings?.lowBalanceAlert && low < state.finSettings.lowBalanceAlert) add(1, '⚠️', 'Saldo abaixo do alerta', `${fmtBRL(low)} em caixa`, ['financeiro', 'relatorios'], 'danger');
  return list;
}

function monthSales(state, key) {
  const shop = sum((state.orders || []).filter(o => o.status === 'Aprovado' && String(o.createdAt || '').startsWith(key)), o => o.total);
  let ev = 0; for (const e of state.events || []) ev += sum((e.orders || []).filter(o => o.status === 'Aprovado' && String(o.createdAt || '').startsWith(key)), o => orderFinance(o).paidNet);
  let tr = 0; for (const t of state.trips || []) for (const r of t.registrations || []) tr += sum((r.payments || []).filter(p => String(p.date || p.at || '').startsWith(key)), p => p.amount);
  const soc = sum((state.transactions || []).filter(t => t.category === 'Sócios' && String(t.date || '').startsWith(key) && t.amount > 0), t => t.amount);
  return { shop, ev, tr, soc, total: shop + ev + tr + soc };
}

/* ---------- Votação (cartões de escolha + botão Votar) ---------- */
let pollChoice = '';
let urnaShowResult = false;
const pollOpen = (p) => p && !p.closed && !(p.endsAt && p.endsAt < todayIso());
const pollTotal = (p) => sum(p.options, o => o.votes) + Number(p.blank || 0);

function urnaHtml(poll) {
  if (!poll) return `<div class="dash-empty"><strong>Nenhuma votação ativa</strong><p>Crie uma votação para a turma ou para a diretoria: chapas, temas de festa, cor da camiseta.</p><button type="button" class="btn btn-primary btn-sm" id="btnNewPoll2">+ Nova votação</button></div>`;
  const total = pollTotal(poll); const open = pollOpen(poll);
  const voted = poll.votedOptionId; const showRes = urnaShowResult || voted || !open;
  if (showRes) {
    const rows = [...poll.options.map((o, i) => ({ n: i + 1, label: o.label, v: o.votes, id: o.id })), { n: '—', label: 'Branco', v: Number(poll.blank || 0), id: 'branco' }];
    const max = Math.max(...rows.map(r => r.v));
    return `<div class="urna-results">${rows.map(r => { const pct = total ? Math.round(r.v / total * 100) : 0; return `<div class="urna-res ${voted === r.id ? 'mine' : ''} ${r.v === max && max > 0 ? 'lead' : ''}"><span class="urna-num">${r.n}</span><div class="dash-res-body"><div class="dash-res-line"><span>${esc(r.label)}${voted === r.id ? ' • seu voto' : ''}</span><span class="tabular">${pct}% <span class="text-dim">(${r.v})</span></span></div><div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div></div></div>`; }).join('')}
      <p class="dash-note">${total} votos${poll.endsAt ? ` • ${open ? 'encerra' : 'encerrou'} em ${poll.endsAt.split('-').reverse().join('/')}` : ''}${!open ? ' • votação encerrada' : ''}</p>
      ${open && !voted ? '<button type="button" class="btn btn-secondary btn-xs dash-back" id="urnaBack">Voltar para a votação</button>' : ''}</div>`;
  }
  return `<div class="vote">
    <div class="vote-opts" role="radiogroup">${poll.options.map(o => `<button type="button" class="vote-opt ${pollChoice === o.id ? 'on' : ''}" role="radio" aria-checked="${pollChoice === o.id}" data-vote-opt="${o.id}"><span class="vote-radio"></span><span class="vote-label">${esc(o.label)}</span></button>`).join('')}
      <button type="button" class="vote-opt vote-blank ${pollChoice === 'branco' ? 'on' : ''}" role="radio" aria-checked="${pollChoice === 'branco'}" data-vote-opt="branco"><span class="vote-radio"></span><span class="vote-label">Voto em branco</span></button></div>
    <div class="vote-foot"><button type="button" class="btn btn-primary" id="voteGo" ${pollChoice ? '' : 'disabled'}>Votar</button><button type="button" class="btn btn-ghost btn-sm" id="urnaPeek">Ver parcial</button><span class="dash-note dash-vote-count">${total} voto${total === 1 ? '' : 's'} até agora</span></div>
  </div>`;
}

let dashShowAll = false;
const severity = { danger: 0, warning: 1, info: 2 };

export function renderDashboard(ctx) {
  const { state, navigate, persist, openModal, closeModal, toast } = ctx;
  state.polls = state.polls || []; state.agenda = state.agenda || [];
  const viewAs = sessionStorage.getItem('metralha_view_as') || '';
  const allowed = allowedRoutes(state, viewAs);
  const finance = allowed.has('financeiro'), members = allowed.has('membros'), shop = allowed.has('lojinha');

  const scoped = { ...state, events: visibleEvents(state) };
  const org = state.orgs.find(o => o.id === state.activeOrgId) || state.orgs[0];
  const today = todayIso(); const now = new Date();
  const month = MONTHS[now.getMonth()].toLowerCase();

  const upcomingEv = (allowed.has('eventos') ? scoped.events : []).filter(e => eventStatus(e) === 'Próximo' && parseDate(e.startAt));
  const upcomingTr = (allowed.has('viagens') ? state.trips || [] : []).filter(t => tripStatus(t) === 'Próxima' && t.startDate);
  const nextThing = [...upcomingEv.map(e => ({ kind: 'Próximo evento', name: e.name, when: parseDate(e.startAt), label: eventDateLabel(e), go: ['eventos', 'geral', { activeEventId: e.id }] })), ...upcomingTr.map(t => ({ kind: 'Próxima viagem', name: t.name, when: new Date(t.startDate + 'T12:00:00'), label: tripDateLabel(t), go: ['viagens', 'geral', { activeTripId: t.id }] }))].sort((a, b) => a.when - b.when)[0];
  const calendarDay = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
  const daysTo = nextThing ? Math.max(0, calendarDay(nextThing.when) - calendarDay(now)) : null;

  const kpis = [];
  if (finance && canSeeBalance(state)) {
    const balance = totalBalance(state), accounts = (state.accounts || []).filter(a => a.active !== false).length;
    kpis.push(`<button type="button" class="dash-kpi" data-go="financeiro|extrato"><span class="dash-kpi-label">Saldo em caixa</span><strong class="dash-kpi-value tabular ${balance >= 0 ? 'text-success' : 'text-danger'}">${fmtBRL(balance)}</strong><span class="dash-kpi-meta">${accounts} conta${accounts === 1 ? ' ativa' : 's ativas'} • ver extrato</span></button>`);
  }
  if (finance) {
    const sales = monthSales(scoped, today.slice(0, 7));
    const prev = monthSales(scoped, isoOf(new Date(now.getFullYear(), now.getMonth() - 1, 15)).slice(0, 7));
    const delta = prev.total ? Math.round((sales.total - prev.total) / prev.total * 100) : null;
    kpis.push(`<button type="button" class="dash-kpi" data-go="financeiro|relatorios"><span class="dash-kpi-label">Receita de ${month}${delta !== null ? `<span class="badge badge-${delta >= 0 ? 'success' : 'danger'}">${delta >= 0 ? '+' : ''}${delta}%</span>` : ''}</span><strong class="dash-kpi-value tabular">${fmtBRL(sales.total)}</strong><span class="dash-kpi-meta">Mês anterior: ${fmtBRL(prev.total)}</span></button>`);
  }
  if (members) {
    const actives = (state.members || []).filter(m => memberStatus(m) === 'Ativo');
    const expiring = actives.filter(m => m.validUntil && m.validUntil <= addDays(today, 30)).length;
    kpis.push(`<button type="button" class="dash-kpi" data-go="membros|lista"><span class="dash-kpi-label">Associados ativos</span><strong class="dash-kpi-value tabular">${actives.length}</strong><span class="dash-kpi-meta ${expiring ? 'text-warning' : ''}">${expiring ? `${expiring} vence${expiring === 1 ? '' : 'm'} em 30 dias` : 'Nenhum vencendo em 30 dias'}</span></button>`);
  }
  if (allowed.has('eventos') || allowed.has('viagens')) {
    kpis.push(nextThing
      ? `<button type="button" class="dash-kpi" data-go-next="1"><span class="dash-kpi-label">${nextThing.kind}<span class="badge badge-accent">${daysTo === 0 ? 'Hoje' : `Em ${daysTo} dia${daysTo > 1 ? 's' : ''}`}</span></span><strong class="dash-kpi-value dash-kpi-days tabular">${daysTo === 0 ? 'Hoje' : `${daysTo} dia${daysTo > 1 ? 's' : ''}`}</strong><strong class="dash-kpi-value dash-kpi-name">${esc(nextThing.name)}</strong><span class="dash-kpi-meta">${esc(nextThing.label)}</span></button>`
      : `<div class="dash-kpi dash-kpi-static"><span class="dash-kpi-label">Próximo evento</span><strong class="dash-kpi-value dash-kpi-name">Nada marcado</strong>${allowed.has('eventos') ? '<button type="button" class="dash-link" data-go="eventos|lista">Criar evento</button>' : ''}</div>`);
  }

  /* Pendências: o mais grave primeiro e, na mesma gravidade, o prazo mais próximo. */
  const pend = pendencias(scoped).filter(p => allowed.has(p.go[0]));
  if (finance && canSeeBalance(state)) {
    const routine = financeRoutine(state, today, 7);
    if (routine.outgoing > 0) pend.unshift({ n: 1, title: 'Contas a pagar em 7 dias', hint: fmtBRL(routine.outgoing), go: ['financeiro', 'pagar'], tone: 'warning', due: routine.scope.filter(x => x.kind === 'out').map(x => x.due).sort()[0] });
  }
  pend.sort((a, b) => severity[a.tone] - severity[b.tone] || (a.due || '9999').localeCompare(b.due || '9999'));
  const pendTotal = sum(pend, p => p.n);
  const pendRows = (dashShowAll ? pend : pend.slice(0, 5)).map((p, i) => `<div class="dash-pend-row tone-${p.tone}"><div class="dash-pend-text"><strong>${esc(p.title)}</strong><span>${esc(p.hint)}</span></div><span class="dash-pend-n tabular">${p.n}</span><button type="button" class="btn btn-secondary btn-xs" data-pend="${i}">Resolver</button></div>`).join('');

  const week = agendaItems({ ...scoped, agenda: allowed.has('agenda') ? state.agenda : [], events: allowed.has('eventos') ? scoped.events : [], trips: allowed.has('viagens') ? state.trips : [] }, today, addDays(today, 13), { trainings: false });
  const byDay = {}; for (const it of week.slice(0, 6)) (byDay[it.date] = byDay[it.date] || []).push(it);
  const rest = week.length - Math.min(week.length, 6);

  const poll = state.polls.find(p => pollOpen(p)) || state.polls[0];
  const orders = state.orders || [];
  const approved = orders.filter(o => o.status === 'Aprovado');
  const online = state.storeConfig?.isOnline !== false;
  const metric = (label, value) => `<div><span>${label}</span><strong class="tabular">${value}</strong></div>`;
  const hr = now.getHours(); const hello = hr < 12 ? 'Bom dia' : hr < 18 ? 'Boa tarde' : 'Boa noite';
  const firstName = String(state.user.name || '').split(' ')[0];

  return {
    html: `
      <header class="dash-header">
        <div>
          <h1>${hello}, ${esc(firstName)}</h1>
          <p>${WEEKDAYS_LONG[now.getDay()]}, ${now.getDate()} de ${month} • ${esc(org.name)} • ${pendTotal ? `${pendTotal} pendência${pendTotal > 1 ? 's' : ''} em aberto` : 'Tudo em dia'}</p>
        </div>
        <div class="dash-header-actions">
          <a class="btn btn-secondary" id="dashOpenPublic" href="${siteUrl()}/?aba=inicio" target="_blank" rel="noopener">Abrir site</a>
          ${allowed.has('maquininha') || shop ? '<button type="button" class="btn btn-primary" id="dashGoPdv">Abrir PDV</button>' : ''}
        </div>
      </header>

      ${kpis.length ? `<div class="dash-kpis">${kpis.join('')}</div>` : ''}

      <div class="dash-grid dash-inicio">
        <div class="dash-col">
        <section class="card dash-card dash-pendencias">
          <div class="card-header"><div><div class="card-title">Pendências prioritárias</div><div class="card-subtitle">Itens que precisam de ação agora</div></div>${pendTotal ? `<span class="badge badge-neutral tabular">${pendTotal}</span>` : ''}</div>
          ${pend.length ? `<div class="dash-pend">${pendRows}</div>` : '<div class="dash-empty"><strong>Tudo em dia</strong><p>Nenhuma pendência nas suas áreas agora.</p></div>'}
          ${pend.length > 5 ? `<button type="button" class="btn btn-ghost btn-sm dash-show-all" id="dashShowAll" aria-expanded="${dashShowAll}">${dashShowAll ? 'Mostrar menos' : `Ver todas (${pend.length})`}</button>` : ''}
        </section>
        </div>
        <div class="dash-col">
        <section class="card dash-card dash-semana">
          <div class="card-header"><div><div class="card-title">Próximos 14 dias</div><div class="card-subtitle">Agenda, eventos e viagens</div></div>${allowed.has('agenda') ? '<div class="dash-card-actions"><button type="button" class="btn btn-secondary btn-xs" id="dashAddAg">+ Compromisso</button><button type="button" class="btn btn-ghost btn-xs" data-go="agenda|">Agenda completa</button></div>' : ''}</div>
          ${week.length ? `<div class="dash-week">${Object.entries(byDay).map(([d, items]) => `<div class="dash-day ${d === today ? 'today' : ''}"><div class="dash-day-h">${d === today ? 'Hoje' : d === addDays(today, 1) ? 'Amanhã' : dShort(d)}</div>${items.map(it => `<button type="button" class="dash-ag" style="--c:${catColor(it.cat)}" data-ag-open="${esc(it.src)}|${esc(it.ref)}"><span class="dash-ag-t tabular">${esc(it.time || '—')}</span><span class="dash-ag-title">${esc(stripEmoji(it.title))}</span><span class="dash-ag-cat">${esc(it.cat)}</span></button>`).join('')}</div>`).join('')}${rest ? `<p class="dash-note">+${rest} compromisso${rest > 1 ? 's' : ''} na agenda completa</p>` : ''}</div>` : '<div class="dash-empty"><strong>Semana livre</strong><p>Nada marcado nos próximos 14 dias.</p></div>'}
        </section>

        ${shop ? `<section class="card dash-card dash-loja">
          <div class="card-header"><div><div class="card-title">Lojinha da Metralha</div><div class="card-subtitle">${(state.products || []).length} produtos cadastrados</div></div><span class="badge badge-${online ? 'success' : 'neutral'}">${online ? 'Loja no ar' : 'Pausada'}</span></div>
          <div class="dash-shop-metrics">
            ${metric('Faturamento aprovado', fmtBRL(sum(approved, o => o.total)))}
            ${metric('Pedidos aprovados', approved.length)}
            ${metric('A conferir', orders.filter(o => o.status === 'Pendente').length)}
            ${metric('Aguardando retirada', approved.filter(o => (o.lineItems || []).some(li => !li.pickedUp)).length)}
          </div>
          <div class="dash-card-foot"><button type="button" class="btn btn-secondary btn-sm" id="dashCopyStore">Copiar link da loja</button><button type="button" class="btn btn-primary btn-sm" data-go="lojinha|produtos">Abrir Lojinha</button></div>
        </section>` : ''}

        <section class="card dash-card dash-poll">
          <div class="card-header">
            <div><div class="card-title">Votação</div><div class="card-subtitle">${poll ? `${esc(poll.audience || 'Toda a turma')} • ${pollOpen(poll) ? 'aberta' : 'encerrada'}` : 'Urna da Metralha'}</div></div>
            <div class="dash-card-actions">
              ${state.polls.some(pollOpen) ? '<button type="button" class="btn btn-ghost btn-xs" id="btnNewPoll" title="Encerre a votação ativa para criar outra">Encerre a ativa</button>' : '<button type="button" class="btn btn-primary btn-xs" id="btnNewPoll">+ Nova</button>'}
              <details class="act-menu"><summary class="btn btn-secondary btn-xs">⋯ Opções</summary><div class="act-menu-pop">${poll ? `<button type="button" class="btn btn-ghost btn-xs" id="btnEditPoll">Editar</button>${pollOpen(poll) ? '<button type="button" class="btn btn-ghost btn-xs" id="btnClosePoll">Encerrar</button>' : ''}` : ''}<button type="button" class="btn btn-ghost btn-xs" id="btnPollHistory">Histórico (${state.polls.length})</button>${poll ? '<button type="button" class="btn btn-danger btn-xs" id="btnDelPoll">Apagar</button>' : ''}</div></details>
            </div>
          </div>
          ${poll ? `<p class="dash-question">${esc(poll.question)}</p>` : ''}
          ${poll && pollOpen(poll) && !poll.votedOptionId ? `<div class="dash-vote-closed"><button type="button" class="btn btn-primary btn-sm" id="dashVoteOpen">Votar</button><button type="button" class="btn btn-ghost btn-sm" id="dashVotePeek">Ver parcial</button><span class="dash-note">${pollTotal(poll)} votos até agora</span></div>` : ''}
          <div id="urnaWrap" class="${poll && pollOpen(poll) && !poll.votedOptionId ? 'dobravel' : ''}">${urnaHtml(poll)}</div>
        </section>
        </div>
      </div>
    `,
    bind(root) {
      const go = (route, sub, set) => { if (!allowed.has(route)) return; if (set) Object.assign(state, set); navigate(route, sub || null); };
      root.querySelector('#dashGoPdv')?.addEventListener('click', () => allowed.has('maquininha') ? navigate('maquininha', 'cobrar') : navigate('lojinha', 'pdv'));
      root.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { const [r, s] = b.dataset.go.split('|'); go(r, s); }));
      root.querySelector('[data-go-next]')?.addEventListener('click', () => go(...nextThing.go));
      root.querySelectorAll('[data-pend]').forEach(b => {
        const open = () => go(...pend[+b.dataset.pend].go);
        b.addEventListener('click', open);
        b.closest('.dash-pend-row').addEventListener('click', e => { if (!e.target.closest('button,a,.person-link')) open(); });
      });
      /* No computador a votação começa fechada, para as duas colunas fecharem juntas. */
      root.querySelector('#dashVoteOpen')?.addEventListener('click', e => { e.currentTarget.closest('.dash-poll').classList.add('aberta'); });
      root.querySelector('#dashVotePeek')?.addEventListener('click', e => { e.currentTarget.closest('.dash-poll').classList.add('aberta'); root.querySelector('#urnaPeek')?.click(); });
      root.querySelector('#dashShowAll')?.addEventListener('click', () => { dashShowAll = !dashShowAll; ctx.rerender(); document.getElementById('dashShowAll')?.focus({ preventScroll: true }); });
      root.querySelector('#dashCopyStore')?.addEventListener('click', () => copyText(siteUrl() + '/?aba=loja', toast));
      root.querySelectorAll('[data-ag-open]').forEach(el => el.addEventListener('click', () => {
        const [src, ref] = el.dataset.agOpen.split('|');
        if (src === 'event') go('eventos', 'geral', { activeEventId: ref });
        else if (src === 'trip') go('viagens', 'geral', { activeTripId: ref });
        else if (src === 'task') go('agenda', 'tarefas');
        else if (src === 'agenda') {
          const a = state.agenda.find(x => x.id === ref);
          if (a?.meetingId) go('agenda', 'reunioes'); else agendaForm(ctx, a);
        }
      }));
      root.querySelector('#dashAddAg')?.addEventListener('click', () => agendaForm(ctx, null, today));

      /* Urna */
      const redrawUrna = () => { const w = root.querySelector('#urnaWrap'); w.innerHTML = urnaHtml(poll); bindUrna(); };
      const bindUrna = () => {
        root.querySelectorAll('[data-vote-opt]').forEach(b => b.addEventListener('click', () => { pollChoice = b.dataset.voteOpt; redrawUrna(); }));
        root.querySelector('#voteGo')?.addEventListener('click', () => {
          if (!pollChoice) { toast('Escolha uma opção para votar.'); return; }
          const opt = pollChoice === 'branco' ? null : poll.options.find(o => o.id === pollChoice);
          if (pollChoice !== 'branco' && !opt) { toast('Opção inválida.'); return; }
          if (opt) { opt.votes += 1; poll.votedOptionId = opt.id; } else { poll.blank = Number(poll.blank || 0) + 1; poll.votedOptionId = 'branco'; }
          (poll.log = poll.log || []).unshift({ at: new Date().toISOString(), by: state.user.name, option: opt ? opt.label : 'Branco' });
          pollChoice = ''; if(persist()===false)return;
          const w = root.querySelector('#urnaWrap'); w.innerHTML = '<div class="vote-done"><div class="vote-done-ico dash-check"></div><strong>Voto registrado!</strong></div>'; setTimeout(() => { urnaShowResult = true; redrawUrna(); urnaShowResult = false; }, 900);
          toast('Voto registrado!');
        });
        root.querySelector('#urnaPeek')?.addEventListener('click', () => { urnaShowResult = true; redrawUrna(); urnaShowResult = false; });
        root.querySelector('#urnaBack')?.addEventListener('click', () => { urnaShowResult = false; redrawUrna(); });
        root.querySelector('#btnNewPoll2')?.addEventListener('click', () => openPollForm(null));
      };
      const openPollForm = (existing = null) => {
        openModal(existing ? 'Editar votação' : 'Nova votação', `
          <form id="pollForm">
            <div class="form-group"><label class="form-label">Pergunta</label><input class="input" name="q" required value="${esc(existing?.question || '')}" placeholder="Ex.: Qual tema para a próxima festa?" /></div>
            <div class="form-group"><label class="form-label">Opções (uma por linha, cada uma vira um cartão de escolha)</label><textarea class="textarea" name="opts" rows="5" required>${esc(existing ? existing.options.map(o => o.label).join('\n') : 'Chapa Selva Tricolor\nChapa Renovação Metralha')}</textarea><span class="field-help">O voto em branco já vem na votação, não precisa colocar.</span></div>
            <div class="grid-2">
              <div class="form-group"><label class="form-label">Quem vota</label><select class="select" name="aud">${['Toda a turma', 'Diretoria', 'Associados'].map(v => `<option ${existing?.audience === v ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
              <div class="form-group"><label class="form-label">Encerra em</label><input class="input" type="date" name="ends" value="${esc(existing?.endsAt || '')}"/></div>
            </div>
            <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button type="submit" class="btn btn-primary">${existing ? 'Salvar' : 'Publicar votação'}</button></div>
          </form>`, (m) => {
          m.querySelector('#pollForm').addEventListener('submit', e => {
            e.preventDefault(); const fd = new FormData(e.target);
            const lines = String(fd.get('opts')).split('\n').map(s => s.trim()).filter(Boolean).filter(l => !/^voto em branco$|^branco$/i.test(l));
            if (lines.length < 2) { toast('Coloque pelo menos duas opções.'); return; }
            const data = { question: String(fd.get('q')).trim(), audience: fd.get('aud'), endsAt: fd.get('ends') || '' };
            if (existing) { Object.assign(existing, data); existing.options = lines.map((l, i) => ({ id: existing.options[i]?.id || 'o-' + Date.now() + i, label: l, votes: existing.options[i]?.votes || 0 })); }
            else state.polls.unshift({ id: 'poll-' + Date.now(), ...data, createdAt: new Date().toISOString(), votedOptionId: null, blank: 0, closed: false, options: lines.map((l, i) => ({ id: 'o-' + i, label: l, votes: 0 })) });
            pollChoice = ''; if(persist()===false)return; closeModal(); toast(existing ? 'Votação atualizada!' : 'Votação publicada!'); ctx.rerender();
          });
        });
      };
      bindUrna();
      root.querySelector('#btnNewPoll')?.addEventListener('click', () => { if (state.polls.some(pollOpen)) { toast('Já existe uma votação ativa. Encerre ela para criar outra: assim ninguém se perde entre duas urnas.'); return; } openPollForm(null); });
      root.querySelector('#btnEditPoll')?.addEventListener('click', () => poll && openPollForm(poll));
      root.querySelector('#btnClosePoll')?.addEventListener('click', () => { poll.closed = true; poll.closedAt = new Date().toISOString(); if(persist()===false)return; toast('Votação encerrada. Resultado final na tela.'); ctx.rerender(); });
      root.querySelector('#btnDelPoll')?.addEventListener('click', () => {
        openModal('Apagar votação', `<p>Apagar "<strong>${esc(poll.question)}</strong>" e os ${pollTotal(poll)} votos? Não dá para desfazer.</p><div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-danger" id="okDelPoll">Apagar</button></div>`, (m) => m.querySelector('#okDelPoll').addEventListener('click', () => { state.polls = state.polls.filter(p => p.id !== poll.id); if(persist()===false)return; closeModal(); toast('Votação apagada.'); ctx.rerender(); }));
      });
      root.querySelector('#btnPollHistory')?.addEventListener('click', () => {
        openModal('Histórico de votações', `<div class="stack-16">${state.polls.length ? state.polls.map(pl => { const tot = pollTotal(pl); const win = [...pl.options].sort((a, b) => b.votes - a.votes)[0]; return `<div class="card dash-hist"><div class="dash-hist-row"><div><strong>${esc(pl.question)}</strong><div class="dash-note">${tot} votos • ${pollOpen(pl) ? 'aberta' : 'encerrada'}${win && tot ? ` • ${pollOpen(pl) ? 'liderando' : 'venceu'}: <strong>${esc(win.label)}</strong>` : ''}</div></div><div class="dash-card-actions">${!pollOpen(pl) ? `<button class="btn btn-secondary btn-xs" data-reopen="${pl.id}">Reabrir</button>` : ''}<button class="btn btn-ghost btn-xs" data-csv="${pl.id}">CSV</button><button class="btn btn-danger btn-xs" data-del-hist-poll="${pl.id}">Apagar</button></div></div></div>`; }).join('') : '<p class="text-dim">Nenhuma votação.</p>'}</div><div class="modal-footer"><button class="btn btn-primary" data-close-modal>Fechar</button></div>`, (m) => {
          m.querySelectorAll('[data-del-hist-poll]').forEach(b => b.addEventListener('click', () => { state.polls = state.polls.filter(x => x.id !== b.dataset.delHistPoll); if(persist()===false)return; closeModal(); toast('Votação apagada.'); ctx.rerender(); }));
          m.querySelectorAll('[data-reopen]').forEach(b => b.addEventListener('click', () => { const pl = state.polls.find(x => x.id === b.dataset.reopen); pl.closed = false; pl.endsAt = ''; state.polls = [pl, ...state.polls.filter(x => x !== pl)]; if(persist()===false)return; closeModal(); ctx.rerender(); }));
          m.querySelectorAll('[data-csv]').forEach(b => b.addEventListener('click', () => { const pl = state.polls.find(x => x.id === b.dataset.csv); const rows = [['Número', 'Opção', 'Votos'], ...pl.options.map((o, i) => [i + 1, o.label, o.votes]), ['', 'Branco', pl.blank || 0]]; downloadText(`votacao-${pl.id}.csv`, rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n'), 'text/csv;charset=utf-8'); }));
        });
      });
    }
  };
}

/* ---------- Agenda ---------- */
let agDay = todayIso(), agDept = '';
let agCursor = null; // 'YYYY-MM'
let agView = 'mes';
let agCats = null;
let agTrainings = false;

function agendaForm(ctx, existing = null, defaultDate = todayIso()) {
  const { state, persist, openModal, closeModal, toast } = ctx;
  openModal(existing ? 'Editar compromisso' : 'Novo compromisso', `
    <form id="agendaForm">
      <div class="form-group"><label class="form-label">Título</label><input class="input" name="title" required value="${esc(existing?.title || '')}" placeholder="Ex.: Reunião da diretoria" /></div>
      <div class="grid-2">
        <div class="form-group"><label class="form-label">Data</label><input class="input" type="date" name="date" value="${esc(existing?.date || defaultDate)}" required /></div>
        <div class="form-group"><label class="form-label">Horário</label><input class="input" type="time" name="time" value="${esc(existing?.time || '19:00')}" /></div>
      </div>
      <div class="grid-2">
        <div class="form-group"><label class="form-label">Local</label><input class="input" name="location" value="${esc(existing?.location || 'Sede Metralha — UFMT')}" /></div>
        <div class="form-group"><label class="form-label">Quem vê</label><select class="select" name="visibility">${['Toda a turma', 'Privado (Diretoria)', 'Público'].map(v => `<option ${existing?.visibility === v ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      </div>
      <div class="grid-2">
        <div class="form-group"><label class="form-label">Categoria</label><select class="select" name="category">${Object.keys(AG_CATS).filter(c => c !== 'Viagem').map(c => `<option ${existing?.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">Repetir</label><select class="select" name="repeat" ${existing ? 'disabled' : ''}><option value="0">Não repete</option><option value="7">Toda semana (8x)</option><option value="14">A cada 15 dias (6x)</option><option value="30">Todo mês (6x)</option></select></div>
      </div>
      <div class="form-group"><label class="form-label">Diretoria responsável</label><select class="select" name="department">${['Geral',...Object.keys(state.rolePerms||{})].map(x=>`<option ${x===existing?.department?'selected':''}>${esc(x)}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Observações</label><textarea class="textarea" name="notes" rows="2">${esc(existing?.notes || '')}</textarea></div>
      <div class="toggle-row"><div><strong>📲 Avisar no WhatsApp ao salvar</strong><div class="text-dim" style="font-size:12px;">${existing?.notifiedAt ? `Já avisado em ${new Date(existing.notifiedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}. Marque de novo só se mudou algo.` : 'Abre o WhatsApp com a mensagem pronta para mandar no grupo (1 aviso por compromisso).'}</div></div><label class="switch"><input type="checkbox" name="notify" ${existing?.notifiedAt ? '' : ''}/><span class="switch-track"></span></label></div>
      <div class="modal-footer">${existing ? '<button type="button" class="btn btn-danger" id="agDel" style="margin-right:auto;">Apagar</button>' : ''}<button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button type="submit" class="btn btn-primary">${existing ? 'Salvar' : 'Salvar compromisso'}</button></div>
    </form>`, (m) => {
    m.querySelector('#agendaForm').addEventListener('submit', e => {
      e.preventDefault(); const fd = new FormData(e.target);
      const payload = { title: String(fd.get('title')).trim(), date: fd.get('date'), time: fd.get('time') || '', category: fd.get('category'), location: fd.get('location') || '', visibility: fd.get('visibility'), department:fd.get('department'), notes: fd.get('notes') || '' };
      if(!payload.title||!payload.date){toast('Informe título e data.');return;}
      let target=existing;
      try{commitLocal(state,persist,()=>{if (existing) Object.assign(existing, payload);
      else {
        const rep = Number(fd.get('repeat') || 0); const times = rep === 7 ? 8 : rep ? 6 : 1; const group = rep ? 'rep-' + Date.now() : '';
        for (let i = 0; i < times; i++) {
          let date = payload.date;
          if (rep === 30) { const d = new Date(payload.date + 'T12:00:00'); const day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+i);d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));date=isoOf(d); } else date = addDays(payload.date, rep * i);
          const item={ id: 'ag-' + Date.now() + '-' + i, ...payload, date, group };state.agenda.push(item);if(i===0)target=item;
        }
      }
      if(fd.get('notify')&&target)target.notifiedAt=new Date().toISOString();
      });}catch(err){toast(err.message);return;}
      if (fd.get('notify')) {
        const d = new Date(payload.date + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
        const msg = `📅 *${payload.title}*\n🗓️ ${d}${payload.time ? ' às ' + payload.time : ''}${payload.location ? '\n📍 ' + payload.location : ''}${payload.notes ? '\n\n' + payload.notes : ''}\n\n— Diretoria Metralha 🦁`;
        window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener');
      }
      closeModal(); toast(existing ? 'Compromisso atualizado!' : 'Compromisso salvo!'); ctx.rerender();
    });
    m.querySelector('#agDel')?.addEventListener('click', () => {
      const same = existing.group ? state.agenda.filter(a => a.group === existing.group && a.date >= existing.date).length : 1;
      try{commitLocal(state,persist,()=>{state.agenda=state.agenda.filter(a=>a.id!==existing.id);});}catch(err){toast(err.message);return;} closeModal(); toast(same > 1 ? 'Apagado só este dia. Os outros da série continuam.' : 'Compromisso apagado.'); ctx.rerender();
    });
  });
}

function icsFor(items) {
  const esc2 = (s) => String(s || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Atletica Metralha//Agenda//PT-BR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Metralha'];
  for (const it of items) {
    const d = it.date.replace(/-/g, '');
    lines.push('BEGIN:VEVENT', `UID:${it.key.replace(/[^a-z0-9-]/gi, '')}@metralha`, `DTSTAMP:${stamp}`);
    if (it.time) { const t = it.time.replace(':', '') + '00'; const end = new Date(`${it.date}T${it.time}:00`); end.setHours(end.getHours() + 2); lines.push(`DTSTART:${d}T${t}`, `DTEND:${isoOf(end).replace(/-/g, '')}T${pad2(end.getHours())}${pad2(end.getMinutes())}00`); }
    else lines.push(`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${addDays(it.date, 1).replace(/-/g, '')}`);
    lines.push(`SUMMARY:${esc2(it.title)}`, `LOCATION:${esc2(it.place)}`, `CATEGORIES:${esc2(it.cat)}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

function agendaTabs(ctx,active){return `<div class="subtabs">${[['calendario','Calendário'],['tarefas','Tarefas'],['reunioes','Reuniões']].map(([id,l])=>`<button class="subtab-btn ${id===active?'active':''}" data-ag-tab="${id}">${l}</button>`).join('')}</div>`;}
function bindAgendaTabs(root,ctx){root.querySelectorAll('[data-ag-tab]').forEach(b=>b.onclick=()=>ctx.navigate('agenda',b.dataset.agTab));}
export function renderAgenda(ctx) {
 if(['tarefas','reunioes'].includes(ctx.subtab)){const v=renderWorkOps(ctx,ctx.subtab);return {html:`<div class="page-hero"><div><h1>Agenda</h1><p>Tarefas, reuniões e calendário da diretoria</p></div></div>${agendaTabs(ctx,ctx.subtab)}${v.html}`,bind(root){bindAgendaTabs(root,ctx);v.bind(root);}};}
  const { state, navigate, openModal, closeModal, toast } = ctx;
  state.agenda = state.agenda || [];
  const today = todayIso();
  if (!agCursor) agCursor = today.slice(0, 7);
  if (!agCats) agCats = new Set(Object.keys(AG_CATS));
  const [Y, M] = agCursor.split('-').map(Number);
  const first = new Date(Y, M - 1, 1); const daysIn = new Date(Y, M, 0).getDate();
  const gridStart = addDays(isoOf(first), -first.getDay());
  const gridEnd = addDays(gridStart, 41);
  const monthFrom = isoOf(first), monthTo = isoOf(new Date(Y, M - 1, daysIn));
  const viewFrom=agView==='dia'?agDay:agView==='semana'?addDays(agDay,-new Date(agDay+'T12:00:00').getDay()):gridStart;
  const viewTo=agView==='dia'?agDay:agView==='semana'?addDays(viewFrom,6):gridEnd;
  const all = agendaItems(state, viewFrom, viewTo, { trainings: agTrainings }).filter(i=>!agDept||i.department===agDept);
  const items = all.filter(i => agCats.has(i.cat));
  const byDay = {}; for (const it of items) (byDay[it.date] = byDay[it.date] || []).push(it);
  const inMonth = items.filter(i => ['dia','semana'].includes(agView)||i.date >= monthFrom && i.date <= monthTo);
  const counts = {}; for (const i of all.filter(i => i.date >= monthFrom && i.date <= monthTo)) counts[i.cat] = (counts[i.cat] || 0) + 1;

  let body = '';
  if (agView === 'mes') {
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = addDays(gridStart, i); const inM = d.slice(0, 7) === agCursor; const list = byDay[d] || [];
      cells.push(`<div class="cal-day ${inM ? '' : 'out'} ${d === today ? 'today' : ''}" data-cal-date="${d}"><span class="cal-day-num">${Number(d.slice(8))}</span>${list.slice(0, 3).map(it => `<span class="cal-pill" style="--c:${catColor(it.cat)}" title="${esc(it.time + ' ' + it.title)}">${it.time ? esc(it.time) + ' ' : ''}${esc(it.title)}</span>`).join('')}${list.length > 3 ? `<span class="cal-more">+${list.length - 3}</span>` : ''}</div>`);
    }
    body = `<div class="calendar-grid">${WEEKDAYS.map(w => `<div class="cal-weekday">${w}</div>`).join('')}${cells.join('')}</div>`;
  } else {
    const groups = {}; for (const it of inMonth) (groups[it.date] = groups[it.date] || []).push(it);
    body = Object.keys(groups).length ? `<div class="ag-list">${Object.entries(groups).map(([d, list]) => `<div class="ag-list-day ${d < today ? 'past' : ''}"><div class="ag-list-date"><strong>${Number(d.slice(8))}</strong><span>${WEEKDAYS[new Date(d + 'T12:00:00').getDay()]}</span></div><div style="flex:1;display:grid;gap:6px;">${list.map(it => `<div class="ag-item" style="--c:${catColor(it.cat)}" data-ag-item="${esc(it.src)}|${esc(it.ref)}"><span class="tabular ag-item-t">${esc(it.time || 'dia todo')}</span><div style="flex:1;min-width:0;"><strong>${esc(it.title)}</strong><div class="text-dim" style="font-size:12px;">${esc(it.place)}${it.vis ? ' • ' + esc(it.vis) : ''}</div></div><span class="badge badge-neutral">${esc(it.cat)}</span></div>`).join('')}</div></div>`).join('')}</div>` : '<div class="empty-state"><div class="empty-icon">📅</div><strong>Nada neste mês</strong><p class="text-dim">Use “+ Novo compromisso” ou mude os filtros.</p></div>';
  }

  return {
    html: `
      <div class="page-hero"><div><h1>Agenda</h1><p>Reuniões, festas, viagens e treinos num lugar só • exporte para o Google Agenda ou iPhone</p></div><div class="hero-actions"><button class="btn btn-glass" id="agIcs">Exportar .ics</button><button class="btn btn-white" id="addAgendaBtn">+ Novo compromisso</button></div></div>
      ${agendaTabs(ctx,'calendario')}<div class="card">
        <div class="ag-toolbar">
          <div class="ag-nav"><button class="btn btn-secondary btn-sm" id="agPrev" aria-label="Mês anterior">‹</button><h2 class="ag-title">${['dia','semana'].includes(agView)?dShort(viewFrom)+(agView==='semana'?' – '+dShort(viewTo):''):MONTHS[M - 1]+' '+Y}</h2><button class="btn btn-secondary btn-sm" id="agNext" aria-label="Próximo mês">›</button><button class="btn btn-ghost btn-sm" id="agToday">Hoje</button></div>
          <div class="ag-views">${[['mes', 'Mês'], ['semana','Semana'],['dia','Dia'],['lista', 'Lista']].map(([k, l]) => `<button class="chip ${agView === k ? 'active' : ''}" data-ag-view="${k}">${l}</button>`).join('')}</div>
        </div>
        <div class="ops-tools"><select class="select" id="agDept"><option value="">Todas as diretorias</option>${['Geral',...Object.keys(state.rolePerms||{})].map(d=>`<option ${d===agDept?'selected':''}>${esc(d)}</option>`).join('')}</select></div><div class="ag-filters">${Object.keys(AG_CATS).map(c => `<button class="ag-cat ${agCats.has(c) ? 'on' : ''}" data-ag-cat="${c}" style="--c:${AG_CATS[c]}"><span class="dot" style="background:${AG_CATS[c]}"></span>${c}${counts[c] ? ` <span class="text-dim">${counts[c]}</span>` : ''}</button>`).join('')}<label class="ag-cat" style="cursor:pointer;"><input type="checkbox" id="agTrain" ${agTrainings ? 'checked' : ''}/> Mostrar treinos semanais</label></div>
        ${body}
      </div>
    `,
    bind(root) {
      bindAgendaTabs(root,ctx);root.querySelector('#agDept').onchange=e=>{agDept=e.target.value;ctx.rerender();};
      const move = (n) => { if(['dia','semana'].includes(agView)){agDay=addDays(agDay,n*(agView==='dia'?1:7));agCursor=agDay.slice(0,7);ctx.rerender();return;} const d = new Date(Y, M - 1 + n, 1); agCursor = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; ctx.rerender(); };
      root.querySelector('#agPrev').addEventListener('click', () => move(-1));
      root.querySelector('#agNext').addEventListener('click', () => move(1));
      root.querySelector('#agToday').addEventListener('click', () => { agCursor = today.slice(0, 7); agDay=today; ctx.rerender(); toast('Mostrando hoje.'); });
      root.querySelectorAll('[data-ag-view]').forEach(b => b.addEventListener('click', () => { if(!['dia','semana'].includes(agView))agDay=agCursor===today.slice(0,7)?today:monthFrom;agView = b.dataset.agView; ctx.rerender(); }));
      root.querySelectorAll('[data-ag-cat]').forEach(b => b.addEventListener('click', () => { const c = b.dataset.agCat; agCats.has(c) ? agCats.delete(c) : agCats.add(c); ctx.rerender(); }));
      root.querySelector('#agTrain').addEventListener('change', (e) => { agTrainings = e.target.checked; if (agTrainings) agCats.add('Esportes'); ctx.rerender(); });
      root.querySelector('#addAgendaBtn').addEventListener('click', () => agendaForm(ctx, null, agCursor === today.slice(0, 7) ? today : monthFrom));
      root.querySelector('#agIcs').addEventListener('click', () => {
        const future = agendaItems(state, today, addDays(today, 365), { trainings: false }).filter(i => agCats.has(i.cat) && !(i.src === 'trip' && !i.main) && i.vis !== 'Privado (Diretoria)');
        if(downloadText('agenda-metralha.ics', icsFor(future), 'text/calendar;charset=utf-8')) toast(`${future.length} compromissos exportados. Abra o arquivo para adicionar à sua agenda.`);
      });
      const openItem = (src, ref) => {
        if (src === 'agenda') {const a=state.agenda.find(a=>a.id===ref);if(a?.meetingId){closeModal();return navigate('agenda','reunioes');}return agendaForm(ctx,a);} if(src==='task'){closeModal();return navigate('agenda','tarefas');}
        closeModal();
        if (src === 'event') { state.activeEventId = ref; navigate('eventos', 'geral'); }
        else if (src === 'trip') { state.activeTripId = ref; navigate('viagens', 'programacao'); }
        else if (src === 'sport') navigate('esportes', 'calendario');
      };
      root.querySelectorAll('[data-ag-item]').forEach(el => el.addEventListener('click', () => openItem(...el.dataset.agItem.split('|'))));
      root.querySelectorAll('[data-cal-date]').forEach(el => el.addEventListener('click', () => {
        const d = el.dataset.calDate; const list = byDay[d] || [];
        if (!list.length) return agendaForm(ctx, null, d);
        openModal(dShort(d), `<div style="display:grid;gap:8px;">${list.map(it => `<button class="ag-item" style="--c:${catColor(it.cat)};text-align:left;" data-day-item="${esc(it.src)}|${esc(it.ref)}"><span class="tabular ag-item-t">${esc(it.time || 'dia todo')}</span><div style="flex:1;min-width:0;"><strong>${esc(it.title)}</strong><div class="text-dim" style="font-size:12px;">${esc(it.place)}${it.src !== 'agenda' ? ' • abrir no módulo' : ''}</div></div><span class="badge badge-neutral">${esc(it.cat)}</span></button>`).join('')}</div><div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Fechar</button><button class="btn btn-primary" id="dayAdd">+ Compromisso neste dia</button></div>`, (m) => {
          m.querySelectorAll('[data-day-item]').forEach(b => b.addEventListener('click', () => openItem(...b.dataset.dayItem.split('|'))));
          m.querySelector('#dayAdd').addEventListener('click', () => agendaForm(ctx, null, d));
        });
      }));
    }
  };
}

