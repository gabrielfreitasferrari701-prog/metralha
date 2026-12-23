// Dois aparelhos gravando na mesma nuvem falsa: nenhuma venda pode sumir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n){ if(s.startsWith('https://esm.sh/')) return {url:'data:text/javascript,'+encodeURIComponent('export const createClient=()=>globalThis.fakeSb;'),shortCircuit:true}; return n(s,c); }`));

const cloud = { data: { orders: [], accounts: [{ id: 'a', balance: 100 }] }, updated_at: 'v0' };
let n = 0, falha = '';
globalThis.fakeSb = { from: () => {
  let op = null, payload = null; const where = {};
  const q = {
    select: () => q,
    update: p => { op = 'update'; payload = p; return q; },
    insert: p => { op = 'insert'; payload = p; return q; },
    eq: (k, v) => { where[k] = v; return q; },
    maybeSingle: async () => ({ data: structuredClone(cloud), error: null }),
    then: (ok, fail) => {
      let res = { data: [], error: null };
      // 'rede': não grava nada; 'resposta': grava, mas a resposta se perde.
      if (op === 'update' && falha === 'rede' && where.updated_at === cloud.updated_at) { falha = ''; return Promise.resolve({ data: null, error: { code: 'x' } }).then(ok, fail); }
      if (op === 'update' && where.updated_at === cloud.updated_at) { cloud.data = structuredClone(payload.data); cloud.updated_at = 'v' + (++n); if (falha === 'resposta') { falha = ''; return Promise.resolve({ data: null, error: { code: 'x' } }).then(ok, fail); } res = { data: [{ updated_at: cloud.updated_at }], error: null }; }
      return Promise.resolve(res).then(ok, fail);
    }
  };
  return q;
} };

test('aparelho atrasado junta a venda dele com a que já estava na nuvem', async () => {
  const A = await import('./js/supabase.js?a'), B = await import('./js/supabase.js?b');
  A.useCloudVersion('v0', cloud.data); B.useCloudVersion('v0', cloud.data);
  const a = structuredClone(cloud.data), b = structuredClone(cloud.data);
  a.orders.push({ id: 'oa' }); a.accounts[0].balance = 140;
  b.orders.push({ id: 'ob' }); b.accounts[0].balance = 125;
  let junto = null; B.quandoJuntar((mine, merged) => { junto = merged; });
  const save = (M, s) => new Promise(done => M.scheduleCloudSave(s, { id: 'u' }, st => st !== 'saving' && done(st)));
  assert.equal(await save(A, a), 'synced');
  assert.equal(await save(B, b), 'synced');
  assert.deepEqual(cloud.data.orders.map(o => o.id).sort(), ['oa', 'ob']);
  assert.equal(cloud.data.accounts[0].balance, 165);
  assert.ok(junto);
});

const salvar = (M, s) => new Promise(done => M.scheduleCloudSave(s, { id: 'u' }, st => st !== 'saving' && done(st)));

test('falha de rede depois de um conflito não apaga a venda do outro aparelho', async () => {
  cloud.data = { orders: [], accounts: [{ id: 'a', balance: 100 }] }; cloud.updated_at = 'w0';
  const A = await import('./js/supabase.js?c'), B = await import('./js/supabase.js?d');
  A.useCloudVersion('w0', cloud.data); B.useCloudVersion('w0', cloud.data);
  const a = structuredClone(cloud.data), b = structuredClone(cloud.data);
  b.orders.push({ id: 'ob' }); a.orders.push({ id: 'oa' });
  await salvar(B, b);
  falha = 'rede';
  assert.equal(await salvar(A, a), 'error');
  assert.equal(await salvar(A, a), 'synced');
  assert.deepEqual(cloud.data.orders.map(o => o.id).sort(), ['oa', 'ob']);
});

test('resposta perdida não soma a mesma venda duas vezes', async () => {
  cloud.data = { orders: [], accounts: [{ id: 'a', balance: 100 }] }; cloud.updated_at = 'r0';
  const A = await import('./js/supabase.js?e');
  A.useCloudVersion('r0', cloud.data);
  const a = structuredClone(cloud.data);
  a.orders.push({ id: 'oa' }); a.accounts[0].balance = 110;
  falha = 'resposta';
  assert.equal(await salvar(A, a), 'error');
  assert.equal(await salvar(A, a), 'synced');
  assert.equal(cloud.data.accounts[0].balance, 110);
});
