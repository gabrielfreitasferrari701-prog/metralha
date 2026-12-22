/* Espelho automático na planilha "Metralha Automática Site" (Google Sheets).
   Monta uma linha por registro e manda para a planilha só o que mudou desde o último envio; comprovantes vão junto.
   O endereço, a chave e o liga/desliga ficam em state.sheetSync (dados privados do painel), nunca no código. */
import { getProofSignedUrl } from './supabase.js';
import { isStoredProof, proofKey } from './proofs.js';
import { phoneIndex, dialable } from './person-core.js';
import { personKey } from './comprovantes-core.js';
import { cachedPlans, proofUrl } from './especial-core.js';

export const SPECIAL_TAB = '🔒 Parcelamentos';
// Linhas do parcelamento especial nunca são marcadas como removidas: cancelar é só uma situação.
const isSpecial = (tab, id) => tab === SPECIAL_TAB || String(id).startsWith('especial:');

const MEMO_KEY = 'metralha_sheet_sync_v1';
const MAX_ROWS = 120;              // o robô grava linha a linha: lotes curtos não estouram o tempo dele
const MAX_BATCH = 3.5 * 1048576;         // ~3,5 MB por envio

const str = (v) => (v === undefined || v === null ? '' : String(v));
const num = (v) => Math.round(Number(v || 0) * 100) / 100;
const digits = (v) => str(v).replace(/\D/g, '');
const isData = (v) => (typeof v === 'string' && /^data:/.test(v)) || isStoredProof(v);
const validCpf = (v) => { const c = digits(v); if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false; return [9, 10].every(n => { let t = 0; for (let i = 0; i < n; i++) t += +c[i] * (n + 1 - i); return (t * 10) % 11 % 10 === +c[n]; }); };
const toDataUrl = (blob) => new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = fail; r.readAsDataURL(blob); });
/* Comprovante guardado no Storage: baixa com link temporário só na hora de enviar. */
async function loadFile(f) {
  if (!f.data && (f.stored || f.special)) {
    // Um arquivo que não baixa não trava o resto: a linha vai sem ele e é reenviada depois.
    try { const res = await fetch(f.special ? await proofUrl(f.special) : await getProofSignedUrl(f.stored.storagePath)); if (res.ok) f.data = await toDataUrl(await res.blob()); } catch {}
    f.failed = !f.data;
  }
  return f.data;
}
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + s.length.toString(36); }

function loadMemo() { try { return JSON.parse(localStorage.getItem(MEMO_KEY) || '{}'); } catch { return {}; } }
function saveMemo(m) { try { localStorage.setItem(MEMO_KEY, JSON.stringify(m)); } catch {} }

/* Tudo que se sabe de uma pessoa, juntando pelo CPF, e-mail ou WhatsApp com o cadastro de membros. */
function personIndex(state) {
  const idx = new Map();
  for (const m of state.members || []) for (const k of [digits(m.cpf), str(m.email).toLowerCase(), digits(m.phone).slice(-9)]) if (k && k.length > 4) idx.set(k, m);
  return (p) => { for (const k of [digits(p.cpf), str(p.email).toLowerCase(), digits(p.whats).slice(-9)]) { const m = k && idx.get(k); if (m) return m; } return null; };
}

