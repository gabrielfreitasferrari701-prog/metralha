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

export async function fetchCloudWorkspace(workspaceId = 'org-metralha') {
  try {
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
// null = ainda não existe cópia na nuvem. Só grava por cima da mesma versão, nunca da de outra pessoa.
let cloudVersion;
let saving = Promise.resolve();
export function useCloudVersion(version) { cloudVersion = version; }

async function saveWorkspace(state, user) {
  if (cloudVersion === undefined) return 'error';
  if (cloudVersion === 'conflict') return 'conflict';
  const row = { id: 'org-metralha', name: 'Atlética Metralha', data: state, updated_by: user.id, updated_at: new Date().toISOString() };
  const table = supabase.from('metralha_workspaces');
  const { data, error } = cloudVersion === null
    ? await table.insert(row).select('updated_at')
    : await table.update(row).eq('id', row.id).eq('updated_at', cloudVersion).select('updated_at');
  if (error && error.code !== '23505') return 'error';
  if (error || !data?.length) { cloudVersion = 'conflict'; return 'conflict'; }
  cloudVersion = data[0].updated_at;
  return 'synced';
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
      })
      .select('id, target_key, status, created_at, proof_data_url, proof_name, notes')
      .single();
    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

export async function fetchPaymentProofsByKey(targetKey) {
  try {
    const { data, error } = await supabase
      .from('payment_proofs')
      .select('id, target_key, status, amount, payer_name, proof_data_url, proof_name, notes, created_at, reviewed_at')
      .eq('target_key', String(targetKey))
      .order('created_at', { ascending: false })
      .limit(5);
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
    const r = await fetch(`${PAGBANK_FN_URL}?action=sync_sales`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    return await r.json();
  } catch (err) {
    return { ok: false, configured: false, synced: 0, error: String(err) };
  }
}

export async function createPagBankOrder(payload) {
  try {
    const r = await fetch(`${PAGBANK_FN_URL}?action=create_order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return await r.json();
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

export async function savePagBankConfig({ token, env = 'production' }) {
  try {
    const r = await fetch(`${PAGBANK_FN_URL}?action=save_config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, env })
    });
    return await r.json();
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function clearPagBankConfig() {
  try {
    const r = await fetch(`${PAGBANK_FN_URL}?action=clear_config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    return await r.json();
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function testPagBankConnection() {
  try {
    const r = await fetch(`${PAGBANK_FN_URL}?action=test_connection`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    return await r.json();
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}
