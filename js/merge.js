// Junção de duas cópias dos dados quando dois aparelhos salvam ao mesmo tempo.
// base = o que este aparelho leu da nuvem; mine = o que ele quer gravar; theirs = o que já está lá.
// Regra: só um lado mudou, vale esse lado. Contadores (saldo, estoque) somam as duas mudanças.
// Mesmo campo mudado dos dois lados: vale o que já está na nuvem, e o caso é devolvido em `conflicts`.

const COUNTERS = new Set(['balance', 'stock', 'uses', 'votes', 'blank', 'responsesCount', 'membersCount', 'sold']);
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
  if (same(mine, base)) return copy(theirs);
  if (same(theirs, base)) return copy(mine);
  const name = path.slice(path.lastIndexOf('.') + 1), parent = path.split('.').at(-2);
  const counter = COUNTERS.has(name) || COUNTER_MAPS.has(parent);
  if (counter && typeof mine === 'number' && typeof theirs === 'number' && typeof base === 'number')
    return Math.round((theirs + mine - base) * 100) / 100; // vale mesmo se os dois mudaram igual: são duas vendas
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
  if (!same(mine, theirs)) conflicts.push(path);
  return copy(theirs);
}

/* Casos em que juntar dobraria dinheiro ou estoque: aí nada é gravado e a pessoa recarrega, como antes. */
export function perigoso(base, mine, theirs, junto) {
  const novas = d => { const antes = new Set((base?.transactions || []).map(t => t.id)); return (d?.transactions || []).filter(t => !antes.has(t.id) && String(t.origin || '').includes(':')); };
  const deles = novas(theirs);
  if (novas(mine).some(t => deles.some(o => o.id !== t.id && o.origin === t.origin && o.amount === t.amount))) return true;
  const pedidos = d => new Map([...(d?.orders || []), ...(d?.events || []).flatMap(e => e.orders || [])].map(o => [o.id, o.status]));
  const b = pedidos(base), t = pedidos(theirs);
  for (const [id, status] of pedidos(mine)) if (b.has(id) && b.get(id) !== status && t.has(id) && b.get(id) !== t.get(id)) return true;
  const antesDe = new Set([...estouros(mine), ...estouros(theirs)]);
  return estouros(junto).some(p => !antesDe.has(p));
}

// Lote vendido além da quantidade, ou estoque abaixo de zero.
function estouros(v, path = '', out = []) {
  if (Array.isArray(v)) v.forEach((item, i) => estouros(item, path + '.' + (keyOf(item) ?? i), out));
  else if (isObj(v)) {
    if (typeof v.sold === 'number' && Number(v.qty) > 0 && v.sold > Number(v.qty)) out.push(path + '.sold');
    if (typeof v.stock === 'number' && v.stock < 0) out.push(path + '.stock');
    for (const [k, n] of Object.entries(isObj(v.stockByOption) ? v.stockByOption : {})) if (n < 0) out.push(path + '.' + k);
    for (const [k, item] of Object.entries(v)) if (item && typeof item === 'object') estouros(item, path + '.' + k, out);
  }
  return out;
}

/* Copia `fonte` para dentro de `alvo` sem trocar os objetos: telas abertas continuam editando o dado certo. */
export function aplicarNoLugar(alvo, fonte) {
  if (Array.isArray(alvo) && Array.isArray(fonte)) {
    const atuais = keyed(alvo);
    const novos = [...keyed(fonte)].map(([k, item]) => {
      const velho = atuais.get(k);
      return velho && typeof velho === 'object' && typeof item === 'object' ? aplicarNoLugar(velho, item) : item;
    });
    alvo.length = 0;
    for (const item of novos) alvo.push(item);
    return alvo;
  }
  if (isObj(alvo) && isObj(fonte)) {
    for (const k of Object.keys(alvo)) if (!(k in fonte)) delete alvo[k];
    for (const [k, v] of Object.entries(fonte)) {
      if (v && typeof v === 'object' && alvo[k] && typeof alvo[k] === 'object' && Array.isArray(v) === Array.isArray(alvo[k])) aplicarNoLugar(alvo[k], v);
      else alvo[k] = v;
    }
    return alvo;
  }
  return fonte;
}