export function buildSheetRows(state, plans = []) {
  const rows = [], files = {};
  const findMember = personIndex(state);
  const file = (data, name, meta = {}) => { if (!isData(data)) return null; const stored = isStoredProof(data); const h = stored ? hash(proofKey(data)) : hash(data); files[h] = { ...(stored ? { stored: data, data: '' } : { data }), name, ...meta, ...(files[h] || {}) }; return { file: h }; };
  const phones = phoneIndex(state, () => true);
  /* meta do arquivo: de quem é (pasta da pessoa no Drive), de que parte do site veio, quando e quanto */
  const meta = (p, secao, ref, at, valor) => ({ pessoa: { nome: p.nome || 'Diretoria (sem pessoa)', cpf: p.cpf || '', whats: p.whats || '', email: p.email || '', turma: p.turma || '', socio: p.socio || '' }, secao, ref: str(ref), at: str(at), valor: valor === '' ? '' : num(valor) });
  const person = (p) => {
    const m = findMember(p) || {};
    const cpf = p.cpf || m.cpf || '', whats = dialable(p.whats) || dialable(m.phone) || phones.get(personKey(p.nome || m.name)) || '';
    return { nome: p.nome || m.name || '', cpf: validCpf(cpf) ? cpf : '', whats: whats.slice(2), email: p.email || m.email || '', turma: p.turma || m.turma || '',
      socio: p.socio !== undefined ? (p.socio ? 'Sim' : 'Não') : (m.socio ? 'Sim' : m.id ? 'Não' : '') };
  };
  const add = (tab, id, data, proof, proofName, comp) => {
    const img = file(proof, proofName, meta(data, comp.origem, comp.ref, data.data || data.pagaEm || data.vencimento || '', comp.valor));
    rows.push({ tab, id: str(id), data: { ...data, img } });
    if (img) rows.push({ tab: '📎 Comprovantes', id: `${tab.replace(/^\S+\s/, '')}:${id}`, data: { data: data.data || data.pagaEm || data.vencimento || '', origem: comp.origem, ref: comp.ref, codigo: data.codigo || '', nome: data.nome, cpf: data.cpf, whats: data.whats, email: data.email, turma: data.turma, valor: comp.valor, pagamento: data.pagamento || '', status: data.status || '', img } });
  };

  /* Ingressos, parcelas e eventos */
  for (const ev of state.events || []) {
    let tickets = 0, revenue = 0, pend = 0;
    for (const o of ev.orders || []) {
      const qtd = (o.items || []).reduce((s, i) => s + Number(i.qty || 0), 0);
      const inst = o.installments || [];
      const paid = inst.length ? inst.filter(i => i.status === 'Pago').reduce((s, i) => s + Number(i.amount || 0), 0) : (o.status === 'Aprovado' ? o.total : 0);
      if (o.status === 'Aprovado') { tickets += qtd; revenue += Number(o.total || 0); }
      if (o.status === 'Pendente') pend++;
      const promo = (ev.promoters || []).find(p => p.id === o.promoterId);
      const p = person({ nome: o.buyer, cpf: o.cpf, whats: o.phone, email: o.email, socio: o.isSocio });
      const d = { data: o.createdAt, evento: ev.name, codigo: o.code, ...p, itens: (o.items || []).map(i => `${i.qty}x ${i.name}`).join('\n'), qtd,
        titulares: (o.tickets || []).map(t => t.holder).filter(Boolean).join(', '), canal: o.channel, vendedor: promo?.name || o.sellerName || '',
        pagamento: o.payment, parcelas: inst.length ? `${inst.filter(i => i.status === 'Pago').length}/${inst.length} pagas` : '', pago: num(paid), total: num(o.total), status: o.status, motivo: o.reason || '' };
      add('🎟️ Ingressos', o.id, d, o.proof, `Ingresso ${ev.name} - ${o.buyer} - ${o.code}`, { origem: 'Ingresso', ref: ev.name, valor: num(o.total) });
      for (const i of inst) {
        const di = { vencimento: i.due, evento: ev.name, codigo: o.code, parcela: `${i.n}/${inst.length}`, nome: p.nome, cpf: p.cpf, whats: p.whats, email: p.email, valor: num(i.amount), status: i.status, pagaEm: i.paidAt || '' };
        if (i.n === 1 && i.proof && i.proof === o.proof) rows.push({ tab: '💳 Parcelas', id: `${o.id}:p${i.n}`, data: { ...di, img: file(i.proof, '', {}) } });
        else add('💳 Parcelas', `${o.id}:p${i.n}`, di, i.proof, `Parcela ${i.n} ${ev.name} - ${o.buyer}`, { origem: 'Parcela Pix', ref: `${ev.name} — parcela ${i.n}/${inst.length}`, valor: num(i.amount) });
      }
    }
    rows.push({ tab: '📅 Eventos', id: ev.id, data: { data: ev.date || '', evento: ev.name, local: ev.location || '', status: ev.salesEnabled === false ? 'Vendas fechadas' : 'Vendas abertas', pedidos: (ev.orders || []).length, ingressos: tickets, faturamento: num(revenue), pendentes: pend } });
  }

  /* Lojinha */
  const sold = {};
  for (const o of state.orders || []) {
    for (const li of o.lineItems || []) if (o.status === 'Aprovado') sold[li.productId || li.id] = (sold[li.productId || li.id] || 0) + Number(li.qty || 0);
    const items = o.lineItems || [];
    const done = items.filter(i => i.pickedUp).length;
    const p = person({ nome: o.buyer, cpf: o.cpf, whats: o.whatsapp, email: o.email, socio: o.isSocio });
    const d = { data: o.createdAt || o.date, codigo: o.code, ...p, itens: o.items, cupom: o.coupon || '', desconto: num(o.discount), total: num(o.total), canal: o.channel || 'Online', vendedor: o.sellerName || '', pagamento: o.payment, status: o.status,
      retirada: o.status !== 'Aprovado' ? '' : !items.length || done === items.length ? 'Retirado' : done ? 'Parcial' : 'Falta retirar' };
    add('🛍️ Lojinha', o.id, d, o.proof, `Lojinha ${o.code} - ${o.buyer}`, { origem: 'Lojinha', ref: o.items, valor: num(o.total) });
  }
  for (const pr of state.products || []) rows.push({ tab: '📦 Produtos', id: pr.id, data: { produto: pr.name, categoria: pr.category || '', preco: num(pr.price), precoSocio: num(pr.socioPrice), estoque: Number(pr.stock || 0), vendidos: Number(pr.sold || sold[pr.id] || 0), publicado: pr.published === false ? 'Não' : 'Sim' } });

  /* Sócios / membros */
  for (const m of state.members || []) {
    const d = { nome: m.name, cpf: validCpf(m.cpf) ? m.cpf : '', whats: (dialable(m.phone) || phones.get(personKey(m.name)) || '').slice(2), email: m.email || '', turma: m.turma || '', cargo: (m.roles || [m.role]).filter(Boolean).join(', '), socio: m.socio ? 'Sim' : 'Não', plano: m.plan || '',
      status: m.status || '', validade: m.validUntil || '', pedido: m.requestedAt || '', pagamento: m.payMethod || '', pago: m.paid === undefined ? '' : m.paid ? 'Sim' : 'Não', motivo: m.rejectReason || '' };
    add('👥 Sócios', m.id, d, m.proof, `Sócio ${m.name} - ${m.plan || ''}`, { origem: 'Associação', ref: m.plan || '', valor: num((state.plans || []).find(p => p.id === m.planId)?.price) });
  }

  /* Viagens (inscrições + documentos enviados) */
  for (const t of state.trips || []) for (const r of t.registrations || []) {
    const pays = r.payments || [];
    const paid = pays.reduce((s, x) => s + Number(x.amount || 0), 0);
    const pkg = (t.packages || []).find(x => x.id === r.packageId);
    const docs = Object.entries(r.docs || {});
    const p = person({ nome: r.name, cpf: r.cpf, whats: r.whatsapp, email: r.email, turma: r.turma, socio: r.socio });
    const proofPay = [...pays].reverse().find(x => isData(x.proof));
    const d = { data: r.createdAt || r.date || '', viagem: t.name, codigo: r.code || '', ...p, opcao: pkg?.name || r.option || '', valor: num(r.amount), pago: num(paid), falta: num(Math.max(0, Number(r.amount || 0) - Number(r.restitution?.abatimentoApplied || 0) - paid)),
      pagamento: pays.map(x => x.method).filter(Boolean).join(', ') || r.payment || '', status: r.status || '', documentos: docs.map(([k, v]) => `${(t.requiredDocs || []).find(x => x.id === k)?.name || v.name || k}: ${v.status || 'enviado'}`).join('\n') || [r.docMatricula, r.docId].filter(Boolean).join('\n'), comissao: r.committeeStatus || '' };
    add('🚌 Viagens', r.id, d, proofPay?.proof || r.proof, `Viagem ${t.name} - ${r.name}`, { origem: 'Viagem', ref: t.name, valor: num(proofPay?.amount || r.amount) });
    for (const [k, v] of docs) if (isData(v.data)) {
      const docName = (t.requiredDocs || []).find(x => x.id === k)?.name || v.name || k;
      rows.push({ tab: '📎 Comprovantes', id: `doc:${r.id}:${k}`, data: { data: v.at || '', origem: 'Documento (viagem)', ref: `${t.name} — ${docName}`, codigo: r.code || '', nome: p.nome, cpf: p.cpf, whats: p.whats, email: p.email, turma: p.turma, valor: '', pagamento: '', status: v.status || 'Em análise', img: file(v.data, `Doc ${docName} - ${r.name}`, meta(p, 'Documento (viagem)', `${t.name} — ${docName}`, v.at || '', '')) } });
    }
  }

  /* Financeiro: extrato + fila de conciliação */
  const accName = (x) => (state.accounts || []).find(a => a.id === x.accountId)?.name || x.account || '';
  const kindLabel = (x) => x.type || ({ in: 'Receita', out: 'Despesa', transfer: 'Transferência' })[x.kind] || '';
  for (const x of state.transactions || []) add('💰 Financeiro', x.id, { data: x.date, descricao: x.desc, tipo: kindLabel(x), categoria: x.category || '', conta: accName(x), valor: num(x.kind === 'out' ? -Math.abs(x.amount) : x.amount), status: 'No extrato', canal: x.channel || '' }, x.attachment || x.proof, `Lançamento ${x.desc}`, { origem: 'Financeiro', ref: x.desc, valor: num(x.amount) });
  for (const x of state.reconciliations || []) add('💰 Financeiro', x.id, { data: x.date, descricao: x.desc, tipo: kindLabel(x) || (Number(x.amount) < 0 ? 'Despesa' : 'Receita'), categoria: x.category || '', conta: accName(x), valor: num(x.amount), status: x.approved || x.status === 'Confirmado' ? 'Conciliado' : 'Pendente na conciliação', canal: x.channel || '' }, x.proof, `Conciliação ${x.desc}`, { origem: 'Conciliação', ref: x.desc, valor: num(x.amount) });

  /* Reembolsos */
  for (const x of state.reimbursements || []) add('🧾 Reembolsos', x.id, { data: x.date, nome: x.requester, solicitante: x.requester, descricao: x.desc, categoria: x.category || '', valor: num(x.amount), pix: x.pixKey || '', status: x.status || '', motivo: x.reason || '', pagoEm: x.paidAt || '' }, x.attachment, `Reembolso ${x.requester} - ${x.desc}`, { origem: 'Reembolso', ref: x.desc, valor: num(x.amount) });

  /* Esportes: atletas e pedidos de entrada */
  const sportName = (id) => (state.sports || []).find(s => s.id === id)?.name || '';
  for (const a of state.athletes || []) add('🏅 Esportes', a.id, { data: a.joinedAt || '', tipo: 'Atleta', nome: a.name, whats: a.phone || '', email: a.email || '', turma: a.turma || '', modalidade: (a.teamIds || []).map(sportName).filter(Boolean).join(', '), naipe: a.naipe || a.position || '', status: 'No time' }, a.attestation, `Atestado ${a.name}`, { origem: 'Atestado (esportes)', ref: (a.teamIds || []).map(sportName).join(', '), valor: '' });
  for (const r of state.sportRequests || []) add('🏅 Esportes', r.id, { data: r.date || '', tipo: 'Pedido para entrar', nome: r.name, whats: r.phone || '', email: r.email || '', turma: r.turma || '', modalidade: r.sportName || sportName(r.sportId), naipe: r.note || '', status: r.status || 'Pendente' }, r.attestation, `Atestado ${r.name}`, { origem: 'Atestado (esportes)', ref: r.sportName || '', valor: '' });

  /* Formulários */
  for (const f of state.forms || []) for (const r of f.responses || []) {
    const ans = r.answers || {}; let attach = null;
    const lines = Object.entries(ans).map(([k, v]) => { if (isData(v)) { attach = attach || v; return `${k}: (anexo)`; } return `${k}: ${Array.isArray(v) ? v.join(', ') : v}`; });
    const nome = Object.entries(ans).find(([k]) => /nome/i.test(k))?.[1] || '';
    add('📝 Formulários', r.id, { data: r.date || '', formulario: f.title, nome: str(nome), respostas: lines.join('\n') + (r.test ? '\n(teste)' : '') }, attach, `Formulário ${f.title} - ${nome}`, { origem: 'Formulário', ref: f.title, valor: '' });
  }
  addSpecial(rows, files, plans);
  return { rows, files };
}

