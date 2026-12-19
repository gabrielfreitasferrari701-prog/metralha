import {commitLocal} from './local-commit.js';
/* Eventos no site público: Próximos / Já rolou, página do evento, carrinho de ingressos e combos, titulares, taxa, promoter e "Meus ingressos". */
import { esc, fmtBRL, renderQrSvg } from './store.js';
import { ticketUrl, eventStatus, eventDateLabel, currentLot, lotPrice, comboAvailable, buildOrder, commitOrder } from './events-core.js';
import { compressImage, sum } from './ui.js';
import { emk } from './site-content.js';

const richText = (s) => esc(s || '').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br/>');
const MY_KEY = 'metralha_my_tickets';
export const myTickets = () => { try { return JSON.parse(localStorage.getItem(MY_KEY) || '[]'); } catch { return []; } };
const saveMine = (list) => localStorage.setItem(MY_KEY, JSON.stringify(list.slice(0, 100)));

let evView = 'Próximos';
let cart = {};

export function getPromoFromUrl() {
  const p = new URLSearchParams(location.search);
  const promo = p.get('promo'); if (promo) sessionStorage.setItem('metralha_promo', promo.toUpperCase());
  return { evento: p.get('evento'), promo: sessionStorage.getItem('metralha_promo') || '' };
}

export function eventsHtml(state, openId, isSocio) {
  const visible = state.events.filter(e => e.showInStore !== false && !e.cancelled);
  const open = openId && visible.find(e => e.id === openId);
  if (open) return eventPageHtml(open, isSocio);
  const groups = { Próximos: visible.filter(e => eventStatus(e) === 'Próximo'), 'Já rolou': visible.filter(e => eventStatus(e) === 'Já rolou') };
  const list = groups[evView];
  const mine = myTickets();
  return `<section class="sf-section"><div class="sf-container">
    <div class="sf-heading"><div class="sf-eyebrow">INGRESSOS OFICIAIS</div><h2>Eventos da Atlética Metralha</h2><p>Ingresso com QR Code após aprovação. Sócio paga menos.</p></div>
    <div class="sf-pills">${Object.entries(groups).map(([k, v]) => `<button class="sf-pill ${evView === k ? 'active' : ''}" data-ev-view="${k}">${k} (${v.length})</button>`).join('')}${mine.length ? `<button class="sf-pill" data-my-tickets>🎟️ Meus ingressos (${mine.length})</button>` : ''}</div>
    ${list.length ? `<div class="sf-grid-3">${list.map(e => { const prices = e.ticketTypes.map(t => currentLot(t, 'online')).filter(Boolean).map(l => l.price); return `<article class="sf-card sf-ev-card" data-open-ev="${e.id}"${emk('event', e.id)}><div class="sf-ev-img ${e.image ? '' : 'ph-stripes'}" style="${e.image ? `background-image:url('${esc(e.image)}')${e.imagePos ? `;background-position:${esc(e.imagePos)}` : ''}` : ''}">${e.image ? '' : `<span class="ph-name">${esc(e.name)}</span>`}${(e.photos || []).length ? `<span class="sf-ev-photos">📸 ${e.photos.length} foto${e.photos.length > 1 ? 's' : ''} do rolê</span>` : ''}</div><div class="sf-ev-body"><div class="sf-ev-date">${esc(eventDateLabel(e))}</div><h3>${esc(e.name)}</h3><div class="sf-small">📍 ${esc(e.location)}</div><div class="sf-ev-foot">${evView === 'Já rolou' ? '<span class="sf-small">Evento encerrado</span>' : !e.salesEnabled ? '<span class="sf-small">Vendas em breve</span>' : prices.length ? `<span>a partir de <strong>${fmtBRL(Math.min(...prices))}</strong></span>` : '<span class="sf-small">Esgotado</span>'}<span class="sf-link">Ver evento →</span></div></div></article>`; }).join('')}</div>` : `<div class="sf-card" style="text-align:center;padding:40px;">${evView === 'Próximos' ? 'Nenhum evento à venda agora. Siga @atleticametralha para saber dos próximos!' : 'Nenhum evento passado.'}</div>`}
  </div></section>`;
}

