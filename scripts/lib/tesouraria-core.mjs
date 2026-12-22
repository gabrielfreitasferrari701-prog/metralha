// Regras de limpeza e mapeamento da planilha da Tesouraria 2026. Sem dependências: recebe as células
// ({ aba: { linha: { coluna: valor } } }) e devolve registros prontos, alertas e totais.

export const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/* Grafias com letra dobrada contam como a mesma pessoa. */
export const personKey = s => fold(s).replace(/\(.*?\)/g, '').replace(/([a-z])\1+/g, '$1').trim();
const cents = v => Math.round(Number(v || 0) * 100);
const real = c => Math.round(c) / 100;
const sum = (list, f) => real(list.reduce((t, x) => t + cents(f(x)), 0));
export const brl = v => (v < 0 ? '-' : '') + 'R$ ' + Math.abs(Number(v || 0)).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export function hash(text) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
/* Id estável sem usar o número da linha: reimportar (mesmo com linhas novas acima) não duplica. */
function refs(prefix) {
  const seen = new Map();
  return (...parts) => {
    const base = parts.map(fold).join('|'), n = (seen.get(base) || 0) + 1; seen.set(base, n);
    return `tes2026:${prefix}:${hash(base)}:${n}`;
  };
}

export function money(v) {
  if (typeof v === 'number') return real(cents(v));
  let s = String(v ?? '').replace(/R\$|\s/g, '');
  if (!s) return null;
  const neg = s.startsWith('-'); s = s.replace(/^-/, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return real(cents(s) * (neg ? -1 : 1));
}
export function date(v, year = 2026) {
  if (typeof v === 'number') {
    if (v > 40000 && v < 60000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000).toISOString().slice(0, 10);
    // "1505" = 15/05 digitado sem a barra.
    return Number.isInteger(v) && v >= 101 && v <= 3112 ? date(`${Math.floor(v / 100)}/${v % 100}`, year) : '';
  }
  const m = String(v ?? '').trim().match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?(?!\d)/);
  if (!m) return '';
  const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : year, t = new Date(Date.UTC(y, +m[2] - 1, +m[1]));
  return t.getUTCMonth() === +m[2] - 1 && t.getUTCDate() === +m[1] ? t.toISOString().slice(0, 10) : '';
}
export function cpf(v) {
  const d = String(v ?? '').replace(/\D/g, '');
  return d.length >= 9 && d.length <= 11 ? d.padStart(11, '0') : d;
}
export function cpfValid(d) {
  if (!/^\d{11}$/.test(d) || /^(\d)\1+$/.test(d)) return false;
  return [9, 10].every(n => { let s = 0; for (let i = 0; i < n; i++) s += d[i] * (n + 1 - i); return (s * 10) % 11 % 10 === +d[n]; });
}
export function phone(v) {
  const d = String(v ?? '').replace(/\D/g, '').replace(/^0+/, '');
  if (d.length === 10 || d.length === 11) return '55' + d;
  return (d.length === 12 || d.length === 13) && d.startsWith('55') ? d : '';
}

const rowsOf = (cells, start) => {
  const name = Object.keys(cells).find(k => fold(k).startsWith(fold(start)));
  if (!name) throw new Error(`Aba não encontrada: ${start}`);
  return Object.entries(cells[name]).map(([n, c]) => ({ n: Number(n), c })).sort((a, b) => a.n - b.n);
};
const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const monthOf = v => MONTHS.findIndex(m => fold(v).startsWith(m)) + 1;
const owes = t => /(vai (pagar|passar)|deve\b|falta|a pagar|pagar (dia|ate|\d)|cobrar|lembrar de cobrar|nao pagou|pendente)/.test(fold(t));
const noProof = v => !String(v ?? '').trim() || /^[*x-]$/i.test(String(v).trim());

function category(text) {
  const t = fold(text);
  if (/esporte|quadra|treino|arbitrag|amistoso|futsal|hand|volei|basquete|natacao|tenis|society|uniforme/.test(t)) return 'Esportes';
  if (/intermed|\bip\b|\bco\b|onibus|viagem|airbnb|ufgd|alojamento|day use/.test(t)) return 'Viagens';
  if (/patrocin|arrecadacao|doacao/.test(t)) return 'Patrocínios';
  if (/litrao|litroes|calourada|arraia|festa|bebida|dj|evento|ingresso|espetinho|copos/.test(t)) return 'Eventos';
  if (/associac|egresso/.test(t)) return 'Sócios';
  if (/lojinha|camisa|camiseta|cropped|bone|moletom|jersey|gorro|caneca|tirante|tatua|kit|short|leque|biquini/.test(t)) return 'Lojinha';
  return 'Operacional';
}

