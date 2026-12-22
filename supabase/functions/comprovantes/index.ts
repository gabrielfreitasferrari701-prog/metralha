import { createClient } from 'jsr:@supabase/supabase-js@2';
import { MAX_BYTES, sniff } from './validar.js';

const ORG = 'org-metralha';
const MODULES = ['financeiro', 'esportes', 'viagens', 'associacao', 'lojinha', 'eventos', 'bateria', 'pdv'];
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const text = (value: FormDataEntryValue | null, max: number) => String(value ?? '').trim().slice(0, max) || null;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Método não permitido' });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: auth } = await admin.auth.getUser(token);
  if (!auth?.user) return reply(401, { error: 'Entre novamente' });
  const { data: roles, error: roleError } = await admin.from('org_memberships').select('role').eq('org_id', ORG).eq('user_id', auth.user.id).eq('active', true);
  if (roleError) return reply(500, { error: 'Não foi possível conferir o acesso' });
  if (!roles.some((r) => r.role === 'admin' || r.role === 'tesouraria')) return reply(403, { error: 'Sem permissão financeira' });

  // Ver um comprovante: link assinado que vale 5 minutos.
  if ((req.headers.get('content-type') || '').startsWith('application/json')) {
    const { id } = await req.json().catch(() => ({}));
    const { data: receipt } = await admin.from('receipts').select('storage_path, mime_type').eq('org_id', ORG).eq('id', String(id)).maybeSingle();
    if (!receipt) return reply(404, { error: 'Comprovante não encontrado' });
    const { data, error } = await admin.storage.from('receipts').createSignedUrl(receipt.storage_path, 300);
    return error ? reply(500, { error: 'Não foi possível abrir o arquivo' }) : reply(200, { url: data.signedUrl, mime: receipt.mime_type });
  }

  if (Number(req.headers.get('content-length') || 0) > MAX_BYTES + 100_000) return reply(413, { error: 'Arquivo acima de 10 MB' });
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!form || !(file instanceof File)) return reply(400, { error: 'Envie um arquivo' });
  if (file.size < 1 || file.size > MAX_BYTES) return reply(413, { error: 'Arquivo acima de 10 MB ou vazio' });
  const module = String(form.get('module'));
  const amount = Number(form.get('amount_cents'));
  if (!MODULES.includes(module)) return reply(400, { error: 'Área inválida' });
  if (!Number.isSafeInteger(amount) || amount <= 0) return reply(400, { error: 'Valor inválido' });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) return reply(415, { error: 'Use uma imagem JPEG, PNG, WebP ou um PDF' });
  const sha256 = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const duplicate = () => reply(409, { error: 'Esse arquivo já foi enviado antes' });
  const { data: existing } = await admin.from('receipts').select('id').eq('org_id', ORG).eq('sha256', sha256).maybeSingle();
  if (existing) return duplicate();

  const path = `${ORG}/${module}/${new Date().getUTCFullYear()}/${crypto.randomUUID()}.${kind.ext}`;
  const upload = await admin.storage.from('receipts').upload(path, bytes, { contentType: kind.mime });
  if (upload.error) return reply(500, { error: 'Não foi possível guardar o arquivo' });
  const { data, error } = await admin.from('receipts').insert({
    org_id: ORG, module, storage_path: path, file_name: file.name.slice(0, 255) || `comprovante.${kind.ext}`, mime_type: kind.mime,
    file_size: file.size, sha256, amount_cents: amount, payer_name: text(form.get('payer_name'), 120),
    bank_reference: text(form.get('bank_reference'), 120), reference_note: text(form.get('reference_note'), 200), created_by: auth.user.id
  }).select('id').single();
  if (error) {
    await admin.storage.from('receipts').remove([path]);
    return error.code === '23505' ? duplicate() : reply(500, { error: 'Não foi possível registrar o comprovante' });
  }
  return reply(201, { id: data.id });
});
