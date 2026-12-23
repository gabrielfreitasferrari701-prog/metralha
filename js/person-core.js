// Junta, pelo nome, tudo o que o painel sabe sobre uma pessoa. Nada é copiado nem gravado.
import { personKey, collectProofs } from './comprovantes-core.js';
import { collectReceivables } from './receivables-core.js';
import { regPaid } from './trips-core.js';

const GENERIC = new Set(['sem pagador definido', 'sem nome', 'lancamentos sem nome', 'inscrito', 'diretoria', 'atletica metralha', 'cliente', 'avulso', 'comprador']);
const usable = key => key.length >= 3 && /[a-z]/.test(key) && !GENERIC.has(key);
const buyerOf = o => o.buyer || o.customer || '';

/* No extrato vindo da planilha, quem recebeu ou pagou é o último trecho da descrição. */
const counterparty = t => {
  const parts = t.origin === 'importacao:tes2026' ? String(t.desc || '').split(' — ') : [];
  const name = parts.length > 1 ? parts.at(-1).replace(/\(.*?\)/g, '').trim() : '';
  return /\d/.test(name) || name.split(/\s+/).length > 6 ? '' : name;
};

/* Todos os nomes de pessoas que aparecem nos cadastros e registros. */
export function personIndex(state) {
  const names = new Map();
  const add = name => { const key = personKey(name); if (usable(key) && !names.has(key)) names.set(key, String(name).trim()); };
  for (const m of state.members || []) add(m.name);
  for (const a of state.athletes || []) add(a.name);
  for (const o of state.orders || []) add(buyerOf(o));
  for (const e of state.events || []) for (const o of e.orders || []) { add(buyerOf(o)); for (const t of o.tickets || []) add(t.holder); }
  for (const t of state.trips || []) for (const r of t.registrations || []) { add(r.name); add(r.responsibleMember); }
  for (const l of state.paymentLinks || []) add(l.payerName);
  for (const c of state.combos || []) add(c.payer);
  for (const r of state.reimbursements || []) add(r.requester);
  for (const t of state.transactions || []) add(counterparty(t));
  return names;
}

/* Número no padrão do wa.me (55 + DDD + número); vazio se não der para discar. */
export const dialable = value => {
  const digits = String(value || '').replace(/\D/g, '').replace(/^0+/, '');
  const local = digits.length > 11 && digits.startsWith('55') ? digits.slice(2) : digits;
  // Celular tem 11 dígitos com 9 depois do DDD; fixo tem 10 e começa com 2 a 5. O resto está incompleto ou é CPF.
  return /^[1-9]{2}(9\d{8}|[2-5]\d{7})$/.test(local) ? '55' + local : '';
};

/* Nome para comparar grafias: sem partículas, sem sufixos de turma e sem letras dobradas. */
const nameWords = key => key.replace(/[^a-z ]/g, ' ').replace(/([a-z])\1/g, '$1').split(' ').filter(w => w && !['de', 'da', 'do', 'das', 'dos', 'e'].includes(w));
/* Só nomes próprios ("Eduarda Cristina") não dizem de quem é o número. */
const GIVEN = new Set(nameWords('ana antonio beatriz carlos carolina cecilia clara cristina eduarda eduardo emanuel emmanuel felipe fernanda gabriel henrique hugo joao jose julia luis luiza maria mary mateus matheus natan pedro poliana victor victoria vinicius vitor vitoria'));
const onlyGiven = words => words.slice(1).every(word => GIVEN.has(word));
const inside = (short, long) => short[0] === long[0] && short.every(word => long.includes(word));
const compatible = (a, b) => a.length <= b.length ? inside(a, b) : inside(b, a);

/* "Felipe Paula" e "Felipe Oliveira de Paula": usa o telefone só quando os nomes parecidos
   formam uma única pessoa e apontam para um único número. */
function shareSimilarPhones(state, phones) {
  const people = [...personIndex(state)].map(([key, name]) => ({ key, name, words: nameWords(key) })).filter(p => p.words.length > 1);
  const found = [];
  for (const person of people) {
    if (phones.has(person.key)) continue;
    // Segue a cadeia de nomes parecidos: se dois deles não combinam entre si, há mais de uma pessoa ali.
    const group = [person];
    for (let i = 0; i < group.length; i++) for (const other of people) if (!group.includes(other) && compatible(group[i].words, other.words)) group.push(other);
    if (group.some((x, i) => group.slice(i + 1).some(y => !compatible(x.words, y.words)))) continue;
    if (group.length > 1 && onlyGiven(group.reduce((a, b) => b.words.length < a.words.length ? b : a).words)) continue;
    const owners = group.filter(other => phones.has(other.key));
    if (new Set(owners.map(other => phones.get(other.key))).size === 1) found.push([person.key, owners[0]]);
  }
  for (const [key, owner] of found) { phones.set(key, phones.get(owner.key)); phones.from.set(key, owner.name); }
}