/* ---------- Entradas e saídas ---------- */
function cashBook(cells, out) {
  const rows = rowsOf(cells, 'Entradas e sa'), ref = refs('caixa');
  const stop = rows.find(r => /^total$/.test(fold(r.c.A)))?.n ?? Infinity;
  const last = { out: '', in: '' };
  const add = (side, r, dateCell, party, motive, value, proof) => {
    const signed = side === 'in' ? Math.abs(value) : -Math.abs(value);
    let when = date(dateCell);
    if (!when) {
      const month = monthOf(String(dateCell ?? '').split('/')[0]);
      when = month ? `2026-${String(month).padStart(2, '0')}-01` : last[side];
      out.alerts.push({ type: 'data', where: `Entradas e saídas linha ${r.n}`, text: `${motive || party}: sem data exata ("${dateCell ?? ''}"), usada ${when}` });
    }
    last[side] = when;
    if (/^(caixa[_ ]?bateria|bateria_)/.test(fold(proof))) {
      out.skipped.push({ where: `Entradas e saídas linha ${r.n}`, text: `${motive} (${brl(Math.abs(value))}): já está no bloco Caixa Bateria, não entra no caixa geral` });
      return;
    }
    out.transactions.push({ externalRef: ref(side, when, party, motive, String(value)), account: 'geral', date: when, kind: side, amount: signed,
      desc: [motive, party && party !== '*' ? party : ''].filter(Boolean).join(' — ').slice(0, 200) || 'Lançamento sem descrição',
      category: category(`${motive} ${proof}`), proofName: noProof(proof) ? '' : String(proof), row: r.n });
  };
  for (const r of rows) {
    if (r.n < 5 || r.n >= stop || /^relatorio/.test(fold(r.c.A))) continue;
    if (rows.some(x => x.n <= r.n && /^relatorio/.test(fold(x.c.A)))) break;
    const { A, B, C, D, E, F, K, L, M, N, O } = r.c;
    if (C !== undefined || E !== undefined) {
      const v = money(D);
      if (v === null) {
        if (C) {
          add('out', r, A, C, E || '', 0, F);
          Object.assign(out.transactions.at(-1), { pending: 'Valor não informado na planilha' });
          out.ask.push({ id: 'saida-sem-valor', text: `Saída para "${C}" (linha ${r.n}) sem valor: entra com R$ 0,00 marcada como pendente.` });
        }
      }
      else add('out', r, A, C || B || '', E || '', v, F);
    }
    if (L !== undefined || N !== undefined) { const v = money(M); if (v !== null) add('in', r, K, L || '', N || '', v, O); }
  }
  const loose = rows.filter(r => r.n >= 5 && r.n < stop && !r.c.L && !r.c.N && money(r.c.M) !== null);
  const named = sum(out.transactions.filter(t => t.kind === 'in'), t => t.amount);
  // A planilha soma as associações numa linha só, sem nome: ela entra quando fecha exatamente com o total escrito.
  const lump = loose.find(a => rows.some(b => b !== a && b.n < stop && ['K', 'M'].some(k => typeof b.c[k] === 'number' && cents(b.c[k]) === cents(named) + cents(money(a.c.M)))));
  if (lump) {
    out.transactions.push({ externalRef: ref('in', 'bloco', String(money(lump.c.M))), account: 'geral', date: '2026-12-01', kind: 'in', amount: money(lump.c.M), desc: 'Associações 2026 (lançado em bloco na planilha)', category: 'Sócios', proofName: '', row: lump.n });
    out.ask.push({ id: 'associacoes-bloco', text: `Entrada em bloco de ${brl(money(lump.c.M))} (linha ${lump.n}, sem nome) entra como "Associações 2026": com ela as entradas fecham com o total escrito na planilha (${brl(named + money(lump.c.M))}).` });
  } else if (loose.length) out.ask.push({ id: 'totais-soltos', text: `Entradas sem nome nem motivo (${loose.map(r => `linha ${r.n}: ${brl(money(r.c.M))}`).join(', ')}) não foram importadas.` });
  const listed = sum(out.transactions.filter(t => t.kind === 'in'), t => t.amount);
  out.totals['Entradas do livro-caixa'] = listed;
  out.totals['Saídas do livro-caixa'] = -sum(out.transactions.filter(t => t.kind === 'out'), t => t.amount);
  const sheet = rows.find(r => r.n === stop);
  out.ask.push({ id: 'saldo', text: `As linhas do livro-caixa dão entradas ${brl(listed)} e saídas ${brl(out.totals['Saídas do livro-caixa'])}${sheet ? ` (o rodapé da planilha diz ${brl(money(sheet.c.B) || 0)} e ${brl(money(sheet.c.C) || 0)})` : ''}. O saldo do banco não está na planilha: a conta fica com R$ 0,00 marcada como "saldo real pendente".` });

  // Caixa Bateria: bloco próprio (colunas Q a W)
  const bat = refs('bateria'), list = [];
  let checkpoint = null;
  for (const r of rows) {
    const { Q, R, S, T, U, V, W } = r.c;
    if (typeof Q !== 'number' || !date(Q) || !U) continue;
    const inn = money(R) || 0, outv = money(S) || 0;
    if (!inn && !outv) {
      if (W !== undefined) {
        list.push({ externalRef: bat(date(Q), U, 'fora', String(money(W))), account: 'bateria', date: date(Q), kind: 'in', amount: 0, desc: String(U).trim(), category: 'Operacional', proofName: noProof(V) ? '' : String(V), row: r.n, pending: `Valor de ${brl(money(W) || 0)} anotado fora das colunas de entrada e saída` });
        out.ask.push({ id: 'bateria-linhas', text: `Caixa Bateria linha ${r.n}: "${U}" tem ${brl(money(W) || 0)} fora das colunas de entrada/saída: entra com R$ 0,00 marcada como pendente.` });
      }
      continue;
    }
    for (const [kind, v] of [['in', inn], ['out', outv]]) if (v) list.push({ externalRef: bat(date(Q), U, kind, String(v)), account: 'bateria', date: date(Q), kind, amount: kind === 'in' ? v : -v, desc: String(U).trim(), category: 'Operacional', proofName: noProof(V) || /^conferir|^calculo/.test(fold(V)) ? '' : String(V), row: r.n });
    if (money(T) !== null) checkpoint = { total: money(T), row: r.n };
  }
  if (checkpoint) {
    const opening = real(cents(checkpoint.total) - list.filter(t => t.row <= checkpoint.row).reduce((s, t) => s + cents(t.amount), 0));
    if (opening) {
      list.unshift({ externalRef: 'tes2026:bateria:saldo-inicial', account: 'bateria', date: list[0].date, kind: opening > 0 ? 'in' : 'out', amount: opening, desc: 'Saldo anterior da Bateria (calculado)', category: 'Operacional', proofName: '', row: 0 });
      out.ask.push({ id: 'bateria-saldo', text: `Caixa Bateria: o saldo anterior de ${brl(opening)} foi calculado a partir do total escrito na planilha (${brl(checkpoint.total)}).` });
    }
  }
  out.transactions.push(...list);
  out.totals['Saldo Caixa Bateria'] = sum(list, t => t.amount);
}

