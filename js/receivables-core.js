/* Cobranças em aberto de todas as origens, numa lista só, com baixa total ou parcial.
   Nada é copiado: cada cobrança aponta para o registro original (pedido, inscrição, link, sócio ou combo). */
import { uid, todayIso, parseDate, fmtDate } from './ui.js';
import { fmtBRL } from './store.js';
import { addMonths, activateMembership, planPrice } from './members-core.js';
import { commitOrder } from './events-core.js';
import { commitShopOrder } from './shop-core.js';
import { regPaid, addPayment } from './trips-core.js';
import { saveCostAllocation, costTargets } from './finance-costs.js';
import { installmentLink, paymentLinkUrl } from './sales-extras.js';
import { sameProof } from './proofs.js';

export const toCents = v => Math.round(Number(v || 0) * 100);
const money = c => c / 100;
const partialCents = t => (t?.partials || []).reduce((s, p) => s + toCents(p.amount), 0);
const validDate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !!parseDate(v);
const day = v => String(v || '').slice(0, 10);

function statusOf(c, today) {
  if (c.paid) return 'Pago';
  const review = c.review?.status;
  if (review === 'Recusado') return 'Recusado';
  if (review !== 'Pendente' && (c.proof || c.flagged)) return 'Em análise';
  return validDate(c.due) && c.due < today ? 'Atrasado' : 'A vencer';
}

/* Junta os dados comuns e as ações de cada tipo de cobrança. */
function charge(today, spec) {
  const t = spec.existing || {};
  const c = { phone: '', turma: '', code: '', link: '', n: 1, total: 1, extra: false, estimated: false, paidAt: '', flagged: false, ...spec };
  c.review = t.proofReview || null;
  c.reason = c.review?.reason || '';
  c.remindedAt = t.lastRemindedAt || '';
  c.remindedBy = t.remindedBy || '';
  c.history = t.partials || [];
  c.comboId = c.ignoreCombo ? '' : t.comboId || '';
  c.status = statusOf(c, today);
  c.title = c.total > 1 ? `${c.item} • Parcela ${c.n}/${c.total}` : c.item;
  return c;
}

