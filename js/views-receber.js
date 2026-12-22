import { viewEspecial } from './views-especial.js';
import { cachedPlans, wanted } from './especial-core.js';
const specialToReview = () => cachedPlans().filter(p => p.status === 'ativo').flatMap(p => p.parcels).filter(i => i.status === 'em_analise').length;
/* A receber: cobranças de todas as origens, compromissos a receber e comprovantes. */
import { esc, fmtBRL } from './store.js';
import { todayIso, fmtDate, badge, kpi, filterChips, emptyState, confirmDialog, copyText, shortCode, uid, sum, bindLiveSearch, openProofModal } from './ui.js';
import { openReceiptReview } from './receipt-review.js';
import { commitLocal } from './local-commit.js';
import { uploadProofFile, updatePaymentProofStatus } from './supabase.js';
import { collectReceivables, findReceivable, receiptFor, refuseCharge, attachToCharge, normalizePhone, reminderMessage, markReminded, createCombo, cancelCombo, toCents } from './receivables-core.js';
import { viewComprovantes, proofsInReview } from './views-comprovantes.js';

const ORIGINS = ['Viagens', 'Lojinha', 'Eventos', 'Associação', 'Combos', 'Links Pix'];
const TONE = { Pago: 'success', 'Em análise': 'accent', Atrasado: 'danger', Recusado: 'danger', 'A vencer': 'warning' };
const LABEL = { Pago: 'Paga', Atrasado: 'Atrasada', Recusado: 'Recusada' };
const norm = v => String(v ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
let section = 'cobrancas', filter = 'todas', origin = '', query = '';

export function focusReceivables({ tab = 'cobrancas', status = 'todas', text = '' } = {}) { section = tab; filter = status; query = text; origin = ''; }

/* Chave Pix cadastrada numa conta da Atlética (nunca a chave de teste do aparelho). */
export function pixKeyOf(state) {
  const accounts = (state.accounts || []).filter(a => a.active !== false && a.pixKey);
  return (accounts.find(a => a.id === state.storeConfig?.receivingAccountId) || accounts[0])?.pixKey || state.cnpj || '';
}

const matches = c => filter === 'todas' || (filter === 'analise' && c.status === 'Em análise') || (filter === 'atrasadas' && !c.paid && c.status !== 'Em análise' && c.due && c.due < todayIso())
  || (filter === 'avencer' && !c.paid && c.status !== 'Em análise' && !(c.due && c.due < todayIso())) || (filter === 'pagas' && c.paid);
const rank = c => ({ 'Em análise': 0, Atrasado: 1, Recusado: 2, 'A vencer': 3, Pago: 4 })[c.status];

function actions(c) {
  const key = esc(c.key);
  if (c.paid) return c.proof ? `<button type="button" class="btn btn-ghost btn-xs" data-rc="view" data-key="${key}">Ver comprovante</button>` : '';
  if (c.status === 'Em análise') return `${c.proof ? `<button type="button" class="btn btn-ghost btn-xs" data-rc="view" data-key="${key}">Ver comprovante</button>` : ''}<button type="button" class="btn btn-success btn-xs" data-rc="settle" data-key="${key}">Conferir / Baixar</button><button type="button" class="btn btn-ghost btn-xs text-danger" data-rc="refuse" data-key="${key}">Recusar</button>`;
  return `<button type="button" class="btn btn-secondary btn-xs" data-rc="whatsapp" data-key="${key}">${c.status === 'Recusado' ? 'Avisar no WhatsApp' : 'Cobrar WhatsApp'}</button><button type="button" class="btn btn-ghost btn-xs" data-rc="copy" data-key="${key}">Copiar msg</button><label class="btn btn-ghost btn-xs rcv-file">Anexar comprovante<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" data-rc-file data-key="${key}" hidden/></label>`;
}

function row(c) {
  const reminded = c.remindedAt && !c.paid ? `<span class="rcv-note">Cobrado em ${fmtDate(c.remindedAt).slice(0, 5)}</span>` : '';
  return `<tr>
    <td data-label="Pagador / Turma"><button type="button" class="rcv-name" data-rc="detail" data-key="${esc(c.key)}">${esc(c.payer)}</button><span class="rcv-note">${esc(c.turma || c.source)}</span></td>
    <td data-label="Item / Parcela"><strong>${esc(c.item)}</strong><span class="rcv-note">${c.total > 1 ? `Parcela ${c.n}/${c.total}` : 'Parcela única'}</span></td>
    <td data-label="Vencimento / Valor"><strong class="tabular">${fmtBRL(c.amount)}</strong><span class="rcv-note">${c.paid ? (c.paidAt ? 'Pago em ' + fmtDate(c.paidAt) : '') : (c.due ? fmtDate(c.due) : 'Sem vencimento') + (c.estimated ? ' (estimado)' : '')}${!c.paid && toCents(c.amount) < toCents(c.full) ? ` · saldo de ${fmtBRL(c.full)}` : ''}</span></td>
    <td data-label="Status / Comprovante">${badge(LABEL[c.status] || c.status, TONE[c.status])}<span class="rcv-note">${c.status === 'Recusado' ? esc(c.reason) : c.proof ? 'Com comprovante' : 'Sem comprovante'}</span>${reminded}</td>
    <td data-label="Ações"><div class="rcv-actions">${actions(c)}</div></td>
  </tr>`;
}

function charges(ctx) {
  const { state } = ctx;
  const all = collectReceivables(state);
  const open = all.filter(c => !c.paid);
  const review = open.filter(c => c.status === 'Em análise');
  const late = open.filter(c => c.status !== 'Em análise' && c.due && c.due < todayIso());
  const soon = open.filter(c => c.status !== 'Em análise' && !(c.due && c.due < todayIso()));
  const month = todayIso().slice(0, 7);
  const received = (state.transactions || []).filter(t => Number(t.amount) > 0 && t.kind !== 'transfer' && !t.refundOfTxId && String(t.date || '').startsWith(month) && /^(ev|shop|link|trip|socio|combo|pdv|sale):/.test(t.origin || ''));
  const list = all.filter(c => matches(c) && (!origin || c.source === origin)).sort((a, b) => rank(a) - rank(b) || String(a.due || '').localeCompare(String(b.due || '')));
  const words = norm(query).split(/\s+/).filter(Boolean);
  const shown = list.filter(c => words.every(w => norm([c.payer, c.turma, c.item, c.code, c.phone, fmtBRL(c.amount)].join(' ')).includes(w)));
  return `<div class="rcv-kpis">${kpi('Em análise', fmtBRL(sum(review, c => c.amount)), `${review.length} comprovante(s)`, review.length ? 'accent' : '')}${kpi('Atrasado', fmtBRL(sum(late, c => c.amount)), `${late.length} cobrança(s)`, late.length ? 'danger' : '')}${kpi('A vencer', fmtBRL(sum(soon, c => c.amount)), `${soon.length} cobrança(s)`, 'warning')}${kpi('Recebido no mês', fmtBRL(sum(received, t => Number(t.amount))), 'entradas de cobranças no extrato', 'success')}</div>
    <div class="card rcv-card">
      <div class="rcv-toolbar">${filterChips([{ id: 'analise', label: 'Em análise', count: review.length }, { id: 'atrasadas', label: 'Atrasadas', count: late.length }, { id: 'avencer', label: 'A vencer', count: soon.length }, { id: 'pagas', label: 'Pagas', count: all.length - open.length }, { id: 'todas', label: 'Todas', count: all.length }], filter, 'data-rc-filter')}
        <div class="rcv-buttons"><button type="button" class="btn btn-ghost btn-sm" id="rcvSync">Buscar comprovantes enviados</button><button type="button" class="btn btn-primary btn-sm" id="rcvCombo">+ Novo parcelamento</button></div></div>
      <div class="rcv-search"><select class="select" id="rcvOrigin" aria-label="Origem"><option value="">Todas as origens</option>${ORIGINS.map(o => `<option ${o === origin ? 'selected' : ''}>${o}</option>`).join('')}</select><input class="input" type="search" id="rcvQuery" aria-label="Buscar cobrança" placeholder="Buscar pagador, turma, item ou código" value="${esc(query)}"/><span class="text-muted">${shown.length} resultado(s)</span></div>
      ${shown.length ? `<div class="rcv-table-wrap"><table class="rcv-table"><thead><tr><th>Pagador / Turma</th><th>Item / Parcela</th><th>Vencimento / Valor</th><th>Status / Comprovante</th><th>Ações</th></tr></thead><tbody>${shown.map(row).join('')}</tbody></table></div>` : emptyState('', 'Nenhuma cobrança neste filtro', 'Parcelas de viagens, Lojinha, eventos, associação, combos e links Pix aparecem aqui.')}
    </div>`;
}

export function viewReceber(ctx, obligations) {
  const { state, rerender } = ctx;
  if (wanted.plan) section = 'especial';
  const inner = section === 'compromissos' ? obligations(ctx) : section === 'comprovantes' ? viewComprovantes(ctx) : section === 'especial' ? viewEspecial(ctx) : { html: charges(ctx), bind: root => bindCharges(ctx, root) };
  const reviewing = proofsInReview(state);
  return {
    html: `<div class="fin-subnav" role="tablist">${[['cobrancas', 'Cobranças'], ['compromissos', 'Compromissos'], ['comprovantes', 'Comprovantes' + (reviewing ? ` (${reviewing})` : '')], ['especial', 'Parcelamento especial' + (specialToReview() ? ` (${specialToReview()})` : '')]].map(([id, label]) => `<button type="button" role="tab" class="trip-tab ${section === id ? 'active' : ''}" aria-selected="${section === id}" data-rc-section="${id}">${label}</button>`).join('')}</div>${inner.html}`,
    bind(root) {
      root.querySelectorAll('[data-rc-section]').forEach(b => b.addEventListener('click', () => { section = b.dataset.rcSection; rerender(); }));
      inner.bind?.(root);
    }
  };
}

function save(ctx, mutate) {
  try { commitLocal(ctx.state, ctx.persist, mutate); return true; } catch (err) { ctx.toast(err.message); return false; }
}

function settle(ctx, c) {
  const { info, apply } = receiptFor(ctx.state, c);
  openReceiptReview(ctx, info, apply, async () => {
    const id = c.inst?.proofId || c.lk?.proofId;
    if (id) { const { error } = await updatePaymentProofStatus(id, 'Aprovado'); if (error) ctx.toast('Baixa salva, mas o comprovante do site não foi sincronizado.'); }
    ctx.rerender();
  });
}

/* Executa a ação; se faltar telefone, pede só o número e segue para o WhatsApp. */
function remind(ctx, c, copyOnly) {
  const { state, openModal, closeModal, toast, rerender } = ctx;
  const key = pixKeyOf(state);
  if (!key) return toast('Cadastre a chave Pix em Financeiro, Contas.');
  const message = reminderMessage(c, key);
  if (copyOnly) return copyText(message, toast);
  const open = phone => {
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
    if (save(ctx, () => markReminded(state, findReceivable(state, c.key)))) rerender();
  };
  const phone = normalizePhone(c.phone);
  if (phone) return open(phone);
  openModal('Telefone de ' + c.payer, `<form id="rcPhone" class="single-column"><div class="form-group"><label class="form-label">WhatsApp com DDD</label><input class="input" name="phone" inputmode="tel" placeholder="(65) 99999-9999" required/></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar e abrir WhatsApp</button></div></form>`, m => m.querySelector('#rcPhone').addEventListener('submit', e => {
    e.preventDefault();
    const value = new FormData(e.target).get('phone'), normalized = normalizePhone(value);
    if (!normalized) return toast('Informe DDD e número.');
    if (!save(ctx, () => findReceivable(state, c.key).setPhone(String(value).trim()))) return;
    closeModal(); open(normalized);
  }));
}

function refuse(ctx, c) {
  const { state, openModal, closeModal, toast, rerender } = ctx;
  openModal('Recusar comprovante', `<form id="rcRefuse" class="single-column"><p><strong>${esc(c.payer)}</strong><br>${esc(c.title)} · ${fmtBRL(c.amount)}</p><div class="form-group"><label class="form-label">Motivo curto</label><input class="input" name="reason" maxlength="120" required placeholder="Ex.: valor diferente do cobrado"/></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-danger">Recusar</button></div></form>`, m => m.querySelector('#rcRefuse').addEventListener('submit', e => {
    e.preventDefault();
    const reason = String(new FormData(e.target).get('reason')).trim();
    if (!reason) return;
    closeModal();
    confirmDialog(openModal, closeModal, 'Recusar comprovante', `A cobrança de ${c.payer} volta a ficar em aberto.`, () => {
      if (!save(ctx, () => refuseCharge(state, findReceivable(state, c.key), reason))) return;
      const id = c.inst?.proofId || c.lk?.proofId;
      if (id) updatePaymentProofStatus(id, 'Recusado');
      toast('Comprovante recusado. Use "Avisar no WhatsApp".'); rerender();
    }, 'Recusar');
  }));
}

function detail(ctx, c) {
  const { state, openModal, closeModal, toast, rerender } = ctx;
  const comboPaid = c.combo?.installments.some(i => i.status === 'Pago' || i.partials?.length);
  openModal(c.payer, `<div class="single-column">
    <p><strong>${esc(c.title)}</strong><br>${fmtBRL(c.amount)}${toCents(c.amount) < toCents(c.full) ? ` em aberto de ${fmtBRL(c.full)}` : ''} · ${esc(c.source)}</p>
    ${c.combo ? `<ul class="rcv-lines">${c.combo.items.map(i => `<li><span>${esc(i.label)}<small>${esc(i.center)}</small></span><strong>${fmtBRL(i.amount)}</strong></li>`).join('')}</ul>` : ''}
    ${!c.paid ? `<div class="form-group"><label class="form-label">Vencimento${c.estimated ? ' (estimado pela data da inscrição)' : ''}</label><input class="input" type="date" id="rcDue" value="${esc(c.due || '')}"/></div>` : ''}
    ${c.remindedAt ? `<p class="text-muted">Última cobrança em ${fmtDate(c.remindedAt)} por ${esc(c.remindedBy)}.</p>` : ''}
    ${c.history.length ? `<h4>Recebimentos</h4><ul class="rcv-lines">${c.history.map((h, i) => `<li><span>${fmtDate(h.at)}${h.proof ? ` <button type="button" class="btn btn-ghost btn-xs" data-rc-old="${i}">Ver comprovante</button>` : ''}</span><strong>${fmtBRL(h.amount)}</strong></li>`).join('')}</ul>` : ''}
    <div class="rcv-actions">${!c.paid ? '<button type="button" class="btn btn-secondary btn-sm" id="rcManual">Conferir pelo extrato</button>' : ''}${c.link && !c.paid ? '<button type="button" class="btn btn-ghost btn-sm" id="rcLink">Copiar link Pix</button>' : ''}${c.lk && !c.paid ? '<button type="button" class="btn btn-ghost btn-sm" id="rcEdit">Editar link</button><button type="button" class="btn btn-ghost btn-sm text-danger" id="rcDelete">Apagar link</button>' : ''}${c.combo && !comboPaid ? '<button type="button" class="btn btn-ghost btn-sm text-danger" id="rcUndoCombo">Desfazer parcelamento</button>' : ''}</div></div>`, m => {
    m.querySelector('#rcDue')?.addEventListener('change', e => { if (e.target.value && save(ctx, () => { const t = findReceivable(state, c.key).target(); t.due = e.target.value; })) { closeModal(); toast('Vencimento ajustado.'); rerender(); } });
    m.querySelectorAll('[data-rc-old]').forEach(b => b.addEventListener('click', () => openProofModal(openModal, c.history[Number(b.dataset.rcOld)].proof, { title: 'Comprovante — ' + c.title })));
    m.querySelector('#rcManual')?.addEventListener('click', () => settle(ctx, c));
    m.querySelector('#rcLink')?.addEventListener('click', () => copyText(c.link, toast));
    m.querySelector('#rcEdit')?.addEventListener('click', () => editLink(ctx, c.lk));
    m.querySelector('#rcDelete')?.addEventListener('click', () => confirmDialog(openModal, closeModal, 'Apagar link de cobrança', `Apagar o link "${c.lk.title}" (${fmtBRL(c.lk.amount)})? Essa ação não pode ser desfeita.`, () => {
      if (save(ctx, () => { state.paymentLinks = state.paymentLinks.filter(x => x.id !== c.lk.id); })) { toast('Link apagado.'); rerender(); }
    }, 'Apagar'));
    m.querySelector('#rcUndoCombo')?.addEventListener('click', () => confirmDialog(openModal, closeModal, 'Desfazer parcelamento', 'Os itens voltam a ser cobrados separadamente.', () => {
      if (save(ctx, () => cancelCombo(state, c.combo.id))) { toast('Parcelamento desfeito.'); rerender(); }
    }, 'Desfazer'));
  });
}

function editLink(ctx, lk) {
  const { state, openModal, closeModal, toast, rerender } = ctx;
  openModal('Editar link de cobrança Pix', `<form id="plEditForm" class="single-column">
    <div class="form-group"><label class="form-label">Descrição</label><input class="input" name="title" required value="${esc(lk.title || '')}"/></div>
    <div class="form-group"><label class="form-label">Valor (R$)</label><input class="input" type="number" step="0.01" min="0.5" name="amount" required value="${lk.amount}"/></div>
    <div class="form-group"><label class="form-label">Vencimento</label><input class="input" type="date" name="due" value="${esc(lk.due || todayIso())}"/></div>
    <div class="form-group"><label class="form-label">Nome do pagador</label><input class="input" name="payerName" value="${esc(lk.payerName || '')}"/></div>
    <div class="form-group"><label class="form-label">WhatsApp</label><input class="input" name="payerWhatsapp" value="${esc(lk.payerWhatsapp || '')}"/></div>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, m => m.querySelector('#plEditForm').addEventListener('submit', e => {
    e.preventDefault(); const fd = new FormData(e.target);
    const title = String(fd.get('title')).trim(), amount = Math.round(Number(fd.get('amount')) * 100) / 100;
    if (!title || !(amount >= .5)) return toast('Confira descrição e valor.');
    if (!save(ctx, () => Object.assign(state.paymentLinks.find(x => x.id === lk.id), { title, amount, due: String(fd.get('due') || todayIso()), payerName: String(fd.get('payerName') || '').trim(), payerWhatsapp: String(fd.get('payerWhatsapp') || '').trim() }))) return;
    closeModal(); toast('Link atualizado.'); rerender();
  }));
}

function comboForm(ctx) {
  const { state, openModal, closeModal, toast, rerender } = ctx;
  const open = collectReceivables(state).filter(c => !c.paid && c.source !== 'Combos');
  const names = [...new Set([...open.map(c => c.payer), ...(state.members || []).map(m => m.name)])].filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const centers = [...new Set(['Geral', ...Object.keys(state.rolePerms || {}).filter(r => r !== 'Membro'), ...(state.finCenters || [])])];
  const centerFor = c => centers.find(x => norm(x).includes(norm(c.source).slice(0, 5))) || 'Geral';
  const line = () => `<fieldset class="combo-line" data-line><select class="select" data-f="type" aria-label="Tipo">${['Associação', 'Lojinha', 'Viagens', 'Eventos', 'Esportes', 'Outro'].map(t => `<option>${t}</option>`).join('')}</select><input class="input" data-f="label" aria-label="Descrição" placeholder="Descrição"/><input class="input" data-f="amount" type="number" step="0.01" min="0.01" aria-label="Valor" placeholder="Valor (R$)"/><select class="select" data-f="center" aria-label="Centro de custos">${centers.map(c => `<option>${esc(c)}</option>`).join('')}</select><button type="button" class="btn btn-ghost btn-xs" data-remove>Remover item</button></fieldset>`;
  openModal('Novo parcelamento', `<form id="combo" class="single-column">
    <div class="form-group"><label class="form-label">Pagador</label><input class="input" name="payer" list="comboNames" required autocomplete="off"/><datalist id="comboNames">${names.map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist></div>
    <div class="form-group"><label class="form-label">WhatsApp</label><input class="input" name="phone" inputmode="tel"/></div>
    <div data-open></div>
    <div data-lines></div><button type="button" class="btn btn-secondary btn-sm" data-add>+ Item avulso</button>
    <div class="form-group"><label class="form-label">Número de parcelas</label><input class="input" type="number" name="count" min="1" max="24" value="3" required/></div>
    <div class="form-group"><label class="form-label">Primeiro vencimento</label><input class="input" type="date" name="due" value="${todayIso()}" required/></div>
    <p class="combo-total" data-total></p>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Criar parcelamento</button></div></form>`, m => {
    const form = m.querySelector('#combo'), lines = m.querySelector('[data-lines]'), box = m.querySelector('[data-open]');
    let mine = [];
    const items = () => [
      ...[...box.querySelectorAll('input:checked')].map(i => { const c = mine[Number(i.value)]; return { ref: c.key, label: c.title, amount: c.amount, type: c.source, center: centerFor(c) }; }),
      ...[...lines.querySelectorAll('[data-line]')].map(l => Object.fromEntries([...l.querySelectorAll('[data-f]')].map(f => [f.dataset.f, f.value]))).filter(i => i.label || i.amount)
    ];
    const total = () => { const v = sum(items(), i => Number(i.amount) || 0), n = Number(form.elements.count.value) || 1; m.querySelector('[data-total]').textContent = `Total ${fmtBRL(v)} em ${n}x de ${fmtBRL(Math.floor(v * 100 / n) / 100)}`; };
    form.elements.payer.addEventListener('input', () => {
      const name = norm(form.elements.payer.value).trim();
      mine = name ? open.filter(c => norm(c.payer).trim() === name) : [];
      box.innerHTML = mine.length ? `<p class="form-label">Cobranças em aberto desta pessoa</p>${mine.map((c, i) => `<label class="combo-open"><input type="checkbox" value="${i}"/><span>${esc(c.title)}<small>${esc(c.source)}</small></span><strong>${fmtBRL(c.amount)}</strong></label>`).join('')}` : '';
      if (mine[0]?.phone && !form.elements.phone.value) form.elements.phone.value = mine[0].phone;
      total();
    });
    const add = () => { lines.insertAdjacentHTML('beforeend', line()); const l = lines.lastElementChild; l.querySelector('[data-remove]').addEventListener('click', () => { l.remove(); total(); }); };
    m.querySelector('[data-add]').addEventListener('click', add);
    form.addEventListener('input', total);
    total();
    form.addEventListener('submit', e => {
      e.preventDefault(); const fd = new FormData(form);
      if (!save(ctx, () => createCombo(state, { payer: fd.get('payer'), phone: String(fd.get('phone') || '').trim(), items: items(), installments: fd.get('count'), firstDue: fd.get('due') }))) return;
      closeModal(); toast('Parcelamento criado.'); rerender();
    });
  });
}

function bindCharges(ctx, root) {
  const { state, rerender, toast } = ctx;
  root.querySelectorAll('[data-rc-filter]').forEach(b => b.addEventListener('click', () => { filter = b.dataset.rcFilter; rerender(); }));
  root.querySelector('#rcvOrigin')?.addEventListener('change', e => { origin = e.target.value; rerender(); });
  bindLiveSearch(root.querySelector('#rcvQuery'), v => { query = v; }, rerender);
  root.querySelector('#rcvSync')?.addEventListener('click', () => ctx.syncIncomingProofs?.(false));
  root.querySelector('#rcvCombo')?.addEventListener('click', () => comboForm(ctx));
  root.querySelectorAll('[data-rc]').forEach(b => b.addEventListener('click', () => {
    const c = findReceivable(state, b.dataset.key);
    if (!c) return toast('Essa cobrança mudou. Atualize a tela.');
    const what = b.dataset.rc;
    if (what === 'view') openProofModal(ctx.openModal, c.proof, { title: 'Comprovante — ' + c.title, subtitle: `${c.payer} • ${fmtBRL(c.amount)}` });
    else if (what === 'settle') settle(ctx, c);
    else if (what === 'refuse') refuse(ctx, c);
    else if (what === 'whatsapp' || what === 'copy') remind(ctx, c, what === 'copy');
    else detail(ctx, c);
  }));
  root.querySelectorAll('[data-rc-file]').forEach(input => input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    toast('Enviando comprovante...');
    let proof;
    try { proof = await uploadProofFile(file, { scope: 'recebimentos' }); } catch (err) { input.value = ''; return toast(err.message); }
    const c = findReceivable(state, input.dataset.key);
    if (c && save(ctx, () => attachToCharge(state, c, proof))) { toast('Comprovante anexado. Agora confira e dê baixa.'); rerender(); }
  }));
}
