/* Financeiro > A receber > Parcelamento especial. Criar, cobrar, conferir e dar baixa, tudo à mão. */
import { fmtBRL, esc } from './store.js';
import { todayIso, fmtDate, badge, kpi, emptyState, confirmDialog, copyText, waLink, openDrawer, closeDrawer } from './ui.js';
import { postTx, undoTx } from './members-core.js';
import { commitLocal } from './local-commit.js';
import { cachedPlans, loadPlans, buildParcels, createPlan, updatePlan, updateParcel, uploadProof, proofUrl, planLink } from './especial-core.js';

const ORIGINS = ['Associação', 'Lojinha', 'Eventos', 'Viagens', 'Outro'];
const money = c => fmtBRL(c / 100);
let openPlan = '', filter = 'abertos';

const isLate = i => i.status === 'pendente' && i.due_date < todayIso();
const label = i => i.number ? `Parcela ${i.number}` : 'Entrada';
const statusOf = i => i.status === 'pago' ? badge('Pago', 'success') : i.status === 'em_analise' ? badge('Conferir', 'warning') : isLate(i) ? badge('Atrasada', 'danger') : badge('A vencer', 'neutral');
const openOf = plan => plan.parcels.filter(i => i.status !== 'pago');
const next = plan => openOf(plan).slice().sort((a, b) => a.due_date.localeCompare(b.due_date))[0];

function message(plan, part) {
  const who = plan.person_name.split(' ')[0];
  if (!part) return `Oi, ${who}! Sobre o seu parcelamento (${plan.description}): ${planLink(plan.token)}`;
  const when = isLate(part) ? `venceu em ${fmtDate(part.due_date)}` : `vence em ${fmtDate(part.due_date)}`;
  return `Oi, ${who}! A ${label(part).toLowerCase()} de ${money(part.amount_cents)} (${plan.description}) ${when}.${plan.link_active ? ` Pague e envie o comprovante por aqui: ${planLink(plan.token)}` : ''}`;
}
const zap = (plan, part, cls = 'btn-success') => plan.phone ? `<a class="btn ${cls} btn-sm" href="${esc(waLink(plan.phone, message(plan, part)))}" target="_blank" rel="noopener">${part && isLate(part) ? 'Cobrar no WhatsApp' : 'WhatsApp'}</a>` : '';

function listHtml(plans) {
  const open = plans.filter(p => p.status === 'ativo').flatMap(p => openOf(p));
  const late = open.filter(isLate), review = open.filter(i => i.status === 'em_analise');
  const total = list => money(list.reduce((t, i) => t + Number(i.amount_cents), 0));
  const shown = plans.filter(p => filter === 'todos' ? true
    : p.status === 'ativo' && (filter === 'atrasados' ? openOf(p).some(isLate) : filter === 'conferir' ? openOf(p).some(i => i.status === 'em_analise') : openOf(p).length))
    .sort((a, b) => (next(a)?.due_date || '9').localeCompare(next(b)?.due_date || '9'));
  const rows = shown.map(p => {
    const part = next(p), paid = p.parcels.length - openOf(p).length;
    return `<div class="esp-row"><div class="esp-who"><strong>${esc(p.person_name)}</strong>
      <span class="text-dim">${esc(p.origin)} • ${esc(p.description)} • ${paid}/${p.parcels.length} pagas</span></div>
      <div class="esp-side">${p.status === 'cancelado' ? badge('Cancelado', 'neutral') : part ? `${statusOf(part)}<span>${money(part.amount_cents)} • ${fmtDate(part.due_date)}</span>` : badge('Quitado', 'success')}</div>
      <div class="pill-btns">${p.status === 'ativo' && part ? zap(p, part) : ''}<button type="button" class="btn btn-secondary btn-sm" data-plan="${p.id}">Abrir</button></div></div>`;
  }).join('');
  return `<div class="grid-3 fin-block">${kpi('Em aberto', total(open), `${open.length} parcela(s)`)}${kpi('Atrasado', total(late), `${late.length} parcela(s)`, late.length ? 'danger' : '')}${kpi('Para conferir', String(review.length), 'comprovantes enviados', review.length ? 'warning' : '')}</div>
    <div class="card"><div class="card-header fin-flex"><div><div class="card-title">Parcelamento especial em Pix</div><div class="card-subtitle">Só admin e tesouraria veem. Nada é aprovado sozinho.</div></div><button type="button" class="btn btn-primary btn-sm" id="espNew">Criar parcelamento</button></div>
    <div class="esp-filters">${[['abertos', 'Em aberto'], ['atrasados', 'Atrasados'], ['conferir', 'Para conferir'], ['todos', 'Todos']].map(([id, name]) => `<button type="button" class="chip ${filter === id ? 'active' : ''}" data-f="${id}">${name}</button>`).join('')}</div>
    ${rows || emptyState('', 'Nada por aqui', 'Crie um parcelamento para quem combinou pagar aos poucos.')}</div>`;
}

