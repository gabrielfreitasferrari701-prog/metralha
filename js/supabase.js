import { merge, perigoso } from './merge.js';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const SUPABASE_URL = 'https://vakrcuhpxkscvvqpqbvt.supabase.co';
export const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZha3JjdWhweGtzY3Z2cXBxYnZ0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0NDgyNDksImV4cCI6MjExMzAyNDI0OX0.cxfhl40eGtzCT7gyJjC0xgOBz6IUGBPfKwrlNjFvouU';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});

let saveTimer = null;

/* Função "painel": convites, acessos e os dados de quem não é administrador. */
export async function painel(acao, corpo = {}) {
  const { data, error } = await supabase.functions.invoke('painel', { body: { ...corpo, acao } });
  if (!error) return data;
  let msg = 'Sem resposta do servidor. Confira a internet.', status = 0;
  try { status = error.context.status; msg = (await error.context.json()).erro || msg; } catch {}
  throw Object.assign(new Error(msg), { status });
}

// Quem não é administrador lê e grava só a parte liberada, pelo servidor.
let filtrado = false, aoRecusar = null;
export function usarModoFiltrado(onRecusa) { filtrado = true; aoRecusar = onRecusa; }
export const modoFiltrado = () => filtrado;

export async function fetchCloudWorkspace(workspaceId = 'org-metralha') {
  try {
    if (filtrado) { const r = await painel('ler'); return { data: r.data, updatedAt: r.versao, error: null }; }
    const { data, error } = await supabase
      .from('metralha_workspaces')
      .select('data, updated_at')
      .eq('id', workspaceId)
      .maybeSingle();
    if (error) return { data: null, error };
    return { data: data?.data || null, updatedAt: data?.updated_at || null, error: null };
  } catch (err) {
    return { data: null, error: err };
  }
}

// Versão (updated_at) da cópia que este aparelho carregou. undefined = não carregou, então não grava;
// null = ainda não existe cópia na nuvem. Só grava por cima da mesma versão; se outra pessoa gravou
// antes, lê a cópia nova, junta as duas (merge.js) e grava de novo.
let cloudVersion, cloudBase = null;
let saving = Promise.resolve();
let aoJuntar = null;
export function useCloudVersion(version, data) { cloudVersion = version; cloudBase = data ? clone(data) : null; }
export function quandoJuntar(fn) { aoJuntar = fn; }
const clone = v => JSON.parse(JSON.stringify(v));

async function gravar(data, user, cloudVersion) {
  if (filtrado) {
    const { _gravacoes, ...semHistorico } = data; // controle interno do administrador; o filtro não aceita
    const r = await painel('gravar', { data: semHistorico, versao: cloudVersion });
    if (r.conflito) return { conflito: true };
    return { versao: r.versao, data: r.recusado?.length ? r.data : data, recusado: r.recusado };
  }
  const row = { id: 'org-metralha', name: 'Atlética Metralha', data, updated_by: user.id, updated_at: new Date().toISOString() };
  const table = supabase.from('metralha_workspaces');
  const { data: saved, error } = cloudVersion === null
    ? await table.insert(row).select('updated_at')
    : await table.update(row).eq('id', row.id).eq('updated_at', cloudVersion).select('updated_at');
  if (error && error.code !== '23505') return { erro: true };
  if (error || !saved?.length) return { conflito: true };
  return { versao: saved[0].updated_at, data };
}

// Tentativa que ficou sem resposta: pode ter entrado na nuvem, e não pode ser somada de novo.
let pendente = null;

