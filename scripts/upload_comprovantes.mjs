#!/usr/bin/env node
// Envia uma pasta de comprovantes para o bucket privado e liga cada um ao seu lançamento.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, extname, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { connect } from './lib/supabase.mjs';
import { targets, match } from './lib/comprovantes-core.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { 'dry-run': { type: 'boolean' }, apply: { type: 'boolean' }, saida: { type: 'string', default: 'migracao-saida' } } });
const folder = positionals[0];
if (!folder || values.apply && values['dry-run']) { console.error('Uso: node scripts/upload_comprovantes.mjs <pasta> [--dry-run | --apply]'); process.exit(1); }
const db = connect();
if (!db) { console.error('Defina SUPABASE_SERVICE_ROLE_KEY no terminal (a prévia também precisa ler os lançamentos).'); process.exit(1); }

const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.name.startsWith('.') ? [] : e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);
const MAGIC = [[[0xff, 0xd8, 0xff], 'image/jpeg', 'jpg'], [[0x89, 0x50, 0x4e, 0x47], 'image/png', 'png'], [[0x25, 0x50, 0x44, 0x46, 0x2d], 'application/pdf', 'pdf']];
const sniff = b => MAGIC.find(([sig]) => sig.every((v, i) => b[i] === v));

/* Imagens acima de 1200px viram JPEG 0.82 (usa o "sips" do macOS; em outro sistema vai o original). */
function shrink(path, bytes, mime) {
  if (mime === 'application/pdf' || process.platform !== 'darwin') return { bytes, mime };
  const size = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', path]).toString().match(/\d+(?=\s*$)/gm)?.map(Number) || [];
  if (Math.max(0, ...size) <= 1200) return { bytes, mime };
  const dir = mkdtempSync(join(tmpdir(), 'comp-')), out = join(dir, 'c.jpg');
  try {
    execFileSync('sips', ['-Z', '1200', '-s', 'format', 'jpeg', '-s', 'formatOptions', '82', path, '--out', out], { stdio: 'ignore' });
    return { bytes: readFileSync(out), mime: 'image/jpeg' };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const row = await db.workspace();
const list = targets(row.data);
const csv = [['arquivo', 'situacao', 'como', 'tipo', 'data', 'valor', 'lancamento']];
let linked = 0;
for (const path of walk(folder)) {
  const name = relative(folder, path), original = readFileSync(path), kind = sniff(original);
  if (!kind || !/^\.(jpe?g|png|pdf)$/i.test(extname(path)) || original.length > 10 * 1048576) { csv.push([name, 'ignorado', 'tipo não aceito ou acima de 10 MB']); continue; }
  const { target, how } = match(name.split('/').pop(), list);
  const { bytes, mime } = shrink(path, original, kind[1]);
  const sha = createHash('sha256').update(bytes).digest('hex');
  const storagePath = `org-metralha/tesouraria/2026/${sha}.${mime === 'application/pdf' ? 'pdf' : mime === 'image/png' ? 'png' : 'jpg'}`;
  if (values.apply) await db.upload(storagePath, bytes, mime);
  if (target) {
    linked++;
    list.splice(list.indexOf(target), 1);
    const pointer = { storagePath, mimeType: mime, fileName: name.split('/').pop() };
    if (target.kind === 'Extrato') { target.row.attachment = pointer; target.row.receiptStatus = 'Anexado'; } else target.row.proof = pointer;
  }
  csv.push([name, target ? 'vinculado' : 'vincular no painel', how, target?.kind || '', target?.date || '', target?.amount ?? '', target?.label || '']);
}
mkdirSync(values.saida, { recursive: true });
// Aspas e prefixo evitam que um nome de arquivo vire fórmula ao abrir no Excel.
const cell = v => { const s = String(v ?? ''); return `"${(/^[=+\-@]/.test(s) && typeof v !== 'number' ? "'" + s : s).replace(/"/g, '""')}"`; };
writeFileSync(join(values.saida, 'relatorio-comprovantes.csv'), '﻿' + csv.map(r => r.map(cell).join(';')).join('\n'));
console.log(`${linked} vinculados, ${csv.length - 1 - linked} para conferir. Relatório: ${join(values.saida, 'relatorio-comprovantes.csv')}`);
if (!values.apply) { console.log('Prévia: nada foi enviado nem gravado.'); process.exit(0); }
const backup = join(values.saida, `backup-workspace-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
writeFileSync(backup, JSON.stringify(row), { flag: 'wx' });
await db.save(row.data, row.updated_at);
console.log(`Gravado. Backup anterior em ${backup}`);
