/* Liga o parcelamento especial ao item de verdade do site. A venda entra na própria área (estoque, vaga, inscrição,
   associação), a pessoa já recebe, e a dívida fica só no parcelamento. No arquivo geral nada diz que é parcelado. */
import { uid, todayIso } from './ui.js';
import { buildShopOrder, commitShopOrder, orderLog, optionList, stockOf, hasVariantStock, priceInfo } from './shop-core.js';
import { buildOrder, commitOrder, currentLot, lotPrice } from './events-core.js';
import { buildRegistration, addPayment, pkgPrice, logReg } from './trips-core.js';
import { activateMembership, membershipPlanIssue, planPrice, logMember } from './members-core.js';
import { personKey } from './comprovantes-core.js';

const MEMBER_FIELDS = ['socio', 'planId', 'plan', 'validUntil', 'since', 'status', 'cardRevoked', 'rejectReason', 'cardCode', 'paid', 'payMethod'];
const money = n => Math.round(Number(n || 0) * 100) / 100;
const buyer = state => state.user?.name || 'Diretoria';

/* O que pode ser escolhido em cada área: [valor, texto, preço]. */
export function itemsFor(state, origin) {
  if (origin === 'Lojinha') return (state.products || []).flatMap(p => optionList(p).flatMap(option => (p.colors?.length ? p.colors : ['']).map(color => ({ p, option, color }))))
    .filter(x => stockOf(x.p, x.option, hasVariantStock(x.p) ? x.color : undefined) > 0 || x.p.stockControl === false)
    .map(({ p, option, color }) => ({ value: JSON.stringify([p.id, option, color]), text: [p.name, option !== 'Único' ? option : '', color].filter(Boolean).join(' • '), price: priceInfo(p, false).final }));
  if (origin === 'Eventos') return (state.events || []).filter(e => !e.cancelled).flatMap(ev => (ev.ticketTypes || []).flatMap(type => {
    const lot = currentLot(type, 'presencial');
    return lot ? [{ value: JSON.stringify([ev.id, type.id]), text: `${ev.name} • ${type.name} (${lot.name})`, price: lotPrice(lot, false) }] : [];
  }));
  if (origin === 'Viagens') return (state.trips || []).flatMap(t => (t.packages || []).filter(p => p.active !== false).map(p => ({ value: JSON.stringify([t.id, p.id]), text: `${t.name} • ${p.name}`, price: pkgPrice(p, false) })));
  if (origin === 'Associação') return (state.plans || []).filter(p => p.active !== false).map(p => ({ value: JSON.stringify([p.id]), text: p.name, price: planPrice(p) }));
  return [];
}

/* Cria a venda na área de origem. Muda o estado (quem chama salva) e devolve o vínculo guardado só no parcelamento. */
export function attach(state, { origin, item, qty = 1, person, phone, total }) {
  if (origin === 'Outro') return {};
  if (!item) throw new Error('Escolha o item do site.');
  const [a, b, c] = JSON.parse(item);
  if (origin === 'Lojinha') {
    const order = buildShopOrder(state, { lines: [{ productId: a, option: b, color: c, qty: Number(qty) || 1 }], buyer: person, whatsapp: phone, channel: 'Presencial', payment: 'Pix', sellerName: buyer(state) });
    order.discount = money(Math.max(0, order.subtotal - total));
    order.total = money(total);
    commitShopOrder(state, order, 1);
    orderLog(state, order, 'Venda lançada pela diretoria');
    (state.orders ||= []).unshift(order);
    return { type: 'shop', orderId: order.id, code: order.code };
  }
  if (origin === 'Eventos') {
    const ev = state.events.find(e => e.id === a);
    const order = buildOrder(ev, { items: [{ typeId: b, qty: Number(qty) || 1 }], buyer: person, phone, channel: 'Presencial', payment: 'Pix', sellerName: buyer(state) });
    order.total = money(total);
    commitOrder(ev, order, 1);
    (ev.orders ||= []).unshift(order);
    return { type: 'event', eventId: ev.id, orderId: order.id, code: order.code };
  }
  if (origin === 'Viagens') {
    const trip = state.trips.find(t => t.id === a);
    const reg = buildRegistration(trip, { name: person, whatsapp: phone, packageId: b }, { channel: 'Manual' });
    if (reg.status === 'Lista de espera') throw new Error('Pacote lotado.');
    reg.amount = money(total);
    addPayment(reg, { amount: reg.amount, method: 'Pix' });
    logReg(reg, 'Inscrição lançada pela diretoria', buyer(state));
    (trip.registrations ||= []).push(reg);
    return { type: 'trip', tripId: trip.id, regId: reg.id, code: reg.code };
  }
  const plan = state.plans.find(p => p.id === a);
  let member = (state.members || []).find(m => personKey(m.name) === personKey(person));
  const created = !member;
  if (!member) { member = { id: uid('m'), name: person, phone, email: '', cpf: '', turma: '', role: 'Membro', roles: ['Membro'], socio: false, history: [], isAdmin: false }; (state.members ||= []).unshift(member); }
  const issue = membershipPlanIssue(state, member, plan);
  if (issue) throw new Error(issue);
  const before = Object.fromEntries(MEMBER_FIELDS.map(k => [k, member[k] ?? null]));
  activateMembership(state, member, plan, { by: buyer(state) });
  member.memberships[0].amount = money(total);
  member.paid = true; member.payMethod = 'Pix';
  return { type: 'member', memberId: member.id, membershipId: member.memberships[0].id, planId: plan.id, created, before };
}

