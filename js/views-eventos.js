import { uploadProofFile } from './supabase.js';
import {updatePaymentProofStatus} from './supabase.js';
import {openReceiptReview} from './receipt-review.js';
import {commitLocal} from './local-commit.js';
import {doorSearchMatches} from './events-core.js';
import {renderEventOps} from './views-operacao.js';
import {postTx} from './members-core.js';
import {duplicateEvent,validateEventReservation,doorEligibility,doorHistory,transferTicket} from './events-core.js';
/* Eventos: tipos de ingresso com lotes em ordem e virada automática, combos, pedidos com comprovante e titulares,
   portaria por ingresso, PDV em 3 passos, promoters, financeiro do evento e configurações com prévia. */
import { visibleEvents, eventScope } from './members-core.js';
import { fmtBRL, esc, renderQrSvg, siteUrl } from './store.js';
import { uid, todayIso, fmtDate, kpi, badge, statusBadge, toggleRow, emptyState, filterChips, waLink, downloadCsvRows, printDocument, pct, compressImage, readFileAsDataUrl, confirmDialog, openDrawer, closeDrawer, discountInput, bindSegs, readDiscount, discountLabel, applyDiscount, barChart, hbars, donutChart, copyText, toInputDateTime, parseDate, bindDragSort, sum, money, photoManagerHtml, bindPhotoManager, openProofModal, bindLiveSearch } from './ui.js';
import { attachProof, makePlan, creditAccount, recordSalePayment, buildPixBrCode, resolveReceivingPixAccount, proofBoxHtml, bindProof, needsProof, ticketKitHtml, bindTicketKit, installmentsHtml, bindInstallments, paidSoFar, installmentLink, MAX_INSTALLMENTS } from './sales-extras.js';
import { eventStatus, eventDateLabel, currentLot, lotState, lotPrice, eventStats, promoterStats, buildOrder, commitOrder, EVENT_FIN_CATEGORIES, eventDre, newEvent, comboAvailable, ticketUrl, ticketSig, parseTicketScan, ticketState, orderFinance, orderPayBadgesHtml } from './events-core.js';
import { viewPdvEventos } from './views-pdv.js';

let listFilter = 'Próximos';
let orderFilter = 'Todos';
let orderSearch = '';
let orderChannel = 'Todos os canais';
let doorSearch = '';
let doorFilter = 'Aguardando';
let doorMode = 'lista';
let doorAutoConfirm = false;
const TABS = [
  ['ingressos', 'Ingressos', ['geral', 'ingressos', 'analises']],
  ['pedidos', 'Pedidos', ['pedidos']],
  ['porta', 'Portaria', ['porta', 'operacao']],
  ['pdv', 'Ponto de venda', ['pdv']],
  ['promoters', 'Promoters', ['promoters']],
  ['financeiro', 'Financeiro & Config', ['financeiro', 'config']]
];
const SUBTABS = {
  ingressos: [['ingressos','Visão e Lotes'],['analises','Análises']],
  porta: [['porta','Check-in e Equipe'],['operacao','Operação e Pós-evento']],
  financeiro: [['financeiro','Financeiro'],['config','Configurações']]
};

export function renderEventos(ctx) {
  const { state, navigate } = ctx;
  let subtab = ctx.subtab || 'ingressos';
  if (subtab === 'externa') subtab = 'pdv';
  if (subtab === 'geral') subtab = 'ingressos';
  const vis = visibleEvents(state);
  const ev = vis.find(e => e.id === state.activeEventId) || vis[0];
  if (!ev) subtab = 'lista';
  const group = TABS.find(t => t[2].includes(subtab))?.[0] || 'ingressos';
  const views = { lista: viewList, ingressos: viewTickets, analises: viewOverview, pedidos: viewOrders, porta: viewDoor, pdv: (c, e) => viewPdvEventos(c, e?.id), promoters: viewPromoters, financeiro: viewFinance, operacao:renderEventOps, config: viewConfig };
  const v = (views[subtab] || viewTickets)(ctx, ev);
  const list = subtab === 'lista';
  const st = ev ? eventStatus(ev) : '';
  const header = list
    ? `<header class="event-header"><div><h1>Eventos e ingressos</h1><p>${vis.length} eventos${eventScope(state) ? ' • '+esc(eventScope(state)) : ''}</p></div><button class="btn btn-primary" id="evNew">+ Novo evento</button></header>`
    : `<header class="event-header"><div><div class="event-title"><h1>${esc(ev.name)}</h1>${badge(st, st==='Próximo'?'success':'neutral')}</div><p>${esc(eventDateLabel(ev))} • ${esc(ev.location)}</p></div><button class="btn btn-secondary" id="evSwitch">← Trocar evento</button></header>`;
  return {
    html: `<section class="events-admin">${header}${!list ? `<nav class="subtabs event-nav" aria-label="Eventos">${TABS.map(([id,label])=>`<button class="subtab-btn ${group===id?'active':''}" data-subtab="${id}">${label}${id==='pedidos'&&eventStats(ev).pending?' ('+eventStats(ev).pending+')':''}</button>`).join('')}</nav>${SUBTABS[group]?`<nav class="event-subnav" aria-label="Seções">${SUBTABS[group].map(([id,label])=>`<button type="button" class="event-tab ${subtab===id?'active':''}" aria-pressed="${subtab===id}" data-subtab="${id}">${label}</button>`).join('')}</nav>`:''}` : ''}${v.html}</section>`,
    bind(root) {
      root.querySelectorAll('[data-subtab]').forEach(b => b.addEventListener('click', () => navigate('eventos', b.dataset.subtab)));
      root.querySelector('#evSwitch')?.addEventListener('click', () => navigate('eventos', 'lista'));
      root.querySelector('#evNew')?.addEventListener('click', () => {
        const e = newEvent(state.user.name);
        ctx.openModal('Novo evento', `<form id="eventNewForm" class="event-form"><div class="form-group"><label class="form-label">Nome *</label><input class="input" name="name" required/></div><div class="form-group"><label class="form-label">Início *</label><input class="input" name="startAt" type="datetime-local" required value="${toInputDateTime(e.startAt)}"/></div><div class="form-group"><label class="form-label">Local *</label><input class="input" name="location" required value="${esc(e.location)}"/></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Criar evento</button></div></form>`, m=>{
          m.querySelector('#eventNewForm').onsubmit=event=>{
            event.preventDefault(); const f=new FormData(event.target);
            e.name=String(f.get('name')).trim(); if(!e.name)return ctx.toast('Informe o nome do evento.');
            e.startAt=new Date(f.get('startAt')).toISOString(); e.endAt=new Date(new Date(e.startAt).getTime()+6*3600000).toISOString(); e.location=String(f.get('location')).trim(); e.ownerRole=eventScope(state);
            state.events.unshift(e); state.activeEventId=e.id; if(ctx.persist()===false)return; ctx.closeModal(); ctx.toast('Evento criado! Complete os dados e abra as vendas.'); navigate('eventos','config');
          };
        });
      });
      v.bind?.(root);
      if(matchMedia('(max-width:767px)').matches) root.querySelector('.event-nav .active')?.scrollIntoView({inline:'center',block:'nearest'});
    }
  };
}

/* ---------------- Lista ---------------- */
function viewList(ctx) {
  const { state, persist, toast, navigate } = ctx;
  const VE = visibleEvents(state); const groups = { Próximos: VE.filter(e => eventStatus(e) === 'Próximo'), 'Já rolou': VE.filter(e => eventStatus(e) === 'Já rolou'), Cancelados: VE.filter(e => e.cancelled) };
  const list = groups[listFilter] || [];
  return {
    html: `${filterChips(Object.entries(groups).map(([k, v]) => ({ id: k, label: k, count: v.length })), listFilter)}
    ${list.length ? `<div class="event-list">${list.map(e => { const stats=eventStats(e); return `<article class="card event-list-row">
      <div class="event-list-cover ${e.image?'':'ph-stripes'}">${e.image?`<img src="${esc(e.image)}" alt="" style="object-position:${esc(e.imagePos||'50% 50%')}"/>`:''}</div>
      <div class="event-list-info"><div class="event-title"><strong>${esc(e.name)}</strong>${badge(eventStatus(e),eventStatus(e)==='Próximo'?'success':'neutral')}</div><div class="text-dim">${esc(eventDateLabel(e))} • ${esc(e.location)}</div><div class="event-list-stats">${stats.tickets} ingressos • ${fmtBRL(stats.revenue)}</div></div>
      <div class="event-actions"><button class="btn btn-primary" data-open-ev="${e.id}">Gerenciar</button><div class="event-secondary-actions"><button class="event-text-action" data-dup-ev="${e.id}">Duplicar</button><button class="event-text-action event-danger-action" data-del-ev="${e.id}">Excluir</button></div></div>
    </article>`; }).join('')}</div>` : emptyState('', 'Nenhum evento aqui', listFilter === 'Próximos' ? 'Crie um evento para começar a vender ingressos.' : 'Nada por enquanto.')}`,
    bind(root) {
      root.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => { listFilter = b.dataset.filter; ctx.rerender(); }));
      root.querySelectorAll('[data-open-ev]').forEach(b => b.addEventListener('click', () => { state.activeEventId = b.dataset.openEv; if(persist()===false)return; navigate('eventos', 'geral'); }));
      root.querySelectorAll('[data-dup-ev]').forEach(b => b.addEventListener('click', () => {
        const src = state.events.find(e => e.id === b.dataset.dupEv);
        const c=duplicateEvent(src);state.events.unshift(c);if(persist()===false)return;toast('Evento duplicado com lotes e combos, sem vendas ou acessos antigos.');ctx.rerender();
      }));
      root.querySelectorAll('[data-del-ev]').forEach(b => b.addEventListener('click', () => {
        const e = state.events.find(x => x.id === b.dataset.delEv);
        if(e.orders?.length||e.transactions?.length){toast('Evento com histórico: use cancelar ou fechar vendas.');return;}confirmDialog(ctx.openModal, ctx.closeModal, 'Apagar evento', `Apagar "${e.name}" com todos os pedidos e ingressos? Isso não pode ser desfeito.`, () => { state.events = state.events.filter(x => x.id !== e.id); if (state.activeEventId === e.id) state.activeEventId = state.events[0]?.id; if(persist()===false)return; toast('Evento apagado.'); ctx.rerender(); }, 'Apagar');
      }));
    }
  };
}

/* ---------------- Visão geral ---------------- */
function viewOverview(ctx, ev) {
  const s = eventStats(ev);
  const goal = pct(s.revenue, ev.goalRevenue || 1);
  const days = Object.entries(s.byDay).sort().slice(-14);
  const capLots = ev.ticketTypes.flatMap(t => t.lots.filter(l => !l.infinite)); const cap = sum(capLots, l => l.qty); const soldLots = sum(capLots, l => l.sold);
  return {
    html: `<div class="grid-4 event-section-gap">${kpi('Recebido em caixa', fmtBRL(s.revenue), s.receivable > 0 ? `+ ${fmtBRL(s.receivable)} a receber (${s.openOrders} parcelado(s))` : `${s.orders} pedidos aprovados`, 'success')}${kpi('Ingressos emitidos', s.tickets, cap ? `${soldLots} de ${cap} vagas dos lotes (${pct(soldLots, cap)}%)` : '')}${kpi('Ticket médio', fmtBRL(s.avg), s.receivable > 0 ? `total vendido ${fmtBRL(s.contracted)}` : 'por ingresso pago')}${kpi('Check-ins', `${s.checked}/${s.tickets}`, `${pct(s.checked, s.tickets)}% já entraram`)}</div>
    ${(s.receivable > 0 || s.inReviewInsts > 0) ? `<div class="card event-notice"><div><strong class="text-warning">Parcelamento ativo neste evento</strong><div class="text-muted event-text-small">Em caixa: <strong class="text-success tabular">${fmtBRL(s.revenue)}</strong> • Falta receber: <strong class="text-warning tabular">${fmtBRL(s.receivable)}</strong>${s.overdueInsts ? ` • <strong class="text-danger">${s.overdueInsts} parcela(s) atrasada(s)</strong>` : ''}${s.inReviewInsts ? ` • <strong class="text-accent">${s.inReviewInsts} comprovante(s) enviado(s) para aprovar</strong>` : ''}</div></div><button class="btn btn-secondary btn-sm" data-subtab="pedidos">Ver pedidos parcelados →</button></div>` : ''}
    <div class="card event-section-gap"><div class="card-header"><div><div class="card-title">Termômetro da meta</div><div class="card-subtitle">${fmtBRL(s.revenue)} de ${fmtBRL(ev.goalRevenue || 0)}</div></div><strong class="tabular event-metric-medium">${goal}%</strong></div><div class="thermo"><div class="thermo-fill" style="width:${Math.min(100, goal)}%"></div></div></div>
    <div class="grid-2 event-section-gap">
      <div class="card"><div class="card-header"><div class="card-title">Vendas por dia</div></div>${barChart(days.map(([d, v]) => ({ label: d.slice(8, 10) + '/' + d.slice(5, 7), values: [v] })), { names: ['Vendas'] })}</div>
      <div class="card"><div class="card-header"><div class="card-title">Receita por canal</div></div>${donutChart(Object.entries(s.byChannel).map(([k, v]) => ({ label: k, value: v })), { totalLabel: 'Receita' })}</div>
    </div>
    <div class="card"><div class="card-header"><div><div class="card-title">Lotes agora</div><div class="card-subtitle">O próximo lote entra sozinho quando o atual esgota ou a data acaba</div></div><button class="btn btn-secondary btn-sm" data-subtab="ingressos">Gerenciar ingressos</button></div>
      <div class="stack-16">${ev.ticketTypes.map(t => { const cur = currentLot(t, 'online') || currentLot(t, 'presencial'); return `<div class="product-item event-row-between"><div><strong>${esc(t.name)}</strong> <span class="text-dim event-meta">${(s.byType[t.name] || 0)} vendidos</span></div><div>${cur ? `${badge(cur.name, 'success')} <strong class="tabular">${fmtBRL(cur.price)}</strong>${cur.infinite ? '' : ` <span class="text-dim">• restam ${cur.qty - cur.sold}</span>`}` : badge('Esgotado / sem lote', 'danger')}</div></div>`; }).join('')}</div>
    </div>`
  };
}

