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
import { fmtBRL, esc, renderQrSvg } from './store.js';
import { uid, todayIso, fmtDate, kpi, badge, statusBadge, toggleRow, emptyState, filterChips, waLink, downloadCsvRows, printDocument, pct, compressImage, readFileAsDataUrl, confirmDialog, openDrawer, closeDrawer, discountInput, bindSegs, readDiscount, discountLabel, applyDiscount, barChart, hbars, donutChart, copyText, toInputDateTime, parseDate, bindDragSort, sum, money, photoManagerHtml, bindPhotoManager, openProofModal } from './ui.js';
import { attachProof, makePlan, creditAccount, recordSalePayment, buildPixBrCode, resolveReceivingPixAccount, proofBoxHtml, bindProof, needsProof, ticketKitHtml, bindTicketKit, installmentsHtml, bindInstallments, paidSoFar, installmentLink, MAX_INSTALLMENTS } from './sales-extras.js';
import { eventStatus, eventDateLabel, currentLot, lotState, lotPrice, eventStats, promoterStats, buildOrder, commitOrder, EVENT_FIN_CATEGORIES, newEvent, comboAvailable, ticketUrl, ticketSig, parseTicketScan, ticketState, orderFinance, orderPayBadgesHtml } from './events-core.js';
import { viewPdvEventos } from './views-pdv.js';

let listFilter = 'Próximos';
let orderFilter = 'Todos';
let orderSearch = '';
let doorSearch = '';
let doorFilter = 'Aguardando';
let doorMode = 'lista';
let doorAutoConfirm = false;
let pdvCart = {};
let pdvStep = 1;
let pdvBuyer = null;
let pdvDone = '';
let extDone = '', extDraft = {}, extProof = '';

const TABS = [['lista', 'Todos os eventos'], ['geral', 'Visão geral'], ['ingressos', 'Ingressos'], ['pedidos', 'Pedidos'], ['porta', 'Portaria'], ['pdv', 'Ponto de venda'], ['promoters', 'Promoters'], ['financeiro', 'Financeiro'], ['operacao','Operação e pós-evento'], ['config', 'Configurações']];

