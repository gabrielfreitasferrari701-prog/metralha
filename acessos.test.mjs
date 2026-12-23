import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { modeloDe, limpar, accessFor, accessFromPerms, frase } from './js/acesso.js';
import { filtrar, mesclar } from './supabase/functions/painel/regras.js';

const base = () => ({
  _mig: { x: 1 }, user: { name: 'Admin', email: 'admin@x.com' }, sheetSync: { token: 'SEGREDO' }, audit: [{ id: 'au-0', text: 'antigo' }],
  personContacts: { ana: '65999990000' }, agenda: [], storeConfig: { sellerEmail: 'loja@x.com' },
  members: [{ id: 'm1', name: 'Ana', cpf: '111', phone: '65999', email: 'ana@x.com', turma: 'T1', notes: 'privado' }],
  accounts: [{ id: 'a1', name: 'Banco', balance: 1000, openingBalance: 5, active: true }],
  transactions: [{ id: 't1', origin: '', amount: 500, accountId: 'a1', kind: 'in' }, { id: 't2', origin: 'shop:o0', amount: 10, accountId: 'a1', kind: 'in' }],
  products: [{ id: 'p1', name: 'Caneca', price: 30, stock: 5 }],
  orders: [{ id: 'o1', buyer: 'Bia', status: 'Pendente', customer: { name: 'Bia', phone: '6588' }, installments: [{ n: 1, status: 'Pendente', amount: 10 }] }],
  events: [{ id: 'e1', name: 'Arraiá', orders: [] }, { id: 'e2', name: 'Doação', ownerRole: 'Filantropia', orders: [] }],
  trips: [{ id: 'v1', registrations: [{ id: 'r1', name: 'Caio', cpf: '222', rg: '9', emergencyPhone: '65' }] }]
});
const de = (funcoes, ajuste = p => p) => ({ nome: 'Pessoa', email: 'p@x.com', funcoes, perms: limpar(ajuste(modeloDe(funcoes))), gerir: funcoes.includes('presidencia') });
const copia = v => structuredClone(v);

test('cópia do servidor é igual à da tela', () => assert.equal(readFileSync('js/acesso.js', 'utf8'), readFileSync('supabase/functions/painel/acesso.js', 'utf8')));

test('lojinha não recebe financeiro, saldo, chave da planilha nem contatos indevidos', () => {
  const v = filtrar(base(), de(['lojinha']));
  assert.equal(v.accounts[0].balance, 0);
  assert.equal(v.accounts[0].openingBalance, undefined);
  assert.deepEqual(v.transactions.map(t => t.id), ['t2']);
  assert.deepEqual(v.sheetSync, {});
  assert.deepEqual(v.audit, []);
  assert.deepEqual(v.trips, []);
  assert.equal(v.members[0].notes, undefined);
  assert.equal(v.members[0].phone, '65999');     // a função tem "ver telefone e CPF"
  assert.equal(v.user.email, 'p@x.com');
});

test('sem a chave de contato nenhum telefone, CPF, e-mail ou RG sai', () => {
  const txt = JSON.stringify(filtrar(base(), de(['bateria'])));
  for (const s of ['111', '222', '65999', '6588', 'ana@x.com', 'SEGREDO']) assert.ok(!txt.includes(s), s);
});

test('devolver sem mudar nada não muda nada', () => {
  for (const f of ['lojinha', 'bateria', 'tesouraria', 'presidencia', 'filantropia', 'eventos', 'secretaria', 'marketing', 'esportes', 'vice']) {
    const e = base(), a = de([f]), r = mesclar(e, a, filtrar(e, a));
    assert.deepEqual(r.estado, e, f); assert.deepEqual(r.recusado, [], f);
  }
});

test('edita o que pode e preserva o que não recebeu', () => {
  const e = base(), a = de(['lojinha'], p => (p.chaves.contato = false, p));
  const d = filtrar(e, a);
  d.products[0].price = 35;
  d.orders[0].status = 'Entregue';
  const r = mesclar(e, a, d);
  assert.equal(r.estado.products[0].price, 35);
  assert.equal(r.estado.orders[0].status, 'Entregue');
  assert.equal(r.estado.orders[0].customer.phone, '6588');
  assert.equal(r.estado.members[0].cpf, '111');
  assert.equal(r.estado.accounts[0].balance, 1000);
});

test('não confirma pagamento nem apaga sem permissão, inclusive parcela', () => {
  const e = base(), a = de(['lojinha']), d = filtrar(e, a);
  d.orders[0].status = 'Aprovado'; d.orders[0].installments[0].status = 'Pago'; d.products = [];
  const r = mesclar(e, a, d);
  assert.equal(r.estado.orders[0].status, 'Pendente');
  assert.equal(r.estado.orders[0].installments[0].status, 'Pendente');
  assert.equal(r.estado.products.length, 1);
  assert.ok(r.recusado.includes('confirmar') && r.recusado.includes('products'));
});

test('venda de quem não vê o financeiro lança e soma no saldo real', () => {
  const e = base(), a = de(['lojinha']), d = filtrar(e, a);
  d.transactions.unshift({ id: 't3', origin: 'shop:o9', amount: 30, accountId: 'a1', kind: 'in' });
  d.accounts[0].balance = 999999;
  const r = mesclar(e, a, d);
  assert.equal(r.estado.accounts[0].balance, 1030);
  assert.equal(r.estado.transactions.length, 3);
});