/* ---------------- Ingressos (tipos, lotes, combos, cortesias) ---------------- */
function viewTickets(ctx, ev) {
  const stats=eventStats(ev);
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  return {
    html: `<div class="event-stack"><div class="grid-4 event-kpis">${kpi('Faturamento',fmtBRL(stats.revenue),stats.receivable?'A receber: '+fmtBRL(stats.receivable):'Recebido em caixa','success')}${kpi('Ingressos vendidos',stats.paidTickets)}${kpi('Pendentes',stats.pending,stats.openOrders+' pedidos parcelados')}${kpi('Ticket médio',fmtBRL(stats.avg))}</div><div class="card"><div class="card-header"><div class="card-title">Vendas por tipo</div></div>${Object.keys(stats.byType).length?hbars(Object.entries(stats.byType).map(([label,value])=>({label,value})),{fmt:v=>String(v)}):'<p class="text-dim">Nenhum ingresso vendido.</p>'}</div><div class="card"><div class="card-header"><div class="card-title">Venda de ingressos</div></div><div class="event-public-link"><input class="input" readonly value="${esc(siteUrl()+'/?evento='+encodeURIComponent(ev.id))}" aria-label="Link público"/><button class="btn btn-secondary" id="evCopyLink">Copiar</button><a class="btn btn-secondary" href="/?evento=${encodeURIComponent(ev.id)}" target="_blank" rel="noopener">Abrir</a></div>
        ${toggleRow('salesEnabled', 'Venda ativa', 'Fechar pausa o site, o PDV e os promoters.', ev.salesEnabled, 'data-evflag="salesEnabled"')}
        ${toggleRow('showInStore', 'Mostrar na lojinha', 'Aparece na aba Eventos.', ev.showInStore, 'data-evflag="showInStore"')}
      </div><div class="card"><div class="card-header"><div><div class="card-title">Combos (${ev.combos.length})</div><div class="card-subtitle">Pacotes com vários ingressos e limite de vendas</div></div><button class="btn btn-secondary btn-sm" id="cbNew">+ Novo combo</button></div>
        <div class="stack-16">${ev.combos.length ? ev.combos.map(c => `<div class="product-item event-row-between"><div><strong>${esc(c.name)}</strong> ${c.active ? (comboAvailable(ev, c) ? badge('À venda', 'success') : badge('Indisponível', 'warning')) : badge('Pausado', 'neutral')}<div class="text-dim event-meta">${c.items.map(i => `${i.qty}x ${esc(ev.ticketTypes.find(t => t.id === i.typeId)?.name || '?')}`).join(' + ')} • ${c.sold}${c.limit ? '/' + c.limit : ''} vendidos • <strong class="text-accent">${fmtBRL(c.price)}</strong></div></div><div class="event-compact-actions"><button class="btn btn-secondary btn-xs" data-edit-cb="${c.id}">Editar</button><button class="btn btn-ghost btn-xs" data-del-cb="${c.id}">Excluir</button></div></div>`).join('') : '<div class="text-dim event-text-body">Nenhum combo.</div>'}</div>
      </div><div class="card event-section-gap"><div class="card-header"><div><div class="card-title">Tipos de ingresso e lotes</div><div class="card-subtitle">Arraste os lotes para mudar a ordem de virada. Cada lote pode ter preço de sócio, datas e quantidade.</div></div><div class="event-button-group"><button class="btn btn-secondary btn-sm" id="tkCourtesy">+ Cortesia</button><button class="btn btn-primary btn-sm" id="tkNewType">+ Novo tipo</button></div></div>
      ${ev.ticketTypes.length ? ev.ticketTypes.map(t => `<div class="ticket-type">
        <div class="ticket-type-head"><div><strong>${esc(t.name)}</strong>${t.description ? `<div class="text-dim event-meta">${esc(t.description)}</div>` : ''}</div><div class="event-inline-actions"><button class="btn btn-ghost btn-xs" data-edit-type="${t.id}">Editar tipo</button><button class="btn btn-secondary btn-xs" data-new-lot="${t.id}">+ Lote</button><button class="btn btn-danger btn-xs" data-del-type="${t.id}">Apagar</button></div></div>
        <div class="lot-list" data-lots-of="${t.id}">${t.lots.map((l, i) => { const stt = lotState(t, l); const p = l.infinite ? 0 : pct(l.sold, l.qty); return `<div class="lot-row" data-drag-id="${l.id}"><span class="drag-handle">⋮⋮</span><span class="lot-order">${i + 1}</span><div class="event-lot-info"><div class="event-lot-title"><strong>${esc(l.name)}</strong>${badge(stt, stt.startsWith('Em venda') ? 'success' : stt === 'Esgotado' ? 'danger' : stt === 'Pausado' || stt === 'Encerrado' ? 'neutral' : 'warning')}${l.presencialOnly ? badge('Só presencial', 'warning') : ''}${l.infinite ? badge('Sem limite', 'accent') : ''}</div><div class="text-dim event-meta">${Number(l.socioDiscount?.value) ? ` • sócio ${fmtBRL(applyDiscount(l.price, l.socioDiscount))} (${discountLabel(l.socioDiscount)})` : ''}${l.startAt || l.endAt ? ` • ${l.startAt ? 'de ' + fmtDate(l.startAt, true) : ''} ${l.endAt ? 'até ' + fmtDate(l.endAt, true) : ''}` : ''}</div>${l.infinite ? '' : `<div class="progress-bar event-stock-progress"><div class="progress-fill" style="width:${p}%"></div></div>`}</div><div class="event-lot-value"><strong class="event-lot-price tabular">${fmtBRL(l.price)}</strong><span class="tabular text-muted">${l.sold}${l.infinite ? '' : '/' + l.qty} vendidos</span></div><div class="event-lot-actions"><button class="btn btn-secondary btn-xs" data-edit-lot="${t.id}|${l.id}">Editar</button><button class="btn btn-secondary btn-xs" data-lot-move="${t.id}|${l.id}|-1" ${i===0?'disabled':''} aria-label="Subir lote">↑</button><button class="btn btn-secondary btn-xs" data-lot-move="${t.id}|${l.id}|1" ${i===t.lots.length-1?'disabled':''} aria-label="Descer lote">↓</button><button class="btn btn-ghost btn-xs" data-del-lot="${t.id}|${l.id}">Excluir</button></div></div>`; }).join('') || '<div class="text-dim event-empty-line">Nenhum lote.</div>'}</div>
      </div>`).join('') : emptyState('', 'Nenhum tipo de ingresso', 'Crie Pista, Camarote, Open Bar…')}
    </div></div>`,
    bind(root) {
      root.querySelector('#evCopyLink')?.addEventListener('click',()=>copyText(siteUrl()+'/?evento='+encodeURIComponent(ev.id),toast));
      root.querySelectorAll('[data-lot-move]').forEach(b=>b.addEventListener('click',()=>{const [tid,lid,dir]=b.dataset.lotMove.split('|');const t=ev.ticketTypes.find(x=>x.id===tid);const i=t.lots.findIndex(l=>l.id===lid),j=i+Number(dir);if(i<0||j<0||j>=t.lots.length)return;[t.lots[i],t.lots[j]]=[t.lots[j],t.lots[i]];if(persist()===false)return;toast('Ordem dos lotes salva.');rerender();}));
      root.querySelectorAll('[data-evflag]').forEach(i => i.addEventListener('change', () => { ev[i.dataset.evflag] = i.checked; if(persist()===false)return; toast('Salvo!'); }));
      root.querySelectorAll('[data-lots-of]').forEach(list => bindDragSort(list, (ids) => { const t = ev.ticketTypes.find(x => x.id === list.dataset.lotsOf); t.lots.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); if(persist()===false)return; toast('Ordem dos lotes salva.'); rerender(); }));
      const typeModal = (t) => openModal(t ? 'Editar tipo de ingresso' : 'Novo tipo de ingresso', `<form id="ttForm"><div class="form-group"><label class="form-label">Nome *</label><input class="input" name="name" required value="${esc(t?.name || '')}" placeholder="Ex.: Pista, Camarote, Open Bar"/></div><div class="form-group"><label class="form-label">Descrição (aparece no site)</label><input class="input" name="description" value="${esc(t?.description || '')}"/></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (m) => m.querySelector('#ttForm').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); if (t) { t.name = fd.get('name'); t.description = fd.get('description'); } else ev.ticketTypes.push({ id: uid('tt'), name: fd.get('name'), description: fd.get('description'), lots: [] }); if(persist()===false)return; closeModal(); toast('Tipo salvo!'); rerender(); }));
      root.querySelector('#tkNewType')?.addEventListener('click', () => typeModal(null));
      root.querySelectorAll('[data-edit-type]').forEach(b => b.addEventListener('click', () => typeModal(ev.ticketTypes.find(t => t.id === b.dataset.editType))));
      root.querySelectorAll('[data-del-type]').forEach(b => b.addEventListener('click', () => { const t = ev.ticketTypes.find(x => x.id === b.dataset.delType); if (t.lots.some(l => l.sold)) { toast('Esse tipo já tem ingressos vendidos. Pause os lotes em vez de apagar.'); return; } ev.ticketTypes = ev.ticketTypes.filter(x => x !== t); if(persist()===false)return; rerender(); }));
      const lotModal = (t, l) => openModal(l ? `Editar ${esc(l.name)}` : `Novo lote — ${esc(t.name)}`, `<form id="lotForm" class="event-form"><div class="form-group"><label class="form-label">Nome *</label><input class="input" name="name" required value="${esc(l?.name || `${t.lots.length + 1}º Lote`)}"/></div><div class="event-lot-pricing"><div class="form-group"><label class="form-label">Preço (R$) *</label><input class="input" type="number" step="0.01" min="0" name="price" required value="${l?.price ?? ''}"/></div>
        ${discountInput('socio', l?.socioDiscount || { type: 'pct', value: 0 })}</div>
        <div class="grid-2"><div class="form-group"><label class="form-label">Quantidade</label><input class="input" type="number" min="0" name="qty" value="${l?.qty ?? 100}"/></div><div class="form-group event-check-field"><label class="chip"><input type="checkbox" name="infinite" ${l?.infinite ? 'checked' : ''}/> Sem limite de quantidade</label></div></div>
        <div class="grid-2"><div class="form-group"><label class="form-label">Começa a vender em</label><input class="input" type="datetime-local" name="startAt" value="${toInputDateTime(l?.startAt)}"/></div><div class="form-group"><label class="form-label">Para de vender em</label><input class="input" type="datetime-local" name="endAt" value="${toInputDateTime(l?.endAt)}"/></div></div>
        ${toggleRow('presencialOnly', 'Só presencial', 'Vende apenas no PDV e na portaria, não aparece no site.', !!l?.presencialOnly)}
        ${toggleRow('active', 'Lote ativo', 'Desligado, o lote é pulado na virada.', l ? l.active : true)}
        <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar lote</button></div></form>`, (m) => {
        bindSegs(m);
        m.querySelector('#lotForm').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); const data = { name: fd.get('name'), price: money(fd.get('price')), socioDiscount: readDiscount(fd, 'socio'), qty: Math.max(0, +fd.get('qty') || 0), infinite: !!fd.get('infinite'), startAt: fd.get('startAt'), endAt: fd.get('endAt'), presencialOnly: !!fd.get('presencialOnly'), active: !!fd.get('active') }; if (l) Object.assign(l, data); else t.lots.push({ id: uid('lot'), sold: 0, ...data }); if(persist()===false)return; closeModal(); toast('Lote salvo!'); rerender(); });
      });
      root.querySelectorAll('[data-new-lot]').forEach(b => b.addEventListener('click', () => lotModal(ev.ticketTypes.find(t => t.id === b.dataset.newLot), null)));
      root.querySelectorAll('[data-edit-lot]').forEach(b => b.addEventListener('click', () => { const [tid, lid] = b.dataset.editLot.split('|'); const t = ev.ticketTypes.find(x => x.id === tid); lotModal(t, t.lots.find(x => x.id === lid)); }));
      root.querySelectorAll('[data-del-lot]').forEach(b => b.addEventListener('click', () => { const [tid, lid] = b.dataset.delLot.split('|'); const t = ev.ticketTypes.find(x => x.id === tid); const l = t.lots.find(x => x.id === lid); if (l.sold) { toast('Lote com vendas: pause em vez de apagar.'); return; } t.lots = t.lots.filter(x => x !== l); if(persist()===false)return; rerender(); }));
      const comboModal = (c) => openModal(c ? 'Editar combo' : 'Novo combo', `<form id="cbForm"><div class="form-group"><label class="form-label">Nome *</label><input class="input" name="name" required value="${esc(c?.name || '')}" placeholder="Ex.: Combo Galera (4 pistas)"/></div><div class="grid-2"><div class="form-group"><label class="form-label">Preço do combo (R$)</label><input class="input" type="number" step="0.01" name="price" required value="${c?.price ?? ''}"/></div><div class="form-group"><label class="form-label">Limite de combos (0 = sem limite)</label><input class="input" type="number" min="0" name="limit" value="${c?.limit ?? 0}"/></div></div>
        <label class="form-label">Ingressos do combo</label>${ev.ticketTypes.map(t => `<div class="product-item event-row-between"><span>${esc(t.name)}</span><input class="input" type="number" min="0" max="20" name="q_${t.id}" value="${c?.items.find(i => i.typeId === t.id)?.qty || 0}" style="width:90px;"/></div>`).join('')}
        ${toggleRow('active', 'Combo à venda', '', c ? c.active : true)}<div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (m) => m.querySelector('#cbForm').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); const items = ev.ticketTypes.map(t => ({ typeId: t.id, qty: +fd.get('q_' + t.id) || 0 })).filter(i => i.qty); if (!items.length) { toast('Coloque pelo menos um ingresso no combo.'); return; } const data = { name: fd.get('name'), price: money(fd.get('price')), limit: +fd.get('limit') || 0, items, active: !!fd.get('active') }; if (c) Object.assign(c, data); else ev.combos.push({ id: uid('cb'), sold: 0, ...data }); if(persist()===false)return; closeModal(); toast('Combo salvo!'); rerender(); }));
      root.querySelector('#cbNew')?.addEventListener('click', () => comboModal(null));
      root.querySelectorAll('[data-edit-cb]').forEach(b => b.addEventListener('click', () => comboModal(ev.combos.find(c => c.id === b.dataset.editCb))));
      root.querySelectorAll('[data-del-cb]').forEach(b => b.addEventListener('click', () => { const c=ev.combos.find(x=>x.id===b.dataset.delCb); if(!c)return; if(c.sold||ev.orders.some(o=>o.items?.some(i=>i.kind==='combo'&&i.refId===c.id))){toast('Combo com histórico: desative em vez de excluir.');return;} confirmDialog(openModal,closeModal,'Excluir combo','Excluir '+c.name+'?',()=>{ev.combos=ev.combos.filter(x=>x!==c);if(persist()===false)return;toast('Combo excluído.');rerender();},'Excluir'); }));
      root.querySelector('#tkCourtesy')?.addEventListener('click', () => openModal('Emitir cortesia', `<form id="ctForm"><div class="grid-2"><div class="form-group"><label class="form-label">Nome do convidado *</label><input class="input" name="buyer" required/></div><div class="form-group"><label class="form-label">CPF</label><input class="input" name="cpf"/></div></div><div class="grid-2"><div class="form-group"><label class="form-label">Tipo</label><select class="select" name="typeId">${ev.ticketTypes.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Quantidade</label><input class="input" type="number" min="1" max="10" name="qty" value="1"/></div></div><div class="form-group"><label class="form-label">WhatsApp (para enviar o ingresso)</label><input class="input" name="phone"/></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Emitir</button></div></form>`, (m) => m.querySelector('#ctForm').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); try { const o = buildOrder(ev, { items: [{ kind: 'lot', typeId: fd.get('typeId'), qty: +fd.get('qty') }], buyer: fd.get('buyer'), cpf: fd.get('cpf'), phone: fd.get('phone'), channel: 'PDV', courtesy: true, sellerName: state.user.name }); commitOrder(ev, o); ev.orders.unshift(o); if(persist()===false)return; closeModal(); toast('Cortesia emitida!'); rerender(); } catch (err) { toast(err.message); } })));
    }
  };
}