export function renderEventos(ctx) {
  const { state, navigate } = ctx;
  let subtab = ctx.subtab || 'geral';
  if (subtab === 'externa') subtab = 'pdv';
  const vis = visibleEvents(state); const ev = vis.find(e => e.id === state.activeEventId) || vis[0];
  if (!ev) subtab = 'lista';
  const views = { lista: viewList, geral: viewOverview, ingressos: viewTickets, pedidos: viewOrders, porta: viewDoor, pdv: (c, e) => viewPdvEventos(c, e?.id), promoters: viewPromoters, financeiro: viewFinance, operacao:renderEventOps, config: viewConfig };
  const v = (views[subtab] || viewOverview)(ctx, ev);
  const st = ev ? eventStatus(ev) : '';
  const hero = subtab === 'lista' || !ev
    ? `<div class="page-hero"><div><h1>Eventos e ingressos</h1><p>${vis.length} eventos${eventScope(state) ? ` de ${eventScope(state)}` : ''} • lotes com virada automática, combos, promoters e portaria</p></div><div class="hero-actions"><button class="btn btn-white" id="evNew">+ Novo evento</button></div></div>`
    : `<div class="page-hero"><div><h1>${esc(ev.name)}</h1><p>${esc(eventDateLabel(ev))} • ${esc(ev.location)} ${st !== 'Próximo' ? `• ${st}` : ''}</p></div><div class="hero-actions"><button class="btn btn-glass" id="evSwitch">Trocar evento</button><a class="btn btn-white" href="/?evento=${encodeURIComponent(ev.id)}" target="_blank" rel="noopener" style="text-decoration:none;">Ver página pública ↗</a></div></div>`;
  return {
    html: `${hero}${ev ? `<div class="subtabs" style="overflow-x:auto;">${TABS.map(([id, l]) => `<button class="subtab-btn ${subtab === id ? 'active' : ''}" data-subtab="${id}">${l}${id === 'pedidos' && ev && eventStats(ev).pending ? ` (${eventStats(ev).pending})` : ''}</button>`).join('')}</div>` : ''}${v.html}`,
    bind(root) {
      root.querySelectorAll('[data-subtab]').forEach(b => b.addEventListener('click', () => navigate('eventos', b.dataset.subtab)));
      root.querySelector('#evGoPdv')?.addEventListener('click', () => navigate('pdv', 'caixa'));
      root.querySelector('#evSwitch')?.addEventListener('click', () => navigate('eventos', 'lista'));
      root.querySelector('#evNew')?.addEventListener('click', () => { const e = newEvent(state.user.name); e.ownerRole = eventScope(state); state.events.unshift(e); state.activeEventId = e.id; if(ctx.persist()===false)return; ctx.toast('Evento criado! Complete os dados e abra as vendas.'); navigate('eventos', 'config'); });
      v.bind?.(root);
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
    ${list.length ? `<div class="grid-3">${list.map(e => { const s = eventStats(e); const goal = pct(s.revenue, e.goalRevenue || 1); return `<div class="card ev-card ${e.id === state.activeEventId ? 'is-active' : ''}">
      <div class="ev-thumb ${e.image ? '' : 'ph-stripes'}" style="${e.image ? `background-image:url('${esc(e.image)}')${e.imagePos ? `;background-position:${esc(e.imagePos)}` : ''}` : ''}">${e.image ? '' : `<span class="ph-name">${esc(e.name)}</span>`}<span class="ev-thumb-badge">${e.cancelled ? badge('Cancelado', 'danger') : e.salesEnabled ? badge('Vendas abertas', 'success') : badge('Vendas fechadas', 'neutral')}</span></div>
      <strong style="display:block;margin-top:10px;">${esc(e.name)}</strong><div class="text-dim" style="font-size:12px;">${esc(eventDateLabel(e))} • ${esc(e.location)}</div>
      <div style="display:flex;gap:14px;font-size:12.5px;margin:10px 0 6px;"><span><strong class="tabular">${s.tickets}</strong> ingressos</span><span class="text-success tabular"><strong>${fmtBRL(s.revenue)}</strong></span><span class="text-dim">${goal}% da meta</span></div>
      <div class="progress-bar" style="margin-bottom:12px;"><div class="progress-fill green" style="width:${Math.min(100, goal)}%"></div></div>
      <div style="display:flex;gap:6px;"><button class="btn btn-primary btn-sm" style="flex:1;" data-open-ev="${e.id}">Gerenciar</button><button class="btn btn-secondary btn-sm" data-dup-ev="${e.id}" title="Duplicar">Duplicar</button><button class="btn btn-danger btn-sm" data-del-ev="${e.id}">Apagar</button></div>
    </div>`; }).join('')}</div>` : emptyState('🎟️', 'Nenhum evento aqui', listFilter === 'Próximos' ? 'Crie um evento para começar a vender ingressos.' : 'Nada por enquanto.')}`,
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
    html: `<div class="grid-4" style="margin-bottom:18px;">${kpi('Recebido em caixa', fmtBRL(s.revenue), s.receivable > 0 ? `+ ${fmtBRL(s.receivable)} a receber (${s.openOrders} parcelado(s))` : `${s.orders} pedidos aprovados`, 'success')}${kpi('Ingressos emitidos', s.tickets, cap ? `${soldLots} de ${cap} vagas dos lotes (${pct(soldLots, cap)}%)` : '')}${kpi('Ticket médio', fmtBRL(s.avg), s.receivable > 0 ? `total vendido ${fmtBRL(s.contracted)}` : 'por ingresso pago')}${kpi('Check-ins', `${s.checked}/${s.tickets}`, `${pct(s.checked, s.tickets)}% já entraram`)}</div>
    ${(s.receivable > 0 || s.inReviewInsts > 0) ? `<div class="card" style="margin-bottom:18px;padding:12px 16px;border-color:rgba(245,208,24,.4);background:rgba(245,208,24,.07);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;"><div><strong class="text-warning">Parcelamento ativo neste evento</strong><div class="text-muted" style="font-size:12.5px;">Em caixa: <strong class="text-success tabular">${fmtBRL(s.revenue)}</strong> • Falta receber: <strong class="text-warning tabular">${fmtBRL(s.receivable)}</strong>${s.overdueInsts ? ` • <strong class="text-danger">${s.overdueInsts} parcela(s) atrasada(s)</strong>` : ''}${s.inReviewInsts ? ` • <strong class="text-accent">${s.inReviewInsts} comprovante(s) enviado(s) para aprovar</strong>` : ''}</div></div><button class="btn btn-secondary btn-sm" data-subtab="pedidos">Ver pedidos parcelados →</button></div>` : ''}
    <div class="card" style="margin-bottom:18px;"><div class="card-header"><div><div class="card-title">Termômetro da meta</div><div class="card-subtitle">${fmtBRL(s.revenue)} de ${fmtBRL(ev.goalRevenue || 0)}</div></div><strong class="tabular" style="font-size:22px;">${goal}%</strong></div><div class="thermo"><div class="thermo-fill" style="width:${Math.min(100, goal)}%"></div></div></div>
    <div class="grid-2" style="margin-bottom:18px;">
      <div class="card"><div class="card-header"><div class="card-title">Vendas por dia</div></div>${barChart(days.map(([d, v]) => ({ label: d.slice(8, 10) + '/' + d.slice(5, 7), values: [v] })), { colors: ['#10b981'] })}</div>
      <div class="card"><div class="card-header"><div class="card-title">Receita por canal</div></div>${donutChart(Object.entries(s.byChannel).map(([k, v]) => ({ label: k, value: v })))}</div>
    </div>
    <div class="card"><div class="card-header"><div><div class="card-title">Lotes agora</div><div class="card-subtitle">O próximo lote entra sozinho quando o atual esgota ou a data acaba</div></div><button class="btn btn-secondary btn-sm" data-subtab="ingressos">Gerenciar ingressos</button></div>
      <div class="stack-16">${ev.ticketTypes.map(t => { const cur = currentLot(t, 'online') || currentLot(t, 'presencial'); return `<div class="product-item" style="justify-content:space-between;"><div><strong>${esc(t.name)}</strong> <span class="text-dim" style="font-size:12px;">${(s.byType[t.name] || 0)} vendidos</span></div><div>${cur ? `${badge(cur.name, 'success')} <strong class="tabular">${fmtBRL(cur.price)}</strong>${cur.infinite ? '' : ` <span class="text-dim">• restam ${cur.qty - cur.sold}</span>`}` : badge('Esgotado / sem lote', 'danger')}</div></div>`; }).join('')}</div>
    </div>`
  };
}

/* ---------------- Ingressos (tipos, lotes, combos, cortesias) ---------------- */
function viewTickets(ctx, ev) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  return {
    html: `<div class="card" style="margin-bottom:18px;"><div class="card-header"><div><div class="card-title">Tipos de ingresso e lotes</div><div class="card-subtitle">Arraste os lotes para mudar a ordem de virada. Cada lote pode ter preço de sócio, datas e quantidade.</div></div><div style="display:flex;gap:6px;flex-wrap:wrap;"><button class="btn btn-secondary btn-sm" id="tkCourtesy">+ Cortesia</button><button class="btn btn-primary btn-sm" id="tkNewType">+ Tipo de ingresso</button></div></div>
      ${ev.ticketTypes.length ? ev.ticketTypes.map(t => `<div class="ticket-type">
        <div class="ticket-type-head"><div><strong>${esc(t.name)}</strong>${t.description ? `<div class="text-dim" style="font-size:12px;">${esc(t.description)}</div>` : ''}</div><div style="display:flex;gap:6px;"><button class="btn btn-ghost btn-xs" data-edit-type="${t.id}">Editar tipo</button><button class="btn btn-secondary btn-xs" data-new-lot="${t.id}">+ Lote</button><button class="btn btn-danger btn-xs" data-del-type="${t.id}">Apagar</button></div></div>
        <div class="lot-list" data-lots-of="${t.id}">${t.lots.map((l, i) => { const stt = lotState(t, l); const p = l.infinite ? 0 : pct(l.sold, l.qty); return `<div class="lot-row" data-drag-id="${l.id}"><span class="drag-handle">⋮⋮</span><span class="lot-order">${i + 1}</span><div style="flex:1;min-width:0;"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;"><strong>${esc(l.name)}</strong>${badge(stt, stt.startsWith('Em venda') ? 'success' : stt === 'Esgotado' ? 'danger' : stt === 'Pausado' || stt === 'Encerrado' ? 'neutral' : 'warning')}${l.presencialOnly ? badge('Só presencial', 'warning') : ''}${l.infinite ? badge('Sem limite', 'accent') : ''}</div><div class="text-dim" style="font-size:12px;">${fmtBRL(l.price)}${Number(l.socioDiscount?.value) ? ` • sócio ${fmtBRL(applyDiscount(l.price, l.socioDiscount))} (${discountLabel(l.socioDiscount)})` : ''}${l.startAt || l.endAt ? ` • ${l.startAt ? 'de ' + fmtDate(l.startAt, true) : ''} ${l.endAt ? 'até ' + fmtDate(l.endAt, true) : ''}` : ''}</div>${l.infinite ? '' : `<div class="progress-bar" style="margin-top:6px;"><div class="progress-fill" style="width:${p}%"></div></div>`}</div><span class="tabular text-muted" style="font-size:12.5px;">${l.sold}${l.infinite ? '' : '/' + l.qty}</span><button class="btn btn-secondary btn-xs" data-edit-lot="${t.id}|${l.id}">Editar</button><button class="btn btn-ghost btn-xs" data-del-lot="${t.id}|${l.id}">✕</button></div>`; }).join('') || '<div class="text-dim" style="font-size:12.5px;padding:8px;">Nenhum lote.</div>'}</div>
      </div>`).join('') : emptyState('🎟️', 'Nenhum tipo de ingresso', 'Crie Pista, Camarote, Open Bar…')}
    </div>
    <div class="grid-2">
      <div class="card"><div class="card-header"><div><div class="card-title">Combos (${ev.combos.length})</div><div class="card-subtitle">Pacotes com vários ingressos e limite de vendas</div></div><button class="btn btn-secondary btn-sm" id="cbNew">+ Combo</button></div>
        <div class="stack-16">${ev.combos.length ? ev.combos.map(c => `<div class="product-item" style="justify-content:space-between;"><div><strong>${esc(c.name)}</strong> ${c.active ? (comboAvailable(ev, c) ? badge('À venda', 'success') : badge('Indisponível', 'warning')) : badge('Pausado', 'neutral')}<div class="text-dim" style="font-size:12px;">${c.items.map(i => `${i.qty}x ${esc(ev.ticketTypes.find(t => t.id === i.typeId)?.name || '?')}`).join(' + ')} • ${c.sold}${c.limit ? '/' + c.limit : ''} vendidos • <strong class="text-accent">${fmtBRL(c.price)}</strong></div></div><div style="display:flex;gap:4px;"><button class="btn btn-secondary btn-xs" data-edit-cb="${c.id}">Editar</button><button class="btn btn-ghost btn-xs" data-del-cb="${c.id}">✕</button></div></div>`).join('') : '<div class="text-dim" style="font-size:13px;">Nenhum combo.</div>'}</div>
      </div>
      <div class="card"><div class="card-header"><div class="card-title">Venda</div></div>
        ${toggleRow('salesEnabled', 'Vendas abertas', 'Fechar pausa o site, o PDV e os promoters.', ev.salesEnabled, 'data-evflag="salesEnabled"')}
        ${toggleRow('showInStore', 'Mostrar no site público', 'Aparece na aba Eventos.', ev.showInStore, 'data-evflag="showInStore"')}
        ${toggleRow('mpAutoReceive', 'Recebimento automático (Mercado Pago, simulado)', 'Pedidos online entram aprovados. Desligado, ficam pendentes até você conferir o comprovante.', ev.mpAutoReceive, 'data-evflag="mpAutoReceive"')}
        ${toggleRow('passFeeToBuyer', `Repassar taxa de ${ev.serviceFeePct}% ao comprador online`, 'A taxa aparece separada no checkout.', ev.passFeeToBuyer, 'data-evflag="passFeeToBuyer"')}
        <div class="form-group" style="margin-top:10px;"><label class="form-label">Máximo de ingressos por pedido</label><input class="input" type="number" min="1" max="50" id="evMaxPer" value="${ev.maxPerOrder || 10}" style="width:120px;"/></div>
      </div>
    </div>`,
    bind(root) {
      root.querySelectorAll('[data-evflag]').forEach(i => i.addEventListener('change', () => { ev[i.dataset.evflag] = i.checked; if(persist()===false)return; toast('Salvo!'); }));
      root.querySelector('#evMaxPer')?.addEventListener('change', (e) => { ev.maxPerOrder = Math.max(1, +e.target.value || 10); if(persist()===false)return; toast('Salvo!'); });
      root.querySelectorAll('[data-lots-of]').forEach(list => bindDragSort(list, (ids) => { const t = ev.ticketTypes.find(x => x.id === list.dataset.lotsOf); t.lots.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); if(persist()===false)return; toast('Ordem dos lotes salva.'); rerender(); }));
      const typeModal = (t) => openModal(t ? 'Editar tipo de ingresso' : 'Novo tipo de ingresso', `<form id="ttForm"><div class="form-group"><label class="form-label">Nome *</label><input class="input" name="name" required value="${esc(t?.name || '')}" placeholder="Ex.: Pista, Camarote, Open Bar"/></div><div class="form-group"><label class="form-label">Descrição (aparece no site)</label><input class="input" name="description" value="${esc(t?.description || '')}"/></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (m) => m.querySelector('#ttForm').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); if (t) { t.name = fd.get('name'); t.description = fd.get('description'); } else ev.ticketTypes.push({ id: uid('tt'), name: fd.get('name'), description: fd.get('description'), lots: [] }); if(persist()===false)return; closeModal(); toast('Tipo salvo!'); rerender(); }));
      root.querySelector('#tkNewType')?.addEventListener('click', () => typeModal(null));
      root.querySelectorAll('[data-edit-type]').forEach(b => b.addEventListener('click', () => typeModal(ev.ticketTypes.find(t => t.id === b.dataset.editType))));
      root.querySelectorAll('[data-del-type]').forEach(b => b.addEventListener('click', () => { const t = ev.ticketTypes.find(x => x.id === b.dataset.delType); if (t.lots.some(l => l.sold)) { toast('Esse tipo já tem ingressos vendidos. Pause os lotes em vez de apagar.'); return; } ev.ticketTypes = ev.ticketTypes.filter(x => x !== t); if(persist()===false)return; rerender(); }));
      const lotModal = (t, l) => openModal(l ? `Editar ${esc(l.name)}` : `Novo lote — ${esc(t.name)}`, `<form id="lotForm"><div class="grid-2"><div class="form-group"><label class="form-label">Nome *</label><input class="input" name="name" required value="${esc(l?.name || `${t.lots.length + 1}º Lote`)}"/></div><div class="form-group"><label class="form-label">Preço (R$) *</label><input class="input" type="number" step="0.01" min="0" name="price" required value="${l?.price ?? ''}"/></div></div>
        ${discountInput('socio', l?.socioDiscount || { type: 'pct', value: 0 })}
        <div class="grid-2"><div class="form-group"><label class="form-label">Quantidade</label><input class="input" type="number" min="0" name="qty" value="${l?.qty ?? 100}"/></div><div class="form-group" style="display:flex;align-items:flex-end;"><label class="chip"><input type="checkbox" name="infinite" ${l?.infinite ? 'checked' : ''}/> Sem limite de quantidade</label></div></div>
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
        <label class="form-label">Ingressos do combo</label>${ev.ticketTypes.map(t => `<div class="product-item" style="justify-content:space-between;"><span>${esc(t.name)}</span><input class="input" type="number" min="0" max="20" name="q_${t.id}" value="${c?.items.find(i => i.typeId === t.id)?.qty || 0}" style="width:90px;"/></div>`).join('')}
        ${toggleRow('active', 'Combo à venda', '', c ? c.active : true)}<div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (m) => m.querySelector('#cbForm').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); const items = ev.ticketTypes.map(t => ({ typeId: t.id, qty: +fd.get('q_' + t.id) || 0 })).filter(i => i.qty); if (!items.length) { toast('Coloque pelo menos um ingresso no combo.'); return; } const data = { name: fd.get('name'), price: money(fd.get('price')), limit: +fd.get('limit') || 0, items, active: !!fd.get('active') }; if (c) Object.assign(c, data); else ev.combos.push({ id: uid('cb'), sold: 0, ...data }); if(persist()===false)return; closeModal(); toast('Combo salvo!'); rerender(); }));
      root.querySelector('#cbNew')?.addEventListener('click', () => comboModal(null));
      root.querySelectorAll('[data-edit-cb]').forEach(b => b.addEventListener('click', () => comboModal(ev.combos.find(c => c.id === b.dataset.editCb))));
      root.querySelectorAll('[data-del-cb]').forEach(b => b.addEventListener('click', () => { ev.combos = ev.combos.filter(c => c.id !== b.dataset.delCb); if(persist()===false)return; rerender(); }));
      root.querySelector('#tkCourtesy')?.addEventListener('click', () => openModal('Emitir cortesia', `<form id="ctForm"><div class="grid-2"><div class="form-group"><label class="form-label">Nome do convidado *</label><input class="input" name="buyer" required/></div><div class="form-group"><label class="form-label">CPF</label><input class="input" name="cpf"/></div></div><div class="grid-2"><div class="form-group"><label class="form-label">Tipo</label><select class="select" name="typeId">${ev.ticketTypes.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Quantidade</label><input class="input" type="number" min="1" max="10" name="qty" value="1"/></div></div><div class="form-group"><label class="form-label">WhatsApp (para enviar o ingresso)</label><input class="input" name="phone"/></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Emitir</button></div></form>`, (m) => m.querySelector('#ctForm').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); try { const o = buildOrder(ev, { items: [{ kind: 'lot', typeId: fd.get('typeId'), qty: +fd.get('qty') }], buyer: fd.get('buyer'), cpf: fd.get('cpf'), phone: fd.get('phone'), channel: 'PDV', courtesy: true, sellerName: state.user.name }); commitOrder(ev, o); ev.orders.unshift(o); if(persist()===false)return; closeModal(); toast('Cortesia emitida!'); rerender(); } catch (err) { toast(err.message); } })));
    }
  };
}