/* Parcelamento especial (só o financeiro tem esses dados). restrito = o robô recusa se a planilha estiver aberta por link. */
function addSpecial(rows, files, plans) {
  const today = new Date().toLocaleDateString('en-CA');
  for (const plan of plans) {
    const whats = dialable(plan.phone).slice(2);
    const owed = plan.parcels.filter(i => i.status !== 'pago').reduce((t, i) => t + Number(i.amount_cents), 0);
    for (const i of plan.parcels) {
      const parcela = i.number ? `Parcela ${i.number}` : 'Entrada';
      const status = i.status === 'pago' ? 'Pago' : plan.status === 'cancelado' ? 'Cancelado' : i.status === 'em_analise' ? 'Em conferência' : i.due_date < today ? 'Atrasada' : 'A vencer';
      let img = null;
      (i.proofs || []).forEach((proof, n) => {
        const h = hash('especial:' + proof.path);
        files[h] = { special: proof.path, data: '', name: `Parcelamento ${parcela} - ${plan.person_name}`, restrito: true, pessoa: { nome: plan.person_name, cpf: '', whats, email: '', turma: '', socio: '' },
          secao: 'Parcelamento especial', ref: `${plan.description} — ${parcela}`, at: str(proof.at), valor: num(i.amount_cents / 100) };
        img = { file: h };
        rows.push({ tab: '📎 Comprovantes', id: `especial:${i.id}:${n}`, restrito: true, data: { data: str(proof.at), origem: 'Parcelamento especial', ref: `${plan.description} — ${parcela}`, codigo: '', nome: plan.person_name, cpf: '', whats, email: '', turma: '', valor: num(i.amount_cents / 100), status, img } });
      });
      rows.push({ tab: SPECIAL_TAB, id: i.id, restrito: true, data: { nome: plan.person_name, whats, origem: plan.origin, descricao: plan.description, parcela, vencimento: i.due_date, valor: num(i.amount_cents / 100), status,
        pagaEm: i.paid_on || '', total: num(plan.total_cents / 100), falta: num(owed / 100), img } });
    }
  }
}