function eventPageHtml(ev, isSocio) {
  const past = eventStatus(ev) === 'Já rolou';
  const types = ev.ticketTypes.map(t => ({ t, l: currentLot(t, 'online') }));
  const combos = ev.combos.filter(c => comboAvailable(ev, c));
  const canBuy = ev.salesEnabled && !past;
  return `<section class="sf-section ${ev.theme === 'light' ? '' : 'sf-ev-dark'}"><div class="sf-container">
    <button class="sf-back" data-open-ev="">← Todos os eventos</button>
    <div class="sf-ev-page">
      <div${emk('event', ev.id)} class="sf-ev-cover ${ev.image ? '' : 'ph-stripes'}" style="${ev.image ? `background-image:url('${esc(ev.image)}')${ev.imagePos ? `;background-position:${esc(ev.imagePos)}` : ''}` : ''}">${ev.image ? '' : `<span class="ph-name">${esc(ev.name)}</span>`}</div>
      <div>
        <div class="sf-eyebrow">${esc(eventDateLabel(ev))}</div>
        <h1 class="sf-ev-title">${esc(ev.name)}</h1>
        <div class="sf-small" style="margin-bottom:14px;">📍 ${esc(ev.location)} ${ev.mapsUrl ? `• <a href="${esc(ev.mapsUrl)}" target="_blank" rel="noopener">Abrir no Google Maps</a>` : ''}</div>
        <div class="sf-ev-desc">${richText(ev.description)}</div>
        ${past ? '<div class="sf-card" style="margin-top:18px;">Este evento já aconteceu. Valeu, Metralha! 🦁</div>' : !ev.salesEnabled ? '<div class="sf-card" style="margin-top:18px;">As vendas ainda não abriram.</div>' : `
        <div class="sf-tk-box">
          <h3>Ingressos</h3>
          ${types.map(({ t, l }) => { const q = cart['lot:' + t.id] || 0; return `<div class="sf-tk-row ${l ? '' : 'off'}"><div><strong>${esc(t.name)}</strong>${t.description ? `<div class="sf-small">${esc(t.description)}</div>` : ''}<div class="sf-small">${l ? `${esc(l.name)}${l.infinite ? '' : ` • restam ${l.qty - l.sold}`}` : 'Esgotado'}</div></div><div class="sf-tk-price">${l ? `${isSocio && Number(l.socioDiscount?.value) ? `<s>${fmtBRL(l.price)}</s> <strong>${fmtBRL(lotPrice(l, true))}</strong><small>preço de sócio</small>` : `<strong>${fmtBRL(l.price)}</strong>${Number(l.socioDiscount?.value) ? `<small>sócio: ${fmtBRL(lotPrice(l, true))}</small>` : ''}`}` : ''}</div>${l && canBuy ? `<div class="sf-qty"><button data-q="lot:${t.id}|-1">−</button><span>${q}</span><button data-q="lot:${t.id}|1">+</button></div>` : ''}</div>`; }).join('')}
          ${combos.length ? `<h3 style="margin-top:14px;">Combos</h3>${combos.map(c => { const q = cart['combo:' + c.id] || 0; return `<div class="sf-tk-row"><div><strong>🎁 ${esc(c.name)}</strong><div class="sf-small">${c.items.map(i => `${i.qty}x ${esc(ev.ticketTypes.find(t => t.id === i.typeId)?.name || '')}`).join(' + ')}${c.limit ? ` • restam ${c.limit - c.sold}` : ''}</div></div><div class="sf-tk-price"><strong>${fmtBRL(c.price)}</strong></div><div class="sf-qty"><button data-q="combo:${c.id}|-1">−</button><span>${q}</span><button data-q="combo:${c.id}|1">+</button></div></div>`; }).join('')}` : ''}
          ${cartSummary(ev, isSocio)}
        </div>`}
      </div>
    </div>
    ${(ev.photos || []).length ? `<div class="sf-heading" style="margin-top:40px;text-align:left;"><div class="sf-eyebrow">📸 FOTOS DO ROLÊ</div><h2>Como foi o ${esc(ev.name)}</h2></div><div class="sf-gallery sf-gallery-src" data-gallery="${esc(JSON.stringify(ev.photos))}">${ev.photos.map((p, i) => `<button style="background-image:url('${esc(p)}')" data-lb="${i}" aria-label="Foto ${i + 1}"></button>`).join('')}</div>` : past ? '<p class="sf-small" style="margin-top:28px;">As fotos do rolê aparecem aqui assim que a diretoria publicar. 📸</p>' : ''}
  </div></section>`;
}