/* ---------------- Pedidos ---------------- */
function orderRow(ev, o) {
  const pr = ev.promoters.find(p => p.id === o.promoterId);
  const fin = orderFinance(o);
  return `<tr data-open-order="${o.id}" style="cursor:pointer;"><td><strong>${esc(o.buyer)}</strong><div class="text-dim" style="font-size:11.5px;">#${esc(o.code)} • ${fmtDate(o.createdAt, true)}</div></td><td style="max-width:260px;">${o.items.map(i => `${i.qty}x ${esc(i.name)}`).join('<br/>')}</td><td>${esc(o.channel)}${pr ? `<div class="text-dim" style="font-size:11px;">${esc(pr.name)}</div>` : ''}</td><td>${esc(o.payment)}${o.proof ? ' 📎' : ''}${fin.isInstallment ? `<div class="text-dim" style="font-size:11px;">${fin.paidCount}/${fin.totalCount} pagas</div>` : ''}</td><td class="tabular"><strong>${fmtBRL(o.total)}</strong>${fin.hasDebt ? `<div style="font-size:11px;" class="text-warning">Pago ${fmtBRL(fin.paid)} • Deve ${fmtBRL(fin.remaining)}</div>` : ''}</td><td><div style="display:flex;gap:4px;flex-wrap:wrap;">${orderPayBadgesHtml(o)}</div></td></tr>`;
}
function matchOrderChip(o, id) {
  if (id === 'Todos') return true;
  if (id === 'A pagar') return orderFinance(o).hasDebt;
  if (id === 'Em análise') return orderFinance(o).inReviewCount > 0;
  return o.status === id || o.channel === id;
}
function viewOrders(ctx, ev) {
  const { rerender } = ctx;
  const all = ev.orders;
  let list = all.filter(o => matchOrderChip(o, orderFilter));
  if (orderSearch) { const q = orderSearch.toLowerCase(); list = list.filter(o => String(o.buyer||'').toLowerCase().includes(q) || o.code.toLowerCase().includes(q) || (o.cpf || '').includes(q) || o.tickets.some(t => String(t.holder||'').toLowerCase().includes(q))); }
  const chips = ['Todos', 'Aprovado', 'A pagar', 'Em análise', 'Pendente', 'Rejeitado', 'Estornado', 'Online', 'PDV', 'Externa', 'Promoter', 'Cortesia'].map(id => ({ id, label: id, count: all.filter(o => matchOrderChip(o, id)).length }));
  return {
    html: `<div class="card"><div class="card-header"><div><div class="card-title">Pedidos de ingressos (${all.length})</div><div class="card-subtitle">Clique num pedido para ver comprovantes, parcelas a receber, titulares e QR Codes</div></div><div style="display:flex;gap:6px;flex-wrap:wrap;"><input class="input" id="ordQ" placeholder="Nome, código, CPF ou titular" value="${esc(orderSearch)}" style="width:230px;"/><button class="btn btn-secondary btn-sm" id="ordSyncProofs" title="Buscar comprovantes enviados pelos links">🔄 Comprovantes</button><button class="btn btn-secondary btn-sm" id="ordCsv">CSV</button><button class="btn btn-secondary btn-sm" id="ordHolders">Lista de titulares</button><button class="btn btn-secondary btn-sm" id="ordPdf">PDF</button></div></div>${filterChips(chips, orderFilter)}
    ${list.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Comprador</th><th>Itens</th><th>Canal</th><th>Pagamento</th><th>Valores</th><th>Situação</th></tr></thead><tbody>${list.map(o => orderRow(ev, o)).join('')}</tbody></table></div>` : emptyState('🧾', 'Nenhum pedido neste filtro', 'Os pedidos do site, PDV, venda externa e promoters aparecem aqui.')}</div>`,
    bind(root) {
      root.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => { orderFilter = b.dataset.filter; rerender(); }));
      const q = root.querySelector('#ordQ'); q?.addEventListener('change', () => { orderSearch = q.value; rerender(); });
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
  const msg = `🦁 Ingresso — ${ev.name}\nTitular: ${t.holder}\n${t.typeName} (${t.lotName})\nSeu ingresso (QR Code): ${url}\nNúmero: ${t.code}\n${eventDateLabel(ev)} • ${ev.location}\nApresente o QR Code na portaria.`;
  ctx.openModal(`Ingresso ${esc(t.code)}`, `<div class="ticket-pass" style="gap:16px;align-items:center;"><div style="flex:1;min-width:200px;"><div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">${t.checkedInAt ? badge(`Compareceu ${fmtDate(t.checkedInAt, true)}`, 'success') : badge('Válido para entrada', 'success')}${fin?.hasDebt ? badge(fin.finLabel, fin.finTone) : fin ? badge('Quitado', 'neutral') : ''}</div><h3 style="font-family:var(--font-display);font-size:18px;margin:6px 0 4px;">${esc(ev.name)}</h3><div class="text-muted" style="font-size:12.5px;margin-bottom:10px;">${esc(eventDateLabel(ev))} • ${esc(ev.location)}</div><div><strong>${esc(t.holder)}</strong> <span class="text-dim">${t.cpf ? '• CPF ' + esc(t.cpf) : ''}</span></div><div class="text-dim" style="font-size:12px;">${esc(t.typeName)} — ${esc(t.lotName)} • <strong class="text-accent">${esc(t.code)}</strong></div></div><div class="qr-box" style="background:#fff;padding:10px;border-radius:12px;">${renderQrSvg(url, 148)}</div></div><div class="modal-footer"><button type="button" class="btn btn-ghost btn-sm" id="tkCopyUrl">🔗 Copiar link</button><a class="btn btn-secondary btn-sm" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}" style="text-decoration:none;">📲 Enviar no WhatsApp</a><button class="btn btn-primary btn-sm" data-close-modal>Fechar</button></div>`, (m) => {
    m.querySelector('#tkCopyUrl')?.addEventListener('click', () => copyText(url, ctx.toast));
  });
}

