// Lê um .xlsx sem dependências: devolve { aba: { linha: { coluna: valor } } }.
import { inflateRawSync } from 'node:zlib';

function unzip(buf) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Arquivo .xlsx inválido');
  const files = new Map();
  let at = buf.readUInt32LE(end + 16);
  for (let i = 0, n = buf.readUInt16LE(end + 10); i < n; i++) {
    const method = buf.readUInt16LE(at + 10), size = buf.readUInt32LE(at + 20), nameLen = buf.readUInt16LE(at + 28), local = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    files.set(name, () => (method === 8 ? inflateRawSync(raw) : raw).toString('utf8'));
    at += 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  return files;
}

const decode = s => s.replace(/&(lt|gt|quot|apos|amp|#x?[0-9a-f]+);/gi, (_, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[e.toLowerCase()] ?? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))));
const texts = xml => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => decode(m[1])).join('');
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

export function readCells(buf) {
  const files = unzip(buf), read = name => files.get(name)?.() ?? '';
  const shared = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => texts(m[1]));
  const rels = new Map([...read('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s[^>]*>/g)].map(m => [attr(m[0], 'Id'), attr(m[0], 'Target').replace(/^\/?(xl\/)?/, 'xl/')]));
  const out = {};
  for (const sheet of read('xl/workbook.xml').matchAll(/<sheet\s[^>]*>/g)) {
    const rows = {};
    for (const m of read(rels.get(attr(sheet[0], 'r:id'))).matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const [, head, body = ''] = m, ref = attr(' ' + head, 'r'), type = attr(' ' + head, 't');
      const raw = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let value = raw === undefined ? texts(body) : type === 's' ? shared[Number(raw)] : type === 'str' || type === 'e' || type === 'b' ? decode(raw) : Number(raw);
      if (typeof value === 'string') value = value.trim();
      if (value === '' || value === undefined) continue;
      const [, col, row] = ref.match(/^([A-Z]+)(\d+)$/);
      (rows[row] ||= {})[col] = value;
    }
    out[decode(attr(sheet[0], 'name'))] = rows;
  }
  return out;
}