/* ---------------- Pedidos ---------------- */
function orderRow(ev, o) {
  const pr = ev.promoters.find(p => p.id === o.promoterId);
  const fin = orderFinance(o);
  return `<tr data-open-order="${o.id}"><td><strong>${esc(o.buyer)}</strong><div class="event-order-meta">#${esc(o.code)} • ${fmtDate(o.createdAt,true)}</div><div class="event-order-meta">${esc(o.channel)}${pr?' • '+esc(pr.name):''}</div></td><td class="event-order-items">${o.items.map(i=>i.qty+'x '+esc(i.name)).join('<br/>')}</td><td class="tabular"><strong>${fmtBRL(o.total)}</strong><div class="event-order-meta">${esc(o.payment)}${o.proof?' • Comprovante anexado':''}${fin.isInstallment?' • '+fin.paidCount+'/'+fin.totalCount+' pagas':''}</div>${fin.hasDebt?`<div class="text-warning">Pago ${fmtBRL(fin.paid)} • Deve ${fmtBRL(fin.remaining)}</div>`:''}</td><td><div class="event-order-status">${orderPayBadgesHtml(o)}<button type="button" class="btn btn-secondary btn-sm">Visualizar</button></div></td></tr>`;
}
function matchOrderChip(o, id) {
  if (id === 'Todos') return true;
  if (id === 'Pendentes') return o.status === 'Pendente' || o.status === 'Em análise' || orderFinance(o).inReviewCount > 0;
  if (id === 'Aprovados') return o.status === 'Aprovado';
  if (id === 'A pagar') return orderFinance(o).hasDebt;
  if (id === 'Cancelados') return ['Rejeitado','Estornado','Cancelado'].includes(o.status);
  return false;
}
function viewOrders(ctx, ev) {
  const { rerender } = ctx;
  const all = ev.orders;
  const channels = ['Todos os canais','Online','PDV','Externa','Promoter','Cortesia'];
  const scoped = all.filter(o=>orderChannel==='Todos os canais'||o.channel===orderChannel);
  let list = scoped.filter(o => matchOrderChip(o, orderFilter));
  if (orderSearch) { const q = orderSearch.trim().toLowerCase(); list = list.filter(o => String(o.buyer||'').toLowerCase().includes(q) || String(o.code||'').toLowerCase().includes(q) || (o.cpf || '').includes(q) || (o.tickets||[]).some(t => String(t.holder||'').toLowerCase().includes(q))); }
  const chips = ['Todos','Pendentes','Aprovados','A pagar','Cancelados'].map(id=>({id,label:id,count:scoped.filter(o=>matchOrderChip(o,id)).length}));
  return {
    html: `<div class="card event-orders-card"><div class="card-header event-section-head"><div><div class="card-title">Pedidos de ingressos (${all.length})</div><div class="card-subtitle">Comprovantes, parcelas, titulares e QR Codes</div></div><div class="event-export-actions"><button class="btn btn-secondary btn-sm" id="ordSyncProofs" title="Buscar comprovantes enviados pelos links">Sincronizar</button><button class="btn btn-secondary btn-sm" id="ordCsv">CSV</button><button class="btn btn-secondary btn-sm" id="ordHolders">Titulares</button><button class="btn btn-secondary btn-sm" id="ordPdf">PDF</button></div></div><div class="event-order-filters"><input class="input" id="ordQ" placeholder="Nome, código, CPF ou titular" value="${esc(orderSearch)}"/><select class="select" id="ordChannel" aria-label="Filtrar por canal">${channels.map(c=>`<option ${orderChannel===c?'selected':''}>${esc(c)}</option>`).join('')}</select></div>${filterChips(chips, orderFilter)}
    ${list.length ? `<div class="table-wrap"><table class="data-table event-orders"><thead><tr><th>Comprador / Canal</th><th>Itens</th><th>Total / Pagamento</th><th>Situação</th></tr></thead><tbody>${list.map(o => orderRow(ev, o)).join('')}</tbody></table></div>` : emptyState('', 'Nenhum pedido neste filtro', 'Os pedidos do site, PDV, venda externa e promoters aparecem aqui.')}</div>`,
    bind(root) {
      root.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => { orderFilter = b.dataset.filter; rerender(); }));
      bindLiveSearch(root.querySelector('#ordQ'), value => { orderSearch=value; }, rerender);
      root.querySelector('#ordChannel').onchange=e=>{orderChannel=e.target.value;rerender();};
      root.querySelector('#ordSyncProofs')?.addEventListener('click', () => ctx.syncIncomingProofs?.(false));
      root.querySelectorAll('[data-open-order]').forEach(r => r.addEventListener('click', () => openOrderDrawer(ctx, ev, ev.orders.find(o => o.id === r.dataset.openOrder))));
      root.querySelector('#ordCsv')?.addEventListener('click', () => downloadCsvRows(`pedidos-${ev.name}.csv`, ['Código', 'Data', 'Comprador', 'CPF', 'E-mail', 'WhatsApp', 'Itens', 'Canal', 'Promoter', 'Pagamento', 'Total', 'Pago em Caixa', 'A Pagar', 'Status', 'Situação Financeira'], list.map(o => { const fn = orderFinance(o); return [o.code, fmtDate(o.createdAt, true), o.buyer, o.cpf, o.email, o.phone, o.items.map(i => `${i.qty}x ${i.name}`).join(' | '), o.channel, ev.promoters.find(p => p.id === o.promoterId)?.name || '', o.payment, o.total.toFixed(2), fn.paid.toFixed(2), fn.remaining.toFixed(2), o.status, fn.finLabel]; })));
      root.querySelector('#ordHolders')?.addEventListener('click', () => downloadCsvRows(`titulares-${ev.name}.csv`, ['Código do ingresso', 'Titular', 'CPF', 'Tipo', 'Lote', 'Pedido', 'Situação Financeira', 'Check-in'], ev.orders.filter(o => o.status === 'Aprovado').flatMap(o => o.tickets.map(t => [t.code, t.holder, t.cpf, t.typeName, t.lotName, o.code, orderFinance(o).finLabel, t.checkedInAt ? fmtDate(t.checkedInAt, true) : '']))));
      root.querySelector('#ordPdf')?.addEventListener('click', () => printDocument(`Pedidos — ${ev.name}`, `<table><thead><tr><th>Código</th><th>Comprador</th><th>Itens</th><th>Canal</th><th class="right">Total</th><th class="right">Pago</th><th class="right">A pagar</th><th>Situação</th></tr></thead><tbody>${list.map(o => { const fn = orderFinance(o); return `<tr><td>${esc(o.code)}</td><td>${esc(o.buyer)}</td><td>${o.items.map(i => `${i.qty}x ${esc(i.name)}`).join('<br/>')}</td><td>${esc(o.channel)}</td><td class="right">${fmtBRL(o.total)}</td><td class="right">${fmtBRL(fn.paid)}</td><td class="right">${fmtBRL(fn.remaining)}</td><td>${esc(o.status)} (${esc(fn.finLabel)})</td></tr>`; }).join('')}</tbody></table><p><strong>Em caixa: ${fmtBRL(sum(list.filter(o => o.status === 'Aprovado'), o => orderFinance(o).paid))} • A receber: ${fmtBRL(sum(list.filter(o => o.status === 'Aprovado'), o => orderFinance(o).remaining))}</strong></p>`));
    }
  };
}

