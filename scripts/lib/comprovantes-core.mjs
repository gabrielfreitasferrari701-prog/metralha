// Liga cada arquivo a um lançamento pelo nome escrito na planilha e, na falta dele, por data e valor.
import { fold } from './tesouraria-core.mjs';

const stem = name => fold(String(name).replace(/\.(jpe?g|png|pdf)$/i, '')).replace(/[^a-z0-9]+/g, ' ').trim();
const cents = v => Math.round(Math.abs(Number(v)) * 100);

export function targets(state) {
  const list = [];
  for (const t of state.transactions || []) if (t.origin === 'importacao:tes2026' && !t.attachment) list.push({ kind: 'Extrato', row: t, name: t.proofName, date: t.date, amount: t.amount, label: t.desc });
  for (const o of state.orders || []) if (o.channel === 'Importado' && !o.proof) list.push({ kind: 'Pedido', row: o, name: o.proofName, date: o.date, amount: o.total, label: `${o.buyer} — ${o.items}` });
  return list;
}

export function match(fileName, list) {
  const name = stem(fileName);
  const byName = list.filter(t => t.name && stem(t.name) === name);
  if (byName.length === 1) return { target: byName[0], how: 'nome' };
  const value = fileName.match(/(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})/);
  const when = fileName.match(/(20\d\d)-(\d\d)-(\d\d)/)?.[0];
  if (value && when) {
    const amount = cents(value[1].replace(/\./g, '') + '.' + value[2]);
    const found = (byName.length ? byName : list).filter(t => t.date === when && cents(t.amount) === amount);
    if (found.length === 1) return { target: found[0], how: 'data e valor' };
  }
  return { target: null, how: byName.length > 1 ? `${byName.length} lançamentos com esse nome` : 'sem correspondência' };
}
