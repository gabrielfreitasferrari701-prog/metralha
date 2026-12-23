// Fila única do que espera confirmação. Usa as mesmas cobranças e a mesma conferência de "A receber":
// nada de regra nova de dinheiro aqui.
import { pdvChargeOpen } from './pdv-core.js';
import { fmtBRL, esc } from './store.js';
import { fmtDate, badge, openProofModal } from './ui.js';
import { collectReceivables, receiptFor, refuseCharge } from './receivables-core.js';
import { openReceiptReview } from './receipt-review.js';
import { commitLocal } from './local-commit.js';
import { updatePaymentProofStatus } from './supabase.js';
import { cachedPlans } from './especial-core.js';

const AREA = { Lojinha: 'lojinha', Eventos: 'eventos', Viagens: 'viagens', 'Associação': 'membros', 'Links Pix': 'financeiro', Combos: 'financeiro' };
let atual = '';

/* Espera confirmação: comprovante enviado, ou pedido da loja/evento ainda sem pagamento confirmado. */
export function filaConferir(state, allowed) {
  const pode = c => !allowed || allowed.has('financeiro') || allowed.has(AREA[c.source]);
  return collectReceivables(state)
    .filter(c => !c.paid && pode(c) && (c.status === 'Em análise'
      || ((c.kind === 'shop_order' || c.kind === 'event_order') && c.o.status === 'Pendente' && c.status !== 'Recusado')))
    .sort((a, b) => Number(!!b.proof) - Number(!!a.proof) || String(a.due || '9999').localeCompare(String(b.due || '9999')));
}

/* Outras confirmações que continuam na tela de origem. */
export function outrasEsperas(state, allowed) {
  const out = [], tem = a => !allowed || allowed.has(a);
  const add = (n, titulo, dica, rota, aba) => { if (n > 0) out.push({ n, titulo, dica, rota, aba }); };
  if (tem('financeiro')) {
    add((state.reconciliations || []).filter(r => r.status === 'Pendente').length, 'Conferir no extrato', 'vendas já lançadas', 'financeiro', 'conciliacao');
    add(cachedPlans().flatMap(p => p.parcels || []).filter(p => p.status === 'em_analise').length, 'Parcelamento especial', 'comprovante enviado', 'financeiro', 'receber');
  }
  if (tem('maquininha')) add((state.pdvCharges || []).filter(c => pdvChargeOpen(c)).length, 'Cobranças da venda no balcão', 'abertas', 'maquininha', 'cobrancas');
  if (tem('membros')) add((state.members || []).filter(m => m.status === 'Pendente').length, 'Pedidos de associação', 'aprovar cadastro', 'membros', 'pedidos');
  return out;
}

