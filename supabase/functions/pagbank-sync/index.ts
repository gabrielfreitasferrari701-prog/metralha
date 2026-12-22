import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Integração PagBank. O token fica só no servidor (integration_secrets). Ações que mudam algo exigem login
// de admin ou tesouraria; o webhook só é aceito com a assinatura calculada com o token salvo.
const ORG = 'org-metralha';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json'
};
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: CORS });

async function loadPagBankConfig(supabase: any) {
  const { data } = await supabase.from('integration_secrets').select('value, meta, updated_at').eq('key', 'pagbank').maybeSingle();
  const token = String(data?.value || Deno.env.get('PAGBANK_TOKEN') || '').trim();
  const env = String(data?.meta?.env || Deno.env.get('PAGBANK_ENV') || 'sandbox').toLowerCase() === 'production' ? 'production' : 'sandbox';
  const masked = token ? `••••••••${token.slice(-4)}` : '';
  return { token, env, masked, updatedAt: data?.updated_at || null };
}

async function staffUser(supabase: any, req: Request) {
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return null;
  const { data: auth } = await supabase.auth.getUser(jwt);
  if (!auth?.user) return null;
  const { data: roles } = await supabase.from('org_memberships').select('role').eq('org_id', ORG).eq('user_id', auth.user.id).eq('active', true);
  return (roles || []).some((r: any) => r.role === 'admin' || r.role === 'tesouraria') ? auth.user : null;
}