function cartLines(ev, isSocio) {
  return Object.entries(cart).filter(([, q]) => q > 0).map(([k, qty]) => {
    const [kind, id] = k.split(':');
    if (kind === 'combo') { const c = ev.combos.find(x => x.id === id); return c && { kind, comboId: id, qty, name: c.name, unit: c.price, tickets: qty * sum(c.items, i => i.qty) }; }
    const t = ev.ticketTypes.find(x => x.id === id); const l = t && currentLot(t, 'online');
    return l && { kind: 'lot', typeId: id, qty, name: `${t.name} — ${l.name}`, unit: lotPrice(l, isSocio), tickets: qty };
  }).filter(Boolean);
}
function cartSummary(ev, isSocio) {
  const lines = cartLines(ev, isSocio);
  if (!lines.length) return '<div class="sf-small" style="margin-top:12px;">Escolha a quantidade para continuar.</div>';
  const sub = sum(lines, l => l.unit * l.qty);
  const fee = ev.passFeeToBuyer ? Math.round(sub * Number(ev.serviceFeePct || 0)) / 100 : 0;
  return `<div class="sf-tk-sum"><div><span>Subtotal</span><span>${fmtBRL(sub)}</span></div>${fee ? `<div class="sf-small"><span>Taxa de serviço (${ev.serviceFeePct}%)</span><span>${fmtBRL(fee)}</span></div>` : ''}<div class="sf-tk-total"><span>Total</span><span>${fmtBRL(sub + fee)}</span></div><button class="sf-btn sf-btn-primary" style="width:100%;" data-ev-checkout="${ev.id}">Continuar (${sum(lines, l => l.tickets)} ingresso${sum(lines, l => l.tickets) > 1 ? 's' : ''})</button></div>`;
}

function showTicketsModal(openModal, list) {
  openModal('Meus ingressos', list.length ? `<div class="sf-my-tk">${list.map(t => `<div class="sf-ticket"><div><div class="sf-eyebrow">${esc(t.eventDate)}</div><strong>${esc(t.eventName)}</strong><div class="sf-small">${esc(t.holder)} • ${esc(t.typeName)} (${esc(t.lotName)})</div><div class="sf-small"><strong>${esc(t.code)}</strong>${t.status && t.status !== 'Aprovado' ? ` • <span style="color:var(--red)">${esc(t.status)}</span>` : ''}</div></div><div class="sf-qr">${renderQrSvg(ticketUrl({ id: t.eventId }, t), 104)}</div></div>`).join('')}</div><p class="sf-small" style="margin-top:10px;">Mostre o QR Code na portaria. Os ingressos ficam salvos neste aparelho.</p>` : '<p>Nenhum ingresso salvo neste aparelho.</p>');
}