export function renderConferir(ctx) {
  const { state, allowed, podeConfirmar, navigate, persist, toast, openModal, closeModal, rerender } = ctx;
  const fila = filaConferir(state, allowed);
  const c = fila.find(x => x.key === atual) || fila[0];
  const outras = outrasEsperas(state, allowed);
  const cartao = c ? `<section class="card conf-card">
      <div class="conf-top"><strong class="conf-nome">${esc(c.payer)}</strong>${badge(c.proof ? 'Com comprovante' : 'Sem comprovante', c.proof ? 'success' : 'warning')}</div>
      <div class="conf-valor tabular">${fmtBRL(c.amount)}</div>
      <p>${esc(c.title)}</p>
      <p class="text-dim">${esc(c.source)}${c.turma ? ' · ' + esc(c.turma) : ''}${c.due ? ' · ' + fmtDate(c.due) : ''}</p>
      ${c.proof ? '<button type="button" class="btn btn-secondary" id="confVer">Ver comprovante</button>' : ''}
      <p class="conf-aviso">Só confirme depois de ver o dinheiro no extrato. Imagem de comprovante pode ser falsa.</p>
      ${c && podeConfirmar(AREA[c.source]) ? `<div class="conf-acoes">${c.proof ? '<button type="button" class="btn btn-secondary" id="confNao">Recusar comprovante</button>' : ''}<button type="button" class="btn btn-success" id="confSim">Confirmar</button></div>` : '<p class="text-dim">Seu acesso não confirma este pagamento.</p>'}
      ${c.o ? '<button type="button" class="btn btn-ghost btn-sm" id="confAbrir">Abrir a área deste pedido</button>' : ''}
    </section>` : '<section class="card conf-card conf-vazio"><strong>Tudo conferido</strong><p class="text-dim">Nenhum pagamento esperando confirmação.</p></section>';
  const linha = x => `<button type="button" class="conf-linha${x.key === c?.key ? ' ativa' : ''}" data-conf="${esc(x.key)}"><span><b>${esc(x.payer)}</b><small>${esc(x.title)}</small></span><strong class="tabular">${fmtBRL(x.amount)}</strong></button>`;
  return {
    html: `<div class="conf">
      <header class="conf-head"><h1>Conferir</h1>${fila.length ? badge(fila.length + ' na fila', 'warning') : ''}</header>
      ${cartao}
      ${fila.length > 1 ? `<h2 class="conf-sec">Na fila</h2><div class="card conf-lista">${fila.map(linha).join('')}</div>` : ''}
      ${outras.length ? `<h2 class="conf-sec">Também esperando</h2><div class="card conf-lista">${outras.map((o, i) => `<button type="button" class="conf-linha" data-outra="${i}"><span><b>${esc(o.titulo)}</b><small>${esc(o.dica)}</small></span><strong class="tabular">${o.n}</strong></button>`).join('')}</div>` : ''}
    </div>`,
    bind(root) {
      root.querySelectorAll('[data-conf]').forEach(b => b.addEventListener('click', () => { atual = b.dataset.conf; rerender(); window.scrollTo({ top: 0 }); }));
      root.querySelectorAll('[data-outra]').forEach(b => b.addEventListener('click', () => { const o = outras[Number(b.dataset.outra)]; navigate(o.rota, o.aba); }));
      if (!c) return;
      const site = async status => {
        const id = c.inst?.proofId || c.lk?.proofId;
        if (!id) return;
        const { error } = await updatePaymentProofStatus(id, status);
        if (error) toast('Salvo aqui, mas o envio do site não foi atualizado.');
      };
      root.querySelector('#confVer')?.addEventListener('click', () => openProofModal(openModal, c.proof, { title: 'Comprovante — ' + c.title, subtitle: `${c.payer} • ${fmtBRL(c.amount)}` }));
      root.querySelector('#confAbrir')?.addEventListener('click', () => navigate(c.ev ? 'eventos' : 'lojinha', 'pedidos'));
      root.querySelector('#confSim')?.addEventListener('click', () => {
        const { info, apply } = receiptFor(state, c);
        openReceiptReview(ctx, info, apply, async () => { await site('Aprovado'); atual = ''; rerender(); });
      });
      root.querySelector('#confNao')?.addEventListener('click', () => {
        openModal('Recusar comprovante', `<form id="confNaoForm"><p>${esc(c.payer)} • ${fmtBRL(c.amount)}. A cobrança continua em aberto.</p><div class="form-group"><label class="form-label">Motivo (a pessoa vê)</label><input class="input" name="motivo" required value="Pagamento não identificado"/></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Voltar</button><button class="btn btn-danger">Recusar</button></div></form>`, m => {
          m.querySelector('#confNaoForm').addEventListener('submit', async e => {
            e.preventDefault();
            const motivo = String(new FormData(e.target).get('motivo')).trim();
            try { commitLocal(state, persist, () => refuseCharge(state, collectReceivables(state).find(x => x.key === c.key), motivo)); } catch (err) { return toast(err.message); }
            closeModal(); await site('Recusado'); atual = ''; toast('Comprovante recusado.'); rerender();
          });
        });
      });
    }
  };
}