export function openOrderDrawer(ctx, ev, o) {
  if (!o) return;
  const { state, persist, toast, rerender } = ctx;
  const pr = ev.promoters.find(p => p.id === o.promoterId);
  const fin = orderFinance(o);
  const html = `<div class="drawer-head"><div><div class="text-dim" style="font-size:12px;">Pedido #${esc(o.code)}</div><h2 style="font-family:var(--font-display);font-size:20px;margin-bottom:6px;">${esc(o.buyer)}</h2><div style="display:flex;gap:6px;flex-wrap:wrap;">${orderPayBadgesHtml(o)}</div></div><button class="icon-btn" data-close-drawer>✕</button></div>
    <div class="drawer-section"><h4>Detalhes</h4><dl class="kv"><dt>Data</dt><dd>${fmtDate(o.createdAt, true)}</dd><dt>Canal</dt><dd>${esc(o.channel)}${pr ? ` • ${esc(pr.name)}` : ''}${o.sellerName ? ` • vendido por ${esc(o.sellerName)}` : ''}</dd><dt>Pagamento</dt><dd>${esc(o.payment)}</dd><dt>CPF</dt><dd>${esc(o.cpf || '—')}</dd><dt>E-mail</dt><dd>${esc(o.email || '—')}</dd><dt>WhatsApp</dt><dd>${o.phone ? `<a class="text-accent" target="_blank" href="${waLink(o.phone, `Oi ${o.buyer.split(' ')[0]}! Sobre seu pedido #${o.code} do ${ev.name}:`)}">${esc(o.phone)}</a>` : '—'}</dd><dt>Sócio</dt><dd>${o.isSocio ? 'Sim (preço de sócio)' : 'Não'}</dd>${o.reason ? `<dt>Motivo</dt><dd class="text-danger">${esc(o.reason)}</dd>` : ''}</dl></div>
    <div class="drawer-section"><h4>Resumo Bancário do Pedido</h4>${o.items.map(i => `<div style="display:flex;justify-content:space-between;font-size:13px;"><span>${i.qty}x ${esc(i.name)}</span><span class="tabular">${fmtBRL(i.unit * i.qty)}</span></div>`).join('')}${o.fee ? `<div style="display:flex;justify-content:space-between;font-size:13px;" class="text-dim"><span>Taxa de serviço</span><span class="tabular">${fmtBRL(o.fee)}</span></div>` : ''}<div style="display:flex;justify-content:space-between;font-weight:700;margin-top:6px;padding-top:6px;border-top:1px solid var(--border-subtle);"><span>Valor total contratado</span><span class="tabular">${fmtBRL(o.total)}</span></div><div style="display:flex;justify-content:space-between;font-size:13px;margin-top:4px;"><span>Recebido em caixa</span><strong class="tabular text-success">${fmtBRL(fin.paid)}</strong></div>${fin.remaining > 0 ? `<div style="display:flex;justify-content:space-between;font-size:13px;margin-top:2px;"><span>Falta pagar (${fin.unpaidCount} parcela(s))</span><strong class="tabular text-warning">${fmtBRL(fin.remaining)}</strong></div>` : ''}</div>
    <div class="drawer-section"><h4>Comprovante principal</h4>${o.proof ? `<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:8px;">${/^data:image|^https?:.*\.(png|jpe?g|webp|gif)/i.test(o.proof) ? `<button type="button" id="odViewProofThumb" style="border:1px solid var(--border);background:#fff;padding:3px;border-radius:10px;cursor:pointer;line-height:0;"><img src="${esc(o.proof)}" style="max-width:160px;border-radius:8px;max-height:110px;object-fit:cover;display:block;"/></button>` : ''}<button type="button" class="btn btn-secondary btn-sm" id="odViewProofBtn">👁️ Ver comprovante</button></div>` : '<div class="text-dim" style="font-size:12.5px;margin-bottom:8px;">Nenhum comprovante anexado ainda.</div>'}<label class="btn btn-ghost btn-xs">${o.proof ? 'Trocar comprovante' : '+ Anexar comprovante'}<input type="file" accept="image/*,application/pdf" hidden id="odProof"/></label></div>
    ${installmentsHtml(ev, o)}
    <div class="drawer-section"><h4>Ingressos e titulares (${o.tickets.length})</h4>${o.tickets.map(t => `<div class="holder-row"><input class="input" data-holder="${t.id}" value="${esc(t.holder)}"/><input class="input" data-holder-cpf="${t.id}" value="${esc(t.cpf || '')}" placeholder="CPF" style="width:130px;"/><button class="btn btn-secondary btn-xs" data-tk="${t.id}">QR</button>${t.checkedInAt ? '<span title="Já compareceu">✅</span>' : ''}</div><div class="text-dim" style="font-size:11px;margin:-2px 0 8px;">${esc(t.typeName)} — ${esc(t.lotName)} • ${esc(t.code)}</div>`).join('')}<button class="btn btn-secondary btn-xs" id="odSaveHolders">Salvar titulares</button></div>
    <div class="drawer-section" style="display:flex;gap:6px;flex-wrap:wrap;">${o.status === 'Pendente' ? `<button class="btn btn-success btn-sm" id="odApprove">${o.installments?.length ? `Aprovar entrada (1ª de ${o.installments.length})` : 'Aprovar pagamento'}</button><button class="btn btn-danger btn-sm" id="odReject">Rejeitar</button>` : ''}${o.status === 'Aprovado' && o.channel !== 'Cortesia' ? '<button class="btn btn-danger btn-sm" id="odRefund">Estornar pedido</button>' : ''}${o.status === 'Aprovado' && o.channel === 'Cortesia' ? '<button class="btn btn-danger btn-sm" id="odRefund">Cancelar cortesia</button>' : ''}</div>`;
  openDrawer(html, (root) => {
    bindInstallments(root, ctx, ev, o, () => { openOrderDrawer(ctx, ev, o); ctx.rerender(); });
    const showMainProof = () => { if (o.proof) openProofModal(ctx.openModal, o.proof, { title: `Comprovante — Pedido #${o.code}`, subtitle: `${o.buyer} • ${ev.name} • ${fmtBRL(o.total)}` }); };
    root.querySelector('#odViewProofThumb')?.addEventListener('click', showMainProof);
    root.querySelector('#odViewProofBtn')?.addEventListener('click', showMainProof);
    root.querySelectorAll('[data-tk]').forEach(b => b.addEventListener('click', () => ticketModal(ctx, ev, o.tickets.find(t => t.id === b.dataset.tk), o)));
    root.querySelector('#odSaveHolders').addEventListener('click', () => { o.tickets.forEach(t => { if(t.checkedInAt||o.status!=='Aprovado')return;const name=root.querySelector(`[data-holder="${t.id}"]`).value.trim()||t.holder;const cpf=root.querySelector(`[data-holder-cpf="${t.id}"]`).value;if(name!==t.holder||cpf!==(t.cpf||''))transferTicket(ev,o,t,name,cpf,state.user.name); }); if(persist()===false)return;toast('Titulares salvos; ingressos alterados receberam novo QR.');openOrderDrawer(ctx,ev,o); });
    root.querySelector('#odProof').addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; const proof=f.type.startsWith('image/')?await compressImage(f,1200):await readFileAsDataUrl(f); if(!attachProof(state,o,proof,{ev})){toast('Pedido cancelado ou indisponível.');return;} if(persist()===false)return; toast(o.status==='Pendente'?'Comprovante anexado. Use Aprovar pagamento após conferir.':'Comprovante anexado.'); openOrderDrawer(ctx, ev, o); rerender(); });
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
    root.querySelector('#odReject')?.addEventListener('click', () => ctx.openModal('Rejeitar pedido', `<div class="form-group"><label class="form-label">Motivo (o comprador vê)</label><select class="select" id="rjSel"><option>Comprovante inválido</option><option>Valor diferente do pedido</option><option>Pagamento não identificado</option><option>Pedido duplicado</option><option value="">Outro…</option></select><input class="input" id="rjTxt" placeholder="Escreva o motivo" style="margin-top:6px;"/></div><div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Voltar</button><button class="btn btn-danger" id="rjOk">Rejeitar</button></div>`, (m) => m.querySelector('#rjOk').addEventListener('click', () => { if (o.reserved && o.status === 'Pendente') { commitOrder(ev, o, -1); o.reserved = false; } o.status = 'Rejeitado'; o.reason = m.querySelector('#rjTxt').value || m.querySelector('#rjSel').value || 'Rejeitado pela diretoria'; if(persist()===false)return; ctx.closeModal(); closeDrawer(); toast('Pedido rejeitado.'); rerender(); })));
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
const doorLink = (ev, s) => `${location.origin}/?porta=${ev.id}.${s.token}`;
function doorTeamHtml(state, ev, tickets) {
  const st = ev.doorStaff.map(s => ({ s, status: staffStatus(s) }));
  const active = st.filter(x => x.status === 'Ativo').length;
  return `<div class="grid-3" style="margin-bottom:14px;">${kpi('Leitores ativos', active, '')}${kpi('Entradas liberadas', tickets.filter(x => x.t.checkedInAt).length, '')}${kpi('Pessoas de fora', ev.doorStaff.filter(s => s.kind === 'Pessoa de fora').length, '')}</div>
    <div class="text-dim" style="font-size:12.5px;margin-bottom:12px;">Cada leitor recebe um link próprio para validar ingressos no celular, sem entrar no painel da diretoria. Revogue a qualquer hora; o link expira sozinho na data definida.</div>
    <div class="stack-16">${st.map(({ s, status }) => `<div class="product-item" style="justify-content:space-between;flex-wrap:wrap;gap:10px;"><div style="min-width:0;"><strong>${esc(s.name)}</strong> ${badge(status, status === 'Ativo' ? 'success' : status === 'Expirado' ? 'warning' : 'danger')} ${badge(s.kind || 'Membro', 'neutral')}<div class="text-dim" style="font-size:12px;">${esc(s.role || 'Leitor')} • ${tickets.filter(x => x.t.checkedBy === s.name).length} entradas liberadas${s.expiresAt ? ` • expira ${fmtDate(s.expiresAt, true)}` : ''}</div></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">${status === 'Ativo' ? `<button class="btn btn-secondary btn-xs" data-ds-copy="${s.id}">🔗 Copiar link</button>${s.whatsapp ? `<a class="btn btn-secondary btn-xs" target="_blank" rel="noopener" href="${waLink(s.whatsapp, `Oi, ${s.name.split(' ')[0]}! Seu link de leitor da portaria do ${ev.name}: ${doorLink(ev, s)}`)}">WhatsApp</a>` : ''}<button class="btn btn-ghost btn-xs" data-ds-revoke="${s.id}">Revogar</button>` : `<button class="btn btn-secondary btn-xs" data-ds-renew="${s.id}">Reativar com link novo</button>`}<button class="btn btn-ghost btn-xs" data-del-staff="${s.id}">Remover</button></div></div>`).join('') || emptyState('🚪', 'Ninguém na equipe de porta', 'Adicione membros ou pessoas de fora para ler os QR Codes.')}</div>
    <form id="dsForm" class="card" style="margin-top:14px;background:var(--bg-elevated);"><div class="card-title" style="margin-bottom:10px;">+ Adicionar leitor</div>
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
    toast(`✓ Presença confirmada e baixa realizada: ${t.holder} (${t.typeName})`);
    return true;
  };
  const filterDefs = [
    ['Aguardando', `Fila • Aguardando (${waiting})`],
    ['Na festa', `Já compareceram (${inn})`],
    ['Todos', `Todos (${tickets.length})`]
  ];
  return {
    html: `<div class="card"><div class="card-header"><div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn btn-sm ${doorMode === 'lista' ? 'btn-primary' : 'btn-secondary'}" data-dmode="lista">Fila de entrada (${waiting})</button><button class="btn btn-sm ${doorMode === 'equipe' ? 'btn-primary' : 'btn-secondary'}" data-dmode="equipe">Equipe de porta (${ev.doorStaff.length})</button></div><button class="btn btn-primary btn-sm" id="drScan">📷 Ler / Validar QR Code</button></div>
    ${doorMode === 'lista' ? `<div style="padding:16px;background:var(--bg-elevated);border-radius:12px;margin-bottom:16px;"><div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:8px;"><div class="kpi-value tabular">${inn} <span class="text-muted" style="font-size:15px;">compareceram de ${tickets.length} (${pct(inn, tickets.length)}%)</span></div><span class="badge badge-accent">${waiting} aguardando na fila</span></div><div class="progress-bar" style="margin-top:8px;"><div class="progress-fill green" style="width:${pct(inn, tickets.length)}%"></div></div><div class="text-dim" style="font-size:12px;margin-top:8px;">${ev.ticketTypes.map(tt => { const all = tickets.filter(x => x.t.typeId === tt.id); return `${esc(tt.name)}: ${all.filter(x => x.t.checkedInAt).length}/${all.length}`; }).join(' • ')}</div></div>
      <div style="display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap;align-items:center;"><input class="input" id="drQ" placeholder="Buscar nome, CPF ou MTR-…" value="${esc(doorSearch)}" style="max-width:280px;"/>${filterDefs.map(([id, lbl]) => `<button class="btn btn-sm ${doorFilter === id ? 'btn-primary' : 'btn-secondary'}" data-dfilter="${id}">${lbl}</button>`).join('')}</div>
      <div class="stack-16">${list.map(({ t, o }) => {
        const fin = orderFinance(o);
        return `<div class="product-item" style="justify-content:space-between;flex-wrap:wrap;gap:10px;"><div><div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;"><strong>${esc(t.holder)}</strong>${badge(t.typeName, 'neutral')}${t.courtesy ? badge('Cortesia', 'accent') : ''}${fin.hasDebt ? badge(`⚠️ ${fin.finLabel}`, fin.finTone) : ''}</div><div class="text-dim" style="font-size:12px;">${esc(t.code)}${t.cpf ? ' • CPF ' + esc(t.cpf) : ''} • pedido #${esc(o.code)} (${esc(o.buyer)})${t.checkedInAt ? ` • <strong class="text-success">compareceu às ${fmtDate(t.checkedInAt, true).slice(-5)}</strong>${t.checkedBy ? ' (' + esc(t.checkedBy) + ')' : ''}` : ''}</div></div><div style="display:flex;gap:6px;"><button class="btn btn-secondary btn-sm" data-qr="${o.id}|${t.id}">QR</button><button class="btn btn-sm ${t.checkedInAt ? 'btn-secondary' : 'btn-success'}" data-ci="${o.id}|${t.id}">${t.checkedInAt ? 'Desfazer baixa' : 'Confirmar presença ✓'}</button></div></div>`;
      }).join('') || emptyState(doorFilter === 'Aguardando' ? '🎉' : '🔎', doorFilter === 'Aguardando' && !doorSearch ? 'Fila zerada — todos já entraram!' : 'Ninguém encontrado neste filtro', doorFilter === 'Aguardando' && !doorSearch ? 'Veja quem já entrou na aba "Já compareceram".' : 'Tente outro nome, CPF ou código MTR.')}</div>` :
    doorTeamHtml(state, ev, tickets)}</div>`,
    bind(root) {
      root.querySelectorAll('[data-dmode]').forEach(b => b.addEventListener('click', () => { doorMode = b.dataset.dmode; rerender(); }));
      root.querySelectorAll('[data-dfilter]').forEach(b => b.addEventListener('click', () => { doorFilter = b.dataset.dfilter; rerender(); }));
      const q = root.querySelector('#drQ');
      q?.addEventListener('input', () => {
        doorSearch = q.value;
        const pos = q.selectionStart;
        rerender();
        const nq = document.getElementById('drQ');
        if (nq) { nq.focus(); try { nq.setSelectionRange(pos, pos); } catch {} }
      });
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
        openModal('Portaria — Leitor e Baixa Automática', `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap;"><span class="badge badge-accent" id="drModalCount">${modalCounter()}</span><label class="chip" style="cursor:pointer;"><input type="checkbox" id="drAutoChk" ${doorAutoConfirm ? 'checked' : ''}/> Baixa direta sem pedir confirmação</label></div>
          <div class="scanner-frame"><div style="text-align:center;padding:16px;" id="qrPh"><div style="font-size:28px;">📷</div><p class="text-muted" style="font-size:12.5px;margin:6px 0 10px;">Aponte a câmera para o QR Code do ingresso, ou digite código MTR, CPF ou nome abaixo.</p><button type="button" class="btn btn-primary btn-sm" id="camOn">Ativar câmera</button></div><video id="qrV" class="hidden" playsinline muted></video><div class="scanner-reticle hidden" id="qrR"></div></div>
          <div id="scanResult" style="margin:10px 0;"></div>
          <form id="qrForm" style="display:flex;gap:8px;"><input class="input" name="q" placeholder="Código MTR-…, CPF ou nome do titular" autofocus autocomplete="off"/><button class="btn btn-primary btn-sm">Verificar</button></form>`, (m) => {
          const origBackdrop = m.onclick;
          m.onclick = (evClick) => { if (evClick.target === m) { stop(); origBackdrop?.(evClick); rerender(); } };
          m.querySelector('#drAutoChk')?.addEventListener('change', (e) => { doorAutoConfirm = e.target.checked; });
          const showMsg = (ok, html) => { m.querySelector('#scanResult').innerHTML = `<div class="scan-result ${ok ? 'ok' : 'bad'}">${html}</div>`; m.querySelector('#drModalCount').textContent = modalCounter(); };
          const finalizeCheckIn = (t, o) => {
            if (!checkIn(t)) return;
            const fin = orderFinance(o);
            showMsg(true, `<strong>✓ PRESENÇA CONFIRMADA E REMOVIDO DA FILA!</strong><div style="font-size:12.5px;margin-top:3px;">${esc(t.holder)} • ${esc(t.typeName)} (${esc(t.lotName)})${fin.hasDebt ? ` • ⚠️ ${esc(fin.finLabel)}` : ''}</div>`);
            rerender();
            m.querySelector('#qrForm input')?.focus();
          };
          const handle = (raw, selected=null) => {
            const matches=selected?[selected]:doorSearchMatches(ev,raw);
            if(matches.length>1){showMsg(false,'Mais de um ingresso encontrado. Selecione o titular e o código correto.');const box=m.querySelector('#scanResult');box.innerHTML+=matches.map((x,i)=>`<button type="button" class="btn btn-secondary" style="display:block;width:100%;margin-top:6px;text-align:left" data-door-match="${i}">${esc(x.t.holder)} · ${esc(x.t.code)} · ${esc(ticketState(x.o,x.t).label)}</button>`).join('');box.querySelectorAll('[data-door-match]').forEach(b=>b.onclick=()=>handle(raw,matches[+b.dataset.doorMatch]));return;}
            const hit=matches[0];
            if (!hit) { beepDoor(false); showMsg(false, '✕ Ingresso não encontrado. Confira o código MTR, CPF ou nome.'); return; }
            const { t, o, badSig } = hit;
            if (badSig) { beepDoor(false); showMsg(false, '✕ Código de verificação do QR não confere.'); return; }
            const st = ticketState(o, t);
            if (st.key === 'pending') { beepDoor(false); showMsg(false, `⏳ <strong>${esc(t.holder)}</strong>: pagamento ainda pendente (#${esc(o.code)}). Confirme o pagamento em Pedidos antes.`); return; }
            if (st.key === 'cancelled') { beepDoor(false); showMsg(false, `✕ <strong>${esc(t.holder)}</strong>: ingresso cancelado (${esc(o.status)}).`); return; }
            if (st.key === 'used') { beepDoor(false); showMsg(false, `✕ JÁ UTILIZADO: <strong>${esc(t.holder)}</strong> já entrou às ${fmtDate(t.checkedInAt, true).slice(-5)}${t.checkedBy ? ` (por ${esc(t.checkedBy)})` : ''}.`); return; }
            const block=doorEligibility(ev,o,t);if(block){showMsg(false,esc(block));return;}if (doorAutoConfirm && hit.byCode && !selected) { finalizeCheckIn(t, o); return; }
            const fin = orderFinance(o);
            m.querySelector('#scanResult').innerHTML = `
              <div class="card" style="background:var(--bg-elevated);border:2px solid ${fin.hasDebt ? 'var(--gold)' : '#10b981'};padding:14px;">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
                  <div>
                    <div style="font-size:11.5px;color:#10b981;font-weight:700;text-transform:uppercase;">Ingresso válido localizado</div>
                    <div style="font-size:18px;font-weight:800;">${esc(t.holder)}</div>
                    <div class="text-dim" style="font-size:12.5px;">${t.cpf ? `CPF ${esc(t.cpf)} • ` : ''}${esc(t.typeName)} (${esc(t.lotName)}) • <strong>${esc(t.code)}</strong></div>
                  </div>
                  ${fin.hasDebt ? badge(`⚠️ ${fin.finLabel}`, fin.finTone) : badge('Quitado ✓', 'success')}
                </div>
                ${fin.hasDebt ? `<div style="font-size:12px;padding:8px 10px;border-radius:8px;background:rgba(245,208,24,.12);color:var(--gold);margin-bottom:10px;">Atenção: este pedido está aprovado, mas ainda possui <strong>${fin.unpaidCount} parcela(s) a pagar (${fmtBRL(fin.remaining)})</strong>.</div>` : ''}
                <button type="button" class="btn btn-success" id="btnConfirmAttend" style="width:100%;font-weight:700;">✓ Confirmar que é ${esc(t.holder.split(' ')[0])} — Dar Baixa e Tirar da Fila</button>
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
function viewPdv(ctx, ev) {
  const { state, persist, toast, rerender } = ctx;
  const me = state.user.name;
  const mine = ev.orders.filter(o => o.channel === 'PDV' && o.sellerName === me && o.status === 'Aprovado');
  const cartItems = Object.entries(pdvCart).filter(([, q]) => q > 0).map(([k, qty]) => { const [kind, id] = k.split(':'); if (kind === 'combo') { const c = ev.combos.find(x => x.id === id); return { kind, comboId: id, qty, name: c.name, unit: c.price }; } const t = ev.ticketTypes.find(x => x.id === id); const l = currentLot(t, 'presencial'); return { kind: 'lot', typeId: id, qty, name: `${t.name} — ${l?.name || ''}`, unit: l ? (pdvBuyer?.isSocio ? lotPrice(l, true) : l.price) : 0 }; });
  const total = sum(cartItems, i => i.unit * i.qty);
  const nTickets = sum(cartItems, i => i.kind === 'combo' ? i.qty * sum(ev.combos.find(c => c.id === i.comboId).items, x => x.qty) : i.qty);
  const steps = `<div class="steps">${['Ingressos', 'Comprador', 'Pagamento'].map((s, i) => `<div class="step ${pdvStep === i + 1 ? 'active' : pdvStep > i + 1 ? 'done' : ''}"><span>${i + 1}</span>${s}</div>`).join('')}</div>`;
  let body = '';
  const doneO = pdvDone && ev.orders.find(o => o.id === pdvDone);
  if (doneO) body = doneHtml(ev, doneO, 'Nova venda');
  else if (!ev.salesEnabled) body = emptyState('⏸️', 'Vendas fechadas', 'Abra as vendas em Ingressos para usar o PDV.');
  else if (pdvStep === 1) body = `<div class="pdv-grid">${ev.ticketTypes.map(t => { const l = currentLot(t, 'presencial'); const q = pdvCart['lot:' + t.id] || 0; return `<div class="pdv-tile ${l ? '' : 'disabled'}"><strong>${esc(t.name)}</strong><div class="text-dim" style="font-size:12px;">${l ? `${esc(l.name)} • ${fmtBRL(l.price)}${Number(l.socioDiscount?.value) ? ` (sócio ${fmtBRL(lotPrice(l, true))})` : ''}` : 'Esgotado'}</div>${l ? `<div class="qty-ctrl"><button data-pq="lot:${t.id}|-1">−</button><span>${q}</span><button data-pq="lot:${t.id}|1">+</button></div>` : ''}</div>`; }).join('')}${ev.combos.filter(c => c.active).map(c => { const q = pdvCart['combo:' + c.id] || 0; return `<div class="pdv-tile"><strong>🎁 ${esc(c.name)}</strong><div class="text-dim" style="font-size:12px;">${fmtBRL(c.price)}</div><div class="qty-ctrl"><button data-pq="combo:${c.id}|-1">−</button><span>${q}</span><button data-pq="combo:${c.id}|1">+</button></div></div>`; }).join('')}</div><div class="pdv-bar"><span>${nTickets} ingresso(s) • <strong class="tabular">${fmtBRL(total)}</strong></span><button class="btn btn-primary" id="pdvNext1" ${nTickets ? '' : 'disabled'}>Continuar →</button></div>`;
  else if (pdvStep === 2) body = `<form id="pdvBuyer"><div class="grid-2"><div class="form-group"><label class="form-label">Nome do comprador *</label><input class="input" name="buyer" required value="${esc(pdvBuyer?.buyer || '')}"/></div><div class="form-group"><label class="form-label">CPF</label><input class="input" name="cpf" value="${esc(pdvBuyer?.cpf || '')}"/></div></div><div class="grid-2"><div class="form-group"><label class="form-label">WhatsApp (envia o ingresso)</label><input class="input" name="phone" value="${esc(pdvBuyer?.phone || '')}"/></div><div class="form-group" style="display:flex;align-items:flex-end;"><label class="chip"><input type="checkbox" name="isSocio" ${pdvBuyer?.isSocio ? 'checked' : ''}/> É sócio (aplica preço de sócio)</label></div></div>
    ${nTickets > 1 ? `<label class="form-label">Titulares (opcional, um por ingresso)</label>${Array.from({ length: nTickets }, (_, i) => `<div class="holder-row"><input class="input" name="h${i}" placeholder="Titular ${i + 1}" value="${esc(pdvBuyer?.holders?.[i]?.name || '')}"/><input class="input" name="c${i}" placeholder="CPF" style="width:140px;" value="${esc(pdvBuyer?.holders?.[i]?.cpf || '')}"/></div>`).join('')}` : ''}
    <div class="pdv-bar"><button type="button" class="btn btn-secondary" id="pdvBack">← Voltar</button><button class="btn btn-primary">Ir para pagamento →</button></div></form>`;
  else body = `<div class="grid-2"><div><div class="card" style="background:var(--bg-elevated);">${cartItems.map(i => `<div style="display:flex;justify-content:space-between;font-size:13.5px;"><span>${i.qty}x ${esc(i.name)}</span><span class="tabular">${fmtBRL(i.unit * i.qty)}</span></div>`).join('')}<div style="display:flex;justify-content:space-between;font-weight:800;font-size:18px;margin-top:10px;"><span>Total</span><span class="tabular">${fmtBRL(total)}</span></div><div class="text-dim" style="font-size:12px;margin-top:6px;">${esc(pdvBuyer.buyer)}${pdvBuyer.isSocio ? ' • sócio' : ''}${ev.absorbPdvFee ? ' • taxa absorvida pela atlética' : ''}</div></div></div>
    <div><label class="form-label">Forma de pagamento</label><div class="pay-opts">${[['Pix', '⚡'], ['Pix parcelado', '🗓️'], ['Cartão', '💳'], ['Dinheiro', '💵']].map(([p, ic], i) => `<label class="pay-opt"><input type="radio" name="pay" value="${p}" ${i === 0 ? 'checked' : ''}/><span>${ic} ${p}</span></label>`).join('')}</div><div id="instBox" class="hidden form-group" style="margin-top:10px;"><label class="form-label">Em quantas parcelas? (a 1ª é paga agora)</label><select class="select" id="instN">${Array.from({ length: MAX_INSTALLMENTS - 1 }, (_, i) => `<option value="${i + 2}">${i + 2}x de ${fmtBRL(total / (i + 2))}</option>`).join('')}</select><div class="text-dim" style="font-size:12px;margin-top:4px;">Cada parcela restante gera um link próprio com QR Code Pix oficial e envio de comprovante.</div></div><div id="pixBox" class="qr-box" style="margin:12px 0;background:#fff;padding:10px;border-radius:12px;display:inline-flex;flex-direction:column;align-items:center;">${renderQrSvg(buildPixBrCode({ pixKey: resolveReceivingPixAccount(state).pixKey, amount: total, txid: 'PDV' + ev.id.replace(/[^A-Z0-9]/gi, '').slice(-8) }), 138)}<div style="font-size:11px;color:#0f172a;margin-top:4px;font-weight:700;">QR Pix Oficial • ${esc(resolveReceivingPixAccount(state).pixKey)}</div></div><div id="cashBox" class="hidden form-group"><label class="form-label">Valor recebido</label><input class="input" type="number" step="0.01" id="cashIn"/><div class="text-dim" id="cashChange" style="font-size:12.5px;margin-top:4px;"></div></div><div class="pdv-bar"><button class="btn btn-secondary" id="pdvBack">← Voltar</button><button class="btn btn-success" id="pdvFinish">Confirmar venda</button></div></div></div>`;
  return {
    html: `<div class="grid-2" style="grid-template-columns:1.6fr 1fr;align-items:start;"><div class="card"><div class="card-header"><div><div class="card-title">Venda presencial</div><div class="card-subtitle">Só aparecem os lotes que estão vendendo agora (incluindo lotes "só presencial")</div></div></div>${doneO ? '' : steps}${body}</div>
    <div class="card"><div class="card-header"><div><div class="card-title">Minhas vendas</div><div class="card-subtitle">${esc(me)} • ${mine.length} vendas • ${fmtBRL(sum(mine, o => o.total))}</div></div></div><div class="stack-16">${mine.slice(0, 12).map(o => `<div class="product-item" style="justify-content:space-between;"><div><strong>${esc(o.buyer)}</strong><div class="text-dim" style="font-size:12px;">${o.tickets.length} ingresso(s) • ${esc(o.payment)} • ${fmtDate(o.createdAt, true).slice(-5)}</div></div><strong class="tabular text-success">${fmtBRL(o.total)}</strong></div>`).join('') || '<div class="text-dim">Nenhuma venda sua ainda.</div>'}</div>${mine.length ? `<div class="text-dim" style="font-size:12px;margin-top:10px;">${['Pix', 'Cartão', 'Dinheiro'].map(p => `${p}: ${fmtBRL(sum(mine.filter(o => o.payment === p), o => o.total))}`).join(' • ')}</div>` : ''}</div></div>`,
    bind(root) {
      root.querySelectorAll('[data-pq]').forEach(b => b.addEventListener('click', () => { const [k, d] = b.dataset.pq.split('|'); pdvCart[k] = Math.max(0, (pdvCart[k] || 0) + +d); rerender(); }));
      root.querySelector('#pdvNext1')?.addEventListener('click', () => { pdvStep = 2; rerender(); });
      root.querySelectorAll('#pdvBack').forEach(b => b.addEventListener('click', () => { pdvStep--; rerender(); }));
      root.querySelector('#pdvBuyer')?.addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); pdvBuyer = { buyer: fd.get('buyer'), cpf: fd.get('cpf'), phone: fd.get('phone'), isSocio: !!fd.get('isSocio'), holders: Array.from({ length: nTickets }, (_, i) => ({ name: fd.get('h' + i) || '', cpf: fd.get('c' + i) || '' })) }; pdvStep = 3; rerender(); });
      const pays = root.querySelectorAll('input[name=pay]');
      pays.forEach(r => r.addEventListener('change', () => { root.querySelector('#pixBox').classList.toggle('hidden', !/^Pix/.test(r.value) || !r.checked); root.querySelector('#instBox').classList.toggle('hidden', !(r.value === 'Pix parcelado' && r.checked)); root.querySelector('#cashBox').classList.toggle('hidden', !(r.value === 'Dinheiro' && r.checked)); }));
      root.querySelector('#cashIn')?.addEventListener('input', (e) => { const ch = money(e.target.value) - total; root.querySelector('#cashChange').textContent = ch >= 0 ? `Troco: ${fmtBRL(ch)}` : `Faltam ${fmtBRL(-ch)}`; });
      root.querySelector('#pdvFinish')?.addEventListener('click', () => {
        const pay = [...pays].find(r => r.checked).value;
        try {
          const o = buildOrder(ev, { items: cartItems.map(i => i.kind === 'combo' ? { kind: 'combo', comboId: i.comboId, qty: i.qty } : { kind: 'lot', typeId: i.typeId, qty: i.qty }), buyer: pdvBuyer.buyer, cpf: pdvBuyer.cpf, phone: pdvBuyer.phone, isSocio: pdvBuyer.isSocio, holders: pdvBuyer.holders.filter(h => h.name), channel: 'PDV', payment: pay, sellerName: me });
          if (pay === 'Pix parcelado') o.installments = makePlan(o.total, +root.querySelector('#instN').value);
          commitOrder(ev, o); ev.orders.unshift(o);
          recordSalePayment(state, { pay, amount: paidSoFar(o), desc: o.installments ? `Parcela 1/${o.installments.length} (PDV) — ${ev.name} #${o.code} (${o.buyer})` : `PDV — ${ev.name} #${o.code} (${o.buyer})`, category: 'Eventos', origin: o.installments ? `ev:${ev.id}:${o.id}:p1` : `ev:${ev.id}:${o.id}` });
          if(persist()===false)return; pdvCart = {}; pdvStep = 1; pdvBuyer = null; pdvDone = o.id; toast(`Venda confirmada (${fmtBRL(paidSoFar(o))} em caixa${o.installments ? `, restam ${o.installments.length - 1} parcela(s)` : ''})`); rerender();
        } catch (err) { toast(err.message); }
      });
      if (doneO) bindDone(root, ctx, ev, doneO, () => { pdvDone = ''; rerender(); });
    }
  };
}