function ticketModal(ctx, ev, t, o = null) {
  const url = ticketUrl(ev, t);
  const fin = o ? orderFinance(o) : null;
  const msg = ` Ingresso — ${ev.name}\nTitular: ${t.holder}\n${t.typeName} (${t.lotName})\nSeu ingresso (QR Code): ${url}\nNúmero: ${t.code}\n${eventDateLabel(ev)} • ${ev.location}\nApresente o QR Code na portaria.`;
  ctx.openModal(`Ingresso ${esc(t.code)}`, `<div class="ticket-pass event-ticket-overview"><div class="event-ticket-details"><div class="event-ticket-badges">${t.checkedInAt ? badge(`Compareceu ${fmtDate(t.checkedInAt, true)}`, 'success') : badge('Válido para entrada', 'success')}${fin?.hasDebt ? badge(fin.finLabel, fin.finTone) : fin ? badge('Quitado', 'neutral') : ''}</div><h3 class="event-ticket-heading">${esc(ev.name)}</h3><div class="text-muted event-ticket-caption">${esc(eventDateLabel(ev))} • ${esc(ev.location)}</div><div><strong>${esc(t.holder)}</strong> <span class="text-dim">${t.cpf ? '• CPF ' + esc(t.cpf) : ''}</span></div><div class="text-dim event-meta">${esc(t.typeName)} — ${esc(t.lotName)} • <strong class="text-accent">${esc(t.code)}</strong></div></div><div class="qr-box event-qr-background">${renderQrSvg(url, 148)}</div></div><div class="modal-footer"><button type="button" class="btn btn-ghost btn-sm" id="tkCopyUrl"> Copiar link</button><a class="btn btn-secondary btn-sm event-plain-link" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}"> Enviar no WhatsApp</a><button class="btn btn-primary btn-sm" data-close-modal>Fechar</button></div>`, (m) => {
    m.querySelector('#tkCopyUrl')?.addEventListener('click', () => copyText(url, ctx.toast));
  });
}

export function openOrderDrawer(ctx, ev, o) {
  if (!o) return;
  const { state, persist, toast, rerender } = ctx;
  const pr = ev.promoters.find(p => p.id === o.promoterId);
  const fin = orderFinance(o);
  const html = `<div class="drawer-head"><div><div class="text-dim event-meta">Pedido #${esc(o.code)}</div><h2 class="event-drawer-heading">${esc(o.buyer)}</h2><div class="event-button-group">${orderPayBadgesHtml(o)}</div></div><button class="btn btn-secondary btn-sm" data-close-drawer>Fechar</button></div>
    <div class="drawer-section"><h4>Detalhes</h4><dl class="kv"><dt>Data</dt><dd>${fmtDate(o.createdAt, true)}</dd><dt>Canal</dt><dd>${esc(o.channel)}${pr ? ` • ${esc(pr.name)}` : ''}${o.sellerName ? ` • vendido por ${esc(o.sellerName)}` : ''}</dd><dt>Pagamento</dt><dd>${esc(o.payment)}</dd><dt>CPF</dt><dd>${esc(o.cpf || '—')}</dd><dt>E-mail</dt><dd>${esc(o.email || '—')}</dd><dt>WhatsApp</dt><dd>${o.phone ? `<a class="text-accent" target="_blank" href="${waLink(o.phone, `Oi ${o.buyer.split(' ')[0]}! Sobre seu pedido #${o.code} do ${ev.name}:`)}">${esc(o.phone)}</a>` : '—'}</dd><dt>Sócio</dt><dd>${o.isSocio ? 'Sim (preço de sócio)' : 'Não'}</dd>${o.reason ? `<dt>Motivo</dt><dd class="text-danger">${esc(o.reason)}</dd>` : ''}</dl></div>
    <div class="drawer-section"><h4>Resumo Bancário do Pedido</h4>${o.items.map(i => `<div class="event-summary-line"><span>${i.qty}x ${esc(i.name)}</span><span class="tabular">${fmtBRL(i.unit * i.qty)}</span></div>`).join('')}${o.fee ? `<div class="event-summary-line" class="text-dim"><span>Taxa de serviço</span><span class="tabular">${fmtBRL(o.fee)}</span></div>` : ''}<div class="event-summary-total"><span>Valor total contratado</span><span class="tabular">${fmtBRL(o.total)}</span></div><div class="event-summary-line-spaced"><span>Recebido em caixa</span><strong class="tabular text-success">${fmtBRL(fin.paid)}</strong></div>${fin.remaining > 0 ? `<div class="event-summary-line-tight"><span>Falta pagar (${fin.unpaidCount} parcela(s))</span><strong class="tabular text-warning">${fmtBRL(fin.remaining)}</strong></div>` : ''}</div>
    <div class="drawer-section"><h4>Comprovante principal</h4>${o.proof ? `<div class="event-proof-row">${/^data:image|^https?:.*\.(png|jpe?g|webp|gif)/i.test(o.proof) ? `<button type="button" id="odViewProofThumb" class="event-proof-button"><img src="${esc(o.proof)}" class="event-proof-image"/></button>` : ''}<button type="button" class="btn btn-secondary btn-sm" id="odViewProofBtn"> Ver comprovante</button></div>` : '<div class="text-dim event-proof-caption">Nenhum comprovante anexado ainda.</div>'}<label class="btn btn-ghost btn-xs">${o.proof ? 'Trocar comprovante' : '+ Anexar comprovante'}<input type="file" accept="image/*,application/pdf" hidden id="odProof"/></label></div>
    ${installmentsHtml(ev, o)}
    <div class="drawer-section"><h4>Ingressos e titulares (${o.tickets.length})</h4>${o.tickets.map(t => `<div class="holder-row"><input class="input" data-holder="${t.id}" value="${esc(t.holder)}"/><input class="input event-payment-width" data-holder-cpf="${t.id}" value="${esc(t.cpf || '')}" placeholder="CPF"/><button class="btn btn-secondary btn-xs" data-tk="${t.id}">QR</button>${t.checkedInAt ? '<span title="Já compareceu"></span>' : ''}</div><div class="text-dim event-field-hint">${esc(t.typeName)} — ${esc(t.lotName)} • ${esc(t.code)}</div>`).join('')}<button class="btn btn-secondary btn-xs" id="odSaveHolders">Salvar titulares</button></div>
    <div class="drawer-section event-button-group">${o.status === 'Pendente' ? `<button class="btn btn-success btn-sm" id="odApprove">${o.installments?.length ? `Aprovar entrada (1ª de ${o.installments.length})` : 'Aprovar pagamento'}</button><button class="btn btn-danger btn-sm" id="odReject">Rejeitar</button>` : ''}${o.status === 'Aprovado' && o.channel !== 'Cortesia' ? '<button class="btn btn-danger btn-sm" id="odRefund">Estornar pedido</button>' : ''}${o.status === 'Aprovado' && o.channel === 'Cortesia' ? '<button class="btn btn-danger btn-sm" id="odRefund">Cancelar cortesia</button>' : ''}</div>`;
  openDrawer(html, (root) => {
    bindInstallments(root, ctx, ev, o, () => { openOrderDrawer(ctx, ev, o); ctx.rerender(); });
    const showMainProof = () => { if (o.proof) openProofModal(ctx.openModal, o.proof, { title: `Comprovante — Pedido #${o.code}`, subtitle: `${o.buyer} • ${ev.name} • ${fmtBRL(o.total)}` }); };
    root.querySelector('#odViewProofThumb')?.addEventListener('click', showMainProof);
    root.querySelector('#odViewProofBtn')?.addEventListener('click', showMainProof);
    root.querySelectorAll('[data-tk]').forEach(b => b.addEventListener('click', () => ticketModal(ctx, ev, o.tickets.find(t => t.id === b.dataset.tk), o)));
    root.querySelector('#odSaveHolders').addEventListener('click', () => { o.tickets.forEach(t => { if(t.checkedInAt||o.status!=='Aprovado')return;const name=root.querySelector(`[data-holder="${t.id}"]`).value.trim()||t.holder;const cpf=root.querySelector(`[data-holder-cpf="${t.id}"]`).value;if(name!==t.holder||cpf!==(t.cpf||''))transferTicket(ev,o,t,name,cpf,state.user.name); }); if(persist()===false)return;toast('Titulares salvos; ingressos alterados receberam novo QR.');openOrderDrawer(ctx,ev,o); });
    root.querySelector('#odProof').addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; let proof; try { proof = await uploadProofFile(f, { scope: 'eventos', refId: o.id }); } catch (err) { toast(err.message); return; } if(!attachProof(state,o,proof,{ev})){toast('Pedido cancelado ou indisponível.');return;} if(persist()===false)return; toast(o.status==='Pendente'?'Comprovante anexado. Use Aprovar pagamento após conferir.':'Comprovante anexado.'); openOrderDrawer(ctx, ev, o); rerender(); });
    root.querySelector('#odApprove')?.addEventListener('click', () => {
      const inst=o.installments?.[0];
      if(Number(inst?.amount||o.total)>0&&(inst||o.proof||/pix/i.test(o.payment||'Pix'))){
        openReceiptReview(ctx,{origin:'ev:'+ev.id+':'+o.id+(inst?':p'+inst.n:''),payer:o.buyer,amount:inst?inst.amount:o.total,proof:inst?.proof||o.proof,desc:ev.name+' #'+o.code+' — '+o.buyer,category:'Eventos'},proof=>{
          if(ev.cancelled||o.status!=='Pendente')throw Error('Pedido indisponível.');
          commitOrder(ev,o);o.status='Aprovado';o.reason='';o.proof=proof;o.awaitingCredit=false;
          if(inst){inst.status='Pago';inst.paidAt=new Date().toISOString();inst.proof=proof;}
        },async()=>{if(inst?.proofId){const {error}=await updatePaymentProofStatus(inst.proofId,'Aprovado');if(error)toast('Baixa salva; sincronização do comprovante falhou.');}closeDrawer();rerender();});return;
      }
      if(ev.cancelled||o.status!=='Pendente'){toast('Pedido indisponível para aprovação.');return;}
      if(!o.reserved){try{validateEventReservation(ev,o);commitOrder(ev,o);o.reserved=true;}catch(e){toast(e.message);return;}}o.status='Aprovado';o.reason='';
      if (o.installments?.length) {
        const i0 = o.installments[0];
        if (i0 && i0.status !== 'Pago') {
          i0.status = 'Pago'; i0.paidAt = new Date().toISOString();
          recordSalePayment(state, { pay: 'Pix', amount: i0.amount, desc: `Parcela 1/${o.installments.length} — ${ev.name} #${o.code} (${o.buyer})`, category: 'Eventos', origin: `ev:${ev.id}:${o.id}:p1`, proof: i0.proof || o.proof || '' });
        }
      } else {
        o.awaitingCredit = false;
        recordSalePayment(state, { pay: o.payment || 'Pix', amount: orderFinance(o).paidNet, desc: `Ingresso — ${ev.name} #${o.code} (${o.buyer})`, category: 'Eventos', origin: `ev:${ev.id}:${o.id}`, proof: o.proof || '' });
      }
      if(persist()===false)return;
      toast(o.installments?.length ? `1ª parcela lançada no caixa e ingresso aprovado (restam ${o.installments.filter(i => i.status !== 'Pago').length} a pagar).` : 'Pagamento aprovado e lançado no Extrato!');
      closeDrawer(); rerender();
    });
    root.querySelector('#odReject')?.addEventListener('click', () => ctx.openModal('Rejeitar pedido', `<div class="form-group"><label class="form-label">Motivo (o comprador vê)</label><select class="select" id="rjSel"><option>Comprovante inválido</option><option>Valor diferente do pedido</option><option>Pagamento não identificado</option><option>Pedido duplicado</option><option value="">Outro…</option></select><input class="input event-stock-progress" id="rjTxt" placeholder="Escreva o motivo"/></div><div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Voltar</button><button class="btn btn-danger" id="rjOk">Rejeitar</button></div>`, (m) => m.querySelector('#rjOk').addEventListener('click', () => { if (o.reserved && o.status === 'Pendente') { commitOrder(ev, o, -1); o.reserved = false; } o.status = 'Rejeitado'; o.reason = m.querySelector('#rjTxt').value || m.querySelector('#rjSel').value || 'Rejeitado pela diretoria'; if(persist()===false)return; ctx.closeModal(); closeDrawer(); toast('Pedido rejeitado.'); rerender(); })));
    root.querySelector('#odRefund')?.addEventListener('click', () => confirmDialog(ctx.openModal, ctx.closeModal, 'Estornar pedido', `Estornar ${fmtBRL(o.total)} de ${o.buyer}? Os ingressos são cancelados e o lote volta a ter vaga.`, () => { try{commitLocal(state,persist,()=>refundOrder(state,ev,o,'Estorno solicitado'));}catch(e){toast(e.message);return;} closeDrawer(); toast('Pedido estornado (simulado).'); rerender(); }, 'Estornar'));
  }, 480);
}
function refundOrder(state, ev, o, reason) {
  if(o.status!=='Aprovado'||o.tickets.some(t=>t.checkedInAt))throw Error('Não estorne ingresso já utilizado.');
  const prefix='ev:'+ev.id+':'+o.id,credits=state.transactions.filter(t=>Number(t.amount)>0&&(t.origin===prefix||t.origin?.startsWith(prefix+':p'))),amount=sum(credits,t=>Number(t.amount));
  commitOrder(ev,o,-1);o.reserved=false;o.status='Estornado';o.reason=reason;
  for(const tx of credits)postTx(state,{accountId:tx.accountId,amount:tx.amount,kind:'out',desc:'Estorno simulado #'+o.code,category:'Estornos',origin:'ev-refund:'+o.id+':'+tx.id});
  (state.refunds||=[]).unshift({id:uid('rf'),date:todayIso(),origin:'Evento: '+ev.name,ref:o.code,name:o.buyer,amount,reason,status:'Concluído'});

}