export function viewEspecial(ctx) {
  const { state, persist, toast, openModal, closeModal } = ctx;
  return {
    html: '<div id="espRoot"></div>',
    bind(page) {
      const root = page.querySelector('#espRoot');

      const paint = () => {
        if (!root.isConnected) return;
        root.innerHTML = listHtml(cachedPlans());
        root.querySelector('#espNew').onclick = newPlan;
        root.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filter = b.dataset.f; paint(); });
        root.querySelectorAll('[data-plan]').forEach(b => b.onclick = () => detail(b.dataset.plan));
      };
      const reload = async () => {
        try { await loadPlans(); } catch (error) {
          if (root.isConnected) root.innerHTML = `<div class="card"><p>Não foi possível carregar os parcelamentos: ${esc(error.message)}</p></div>`;
          return;
        }
        paint();
        if (openPlan && document.querySelector('.esp-drawer')) detail(openPlan);
      };
      const run = async (action, done) => {
        try { await action(); toast(done); } catch (error) { toast(error.message || 'Não foi possível salvar.'); }
        await reload();
      };

      // As janelas abertas a partir da ficha do parcelamento precisam ficar por cima dela.
      const over = on => document.getElementById('modalRoot').classList.toggle('over-drawer', on);
      const ask = (...args) => { over(true); confirmDialog(openModal, closeModal, ...args); };

      function detail(id) {
        const plan = cachedPlans().find(p => p.id === id);
        if (!plan) return;
        openPlan = id;
        const active = plan.status === 'ativo';
        const parcels = plan.parcels.map(i => `<div class="esp-part"><div class="esp-part-head"><strong>${label(i)}</strong>${statusOf(i)}</div>
          <div>${money(i.amount_cents)} • vence ${fmtDate(i.due_date)}${i.paid_on ? ` • pago em ${fmtDate(i.paid_on)}` : ''}</div>
          <div class="pill-btns">${(i.proofs || []).map((p, n) => `<button type="button" class="btn btn-secondary btn-sm" data-see="${i.id}" data-n="${n}">Comprovante${i.proofs.length > 1 ? ' ' + (n + 1) : ''}</button>`).join('')}
          <label class="btn btn-ghost btn-sm">Anexar<input type="file" accept="image/*,application/pdf" data-attach="${i.id}" hidden></label>
          ${i.status === 'pago' ? `<button type="button" class="btn btn-ghost btn-sm" data-undo="${i.id}">Desfazer baixa</button>`
            : `<button type="button" class="btn btn-primary btn-sm" data-pay="${i.id}">Dar baixa</button>${i.status === 'em_analise' ? `<button type="button" class="btn btn-danger btn-sm" data-refuse="${i.id}">Recusar</button>` : ''}${active ? zap(plan, i) : ''}<button type="button" class="btn btn-ghost btn-sm" data-edit="${i.id}">Mudar data ou valor</button>`}</div></div>`).join('');
        openDrawer(`<div class="person-head"><div><h2>${esc(plan.person_name)}</h2><div class="text-dim">${esc(plan.origin)} • ${esc(plan.description)}</div></div><button type="button" class="btn btn-ghost btn-sm" data-close-drawer>Fechar</button></div>
          <p>Total ${money(plan.total_cents)} • falta ${money(openOf(plan).reduce((t, i) => t + Number(i.amount_cents), 0))}</p>
          ${plan.notes ? `<p class="text-dim">${esc(plan.notes)}</p>` : ''}
          ${active && plan.link_active ? `<div class="pill-btns"><button type="button" class="btn btn-secondary btn-sm" data-copy>Copiar link secreto</button>${zap(plan, next(plan), 'btn-secondary')}<button type="button" class="btn btn-ghost btn-sm" data-off>Desligar link</button></div>`
            : active ? '<div class="pill-btns"><button type="button" class="btn btn-secondary btn-sm" data-on>Religar link</button></div>' : `<p>${badge('Cancelado', 'neutral')}</p>`}
          <div class="drawer-body">${parcels}
          ${active ? '<button type="button" class="btn btn-ghost btn-sm" data-cancel>Cancelar parcelamento</button>' : '<button type="button" class="btn btn-ghost btn-sm" data-reopen>Reativar parcelamento</button>'}</div>`, drawer => {
          drawer.classList.add('esp-drawer');
          const part = pid => plan.parcels.find(i => i.id === pid);
          drawer.querySelector('[data-copy]')?.addEventListener('click', () => copyText(planLink(plan.token), toast));
          drawer.querySelector('[data-off]')?.addEventListener('click', () => run(() => updatePlan(plan.id, { link_active: false }), 'Link desligado.'));
          drawer.querySelector('[data-on]')?.addEventListener('click', () => run(() => updatePlan(plan.id, { link_active: true }), 'Link religado.'));
          drawer.querySelector('[data-cancel]')?.addEventListener('click', () => ask('Cancelar parcelamento', 'O link para de funcionar e as cobranças saem da lista. O histórico e o que já foi pago continuam guardados.', () => run(() => updatePlan(plan.id, { status: 'cancelado' }), 'Parcelamento cancelado.'), 'Cancelar parcelamento'));
          drawer.querySelector('[data-reopen]')?.addEventListener('click', () => run(() => updatePlan(plan.id, { status: 'ativo' }), 'Parcelamento reativado.'));
          drawer.querySelectorAll('[data-see]').forEach(b => b.onclick = async () => {
            const tab = window.open('', '_blank');
            try { const url = await proofUrl(part(b.dataset.see).proofs[Number(b.dataset.n)].path); if (tab) { tab.opener = null; tab.location = url; } else location.href = url; }
            catch (error) { tab?.close(); toast(error.message); }
          });
          drawer.querySelectorAll('[data-attach]').forEach(input => input.onchange = () => {
            const file = input.files[0], i = part(input.dataset.attach);
            if (file) run(async () => updateParcel(i.id, { proofs: [...(i.proofs || []), await uploadProof(file)] }), 'Comprovante anexado.');
          });
          drawer.querySelectorAll('[data-refuse]').forEach(b => b.onclick = () => ask('Recusar comprovante', 'A parcela volta para pendente. O arquivo continua guardado.', () => run(() => updateParcel(b.dataset.refuse, { status: 'pendente' }), 'Comprovante recusado.'), 'Recusar'));
          drawer.querySelectorAll('[data-pay]').forEach(b => b.onclick = () => payForm(plan, part(b.dataset.pay)));
          drawer.querySelectorAll('[data-undo]').forEach(b => b.onclick = () => ask('Desfazer baixa', 'A parcela volta para pendente e o lançamento sai do extrato.', () => run(() => undoPay(part(b.dataset.undo)), 'Baixa desfeita.'), 'Desfazer'));
          drawer.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => editForm(plan, part(b.dataset.edit)));
        }, 560);
      }

      /* O extrato é lido por outras áreas, então o lançamento entra sem nome e sem falar em parcelamento. */
      function payForm(plan, i) {
        const accounts = (state.accounts || []).filter(a => a.active !== false);
        over(true);
        openModal('Dar baixa', `<form id="espPay"><p>${esc(plan.person_name)} • ${label(i)} • <strong>${money(i.amount_cents)}</strong></p>
          <div class="form-group"><label class="form-label">Data do pagamento</label><input class="input" type="date" name="date" value="${todayIso()}" required></div>
          <div class="form-group"><label class="form-label">Entrou em qual conta</label><select class="select" name="account">${accounts.map(a => `<option value="${esc(a.id)}" ${a.id === state.storeConfig?.receivingAccountId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}<option value="">Não lançar no extrato</option></select></div>
          <p class="text-dim">No extrato aparece só "Recebimento via Pix", sem o nome.</p>
          <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Voltar</button><button class="btn btn-primary">Confirmar pagamento</button></div></form>`, m => {
          m.querySelector('#espPay').onsubmit = event => {
            event.preventDefault();
            const data = new FormData(event.target), date = data.get('date'), accountId = data.get('account');
            if (accountId && state.finClosings?.[date.slice(0, 7)]) { toast('Esse mês já está fechado.'); return; }
            closeModal();
            run(async () => {
              const origin = 'especial:' + i.id;
              let tx = (state.transactions || []).find(t => t.origin === origin);
              const created = !tx && accountId;
              if (created) commitLocal(state, persist, () => { tx = postTx(state, { date, desc: 'Recebimento via Pix', category: 'Outros', accountId, amount: i.amount_cents / 100, kind: 'in', origin }); });
              try { await updateParcel(i.id, { status: 'pago', paid_on: date, ledger_tx_id: tx?.id || null }); }
              catch (error) { if (created) commitLocal(state, persist, () => removeTx(origin)); throw error; }
            }, 'Pagamento confirmado.');
          };
        });
      }
      function removeTx(origin) {
        const tx = (state.transactions || []).find(t => t.origin === origin);
        if (!tx) return;
        undoTx(state, tx);
        state.transactions = state.transactions.filter(t => t !== tx);
      }
      async function undoPay(i) {
        const origin = 'especial:' + i.id, tx = (state.transactions || []).find(t => t.origin === origin);
        if (tx && state.finClosings?.[String(tx.date).slice(0, 7)]) throw new Error('Esse mês já está fechado.');
        await updateParcel(i.id, { status: 'pendente', paid_on: null, ledger_tx_id: null });
        if (tx) commitLocal(state, persist, () => removeTx(origin));
      }

      function editForm(plan, i) {
        over(true);
        openModal('Mudar data ou valor', `<form id="espEdit"><p>${esc(plan.person_name)} • ${label(i)}</p>
          <div class="grid-2"><div class="form-group"><label class="form-label">Valor (R$)</label><input class="input" type="number" step="0.01" min="0.01" name="amount" value="${(i.amount_cents / 100).toFixed(2)}" required></div>
          <div class="form-group"><label class="form-label">Vencimento</label><input class="input" type="date" name="due" value="${i.due_date}" required></div></div>
          <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Voltar</button><button class="btn btn-primary">Salvar</button></div></form>`, m => {
          m.querySelector('#espEdit').onsubmit = event => {
            event.preventDefault();
            const data = new FormData(event.target), amount = Math.round(Number(data.get('amount')) * 100);
            if (!(amount > 0)) return;
            closeModal();
            run(async () => {
              await updateParcel(i.id, { amount_cents: amount, due_date: data.get('due') });
              await updatePlan(plan.id, { total_cents: Number(plan.total_cents) - Number(i.amount_cents) + amount });
            }, 'Parcela atualizada.');
          };
        });
      }

      function newPlan() {
        const names = [...new Set((state.members || []).map(m => m.name))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
        over(false);
        openModal('Criar parcelamento', `<form id="espForm">
          <div class="form-group"><label class="form-label">Pessoa</label><input class="input" name="person" list="espPeople" required autocomplete="off" placeholder="Nome completo"><datalist id="espPeople">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist></div>
          <div class="form-group"><label class="form-label">WhatsApp</label><input class="input" name="phone" type="tel" inputmode="tel" placeholder="(65) 99999-9999"></div>
          <div class="grid-2"><div class="form-group"><label class="form-label">De onde é</label><select class="select" name="origin">${ORIGINS.map(o => `<option>${o}</option>`).join('')}</select></div>
          <div class="form-group"><label class="form-label">O que é</label><input class="input" name="description" required placeholder="Ex.: moletom M, Intermed"></div></div>
          <div class="grid-2"><div class="form-group"><label class="form-label">Valor total (R$)</label><input class="input" type="number" step="0.01" min="0.01" name="total" required></div>
          <div class="form-group"><label class="form-label">Entrada (R$, se tiver)</label><input class="input" type="number" step="0.01" min="0" name="entry"></div></div>
          <div class="grid-3"><div class="form-group"><label class="form-label">Data da entrada</label><input class="input" type="date" name="entryDate" value="${todayIso()}"></div>
          <div class="form-group"><label class="form-label">Quantas parcelas</label><input class="input" type="number" min="1" max="60" name="count" value="2" required></div>
          <div class="form-group"><label class="form-label">1º vencimento</label><input class="input" type="date" name="firstDue" required></div></div>
          <div id="espPreview" class="esp-preview"></div>
          <div class="form-group"><label class="form-label">Observação (só o financeiro vê)</label><input class="input" name="notes"></div>
          <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Criar e gerar link</button></div></form>`, m => {
          const form = m.querySelector('#espForm'), preview = m.querySelector('#espPreview');
          let parcels = [];
          const draw = () => {
            preview.innerHTML = parcels.map((p, n) => `<div class="esp-prow"><span>${label(p)}</span><input class="input" type="date" data-k="due_date" data-n="${n}" value="${p.due_date}" aria-label="Vencimento"><input class="input" type="number" step="0.01" min="0.01" data-k="amount" data-n="${n}" value="${(p.amount_cents / 100).toFixed(2)}" aria-label="Valor"></div>`).join('');
            preview.querySelectorAll('input').forEach(input => input.onchange = () => {
              const p = parcels[Number(input.dataset.n)];
              if (input.dataset.k === 'amount') p.amount_cents = Math.round(Number(input.value) * 100); else p.due_date = input.value;
            });
          };
          const rebuild = () => {
            const d = new FormData(form);
            parcels = buildParcels({ total: d.get('total'), entry: d.get('entry'), entryDate: d.get('entryDate'), count: d.get('count'), firstDue: d.get('firstDue') });
            draw();
          };
          ['total', 'entry', 'entryDate', 'count', 'firstDue'].forEach(n => form.elements[n].addEventListener('change', rebuild));
          form.elements.person.addEventListener('change', () => {
            const member = (state.members || []).find(x => x.name === form.elements.person.value);
            if (member?.phone && !form.elements.phone.value) form.elements.phone.value = member.phone;
          });
          form.onsubmit = async event => {
            event.preventDefault();
            if (!parcels.length || parcels.some(p => !(p.amount_cents > 0) || !p.due_date)) { toast('Confira o total, a entrada, as parcelas e as datas.'); return; }
            const d = new FormData(form), button = form.querySelector('.btn-primary');
            button.disabled = true;
            try {
              openPlan = await createPlan({ person_name: d.get('person'), phone: d.get('phone'), origin: d.get('origin'), description: d.get('description'), notes: d.get('notes') }, parcels);
            } catch (error) { button.disabled = false; toast(error.message || 'Não foi possível criar.'); return; }
            closeModal();
            toast('Parcelamento criado.');
            await reload();
            detail(openPlan);
          };
        }, true);
      }

      closeDrawer();
      if (cachedPlans().length) paint(); else root.innerHTML = '<p class="text-muted">Carregando...</p>';
      reload();
    }
  };
}
