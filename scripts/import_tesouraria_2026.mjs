#!/usr/bin/env node
// Prévia (padrão) ou gravação da planilha da Tesouraria 2026. Ver README-MIGRACAO.md.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { parseWorkbook, mergeInto, report, money } from './lib/tesouraria-core.mjs';
import { readCells } from './lib/xlsx.mjs';
import { connect } from './lib/supabase.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  'dry-run': { type: 'boolean' }, apply: { type: 'boolean' }, 'manter-lote': { type: 'string' }, 'saldo-conta': { type: 'string' }, saida: { type: 'string', default: 'migracao-saida' }
} });
if (!positionals[0]) { console.error('Uso: node scripts/import_tesouraria_2026.mjs planilha.xlsx [--dry-run | --apply]'); process.exit(1); }
if (values.apply && values['dry-run']) { console.error('Use --dry-run ou --apply, não os dois.'); process.exit(1); }
const balance = values['saldo-conta'] === undefined ? null : money(values['saldo-conta']);
if (values['saldo-conta'] !== undefined && balance === null) { console.error('--saldo-conta inválido. Exemplo: --saldo-conta 1234,56'); process.exit(1); }

const data = parseWorkbook(readCells(readFileSync(positionals[0])), { keepLot: values['manter-lote'] });
const db = connect();
if (values.apply && !db) { console.error('Para gravar, defina SUPABASE_SERVICE_ROLE_KEY no terminal.'); process.exit(1); }
const row = db ? await db.workspace() : null;
const newId = prefix => `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
const merged = mergeInto(row?.data || {}, data, { newId, accountBalance: balance });

mkdirSync(values.saida, { recursive: true });
const text = report(data, merged) + (row ? '' : '\n\nSem acesso ao banco: a prévia compara com um banco vazio.');
writeFileSync(join(values.saida, 'relatorio-previa.txt'), text);
console.log(text);

if (!values.apply) { console.log('\nNada foi gravado.'); process.exit(0); }
const backup = join(values.saida, `backup-workspace-${new Date().toISOString().slice(0, 10)}.json`);
let file = backup;
for (let i = 2; ; i++) {
  try { writeFileSync(file, JSON.stringify(row), { flag: 'wx' }); break; }
  catch (err) { if (err.code !== 'EEXIST') throw err; file = backup.replace('.json', `-${i}.json`); }
}
console.log(`\nBackup salvo em ${file}`);
await db.save(merged.state, row.updated_at);
console.log('Importação gravada.');