/* O robô diz se já conhece a aba e se a planilha está fechada. Sem as duas coisas, nada do parcelamento sai do site. */
export async function specialStatus(config) {
  try {
    const info = await (await fetch(config.url, { redirect: 'follow' })).json();
    if (!info.abas?.includes(SPECIAL_TAB)) return 'antigo';
    return info.privada ? 'ok' : 'aberta';
  } catch { return 'semresposta'; }
}

let timer = null, busy = false, again = false, lastError = '';
export const sheetConfig = (state) => state.sheetSync?.url && state.sheetSync?.token ? state.sheetSync : null;
export function scheduleSheetSync(state, delay = 4000) {
  if (!sheetConfig(state)?.on) return;
  clearTimeout(timer);
  timer = setTimeout(() => syncToSheet(state).catch(err => { lastError = String(err.message || err); }), delay);
}

/* Manda para a planilha as linhas novas ou mudadas. force=true reenvia tudo. */
export async function syncToSheet(state, { force = false } = {}) {
  const config = sheetConfig(state);
  if (!config?.on) return { ok: false, error: 'envio desligado' };
  if (busy) { again = true; return { ok: false, error: 'ocupado' }; }
  busy = true;
  try {
    const plans = cachedPlans();
    const special = plans.length ? await specialStatus(config) : '';
    const { rows, files } = buildSheetRows(state, special === 'ok' ? plans : []);
    const memo = force ? { rows: {}, files: {} } : loadMemo();
    memo.rows = memo.rows || {}; memo.files = memo.files || {};
    const seen = new Set();
    const changed = rows.filter(r => { const k = r.tab + '|' + r.id; seen.add(k); const h = hash(JSON.stringify(r.data)); r._k = k; r._h = h; return memo.rows[k] !== h; });
    const removed = Object.keys(memo.rows).filter(k => !seen.has(k) && !isSpecial(...k.split(/\|(.*)/))).map(k => { const [tab, ...id] = k.split('|'); return { tab, id: id.join('|'), _k: k }; });
    if (!changed.length && !removed.length) return { ok: true, linhas: 0 };
    // monta lotes respeitando o tamanho
    const batches = []; let cur = { rows: [], files: {}, size: 0 };
    for (const r of changed) {
      const need = {}; let size = JSON.stringify(r.data).length;
      for (const v of Object.values(r.data)) if (v && v.file && files[v.file] && !memo.files[v.file] && !cur.files[v.file]) { await loadFile(files[v.file]); const { stored, special, failed, ...send } = files[v.file]; need[v.file] = send; size += send.data.length; }
      if (cur.rows.length && (cur.size + size > MAX_BATCH || cur.rows.length >= MAX_ROWS)) { batches.push(cur); cur = { rows: [], files: {}, size: 0 }; }
      cur.rows.push(r); Object.assign(cur.files, need); cur.size += size;
    }
    batches.push(cur);
    let total = 0;
    for (let i = 0; i < batches.length; i++) {
      const b = batches[i];
      // arquivo já enviado antes: manda só a referência, o servidor lembra dele
      const filesRef = {}; for (const r of b.rows) for (const v of Object.values(r.data)) if (v && v.file && files[v.file]) filesRef[v.file] = b.files[v.file] || { name: files[v.file].name, data: '' };
      const body = { token: config.token, rows: b.rows.map(({ tab, id, data, restrito }) => ({ tab, id, data, restrito })), files: filesRef, removed: i === batches.length - 1 ? removed.map(({ tab, id }) => ({ tab, id })) : [] };
      const res = await fetch(config.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow' });
      const out = await res.json().catch(() => ({}));
      if (!out.ok) { lastError = out.error || `HTTP ${res.status}`; return { ok: false, error: lastError }; }
      // a planilha foi reaberta no meio do envio: o robô recusou o parcelamento, então não marca como enviado
      if (out.bloqueado) { b.rows = b.rows.filter(r => !r.restrito); for (const h of Object.keys(filesRef)) if (files[h].restrito) delete filesRef[h]; }
      for (const r of b.rows) if (!Object.values(r.data).some(v => v && v.file && files[v.file]?.failed)) memo.rows[r._k] = r._h;
      for (const h of Object.keys(filesRef)) if (!files[h].failed) memo.files[h] = 1;
      if (i === batches.length - 1) for (const r of removed) delete memo.rows[r._k];
      saveMemo(memo); total += out.linhas || 0;
    }
    try { localStorage.setItem(MEMO_KEY + '_at', new Date().toISOString()); } catch {}
    lastError = '';
    return { ok: true, linhas: total };
  } finally {
    busy = false;
    if (again) { again = false; scheduleSheetSync(state, 1500); }
  }
}
export const sheetError = () => lastError;
export const lastSheetSync = () => { try { return localStorage.getItem(MEMO_KEY + '_at') || ''; } catch { return ''; } };
