import test from 'node:test';
import assert from 'node:assert/strict';
import { merge, perigoso, aplicarNoLugar } from './js/merge.js';

const base = { accounts: [{ id: 'a', balance: 100 }], orders: [{ id: 'o1', status: 'Pendente', total: 40 }], products: [{ id: 'p', stock: 10, stockByOption: { P: 6, M: 4 }, price: 40 }], transactions: [], tags: ['x'] };
const clone = () => structuredClone(base);

test('duas vendas em dois celulares ficam as duas, com saldo e estoque somados', () => {
  const a = clone(), b = clone();
  a.orders.unshift({ id: 'oa', total: 40 }); a.accounts[0].balance = 140; a.products[0].stock = 9; a.products[0].stockByOption.P = 5; a.transactions.unshift({ id: 't1', amount: 40 });
  b.orders.unshift({ id: 'ob', total: 25 }); b.accounts[0].balance = 125; b.products[0].stock = 8; b.products[0].stockByOption.P = 4; b.transactions.unshift({ id: 't2', amount: 25 });
  const conflicts = [], r = merge(base, a, b, '', conflicts);
  assert.deepEqual(r.orders.map(o => o.id).sort(), ['o1', 'oa', 'ob']);
  assert.equal(r.accounts[0].balance, 165);
  assert.equal(r.products[0].stock, 7);
  assert.equal(r.products[0].stockByOption.P, 3);
  assert.equal(r.transactions.length, 2);
  assert.deepEqual(conflicts, []);
});
test('campos diferentes do mesmo pedido são mantidos', () => {
  const a = clone(), b = clone(); a.orders[0].status = 'Aprovado'; b.orders[0].note = 'retirar sábado';
  assert.deepEqual(merge(base, a, b).orders[0], { id: 'o1', status: 'Aprovado', total: 40, note: 'retirar sábado' });
});
test('mesmo campo dos dois lados: fica o da nuvem e é avisado', () => {
  const a = clone(), b = clone(); a.products[0].price = 45; b.products[0].price = 50;
  const c = [], r = merge(base, a, b, '', c);
  assert.equal(r.products[0].price, 50); assert.equal(c.length, 1);
});
test('apagado de um lado some; apagado mas editado do outro continua', () => {
  const a = clone(), b = clone(); a.orders = [];
  assert.equal(merge(base, a, b).orders.length, 0);
  b.orders[0].status = 'Aprovado';
  assert.equal(merge(base, a, b).orders.length, 1);
});
test('nada mudou aqui: fica a cópia da nuvem; nuvem igual: fica a minha', () => {
  const b = clone(); b.tags.push('y');
  assert.deepEqual(merge(base, clone(), b), b);
  assert.deepEqual(merge(base, b, clone()), b);
});

test('duas vendas do mesmo valor somam as duas', () => {
  const base = { accounts: [{ id: 'a', balance: 100 }], products: [{ id: 'p', stock: 10 }], transactions: [] };
  const um = { accounts: [{ id: 'a', balance: 110 }], products: [{ id: 'p', stock: 9 }], transactions: [{ id: 't1', origin: 'pdv:1', amount: 10 }] };
  const dois = { accounts: [{ id: 'a', balance: 110 }], products: [{ id: 'p', stock: 9 }], transactions: [{ id: 't2', origin: 'pdv:2', amount: 10 }] };
  const j = merge(base, um, dois);
  assert.equal(j.accounts[0].balance, 120); assert.equal(j.products[0].stock, 8); assert.equal(j.transactions.length, 2);
  assert.equal(perigoso(base, um, dois, j), false);
});

test('a mesma confirmação em dois aparelhos, ou lote estourado, não é gravada', () => {
  const base = { orders: [{ id: 'o', status: 'Pendente' }], transactions: [] };
  const um = { orders: [{ id: 'o', status: 'Aprovado' }], transactions: [{ id: 't1', origin: 'shop:o', amount: 50 }] };
  const dois = { orders: [{ id: 'o', status: 'Aprovado' }], transactions: [{ id: 't2', origin: 'shop:o', amount: 50 }] };
  assert.equal(perigoso(base, um, dois, merge(base, um, dois)), true);
  const lote = sold => ({ events: [{ id: 'e', lots: [{ id: 'l', qty: 10, sold }] }] });
  assert.equal(perigoso(lote(9), lote(10), lote(10), merge(lote(9), lote(10), lote(10))), true);
});

test('juntar no lugar mantém os objetos das telas abertas', () => {
  const state = { events: [{ id: 'e', tickets: [{ id: 'x', in: '' }] }] };
  const ev = state.events[0], t = ev.tickets[0];
  aplicarNoLugar(state, { events: [{ id: 'e', tickets: [{ id: 'x', in: '' }, { id: 'y', in: '1' }] }] });
  assert.equal(state.events[0], ev); assert.equal(ev.tickets[0], t); assert.equal(ev.tickets.length, 2);
});
