import assert from 'node:assert/strict';
import { parseCents, friendlyError } from './js/fin-core.js';

const cases = [['0,00', 0], ['10', 1000], ['10,5', 1050], ['1.234,56', 123456], ['R$ 1.234', 123400], ['1234.56', 123456], ['-3,01', -301],
  ['', null], ['abc', null], ['1,234', null], ['1.23.4', null], ['1,2,3', null], ['99999999999999999', null]];
for (const [text, expected] of cases) assert.equal(parseCents(text), expected, `parseCents(${text})`);
assert.match(friendlyError(new Error('TypeError: Failed to fetch')), /Sem conexão/);
console.log('finance.test.mjs: ok');
