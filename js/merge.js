// Junção de duas cópias dos dados quando dois aparelhos salvam ao mesmo tempo.
// base = o que este aparelho leu da nuvem; mine = o que ele quer gravar; theirs = o que já está lá.
// Regra: só um lado mudou, vale esse lado. Contadores (saldo, estoque) somam as duas mudanças.
// Mesmo campo mudado dos dois lados: vale o que já está na nuvem, e o caso é devolvido em `conflicts`.

const COUNTERS = new Set(['balance', 'stock', 'qty', 'uses', 'votes', 'blank', 'responsesCount', 'membersCount', 'sold']);
const COUNTER_MAPS = new Set(['stockByOption']);

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const copy = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));

function keyOf(item) {
  if (!isObj(item)) return 'v:' + JSON.stringify(item);
  if (item.id !== undefined) return 'id:' + item.id;
  if (item.key !== undefined) return 'key:' + item.key;
  if (item.option !== undefined) return 'opt:' + item.option + '|' + (item.color ?? '');
  if (item.code !== undefined) return 'code:' + item.code;
  if (item.month !== undefined) return 'month:' + item.month;
  if (item.n !== undefined) return 'n:' + item.n;
  return null;
}

// Listas sem identificador: cada item vale pelo próprio conteúdo (repetidos são contados).
function keyed(list) {
  const seen = new Map(), out = new Map();
  for (const item of list) {
    const k = keyOf(item) ?? 'json:' + JSON.stringify(item);
    const n = seen.get(k) || 0; seen.set(k, n + 1);
    out.set(n ? k + '#' + n : k, item);
  }
  return out;
}

function mergeList(base, mine, theirs, path, conflicts) {
  const b = keyed(base), m = keyed(mine), t = keyed(theirs), out = [], done = new Set();
  const take = k => {
    if (done.has(k)) return; done.add(k);
    const inB = b.has(k), inM = m.has(k), inT = t.has(k);
    if (inM && inT) out.push(merge(b.get(k), m.get(k), t.get(k), path + '.' + k, conflicts));
    else if (inT) { if (!inB || !same(b.get(k), t.get(k))) out.push(copy(t.get(k))); } // apagado aqui: só some se o outro não mexeu
    else if (inM) { if (!inB || !same(b.get(k), m.get(k))) out.push(copy(m.get(k))); }
  };
  // Ordem: a da nuvem, com os itens novos deste aparelho perto de onde foram colocados.
  const mineKeys = [...m.keys()], fresh = new Map(); let pending = [];
  for (const k of mineKeys) {
    if (t.has(k)) { if (pending.length) fresh.set(k, pending); pending = []; }
    else pending.push(k);
  }
  for (const k of t.keys()) { for (const f of fresh.get(k) || []) take(f); take(k); }
  for (const k of pending) take(k);
  return out;
}

export function merge(base, mine, theirs, path = '', conflicts = []) {
  if (same(mine, theirs)) return copy(theirs);
  if (same(mine, base)) return copy(theirs);
  const name = path.slice(path.lastIndexOf('.') + 1), parent = path.split('.').at(-2);
  const counter = COUNTERS.has(name) || COUNTER_MAPS.has(parent);
  if (counter && typeof mine === 'number' && typeof theirs === 'number' && typeof base === 'number')
    return Math.round((theirs + mine - base) * 100) / 100;
  if (same(theirs, base)) return copy(mine);
  if (Array.isArray(mine) && Array.isArray(theirs)) return mergeList(Array.isArray(base) ? base : [], mine, theirs, path, conflicts);
  if (isObj(mine) && isObj(theirs)) {
    const b = isObj(base) ? base : {}, out = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      if (!(k in mine) && k in b && same(b[k], theirs[k])) continue;
      if (!(k in theirs) && k in b && same(b[k], mine[k])) continue;
      const v = merge(b[k], k in mine ? mine[k] : b[k], k in theirs ? theirs[k] : b[k], path + '.' + k, conflicts);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  conflicts.push(path);
  return copy(theirs);
}