/* Pedido da Lojinha ou de Evento (parcelado ou de uma vez). */
function orderCharges(state, today, ev, o) {
  if (!['Pendente', 'Aprovado'].includes(o.status)) return [];
  const source = ev ? 'Eventos' : 'Lojinha';
  const item = ev ? ev.name : 'Lojinha #' + o.code;
  const common = { source, item, payer: o.buyer || o.customer || 'Cliente', phone: o.whatsapp || o.phone || '', turma: o.turma || '', code: o.code, category: ev ? 'Eventos' : 'Vendas Lojinha', ev, o,
    setPhone: v => { if (ev) o.phone = v; else o.whatsapp = v; } };
  const commit = () => {
    if (o.status !== 'Pendente') return;
    if (ev) commitOrder(ev, o); else commitShopOrder(state, o, 1);
    o.status = 'Aprovado'; o.reason = ''; o.awaitingCredit = false;
  };
  const open = () => !ev?.cancelled && ['Pendente', 'Aprovado'].includes(o.status);
  if (o.installments?.length) return o.installments.map(inst => {
    const full = toCents(inst.amount), paid = inst.status === 'Pago', left = Math.max(0, full - partialCents(inst));
    const base = (ev ? `ev:${ev.id}:${o.id}` : `shop:${o.id}`) + ':p' + inst.n;
    return charge(today, { ...common, kind: ev ? 'event_inst' : 'shop_inst', key: ev ? `${ev.id}.${o.id}.${inst.n}` : `shop.${o.id}.${inst.n}`, origin: base, inst, existing: inst, target: () => inst,
      n: inst.n, total: o.installments.length, due: inst.due || '', paid, full: money(full), amount: money(paid ? full : left), paidAt: inst.paidAt || '',
      proof: inst.proof || (inst.n === 1 ? o.proof || '' : ''), flagged: inst.status === 'Em análise',
      link: ev ? installmentLink(ev, o, inst.n) : '',
      attach: proof => { inst.proof = proof; inst.proofReview = null; if (inst.status !== 'Pago') inst.status = 'Em análise'; if (inst.n === 1) o.proof = proof; },
      refuse: review => { inst.proofReview = review; inst.status = 'Pendente'; },
      guard: () => {
        if (!open() || inst.status === 'Pago') throw Error('Cobrança indisponível ou já liquidada.');
        if (o.status === 'Pendente' && inst.n !== 1) throw Error('Confirme a entrada antes das demais parcelas.');
      },
      settle: (value, proof, info) => {
        (inst.partials ||= []).push({ amount: value, proof: proof || '', txId: info.txId || '', at: info.at });
        inst.proofReview = null;
        if (partialCents(inst) >= full) {
          commit();
          inst.status = 'Pago'; inst.paidAt = info.at; inst.proof = proof || inst.proof || '';
          if (inst.n === 1) o.proof ||= inst.proof;
        } else { inst.status = 'Pendente'; inst.proof = ''; if (inst.n === 1) o.proof = ''; }
      } });
  });
  const full = toCents(o.total);
  if (full <= 0 || /cortesia/i.test(String(o.payment || '') + String(o.channel || ''))) return [];
  if (o.status === 'Aprovado' && !o.paidAt && !o.proof && !o.partials?.length) return [];
  const paid = o.status === 'Aprovado' && partialCents(o) === 0 ? true : partialCents(o) >= full;
  return [charge(today, { ...common, kind: ev ? 'event_order' : 'shop_order', key: ev ? `${ev.id}.${o.id}` : `shop.${o.id}`, origin: ev ? `ev:${ev.id}:${o.id}` : `shop:${o.id}`, existing: o, target: () => o,
    due: o.due || day(o.createdAt), paid, full: money(full), amount: money(paid ? full : full - partialCents(o)), paidAt: o.paidAt || '', proof: o.proof || '',
    attach: proof => { o.proof = proof; o.proofReview = null; },
    refuse: review => { o.proofReview = review; },
    guard: () => { if (!open() || paid) throw Error('Cobrança indisponível ou já liquidada.'); },
    settle: (value, proof, info) => {
      (o.partials ||= []).push({ amount: value, proof: proof || '', txId: info.txId || '', at: info.at });
      o.proofReview = null;
      if (partialCents(o) >= full) { commit(); o.paidAt = info.at; o.proof = proof || o.proof || ''; } else o.proof = '';
    } })];
}

function linkCharge(today, lk) {
  const full = toCents(lk.amount), paid = lk.status === 'Pago';
  return charge(today, { kind: 'pay_link', source: 'Links Pix', key: `link.${lk.id}`, origin: 'link:' + lk.code, lk, existing: lk, target: () => lk, item: lk.title, category: lk.category || 'Outras receitas',
    payer: lk.payerName || 'Sem pagador definido', phone: lk.payerWhatsapp || '', code: lk.code, due: lk.due || '', paid, full: money(full), amount: money(paid ? full : full - partialCents(lk)), paidAt: lk.paidAt || '',
    proof: lk.proof || '', flagged: lk.status === 'Em análise', link: paymentLinkUrl(lk.code),
    setPhone: v => { lk.payerWhatsapp = v; },
    attach: proof => { lk.proof = proof; lk.proofReview = null; if (lk.status !== 'Pago') lk.status = 'Em análise'; },
    refuse: review => { lk.proofReview = review; lk.status = 'Pendente'; },
    guard: () => { if (!['Pendente', 'Em análise'].includes(lk.status)) throw Error('Cobrança indisponível ou já liquidada.'); },
    settle: (value, proof, info) => {
      (lk.partials ||= []).push({ amount: value, proof: proof || '', txId: info.txId || '', at: info.at });
      lk.proofReview = null;
      if (partialCents(lk) >= full) { lk.status = 'Pago'; lk.paidAt = info.at; lk.proof = proof || lk.proof || ''; } else { lk.status = 'Pendente'; lk.proof = ''; }
    } });
}

/* Inscrição de viagem: o valor é dividido nas parcelas e os pagamentos já feitos quitam na ordem.
   O sistema não guarda cronograma: o vencimento é estimado mês a mês a partir da inscrição, até alguém ajustar. */
