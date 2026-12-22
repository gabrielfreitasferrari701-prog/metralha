import { createClient } from 'jsr:@supabase/supabase-js@2';
import { sniff } from './validar.js';

// Comprovante enviado pelo comprador (sem login). Só aceita para uma cobrança que existe, grava na pasta
// privada e calcula o valor no servidor. Ninguém de fora consegue listar ou abrir o que foi enviado.
const LIMIT = 5 * 1048576;
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const open = (row: any) => Number(row.amount || 0) - (row.partials || []).reduce((t: number, p: any) => t + Number(p.amount || 0), 0);

function findCharge(data: any, key: string) {
  if (key.startsWith('link:')) {
    const lk = (data.paymentLinks || []).find((l: any) => l.code === key.slice(5));
    return lk && lk.status !== 'Pago' ? { scope: 'link', eventId: null, orderId: null, n: null, amount: open(lk), payer: lk.payerName, phone: lk.payerWhatsapp } : null;
  }
  const [evId, orderId, n] = key.split('.');
  const orders = evId === 'shop' ? data.orders : (data.events || []).find((e: any) => e.id === evId)?.orders;
  const order = (orders || []).find((o: any) => o.id === orderId);
  const inst = order?.installments?.find((i: any) => i.n === Number(n));
  if (!inst || inst.status === 'Pago' || !['Aprovado', 'Pendente'].includes(order.status)) return null;
  return { scope: evId === 'shop' ? 'link' : 'evento', eventId: evId === 'shop' ? null : evId, orderId, n: inst.n, amount: open(inst), payer: order.buyer || order.customer, phone: order.whatsapp || order.phone };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Método não permitido' });
  if (Number(req.headers.get('content-length') || 0) > LIMIT * 1.4 + 10_000) return reply(413, { error: 'Arquivo acima de 5 MB' });
  const body: any = await req.json().catch(() => null);
  const key = String(body?.targetKey || '').slice(0, 200);
  const match = /^data:[\w/+.-]+;base64,(.+)$/s.exec(String(body?.dataUrl || ''));
  if (!key || !match) return reply(400, { error: 'Envie o comprovante' });
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(match[1]), (c) => c.charCodeAt(0)); } catch { return reply(400, { error: 'Arquivo inválido' }); }
  if (!bytes.length || bytes.length > LIMIT) return reply(413, { error: 'Arquivo acima de 5 MB ou vazio' });
  const kind = sniff(bytes);
  if (!kind) return reply(415, { error: 'Use uma imagem JPEG, PNG, WebP ou um PDF' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: ws } = await admin.from('metralha_workspaces').select('data').eq('id', 'org-metralha').maybeSingle();
  const charge = ws && findCharge(ws.data, key);
  if (!charge) return reply(404, { error: 'Cobrança não encontrada ou já paga' });

  const hour = new Date(Date.now() - 3600_000).toISOString();
  const [{ count: same }, { count: all }] = await Promise.all([
    admin.from('payment_proofs').select('id', { count: 'exact', head: true }).eq('target_key', key).gte('created_at', hour),
    admin.from('payment_proofs').select('id', { count: 'exact', head: true }).gte('created_at', hour)
  ]);
  if ((same || 0) >= 5 || (all || 0) >= 200) return reply(429, { error: 'Muitos envios. Tente de novo mais tarde.' });

  const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const path = `org-metralha/publico/${new Date().getUTCFullYear()}/${sha}.${kind.ext}`;
  const upload = await admin.storage.from('comprovantes').upload(path, bytes, { contentType: kind.mime });
  if (upload.error && !/exist|duplicate/i.test(upload.error.message)) return reply(500, { error: 'Não foi possível guardar o arquivo' });
  const { error } = await admin.from('payment_proofs').insert({
    target_key: key, scope: charge.scope, event_id: charge.eventId, order_id: charge.orderId, installment_n: charge.n,
    payer_name: String(charge.payer || body.payerName || 'Comprador').slice(0, 120), payer_whatsapp: String(charge.phone || '').slice(0, 30) || null,
    amount: Math.max(0, Math.round(charge.amount * 100) / 100), proof_data_url: `storage:${path}`,
    proof_name: String(body.proofName || '').slice(0, 140) || null, notes: String(body.notes || '').slice(0, 400) || null, status: 'Em análise'
  });
  if (error) return reply(500, { error: 'Não foi possível registrar o comprovante' });
  return reply(201, { ok: true });
});
