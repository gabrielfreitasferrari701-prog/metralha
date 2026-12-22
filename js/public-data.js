/* Dados da loja pública. Nada vem do workspace inteiro: o servidor entrega o catálogo e,
   por link ou login, apenas o registro da própria pessoa. */
import { supabase } from './supabase.js';

const TOKEN = 'metralha_member_token';
const rpc = async (name, args) => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
};
export const fetchCatalog = () => rpc('loja_catalogo');
export const fetchCoupon = code => rpc('loja_cupom', { p_codigo: code });
export const memberToken = () => { try { return localStorage.getItem(TOKEN) || ''; } catch { return ''; } };

const upsert = (list, row, key = 'id') => {
  const i = list.findIndex(x => x[key] === row[key]);
  if (i < 0) list.push(row); else list[i] = { ...list[i], ...row };
};
/* Os marcadores só contam vagas ocupadas; ao receber o registro real, um marcador sai. */
const takeSeats = (order, n) => { if (order?.tickets?.length && n > 0) order.tickets.splice(0, n); };

export function mergePrivate(state, data) {
  if (!data) return;
  for (const key of ['members', 'orders', 'paymentLinks', 'partners']) {
    for (const row of data[key] || []) upsert(state[key] ||= [], row);
  }
  for (const item of data.events || []) {
    const events = state.events ||= [];
    let ev = events.find(e => e.id === item.id);
    if (item.replace) { if (ev) Object.assign(ev, item.replace); else events.push(item.replace); continue; }
    if (!ev) { ev = { ...item.event }; events.push(ev); }
    ev.orders ||= [];
    const holder = ev.orders.find(o => o.id === '_reservados');
    for (const order of item.orders || []) {
      if (!ev.orders.some(o => o.id === order.id) && (order.status === 'Aprovado' || (order.status === 'Pendente' && order.reserved))) takeSeats(holder, (order.tickets || []).length);
      upsert(ev.orders, order);
    }
  }
  for (const item of data.trips || []) {
    const trips = state.trips ||= [];
    let trip = trips.find(t => t.id === item.id);
    if (!trip) { trip = { ...item.trip }; trips.push(trip); }
    trip.registrations ||= [];
    for (const reg of item.registrations || []) {
      if (!trip.registrations.some(r => r.id === reg.id) && reg.status !== 'Cancelada') {
        const i = trip.registrations.findIndex(r => r.id === '_reservado' && r.status === reg.status && r.packageId === reg.packageId);
        if (i >= 0) trip.registrations.splice(i, 1);
      }
      upsert(trip.registrations, reg);
    }
  }
}

/* Sessão do associado salva neste aparelho: busca só o que é dele. */
export async function restoreMember(state) {
  const token = memberToken();
  if (!token) return;
  const data = await rpc('loja_conta', { p_token: token });
  if (data) mergePrivate(state, data); else localStorage.removeItem(TOKEN);
}

export async function remoteLogin(state, ident, phone) {
  const data = await rpc('loja_entrar', { p_ident: String(ident || '').trim(), p_fone: String(phone || '') });
  if (data?.error === 'limite') throw new Error('Muitas tentativas. Espere uma hora e tente de novo.');
  if (!data || data.error) return false;
  try { localStorage.setItem(TOKEN, data.token); } catch {}
  mergePrivate(state, data);
  return true;
}

export function remoteLogout() {
  const token = memberToken();
  if (!token) return;
  try { localStorage.removeItem(TOKEN); } catch {}
  rpc('loja_sair', { p_token: token }).catch(() => {});
}

export async function hydrateLink(state, qs) {
  const get = k => qs.get(k) || '';
  if (get('ingresso')) mergePrivate(state, await rpc('loja_ingresso', { p_codigo: get('ingresso').split('.')[0] }));
  if (get('parcela')) mergePrivate(state, await rpc('loja_parcela', { p_chave: get('parcela') }));
  if (get('pagar')) mergePrivate(state, await rpc('loja_link', { p_codigo: get('pagar') }));
  if (get('porta')) mergePrivate(state, await rpc('loja_portaria', { p_chave: get('porta') }));
  if (get('validar')) await hydrateCard(state, get('validar'));
}

export async function hydrateCard(state, code) {
  const member = await rpc('loja_carteirinha', { p_codigo: code });
  if (member && !(state.members || []).some(m => m.id === member.id)) (state.members ||= []).push(member);
}

/* Comprovante do comprador: vai para a pasta privada pela função do servidor. */
export async function sendPublicProof({ targetKey, payerName, dataUrl, proofName = '', notes = '' }) {
  const { data, error } = await supabase.functions.invoke('enviar-comprovante', { body: { targetKey, payerName, dataUrl, proofName, notes } });
  if (error || !data?.ok) throw error || new Error(data?.error || 'Não foi possível enviar o comprovante.');
  return data;
}