function tripCharges(today, trip, r) {
  if (['Cancelada', 'Lista de espera'].includes(r.status)) return [];
  const out = [];
  const common = { source: 'Viagens', category: 'Viagens', payer: r.name || 'Inscrito', phone: r.whatsapp || r.phone || '', turma: r.turma || '', code: r.code, trip, reg: r, setPhone: v => { r.whatsapp = v; } };
  const slot = key => ((r.charges ||= {})[key] ||= {});
  const actions = (key, paid) => ({
    existing: r.charges?.[key], target: () => slot(key),
    attach: proof => { const t = slot(key); t.proof = proof; t.proofReview = null; },
    refuse: review => { slot(key).proofReview = review; }
  });
  const full = toCents(r.amount), total = Math.max(1, Math.floor(Number(r.installments) || 1)), base = Math.floor(full / total), paidSum = toCents(regPaid(r));
  /* O abatimento da restituição sai das últimas parcelas. */
  const parts = Array.from({ length: total }, (_, i) => i < total - 1 ? base : full - base * (total - 1));
  for (let i = total - 1, left = toCents(r.restitution?.abatimentoApplied || 0); i >= 0 && left > 0; i--) { const cut = Math.min(left, parts[i]); parts[i] -= cut; left -= cut; }
  if (full > 0) for (let n = 1; n <= total; n++) {
    const amount = parts[n - 1], before = parts.slice(0, n - 1).reduce((s, v) => s + v, 0);
    if (amount <= 0) continue;
    const inParcel = Math.max(0, Math.min(amount, paidSum - before)), paid = inParcel >= amount;
    let acc = 0, paidAt = '';
    if (paid) for (const p of r.payments || []) { acc += toCents(p.amount); if (acc >= before + amount) { paidAt = p.date || ''; break; } }
    const saved = r.charges?.[n];
    const a = actions(n, paid);
    out.push(charge(today, { ...common, ...a, kind: 'trip', key: `trip.${trip.id}.${r.id}.${n}`, origin: `trip:${trip.id}:${r.id}:p${n}`, item: trip.name, n, total,
      due: saved?.due || addMonths(day(r.createdAt) || today, n - 1), estimated: !saved?.due, paid, full: money(amount), amount: money(paid ? amount : amount - inParcel), paidAt, proof: saved?.proof || '',
      guard: () => { if (['Cancelada', 'Lista de espera'].includes(r.status) || paid) throw Error('Cobrança indisponível ou já liquidada.'); },
      settle: (value, proof, info) => {
        addPayment(r, { amount: value, method: 'Pix', date: info.date, note: 'Baixa em A receber' });
        const t = slot(n); t.proofReview = null;
        t.proof = toCents(value) >= amount - inParcel ? proof || t.proof || '' : '';
        (t.partials ||= []).push({ amount: value, proof: proof || '', txId: info.txId || '', at: info.at });
      } }));
  }
  const extra = toCents(r.busExtraAmount);
  if (extra > 0 && ['Pendente', 'Pago'].includes(r.busExtraStatus)) {
    const saved = r.charges?.extra, paid = r.busExtraStatus === 'Pago';
    out.push(charge(today, { ...common, ...actions('extra', paid), kind: 'trip_extra', extra: true, key: `trip.${trip.id}.${r.id}.extra`, origin: `trip:${trip.id}:${r.id}:extra`, item: 'taxa extra de ônibus — ' + trip.name,
      due: saved?.due || day(r.createdAt), paid, full: money(extra), amount: money(paid ? extra : extra - partialCents(saved)), paidAt: saved?.paidAt || '', proof: saved?.proof || '',
      guard: () => { if (r.busExtraStatus !== 'Pendente') throw Error('Cobrança indisponível ou já liquidada.'); },
      settle: (value, proof, info) => {
        const t = slot('extra'); (t.partials ||= []).push({ amount: value, proof: proof || '', txId: info.txId || '', at: info.at }); t.proofReview = null;
        if (partialCents(t) >= extra) { r.busExtraStatus = 'Pago'; t.paidAt = info.at; t.proof = proof || t.proof || ''; } else t.proof = '';
      } }));
  }
  return out;
}