test('lançamento inventado fora da área é recusado', () => {
  const e = base(), a = de(['lojinha']), d = filtrar(e, a);
  d.transactions.push({ id: 'x', origin: '', amount: 5000, accountId: 'a1', kind: 'in' }, { id: 'y', origin: 'shop:1', amount: -50, accountId: 'a1', kind: 'out' });
  const r = mesclar(e, a, d);
  assert.equal(r.estado.accounts[0].balance, 1000);
  assert.equal(r.estado.transactions.length, 2);
});

test('só consulta não grava; área escondida não pode ser sobrescrita', () => {
  const e = base(), a = de(['bateria']);
  const d = filtrar(e, a);
  d.events[0].name = 'Invadido'; d.members = [{ id: 'm1', name: 'Outro' }]; d.accounts = [];
  const r = mesclar(e, a, d);
  assert.equal(r.estado.events[0].name, 'Arraiá');
  assert.equal(r.estado.members[0].name, 'Ana');
  assert.equal(r.estado.accounts.length, 1);
});

test('mandar o pacote inteiro forjado não passa', () => {
  const e = base(), r = mesclar(e, de(['esportes']), { transactions: [], members: [], sheetSync: { token: 'meu' }, accounts: [], orders: [], rolePerms: {} });
  assert.equal(r.estado.transactions.length, 2);
  assert.equal(r.estado.members.length, 1);
  assert.equal(r.estado.orders.length, 1);
  assert.equal(r.estado.sheetSync.token, 'SEGREDO');
});

test('filantropia só vê os eventos dela', () => {
  assert.deepEqual(filtrar(base(), de(['filantropia'])).events.map(x => x.id), ['e2']);
});

test('limpar não aceita área, nível ou chave inventados', () => {
  const p = limpar({ areas: { financeiro: 9, hack: 2 }, chaves: { saldo: 'sim', admin: true }, abas: { lojinha: ['config', 'xx'] } });
  assert.equal(p.areas.financeiro, 0); assert.equal(p.areas.hack, undefined); assert.equal(p.chaves.saldo, false); assert.equal(p.chaves.admin, undefined);
  assert.deepEqual(p.abas, { lojinha: ['config'] });
});

test('rotas e saldo', () => {
  assert.ok(accessFor(['admin']).routes.includes('acessos'));
  assert.ok(!accessFor(['tesouraria']).routes.includes('financeiro'));
  const t = accessFromPerms(modeloDe(['lojinha']), ['lojinha']);
  assert.ok(t.routes.includes('lojinha') && !t.routes.includes('financeiro') && !t.routes.includes('acessos') && !t.finance);
  assert.ok(accessFromPerms(modeloDe(['presidencia']), ['presidencia']).routes.includes('acessos'));
  assert.match(frase(modeloDe(['lojinha'])), /cuida de Lojinha e Maquininha/);
});

test('recusa de pagamento ou lançamento não grava metade da operação', () => {
  const e = base(), a = de(['lojinha']), d = filtrar(e, a);
  d.orders[0].status = 'Aprovado'; d.products[0].stock = 4;
  d.transactions.unshift({ id: 't9', origin: 'shop:o1', amount: 30, accountId: 'a1', kind: 'in' });
  assert.deepEqual(mesclar(e, a, d).estado, e);
  const r = filtrar(e, a); r.orders[0].status = 'Estornado';
  assert.deepEqual(mesclar(e, a, r).estado, e);
});

test('editar o financeiro sempre traz o saldo', () => assert.equal(limpar({ areas: { financeiro: 2 } }).chaves.saldo, true));

test('cupom usado e dados de saúde não vazam e não são apagados ao gravar', () => {
  const e = base(); e.coupons = [{ id: 'c1', code: 'X', usedBy: ['33344455566'] }]; e.trips[0].registrations[0].healthNotes = 'asma';
  for (const f of ['marketing', 'bateria', 'secretaria']) { const t = JSON.stringify(filtrar(e, de([f]))); assert.ok(!t.includes('33344455566') && !t.includes('asma'), f); }
  assert.ok(JSON.stringify(filtrar(e, de(['eventos']))).includes('asma'));
  const a = de(['lojinha'], p => (p.chaves.contato = false, p)), d = filtrar(e, a); d.coupons[0].code = 'Y';
  assert.deepEqual(mesclar(e, a, d).estado.coupons[0].usedBy, ['33344455566']);
});

test('filantropia edita e cria só eventos dela', () => {
  const e = base(), a = de(['filantropia']), d = filtrar(e, a);
  d[ 'events' ][0].name = 'Doação de sangue'; d.events.push({ id: 'e3', name: 'Novo', ownerRole: '' });
  const r = mesclar(e, a, d).estado.events;
  assert.deepEqual(r.map(x => [x.id, x.name, x.ownerRole]), [['e1', 'Arraiá', undefined], ['e2', 'Doação de sangue', 'Filantropia'], ['e3', 'Novo', 'Filantropia']]);
});