export function bindEvents(main, api) {
  const { state, openModal, closeModal, toast, saveState, logPublicOrder, render, isSocio, setOpenEvent, member } = api;
  main.querySelectorAll('[data-ev-view]').forEach(b => b.addEventListener('click', () => { evView = b.dataset.evView; render(); }));
  main.querySelectorAll('[data-open-ev]').forEach(b => b.addEventListener('click', () => { cart = {}; setOpenEvent(b.dataset.openEv); window.scrollTo({ top: 0, behavior: 'smooth' }); }));
  main.querySelectorAll('[data-my-tickets]').forEach(b => b.addEventListener('click', () => { refreshMine(state); showTicketsModal(openModal, myTickets()); }));
  main.querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => {
    const [k, d] = b.dataset.q.split('|'); const ev = state.events.find(e => e.ticketTypes.some(t => 'lot:' + t.id === k) || e.combos.some(c => 'combo:' + c.id === k));
    const next = Math.max(0, (cart[k] || 0) + +d);
    const total = sum(cartLines(ev, isSocio()), l => l.tickets) - (cart[k] || 0) + next;
    if (+d > 0 && total > (ev.maxPerOrder || 10)) { toast(`Máximo de ${ev.maxPerOrder || 10} ingressos por pedido.`); return; }
    cart[k] = next; render();
  }));
  main.querySelectorAll('[data-ev-checkout]').forEach(b => b.addEventListener('click', () => {
    const ev = state.events.find(e => e.id === b.dataset.evCheckout);
    const socio = isSocio(); const lines = cartLines(ev, socio); const nT = sum(lines, l => l.tickets);
    const sub = sum(lines, l => l.unit * l.qty); const fee = ev.passFeeToBuyer ? Math.round(sub * Number(ev.serviceFeePct || 0)) / 100 : 0;
    const promoCode = getPromoFromUrl().promo; const promoter = ev.promoters.find(p => p.active && p.code === promoCode);
    let proof = '';
    openModal(`Finalizar — ${ev.name}`, `<form id="evCk">
      <div class="sf-grid-2"><div class="sf-form-group"><label>Seu nome completo *</label><input class="sf-input" name="buyer" required value="${esc(member?.name || '')}"/></div><div class="sf-form-group"><label>CPF *</label><input class="sf-input" name="cpf" required placeholder="000.000.000-00" value="${esc(member?.cpf || '')}"/></div></div>
      <div class="sf-grid-2"><div class="sf-form-group"><label>E-mail *</label><input class="sf-input" type="email" name="email" required value="${esc(member?.email || '')}"/></div><div class="sf-form-group"><label>WhatsApp *</label><input class="sf-input" name="phone" required placeholder="(65) 99999-9999" value="${esc(member?.phone || '')}"/></div></div>
      ${nT > 1 ? `<div class="sf-form-group"><label>Nome de quem vai usar cada ingresso</label>${Array.from({ length: nT }, (_, i) => `<div class="sf-grid-2" style="margin-bottom:6px;"><input class="sf-input" name="h${i}" placeholder="Titular ${i + 1}${i === 0 ? ' (você)' : ''}"/><input class="sf-input" name="c${i}" placeholder="CPF do titular"/></div>`).join('')}</div>` : ''}
      <div class="sf-tk-sum" style="margin:10px 0;">${lines.map(l => `<div><span>${l.qty}x ${esc(l.name)}</span><span>${fmtBRL(l.unit * l.qty)}</span></div>`).join('')}${fee ? `<div class="sf-small"><span>Taxa de serviço</span><span>${fmtBRL(fee)}</span></div>` : ''}<div class="sf-tk-total"><span>Total</span><span>${fmtBRL(sub + fee)}</span></div>${socio ? '<div class="sf-small">✓ Preço de sócio aplicado</div>' : ''}${promoter ? `<div class="sf-small">Indicação de ${esc(promoter.name)}</div>` : ''}</div>
      <div class="sf-form-group"><label>Pagamento</label><div class="sf-pay"><label><input type="radio" name="pay" value="Pix" checked/> Pix</label><label><input type="radio" name="pay" value="Cartão"/> Cartão de crédito</label></div></div>
      ${ev.mpAutoReceive ? '<p class="sf-small">Pagamento de demonstração: nenhum valor será cobrado.</p>' : `<div class="sf-qr" style="margin:8px auto;">Pix de demonstração</div><div class="sf-form-group"><label>Comprovante do Pix *</label><input class="sf-input" type="file" id="evProof" accept="image/*,application/pdf" required/></div><p class="sf-small">A diretoria confere o comprovante e libera seus ingressos.</p>`}
      <button class="sf-btn sf-btn-primary" style="width:100%;">Confirmar pedido</button></form>`, (m) => {
      m.querySelector('#evProof')?.addEventListener('change', async (e) => { if (e.target.files[0]) proof = await compressImage(e.target.files[0], 1200); });
      m.querySelector('#evCk').addEventListener('submit', (e) => {
        e.preventDefault(); const fd = new FormData(e.target);
        if (!ev.mpAutoReceive && !proof) { toast('Anexe o comprovante do Pix.'); return; }
        try {
          const holders = Array.from({ length: nT }, (_, i) => ({ name: fd.get('h' + i) || '', cpf: fd.get('c' + i) || '' })).map((h, i) => (h.name ? h : i === 0 ? { name: fd.get('buyer'), cpf: fd.get('cpf') } : h));
          const o = buildOrder(ev, { items: lines.map(l => l.kind === 'combo' ? { kind: 'combo', comboId: l.comboId, qty: l.qty } : { kind: 'lot', typeId: l.typeId, qty: l.qty }), buyer: fd.get('buyer'), cpf: fd.get('cpf'), email: fd.get('email'), phone: fd.get('phone'), isSocio: socio, channel: promoter ? 'Promoter' : 'Online', payment: fd.get('pay'), promoterId: promoter?.id || '', holders: holders.filter(h => h.name), status: ev.mpAutoReceive ? 'Aprovado' : 'Pendente' });
          if (o.channel === 'Promoter' && ev.passFeeToBuyer) { o.fee = Math.round(o.subtotal * Number(ev.serviceFeePct || 0)) / 100; o.total = o.subtotal + o.fee; }
          o.proof = proof;
          commitLocal(state,()=>saveState(state),()=>{commitOrder(ev,o);o.reserved=true;ev.orders.unshift(o);});
          try{logPublicOrder({ id: o.id, buyer: o.buyer, items: o.items.map(i => `${i.qty}x ${i.name}`).join(', ') + ` (${ev.name})`, total: o.total, payment: o.payment, status: o.status });}catch{}
          try{saveMine([...o.tickets.map(t => ({ orderId: o.id, eventId: ev.id, eventName: ev.name, eventDate: eventDateLabel(ev), code: t.code, holder: t.holder, typeName: t.typeName, lotName: t.lotName, status: o.status })), ...myTickets()]);}catch{toast('Pedido salvo. Anote o código: '+o.code);}
          cart = {}; closeModal(); render();
          toast(o.status === 'Aprovado' ? 'Pedido confirmado! Seus ingressos estão em "Meus ingressos".' : 'Pedido enviado! Vamos conferir o comprovante e liberar seus ingressos.');
          setTimeout(() => showTicketsModal(openModal, myTickets().filter(t => t.orderId === o.id)), 300);
        } catch (err) { toast(err.message); }
      });
    });
  }));
}

/* Atualiza o status salvo no aparelho com o que a diretoria aprovou/rejeitou. */
function refreshMine(state) {
  const list = myTickets().flatMap(t => { const ev = state.events.find(e => e.id === t.eventId); const o = ev?.orders.find(x => x.id === t.orderId); const k=o?.tickets?.find(k=>k.code===t.code);return o&&k?[{...t,status:o.status,holder:k.holder}]:[]; });
  saveMine(list);
}