/* ---------------- Venda realizada: comprovante + ingressos prontos (PDV e Venda externa) ---------------- */
function doneHtml(ev, o, again) {
  const parc = o.installments?.length;
  return `<div class="se-done"><div class="se-ok">✅</div><h3 style="margin:0;">${o.status === 'Pendente' ? 'Ingresso gerado' : 'Venda realizada'} — ${fmtBRL(o.total)}</h3>
    <div class="text-dim" style="font-size:13px;margin:2px 0 12px;">${esc(o.buyer)} • ${esc(o.payment)}${parc ? ` • entrada ${fmtBRL(o.installments[0].amount)} paga, restam ${parc - 1} parcela(s)` : ''} • pedido #${esc(o.code)}</div>
    ${o.status === 'Pendente' ? '<div class="se-proof warn" style="margin-bottom:10px;"><strong>⏳ Ingresso gerado, aguardando pagamento</strong><div class="text-dim" style="font-size:12.5px;">O link e o QR Code já funcionam, mas na portaria aparece “pagamento não confirmado” até a diretoria confirmar o pagamento.</div></div>' : ''}${needsProof(o.payment) ? proofBoxHtml(o) : '<div class="text-dim" style="font-size:12.5px;margin-bottom:10px;">Pagamento em dinheiro: não precisa de comprovante.</div>'}
    ${ticketKitHtml(ev, o)}
    ${parc ? `<div style="margin-top:12px;">${installmentsHtml(ev, o)}</div>` : ''}
    <div class="pdv-bar" style="margin-top:14px;">${o.status==='Pendente'?'<button class="btn btn-secondary" data-se-review>Conferir pedido</button>':''}<button class="btn btn-success" data-se-again>＋ ${again}</button></div></div>`;
}
function bindDone(root, ctx, ev, o, again) {
  bindProof(root, o, { persist: ctx.persist, toast: ctx.toast, rerender: ctx.rerender, state: ctx.state, ev, openModal: ctx.openModal });
  bindTicketKit(root, ev, o, ctx.toast);
  if (o.installments?.length) bindInstallments(root, ctx, ev, o, () => ctx.rerender());
  root.querySelector('[data-se-review]')?.addEventListener('click',()=>openOrderDrawer(ctx,ev,o));
  root.querySelector('[data-se-again]')?.addEventListener('click', again);
}

