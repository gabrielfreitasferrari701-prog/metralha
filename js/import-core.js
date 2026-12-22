/* Leitura e validação de planilhas (.xlsx/.csv/.ofx) antes de gravar qualquer coisa. */
export const IMPORT_LIMIT = 3000;
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const pad = (n) => String(n).padStart(2, '0');

export function parseImportDate(v) {
  const s = String(v ?? '').trim();
  let y, m, d, x;
  if ((x = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) [, y, m, d] = x;
  else if ((x = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2}|\d{4})$/))) [, d, m, y] = x;
  else if (/^\d{5}(\.\d+)?$/.test(s) && +s > 30000 && +s < 70000) { const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 86400000); y = t.getUTCFullYear(); m = t.getUTCMonth() + 1; d = t.getUTCDate(); }
  else return '';
  y = +y < 100 ? 2000 + +y : +y; m = +m; d = +d;
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y <= 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : '';
}

/* null = vazio ou ilegível. Aceita "1.234,56", "-50", "R$ 10,00" e "(10,00)". */
export function parseImportAmount(v) {
  let s = String(v ?? '').replace(/R\$|\s/g, '');
  if (!s) return null;
  const negative = /^\(.*\)$|^-|-$/.test(s);
  s = s.replace(/[()+-]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Math.round(Number(s) * 100) / 100;
  return negative ? -n : n;
}

const HEADERS = { date: /^(data|dt|date)/, desc: /^(descri|historico|lancamento|memo|nome)/, amount: /^(valor|amount|quantia)/, type: /^(tipo|natureza|d\/c)/, cpf: /^cpf/, category: /^categoria/ };

function columnsOf(matrix) {
  for (let r = 0; r < Math.min(matrix.length, 10); r++) {
    const cells = (matrix[r] || []).map(norm), cols = {};
    for (const [key, re] of Object.entries(HEADERS)) { const i = cells.findIndex(c => re.test(c)); if (i >= 0) cols[key] = i; }
    if (cols.date !== undefined && cols.amount !== undefined) return { cols, start: r + 1 };
  }
  return { cols: { date: 0, desc: 1, amount: 2 }, start: 0 };
}

/* Cada linha preenchida vira { line, date, desc, amount, cpf, category, errors }. */
export function rowsFromMatrix(matrix) {
  const { cols, start } = columnsOf(matrix);
  const cell = (row, key) => cols[key] === undefined ? '' : String(row[cols[key]] ?? '').trim();
  const out = [];
  for (let r = start; r < matrix.length; r++) {
    const row = matrix[r] || [];
    if (!row.some(c => String(c ?? '').trim())) continue;
    const date = parseImportDate(cell(row, 'date')), desc = cell(row, 'desc').slice(0, 200), type = norm(cell(row, 'type'));
    let amount = parseImportAmount(cell(row, 'amount'));
    if (amount && /^(saida|despesa|debito|pagamento|d$)/.test(type)) amount = -Math.abs(amount);
    const rawCpf = cell(row, 'cpf'), cpf = rawCpf.replace(/\D/g, '');
    const errors = [];
    if (!date) errors.push(cell(row, 'date') ? 'Data inválida' : 'Data vazia');
    if (!desc) errors.push('Descrição vazia');
    if (!amount) errors.push('Valor vazio ou inválido');
    if (rawCpf && cpf.length !== 11) errors.push('CPF precisa ter 11 dígitos');
    out.push({ line: r + 1, date, desc, amount: amount || 0, cpf, category: cell(row, 'category'), errors });
  }
  return out;
}

export const importKey = (p) => p.fitid ? 'id:' + p.fitid : `${String(p.date || '').slice(0, 10)}|${Math.round(Number(p.amount) * 100)}|${norm(p.desc)}`;

/* Marca repetidos contra o que já existe na conta e dentro do próprio arquivo. */
export function classifyImport(rows, existing) {
  const seen = new Set(existing.map(importKey));
  return rows.map(p => {
    if (p.errors?.length) return { ...p, status: 'erro' };
    const key = importKey(p);
    if (seen.has(key)) return { ...p, status: 'repetido' };
    seen.add(key);
    return { ...p, status: 'ok' };
  });
}