async function saveWorkspace(state, user) {
  if (cloudVersion === undefined) return 'error';
  const mine = clone(state);
  const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
  // A versão só é confirmada depois que a gravação e a tela derem certo.
  let data = mine, versao = cloudVersion, juntou = false, repetidos = [];
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    if (!filtrado) data = { ...data, _gravacoes: [...new Set([...(cloudBase?._gravacoes || []), ...(data._gravacoes || [])])].filter(x => x !== id).slice(-29).concat(id) };
    const r = await gravar(data, user, versao);
    if (r.erro) { pendente = { id, mine, data }; return 'error'; }
    if (r.conflito) {
      const nuvem = await fetchCloudWorkspace('org-metralha');
      if (nuvem.error || !nuvem.data) return 'error';
      if (pendente && ((nuvem.data._gravacoes || []).includes(pendente.id) || JSON.stringify(nuvem.data) === JSON.stringify(pendente.data))) {
        cloudBase = clone(pendente.mine); pendente = null;
      }
      const base = cloudBase || {};
      repetidos = [];
      data = merge(base, mine, nuvem.data, '', repetidos);
      if (perigoso(base, mine, nuvem.data, data)) return 'conflict';
      versao = nuvem.updatedAt; juntou = true;
      continue;
    }
    pendente = null;
    if (r.recusado?.length) { cloudVersion = r.versao; cloudBase = clone(r.data); aoRecusar?.(r.data, r.recusado); }
    else if (juntou && aoJuntar?.(mine, clone(r.data), repetidos) === false) cloudBase = mine; // tela não atualizou: junta de novo na próxima
    else { cloudVersion = r.versao; cloudBase = clone(r.data); }
    return 'synced';
  }
  return 'conflict';
}

export function scheduleCloudSave(state, user, onStatus) {
  if (!user) return;
  if (saveTimer) clearTimeout(saveTimer);
  onStatus?.('saving');
  saveTimer = setTimeout(() => {
    // em fila: uma gravação só começa depois que a anterior devolveu a versão nova
    saving = saving.then(() => saveWorkspace(state, user)).catch(() => 'error').then(status => onStatus?.(status));
  }, 600);
}

export async function logPublicOrder(order) {
  try {
    await supabase.from('public_orders').insert({
      order_code: order.id,
      buyer_name: order.buyer,
      whatsapp: order.whatsapp || null,
      items: order.items,
      total: Number(order.total || 0),
      payment_method: order.payment || 'Pix',
      status: order.status || 'Aprovado'
    });
  } catch {}
}

export async function logFormResponse(formId, formTitle, answers) {
  try {
    await supabase.from('public_form_responses').insert({
      form_id: formId,
      form_title: formTitle,
      answers: answers || {}
    });
  } catch {}
}