async function validSignature(token: string, raw: string, header: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${token}-${raw}`));
  const expected = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (header.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ header.toLowerCase().charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = new URL(req.url);
  const action = url.searchParams.get('action') || (req.method === 'GET' ? 'status' : 'webhook');
  const supaUrl = Deno.env.get('SUPABASE_URL') || '';
  const supabase = createClient(supaUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '', { auth: { persistSession: false } });
  const webhookUrl = `${supaUrl}/functions/v1/pagbank-sync?action=webhook`;
  const cfg = await loadPagBankConfig(supabase);
  const pbBase = cfg.env === 'production' ? 'https://api.pagseguro.com' : 'https://sandbox.api.pagseguro.com';

  if (action === 'webhook') {
    if (req.method !== 'POST') return json({ ok: false, error: 'Método não permitido' }, 405);
    const raw = await req.text();
    if (raw.length > 200_000) return json({ ok: false, error: 'Corpo grande demais' }, 413);
    if (!cfg.token || !(await validSignature(cfg.token, raw, req.headers.get('x-authenticity-token') || ''))) return json({ ok: false, error: 'Assinatura inválida' }, 401);
    let body: any = {};
    try { body = JSON.parse(raw); } catch { return json({ ok: false, error: 'JSON inválido' }, 400); }
    const primary = Array.isArray(body?.charges) ? body.charges[0] || {} : {};
    const status = String(primary?.status || body?.status || 'WAITING').toUpperCase();
    const gross = Number((Number(primary?.amount?.value ?? body?.qr_codes?.[0]?.amount?.value ?? 0) / 100).toFixed(2));
    const methodType = String(primary?.payment_method?.type || (body?.qr_codes?.length ? 'PIX' : 'CREDIT_CARD')).toUpperCase();
    const installments = Number(primary?.payment_method?.installments || 1);
    const feeRate = methodType === 'PIX' ? 0.0099 : methodType === 'DEBIT_CARD' ? 0.0199 : installments > 1 ? 0.099 : 0.0498;
    const fee = Number((gross * feeRate).toFixed(2));
    const externalId = String(primary?.id || body?.id || `pb-${Date.now()}`);
    const phone = body?.customer?.phones?.[0];
    const { error } = await supabase.from('pagbank_events').upsert({
      external_id: externalId, reference_id: String(body?.reference_id || ''), source: 'webhook', terminal_name: 'PagBank Online / Moderninha',
      description: String(body?.items?.[0]?.name || primary?.description || 'Venda PagBank'),
      payment_method: methodType === 'PIX' ? 'Pix PagBank' : methodType === 'DEBIT_CARD' ? 'Débito' : 'Crédito',
      installments, gross_amount: gross, fee_amount: fee, net_amount: Number(Math.max(0, gross - fee).toFixed(2)), status,
      buyer_name: String(body?.customer?.name || ''), buyer_phone: phone ? `${phone.area || ''}${phone.number || ''}` : '',
      nsu: String(primary?.payment_response?.reference || ''), raw_payload: body,
      occurred_at: String(primary?.paid_at || body?.created_at || new Date().toISOString())
    }, { onConflict: 'external_id' });
    if (error) return json({ ok: false, error: 'Não foi possível registrar' }, 500);
    return json({ ok: true, received: externalId, status });
  }

  const staff = await staffUser(supabase, req);
  if (action === 'status') {
    return json({ ok: true, configured: Boolean(cfg.token), env: cfg.env, maskedToken: staff ? cfg.masked : '', updatedAt: staff ? cfg.updatedAt : null, webhookUrl });
  }
  if (!staff) return json({ ok: false, error: 'Entre com uma conta de tesouraria para usar o PagBank.' }, 401);
  if (req.method !== 'POST') return json({ ok: false, error: 'Método não permitido' }, 405);

  if (action === 'save_config') {
    let body: any = {};
    try { body = await req.json(); } catch { return json({ ok: false, error: 'JSON inválido' }, 400); }
    const token = String(body?.token || '').trim();
    const env = body?.env === 'production' ? 'production' : 'sandbox';
    if (token.length < 16) return json({ ok: false, error: 'Cole o Token completo do PagBank (mínimo 16 caracteres).' }, 400);
    const { error } = await supabase.from('integration_secrets').upsert({ key: 'pagbank', value: token, meta: { env, by: staff.id }, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (error) return json({ ok: false, error: 'Não foi possível salvar o token' }, 500);
    return json({ ok: true, configured: true, env, maskedToken: `••••••••${token.slice(-4)}`, webhookUrl });
  }
  if (action === 'clear_config') {
    await supabase.from('integration_secrets').delete().eq('key', 'pagbank');
    return json({ ok: true, configured: false, env: 'sandbox', maskedToken: '', webhookUrl });
  }
  if (action === 'test_connection') {
    if (!cfg.token) return json({ ok: false, error: 'Nenhum Token PagBank salvo ainda.' });
    try {
      const r = await fetch(`${pbBase}/public-keys/card`, { headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/json' } });
      if (r.status === 401 || r.status === 403) return json({ ok: false, status: r.status, error: 'Token recusado pelo PagBank. Verifique o ambiente (Produção ou Sandbox).' });
      return json({ ok: true, status: r.status, env: cfg.env, message: `Conexão com PagBank (${cfg.env}) validada.` });
    } catch {
      return json({ ok: false, error: 'Não foi possível falar com o PagBank' });
    }
  }
  if (action === 'create_order') {
    let body: any = {};
    try { body = await req.json(); } catch { return json({ ok: false, error: 'JSON inválido' }, 400); }
    if (!cfg.token) return json({ ok: false, needsToken: true, message: 'Configure o Token PagBank antes de criar cobranças.' });
    const amountCents = Math.round(Number(body.amount || 0) * 100);
    if (!(amountCents >= 50)) return json({ ok: false, error: 'Valor mínimo R$ 0,50' }, 400);
    const refId = String(body.referenceId || `MTR-${Date.now().toString(36).toUpperCase()}`);
    const res = await fetch(`${pbBase}/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reference_id: refId,
        customer: {
          name: String(body.buyerName || 'Cliente Metralha').slice(0, 60),
          email: String(body.buyerEmail || 'financeiro@atleticametralha.com.br'),
          tax_id: String(body.buyerCpf || '').replace(/\D/g, '') || '31736574000156'
        },
        items: [{ name: String(body.description || 'Venda Atlética Metralha').slice(0, 64), quantity: 1, unit_amount: amountCents }],
        qr_codes: [{ amount: { value: amountCents } }],
        notification_urls: [webhookUrl]
      })
    });
    const out = await res.json();
    if (!res.ok) return json({ ok: false, status: res.status, error: out }, 400);
    const qr = out?.qr_codes?.[0] || {};
    await supabase.from('pagbank_events').upsert({
      external_id: String(out.id || refId), reference_id: refId, source: 'order', terminal_name: 'PagBank Pix API',
      description: String(body.description || 'Cobrança PagBank'), payment_method: 'Pix PagBank', installments: 1,
      gross_amount: amountCents / 100, fee_amount: Number((amountCents * 0.000099).toFixed(2)), net_amount: Number((amountCents * 0.009901).toFixed(2)),
      status: 'WAITING', buyer_name: String(body.buyerName || ''), buyer_phone: String(body.buyerPhone || ''),
      event_id: String(body.eventId || ''), raw_payload: out, occurred_at: new Date().toISOString()
    }, { onConflict: 'external_id' });
    return json({ ok: true, orderId: out.id, referenceId: refId, qrText: qr.text || '', qrImageUrl: qr.links?.find((l: any) => l.rel === 'QRCODE.PNG')?.href || '' });
  }
  if (action === 'sync_sales') {
    if (!cfg.token) return json({ ok: true, configured: false, synced: 0 });
    const { data: recent } = await supabase.from('pagbank_events').select('external_id, status').eq('status', 'WAITING').limit(20);
    let updated = 0;
    for (const row of recent || []) {
      const r = await fetch(`${pbBase}/orders/${encodeURIComponent(row.external_id)}`, { headers: { Authorization: `Bearer ${cfg.token}` } });
      if (!r.ok) continue;
      const ord = await r.json();
      const ch = ord?.charges?.[0];
      if (ch?.status && ch.status !== row.status) {
        await supabase.from('pagbank_events').update({ status: ch.status, raw_payload: ord }).eq('external_id', row.external_id);
        updated++;
      }
    }
    return json({ ok: true, configured: true, synced: updated });
  }
  return json({ ok: false, error: 'Ação desconhecida' }, 400);
});
