/* Regras de eventos compartilhadas pelo painel e pelo site: lotes com virada automática, combos, pedidos, ingressos e situação financeira de parcelas. */
import { applyDiscount, uid, shortCode, parseDate, sum, todayIso, badge } from './ui.js';
import { fmtBRL } from './store.js';

const MONTHS_PT = { janeiro: 0, fevereiro: 1, 'março': 2, marco: 2, abril: 3, maio: 4, junho: 5, julho: 6, agosto: 7, setembro: 8, outubro: 9, novembro: 10, dezembro: 11 };
const r2 = (v) => Math.round(Number(v || 0) * 100) / 100;

export function parsePtDate(s) {
  const m = String(s || '').toLowerCase().match(/(\d{1,2}) de ([a-zç]+) de (\d{4})(?:\D+(\d{1,2}):(\d{2}))?/);
  if (!m || MONTHS_PT[m[2]] === undefined) return parseDate(s);
  return new Date(+m[3], MONTHS_PT[m[2]], +m[1], +(m[4] || 20), +(m[5] || 0));
}
const iso = (d) => (d ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');

export function eventStatus(ev, now = new Date()) {
  if (ev.cancelled) return 'Cancelado';
  const end = parseDate(ev.endAt) || (parseDate(ev.startAt) ? new Date(parseDate(ev.startAt).getTime() + 8 * 3600e3) : null);
  if (end && end < now) return 'Já rolou';
  return 'Próximo';
}
export function eventDateLabel(ev) {
  const d = parseDate(ev.startAt);
  if (!d) return ev.date || 'Data a definir';
  const wd = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][d.getDay()];
  const months = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  return `${wd}, ${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()} • ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/* Lote disponível agora para um tipo de ingresso. channel: 'online' | 'presencial' */
export function lotAvailable(lot, channel = 'online', now = new Date()) {
  if (!lot.active) return false;
  if (lot.presencialOnly && channel === 'online') return false;
  if (!lot.infinite && lot.sold >= lot.qty) return false;
  const s = parseDate(lot.startAt), e = parseDate(lot.endAt);
  if (s && s > now) return false;
  if (e && e < now) return false;
  return true;
}
export function currentLot(type, channel = 'online', now = new Date()) {
  return (type.lots || []).find(l => lotAvailable(l, channel, now)) || null;
}
export function lotState(type, lot, now = new Date()) {
  if (!lot.active) return 'Pausado';
  if (!lot.infinite && lot.sold >= lot.qty) return 'Esgotado';
  const e = parseDate(lot.endAt), s = parseDate(lot.startAt);
  if (e && e < now) return 'Encerrado';
  const cur = currentLot(type, 'online', now) || currentLot(type, 'presencial', now);
  if (cur && cur.id === lot.id) return lot.presencialOnly ? 'Em venda (presencial)' : 'Em venda';
  if (s && s > now) return 'Agendado';
  return 'Na fila';
}
export const lotPrice = (lot, isSocio) => (isSocio ? applyDiscount(lot.price, lot.socioDiscount) : lot.price);

export function comboAvailable(ev, combo) {
  if (!combo.active) return false;
  if (combo.limit && combo.sold >= combo.limit) return false;
  return combo.items.every(it => { const t = ev.ticketTypes.find(x => x.id === it.typeId); return t && currentLot(t, 'online'); });
}

/* ---------- Situação Bancária / Quitação de um Pedido (separa Aprovado vs. Parcelas a Pagar) ---------- */
export function orderFinance(o, today = todayIso()) {
  const total = r2(o?.total || 0);
  const fee = r2(Number(o?.fee||0)+Number(o?.mdrFee||0));
  const netTotal = Math.max(0, r2(total - fee));
  const insts = o?.installments || [];
  const isInstallment = insts.length > 0;
  const paidInsts = insts.filter(i => i.status === 'Pago');
  const inactive = ['Estornado','Rejeitado'].includes(o?.status);
  const reviewInsts = inactive ? [] : insts.filter(i => i.status === 'Em análise');
  const unpaidInsts = inactive ? [] : insts.filter(i => i.status !== 'Pago');
  const overdueInsts = unpaidInsts.filter(i => i.due && i.due < today);

  let paidGross = 0;
  if (o?.channel === 'Cortesia' || total === 0) paidGross = 0;
  else if (isInstallment) paidGross = r2(sum(paidInsts, i => i.amount));
  else if (o?.status === 'Aprovado') paidGross = total;

  const remaining = o?.status === 'Estornado' || o?.status === 'Rejeitado' || o?.channel === 'Cortesia'
    ? 0
    : Math.max(0, r2(total - paidGross));

  /* Receita líquida efetivamente recebida em caixa (desconta a taxa proporcionalmente ou na entrada). */
  const paidNet = total > 0 ? r2(paidGross - (paidGross >= total ? fee : Math.min(fee, r2(fee * (paidGross / total))))) : 0;
  const receivableNet = o?.status === 'Aprovado' ? Math.max(0, r2(netTotal - paidNet)) : 0;

  let finLabel = 'Quitado', finTone = 'success';
  if (o?.channel === 'Cortesia' || total === 0) { finLabel = 'Cortesia'; finTone = 'accent'; }
  else if (o?.status === 'Estornado' || o?.status === 'Rejeitado') { finLabel = o.status; finTone = 'danger'; }
  else if (o?.status === 'Pendente') {
    if (reviewInsts.length) { finLabel = 'Comprovante em análise'; finTone = 'accent'; }
    else { finLabel = 'Aguardando pagamento'; finTone = 'warning'; }
  } else if (remaining > 0.009) {
    const leftN = unpaidInsts.length || 1;
    if (overdueInsts.length) {
      finLabel = `${paidInsts.length}/${insts.length} pago • ${overdueInsts.length} atrasada (${fmtBRL(remaining)})`;
      finTone = 'danger';
    } else if (reviewInsts.length) {
      finLabel = `${paidInsts.length}/${insts.length} pago • 1 em análise`;
      finTone = 'accent';
    } else if (isInstallment) {
      finLabel = `${paidInsts.length}/${insts.length} pago • Deve ${leftN} (${fmtBRL(remaining)})`;
      finTone = 'warning';
    } else {
      finLabel = `A pagar (${fmtBRL(remaining)})`;
      finTone = 'warning';
    }
  }

  return {
    isInstallment,
    total,
    fee,
    netTotal,
    paid: paidGross,
    paidNet,
    remaining,
    receivableNet,
    totalCount: insts.length,
    paidCount: paidInsts.length,
    unpaidCount: unpaidInsts.length,
    inReviewCount: reviewInsts.length,
    overdueCount: overdueInsts.length,
    nextInstallment: unpaidInsts[0] || null,
    isSettled: remaining <= 0.009 && o?.status === 'Aprovado',
    hasDebt: o?.status === 'Aprovado' && remaining > 0.009,
    finLabel,
    finTone
  };
}

export function orderPayBadgesHtml(o) {
  const f = orderFinance(o);
  if (o.status !== 'Aprovado') {
    return `${badge(o.status, o.status === 'Pendente' ? 'warning' : 'danger')}${f.inReviewCount ? ' ' + badge('📎 Em análise', 'accent') : ''}`;
  }
  if (o.channel === 'Cortesia') return badge('Aprovado • Cortesia', 'accent');
  if (f.hasDebt) return `${badge('Aprovado', 'success')} ${badge(f.finLabel, f.finTone)}`;
  return `${badge('Aprovado', 'success')} ${badge('Quitado', 'neutral')}`;
}

const valid = (o) => o.status === 'Aprovado';
export function eventStats(ev) {
  const all = ev?.orders || [];
  const ok = all.filter(valid);
  const tickets = ok.flatMap(o => o.tickets || []);
  /* Regime de caixa real: revenue soma apenas o que efetivamente já foi pago; receivable soma parcelas a receber. */
  const revenue = r2(sum(ok, o => orderFinance(o).paidNet));
  const receivable = r2(sum(ok, o => orderFinance(o).receivableNet));
  const contracted = r2(revenue + receivable);
  const byChannel = {};
  ok.forEach(o => {
    const p = orderFinance(o).paidNet;
    if (p > 0) byChannel[o.channel] = r2((byChannel[o.channel] || 0) + p);
  });
  const byType = {}; tickets.forEach(t => { byType[t.typeName] = (byType[t.typeName] || 0) + 1; });
  const byDay = {};
  ok.forEach(o => {
    if (o.installments?.length) {
      o.installments.filter(i => i.status === 'Pago').forEach(i => {
        const d = String(i.paidAt || o.createdAt || '').slice(0, 10);
        if (d) byDay[d] = r2((byDay[d] || 0) + Number(i.amount || 0));
      });
    } else {
      const d = String(o.createdAt || '').slice(0, 10);
      if (d) byDay[d] = r2((byDay[d] || 0) + orderFinance(o).paidNet);
    }
  });
  const checked = tickets.filter(t => t.checkedInAt).length;
  const paidTickets = tickets.filter(t => !t.courtesy).length;
  const openOrders = ok.filter(o => orderFinance(o).hasDebt).length;
  const overdueInsts = sum(ok, o => orderFinance(o).overdueCount);
  const inReviewInsts = sum(all, o => orderFinance(o).inReviewCount);
  return {
    orders: ok.length,
    tickets: tickets.length,
    paidTickets,
    revenue,
    receivable,
    contracted,
    avg: paidTickets ? contracted / paidTickets : 0,
    checked,
    byChannel,
    byType,
    byDay,
    openOrders,
    overdueInsts,
    inReviewInsts,
    pending: all.filter(o => o.status === 'Pendente').length
  };
}
export function promoterStats(ev, p) {
  const os = (ev.orders || []).filter(o => valid(o) && o.promoterId === p.id);
  return {
    orders: os.length,
    tickets: sum(os, o => (o.tickets || []).length),
    revenue: r2(sum(os, o => orderFinance(o).paidNet)),
    receivable: r2(sum(os, o => orderFinance(o).receivableNet))
  };
}

/* Cria um pedido. items: [{ kind: 'lot', typeId, qty } | { kind: 'combo', comboId, qty }] */
export function buildOrder(ev, { items, buyer, cpf = '', email = '', phone = '', isSocio = false, channel = 'Online', payment = 'Pix', promoterId = '', sellerName = '', holders = [], status = 'Aprovado', courtesy = false }) {
  const lines=[],tickets=[],demand=new Map(),comboCounts=new Map();
  const chan=['Online','Promoter'].includes(channel)?'online':'presencial';
  if(ev.cancelled)throw Error('Evento cancelado.');
  let holderIdx=0;
  const add=(type,n)=>{const lot=type&&currentLot(type,chan);if(!lot)throw Error('Sem lote disponível: '+(type?.name||'ingresso'));const count=(demand.get(lot.id)||0)+n;demand.set(lot.id,count);if(!lot.infinite&&Number(lot.sold||0)+count>Number(lot.qty))throw Error('Quantidade superior ao lote '+lot.name);for(let k=0;k<n;k++){const h=holders[holderIdx++]||{};tickets.push({id:uid('tk'),code:'MTR-'+shortCode(),holder:h.name||buyer,cpf:h.cpf||cpf,typeName:type.name,lotName:lot.name,typeId:type.id,lotId:lot.id,checkedInAt:'',courtesy});}return lot;};
  for(const it of items||[]){const n=Number(it.qty);if(!n)continue;if(!Number.isSafeInteger(n)||n<1)throw Error('Quantidade inválida.');
   if(it.kind==='combo'){const c=ev.combos.find(x=>x.id===it.comboId&&x.active!==false);if(!c||!c.items?.length)throw Error('Combo indisponível.');const count=(comboCounts.get(c.id)||0)+n;comboCounts.set(c.id,count);if(c.limit&&Number(c.sold||0)+count>c.limit)throw Error('Limite do combo atingido.');for(const ci of c.items){const t=ev.ticketTypes.find(x=>x.id===ci.typeId);add(t,n*Number(ci.qty));}lines.push({kind:'combo',refId:c.id,name:c.name,qty:n,unit:courtesy?0:c.price});}
   else{const t=ev.ticketTypes.find(x=>x.id===it.typeId),lot=add(t,n);lines.push({kind:'lot',refId:lot.id,typeId:t.id,name:t.name+' — '+lot.name,qty:n,unit:courtesy?0:lotPrice(lot,isSocio)});}
  }
  if(!tickets.length)throw Error('Escolha pelo menos um ingresso.');
  if(ev.maxPerOrder&&tickets.length>ev.maxPerOrder)throw Error('Máximo de '+ev.maxPerOrder+' ingressos por pedido.');
  if(ev.capacity&&eventReserved(ev)+tickets.length>ev.capacity)throw Error('Capacidade total do evento atingida.');
  const subtotal = sum(lines, l => l.unit * l.qty);
  const feePct = Number(ev.serviceFeePct || 0);
  const fee = channel === 'Online' && ev.passFeeToBuyer && !courtesy ? Math.round(subtotal * feePct) / 100 : 0;
  return { id: uid('eo'), code: shortCode(), buyer, cpf, email, phone, isSocio, channel: courtesy ? 'Cortesia' : channel, payment: courtesy ? 'Cortesia' : payment, promoterId, sellerName, items: lines, subtotal, fee, total: subtotal + fee, status, inventoryCommitted:false, reason: '', proof: '', createdAt: new Date().toISOString(), tickets };
}
/* Aplica o pedido ao estoque (só quando aprovado). */
export function commitOrder(ev, order, sign = 1) {
  if(sign!==1&&sign!==-1)throw Error('Operação de estoque inválida.');
  const committed=order.inventoryCommitted??(order.reserved===true||order.status==='Aprovado');
  if(sign===1&&committed||sign===-1&&!committed)return false;
  if(sign===1)validateEventReservation(ev,order);
  if(sign===-1&&(order.tickets||[]).some(t=>t.checkedInAt))throw Error('Ingresso utilizado não pode liberar vaga.');
  for (const t of order.tickets||[]) { const type = ev.ticketTypes.find(x => x.id === t.typeId); const lot = type?.lots.find(l => l.id === t.lotId); if (lot) lot.sold = Math.max(0, Number(lot.sold||0) + sign); }
  for (const l of (order.items||[]).filter(i => i.kind === 'combo')) { const c = (ev.combos||[]).find(x => x.id === l.refId); if (c) c.sold = Math.max(0, Number(c.sold||0) + sign * l.qty); }
  order.inventoryCommitted=sign===1;order.reserved=sign===1;return true;
}

/* ---------- Migração do modelo antigo (lotes soltos + ticketSales) ---------- */
export function migrateEvent(ev) {
  if (ev.ticketTypes) return ev;
  const start = parsePtDate(ev.date);
  ev.startAt = iso(start);
  ev.endAt = start ? iso(new Date(start.getTime() + 6 * 3600e3)) : '';
  ev.mapsUrl = ev.mapsUrl || '';
  ev.image = ev.image || '';
  ev.theme = ev.theme || 'dark';
  ev.cancelled = false;
  ev.maxPerOrder = 10;
  const types = {};
  for (const l of ev.lots || []) {
    const key = l.sector || 'Geral';
    types[key] = types[key] || { id: uid('tt'), name: key, description: '', lots: [] };
    types[key].lots.push({ id: l.id, name: l.name, price: Number(l.price), socioDiscount: { type: 'pct', value: 0 }, qty: Number(l.capacity || 0), infinite: false, presencialOnly: l.status === 'PRESENCIAL', startAt: '', endAt: '', active: true, sold: Number(l.sold || 0) });
  }
  ev.ticketTypes = Object.values(types);
  const lotByName = {}; ev.ticketTypes.forEach(t => t.lots.forEach(l => { lotByName[l.name] = { t, l }; }));
  ev.combos = (ev.combos || []).map(c => ({ id: c.id, name: c.name, price: Number(c.price), sold: Number(c.sold || 0), limit: 0, active: true, items: ev.ticketTypes[0] ? [{ typeId: ev.ticketTypes[0].id, qty: 2 }] : [] }));
  ev.promoters = (ev.promoters || []).map(p => ({ id: p.id, name: p.name, code: p.code, kind: 'Membro', whatsapp: '', active: p.active !== false }));
  ev.orders = (ev.ticketSales || []).map(ts => {
    const ref = lotByName[ts.lot] || { t: ev.ticketTypes.find(t => t.name === ts.sector) || { id: '', name: ts.sector || 'Geral' }, l: { id: '', name: ts.lot } };
    const promo = ev.promoters.find(p => p.name === ts.promoter);
    const tickets = Array.from({ length: ts.qty || 1 }, (_, i) => ({ id: `${ts.id}-${i}`, code: `MTR-${String(ts.id).toUpperCase().slice(-6)}${i ? '-' + i : ''}`, holder: ts.buyer, cpf: ts.cpf || '', typeName: ref.t.name, lotName: ref.l.name, typeId: ref.t.id, lotId: ref.l.id, checkedInAt: ts.checkedIn ? (start ? toInputDay(start) : '') + 'T' + (ts.checkInTime || '22:00') : '', courtesy: ts.channel === 'Cortesia' }));
    return { id: ts.id, code: String(ts.id).toUpperCase().slice(-6), buyer: ts.buyer, cpf: ts.cpf || '', email: '', phone: '', isSocio: /associado/i.test(ts.lot), channel: ts.channel === 'Online' && promo ? 'Promoter' : ts.channel, payment: ts.channel === 'PDV' ? 'Dinheiro' : ts.channel === 'Cortesia' ? 'Cortesia' : 'Pix', promoterId: promo?.id || '', sellerName: ts.channel === 'PDV' ? 'Diretoria' : '', items: [{ kind: 'lot', refId: ref.l.id, typeId: ref.t.id, name: `${ref.t.name} — ${ref.l.name}`, qty: ts.qty, unit: ts.qty ? ts.total / ts.qty : 0 }], subtotal: ts.total, fee: 0, total: ts.total, status: 'Aprovado', reason: '', proof: '', createdAt: new Date(Date.now() - 86400e3 * (/ontem/i.test(ts.time) ? 1 : 0)).toISOString(), tickets };
  });
  ev.transactions = (ev.eventTransactions || []).map(t => ({ id: t.id, date: toInputDay(parseDate(t.date)) || '', desc: t.desc, category: t.category, kind: t.amount >= 0 ? 'in' : 'out', accountId: 'acc-2', toAccountId: '', amount: Math.abs(t.amount), attachment: '' }));
  delete ev.lots; delete ev.ticketSales; delete ev.eventTransactions; delete ev.date;
  return ev;
}
function toInputDay(d) { return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : ''; }

export const EVENT_FIN_CATEGORIES = { in: ['Bilheteria', 'Bar', 'Patrocínio', 'Combos', 'Outros'], out: ['Casa / local', 'Equipe', 'Taxas de maquininha (POS)', 'Avarias', 'Estrutura', 'Atrações', 'Bar', 'Segurança', 'Divulgação', 'Taxas', 'Estornos', 'Outros'] };

/* Fechamento do evento: receitas em caixa menos custos agrupados. A soma bate com o extrato do evento. */
const DRE_GROUPS = [['Casa / local', /casa|local|estrutura/i], ['Equipe', /equipe|seguran|staff/i], ['Maquininha e taxas', /maquininha|\bpos\b|taxa/i], ['Avarias', /avaria|dano/i]];
export function eventDre(ev) {
  const cents = (v) => Math.round(Number(v || 0) * 100);
  const txs = ev.transactions || [];
  const tickets = cents(eventStats(ev).revenue), extra = txs.filter(t => t.kind === 'in').reduce((s, t) => s + cents(t.amount), 0);
  const groups = new Map([...DRE_GROUPS.map(([label]) => [label, 0]), ['Outros custos', 0]]);
  for (const t of txs.filter(t => t.kind === 'out')) {
    const label = DRE_GROUPS.find(([, re]) => re.test(t.category || ''))?.[0] || 'Outros custos';
    groups.set(label, groups.get(label) + cents(t.amount));
  }
  const costs = [...groups.values()].reduce((s, v) => s + v, 0), revenue = tickets + extra, profit = revenue - costs;
  return { tickets: tickets / 100, extra: extra / 100, revenue: revenue / 100, groups: [...groups].map(([label, v]) => ({ label, value: v / 100 })), costs: costs / 100, profit: profit / 100, margin: revenue ? Math.round(profit / revenue * 1000) / 10 : null };
}

export function newEvent(userName) {
  const start = new Date(Date.now() + 30 * 86400e3); start.setHours(22, 0, 0, 0);
  return { id: uid('ev'), name: 'Novo evento', startAt: iso(start), endAt: iso(new Date(start.getTime() + 6 * 3600e3)), location: 'Cuiabá — MT', mapsUrl: '', description: '', image: '', theme: 'dark', salesEnabled: false, showInStore: true, mpAutoReceive: true, passFeeToBuyer: true, absorbPdvFee: true, serviceFeePct: 8, goalRevenue: 10000, cancelled: false, maxPerOrder: 10, blockOverdueAtDoor: false,
    ticketTypes: [{ id: uid('tt'), name: 'Pista', description: '', lots: [{ id: uid('lot'), name: '1º Lote', price: 50, socioDiscount: { type: 'pct', value: 20 }, qty: 100, infinite: false, presencialOnly: false, startAt: '', endAt: '', active: true, sold: 0 }, { id: uid('lot'), name: '2º Lote', price: 65, socioDiscount: { type: 'pct', value: 20 }, qty: 150, infinite: false, presencialOnly: false, startAt: '', endAt: '', active: true, sold: 0 }] }],
    combos: [], orders: [], promoters: [], doorStaff: [{ id: uid('ds'), name: userName, role: 'Coordenador de porta', active: true }], transactions: [] };
}

/* ---------- Ingresso verificável (QR com link e assinatura) ---------- */
function cyrb53(str) { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return 4294967296 * (2097151 & h2) + (h1 >>> 0); }
export const ticketSig = (ev, code) => cyrb53(`${ev.id}|${String(code).toUpperCase()}|metralha-ingresso`).toString(36).toUpperCase().padStart(6, '0').slice(-6);
export const ticketUrl = (ev, t, origin) => `${origin || (typeof location !== 'undefined' ? location.origin : 'https://metralha.vercel.app')}/?ingresso=${encodeURIComponent(t.code)}.${ticketSig(ev, t.code)}`;
export function parseTicketScan(raw) {
  const s = String(raw || '').trim(); const m = s.match(/MTR-[A-Z0-9-]*[A-Z0-9]/i); if (!m) return { code: '', sig: '' };
  const sg = s.slice(m.index + m[0].length).match(/^(?:\.|%2E)([A-Z0-9]{6})/i);
  return { code: m[0].toUpperCase(), sig: sg ? sg[1].toUpperCase() : '' };
}
export function ticketState(o, t) {
  const fin = orderFinance(o);
  if (o.status === 'Aprovado') {
    if (t.checkedInAt) return { key: 'used', label: 'Já utilizado', tone: 'warn', fin };
    if (fin.hasDebt) {
      return {
        key: 'valid',
        label: fin.overdueCount ? `Aprovado • ${fin.overdueCount} parcela atrasada (${fmtBRL(fin.remaining)})` : `Aprovado • Falta pagar ${fin.unpaidCount} parcela(s) (${fmtBRL(fin.remaining)})`,
        tone: 'ok',
        fin
      };
    }
    return { key: 'valid', label: 'Válido para entrada • Quitado', tone: 'ok', fin };
  }
  if (o.status === 'Pendente') return { key: 'pending', label: fin.inReviewCount ? 'Comprovante enviado (em análise)' : 'Aguardando confirmação do pagamento', tone: 'warn', fin };
  return { key: 'cancelled', label: o.status === 'Estornado' ? 'Cancelado (estornado)' : 'Cancelado', tone: 'bad', fin };
}
export function findTicket(events, param) {
  const { code, sig } = parseTicketScan(param); if (!code) return null;
  for (const ev of events || []) for (const o of ev.orders || []) for (const t of o.tickets || []) if (String(t.code).toUpperCase() === code) return { ev, o, t, badSig: !!sig && sig !== ticketSig(ev, t.code), noSig: !sig };
  return null;
}

export const eventReserved=ev=>(ev.orders||[]).filter(o=>o.status==='Aprovado'||o.status==='Pendente'&&o.reserved).reduce((s,o)=>s+(o.tickets||[]).length,0);
export function validateEventReservation(ev,o){
 if(ev.cancelled)throw Error('Evento cancelado.');
 const tickets=o.tickets||[];if(!tickets.length)throw Error('Pedido sem ingressos.');
 const demand=new Map(),combos=new Map();
 for(const t of tickets){const l=ev.ticketTypes.find(x=>x.id===t.typeId)?.lots.find(l=>l.id===t.lotId);if(!l)throw Error('Lote original não encontrado.');const n=(demand.get(l.id)||0)+1;demand.set(l.id,n);if(!l.infinite&&Number(l.sold||0)+n>Number(l.qty))throw Error('Lote sem vagas para aprovar este pedido.');}
 for(const it of (o.items||[]).filter(i=>i.kind==='combo')){const c=(ev.combos||[]).find(x=>x.id===it.refId);if(!c)throw Error('Combo original não encontrado.');const q=Number(it.qty);if(!Number.isSafeInteger(q)||q<1)throw Error('Quantidade de combo inválida.');const n=(combos.get(c.id)||0)+q;combos.set(c.id,n);if(c.limit&&Number(c.sold||0)+n>Number(c.limit))throw Error('Combo sem vagas para aprovar este pedido.');}
 const other=(ev.orders||[]).filter(x=>x!==o&&x.id!==o.id&&(x.status==='Aprovado'||x.status==='Pendente'&&x.reserved)).reduce((n,x)=>n+(x.tickets||[]).length,0);
 if(ev.capacity&&other+tickets.length>ev.capacity)throw Error('Capacidade total atingida.');
}

export function doorEligibility(ev,o,t){if(!o||!t||o.status!=='Aprovado')return 'Pagamento não aprovado ou ingresso cancelado.';if(t.checkedInAt)return 'Ingresso já utilizado.';if(ev.cancelled)return 'Evento cancelado.';if(ev.blockOverdueAtDoor&&orderFinance(o).overdueCount>0)return 'Existem parcelas atrasadas. Encaminhe para a tesouraria.';return '';}
export function doorHistory(ev,t,action,by){(ev.doorLog||=[]).unshift({at:new Date().toISOString(),code:t.code,holder:t.holder,action,by});}
export function transferTicket(ev,o,t,name,cpf,by){if(o.status!=='Aprovado'||t.checkedInAt)throw Error('Só é possível transferir ingresso aprovado e não utilizado.');if(!String(name).trim())throw Error('Informe o titular.');const old=t.code;t.holder=String(name).trim();t.cpf=String(cpf||'').trim();t.code='MTR-'+shortCode();t.transferredAt=new Date().toISOString();(o.history||=[]).unshift({at:new Date().toISOString(),text:'Titular transferido; código anterior '+old+' invalidado.',by});return t;}
export function duplicateEvent(src){const c=structuredClone(src);c.id=uid('ev');c.name=src.name+' (cópia)';c.orders=[];c.transactions=[];c.waitlist=[];c.doorLog=[];c.budget=[];c.salesEnabled=false;c.cancelled=false;const ids={};for(const t of c.ticketTypes){const id=t.id;t.id=uid('tt');ids[id]=t.id;for(const l of t.lots){l.id=uid('lot');l.sold=0;}}for(const combo of c.combos||[]){combo.id=uid('cb');combo.sold=0;for(const i of combo.items)i.typeId=ids[i.typeId];}c.promoters=[];c.doorStaff=[];return c;}

// Search never chooses a random ticket when several holders match.
export function doorSearchMatches(ev,raw){
 const q=String(raw||'').trim();if(!q)return [];
 const all=(ev.orders||[]).flatMap(o=>(o.tickets||[]).map(t=>({o,t}))),sc=parseTicketScan(q);
 if(sc.code)return all.filter(x=>String(x.t.code).toUpperCase()===sc.code).map(x=>({...x,badSig:!!sc.sig&&sc.sig!==ticketSig(ev,x.t.code),byCode:true}));
 const digits=q.replace(/\D/g,'');
 if(digits.length===11&&/^[\d.\s-]+$/.test(q))return all.filter(x=>String(x.t.cpf||'').replace(/\D/g,'')===digits);
 const norm=v=>String(v||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
 return all.filter(x=>norm(x.t.holder).includes(norm(q)));
}
