/* Página do link secreto: só o parcelamento de quem recebeu o link. O código vem depois do "#". */
import { supabase } from './supabase.js';
import { esc, fmtBRL } from './store.js';
import { pixCheckoutCardHtml, bindPixCheckoutCard } from './sales-extras.js';

const app = document.getElementById('app');
const token = location.hash.slice(1);
const day = iso => String(iso || '').split('-').reverse().join('/');
const today = new Date().toLocaleDateString('en-CA');
let store = null;

const toast = text => {
  const node = document.createElement('div');
  node.setAttribute('role', 'status');
  node.style.cssText = 'position:fixed;left:16px;right:16px;bottom:16px;background:#1f125a;color:#fff;padding:12px;border-radius:10px;text-align:center;z-index:10';
  node.textContent = text;
  document.body.append(node);
  setTimeout(() => node.remove(), 3500);
};

const fail = () => { app.innerHTML = '<div class="box"><strong>Link não encontrado</strong><p>Confira se o endereço está completo ou fale com a tesouraria da Atlética.</p></div>'; };

async function load() {
  if (!/^[0-9a-f]{64}$/.test(token)) return fail();
  const [{ data: plan, error }, catalog] = await Promise.all([supabase.rpc('esp_ver', { p_token: token }), store ? null : supabase.rpc('loja_catalogo')]);
  if (error || !plan) return fail();
  if (catalog) store = catalog.data || {};
  const open = plan.parcelas.filter(p => p.status !== 'pago');
  const first = open.find(p => p.status === 'pendente');
  app.innerHTML = `<div class="box"><strong>Oi, ${esc(plan.nome)}!</strong><div>${esc(plan.descricao)} • total ${fmtBRL(plan.total_cents / 100)}</div>
      <div>${open.length ? `Falta ${fmtBRL(open.reduce((t, p) => t + p.amount_cents, 0) / 100)}` : 'Tudo pago. Obrigado!'}</div></div>
    ${plan.parcelas.map(p => {
      const late = p.status === 'pendente' && p.due_date < today;
      const [cls, text] = p.status === 'pago' ? ['pago', 'PAGA'] : p.status === 'em_analise' ? ['analise', 'EM CONFERÊNCIA'] : late ? ['atrasada', 'ATRASADA'] : ['vencer', 'A VENCER'];
      const name = p.number ? `Parcela ${p.number}` : 'Entrada';
      return `<div class="box"><div class="head"><strong>${name}</strong><span class="tag ${cls}">${text}</span></div>
        <div>${fmtBRL(p.amount_cents / 100)} • vence ${day(p.due_date)}</div>
        ${p === first ? pixCheckoutCardHtml(store, { amount: p.amount_cents / 100, txid: `ESP${p.id.slice(0, 8).toUpperCase()}`, description: name }) : ''}
        ${p.status === 'pago' ? '' : `<form data-id="${p.id}"><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required aria-label="Comprovante da ${name}"><button class="btn">${p.status === 'em_analise' ? 'Trocar comprovante' : 'Enviar comprovante'}</button></form>`}</div>`;
    }).join('')}`;
  bindPixCheckoutCard(app, toast);
  app.querySelectorAll('form').forEach(form => form.addEventListener('submit', event => send(event, form)));
}

async function send(event, form) {
  event.preventDefault();
  const file = form.querySelector('input').files[0], button = form.querySelector('button'), before = button.textContent;
  if (!file) return;
  if (file.size > 5 * 1048576) { toast('Arquivo acima de 5 MB. Envie um print.'); return; }
  button.disabled = true; button.textContent = 'Enviando...';
  const dataUrl = await new Promise((done, stop) => { const reader = new FileReader(); reader.onload = () => done(reader.result); reader.onerror = stop; reader.readAsDataURL(file); });
  const { data, error } = await supabase.functions.invoke('especial-comprovante', { body: { token, parcelId: form.dataset.id, dataUrl, proofName: file.name } });
  if (error || !data?.ok) { button.disabled = false; button.textContent = before; toast('Não foi possível enviar. Tente de novo ou chame a tesouraria.'); return; }
  toast('Comprovante enviado. A tesouraria vai conferir.');
  load();
}

load().catch(() => { app.innerHTML = '<div class="box">Sem conexão. Recarregue a página.</div>'; });
