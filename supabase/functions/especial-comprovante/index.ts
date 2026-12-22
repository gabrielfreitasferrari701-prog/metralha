import { createClient } from 'jsr:@supabase/supabase-js@2';
import { sniff } from './validar.js';

// Comprovante do parcelamento especial, enviado pelo link secreto (sem login). Exige o código do link e uma
// parcela em aberto desse mesmo plano. Guarda numa pasta privada que só o financeiro abre. Não dá baixa.
const LIMIT = 5 * 1048576;
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Método não permitido' });
  if (Number(req.headers.get('content-length') || 0) > LIMIT * 1.4 + 10_000) return reply(413, { error: 'Arquivo acima de 5 MB' });
  const body: any = await req.json().catch(() => null);
  const token = String(body?.token || ''), parcelId = String(body?.parcelId || '');
  const match = /^data:[\w/+.-]+;base64,(.+)$/s.exec(String(body?.dataUrl || ''));
  if (!/^[0-9a-f]{64}$/.test(token) || !/^[0-9a-f-]{36}$/.test(parcelId) || !match) return reply(400, { error: 'Envie o comprovante' });
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(match[1]), (c) => c.charCodeAt(0)); } catch { return reply(400, { error: 'Arquivo inválido' }); }
  if (!bytes.length || bytes.length > LIMIT) return reply(413, { error: 'Arquivo acima de 5 MB ou vazio' });
  const kind = sniff(bytes);
  if (!kind) return reply(415, { error: 'Use uma imagem JPEG, PNG, WebP ou um PDF' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: plan } = await admin.from('special_plans').select('id').eq('token', token).eq('status', 'ativo').eq('link_active', true).maybeSingle();
  if (!plan) return reply(404, { error: 'Link não encontrado' });
  const { data: parcel } = await admin.from('special_installments').select('id,status,proofs,submitted_at').eq('id', parcelId).eq('plan_id', plan.id).maybeSingle();
  if (!parcel || parcel.status === 'pago') return reply(404, { error: 'Parcela não encontrada ou já paga' });
  const proofs = Array.isArray(parcel.proofs) ? parcel.proofs : [];
  if (proofs.length >= 10 || (parcel.submitted_at && Date.now() - Date.parse(parcel.submitted_at) < 30_000)) return reply(429, { error: 'Muitos envios. Tente de novo mais tarde.' });

  const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const path = `org-metralha/${new Date().getUTCFullYear()}/${sha}.${kind.ext}`;
  const upload = await admin.storage.from('parcelamentos').upload(path, bytes, { contentType: kind.mime });
  if (upload.error && !/exist|duplicate/i.test(upload.error.message)) return reply(500, { error: 'Não foi possível guardar o arquivo' });
  const now = new Date().toISOString();
  const { error } = await admin.from('special_installments')
    .update({ status: 'em_analise', submitted_at: now, proofs: [...proofs, { path, name: String(body.proofName || 'comprovante').slice(0, 120), at: now, by: 'pessoa' }] })
    .eq('id', parcel.id).neq('status', 'pago');
  if (error) return reply(500, { error: 'Não foi possível registrar o comprovante' });
  return reply(201, { ok: true });
});
