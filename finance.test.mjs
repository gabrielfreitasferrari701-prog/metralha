import assert from 'node:assert/strict';
import { parseCents, friendlyError } from './js/fin-core.js';

const cases = [['0,00', 0], ['10', 1000], ['10,5', 1050], ['1.234,56', 123456], ['R$ 1.234', 123400], ['1234.56', 123456], ['-3,01', -301],
  ['', null], ['abc', null], ['1,234', null], ['1.23.4', null], ['1,2,3', null], ['99999999999999999', null]];
for (const [text, expected] of cases) assert.equal(parseCents(text), expected, `parseCents(${text})`);
assert.match(friendlyError(new Error('TypeError: Failed to fetch')), /Sem conexão/);
console.log('finance.test.mjs: ok');

const { sniff } = await import('./supabase/functions/comprovantes/validar.js');
assert.equal(sniff(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]))?.ext, 'pdf');
assert.equal(sniff(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))?.ext, 'jpg');
assert.equal(sniff(new TextEncoder().encode('<svg onload=x>')), null);
assert.equal(sniff(new Uint8Array(0)), null);
console.log('comprovantes: ok');

const { groupByPerson } = await import('./js/fin-core.js');
const pastas = groupByPerson([{ person: 'João  Silva', date: '1' }, { person: 'joao silva', date: '2' }, { person: 'Ana', date: '3' }]);
assert.equal(pastas.length, 2);
assert.equal(pastas[1].items.length, 2);
console.log('pastas: ok');