/* ---------- Associação 2026 ---------- */
function memberships(cells, out) {
  const people = new Map(), ref = refs('assoc');
  let total = 0, sheetTotal = null;
  for (const r of rowsOf(cells, 'Associa')) {
    const { A, B, C, D, E, F, M } = r.c;
    if (/^total associacoes 2026$/.test(fold(A))) sheetTotal = money(E);
    if (r.n < 3 || !B || !C || /^(total|incri|inscri)/.test(fold(A))) continue;
    const type = fold(C), turma = String(A ?? '');
    const kind = /mensal/.test(type) ? 'Egresso Mensal' : /anual/.test(type) ? 'Egresso Anual' : /bonus/.test(fold(D)) ? 'Bônus 6 anos (isento)'
      : /formando/.test(fold(D)) ? 'Formando' : /79/.test(type) || turma === '79' ? 'Calouro' : /reassoc/.test(type) ? 'Reassociação' : 'Associação';
    const amount = money(E) || 0;
    total = real(cents(total) + cents(amount));
    const key = personKey(B), person = people.get(key) || { key, name: String(B).trim(), turma, names: new Set(), memberships: [] };
    people.set(key, person); person.names.add(String(B).trim());
    const month = monthOf(F);
    const when = date(F) || (month ? `2026-${String(month).padStart(2, '0')}-01` : date(String(F ?? '').match(/\d{1,2}\/\d{1,2}/)?.[0]));
    if (!when && !noProof(F) && !/pdf|jpe?g|zap|whats|pix|cartao|parcelad|junto/.test(fold(F))) out.alerts.push({ type: 'data', where: `Associação linha ${r.n}`, text: `${B}: data não entendida ("${F}")` });
    const pending = owes(F) || owes(M);
    person.memberships.push({ externalRef: ref(B, C, String(F ?? ''), String(amount)), kind, amount, date: when || '', payment: String(D ?? ''), pending, row: r.n });
    if (pending) out.receivables.push({ externalRef: ref('rec', B, C, String(amount)), title: `Associação 2026 — ${kind}`, payer: String(B).trim(), amount, category: 'Sócios' });
  }
  out.members = [...people.values()];
  for (const p of out.members) if (p.names.size > 1) out.alerts.push({ type: 'nome', where: 'Associação', text: `Unificados num cadastro: ${[...p.names].join(' / ')}` });
  out.totals['Associações (soma das linhas)'] = total;
  if (sheetTotal !== null && sheetTotal !== total) out.alerts.push({ type: 'total', where: 'Associação', text: `Total da planilha ${brl(sheetTotal)}, soma das linhas ${brl(total)}` });
}

/* ---------- Viagens ---------- */
const lotName = v => { const t = fold(v); return /promo/.test(t) ? 'Promocional' : /^1/.test(t) ? '1º lote' : /^2/.test(t) ? '2º lote' : /^3/.test(t) ? '3º lote' : /extra|^4/.test(t) ? 'Extra' : ''; };
const categoryName = v => { const t = fold(v); return /poliatleta/.test(t) ? 'Poliatleta' : /atleta/.test(t) ? 'Atleta' : /ritmista/.test(t) ? 'Ritmista' : /associad/.test(t) ? 'Associado' : /convidad|treinador|amigo|ex acad/.test(t) ? 'Convidado' : /egress/.test(t) ? 'Egresso' : /diretor/.test(t) ? 'Associado' : ''; };
/* Valor escrito numa célula de parcela: "10/04 R$297,5", "177,5 - 02/04", 223. */
function parcelValue(v) {
  if (typeof v === 'number') return v >= 20 && v < 5000 ? v : null;
  const s = String(v ?? '');
  if (/jpe?g|pdf|png/i.test(s)) return null;
  const tagged = s.match(/R\$\s*([\d.]+(?:,\d+)?)/);
  if (tagged) return money(tagged[1]);
  const bare = s.replace(/\d{1,2}\/\d{1,2}(\/\d{2,4})?/g, ' ').replace(/\([^)]*\)/g, ' ').match(/(?<![\d,])(\d{2,4}(?:,\d{1,2})?)(?![\d,])/);
  return bare && money(bare[1]) >= 20 ? money(bare[1]) : null;
}
/* Acha o inscrito citado por apelido ou nome curto. Só aceita se houver um único candidato. */
function matchPerson(regs, who) {
  const text = personKey(who), turma = text.match(/\b[67]\d\b/)?.[0];
  const tokens = text.replace(/[^a-z ]/g, ' ').split(' ').filter(t => t.length > 2);
  if (!tokens.length) return null;
  let found = regs.filter(r => tokens.every(t => personKey(r.name).split(' ').some(p => p.startsWith(t))));
  if (found.length > 1 && turma) found = found.filter(r => r.turma === turma);
  return found.length === 1 ? found[0] : null;
}