function find(state, link) {
  if (link?.type === 'shop') return { order: (state.orders || []).find(o => o.id === link.orderId) };
  if (link?.type === 'event') { const ev = (state.events || []).find(e => e.id === link.eventId); return { ev, order: ev?.orders?.find(o => o.id === link.orderId) }; }
  if (link?.type === 'trip') return { reg: (state.trips || []).find(t => t.id === link.tripId)?.registrations?.find(r => r.id === link.regId) };
  if (link?.type === 'member') { const member = (state.members || []).find(m => m.id === link.memberId); return { member, period: member?.memberships?.find(p => p.id === link.membershipId) }; }
  return {};
}

const AREA = { shop: 'Lojinha', event: 'Eventos', trip: 'Minhas Viagens', member: 'Membros & Sócios' };
/* Texto para mostrar no parcelamento: onde está e se a área de origem cancelou por conta própria. */
export function linkStatus(state, link) {
  if (!link?.type) return null;
  const { order, reg, period } = find(state, link);
  const alive = link.type === 'member' ? !!period : link.type === 'trip' ? !!reg && reg.status !== 'Cancelada' : !!order && !['Estornado', 'Rejeitado', 'Cancelado'].includes(order.status);
  return { area: AREA[link.type], code: link.code || '', alive };
}

/* Cancelar o parcelamento devolve o item: estoque, vaga ou associação voltam como eram. */
export function detach(state, link) {
  if (!linkStatus(state, link)?.alive) return;
  const { ev, order, reg, member } = find(state, link);
  if (link.type === 'shop') { commitShopOrder(state, order, -1); order.status = 'Estornado'; order.reason = 'Cancelado pela diretoria'; orderLog(state, order, order.reason); }
  if (link.type === 'event') { commitOrder(ev, order, -1); order.status = 'Estornado'; order.reason = 'Cancelado pela diretoria'; }
  if (link.type === 'trip') { reg.status = 'Cancelada'; logReg(reg, 'Inscrição cancelada pela diretoria', buyer(state)); }
  if (link.type === 'member') {
    for (const [k, v] of Object.entries(link.before)) { if (v === null) delete member[k]; else member[k] = v; }
    member.memberships = member.memberships.filter(p => p.id !== link.membershipId);
    logMember(member, 'Associação cancelada pela diretoria', buyer(state));
  }
}

/* Reativar o parcelamento retira o item de novo. Associação é ativada outra vez no mesmo plano. */
export function reattach(state, link, total) {
  if (!link?.type || linkStatus(state, link).alive) return link;
  const { ev, order, reg, member } = find(state, link);
  if (link.type === 'shop' && order) { commitShopOrder(state, order, 1); order.status = 'Aprovado'; order.reason = ''; orderLog(state, order, 'Venda reativada pela diretoria'); return link; }
  if (link.type === 'event' && order) { commitOrder(ev, order, 1); order.status = 'Aprovado'; order.reason = ''; return link; }
  if (link.type === 'trip' && reg) { reg.status = 'Confirmada'; logReg(reg, 'Inscrição reativada pela diretoria', buyer(state)); return link; }
  if (link.type === 'member' && member) {
    const plan = state.plans.find(p => p.id === link.planId), issue = membershipPlanIssue(state, member, plan);
    if (issue) throw new Error(issue);
    const before = Object.fromEntries(MEMBER_FIELDS.map(k => [k, member[k] ?? null]));
    activateMembership(state, member, plan, { startIso: todayIso(), by: buyer(state) });
    member.memberships[0].amount = money(total); member.paid = true; member.payMethod = 'Pix';
    return { ...link, before, membershipId: member.memberships[0].id };
  }
  throw new Error('O item original não existe mais na área de origem.');
}
