// Junta os comprovantes que já existem no sistema (parcelas, links Pix, pedidos, reembolsos e lançamentos)
// e aplica sobre eles as mesmas regras das outras telas.
import { commitLocal } from './local-commit.js';
import { txDate, txKind, undoTx } from './members-core.js';
import { commitOrder } from './events-core.js';
import { commitShopOrder } from './shop-core.js';

export const personKey = name => String(name || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

const chargeStatus = (target, paid) => paid ? 'Aprovado' : target.proofReview?.status || (target.proof || target.status === 'Em análise' ? 'Em análise' : 'Sem comprovante');

export function collectProofs(state) {
  const items = [];
  const add = item => items.push({ proof: '', date: '', phone: '', ...item });
  const eventOrders = (state.events || []).filter(ev => !ev.cancelled).flatMap(ev => (ev.orders || []).map(o => ({ ev, o })));
  const shopOrders = (state.orders || []).map(o => ({ ev: null, o }));
  for (const { ev, o } of [...eventOrders, ...shopOrders]) {
    if (!['Pendente', 'Aprovado'].includes(o.status)) continue;
    const base = ev ? 'ev:' + ev.id + ':' + o.id : 'shop:' + o.id;
    const source = ev ? ev.name : 'Lojinha';
    const person = o.buyer || o.customer || 'Sem nome';
    const common = { person, phone: o.phone || o.whatsapp || '', area: ev ? 'Eventos' : 'Lojinha', ev, o, date: o.date || o.createdAt || '' };
    if (o.installments?.length) {
      for (const inst of o.installments) {
        const proof = inst.proof || (inst.n === 1 ? o.proof || '' : '');
        add({ ...common, key: base + ':p' + inst.n, kind: 'installment', inst, target: inst, origin: base + ':p' + inst.n, proof, amount: Number(inst.amount || 0),
          title: `${source} #${o.code} • Parcela ${inst.n}/${o.installments.length}`, date: inst.paidAt || inst.due || common.date,
          status: chargeStatus({ ...inst, proof }, inst.status === 'Pago') });
      }
    } else {
      const amount = Number(o.total || 0);
      if (!(amount > 0)) continue;
      add({ ...common, key: base, kind: 'order', target: o, origin: base, proof: o.proof || '', amount, title: `${source} #${o.code}`, status: chargeStatus(o, o.status === 'Aprovado') });
    }
  }
  for (const lk of state.paymentLinks || []) {
    if (!['Pendente', 'Em análise', 'Pago'].includes(lk.status)) continue;
    add({ key: 'link:' + lk.code, kind: 'link', lk, target: lk, origin: 'link:' + lk.code, person: lk.payerName || 'Link ainda sem pagador', phone: lk.payerWhatsapp || '', area: 'Links Pix',
      title: lk.title, proof: lk.proof || '', amount: Number(lk.amount || 0), date: lk.paidAt || lk.due || '', status: chargeStatus(lk, lk.status === 'Pago') });
  }
  for (const r of state.reimbursements || []) {
    if (!r.attachment) continue;
    add({ key: 'refund:' + r.id, kind: 'refund', person: r.requester || 'Sem nome', area: 'Reembolsos', title: r.desc || 'Reembolso', proof: r.attachment, amount: Number(r.amount || 0), date: r.date || '',
      status: r.status === 'Pago' ? 'Aprovado' : r.status === 'Recusado' ? 'Recusado' : 'Em análise' });
  }
  const origins = new Set(items.map(i => i.origin).filter(Boolean));
  for (const t of state.transactions || []) {
    if (!t.attachment || origins.has(t.origin) || String(t.origin || '').startsWith('reembolso:')) continue;
    add({ key: 'tx:' + t.id, kind: 'ledger', person: t.receiptReview?.payer || 'Lançamentos sem nome', area: 'Extrato', title: t.desc || 'Lançamento', proof: t.attachment, amount: Math.abs(Number(t.amount || 0)), date: txDate(t), status: 'Aprovado' });
  }
  return items.filter(i => i.proof || i.status !== 'Aprovado');
}

export function groupByPerson(items) {
  const folders = new Map();
  for (const item of items) {
    const key = personKey(item.person);
    if (!folders.has(key)) folders.set(key, { key, name: item.person.trim(), items: [] });
    const folder = folders.get(key);
    folder.items.push(item);
    if (folder.name === folder.name.toLowerCase()) folder.name = item.person.trim();
  }
  return [...folders.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

const canDecide = item => ['installment', 'order', 'link'].includes(item.kind) && item.status !== 'Aprovado';
export const actionsFor = item => ({
  approve: canDecide(item),
  reject: canDecide(item) && !!item.proof && item.status !== 'Recusado',
  pending: canDecide(item) && !!item.proof && item.status !== 'Pendente',
  review: canDecide(item) && !!item.proof && ['Pendente', 'Recusado'].includes(item.status),
  replace: ['installment', 'order', 'link'].includes(item.kind),
  // Só desfaz o que não reservou estoque nem emitiu ingresso; o resto se estorna pelo pedido.
  undo: item.status === 'Aprovado' && (item.kind === 'link' || item.kind === 'installment' && item.inst.n > 1)
});

function mark(state, item, status, reason = '') {
  item.target.proofReview = status ? { status, reason, by: state.user?.name || 'Diretoria', at: new Date().toISOString() } : null;
  if (item.kind !== 'order') item.target.status = status ? 'Pendente' : 'Em análise';
}

export function setReview(state, persist, item, status, reason = '') {
  if (!canDecide(item)) throw Error('Essa cobrança já foi aprovada ou não aceita essa mudança.');
  commitLocal(state, persist, () => mark(state, item, status, reason));
}

export function replaceProof(state, persist, item, proof) {
  if (!actionsFor(item).replace) throw Error('Troque o comprovante na tela de origem.');
  if (!/^data:(image\/(png|jpe?g|webp|gif)|application\/pdf);base64,/i.test(proof)) throw Error('Escolha uma imagem ou PDF.');
  const used = (state.transactions || []).some(t => t.attachment === proof && t.origin !== item.origin)
    || collectProofs(state).some(other => other.key !== item.key && other.proof === proof && !(other.o && other.o === item.o));
  if (used) throw Error('Esse comprovante já está em outra cobrança.');
  commitLocal(state, persist, () => {
    item.target.proof = proof;
    if (item.kind === 'installment' && item.inst.n === 1) item.o.proof = proof;
    if (item.status === 'Aprovado') {
      const tx = (state.transactions || []).find(t => t.origin === item.origin);
      if (tx) tx.attachment = proof;
    } else mark(state, item, null);
  });
}

// Dados para a conferência de recebimento e o que muda no pedido quando ela é confirmada.
export function approval(state, item) {
  const { ev, o, inst, lk } = item;
  const category = ev ? 'Eventos' : o ? 'Vendas Lojinha' : lk.category || 'Outras receitas';
  const info = { origin: item.origin, payer: item.person, amount: item.amount, proof: item.proof, desc: item.title + ' — ' + item.person, category };
  const apply = proof => {
    if (lk) {
      if (!['Pendente', 'Em análise'].includes(lk.status)) throw Error('Cobrança indisponível ou já liquidada.');
    } else {
      if (ev?.cancelled || !['Pendente', 'Aprovado'].includes(o.status) || inst?.status === 'Pago') throw Error('Cobrança indisponível ou já liquidada.');
      if (!inst && o.status !== 'Pendente') throw Error('Pedido já processado.');
      if (inst && o.status === 'Pendente' && inst.n !== 1) throw Error('Confirme a entrada antes das demais parcelas.');
      if (o.status === 'Pendente') {
        if (ev) commitOrder(ev, o); else commitShopOrder(state, o, 1);
        o.status = 'Aprovado';
        o.reason = '';
        o.awaitingCredit = false;
        o.proof ||= proof;
      }
    }
    item.target.proof = proof;
    item.target.proofReview = null;
    if (item.kind !== 'order') {
      item.target.status = 'Pago';
      item.target.paidAt = new Date().toISOString();
    }
  };
  return { info, apply };
}

export function undoApproval(state, persist, item) {
  if (!actionsFor(item).undo) throw Error('Faça o estorno pela tela do pedido.');
  commitLocal(state, persist, () => {
    const tx = (state.transactions || []).find(t => t.origin === item.origin);
    if (tx) {
      if (txKind(tx) !== 'in') throw Error('Lançamento inesperado. Confira o extrato.');
      if (state.finClosings?.[txDate(tx).slice(0, 7)]) throw Error('O mês desse recebimento já foi fechado. Faça um estorno no Extrato.');
      // Lançamento que veio do extrato do banco continua lá; só perde o vínculo com a cobrança.
      if (tx.previousOrigin !== undefined) {
        tx.origin = tx.previousOrigin;
        delete tx.previousOrigin;
        delete tx.receiptReview;
      } else {
        undoTx(state, tx);
        state.transactions = state.transactions.filter(t => t !== tx);
      }
    }
    item.target.paidAt = '';
    mark(state, item, 'Pendente', 'Aprovação desfeita');
  });
}