function trip(cells, out, spec, opts) {
  const rows = rowsOf(cells, spec.tab), ref = refs('viagem-' + spec.slug), regs = [], co = spec.slug === 'co';
  const col = co ? { turma: 'A', name: 'B', cpf: 'C', rg: 'D', whatsapp: 'E', email: 'F', birth: 'G', category: 'I', lot: 'K', payment: 'L', parcels: ['M', 'N', 'O'] }
    : { turma: 'A', name: 'B', cpf: 'C', rg: 'D', lot: 'E', payment: 'F', parcels: ['G', 'H', 'I', 'J'], restitution: 'K' };
  // Abaixo da lista de inscritos começam os quadros de cobrança.
  const end = co ? rows.find(r => fold(r.c.A) === 'day use')?.n ?? 90 : 111;
  for (const r of rows) {
    const c = r.c, name = String(c[col.name] ?? '').trim(), lot = lotName(c[col.lot]);
    if (r.n >= end || r.n < 2 || !name || !lot || (!c[col.cpf] && !c[col.rg] && !c[col.payment])) continue;
    const doc = cpf(c[col.cpf]);
    if (doc && !cpfValid(doc)) out.alerts.push({ type: 'cpf', where: `${spec.label} linha ${r.n}`, text: `${name}: CPF inválido, importado como está para você corrigir` });
    const values = col.parcels.map(k => parcelValue(c[k])).filter(v => v !== null);
    const amount = sum(values, v => v);
    if (/falta|parcela|pago/.test(fold(name))) out.alerts.push({ type: 'nome', where: `${spec.label} linha ${r.n}`, text: `A coluna do nome tem uma anotação ("${name}"): corrija o nome depois` });
    if (!amount) out.alerts.push({ type: 'valor', where: `${spec.label} linha ${r.n}`, text: `${name}: valor do pacote não identificado nas parcelas` });
    const rebate = col.restitution ? money(String(c[col.restitution] ?? '').match(/^R\$\s*[\d.,]+/)?.[0]) : null;
    regs.push({ externalRef: ref(name, doc, lot), row: r.n, name, turma: String(c[col.turma] ?? ''), cpf: doc, rg: String(c[col.rg] ?? ''), lot,
      category: co ? categoryName(c[col.category]) : /convidad/.test(fold(c[col.turma])) ? 'Convidado' : /egress/.test(fold(c[col.turma])) ? 'Egresso' : '',
      whatsapp: phone(c[col.whatsapp]), email: String(c[col.email] ?? '').trim().toLowerCase(), birth: date(c[col.birth], 2000),
      amount, installments: Math.min(Math.max(values.length, 1), 12), pendingAmount: 0, pendingDue: '',
      facialOk: co && fold(c.R) === 'ok', rebateAmount: rebate || 0, rebateType: rebate ? 'Reembolso' : '', busExtraAmount: 0, busExtraStatus: '',
      notes: String(c[col.payment] ?? '').slice(0, 200), isDayUse: false, responsibleMember: '',
      pending: [...(amount ? [] : ['Valor não informado na planilha']), ...(co ? [] : ['Quitação não marcada na planilha: conferir'])] });
  }
  // Duplicados dentro da mesma viagem
  const groups = new Map();
  for (const r of regs) { const k = r.cpf || personKey(r.name); groups.set(k, [...(groups.get(k) || []), r]); }
  for (const list of groups.values()) if (list.length > 1) {
    const keep = opts.keepLot && list.find(r => fold(r.lot) === fold(opts.keepLot));
    if (keep) { for (const r of list) if (r !== keep) regs.splice(regs.indexOf(r), 1); continue; }
    for (const r of list) r.pending.push('Inscrição duplicada na planilha: conferir qual vale');
    out.ask.push({ id: 'duplicado', text: `${spec.label}: ${list[0].name} aparece ${list.length} vezes (${list.map(r => `${r.lot}, ${brl(r.amount)}`).join(' | ')}). Entram as duas, marcadas como duplicadas.` });
  }
  if (!co) {
    // Lista de taxa extra de ônibus (colunas N, O, P)
    for (const r of rows) {
      if (!r.c.O || r.n > 110) continue;
      const reg = matchPerson(regs, r.c.O);
      if (!reg) { out.alerts.push({ type: 'onibus', where: `IP linha ${r.n}`, text: `Taxa de ônibus: não achei um único inscrito para "${r.c.O}"` }); continue; }
      reg.busExtraAmount = 35; reg.busExtraStatus = noProof(r.c.P) ? 'Pendente' : 'Pago';
    }
  }
  // Cronograma de cobrança: A data, B quem, C valor, D pago (CO) ou observação (IP)
  let unmatched = 0, unclear = 0;
  const head = co ? rows.find(r => fold(r.c.A) === 'cobranca')?.n ?? 100 : 110;
  const loose = refs('aberto-' + spec.slug);
  for (const r of rows) {
    const { A, B, C, D, E } = r.c, value = parcelValue(C);
    if (r.n <= head || !B || value === null) continue;
    const open = co ? D === 0 || D === '0' : owes(`${C} ${D ?? ''} ${E ?? ''}`);
    if (!open) { if (!co && !D && !E && date(A) > opts.today) unclear++; continue; }
    const reg = matchPerson(regs, B);
    if (!reg) {
      // Nada em aberto se perde: vira cobrança avulsa em A receber.
      out.receivables.push({ externalRef: loose(String(B), String(date(A)), String(value)), title: `${spec.label} — parcela em aberto`, payer: String(B).trim(), amount: value, category: 'Viagens' });
      out.alerts.push({ type: 'cobranca', where: `${spec.label} linha ${r.n}`, text: `Parcela em aberto de "${B}" (${brl(value)}) sem inscrito correspondente: entra como cobrança avulsa` });
      continue;
    }
    reg.pendingAmount = real(cents(reg.pendingAmount) + cents(value)); reg.pendingDue ||= date(A);
  }
  if (co) {
    for (const r of rows) {
      const { A, B, C, D, E } = r.c;
      if (r.n < head && /^(egresso|amigo|ex academico)$/.test(fold(A)) && B) regs.push({ externalRef: ref('dayuse', B), row: r.n, name: String(B).trim(), turma: '', cpf: cpf(E), rg: '', lot: '', category: fold(A) === 'egresso' ? 'Egresso' : 'Convidado', whatsapp: phone(D), email: '', birth: '', amount: 0, installments: 1, pendingAmount: 0, pendingDue: '', facialOk: false, rebateAmount: 0, rebateType: '', busExtraAmount: 0, busExtraStatus: '', notes: 'Day Use', isDayUse: true, responsibleMember: String(C ?? ''), pending: ['Dia e valor não informados na planilha'] });
    }
    if (regs.some(r => r.isDayUse)) out.ask.push({ id: 'dayuse', text: `CO: ${regs.filter(r => r.isDayUse).length} pessoas de Day Use sem dia nem valor na planilha. Entram sem valor e sem cobrança, marcadas como pendentes.` });
  }
  for (const r of regs) r.amount = Math.max(r.amount, r.pendingAmount);
  const unknown = out.alerts.filter(a => a.type === 'valor' && a.where.startsWith(spec.label)).length;
  if (unknown) out.ask.push({ id: 'valor-viagem', text: `${spec.label}: ${unknown} inscritos têm só o nome do arquivo do comprovante no lugar do valor. Entram com o valor que der para ler (às vezes R$ 0,00), marcados como pendentes.` });
  if (!co) out.ask.push({ id: 'ip-quitado', text: `IP: a planilha não marca parcela por parcela quem pagou. Entram como quitados (menos quem está escrito que deve e a taxa de ônibus sem confirmação), com a observação "conferir quitação".${unclear ? ` ${unclear} parcelas futuras não têm observação.` : ''}` });
  out.trips.push({ externalRef: 'tes2026:trip:' + spec.slug, name: spec.name, slug: spec.slug + '-2026', registrations: regs, unmatched });
  out.totals[`${spec.label}: inscritos`] = regs.length;
  out.totals[`${spec.label}: valor dos pacotes`] = sum(regs, r => r.amount);
  out.totals[`${spec.label}: em aberto (parcelas)`] = sum(regs, r => r.pendingAmount);
  out.totals[`${spec.label}: taxa de ônibus pendente`] = sum(regs.filter(r => r.busExtraStatus === 'Pendente'), r => r.busExtraAmount);
}