/* ---------------- Venda externa (WhatsApp, pessoa de fora): promoter lança os dados e anexa o comprovante ---------------- */
function viewExternal(ctx, ev) {
  const { state, persist, toast, rerender } = ctx;
  const me = state.user.name;
  const doneO = extDone && ev.orders.find(o => o.id === extDone);
  const types = ev.ticketTypes.map(t => ({ t, l: currentLot(t, 'presencial') })).filter(x => x.l);
  const d = extDraft; const t0 = types.find(x => x.t.id === d.typeId) || types[0];
  const qty = Math.max(1, Math.min(Number(ev.maxPerOrder) || 10, Number(d.qty) || 1));
  const total = t0 ? lotPrice(t0.l, !!d.isSocio) * qty : 0;
  const mine = ev.orders.filter(o => o.channel === 'Externa' && (o.status === 'Aprovado' || o.status === 'Pendente'));
  const form = !ev.salesEnabled ? emptyState('⏸️', 'Vendas fechadas', 'Abra as vendas em Ingressos para lançar vendas externas.') : !types.length ? emptyState('🎟️', 'Sem lote vendendo agora', 'Não há lote ativo para venda presencial/externa.') : `
    <form id="extForm"><div class="grid-2"><div class="form-group"><label class="form-label">Ingresso / lote *</label><select class="select" name="typeId">${types.map(x => `<option value="${x.t.id}" ${x.t.id === t0.t.id ? 'selected' : ''}>${esc(x.t.name)} — ${esc(x.l.name)} • ${fmtBRL(lotPrice(x.l, false))}</option>`).join('')}</select></div>
      <div class="form-group"><label class="form-label">Quantidade</label><input class="input" type="number" min="1" max="${Number(ev.maxPerOrder) || 10}" name="qty" value="${qty}"/></div></div>
      <div class="grid-2"><div class="form-group"><label class="form-label">Nome de quem vai participar *</label><input class="input" name="buyer" required value="${esc(d.buyer || '')}"/></div><div class="form-group"><label class="form-label">CPF</label><input class="input" name="cpf" value="${esc(d.cpf || '')}"/></div></div>
      <div class="grid-2"><div class="form-group"><label class="form-label">WhatsApp da pessoa *</label><input class="input" name="phone" required placeholder="(65) 9...." value="${esc(d.phone || '')}"/></div><div class="form-group"><label class="form-label">Quem está vendendo (promoter)</label><select class="select" name="promoterId"><option value="">${esc(me)} (diretoria)</option>${ev.promoters.filter(p => p.active).map(p => `<option value="${p.id}" ${d.promoterId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div></div>
      <label class="form-label">Como foi pago?</label><div class="pay-opts">${[['Pix', '⚡ Pix'], ['Pix parcelado', '🗓️ Pix parcelado'], ['Cartão', '💳 Cartão (por fora)']].map(([p, l]) => `<label class="pay-opt"><input type="radio" name="pay" value="${p}" ${(d.pay || 'Pix') === p ? 'checked' : ''}/><span>${l}</span></label>`).join('')}</div>
      <div class="form-group ${(d.pay || 'Pix') === 'Pix parcelado' ? '' : 'hidden'}" id="extInst" style="margin-top:8px;"><label class="form-label">Parcelas (a 1ª já foi paga)</label><select class="select" name="instN">${Array.from({ length: MAX_INSTALLMENTS - 1 }, (_, i) => `<option value="${i + 2}" ${Number(d.instN) === i + 2 ? 'selected' : ''}>${i + 2}x de ${fmtBRL(total / (i + 2))}</option>`).join('')}</select></div>
      <div class="card" style="background:var(--bg-elevated);margin:12px 0;"><div style="display:flex;justify-content:space-between;font-weight:800;font-size:18px;"><span>Valor da venda</span><span class="tabular">${fmtBRL(total)}</span></div><div class="text-dim" style="font-size:12px;">O valor vem do lote escolhido: é assim que a diretoria sabe exatamente quanto entrou.</div></div>
      <div class="form-group"><label class="form-label">Comprovante do pagamento (opcional agora) ${extProof ? '📎 anexado' : ''}</label><input class="input" type="file" accept="image/*,application/pdf" id="extProofIn"/>${extProof && /^data:image/.test(extProof) ? `<img src="${extProof}" alt="" style="max-height:120px;margin-top:8px;border-radius:10px;background:#fff;"/>` : ''}<div class="text-dim" style="font-size:12px;margin-top:4px;">Pode gerar o ingresso agora e anexar depois. Sem comprovante a venda fica “aguardando pagamento” e o ingresso só vale na portaria depois que o pagamento for conferido e aprovado.</div></div>
      <button class="btn btn-primary" id="extGo">${extProof ? 'Registrar venda e gerar ingresso' : 'Gerar ingresso (aguardando comprovante)'}</button></form>`;
  return {
    html: `<div class="grid-2" style="grid-template-columns:1.6fr 1fr;align-items:start;"><div class="card"><div class="card-header"><div><div class="card-title">Venda externa</div><div class="card-subtitle">Para quem não compra pelo site (WhatsApp, pessoa de fora). Os dados e o comprovante ficam na venda e o ingresso sai com QR Code e número.</div></div></div>${doneO ? doneHtml(ev, doneO, 'Nova venda externa') : form}</div>
    <div class="card"><div class="card-header"><div class="card-title">Vendas externas</div><div class="card-subtitle">${mine.length} vendas • Em caixa ${fmtBRL(sum(mine, o => orderFinance(o).paid))}${sum(mine, o => orderFinance(o).remaining) > 0 ? ` • A receber ${fmtBRL(sum(mine, o => orderFinance(o).remaining))}` : ''}</div></div><div class="stack-16">${mine.slice(0, 12).map(o => `<div class="product-item" style="justify-content:space-between;flex-wrap:wrap;gap:6px;"><div><strong>${esc(o.buyer)}</strong><div class="text-dim" style="font-size:11.5px;">${esc(o.payment)} • #${esc(o.code)}</div><div style="margin-top:3px;display:flex;gap:4px;flex-wrap:wrap;">${orderPayBadgesHtml(o)}</div></div><strong class="tabular">${fmtBRL(o.total)}</strong></div>`).join('') || '<div class="text-dim">Nenhuma ainda.</div>'}</div></div></div>`,
    bind(root) {
      if (doneO) return bindDone(root, ctx, ev, doneO, () => { extDone = ''; extDraft = {}; extProof = ''; rerender(); });
      const f = root.querySelector('#extForm'); if (!f) return;
      const read = () => { const fd = new FormData(f); extDraft = { typeId: fd.get('typeId'), qty: fd.get('qty'), buyer: fd.get('buyer'), cpf: fd.get('cpf'), phone: fd.get('phone'), promoterId: fd.get('promoterId'), pay: fd.get('pay'), instN: fd.get('instN') }; };
      f.addEventListener('input', read);
      f.addEventListener('change', (e) => { read(); if (['typeId', 'qty', 'pay'].includes(e.target.name)) rerender(); });
      root.querySelector('#extProofIn').addEventListener('change', async (e) => { const file = e.target.files[0]; if (!file) return; read(); extProof = /^image\//.test(file.type) ? await compressImage(file, 1200) : await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); }); rerender(); });
      f.addEventListener('submit', (e) => {
        e.preventDefault(); read();
        try {
          const o = buildOrder(ev, { items: [{ kind: 'lot', typeId: extDraft.typeId || t0.t.id, qty }], buyer: extDraft.buyer, cpf: extDraft.cpf, phone: extDraft.phone, channel: 'Externa', payment: extDraft.pay || 'Pix', promoterId: extDraft.promoterId || '', sellerName: me });
          o.status = 'Pendente'; o.reason = extProof ? 'Aguardando conferência' : 'Aguardando comprovante';
          if (o.payment === 'Pix parcelado') o.installments = makePlan(o.total, +extDraft.instN || 2, '', false);
          else o.awaitingCredit = true;
          commitOrder(ev, o); ev.orders.unshift(o);
          if(extProof)attachProof(state,o,extProof,{ev});
          if(persist()===false)return; extDone = o.id; toast(extProof?'Pedido gerado com comprovante. Confira e aprove o pagamento no pedido.':'Pedido gerado! Envie o link demonstrativo ao comprador.'); rerender();
        } catch (err) { toast(err.message); }
      });
    }
  };
}

/* ---------------- Promoters ---------------- */
function viewPromoters(ctx, ev) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  const s = eventStats(ev);
  const rows = ev.promoters.map(p => ({ p, st: promoterStats(ev, p) })).sort((a, b) => b.st.revenue - a.st.revenue);
  const totRev = sum(rows, r => r.st.revenue), totTk = sum(rows, r => r.st.tickets);
  const base = `${location.origin}/?evento=${encodeURIComponent(ev.id)}&promo=`;
  return {
    html: `<div class="grid-4" style="margin-bottom:18px;">${kpi('Vendido por promoters', fmtBRL(totRev), '', 'success')}${kpi('Ingressos', totTk)}${kpi('% das vendas', pct(totTk, s.tickets) + '%')}${kpi('Promoters ativos', ev.promoters.filter(p => p.active).length)}</div>
    <div class="card"><div class="card-header"><div><div class="card-title">Ranking de promoters</div><div class="card-subtitle">Cada promoter tem um link próprio; a venda pelo link entra no nome dele</div></div><div style="display:flex;gap:6px;flex-wrap:wrap;"><button class="btn btn-secondary btn-sm" id="prCopyFrom">Copiar de outro evento</button><button class="btn btn-primary btn-sm" id="prNew">+ Promoter</button></div></div>
    ${rows.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>#</th><th>Promoter</th><th>Tipo</th><th>Pedidos</th><th>Ingressos</th><th>Receita</th><th></th></tr></thead><tbody>${rows.map(({ p, st }, i) => `<tr><td>${i + 1}</td><td><strong>${esc(p.name)}</strong> ${p.active ? '' : badge('Inativo', 'neutral')}<div class="text-dim" style="font-size:11.5px;">código ${esc(p.code)}</div></td><td>${esc(p.kind)}</td><td class="tabular">${st.orders}</td><td class="tabular">${st.tickets}</td><td class="tabular text-success"><strong>${fmtBRL(st.revenue)}</strong></td><td style="white-space:nowrap;"><button class="btn btn-ghost btn-xs" data-link="${esc(p.code)}">Copiar link</button>${p.whatsapp ? `<a class="btn btn-ghost btn-xs" target="_blank" href="${waLink(p.whatsapp, `Oi ${p.name.split(' ')[0]}! Seu link de promoter do ${ev.name}: ${base}${p.code}`)}">Enviar link</a>` : ''}<button class="btn btn-secondary btn-xs" data-edit-pr="${p.id}">Editar</button><button class="btn btn-ghost btn-xs" data-del-pr="${p.id}">✕</button></td></tr>`).join('')}</tbody></table></div>` : emptyState('📣', 'Nenhum promoter', 'Adicione membros ou pessoas de fora para vender com link próprio.')}</div>`,
    bind(root) {
      root.querySelectorAll('[data-link]').forEach(b => b.addEventListener('click', () => copyText(base + b.dataset.link, toast)));
      const modal = (p) => openModal(p ? 'Editar promoter' : 'Novo promoter', `<form id="prForm"><div class="seg" data-seg="kind" style="margin-bottom:12px;"><button type="button" data-v="Membro" class="${(p?.kind || 'Membro') === 'Membro' ? 'active' : ''}">Membro da atlética</button><button type="button" data-v="Externo" class="${p?.kind === 'Externo' ? 'active' : ''}">Pessoa de fora</button></div><input type="hidden" name="kind" value="${p?.kind || 'Membro'}"/>
        <div class="form-group" id="prMemberBox"><label class="form-label">Membro</label><select class="select" name="memberId"><option value="">—</option>${state.members.map(m => `<option value="${m.id}" ${p?.memberId === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div>
        <div class="grid-2"><div class="form-group"><label class="form-label">Nome *</label><input class="input" name="name" required value="${esc(p?.name || '')}"/></div><div class="form-group"><label class="form-label">WhatsApp</label><input class="input" name="whatsapp" value="${esc(p?.whatsapp || '')}"/></div></div>
        <div class="form-group"><label class="form-label">Código do link</label><input class="input" name="code" value="${esc(p?.code || '')}" placeholder="Gerado pelo nome" style="text-transform:uppercase;"/></div>${toggleRow('active', 'Ativo', '', p ? p.active : true)}
        <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (m) => {
        bindSegs(m); const f = m.querySelector('#prForm');
        const sync = () => m.querySelector('#prMemberBox').classList.toggle('hidden', f.kind.value !== 'Membro'); sync(); f.kind.addEventListener('change', sync);
        f.memberId.addEventListener('change', () => { const mem = state.members.find(x => x.id === f.memberId.value); if (mem) { f.name.value = mem.name; f.whatsapp.value = mem.phone || ''; } });
        f.addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(f); const code = (fd.get('code') || fd.get('name').split(' ')[0] + '-' + Math.random().toString(36).slice(2, 5)).toUpperCase().replace(/[^A-Z0-9-]/g, ''); if (ev.promoters.some(x => x.code === code && x !== p)) { toast('Esse código já existe.'); return; } const data = { name: fd.get('name'), whatsapp: fd.get('whatsapp'), kind: fd.get('kind'), memberId: fd.get('kind') === 'Membro' ? fd.get('memberId') : '', code, active: !!fd.get('active') }; if (p) Object.assign(p, data); else ev.promoters.push({ id: uid('pr'), ...data }); if(persist()===false)return; closeModal(); toast('Promoter salvo!'); rerender(); });
      });
      root.querySelector('#prNew').addEventListener('click', () => modal(null));
      root.querySelectorAll('[data-edit-pr]').forEach(b => b.addEventListener('click', () => modal(ev.promoters.find(p => p.id === b.dataset.editPr))));
      root.querySelectorAll('[data-del-pr]').forEach(b => b.addEventListener('click', () => { ev.promoters = ev.promoters.filter(p => p.id !== b.dataset.delPr); if(persist()===false)return; rerender(); }));
      root.querySelector('#prCopyFrom').addEventListener('click', () => { const others = state.events.filter(e => e.id !== ev.id && e.promoters.length); if (!others.length) { toast('Nenhum outro evento tem promoters.'); return; } openModal('Copiar promoters de outro evento', `<select class="select" id="cpSel">${others.map(e => `<option value="${e.id}">${esc(e.name)} (${e.promoters.length})</option>`).join('')}</select><div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary" id="cpOk">Copiar</button></div>`, (m) => m.querySelector('#cpOk').addEventListener('click', () => { const src = state.events.find(e => e.id === m.querySelector('#cpSel').value); let n = 0; src.promoters.forEach(p => { if (!ev.promoters.some(x => x.code === p.code)) { ev.promoters.push({ ...p, id: uid('pr') }); n++; } }); if(persist()===false)return; closeModal(); toast(`${n} promoter(s) copiados.`); rerender(); })); });
    }
  };
}