/* ---------------- Portaria ---------------- */
export function staffStatus(s, now = new Date()) { if (s.status === 'Revogado' || s.active === false) return 'Revogado'; if (s.expiresAt && new Date(s.expiresAt) < now) return 'Expirado'; return 'Ativo'; }
const doorLink = (ev, s) => `${siteUrl()}/?porta=${ev.id}.${s.token}`;
function doorTeamHtml(state, ev, tickets) {
  const st = ev.doorStaff.map(s => ({ s, status: staffStatus(s) }));
  const active = st.filter(x => x.status === 'Ativo').length;
  return `<div class="grid-3 event-modal-gap">${kpi('Leitores ativos', active, '')}${kpi('Entradas liberadas', tickets.filter(x => x.t.checkedInAt).length, '')}${kpi('Pessoas de fora', ev.doorStaff.filter(s => s.kind === 'Pessoa de fora').length, '')}</div>
    <div class="text-dim event-drawer-caption">Cada leitor recebe um link próprio para validar ingressos no celular, sem entrar no painel da diretoria. Revogue a qualquer hora; o link expira sozinho na data definida.</div>
    <div class="stack-16">${st.map(({ s, status }) => `<div class="product-item event-wrap-row"><div class="event-shrink"><strong>${esc(s.name)}</strong> ${badge(status, status === 'Ativo' ? 'success' : status === 'Expirado' ? 'warning' : 'danger')} ${badge(s.kind || 'Membro', 'neutral')}<div class="text-dim event-meta">${esc(s.role || 'Leitor')} • ${tickets.filter(x => x.t.checkedBy === s.name).length} entradas liberadas${s.expiresAt ? ` • expira ${fmtDate(s.expiresAt, true)}` : ''}</div></div>
      <div class="event-button-group">${status === 'Ativo' ? `<button class="btn btn-secondary btn-xs" data-ds-copy="${s.id}"> Copiar link</button>${s.whatsapp ? `<a class="btn btn-secondary btn-xs" target="_blank" rel="noopener" href="${waLink(s.whatsapp, `Oi, ${s.name.split(' ')[0]}! Seu link de leitor da portaria do ${ev.name}: ${doorLink(ev, s)}`)}">WhatsApp</a>` : ''}<button class="btn btn-ghost btn-xs" data-ds-revoke="${s.id}">Revogar</button>` : `<button class="btn btn-secondary btn-xs" data-ds-renew="${s.id}">Reativar com link novo</button>`}<button class="btn btn-ghost btn-xs" data-del-staff="${s.id}">Remover</button></div></div>`).join('') || emptyState('', 'Ninguém na equipe de porta', 'Adicione membros ou pessoas de fora para ler os QR Codes.')}</div>
    <form id="dsForm" class="card event-team-panel"><div class="card-title event-panel-gap">+ Adicionar leitor</div>
      <div class="grid-3"><div class="form-group"><label class="form-label">Tipo</label><select class="select" name="kind" id="dsKind"><option>Membro</option><option>Pessoa de fora</option></select></div>
      <div class="form-group" id="dsMember"><label class="form-label">Membro</label><select class="select" name="member">${state.members.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select></div>
      <div class="form-group hidden" id="dsOut"><label class="form-label">Nome</label><input class="input" name="name" placeholder="Nome de quem vai ler"/></div>
      <div class="form-group"><label class="form-label">WhatsApp (para enviar o link)</label><input class="input" name="whatsapp" placeholder="(65) 9…"/></div>
      <div class="form-group"><label class="form-label">Função</label><input class="input" name="role" value="Leitor de QR Code"/></div>
      <div class="form-group"><label class="form-label">Link expira em</label><input class="input" type="datetime-local" name="expiresAt" value="${toInputDateTime(ev.endAt || ev.startAt)}"/></div></div>
      <button class="btn btn-primary btn-sm">Adicionar e gerar link</button></form>`;
}
function bindDoorTeam(ctx, ev, root) {
  const { state, persist, rerender, toast } = ctx;
  const find = (id) => ev.doorStaff.find(s => s.id === id);
  const token = () => Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 8);
  root.querySelectorAll('[data-del-staff]').forEach(b => b.addEventListener('click', () => { ev.doorStaff = ev.doorStaff.filter(s => s.id !== b.dataset.delStaff); if(persist()===false)return; rerender(); }));
  root.querySelectorAll('[data-ds-copy]').forEach(b => b.addEventListener('click', () => copyText(doorLink(ev, find(b.dataset.dsCopy)), toast, 'Link do leitor copiado!')));
  root.querySelectorAll('[data-ds-revoke]').forEach(b => b.addEventListener('click', () => { const s = find(b.dataset.dsRevoke); s.status = 'Revogado'; s.active = false; if(persist()===false)return; toast(`Acesso de ${s.name} revogado. O link antigo não funciona mais.`); rerender(); }));
  root.querySelectorAll('[data-ds-renew]').forEach(b => b.addEventListener('click', () => { const s = find(b.dataset.dsRenew); Object.assign(s, { status: 'Ativo', active: true, token: token(), expiresAt: ev.endAt && new Date(ev.endAt) > new Date() ? ev.endAt : '' }); if(persist()===false)return; toast('Acesso reativado com link novo.'); rerender(); }));
  const kind = root.querySelector('#dsKind');
  kind?.addEventListener('change', () => { const out = kind.value === 'Pessoa de fora'; root.querySelector('#dsOut').classList.toggle('hidden', !out); root.querySelector('#dsMember').classList.toggle('hidden', out); });
  root.querySelector('#dsForm')?.addEventListener('submit', (e) => {
    e.preventDefault(); const fd = new FormData(e.target); const out = fd.get('kind') === 'Pessoa de fora';
    const m = state.members.find(x => x.id === fd.get('member'));
    const name = out ? String(fd.get('name') || '').trim() : m?.name;
    if (!name) { toast('Informe o nome do leitor.'); return; }
    ev.doorStaff.push({ id: uid('ds'), name, kind: out ? 'Pessoa de fora' : 'Membro', role: fd.get('role') || 'Leitor de QR Code', whatsapp: fd.get('whatsapp') || (m?.phone || ''), expiresAt: fd.get('expiresAt') || '', status: 'Ativo', active: true, token: token() });
    if(persist()===false)return; toast(`${name} adicionado(a). Copie ou envie o link de leitor.`); rerender();
  });
}
function beepDoor(ok = true) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ac = new AC(); const osc = ac.createOscillator(); const g = ac.createGain();
    osc.type = ok ? 'sine' : 'sawtooth'; osc.frequency.value = ok ? 880 : 220;
    g.gain.value = 0.08; osc.connect(g); g.connect(ac.destination);
    osc.start(); setTimeout(() => { osc.stop(); ac.close(); }, ok ? 130 : 240);
  } catch {}
  try { navigator.vibrate?.(ok ? 70 : [60, 50, 60]); } catch {}
}