/* ---------- Lojinha ---------- */
function shopOrders(cells, out) {
  const ref = refs('pedido');
  let empty = 0;
  for (const r of rowsOf(cells, 'EXTPedidos')) {
    const { B, C, D, E, F, G, H, J, L } = r.c;
    if (r.n < 3 || !C) continue;
    const total = money(E);
    if (!D && total === null) { empty++; out.skipped.push({ where: `EXTPedidos linha ${r.n}`, text: 'Linha sem produto e sem valor' }); continue; }
    if (total === null) out.alerts.push({ type: 'valor', where: `EXTPedidos linha ${r.n}`, text: `${C}: pedido sem valor` });
    const pending = [G, H, J, L].some(owes);
    out.orders.push({ externalRef: ref(C, D, String(F ?? ''), String(total)), row: r.n, buyer: String(C).trim(), turma: String(B ?? ''), item: String(D ?? '').trim(), total: total || 0, date: date(F), payment: String(G ?? ''), pending, installments: [], proofName: /\.(jpe?g|png|pdf)$/i.test(String(H ?? '')) ? String(H) : '' });
  }
  let linked = 0, orphan = 0;
  for (const r of rowsOf(cells, 'Pedidos 2026 parcela')) {
    const { C, D, E } = r.c;
    if (r.n < 3 || !C || money(E) === null) continue;
    const same = out.orders.filter(o => personKey(o.buyer) === personKey(C) && !o.installments.length);
    const order = same.find(o => fold(o.item) === fold(D) && cents(o.total) === cents(money(E))) || same.find(o => fold(o.item) === fold(D)) || same.find(o => cents(o.total) === cents(money(E)));
    const parcels = [['H', 'I'], ['J', 'K'], ['L', 'M']].map(([d, v]) => ({ when: r.c[d], amount: money(r.c[v]) })).filter(p => p.amount > 0 && p.amount < 5000); // valores acima disso são datas digitadas na coluna errada
    if (!parcels.length) continue;
    if (!order) { orphan++; out.alerts.push({ type: 'parcela', where: `Pedidos parcela linha ${r.n}`, text: `Parcelas de ${C} (${D}) sem pedido correspondente` }); continue; }
    linked++;
    order.installments = parcels.map((p, i) => ({ n: i + 1, amount: p.amount, due: date(p.when) || order.date, status: owes(p.when) || owes(r.c.G) && i === parcels.length - 1 ? 'Pendente' : 'Pago' }));
    const planned = sum(order.installments, i => i.amount);
    if (planned !== order.total) out.alerts.push({ type: 'parcela', where: `Pedidos parcela linha ${r.n}`, text: `${C}: parcelas somam ${brl(planned)} e o pedido é ${brl(order.total)}` });
    order.pending = order.installments.some(i => i.status === 'Pendente');
  }
  out.totals['Pedidos: quantidade'] = out.orders.length;
  out.totals['Pedidos: valor'] = sum(out.orders, o => o.total);
  out.totals['Pedidos: com cronograma de parcelas'] = linked;
  out.totals['Pedidos: em aberto'] = out.orders.filter(o => o.pending).length;
}