/* Associação: sócio aguardando aprovação com plano pago, ou ciclo já quitado por aqui. */
function memberCharges(state, today, m) {
  const out = [];
  const plan = (state.plans || []).find(p => p.id === m.planId) || (state.plans || []).find(p => p.name === m.plan) || null;
  const price = planPrice(plan, day(m.requestedAt) || today);
  const waiting = /^(pendente|renova)/i.test(String(m.status || '')) && plan && toCents(price) > 0 && !m.paid;
  const open = waiting ? `${plan.id}:${m.validUntil || 'novo'}` : '';
  const keys = new Set(Object.keys(m.charges || {}).filter(k => m.charges[k].paidAt));
  if (open) keys.add(open);
  for (const key of keys) {
    const saved = m.charges?.[key], paid = !!saved?.paidAt;
    const full = toCents(saved?.amount ?? price);
    const slot = () => { const t = ((m.charges ||= {})[key] ||= {}); t.amount ??= money(full); return t; };
    out.push(charge(today, { kind: 'member', source: 'Associação', category: 'Sócios', key: `socio.${m.id}.${key}`, origin: `socio:${m.id}:${key}`, member: m, existing: saved, target: slot,
      item: 'Associação ' + (saved?.plan || plan?.name || ''), payer: m.name, phone: m.phone || m.whatsapp || '', turma: m.turma || '', due: saved?.due || day(m.requestedAt || m.createdAt) || today,
      paid, full: money(full), amount: money(paid ? full : full - partialCents(saved)), paidAt: saved?.paidAt || '', proof: saved?.proof || '',
      setPhone: v => { m.phone = v; },
      attach: proof => { const t = slot(); t.proof = proof; t.proofReview = null; },
      refuse: review => { slot().proofReview = review; },
      guard: () => { if (paid) throw Error('Essa associação já foi paga.'); },
      settle: (value, proof, info) => {
        const t = slot(); (t.partials ||= []).push({ amount: value, proof: proof || '', txId: info.txId || '', at: info.at }); t.proofReview = null;
        if (partialCents(t) >= full) { t.paidAt = info.at; t.plan = plan?.name || ''; t.proof = proof || t.proof || ''; m.paid = true; if (plan) activateMembership(state, m, plan, { by: state.user?.name || 'Diretoria' }); } else t.proof = '';
      } }));
  }
  return out;
}

function comboCharges(state, today, combo, resolve) {
  return combo.installments.map(inst => {
    const full = toCents(inst.amount), paid = inst.status === 'Pago';
    return charge(today, { kind: 'combo', source: 'Combos', category: 'Outras receitas', key: `combo.${combo.id}.${inst.n}`, origin: `combo:${combo.id}:p${inst.n}`, combo, inst, existing: inst, target: () => inst,
      item: combo.items.map(i => i.label).join(' + '), payer: combo.payer, phone: combo.phone || '', turma: combo.turma || '', n: inst.n, total: combo.installments.length, due: inst.due,
      paid, full: money(full), amount: money(paid ? full : full - partialCents(inst)), paidAt: inst.paidAt || '', proof: inst.proof || '', ignoreCombo: true,
      setPhone: v => { combo.phone = v; },
      attach: proof => { inst.proof = proof; inst.proofReview = null; },
      refuse: review => { inst.proofReview = review; },
      guard: () => {
        if (paid) throw Error('Cobrança indisponível ou já liquidada.');
        for (const line of combo.items) if (line.ref && !resolve(line.ref)) throw Error('Um item do parcelamento não existe mais: ' + line.label + '.');
      },
      settle: (value, proof, info) => {
        (inst.partials ||= []).push({ amount: value, proof: proof || '', txId: info.txId || '', at: info.at });
        inst.proofReview = null;
        if (partialCents(inst) >= full) { inst.status = 'Pago'; inst.paidAt = info.at; inst.proof = proof || inst.proof || ''; } else inst.proof = '';
        applyComboShares(state, combo, value, proof, info, resolve);
      } });
  });
}