function viewDoor(ctx, ev) {
  const { state, persist, toast, openModal, rerender } = ctx;
  const tickets = ev.orders.filter(o => o.status === 'Aprovado').flatMap(o => o.tickets.map(t => ({ t, o })));
  
  const inn = tickets.filter(x => x.t.checkedInAt).length;
  const waiting = tickets.length - inn;
  const matchList = ({ t, o }) => {
    const q = doorSearch.trim().toLowerCase();
    const okQ = !q || String(t.holder||'').toLowerCase().includes(q) || (t.cpf || '').toLowerCase().includes(q) || t.code.toLowerCase().includes(q) || String(o.buyer||'').toLowerCase().includes(q);
    const okF = doorFilter === 'Todos' || (doorFilter === 'Na festa' ? !!t.checkedInAt : !t.checkedInAt);
    return okQ && okF;
  };
  const list = tickets.filter(matchList);
  const checkIn = (t) => {
    const o=ev.orders.find(o=>o.tickets.some(x=>x.id===t.id)),err=doorEligibility(ev,o,t);if(err){toast(err);beepDoor(false);return false;}
    if (t.checkedInAt) { toast(`${t.holder} já compareceu às ${fmtDate(t.checkedInAt, true).slice(-5)}.`); beepDoor(false); return false; }
    try{commitLocal(state,persist,()=>{t.checkedInAt=new Date().toISOString();t.checkedBy=state.user.name;doorHistory(ev,t,'Entrada',state.user.name);});}catch(e){toast(e.message);beepDoor(false);return false;}
    beepDoor(true);
    toast(`Presença confirmada e baixa realizada: ${t.holder} (${t.typeName})`);
    return true;
  };
  const filterDefs = [
    ['Aguardando', `Aguardando (${waiting})`],
    ['Na festa', `Na festa (${inn})`],
    ['Todos', `Todos (${tickets.length})`]
  ];
  return {
    html: `<div class="card"><div class="card-header"><div class="event-subnav event-door-tabs"><button class="event-tab ${doorMode==='lista'?'active':''}" aria-pressed="${doorMode==='lista'}" data-dmode="lista">Fila (${waiting})</button><button class="event-tab ${doorMode==='equipe'?'active':''}" aria-pressed="${doorMode==='equipe'}" data-dmode="equipe">Equipe (${ev.doorStaff.length})</button></div><button class="btn btn-primary btn-sm" id="drScan"> Ler / Validar QR Code</button></div>
    ${doorMode === 'lista' ? `<div class="event-door-summary"><div class="event-door-summary-head"><div class="kpi-value tabular">${inn} <span class="text-muted event-door-count-label">compareceram de ${tickets.length} (${pct(inn, tickets.length)}%)</span></div><span class="badge badge-accent">${waiting} aguardando na fila</span></div><div class="progress-bar event-progress-spacing"><div class="progress-fill green" style="width:${pct(inn, tickets.length)}%"></div></div><div class="text-dim event-door-category">${ev.ticketTypes.map(tt => { const all = tickets.filter(x => x.t.typeId === tt.id); return `${esc(tt.name)}: ${all.filter(x => x.t.checkedInAt).length}/${all.length}`; }).join(' • ')}</div></div>
      <div class="event-door-filters"><input class="input" id="drQ" placeholder="Buscar nome, CPF ou MTR-…" value="${esc(doorSearch)}"/><div class="event-door-chips">${filterDefs.map(([id,lbl])=>`<button class="chip ${doorFilter===id?'active':''}" data-dfilter="${id}">${lbl}</button>`).join('')}</div></div>
      <div class="stack-16">${list.map(({ t, o }) => {
        const fin = orderFinance(o);
        return `<div class="event-door-row"><div class="event-door-person"><div class="event-person-title"><strong>${esc(t.holder)}</strong>${badge(t.typeName, 'neutral')}${t.courtesy ? badge('Cortesia', 'accent') : ''}${fin.hasDebt ? badge(` ${fin.finLabel}`, fin.finTone) : ''}</div><div class="text-dim event-meta">${esc(t.code)}${t.cpf ? ' • CPF ' + esc(t.cpf) : ''} • pedido #${esc(o.code)} (${esc(o.buyer)})${t.checkedInAt ? ` • <strong class="text-success">compareceu às ${fmtDate(t.checkedInAt, true).slice(-5)}</strong>${t.checkedBy ? ' (' + esc(t.checkedBy) + ')' : ''}` : ''}</div></div><div class="event-door-actions"><button class="btn btn-secondary btn-sm" data-qr="${o.id}|${t.id}">QR</button><button class="btn btn-sm ${t.checkedInAt ? 'btn-secondary' : 'btn-success'}" data-ci="${o.id}|${t.id}">${t.checkedInAt ? 'Desfazer baixa' : 'Confirmar presença'}</button></div></div>`;
      }).join('') || emptyState(doorFilter === 'Aguardando' ? '' : '', doorFilter === 'Aguardando' && !doorSearch ? 'Fila zerada — todos já entraram!' : 'Ninguém encontrado neste filtro', doorFilter === 'Aguardando' && !doorSearch ? 'Veja quem já entrou na aba "Já compareceram".' : 'Tente outro nome, CPF ou código MTR.')}</div>` :
    doorTeamHtml(state, ev, tickets)}</div>`,
    bind(root) {
      root.querySelectorAll('[data-dmode]').forEach(b => b.addEventListener('click', () => { doorMode = b.dataset.dmode; rerender(); }));
      root.querySelectorAll('[data-dfilter]').forEach(b => b.addEventListener('click', () => { doorFilter = b.dataset.dfilter; rerender(); }));
      bindLiveSearch(root.querySelector('#drQ'), value=>{doorSearch=value;}, rerender);
      const getPair = (v) => { const [oid, tid] = v.split('|'); const o = ev.orders.find(x => x.id === oid); return { o, t: o?.tickets.find(x => x.id === tid) }; };
      root.querySelectorAll('[data-ci]').forEach(b => b.addEventListener('click', () => {
        const { t } = getPair(b.dataset.ci); if (!t) return;
        if(t.checkedInAt){confirmDialog(ctx.openModal,ctx.closeModal,'Desfazer entrada','Confirme a reversão de '+t.holder+'.',()=>{try{commitLocal(state,persist,()=>{t.checkedInAt='';t.checkedBy='';doorHistory(ev,t,'Reversão',state.user.name);});rerender();}catch(e){toast(e.message);}},'Desfazer');return;}
        else checkIn(t);
        rerender();
      }));
      root.querySelectorAll('[data-qr]').forEach(b => b.addEventListener('click', () => { const { o, t } = getPair(b.dataset.qr); if (t) ticketModal(ctx, ev, t, o); }));
      bindDoorTeam(ctx, ev, root);
      root.querySelector('#drScan')?.addEventListener('click', () => {
        let stream = null;
        const stop = () => { stream?.getTracks().forEach(tr => tr.stop()); stream = null; };
        const modalCounter = () => {
          const done = ev.orders.filter(o => o.status === 'Aprovado').flatMap(o => o.tickets).filter(t => t.checkedInAt).length;
          return `${done} de ${tickets.length} na festa • ${tickets.length - done} na fila`;
        };
        openModal('Portaria — Leitor e Baixa Automática', `<div class="event-scanner-head"><span class="badge badge-accent" id="drModalCount">${modalCounter()}</span><label class="chip event-clickable-label"><input type="checkbox" id="drAutoChk" ${doorAutoConfirm ? 'checked' : ''}/> Baixa direta sem pedir confirmação</label></div>
          <div class="scanner-frame"><div class="event-scanner-placeholder" id="qrPh"><div class="event-scanner-icon"></div><p class="text-muted event-scanner-caption">Aponte a câmera para o QR Code do ingresso, ou digite código MTR, CPF ou nome abaixo.</p><button type="button" class="btn btn-primary btn-sm" id="camOn">Ativar câmera</button></div><video id="qrV" class="hidden" playsinline muted></video><div class="scanner-reticle hidden" id="qrR"></div></div>
          <div id="scanResult" class="event-scanner-result"></div>
          <form id="qrForm" class="event-scanner-input"><input class="input" name="q" placeholder="Código MTR-…, CPF ou nome do titular" autofocus autocomplete="off"/><button class="btn btn-primary btn-sm">Verificar</button></form>`, (m) => {
          const origBackdrop = m.onclick;
          m.onclick = (evClick) => { if (evClick.target === m) { stop(); origBackdrop?.(evClick); rerender(); } };
          m.querySelector('#drAutoChk')?.addEventListener('change', (e) => { doorAutoConfirm = e.target.checked; });
          m.querySelector('#scanResult').onclick = e => e.target.closest('.scan-result:only-child')?.remove();
          const showMsg = (ok, html) => { m.querySelector('#scanResult').innerHTML = `<div class="scan-result ${ok ? 'ok' : 'bad'}">${html}</div>`; m.querySelector('#drModalCount').textContent = modalCounter(); };
          const finalizeCheckIn = (t, o) => {
            if (!checkIn(t)) return;
            const fin = orderFinance(o);
            showMsg(true, `<strong>PRESENÇA CONFIRMADA E REMOVIDO DA FILA!</strong><div class="event-scan-person-meta">${esc(t.holder)} • ${esc(t.typeName)} (${esc(t.lotName)})${fin.hasDebt ? ` •  ${esc(fin.finLabel)}` : ''}</div>`);
            rerender();
            m.querySelector('#qrForm input')?.focus();
          };
          const handle = (raw, selected=null) => {
            const matches=selected?[selected]:doorSearchMatches(ev,raw);
            if(matches.length>1){showMsg(false,'Mais de um ingresso encontrado. Selecione o titular e o código correto.');const box=m.querySelector('#scanResult');box.innerHTML+=matches.map((x,i)=>`<button type="button" class="btn btn-secondary event-scan-match" data-door-match="${i}">${esc(x.t.holder)} · ${esc(x.t.code)} · ${esc(ticketState(x.o,x.t).label)}</button>`).join('');box.querySelectorAll('[data-door-match]').forEach(b=>b.onclick=()=>handle(raw,matches[+b.dataset.doorMatch]));return;}
            const hit=matches[0];
            if (!hit) { beepDoor(false); showMsg(false, 'Ingresso não encontrado. Confira o código MTR, CPF ou nome.'); return; }
            const { t, o, badSig } = hit;
            if (badSig) { beepDoor(false); showMsg(false, 'Código de verificação do QR não confere.'); return; }
            const st = ticketState(o, t);
            if (st.key === 'pending') { beepDoor(false); showMsg(false, ` <strong>${esc(t.holder)}</strong>: pagamento ainda pendente (#${esc(o.code)}). Confirme o pagamento em Pedidos antes.`); return; }
            if (st.key === 'cancelled') { beepDoor(false); showMsg(false, `<strong>${esc(t.holder)}</strong>: ingresso cancelado (${esc(o.status)}).`); return; }
            if (st.key === 'used') { beepDoor(false); showMsg(false, `JÁ UTILIZADO: <strong>${esc(t.holder)}</strong> já entrou às ${fmtDate(t.checkedInAt, true).slice(-5)}${t.checkedBy ? ` (por ${esc(t.checkedBy)})` : ''}.`); return; }
            const block=doorEligibility(ev,o,t);if(block){showMsg(false,esc(block));return;}if (doorAutoConfirm && hit.byCode && !selected) { finalizeCheckIn(t, o); return; }
            const fin = orderFinance(o);
            m.querySelector('#scanResult').innerHTML = `
              <div class="card" style="background:var(--bg-elevated);border:2px solid ${fin.hasDebt ? 'var(--gold)' : '#10b981'};padding:14px;">
                <div class="event-scan-info">
                  <div>
                    <div class="event-scan-state">Ingresso válido localizado</div>
                    <div class="event-scan-name">${esc(t.holder)}</div>
                    <div class="text-dim event-text-small">${t.cpf ? `CPF ${esc(t.cpf)} • ` : ''}${esc(t.typeName)} (${esc(t.lotName)}) • <strong>${esc(t.code)}</strong></div>
                  </div>
                  ${fin.hasDebt ? badge(` ${fin.finLabel}`, fin.finTone) : badge('Quitado', 'success')}
                </div>
                ${fin.hasDebt ? `<div class="event-scan-warning">Atenção: este pedido está aprovado, mas ainda possui <strong>${fin.unpaidCount} parcela(s) a pagar (${fmtBRL(fin.remaining)})</strong>.</div>` : ''}
                <button type="button" class="btn btn-success event-scan-confirm" id="btnConfirmAttend">Confirmar que é ${esc(t.holder.split(' ')[0])} — Dar Baixa e Tirar da Fila</button>
              </div>`;
            m.querySelector('#btnConfirmAttend')?.addEventListener('click', () => finalizeCheckIn(t, o));
          };
          m.querySelectorAll('[data-close-modal]').forEach(x => x.addEventListener('click', () => { stop(); rerender(); }));
          m.querySelector('#qrForm').addEventListener('submit', (e) => { e.preventDefault(); handle(new FormData(e.target).get('q')); e.target.reset(); });
          m.querySelector('#camOn').addEventListener('click', async () => {
            try {
              if(!('BarcodeDetector' in window)){showMsg(false,'Leitor de câmera indisponível; use o código manual.');return;}stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
              const v = m.querySelector('#qrV'); v.srcObject = stream; await v.play(); v.classList.remove('hidden'); m.querySelector('#qrR').classList.remove('hidden'); m.querySelector('#qrPh').classList.add('hidden');
              if (!('BarcodeDetector' in window)) { showMsg(false, 'Este navegador não suporta leitura direta por vídeo (Safari). Digite o código MTR, CPF ou nome abaixo.'); return; }
              const det = new window.BarcodeDetector({ formats: ['qr_code'] }); let last = '';
              const tick = async () => { if (!stream) return; try { const c = await det.detect(v); if (c.length && c[0].rawValue !== last) { last = c[0].rawValue; handle(last); setTimeout(() => { last = ''; }, 2800); } } catch {} requestAnimationFrame(tick); };
              requestAnimationFrame(tick);
            } catch { showMsg(false, 'Câmera indisponível. Digite o código MTR, CPF ou nome abaixo.'); }
          });
        });
      });
    }
  };
}

/* ---------------- PDV (3 passos) ---------------- */
function viewPromoters(ctx, ev) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  const s = eventStats(ev);
  const rows = ev.promoters.map(p => ({ p, st: promoterStats(ev, p) })).sort((a, b) => b.st.revenue - a.st.revenue);
  const totRev = sum(rows, r => r.st.revenue), totTk = sum(rows, r => r.st.tickets);
  const base = `${siteUrl()}/?evento=${encodeURIComponent(ev.id)}&promo=`;
  return {
    html: `<div class="event-stack"><div class="event-section-head"><div><h2>Promoters do evento</h2><p class="text-dim">Acompanhe vendas e links individuais.</p></div><div class="event-export-actions"><button class="btn btn-secondary btn-sm" id="prCopyFrom">Copiar de outro evento</button><button class="btn btn-primary btn-sm" id="prNew">+ Adicionar promoter</button></div></div><div class="grid-4 event-kpis">${kpi('Vendido por promoters',fmtBRL(totRev),'','success')}${kpi('Ingressos',totTk)}${kpi('% das vendas',pct(totTk,s.tickets)+'%')}${kpi('Promoters ativos',ev.promoters.filter(p=>p.active).length)}</div>
    <div class="card promoter-list">${rows.length?rows.map(({p,st},i)=>`<article class="promoter-row"><span class="promoter-rank">#${i+1}</span><div class="promoter-person"><div class="event-title"><strong>${esc(p.name)}</strong>${badge(p.kind||'Externo','neutral')}${p.active?'':badge('Inativo','neutral')}</div><div class="event-list-stats">Código ${esc(p.code)}${p.whatsapp?' • '+esc(p.whatsapp):''}</div></div><div class="promoter-metrics"><strong class="tabular text-success">${fmtBRL(st.revenue)}</strong><span class="text-dim">${st.tickets} ingressos • ${st.orders} pedidos</span></div><div class="promoter-actions"><button class="btn btn-secondary btn-sm" data-link="${esc(p.code)}">Copiar link</button>${p.whatsapp?`<a class="event-text-action" target="_blank" rel="noopener" href="${waLink(p.whatsapp,`Oi ${p.name.split(' ')[0]}! Seu link de promoter do ${ev.name}: ${base}${p.code}`)}">WhatsApp</a>`:''}<button class="event-text-action" data-edit-pr="${p.id}">Editar</button><button class="event-text-action event-danger-action" data-del-pr="${p.id}">Excluir</button></div></article>`).join(''):emptyState('','Nenhum promoter','Adicione membros ou pessoas de fora para vender com link próprio.')}</div></div>`,
    bind(root) {
      root.querySelectorAll('[data-link]').forEach(b => b.addEventListener('click', () => copyText(base + b.dataset.link, toast)));
      const modal = (p) => openModal(p ? 'Editar promoter' : 'Novo promoter', `<form id="prForm"><div class="seg event-segment-gap" data-seg="kind"><button type="button" data-v="Membro" class="${(p?.kind || 'Membro') === 'Membro' ? 'active' : ''}">Membro da atlética</button><button type="button" data-v="Externo" class="${p?.kind === 'Externo' ? 'active' : ''}">Pessoa de fora</button></div><input type="hidden" name="kind" value="${p?.kind || 'Membro'}"/>
        <div class="form-group" id="prMemberBox"><label class="form-label">Membro</label><select class="select" name="memberId"><option value="">—</option>${state.members.map(m => `<option value="${m.id}" ${p?.memberId === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div>
        <div class="grid-2"><div class="form-group"><label class="form-label">Nome *</label><input class="input" name="name" required value="${esc(p?.name || '')}"/></div><div class="form-group"><label class="form-label">WhatsApp</label><input class="input" name="whatsapp" value="${esc(p?.whatsapp || '')}"/></div></div>
        <div class="form-group"><label class="form-label">Código do link</label><input class="input event-uppercase" name="code" value="${esc(p?.code || '')}" placeholder="Gerado pelo nome"/></div>${toggleRow('active', 'Ativo', '', p ? p.active : true)}
        <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (m) => {
        bindSegs(m); const f = m.querySelector('#prForm');
        const sync = () => m.querySelector('#prMemberBox').classList.toggle('hidden', f.kind.value !== 'Membro'); sync(); f.kind.addEventListener('change', sync);
        f.memberId.addEventListener('change', () => { const mem = state.members.find(x => x.id === f.memberId.value); if (mem) { f.name.value = mem.name; f.whatsapp.value = mem.phone || ''; } });
        f.addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(f); const code = (fd.get('code') || fd.get('name').split(' ')[0] + '-' + Math.random().toString(36).slice(2, 5)).toUpperCase().replace(/[^A-Z0-9-]/g, ''); if (ev.promoters.some(x => x.code === code && x !== p)) { toast('Esse código já existe.'); return; } const data = { name: fd.get('name'), whatsapp: fd.get('whatsapp'), kind: fd.get('kind'), memberId: fd.get('kind') === 'Membro' ? fd.get('memberId') : '', code, active: !!fd.get('active') }; if (p) Object.assign(p, data); else ev.promoters.push({ id: uid('pr'), ...data }); if(persist()===false)return; closeModal(); toast('Promoter salvo!'); rerender(); });
      });
      root.querySelector('#prNew').addEventListener('click', () => modal(null));
      root.querySelectorAll('[data-edit-pr]').forEach(b => b.addEventListener('click', () => modal(ev.promoters.find(p => p.id === b.dataset.editPr))));
      root.querySelectorAll('[data-del-pr]').forEach(b => b.addEventListener('click', () => { const p=ev.promoters.find(x=>x.id===b.dataset.delPr); if(!p)return; if(ev.orders.some(o=>o.promoterId===p.id)){toast('Promoter com histórico: desative em vez de excluir.');return;} confirmDialog(openModal,closeModal,'Excluir promoter','Excluir '+p.name+'?',()=>{ev.promoters=ev.promoters.filter(x=>x!==p);if(persist()===false)return;toast('Promoter excluído.');rerender();},'Excluir'); }));
      root.querySelector('#prCopyFrom').addEventListener('click', () => { const others = visibleEvents(state).filter(e => e.id !== ev.id && e.promoters.length); if (!others.length) { toast('Nenhum outro evento tem promoters.'); return; } openModal('Copiar promoters de outro evento', `<select class="select" id="cpSel">${others.map(e => `<option value="${e.id}">${esc(e.name)} (${e.promoters.length})</option>`).join('')}</select><div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary" id="cpOk">Copiar</button></div>`, (m) => m.querySelector('#cpOk').addEventListener('click', () => { const src = state.events.find(e => e.id === m.querySelector('#cpSel').value); let n = 0; src.promoters.forEach(p => { if (!ev.promoters.some(x => x.code === p.code)) { ev.promoters.push({ ...p, id: uid('pr') }); n++; } }); if(persist()===false)return; closeModal(); toast(`${n} promoter(s) copiados.`); rerender(); })); });
    }
  };
}