function purchases(cells, out) {
  const ref = refs('compra');
  let month = 0, sheetTotal = null;
  for (const r of rowsOf(cells, 'Lojinha_Pag')) {
    const { A, B, C, H, I } = r.c;
    if (monthOf(A)) month = monthOf(A);
    if (!B) { if (money(I) !== null) sheetTotal = money(I); continue; }
    const cost = money(C);
    if (cost === null || r.n < 3) continue;
    const freight = typeof H === 'number' ? H : money(String(H ?? '').match(/R\$\s*[\d.,]+/)?.[0]) || 0;
    out.purchases.push({ externalRef: ref(B, String(cost)), name: String(B).trim(), cost, freight, date: `2026-${String(month || 1).padStart(2, '0')}-01` });
  }
  out.totals['Fornecedores: produtos'] = sum(out.purchases, p => p.cost);
  out.totals['Fornecedores: frete'] = sum(out.purchases, p => p.freight);
  out.totals['Fornecedores: custo total'] = real(cents(out.totals['Fornecedores: produtos']) + cents(out.totals['Fornecedores: frete']));
  if (sheetTotal !== null) out.ask.push({ id: 'custo-lojinha', text: `Custo da lojinha: a planilha mostra ${brl(sheetTotal)}; somando todos os produtos e fretes dá ${brl(out.totals['Fornecedores: custo total'])}. Entram os valores das linhas.` });
}

/* ---------- Esportes ---------- */
function sports(cells, out) {
  const rows = rowsOf(cells, 'Esportes_Pag'), ref = refs('esporte');
  const amountIn = v => typeof v === 'number' ? v : money(String(v ?? '').match(/R\$\s*[\d.]+(?:,\d+)?/)?.[0]);
  let month = 0, team = '';
  const checks = [];
  let running = [];
  for (let i = 0; i < rows.length; i++) {
    const { A, B, C, E, G } = rows[i].c;
    if (/^material/.test(fold(A))) break;
    if (monthOf(A)) { month = monthOf(A); team = ''; running = []; }
    if (/^total/.test(fold(B))) { const sheet = money(C), mine = sum(running, x => x.amount); if (sheet !== null && sheet !== mine) checks.push(`${MONTHS[month - 1]}: planilha ${brl(sheet)}, linhas ${brl(mine)}`); continue; }
    if (B && !/^r\$/i.test(B)) team = String(B).trim();
    const subtotal = /^total/.test(fold(rows[i + 1]?.c.B)) && !B;
    if (!month || subtotal) continue;
    for (const [type, v] of [['Treinador', C], ['Quadra', E], ['Amistoso', G]]) {
      const amount = amountIn(v);
      if (!(amount > 0)) continue;
      const item = { externalRef: ref(MONTHS[month - 1], team, type, String(amount)), type, team, desc: `${type} — ${team || 'Geral'}`, party: team || 'Geral', amount, date: `2026-${String(month).padStart(2, '0')}-28`, row: rows[i].n };
      out.sportCosts.push(item); running.push(item);
    }
  }
  const start = rows.findIndex(r => /^material/.test(fold(r.c.A)));
  if (start >= 0) {
    const tail = rows.slice(start + 1);
    const items = tail.filter(r => r.c.D && money(r.c.H) !== null).map(r => `${r.c.C} × ${r.c.D}`);
    const paid = tail.map(r => money(r.c.I)).filter(v => v !== null).pop();
    if (paid) {
      out.sportCosts.push({ externalRef: ref('material', String(paid)), type: 'Material', team: '', desc: `Material esportivo 2026 (${items.join(', ')})`.slice(0, 300), party: 'Fornecedores diversos', amount: paid, date: '2026-12-01', row: rows[start].n });
      out.ask.push({ id: 'material', text: `Material esportivo: a lista soma ${brl(money(tail.map(r => r.c.H).filter(v => typeof v === 'number').pop()) || 0)} e o valor pago é ${brl(paid)}. Entra o valor pago, sem loja (a planilha não informa).` });
    }
  }
  if (checks.length) out.ask.push({ id: 'esportes-total', text: `Esportes: totais mensais que não batem com as linhas (${checks.join('; ')}).` });
  out.totals['Esportes: lançamentos'] = out.sportCosts.length;
  out.totals['Esportes: valor'] = sum(out.sportCosts, c => c.amount);
}

/* ---------- Eventos ---------- */
const EVENTS = [
  [/marco/, 'Litrões T78', '2026-03-27'], [/junho/, 'Collab Turuna', '2026-06-13'], [/julho/, 'Arraiá Metralha', '2026-07-18'],
  [/ago\/set/, 'Calourada Musiva', '2026-09-05'], [/agosto/, 'Litrões T79', '2026-08-28'], [/nov\/dez/, 'Open 90 Litrões', '2026-11-28']
];
function events(cells, out) {
  const ref = refs('evento');
  let current = null;
  for (const r of rowsOf(cells, 'Eventos_Pag')) {
    const { A, B, C } = r.c;
    const match = A !== undefined && typeof A === 'string' && EVENTS.find(([re]) => re.test(fold(A)));
    if (match && (!current || current.name !== match[1]) && !out.events.some(e => e.name === match[1])) { current = { externalRef: 'tes2026:event:' + hash(match[1]), name: match[1], date: match[2], transactions: [], sheetResult: null }; out.events.push(current); }
    if (!current) continue;
    for (const v of [r.c.A, r.c.E]) if (typeof v === 'number' && Math.abs(v) < 40000) current.lastNumber = v;
    const value = money(C);
    if (B && value !== null && value !== 0 && typeof B === 'string' && !/^(descricao|tesouraria)/.test(fold(B))) {
      const expense = value < 0 || /^(pgto|pagamento|compra|entrada aluguel|parcela)/.test(fold(B));
      current.transactions.push({ externalRef: ref(current.name, B, String(value)), kind: expense ? 'out' : 'in', desc: String(B).trim(), amount: Math.abs(value), date: current.date, row: r.n });
    } else if (typeof B === 'number') current.sheetResult = B;
  }
  for (const e of out.events) {
    const income = sum(e.transactions.filter(t => t.kind === 'in'), t => t.amount), costs = sum(e.transactions.filter(t => t.kind === 'out'), t => t.amount), result = real(cents(income) - cents(costs));
    const sheet = e.name === 'Calourada Musiva' || e.name === 'Open 90 Litrões' ? e.lastNumber : e.sheetResult;
    out.totals[`${e.name}: resultado`] = result;
    if (sheet !== undefined && sheet !== null && Math.abs(sheet - result) >= 0.01) out.ask.push({ id: 'evento-total', text: `${e.name}: a planilha mostra ${brl(sheet)} e as linhas dão ${brl(result)} (receitas ${brl(income)}, despesas ${brl(costs)}). Entram as linhas.` });
    delete e.lastNumber;
  }
}