/* ---------------- Financeiro do evento ---------------- */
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
    html: `<div class="card" style="margin-bottom:18px;"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:14px;"><div><div class="kpi-label">Resultado em caixa do evento</div><div class="kpi-value tabular ${result >= 0 ? 'text-success' : 'text-danger'}" style="font-size:30px;">${result >= 0 ? '+' : ''}${fmtBRL(result)}</div><div class="text-muted" style="font-size:12.5px;">Receitas em caixa ${fmtBRL(revenue)}${s.receivable > 0 ? ` • <strong class="text-warning">+ ${fmtBRL(s.receivable)} em parcelas a receber</strong>` : ''} • Custos ${fmtBRL(out)}</div></div><div style="text-align:right;"><div class="kpi-label">Margem / Ponto de equilíbrio</div><div class="kpi-value tabular" style="font-size:26px;">${margin}%</div><div class="text-dim" style="font-size:11.5px;">${out <= 0 ? 'Sem custos lançados' : revenue >= out ? `✓ Custos 100% cobertos (+${fmtBRL(revenue - out)})` : `Faltam ${fmtBRL(out - revenue)}${s.avg > 0 ? ` (~${Math.ceil((out - revenue) / s.avg)} ingressos)` : ''} para empatar`}</div></div></div>
      <div class="grid-2" style="margin-top:16px;"><div><div style="font-weight:700;font-size:12.5px;margin-bottom:8px;">Composição da receita (em caixa)</div>${hbars(Object.entries(revCats).filter(([, v]) => v).map(([label, value]) => ({ label, value })), { color: '#10b981' })}</div><div><div style="font-weight:700;font-size:12.5px;margin-bottom:8px;">Custos por categoria</div>${hbars(Object.entries(costCats).map(([label, value]) => ({ label, value })), { color: '#ef4444' })}</div></div></div>
    <div class="card"><div class="card-header"><div><div class="card-title">Movimentações do evento</div><div class="card-subtitle">Vendas de ingressos entram sozinhas. Aqui ficam bar, patrocínio, custos e transferências.</div></div><div style="display:flex;gap:6px;flex-wrap:wrap;"><label class="btn btn-secondary btn-sm">Importar extrato (CSV)<input type="file" accept=".csv,.txt" hidden id="fnImport"/></label><button class="btn btn-secondary btn-sm" id="fnCsv">Exportar</button>${ev.cancelled ? '' : '<button class="btn btn-danger btn-sm" id="fnCancel">Cancelar evento e estornar todos</button>'}<button class="btn btn-primary btn-sm" id="fnNew">+ Nova transação</button></div></div>
    ${txs.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Conta</th><th>Valor</th><th></th></tr></thead><tbody>${txs.map(t => `<tr><td>${fmtDate(t.date)}</td><td><strong>${esc(t.desc)}</strong>${t.attachment ? ' 📎' : ''}</td><td>${badge(t.kind === 'transfer' ? 'Transferência' : t.category, 'neutral')}</td><td style="font-size:12px;">${esc(accName(t.accountId))}${t.kind === 'transfer' ? ' → ' + esc(accName(t.toAccountId)) : ''}</td><td class="tabular ${t.kind === 'in' ? 'text-success' : t.kind === 'out' ? 'text-danger' : ''}"><strong>${t.kind === 'in' ? '+' : t.kind === 'out' ? '−' : ''}${fmtBRL(t.amount)}</strong></td><td><button class="btn btn-ghost btn-xs" data-edit-tx="${t.id}">Editar</button><button class="btn btn-ghost btn-xs" data-del-tx="${t.id}">✕</button></td></tr>`).join('')}</tbody></table></div>` : emptyState('💸', 'Sem movimentações', 'Registre custos e receitas extras do evento.')}</div>`,
    bind(root) {
      const txModal = (t) => openModal(t ? 'Editar transação' : 'Nova transação do evento', `<form id="txForm"><div class="seg" data-seg="kind" style="margin-bottom:12px;">${[['in', 'Entrada'], ['out', 'Saída'], ['transfer', 'Transferência']].map(([v, l]) => `<button type="button" data-v="${v}" class="${(t?.kind || 'out') === v ? 'active' : ''}">${l}</button>`).join('')}</div><input type="hidden" name="kind" value="${t?.kind || 'out'}"/>
        <div class="form-group"><label class="form-label">Descrição *</label><input class="input" name="desc" required value="${esc(t?.desc || '')}"/></div>
        <div class="grid-3"><div class="form-group"><label class="form-label">Valor (R$) *</label><input class="input" type="number" step="0.01" min="0" name="amount" required value="${t?.amount ?? ''}"/></div><div class="form-group"><label class="form-label">Data</label><input class="input" type="date" name="date" value="${t?.date || todayIso()}"/></div><div class="form-group" id="catBox"><label class="form-label">Categoria</label><select class="select" name="category"></select></div></div>
        <div class="grid-2"><div class="form-group"><label class="form-label" id="accLbl">Conta</label><select class="select" name="accountId">${state.accounts.map(a => `<option value="${a.id}" ${t?.accountId === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div><div class="form-group" id="toBox"><label class="form-label">Para a conta</label><select class="select" name="toAccountId">${state.accounts.map(a => `<option value="${a.id}" ${t?.toAccountId === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div></div>
        <div class="form-group"><label class="form-label">Anexo (nota, recibo)</label><input type="file" class="input" id="txAtt" accept="image/*,application/pdf"/></div>
        <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (m) => {
        bindSegs(m); const f = m.querySelector('#txForm'); let att = t?.attachment || '';
        const sync = () => { const k = f.kind.value; m.querySelector('#toBox').classList.toggle('hidden', k !== 'transfer'); m.querySelector('#catBox').classList.toggle('hidden', k === 'transfer'); m.querySelector('#accLbl').textContent = k === 'transfer' ? 'Da conta' : 'Conta'; f.category.innerHTML = (EVENT_FIN_CATEGORIES[k] || []).map(c => `<option ${t?.category === c ? 'selected' : ''}>${c}</option>`).join(''); };
        sync(); f.kind.addEventListener('change', sync);
        m.querySelector('#txAtt').addEventListener('change', async (e) => { if (e.target.files[0]) att = await compressImage(e.target.files[0], 1200); });
        f.addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(f); const data = { kind: fd.get('kind'), desc: fd.get('desc'), amount: money(fd.get('amount')), date: fd.get('date'), category: fd.get('kind') === 'transfer' ? 'Transferência' : fd.get('category'), accountId: fd.get('accountId'), toAccountId: fd.get('kind') === 'transfer' ? fd.get('toAccountId') : '', attachment: att }; if (t) Object.assign(t, data); else ev.transactions.unshift({ id: uid('et'), ...data }); if(persist()===false)return; closeModal(); toast('Transação salva!'); rerender(); });
      });
      root.querySelector('#fnNew')?.addEventListener('click', () => txModal(null));
      root.querySelectorAll('[data-edit-tx]').forEach(b => b.addEventListener('click', () => txModal(ev.transactions.find(t => t.id === b.dataset.editTx))));
      root.querySelectorAll('[data-del-tx]').forEach(b => b.addEventListener('click', () => { ev.transactions = ev.transactions.filter(t => t.id !== b.dataset.delTx); if(persist()===false)return; rerender(); }));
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
  return `<div class="ev-preview ${ev.theme === 'light' ? 'light' : ''}"><div class="ev-prev-img ${ev.image ? '' : 'ph-stripes'}" style="${ev.image ? `background-image:url('${esc(ev.image)}')${ev.imagePos ? `;background-position:${esc(ev.imagePos)}` : ''}` : ''}">${ev.image ? '' : `<span class="ph-name">${esc(ev.name)}<small>Cartaz 3:4</small></span>`}</div><div class="ev-prev-body"><div class="ev-prev-date">${esc(eventDateLabel(ev))}</div><h3>${esc(ev.name)}</h3><div class="ev-prev-loc">📍 ${esc(ev.location)}${ev.mapsUrl ? ' • <u>ver no mapa</u>' : ''}</div><p>${richText(ev.description).slice(0, 400)}</p>${types.map(({ t, l }) => `<div class="ev-prev-tk"><span>${esc(t.name)}<small>${l ? esc(l.name) : 'Esgotado'}</small></span><strong>${l ? fmtBRL(l.price) : '—'}</strong></div>`).join('')}<div class="ev-prev-btn">Comprar ingressos</div></div></div>`;
}
function viewConfig(ctx, ev) {
  const { persist, toast, rerender, state } = ctx;
  return {
    html: `<div class="grid-2" style="grid-template-columns:1.3fr 1fr;align-items:start;"><div class="card"><div class="card-header"><div class="card-title">Dados do evento</div></div><form id="cfgForm">
      <div class="form-group"><label class="form-label">Nome *</label><input class="input" name="name" required value="${esc(ev.name)}"/></div>
      <div class="grid-2"><div class="form-group"><label class="form-label">Início *</label><input class="input" type="datetime-local" name="startAt" required value="${toInputDateTime(ev.startAt)}"/></div><div class="form-group"><label class="form-label">Fim</label><input class="input" type="datetime-local" name="endAt" value="${toInputDateTime(ev.endAt)}"/></div></div>
      <div class="grid-2"><div class="form-group"><label class="form-label">Local *</label><input class="input" name="location" required value="${esc(ev.location)}"/></div><div class="form-group"><label class="form-label">Link do Google Maps</label><input class="input" name="mapsUrl" value="${esc(ev.mapsUrl || '')}" placeholder="https://maps.app.goo.gl/…"/></div></div>
      <div class="form-group"><label class="form-label">Descrição (use **texto** para negrito)</label><textarea class="textarea" name="description" rows="6">${esc(ev.description || '')}</textarea></div>
      <div class="form-group"><label class="form-label">Imagem do evento (corta em 3:4 automaticamente)</label><div style="display:flex;gap:8px;align-items:center;"><input type="file" accept="image/*" class="input" id="cfgImg"/>${ev.image ? '<button type="button" class="btn btn-ghost btn-xs" id="cfgImgDel">Remover</button>' : ''}</div>
        ${ev.image ? (() => { const [x, y] = String(ev.imagePos || '50% 50%').split(' ').map(v => parseInt(v, 10)); return `<div class="grid-2" style="margin-top:8px;"><label class="form-label" style="font-weight:500;">↔ Enquadramento horizontal<input type="range" min="0" max="100" value="${x}" id="cfgPosX" style="width:100%;"/></label><label class="form-label" style="font-weight:500;">↕ Enquadramento vertical<input type="range" min="0" max="100" value="${y}" id="cfgPosY" style="width:100%;"/></label></div>`; })() : ''}</div>
      <div class="grid-3"><div class="form-group"><label class="form-label">Meta de arrecadação (R$)</label><input class="input" type="number" name="goalRevenue" value="${ev.goalRevenue || 0}"/></div><div class="form-group"><label class="form-label">Taxa de serviço online (%)</label><input class="input" type="number" step="0.5" min="0" max="20" name="serviceFeePct" value="${ev.serviceFeePct}"/></div><div class="form-group"><label class="form-label">Tema da página</label><select class="select" name="theme"><option value="dark" ${ev.theme !== 'light' ? 'selected' : ''}>Escuro</option><option value="light" ${ev.theme === 'light' ? 'selected' : ''}>Claro</option></select></div></div>
      ${eventScope(state) ? '' : `<div class="form-group"><label class="form-label">Cargo responsável (opcional)</label><select class="input" name="ownerRole"><option value="">— Diretoria geral —</option>${Object.keys(state.rolePerms || {}).map(r => `<option ${ev.ownerRole === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select><div class="text-dim" style="font-size:12px;">Quem tem cargo só de eventos (ex.: Filantropia) enxerga apenas os eventos em que ele é o responsável.</div></div>`}
      ${toggleRow('absorbPdvFee', 'Absorver a taxa no PDV e promoters', 'Comprador presencial paga só o valor do lote.', ev.absorbPdvFee)}
      <button class="btn btn-primary" style="margin-top:12px;">Salvar</button></form></div>
      <div class="card" style="position:sticky;top:16px;"><div class="card-header"><div><div class="card-title">Prévia da página</div><div class="card-subtitle">Atualiza enquanto você edita</div></div></div><div id="evPrev">${previewHtml(ev)}</div></div></div>
      <div style="margin-top:16px;">${photoManagerHtml(ev.photos || [], { hint: eventStatus(ev) === 'Já rolou' ? 'O evento já rolou: suba as melhores fotos e elas aparecem na página pública dele.' : 'Depois do evento, suba as melhores fotos. Elas aparecem na página pública e no card de "Já rolou".' })}</div>`,
    bind(root) {
      const f = root.querySelector('#cfgForm'); const draft = { ...ev };
      const read = () => { const fd = new FormData(f); Object.assign(draft, { ...(fd.has('ownerRole') ? { ownerRole: fd.get('ownerRole') } : {}), name: fd.get('name'), startAt: fd.get('startAt'), endAt: fd.get('endAt'), location: fd.get('location'), mapsUrl: fd.get('mapsUrl'), description: fd.get('description'), goalRevenue: +fd.get('goalRevenue') || 0, serviceFeePct: +fd.get('serviceFeePct') || 0, theme: fd.get('theme'), absorbPdvFee: !!fd.get('absorbPdvFee') }); root.querySelector('#evPrev').innerHTML = previewHtml(draft); };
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