/* Divide o valor recebido entre os itens, na proporção de cada um, e baixa o item de origem. */
function applyComboShares(state, combo, value, proof, info, resolve) {
  const total = combo.items.reduce((s, i) => s + toCents(i.amount), 0);
  const paidAll = combo.installments.reduce((s, i) => s + partialCents(i), 0);
  const shares = combo.items.map(i => Math.max(0, Math.round(toCents(i.amount) * paidAll / total) - toCents(i.applied)));
  let diff = toCents(value) - shares.reduce((a, b) => a + b, 0);
  for (let i = 0; diff !== 0 && i < shares.length * 4; i++) {
    const k = i % shares.length, step = diff > 0 ? 1 : -1;
    if (shares[k] + step >= 0) { shares[k] += step; diff -= step; }
  }
  const centers = {}, targets = [];
  combo.items.forEach((line, i) => {
    if (!shares[i]) return;
    line.applied = money(toCents(line.applied) + shares[i]);
    centers[line.center || 'Geral'] = (centers[line.center || 'Geral'] || 0) + shares[i];
    if (line.costKey) targets.push({ target: line.costKey, cents: shares[i] });
    const linked = line.ref && resolve(line.ref);
    if (linked && !linked.paid) {
      const part = money(Math.min(shares[i], toCents(linked.amount)));
      linked.guard();
      linked.settle(part, proof, { ...info, txId: info.txId });
    }
  });
  const tx = (state.transactions || []).find(t => t.id === info.txId);
  if (!tx) return;
  tx.centerSplit = Object.entries(centers).map(([center, c]) => ({ center, cents: c }));
  const known = new Set(costTargets(state).map(t => t.key)), byKey = new Map();
  for (const p of targets) if (known.has(p.target)) byKey.set(p.target, (byKey.get(p.target) || 0) + p.cents);
  if (byKey.size) saveCostAllocation(state, tx.id, [...byKey].map(([target, c]) => ({ target, amount: money(c) })));
}

/* Todas as cobranças, inclusive as que foram reunidas num combo (campo comboId). */
export function allCharges(state, today = todayIso()) {
  const out = [];
  for (const ev of state.events || []) { if (ev.cancelled) continue; for (const o of ev.orders || []) out.push(...orderCharges(state, today, ev, o)); }
  for (const o of state.orders || []) out.push(...orderCharges(state, today, null, o));
  for (const lk of state.paymentLinks || []) if (['Pendente', 'Em análise', 'Pago'].includes(lk.status)) out.push(linkCharge(today, lk));
  for (const trip of state.trips || []) { if (trip.cancelled) continue; for (const r of trip.registrations || []) out.push(...tripCharges(today, trip, r)); }
  for (const m of state.members || []) out.push(...memberCharges(state, today, m));
  return out;
}

const findCharge = (state, key) => allCharges(state).find(c => c.key === key);

export function collectReceivables(state, today = todayIso()) {
  const combos = (state.combos || []).filter(c => !c.cancelled);
  const active = new Set(combos.map(c => c.id));
  const own = allCharges(state, today).filter(c => c.paid || !active.has(c.comboId));
  return [...own, ...combos.flatMap(c => comboCharges(state, today, c, ref => findCharge(state, ref)))];
}

export const findReceivable = (state, key) => collectReceivables(state).find(c => c.key === key);

/* Dados para a conferência de recebimento e o que muda quando ela é confirmada. */
export function receiptFor(state, c) {
  const reviewed = o => (state.transactions || []).filter(t => t.receiptReview && (t.receiptReview.origin === o || String(t.receiptReview.origin).startsWith(o + '~'))).length;
  const count = reviewed(c.origin);
  const info = { origin: count ? `${c.origin}~${count + 1}` : c.origin, payer: c.payer, amount: c.amount, proof: c.proof, desc: c.title + ' — ' + c.payer, category: c.category, partial: true };
  const apply = (proof, paid = c.amount, tx = null, data = {}) => {
    const now = findReceivable(state, c.key);
    if (!now) throw Error('Cobrança indisponível.');
    now.guard();
    now.settle(paid, proof, { txId: tx?.id || '', at: new Date().toISOString(), date: data.date || todayIso() });
  };
  return { info, apply };
}

export function refuseCharge(state, c, reason) {
  c.refuse({ status: 'Recusado', reason, by: state.user?.name || 'Diretoria', at: new Date().toISOString() });
}

export function attachToCharge(state, c, proof) {
  const used = (state.transactions || []).some(t => sameProof(t.attachment, proof))
    || collectReceivables(state).some(o => o.key !== c.key && sameProof(o.proof, proof) && !(o.o && o.o === c.o));
  if (used) throw Error('Esse comprovante já está em outra cobrança.');
  c.attach(proof);
}

export function normalizePhone(value) {
  const d = String(value || '').replace(/\D/g, '').replace(/^0+/, '');
  if (d.length === 10 || d.length === 11) return '55' + d;
  return (d.length === 12 || d.length === 13) && d.startsWith('55') ? d : '';
}