export function parseWorkbook(cells, opts = {}) {
  const out = { transactions: [], members: [], receivables: [], trips: [], orders: [], purchases: [], sportCosts: [], events: [], alerts: [], ask: [], skipped: [], totals: {} };
  const options = { today: opts.today || new Date().toISOString().slice(0, 10), keepLot: opts.keepLot || '' };
  cashBook(cells, out);
  memberships(cells, out);
  trip(cells, out, { tab: 'IP', slug: 'ip', label: 'IP Pantanal', name: 'Intermed Pantanal 2026' }, options);
  trip(cells, out, { tab: 'CO', slug: 'co', label: 'Intermed CO', name: 'Intermed Centro-Oeste 2026' }, options);
  shopOrders(cells, out);
  purchases(cells, out);
  sports(cells, out);
  events(cells, out);
  return out;
}

/* Junta no estado atual sem apagar nada: o que já tem o mesmo externalRef é ignorado. */
export function mergeInto(state, data, { newId, now = new Date().toISOString(), accountBalance = null } = {}) {
  const next = JSON.parse(JSON.stringify(state)), added = {}, kept = {};
  const list = (obj, key) => (obj[key] ||= []);
  const put = (target, ref, build, label) => {
    let row = target.find(x => x.externalRef === ref);
    if (row) { kept[label] = (kept[label] || 0) + 1; return row; }
    row = { ...build(), externalRef: ref }; target.push(row); added[label] = (added[label] || 0) + 1; return row;
  };
  const account = (key, name, isSubcash) => put(list(next, 'accounts'), 'tes2026:conta:' + key, () => ({ id: newId('acc'), name, type: 'Caixa', kind: isSubcash ? 'cash' : 'bank', isSubcash, active: true, balance: 0, bank: '', pixKey: '', notes: 'Criada pela importação da planilha 2026' }), 'Contas');
  const accounts = { geral: account('geral', 'Conta Metralha (planilha 2026)', false), bateria: account('bateria', 'Caixa Bateria', true) };
  for (const t of data.transactions) {
    const acc = accounts[t.account];
    put(list(next, 'transactions'), t.externalRef, () => {
      acc.balance = real(cents(acc.balance) + cents(t.amount));
      return { id: newId('tx'), date: t.date, desc: t.desc, category: t.category, account: acc.name, accountId: acc.id, toAccountId: '', toAccount: '', type: t.amount >= 0 ? 'Receita' : 'Despesa', kind: t.kind, amount: t.amount,
        notes: [t.pending ? `PENDENTE: ${t.pending}` : '', t.proofName ? `Comprovante na planilha: ${t.proofName}` : 'Sem comprovante'].filter(Boolean).join(' · '), proofName: t.proofName, receiptStatus: t.proofName ? 'Anexar arquivo' : 'Sem comprovante', attachment: '', origin: 'importacao:tes2026', createdAt: now };
    }, 'Lançamentos');
  }
  // O saldo do banco não está na planilha; a soma do histórico não serve de saldo.
  if (added.Contas) {
    accounts.geral.balance = accountBalance ?? 0;
    if (accountBalance === null) accounts.geral.notes = 'Saldo real pendente: não está na planilha';
  }

  const people = list(next, 'members');
  for (const p of data.members) {
    let m = people.find(x => x.externalRef === 'tes2026:membro:' + hash(p.key)) || people.find(x => personKey(x.name) === p.key);
    if (!m) {
      const last = p.memberships.map(x => x.date).filter(Boolean).sort();
      const monthly = p.memberships.every(x => x.kind === 'Egresso Mensal') && last.length;
      m = put(people, 'tes2026:membro:' + hash(p.key), () => ({ id: newId('m'), name: p.name, turma: p.turma, cpf: '', email: '', phone: '', socio: p.memberships.some(x => !x.pending), status: 'Ativo', planId: '', plan: p.memberships.at(-1).kind, since: last[0] || '', validUntil: monthly ? new Date(Date.parse(last.at(-1)) + 31 * 86400000).toISOString().slice(0, 10) : '2026-12-31', history: [], isAdmin: false, memberships: [] }), 'Sócios');
    }
    for (const x of p.memberships) put(list(m, 'memberships'), x.externalRef, () => ({ id: newId('mb'), kind: x.kind, planId: '', planName: x.kind, start: x.date, end: '2026-12-31', amount: x.amount, at: now, by: 'Importação 2026', payment: x.payment }), 'Períodos de associação');
  }
  for (const r of data.receivables) put(list(next, 'paymentLinks'), r.externalRef, () => ({ id: newId('lk'), code: newId('PG'), title: r.title, amount: r.amount, due: '', status: 'Pendente', category: r.category, payerName: r.payer, payerWhatsapp: '', createdAt: now }), 'Pendências em A receber');

  for (const t of data.trips) {
    const trip = put(list(next, 'trips'), t.externalRef, () => ({ id: newId('trip'), name: t.name, slug: t.slug, kind: 'Intermed', city: '', year: 2026, published: false, active: false, packages: [], addons: [], buses: [], rooms: [], registrations: [], transactions: [], tasks: [], maxInstallments: 12, createdAt: now }), 'Viagens');
    for (const r of t.registrations) put(list(trip, 'registrations'), r.externalRef, () => {
      const paid = real(cents(r.amount) - cents(r.pendingAmount));
      const reg = { id: newId('reg'), code: newId('TES'), createdAt: now, channel: 'Importado', status: r.pendingAmount ? 'Pendente' : 'Confirmada', packageId: '', addons: [], socio: false, docs: {}, committeeStatus: 'Não enviado', busId: '', seat: '', roomId: '', checkin: {}, history: [], modalities: [], gender: '', shirtSize: '', emergencyName: '', emergencyPhone: '', healthNotes: '',
        payments: paid > 0 ? [{ id: newId('pay'), amount: paid, method: 'Importado', date: now.slice(0, 10), note: 'Planilha 2026' }] : [] };
      for (const k of ['name', 'turma', 'cpf', 'rg', 'lot', 'category', 'whatsapp', 'email', 'birth', 'amount', 'installments', 'facialOk', 'rebateAmount', 'rebateType', 'busExtraAmount', 'busExtraStatus', 'notes', 'isDayUse', 'responsibleMember']) reg[k] = r[k];
      if (r.pending.length) { reg.pendingNotes = r.pending; reg.notes = [`PENDENTE: ${r.pending.join('; ')}`, r.notes].filter(Boolean).join(' · '); }
      // Uma parcela só para o que está em aberto, para o vencimento ficar certo em A receber.
      if (r.pendingAmount) { reg.installments = 1; if (r.pendingDue) reg.charges = { 1: { due: r.pendingDue } }; }
      return reg;
    }, 'Inscrições');
  }

  for (const o of data.orders) put(list(next, 'orders'), o.externalRef, () => ({ id: newId('ord'), code: newId('TES'), buyer: o.buyer, customer: o.buyer, turma: o.turma, items: o.item, lineItems: [], total: o.total, subtotal: o.total, discount: 0, payment: o.payment, channel: 'Importado', status: o.pending ? 'Pendente' : 'Aprovado', createdAt: (o.date || now.slice(0, 10)) + 'T12:00:00.000Z', date: o.date, ...(o.pending ? {} : { paidAt: o.date || now.slice(0, 10) }), ...(o.installments.length ? { installments: o.installments } : {}), proofName: o.proofName }), 'Pedidos');

  for (const p of data.purchases) put(list(next, 'purchaseOrders'), p.externalRef, () => ({ id: newId('po'), code: newId('CP'), supplierId: '', supplierName: p.name, status: 'Recebido', due: p.date, completedDate: p.date, createdAt: now, freight: p.freight, notes: 'Planilha 2026 (o pagamento já está no extrato)', items: [{ productId: '', name: p.name, option: '', color: '', qty: 1, received: 1, cost: p.cost }], history: [] }), 'Pedidos a fornecedores');

  // Sem lançamento próprio no caixa: o dinheiro já está no extrato e contaria duas vezes.
  for (const c of data.sportCosts) {
    const team = (next.sports || []).find(s => fold(c.team).split(/[ (]/)[0] && fold(s.name).startsWith(fold(c.team).split(/[ (]/)[0]));
    put(list(next, 'sportCosts'), c.externalRef, () => ({ id: newId('spc'), type: c.type, teamId: team?.id || '', desc: c.desc, party: c.party, date: c.date, amount: c.amount, attachment: '', createdAt: now, by: 'Importação 2026' }), 'Custos de esportes');
  }
  for (const e of data.events) {
    const ev = put(list(next, 'events'), e.externalRef, () => ({ id: newId('ev'), name: e.name, startAt: e.date + 'T22:00', endAt: e.date + 'T23:59', location: '', description: '', image: '', published: false, showInStore: false, salesEnabled: false, ticketTypes: [], combos: [], orders: [], promoters: [], doorStaff: [], transactions: [] }), 'Eventos');
    for (const t of e.transactions) put(list(ev, 'transactions'), t.externalRef, () => ({ id: newId('et'), kind: t.kind, desc: t.desc, amount: t.amount, date: t.date, category: 'Outros', accountId: '', toAccountId: '', attachment: '' }), 'Receitas e despesas de eventos');
  }
  return { state: next, added, kept };
}

export function report(data, merged) {
  const lines = ['RELATÓRIO DE PRÉVIA — Planilha Tesouraria 2026', ''];
  if (merged) {
    lines.push('SERIA CRIADO:', ...Object.entries(merged.added).map(([k, v]) => `  ${k}: ${v}`));
    if (Object.keys(merged.kept).length) lines.push('JÁ EXISTE (ignorado):', ...Object.entries(merged.kept).map(([k, v]) => `  ${k}: ${v}`));
  }
  lines.push('', 'TOTAIS CALCULADOS:', ...Object.entries(data.totals).map(([k, v]) => `  ${k}: ${/quantidade|inscritos|lan.amentos|cronograma|Pedidos: em aberto/.test(k) ? v : brl(v)}`));
  lines.push(`  Lançamentos sem comprovante: ${data.transactions.filter(t => !t.proofName).length} de ${data.transactions.length}`);
  lines.push('', `COMO FICAM AS DÚVIDAS, SEGUINDO A PLANILHA (${data.ask.length}):`, ...data.ask.map((a, i) => `  ${i + 1}. ${a.text}`));
  lines.push('', `PENDÊNCIAS (${data.alerts.length}):`, ...data.alerts.map(a => `  - [${a.type}] ${a.where}: ${a.text}`));
  const open = data.receivables.map(r => `  - ${r.payer}: ${brl(r.amount)} (${r.title})`);
  lines.push('', `COBRANÇAS AVULSAS EM A RECEBER (${open.length}):`, ...open);
  lines.push('', `IGNORADOS (${data.skipped.length}):`, ...data.skipped.map(a => `  - ${a.where}: ${a.text}`));
  return lines.join('\n');
}