/* ---------- Comprovantes públicos de parcelas e links Pix (public.payment_proofs) ---------- */
export async function submitPaymentProof({ targetKey, scope = 'evento', eventId = null, orderId = null, installmentN = null, payerName, payerWhatsapp = '', amount = 0, proofDataUrl, proofName = '', notes = '' }) {
  try {
    const { data, error } = await supabase
      .from('payment_proofs')
      .insert({
        target_key: String(targetKey),
        scope,
        event_id: eventId,
        order_id: orderId,
        installment_n: installmentN ? Number(installmentN) : null,
        payer_name: String(payerName || 'Comprador').trim(),
        payer_whatsapp: String(payerWhatsapp || '').trim() || null,
        amount: Number(amount || 0),
        proof_data_url: proofDataUrl,
        proof_name: String(proofName || '').slice(0, 140) || null,
        notes: String(notes || '').slice(0, 400) || null,
        status: 'Em análise'
      });
    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

export async function fetchPaymentProofsByKey(targetKey) {
  try {
    // O visitante só recebe os comprovantes do próprio link; a tabela é restrita à equipe.
    const { data, error } = await supabase.rpc('comprovantes_do_link', { p_key: String(targetKey) });
    return { data: data || [], error };
  } catch (error) {
    return { data: [], error };
  }
}

export async function fetchPendingPaymentProofs() {
  try {
    const { data, error } = await supabase
      .from('payment_proofs')
      .select('id, target_key, scope, event_id, order_id, installment_n, payer_name, payer_whatsapp, amount, proof_data_url, proof_name, notes, status, created_at')
      .order('created_at', { ascending: false })
      .limit(120);
    return { data: data || [], error };
  } catch (error) {
    return { data: [], error };
  }
}

export async function updatePaymentProofStatus(proofId, status) {
  if (!proofId) return { error: null };
  try {
    const { error } = await supabase
      .from('payment_proofs')
      .update({ status, reviewed_at: new Date().toISOString() })
      .eq('id', proofId);
    return { error };
  } catch (error) {
    return { error };
  }
}

/* Hidrata comprovantes enviados pelos links públicos (?parcela= e ?pagar=) para dentro do state do painel. */
export function hydrateIncomingProofs(state, rows = []) {
  if (!state || !Array.isArray(rows) || !rows.length) return 0;
  // "storage:<caminho>" é o arquivo na pasta privada; vira o mesmo ponteiro usado pelo painel.
  rows = rows.map(r => {
    const value = String(r.proof_data_url || '');
    if (!value.startsWith('storage:')) return r;
    const storagePath = value.slice(8), mimeType = storagePath.endsWith('.pdf') ? 'application/pdf' : storagePath.endsWith('.png') ? 'image/png' : storagePath.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    return { ...r, proof_data_url: { storagePath, mimeType, fileName: r.proof_name || 'comprovante' } };
  });
  let changed = 0;
  const byKey = new Map();
  for (const r of rows) {
    if (!r?.target_key || byKey.has(r.target_key)) continue;
    byKey.set(r.target_key, r);
  }
  for (const ev of state.events || []) {
    for (const o of ev.orders || []) {
      for (const inst of o.installments || []) {
        const key = `${ev.id}.${o.id}.${inst.n}`;
        const row = byKey.get(key);
        if (!row) continue;
        if (inst.status === 'Pago') continue;
        if (row.status === 'Em análise' && (inst.proofId !== row.id || inst.status !== 'Em análise')) {
          inst.status = 'Em análise';
          inst.proof = row.proof_data_url;
          inst.proofName = row.proof_name || '';
          inst.proofId = row.id;
          inst.submittedAt = row.created_at;
          inst.notes = row.notes || '';
          inst.submittedPayer = row.payer_name || '';
          changed++;
        } else if (row.status === 'Recusado' && inst.proofId === row.id && inst.status === 'Em análise') {
          inst.status = 'Pendente';
          changed++;
        }
      }
    }
  }
  for(const o of state.orders||[]) {
    if(!['Pendente','Aprovado'].includes(o.status))continue;
    for(const inst of o.installments||[]){
      const row=byKey.get('shop.'+o.id+'.'+inst.n);
      if(!row||inst.status==='Pago')continue;
      if(row.status==='Em análise'&&(inst.proofId!==row.id||inst.status!=='Em análise')){
        Object.assign(inst,{status:'Em análise',proof:row.proof_data_url,proofName:row.proof_name||'',proofId:row.id,submittedAt:row.created_at,submittedPayer:row.payer_name||'',notes:row.notes||''});changed++;
      }else if(row.status==='Recusado'&&inst.proofId===row.id&&inst.status==='Em análise'){inst.status='Pendente';changed++;}
    }
  }
  for (const lk of state.paymentLinks || []) {
    const row = byKey.get(`link:${lk.code}`);
    if (!row || lk.status === 'Pago') continue;
    if (row.status === 'Em análise' && (lk.proofId !== row.id || lk.status !== 'Em análise')) {
      lk.status = 'Em análise';
      lk.proof = row.proof_data_url;
      lk.proofName = row.proof_name || '';
      lk.proofId = row.id;
      lk.submittedAt = row.created_at;
      lk.submittedPayer = row.payer_name || '';
      lk.payerName ||= row.payer_name || '';
      lk.payerWhatsapp = row.payer_whatsapp || lk.payerWhatsapp || '';
      lk.notes = row.notes || lk.notes || '';
      changed++;
    }
  }
  return changed;
}

/* ---------- Integração Real PagBank (Edge Function + Tabela pagbank_events) ---------- */
export const PAGBANK_FN_URL = `${SUPABASE_URL}/functions/v1/pagbank-sync`;
export const PAGBANK_WEBHOOK_URL = `${PAGBANK_FN_URL}?action=webhook`;

/* As ações do PagBank vão com o login de quem está no painel; o servidor confere o papel. */
async function pagbankPost(action, body = '{}') {
  const { data } = await supabase.auth.getSession();
  const r = await fetch(`${PAGBANK_FN_URL}?action=${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(data?.session ? { Authorization: `Bearer ${data.session.access_token}` } : {}) }, body });
  return r.json();
}

export async function getPagBankStatus() {
  try {
    const r = await fetch(`${PAGBANK_FN_URL}?action=status`);
    return await r.json();
  } catch (err) {
    return { ok: false, configured: false, webhookUrl: PAGBANK_WEBHOOK_URL, error: String(err) };
  }
}

export async function fetchPagBankEvents(limit = 100) {
  try {
    const { data, error } = await supabase
      .from('pagbank_events')
      .select('*')
      .order('occurred_at', { ascending: false })
      .limit(limit);
    return { data: data || [], error };
  } catch (err) {
    return { data: [], error: err };
  }
}

export async function syncPagBankSales() {
  try {
    return await pagbankPost('sync_sales');
  } catch (err) {
    return { ok: false, configured: false, synced: 0, error: String(err) };
  }
}

export async function createPagBankOrder(payload) {
  try {
    return await pagbankPost('create_order', JSON.stringify(payload));
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function markPagBankReconciled(id, eventId = '') {
  try {
    const { error } = await supabase.from('pagbank_events').update({ reconciled: true, ...(eventId ? { event_id: eventId } : {}) }).eq('id', id);
    return { error };
  } catch (err) {
    return { error: err };
  }
}

export async function savePagBankConfig({ token, env = 'sandbox' }) {
  try {
    return await pagbankPost('save_config', JSON.stringify({ token, env }));
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function clearPagBankConfig() {
  try {
    return await pagbankPost('clear_config');
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function testPagBankConnection() {
  try {
    return await pagbankPost('test_connection');
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

/* ---------- Comprovantes no Storage (bucket privado `comprovantes`) ---------- */
const PROOF_BUCKET = 'comprovantes';
const PROOF_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
const PROOF_LIMIT = 5 * 1048576;
const signedCache = new Map();

export async function uploadProofFile(file, { scope = 'financeiro', refId = '' } = {}) {
  if (!file) throw new Error('Escolha um arquivo.');
  const isImage = /^image\//.test(file.type);
  if (!isImage && file.type !== 'application/pdf') throw new Error('Envie uma imagem ou um PDF.');
  let blob = file;
  if (isImage) {
    const { compressImage } = await import('./ui.js');
    const dataUrl = await compressImage(file, 1200, 0.82);
    const [head, b64] = String(dataUrl).split(',');
    blob = new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: head.slice(5, head.indexOf(';')) });
  }
  if (!PROOF_TYPES[blob.type]) throw new Error('Formato não aceito. Use JPEG, PNG, WEBP ou PDF.');
  if (blob.size > PROOF_LIMIT) throw new Error('Arquivo acima de 5 MB.');
  const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const text = String.fromCharCode(...head);
  const real = blob.type === 'application/pdf' ? text.startsWith('%PDF') : blob.type === 'image/jpeg' ? head[0] === 0xff && head[1] === 0xd8 : blob.type === 'image/png' ? text.startsWith('\x89PNG') : text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP';
  if (!real) throw new Error('O conteúdo do arquivo não corresponde ao formato.');
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  const sha = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
  const folder = String(scope).replace(/[^a-z0-9-]/gi, '') || 'financeiro';
  const storagePath = `org-metralha/${folder}/${new Date().getFullYear()}/${sha}.${PROOF_TYPES[blob.type]}`;
  const { error } = await supabase.storage.from(PROOF_BUCKET).upload(storagePath, blob, { contentType: blob.type, upsert: false });
  // Mesmo conteúdo já enviado: o arquivo existente é o mesmo.
  if (error && !/already exists|duplicate/i.test(error.message || '') && String(error.statusCode) !== '409') throw new Error('Não foi possível enviar o comprovante. Entre na conta da diretoria e tente de novo.');
  return { storagePath, mimeType: blob.type, fileName: String(file.name || 'comprovante').slice(0, 120), sizeBytes: blob.size, uploadedAt: new Date().toISOString() };
}

export async function getProofSignedUrl(storagePath, expiresIn = 300, { download = '' } = {}) {
  const key = storagePath + '|' + download;
  const hit = signedCache.get(key);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data, error } = await supabase.storage.from(PROOF_BUCKET).createSignedUrl(storagePath, expiresIn, download ? { download } : undefined);
  if (error || !data?.signedUrl) throw new Error('Não foi possível abrir o arquivo. Confira se você está logado.');
  signedCache.set(key, { url: data.signedUrl, until: Date.now() + Math.max(30, expiresIn - 30) * 1000 });
  return data.signedUrl;
}