/* Telefone de cada pessoa, só a partir das áreas que o login pode ver. O digitado na ficha vale primeiro. */
export function phoneIndex(state, can) {
  const phones = new Map(), all = can('financeiro');
  const add = (name, ...values) => {
    const key = personKey(name), phone = values.map(dialable).find(Boolean);
    if (phone && usable(key) && !phones.has(key)) phones.set(key, phone);
  };
  const see = area => all || can(area);
  if (['financeiro', 'membros', 'viagens', 'lojinha', 'eventos', 'esportes'].some(can)) for (const [key, value] of Object.entries(state.personContacts || {})) add(key, value);
  if (see('membros')) for (const m of state.members || []) add(m.name, m.phone, m.whatsapp);
  if (see('viagens')) for (const t of state.trips || []) for (const r of t.registrations || []) add(r.name, r.whatsapp, r.phone);
  if (see('lojinha')) for (const o of state.orders || []) add(buyerOf(o), o.whatsapp, o.phone);
  if (see('eventos')) for (const e of state.events || []) for (const o of e.orders || []) add(buyerOf(o), o.phone, o.whatsapp);
  if (see('esportes')) for (const a of state.athletes || []) add(a.name, a.phone, a.whatsapp);
  if (all) { for (const l of state.paymentLinks || []) add(l.payerName, l.payerWhatsapp); for (const c of state.combos || []) add(c.payer, c.phone); }
  phones.from = new Map();
  shareSimilarPhones(state, phones);
  return phones;
}

export function personRecord(state, key) {
  const is = name => personKey(name) === key;
  const members = (state.members || []).filter(m => is(m.name));
  const athletes = (state.athletes || []).filter(a => is(a.name));
  const orders = (state.orders || []).filter(o => is(buyerOf(o)));
  const eventOrders = (state.events || []).flatMap(event => (event.orders || []).filter(o => is(buyerOf(o)) || (o.tickets || []).some(t => is(t.holder))).map(order => ({ event, order })));
  const trips = (state.trips || []).flatMap(trip => (trip.registrations || []).filter(r => is(r.name)).map(reg => ({ trip, reg, paid: regPaid(reg) })));
  const dayUse = (state.trips || []).flatMap(trip => (trip.registrations || []).filter(r => r.responsibleMember && is(r.responsibleMember) && !is(r.name)).map(reg => ({ trip, reg })));
  const charges = collectReceivables(state).filter(c => is(c.payer));
  const proofs = collectProofs(state).filter(i => i.proof && is(i.person));
  const words = key.split(' ').length;
  const transactions = (state.transactions || []).filter(t => is(t.receiptReview?.payer) || is(counterparty(t)) || (words > 1 && ` ${personKey(t.desc)} `.includes(` ${key} `)));
  const reimbursements = (state.reimbursements || []).filter(r => is(r.requester));
  const sources = [...members, ...athletes, ...trips.map(t => t.reg), ...orders, ...eventOrders.map(e => e.order)];
  const first = (...fields) => { for (const s of sources) for (const f of fields) if (s[f]) return String(s[f]); return ''; };
  const contact = { cpf: first('cpf'), rg: first('rg'), email: first('email'), phone: first('phone', 'whatsapp') || charges.find(c => c.phone)?.phone || '', turma: first('turma') };
  // Nomes que podem ser a mesma pessoa escrita de outro jeito (só sugere, nunca mistura).
  const mine = key.split(' ');
  const similar = [...personIndex(state)].filter(([other]) => {
    if (other === key) return false;
    const theirs = other.split(' ');
    const [small, big] = theirs.length < mine.length ? [theirs, mine] : [mine, theirs];
    return small[0] === big[0] && small.every(w => big.includes(w));
  }).slice(0, 8);
  const files = [...transactions, ...orders].filter(x => x.proofName && !x.attachment && !x.proof && !x.proofLinks).map(x => x.proofName);
  return { contact, members, athletes, orders, eventOrders, trips, dayUse, charges, proofs, transactions, reimbursements, similar, files: [...new Set(files)] };
}
