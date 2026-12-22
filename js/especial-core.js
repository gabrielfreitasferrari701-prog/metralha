/* Parcelamento especial em Pix. Fica em tabelas próprias do banco, que só admin e tesouraria leem.
   Nada daqui entra no arquivo geral do painel, que as outras áreas conseguem ler. */
import { supabase } from './supabase.js';

const BUCKET = 'parcelamentos';
const cents = v => Math.round(Number(v || 0) * 100);
let cache = [];
// Parcelamento que outra tela pediu para abrir.
export const wanted = { plan: '' };

export const cachedPlans = () => cache;
export const plansOf = (name, norm) => cache.filter(p => norm(p.person_name) === norm(name));

export async function loadPlans() {
  const { data, error } = await supabase.from('special_plans').select('*, special_installments(*)').order('created_at', { ascending: false });
  if (error) throw error;
  cache = (data || []).map(p => ({ ...p, parcels: [...(p.special_installments || [])].sort((a, b) => a.number - b.number) }));
  return cache;
}

function addMonths(iso, months) {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

/* Entrada (parcela 0, opcional) e o restante dividido em n parcelas mensais; a sobra de centavos vai na última. */
export function buildParcels({ total, entry = 0, entryDate, count, firstDue }) {
  const all = cents(total), down = cents(entry), n = Math.trunc(Number(count));
  if (all <= 0 || down < 0 || down >= all || !(n >= 1 && n <= 60) || !firstDue || (down && !entryDate)) return [];
  const rest = all - down, each = Math.floor(rest / n);
  if (each <= 0) return [];
  const out = down ? [{ number: 0, due_date: entryDate, amount_cents: down }] : [];
  for (let i = 1; i <= n; i++) out.push({ number: i, due_date: addMonths(firstDue, i - 1), amount_cents: i === n ? rest - each * (n - 1) : each });
  return out;
}

/* Valores diferentes: o que foi digitado à mão fica; o resto do total é dividido entre as outras parcelas. */
export function spread(parcels, totalCents) {
  const free = parcels.filter(p => !p.fixed);
  const rest = totalCents - parcels.filter(p => p.fixed).reduce((t, p) => t + p.amount_cents, 0);
  const each = free.length ? Math.floor(rest / free.length) : 0;
  free.forEach((p, i) => { p.amount_cents = Math.max(0, i === free.length - 1 ? rest - each * (free.length - 1) : each); });
  return parcels;
}
export function nextDate(parcels) {
  const last = parcels.at(-1)?.due_date;
  return last ? addMonths(last, 1) : new Date().toLocaleDateString('en-CA');
}

export async function createPlan(plan, parcels) {
  const { data, error } = await supabase.rpc('esp_criar', { p_plano: plan, p_parcelas: parcels });
  if (error) throw error;
  return data;
}

async function update(table, id, values) {
  const { data, error } = await supabase.from(table).update(values).eq('id', id).select('id');
  if (error || !data?.length) throw error || new Error('Sem permissão para alterar.');
}
export const updatePlan = (id, values) => update('special_plans', id, values);
export const updateParcel = (id, values) => update('special_installments', id, values);

export async function uploadProof(file) {
  const types = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
  if (!types[file.type]) throw new Error('Use JPEG, PNG, WebP ou PDF.');
  if (file.size > 5 * 1048576) throw new Error('Arquivo acima de 5 MB.');
  const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join('');
  const path = `org-metralha/${new Date().getFullYear()}/${sha}.${types[file.type]}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error && !/already exists|duplicate/i.test(error.message || '') && String(error.statusCode) !== '409') throw new Error('Não foi possível enviar o comprovante.');
  return { path, name: String(file.name || 'comprovante').slice(0, 120), at: new Date().toISOString(), by: 'tesouraria' };
}

export async function proofUrl(path) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 300);
  if (error || !data?.signedUrl) throw new Error('Não foi possível abrir o arquivo.');
  return data.signedUrl;
}

export const planLink = token => `${/^(localhost|127\.)/.test(location.hostname) ? location.origin : 'https://metralha.vercel.app'}/parcelamento.html#${token}`;