export function reminderMessage(c, pixKey) {
  const name = String(c.payer || '').trim().split(/\s+/)[0] || '';
  const value = fmtBRL(c.amount), parcel = `${c.n}/${c.total}`, link = c.link ? ` (ou pelo link ${c.link} )` : '';
  if (c.status === 'Recusado') return `Oi ${name}! Sobre a parcela ${parcel} (${c.item}, ${value}): precisamos ajustar o comprovante (${c.reason || 'conferir os dados'}). Consegue reenviar por aqui para eu aprovar sua baixa?`;
  if (c.extra) return `Oi ${name}! Tudo bem? Ficou pendente o acerto de ${c.item} no valor de ${value}. Chave Pix: ${pixKey}${link}. Me manda o comprovante assim que fizer!`;
  if (c.status === 'Atrasado') return `Oi ${name}! Tudo bem? Consta em aberto a parcela ${parcel} (${c.item}) da Atlética Metralha no valor de ${value} (venceu em ${fmtDate(c.due)}). Consegue regularizar hoje pelo Pix ${pixKey}${link}? Assim que mandar o comprovante eu já dou baixa aqui!`;
  return `Oi ${name}! Tudo bem? Passando para lembrar da parcela ${parcel} (${c.item}) da Atlética Metralha no valor de ${value}, com vencimento em ${fmtDate(c.due)}. Chave Pix: ${pixKey}${link}. Assim que fizer, pode me mandar o comprovante por aqui!`;
}

export function markReminded(state, c) {
  const t = c.target();
  t.lastRemindedAt = new Date().toISOString();
  t.remindedBy = state.user?.name || 'Diretoria';
}

/* ---------- Parcelamento único (combo) ---------- */
export function createCombo(state, { payer, phone = '', items, installments, firstDue }) {
  const name = String(payer || '').trim();
  const count = Math.floor(Number(installments));
  if (!name) throw Error('Informe o pagador.');
  if (!items.length) throw Error('Inclua ao menos um item.');
  if (!(count >= 1 && count <= 24)) throw Error('Use de 1 a 24 parcelas.');
  if (!validDate(firstDue)) throw Error('Informe o primeiro vencimento.');
  const refs = new Set();
  const lines = items.map(i => {
    const linked = i.ref ? findReceivable(state, i.ref) : null;
    if (i.ref && (!linked || linked.paid || refs.has(i.ref))) throw Error('Item indisponível: ' + i.label + '.');
    refs.add(i.ref);
    const amount = linked ? linked.amount : Number(i.amount);
    if (!(toCents(amount) > 0) || !String(i.label || '').trim()) throw Error('Todo item precisa de descrição e valor.');
    const costKey = linked?.trip ? 'trip:' + linked.trip.id : linked?.ev ? 'event:' + linked.ev.id : '';
    return { label: String(i.label).trim(), type: i.type || linked?.source || 'Outro', center: i.center || 'Geral', amount: money(toCents(amount)), applied: 0, ref: i.ref || '', costKey };
  });
  const total = lines.reduce((s, i) => s + toCents(i.amount), 0), base = Math.floor(total / count);
  if (base < 1) throw Error('Valor pequeno demais para tantas parcelas.');
  const combo = { id: uid('cb'), payer: name, phone, items: lines, createdAt: new Date().toISOString(), by: state.user?.name || 'Diretoria',
    installments: Array.from({ length: count }, (_, k) => ({ n: k + 1, amount: money(k < count - 1 ? base : total - base * (count - 1)), due: addMonths(firstDue, k), status: 'Pendente' })) };
  for (const line of lines) if (line.ref) findReceivable(state, line.ref).target().comboId = combo.id;
  (state.combos ||= []).unshift(combo);
  return combo;
}

export function cancelCombo(state, comboId) {
  const combo = (state.combos || []).find(c => c.id === comboId);
  if (!combo) throw Error('Parcelamento não encontrado.');
  if (combo.installments.some(i => i.status === 'Pago' || i.partials?.length)) throw Error('Esse parcelamento já recebeu pagamento.');
  for (const c of allCharges(state)) if (c.comboId === comboId) delete c.target().comboId;
  state.combos = state.combos.filter(c => c !== combo);
}