/* ---------------- Financeiro do evento ---------------- */
const dreRows = (d) => [['Ingressos', d.tickets], ['Outras receitas', d.extra], ['Receitas', d.revenue], ...d.groups.map(g => [g.label, -g.value]), ['Custos', -d.costs], ['Lucro líquido', d.profit], ['Margem (%)', d.margin ?? '']];
function dreCard(ev) {
  const d = eventDre(ev);
  const line = (label, value, cls = '') => `<div class="dre-line ${cls}"><span>${esc(label)}</span><strong class="tabular">${value}</strong></div>`;
  return `<div class="card event-section-gap dre-card"><div class="card-header"><div><div class="card-title">Fechamento / DRE do Evento</div><div class="card-subtitle">Valores em caixa: receitas menos custos lançados abaixo.</div></div><div class="event-button-group"><button class="btn btn-secondary btn-sm" id="dreCsv">CSV</button><button class="btn btn-secondary btn-sm" id="drePdf">PDF</button></div></div>
    ${line('Ingressos', fmtBRL(d.tickets))}${line('Outras receitas', fmtBRL(d.extra))}${line('Receitas', fmtBRL(d.revenue), 'dre-total')}
    ${d.groups.map(g => line(g.label, g.value ? '−' + fmtBRL(g.value) : fmtBRL(0))).join('')}${line('Custos', d.costs ? '−' + fmtBRL(d.costs) : fmtBRL(0), 'dre-total')}
    ${line('Lucro líquido', fmtBRL(d.profit), `dre-result ${d.profit >= 0 ? 'text-success' : 'text-danger'}`)}${line('Margem', d.margin === null ? '—' : String(d.margin).replace('.', ',') + '%')}</div>`;
}
function viewFinance(ctx, ev) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  const s = eventStats(ev);
  const txs = ev.transactions;
  const manualIn = sum(txs.filter(t => t.kind === 'in'), t => t.amount), out = sum(txs.filter(t => t.kind === 'out'), t => t.amount);
  const revenue = s.revenue + manualIn, result = revenue - out, margin = pct(result, revenue);
  const revCats = { 'Ingressos (vendas)': s.revenue }; txs.filter(t => t.kind === 'in').forEach(t => { revCats[t.category] = (revCats[t.category] || 0) + t.amount; });
  const costCats = {}; txs.filter(t => t.kind === 'out').forEach(t => { costCats[t.category] = (costCats[t.category] || 0) + t.amount; });
  const accName = (id) => state.accounts.find(a => a.id === id)?.name || '—';
  return {
    html: `<div class="card event-section-gap"><div class="event-finance-summary"><div><div class="kpi-label">Resultado em caixa do evento</div><div class="kpi-value tabular event-fin-result ${result >= 0 ? 'text-success' : 'text-danger'}">${result >= 0 ? '+' : ''}${fmtBRL(result)}</div><div class="text-muted event-text-small">Receitas em caixa ${fmtBRL(revenue)}${s.receivable > 0 ? ` • <strong class="text-warning">+ ${fmtBRL(s.receivable)} em parcelas a receber</strong>` : ''} • Custos ${fmtBRL(out)}</div></div><div class="event-finance-margin"><div class="kpi-label">Margem / Ponto de equilíbrio</div><div class="kpi-value tabular event-finance-rate">${margin}%</div><div class="text-dim event-tiny-meta">${out <= 0 ? 'Sem custos lançados' : revenue >= out ? `Custos 100% cobertos (+${fmtBRL(revenue - out)})` : `Faltam ${fmtBRL(out - revenue)}${s.avg > 0 ? ` (~${Math.ceil((out - revenue) / s.avg)} ingressos)` : ''} para empatar`}</div></div></div>
      <div class="grid-2 event-section-top"><div><div class="event-category-heading">Composição da receita (em caixa)</div>${hbars(Object.entries(revCats).filter(([, v]) => v).map(([label, value]) => ({ label, value })), { tone: 'good' })}</div><div><div class="event-category-heading">Custos por categoria</div>${hbars(Object.entries(costCats).map(([label, value]) => ({ label, value })), { tone: 'bad' })}</div></div></div>
    ${dreCard(ev)}
    <div class="card"><div class="card-header"><div><div class="card-title">Movimentações do evento</div><div class="card-subtitle">Vendas de ingressos entram sozinhas. Aqui ficam bar, patrocínio, custos e transferências.</div></div><div class="event-button-group"><label class="btn btn-secondary btn-sm">Importar extrato (CSV)<input type="file" accept=".csv,.txt" hidden id="fnImport"/></label><button class="btn btn-secondary btn-sm" id="fnCsv">Exportar</button>${ev.cancelled ? '' : '<button class="btn btn-danger btn-sm" id="fnCancel">Cancelar evento e estornar todos</button>'}<button class="btn btn-primary btn-sm" id="fnNew">+ Nova transação</button></div></div>
    ${txs.length?`<div class="event-fin-list">${txs.map(t=>`<article class="event-fin-row"><div class="event-fin-description"><strong>${esc(t.desc)}</strong><div class="event-order-meta">${fmtDate(t.date)} • ${esc(accName(t.accountId))}${t.kind==='transfer'?' → '+esc(accName(t.toAccountId)):''}${t.attachment?' • Anexo':''}</div></div><div>${badge(t.kind==='transfer'?'Transferência':t.category,'neutral')}</div><strong class="tabular ${t.kind==='in'?'text-success':t.kind==='out'?'text-danger':''}">${t.kind==='in'?'+':t.kind==='out'?'−':''}${fmtBRL(t.amount)}</strong><div class="event-secondary-actions"><button class="event-text-action" data-edit-tx="${t.id}">Editar</button><button class="event-text-action event-danger-action" data-del-tx="${t.id}">Excluir</button></div></article>`).join('')}</div>`:emptyState('','Sem movimentações','Registre custos e receitas extras do evento.')}</div>`,
    bind(root) {
      const txModal = (t) => openModal(t ? 'Editar transação' : 'Nova transação do evento', `<form id="txForm"><div class="seg event-segment-gap" data-seg="kind">${[['in', 'Entrada'], ['out', 'Saída'], ['transfer', 'Transferência']].map(([v, l]) => `<button type="button" data-v="${v}" class="${(t?.kind || 'out') === v ? 'active' : ''}">${l}</button>`).join('')}</div><input type="hidden" name="kind" value="${t?.kind || 'out'}"/>
        <div class="form-group"><label class="form-label">Descrição *</label><input class="input" name="desc" required value="${esc(t?.desc || '')}"/></div>
        <div class="grid-3"><div class="form-group"><label class="form-label">Valor (R$) *</label><input class="input" type="number" step="0.01" min="0" name="amount" required value="${t?.amount ?? ''}"/></div><div class="form-group"><label class="form-label">Data</label><input class="input" type="date" name="date" value="${t?.date || todayIso()}"/></div><div class="form-group" id="catBox"><label class="form-label">Categoria</label><select class="select" name="category"></select></div></div>
        <div class="grid-2"><div class="form-group"><label class="form-label" id="accLbl">Conta</label><select class="select" name="accountId">${state.accounts.map(a => `<option value="${a.id}" ${t?.accountId === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div><div class="form-group" id="toBox"><label class="form-label">Para a conta</label><select class="select" name="toAccountId">${state.accounts.map(a => `<option value="${a.id}" ${t?.toAccountId === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div></div>
        <div class="form-group"><label class="form-label">Anexo (nota, recibo)</label><input type="file" class="input" id="txAtt" accept="image/*,application/pdf"/></div>
        <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (m) => {
        bindSegs(m); const f = m.querySelector('#txForm'); let att = t?.attachment || '';
        const sync = () => { const k = f.kind.value; m.querySelector('#toBox').classList.toggle('hidden', k !== 'transfer'); m.querySelector('#catBox').classList.toggle('hidden', k === 'transfer'); m.querySelector('#accLbl').textContent = k === 'transfer' ? 'Da conta' : 'Conta'; f.category.innerHTML = (EVENT_FIN_CATEGORIES[k] || []).map(c => `<option ${t?.category === c ? 'selected' : ''}>${c}</option>`).join(''); };
        sync(); f.kind.addEventListener('change', sync);
        m.querySelector('#txAtt').addEventListener('change', async (e) => { if (!e.target.files[0]) return; try { att = await uploadProofFile(e.target.files[0], { scope: 'eventos' }); } catch (err) { e.target.value = ''; ctx.toast(err.message); } });
        f.addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(f); const data = { kind: fd.get('kind'), desc: fd.get('desc'), amount: money(fd.get('amount')), date: fd.get('date'), category: fd.get('kind') === 'transfer' ? 'Transferência' : fd.get('category'), accountId: fd.get('accountId'), toAccountId: fd.get('kind') === 'transfer' ? fd.get('toAccountId') : '', attachment: att }; if (t) Object.assign(t, data); else ev.transactions.unshift({ id: uid('et'), ...data }); if(persist()===false)return; closeModal(); toast('Transação salva!'); rerender(); });
      });
      root.querySelector('#fnNew')?.addEventListener('click', () => txModal(null));
      root.querySelector('#dreCsv')?.addEventListener('click', () => downloadCsvRows(`dre-${ev.name}.csv`, ['Linha', 'Valor'], dreRows(eventDre(ev)).map(([l, v]) => [l, String(v).replace('.', ',')])));
      root.querySelector('#drePdf')?.addEventListener('click', () => { const d = eventDre(ev); printDocument(`DRE — ${ev.name}`, `<h1>Fechamento do evento</h1><p>${esc(ev.name)} • ${esc(eventDateLabel(ev))}</p><table><thead><tr><th>Linha</th><th>Valor</th></tr></thead><tbody>${dreRows(d).map(([l, v]) => `<tr><td>${esc(l)}</td><td>${l === 'Margem (%)' ? esc(String(v)) : fmtBRL(v)}</td></tr>`).join('')}</tbody></table>`); });
      root.querySelectorAll('[data-edit-tx]').forEach(b => b.addEventListener('click', () => txModal(ev.transactions.find(t => t.id === b.dataset.editTx))));
      root.querySelectorAll('[data-del-tx]').forEach(b => b.addEventListener('click', () => { const t=ev.transactions.find(x=>x.id===b.dataset.delTx);if(!t)return;confirmDialog(openModal,closeModal,'Excluir lançamento','Excluir '+t.desc+' ('+fmtBRL(t.amount)+')? O resultado do evento será recalculado.',()=>{ev.transactions=ev.transactions.filter(x=>x!==t);if(persist()===false)return;toast('Lançamento excluído.');rerender();},'Excluir'); }));
      root.querySelector('#fnCsv')?.addEventListener('click', () => downloadCsvRows(`financeiro-${ev.name}.csv`, ['Data', 'Descrição', 'Tipo', 'Categoria', 'Conta', 'Valor'], [...txs.map(t => [t.date, t.desc, t.kind === 'in' ? 'Entrada' : t.kind === 'out' ? 'Saída' : 'Transferência', t.category, accName(t.accountId), (t.kind === 'out' ? -t.amount : t.amount).toFixed(2)]), ['', 'Vendas de ingressos (aprovadas)', 'Entrada', 'Bilheteria', '', s.revenue.toFixed(2)]]));
      root.querySelector('#fnImport')?.addEventListener('change', async (e) => {
        const f = e.target.files[0]; if (!f) return; const text = await f.text();
        const rows = text.split(/\r?\n/).map(l => l.split(/[;,\t]/).map(c => c.replace(/^"|"$/g, '').trim())).filter(r => r.length >= 3);
        const parsed = rows.map(r => { const d = parseDate(r[0]); const v = money(r[r.length - 1]); return d && v ? { date: d.toISOString().slice(0, 10), desc: r.slice(1, -1).join(' ') || 'Importado', v } : null; }).filter(Boolean);
        if (!parsed.length) { toast('Não encontrei linhas no formato data;descrição;valor.'); return; }
        parsed.forEach(p => ev.transactions.unshift({ id: uid('et'), date: p.date, desc: p.desc, category: p.v >= 0 ? 'Outros' : 'Outros', kind: p.v >= 0 ? 'in' : 'out', accountId: 'acc-2', toAccountId: '', amount: Math.abs(p.v), attachment: '' }));
        if(persist()===false)return; toast(`${parsed.length} lançamentos importados. Revise as categorias.`); rerender();
      });
      root.querySelector('#fnCancel')?.addEventListener('click', () => {
        if(ev.cancelled){toast('Este evento já está cancelado.');return;}
        const relevant=ev.orders.filter(o=>['Aprovado','Pendente'].includes(o.status));
        if(relevant.some(o=>(o.tickets||[]).some(t=>t.checkedInAt))){
          openModal('Cancelamento indisponível','<p>Este evento tem ingressos já utilizados. Não é possível estornar todos automaticamente. Confira os pedidos individualmente e preserve os registros da portaria.</p><div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Voltar</button></div>');return;
        }
        const paid=relevant.filter(o=>o.status==='Aprovado'&&o.total>0);
        confirmDialog(openModal,closeModal,'Cancelar evento e estornar todos',`O evento sai do site, as vendas fecham e ${paid.length} pedidos aprovados serão estornados (simulação). Reservas pendentes serão liberadas. Continuar?`,()=>{
          try{commitLocal(state,persist,()=>{
            for(const o of relevant){if(o.status==='Aprovado')refundOrder(state,ev,o,'Evento cancelado');else{commitOrder(ev,o,-1);o.status='Rejeitado';o.reason='Evento cancelado';}}
            ev.cancelled=true;ev.salesEnabled=false;ev.showInStore=false;
          });}catch(err){toast(err.message);return;}
          toast('Evento cancelado e pedidos estornados.');rerender();
        },'Cancelar evento');
      });
    }
  };
}

/* ---------------- Configurações + prévia ---------------- */
function cropTo34(file) {
  return new Promise(async (res) => {
    const src = await compressImage(file, 1600, 0.9);
    const img = new Image(); img.onload = () => { const r = 3 / 4; let w = img.width, h = img.height; if (w / h > r) w = h * r; else h = w / r; const c = document.createElement('canvas'); c.width = Math.min(900, w); c.height = c.width / r; c.getContext('2d').drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', 0.82)); }; img.src = src;
  });
}
export function richText(s) { return esc(s || '').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br/>'); }
function previewHtml(ev) {
  const types = ev.ticketTypes.map(t => ({ t, l: currentLot(t, 'online') }));
  return `<div class="ev-preview ${ev.theme === 'light' ? 'light' : ''}"><div class="ev-prev-img ${ev.image ? '' : 'ph-stripes'}" style="${ev.image ? `background-image:url('${esc(ev.image)}')${ev.imagePos ? `;background-position:${esc(ev.imagePos)}` : ''}` : ''}">${ev.image ? '' : `<span class="ph-name">${esc(ev.name)}<small>Cartaz 3:4</small></span>`}</div><div class="ev-prev-body"><div class="ev-prev-date">${esc(eventDateLabel(ev))}</div><h3>${esc(ev.name)}</h3><div class="ev-prev-loc"> ${esc(ev.location)}${ev.mapsUrl ? ' • <u>ver no mapa</u>' : ''}</div><p>${richText(ev.description).slice(0, 400)}</p>${types.map(({ t, l }) => `<div class="ev-prev-tk"><span>${esc(t.name)}<small>${l ? esc(l.name) : 'Esgotado'}</small></span><strong>${l ? fmtBRL(l.price) : '—'}</strong></div>`).join('')}<div class="ev-prev-btn">Comprar ingressos</div></div></div>`;
}
function viewConfig(ctx, ev) {
  const { persist, toast, rerender, state } = ctx;
  return {
    html: `<div class="event-config"><div class="card"><div class="card-header"><div class="card-title">Dados do evento</div></div><form id="cfgForm" class="event-form">
      <div class="form-group"><label class="form-label">Nome *</label><input class="input" name="name" required value="${esc(ev.name)}"/></div>
      <div class="event-config-fields"><div class="form-group"><label class="form-label">Início *</label><input class="input" type="datetime-local" name="startAt" required value="${toInputDateTime(ev.startAt)}"/></div><div class="form-group"><label class="form-label">Fim</label><input class="input" type="datetime-local" name="endAt" value="${toInputDateTime(ev.endAt)}"/></div></div>
      <div class="event-config-fields"><div class="form-group"><label class="form-label">Local *</label><input class="input" name="location" required value="${esc(ev.location)}"/></div><div class="form-group"><label class="form-label">Link do Google Maps</label><input class="input" name="mapsUrl" value="${esc(ev.mapsUrl || '')}" placeholder="https://maps.app.goo.gl/…"/></div></div>
      <div class="form-group"><label class="form-label">Descrição (use **texto** para negrito)</label><textarea class="textarea" name="description" rows="6">${esc(ev.description || '')}</textarea></div>
      <div class="form-group"><label class="form-label">Imagem do evento (corta em 3:4 automaticamente)</label><div class="event-file-row"><input type="file" accept="image/*" class="input" id="cfgImg"/>${ev.image ? '<button type="button" class="btn btn-ghost btn-xs" id="cfgImgDel">Remover</button>' : ''}</div>
        ${ev.image ? (() => { const [x, y] = String(ev.imagePos || '50% 50%').split(' ').map(v => parseInt(v, 10)); return `<div class="event-config-fields event-progress-spacing"><label class="form-label event-range-label">Enquadramento horizontal<input type="range" min="0" max="100" value="${x}" id="cfgPosX" class="event-full-width"/></label><label class="form-label event-range-label">Enquadramento vertical<input type="range" min="0" max="100" value="${y}" id="cfgPosY" class="event-full-width"/></label></div>`; })() : ''}</div>
      <div class="event-config-fields"><div class="form-group"><label class="form-label">Meta de arrecadação (R$)</label><input class="input" type="number" name="goalRevenue" value="${ev.goalRevenue || 0}"/></div><div class="form-group"><label class="form-label">Taxa de serviço online (%)</label><input class="input" type="number" step="0.5" min="0" max="20" name="serviceFeePct" value="${ev.serviceFeePct}"/></div><div class="form-group"><label class="form-label">Tema da página</label><select class="select" name="theme"><option value="dark" ${ev.theme !== 'light' ? 'selected' : ''}>Escuro</option><option value="light" ${ev.theme === 'light' ? 'selected' : ''}>Claro</option></select></div></div>
      ${eventScope(state) ? '' : `<div class="form-group"><label class="form-label">Cargo responsável (opcional)</label><select class="input" name="ownerRole"><option value="">— Diretoria geral —</option>${Object.keys(state.rolePerms || {}).map(r => `<option ${ev.ownerRole === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select><div class="text-dim event-meta">Quem tem cargo só de eventos (ex.: Filantropia) enxerga apenas os eventos em que ele é o responsável.</div></div>`}
      <div class="event-config-rules"><h3>Regras de venda online</h3>
      ${toggleRow('mpAutoReceive', 'Recebimento automático (Mercado Pago, simulado)', 'Pedidos online entram aprovados. Desligado, ficam pendentes até você conferir o comprovante.', ev.mpAutoReceive)}
      ${toggleRow('passFeeToBuyer', 'Repassar taxa ao comprador', 'A taxa aparece separada no checkout.', ev.passFeeToBuyer)}
      <div class="form-group"><label class="form-label" for="evMaxPer">Máximo de ingressos por pedido</label><input class="input" type="number" min="1" max="50" required name="maxPerOrder" id="evMaxPer" value="${ev.maxPerOrder || 10}"/></div></div>
      ${toggleRow('absorbPdvFee', 'Absorver a taxa no PDV e promoters', 'Comprador presencial paga só o valor do lote.', ev.absorbPdvFee)}
      <button class="btn btn-primary event-save-spacing">Salvar</button></form></div>
      <div class="card event-config-preview"><div class="card-header"><div><div class="card-title">Prévia da página</div><div class="card-subtitle">Atualiza enquanto você edita</div></div></div><div id="evPrev">${previewHtml(ev)}</div></div></div>
      <div class="event-section-top">${photoManagerHtml(ev.photos || [], { hint: eventStatus(ev) === 'Já rolou' ? 'O evento já rolou: suba as melhores fotos e elas aparecem na página pública dele.' : 'Depois do evento, suba as melhores fotos. Elas aparecem na página pública e no card de "Já rolou".' })}</div>`,
    bind(root) {
      const f = root.querySelector('#cfgForm'); const draft = { ...ev };
      const read = () => { const fd = new FormData(f); Object.assign(draft, { ...(fd.has('ownerRole') ? { ownerRole: fd.get('ownerRole') } : {}), name: fd.get('name'), startAt: fd.get('startAt'), endAt: fd.get('endAt'), location: fd.get('location'), mapsUrl: fd.get('mapsUrl'), description: fd.get('description'), goalRevenue: +fd.get('goalRevenue') || 0, serviceFeePct: +fd.get('serviceFeePct') || 0, theme: fd.get('theme'), absorbPdvFee: !!fd.get('absorbPdvFee'), mpAutoReceive: !!fd.get('mpAutoReceive'), passFeeToBuyer: !!fd.get('passFeeToBuyer'), maxPerOrder: Math.min(50,Math.max(1,Number(fd.get('maxPerOrder'))||10)) }); root.querySelector('#evPrev').innerHTML = previewHtml(draft); };
      f.addEventListener('input', read); f.addEventListener('change', read);
      root.querySelector('#cfgImg').addEventListener('change', async (e) => { if (e.target.files[0]) { draft.image = await cropTo34(e.target.files[0]); read(); } });
      root.querySelector('#cfgImgDel')?.addEventListener('click', () => { draft.image = ''; draft.imagePos = ''; read(); });
      const posUpd = () => { draft.imagePos = `${root.querySelector('#cfgPosX').value}% ${root.querySelector('#cfgPosY').value}%`; root.querySelector('#evPrev').innerHTML = previewHtml(draft); };
      root.querySelector('#cfgPosX')?.addEventListener('input', posUpd); root.querySelector('#cfgPosY')?.addEventListener('input', posUpd);
      ev.photos = ev.photos || []; bindPhotoManager(root, ev.photos, () => { if(persist()===false)return; toast('Fotos do rolê atualizadas.'); rerender(); }, { toast });
      f.addEventListener('submit', (e) => { e.preventDefault(); read(); if (draft.endAt && draft.endAt < draft.startAt) { toast('O fim precisa ser depois do início.'); return; } Object.assign(ev, draft); if(persist()===false)return; toast('Evento salvo!'); rerender(); });
    }
  };
}
