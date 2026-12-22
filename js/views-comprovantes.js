// Aba Comprovantes do Financeiro: pasta por pessoa e lista completa.
import { fmtBRL, esc } from './store.js';
import { fmtDate, sum, statusBadge, badge, kpi, filterChips, emptyState, confirmDialog, compressImage, readFileAsDataUrl, openProofModal } from './ui.js';
import { openReceiptReview } from './receipt-review.js';
import { updatePaymentProofStatus } from './supabase.js';
import { collectProofs, groupByPerson, personKey, actionsFor, setReview, replaceProof, approval, undoApproval } from './comprovantes-core.js';

let mode = 'pastas', person = '', filter = 'todos', query = '';
const FILTERS = [['todos', 'Todos'], ['Em análise', 'Em análise'], ['Aprovado', 'Aprovados'], ['Pendente', 'Pendentes'], ['Recusado', 'Recusados'], ['Sem comprovante', 'Sem comprovante']];
const status = s => s === 'Recusado' ? badge(s, 'danger') : s === 'Sem comprovante' ? badge(s, 'neutral') : statusBadge(s);
const day = d => d ? fmtDate(String(d).slice(0, 10)) : '—';

export function proofsInReview(state) {
  return collectProofs(state).filter(i => i.status === 'Em análise').length;
}

function itemRows(list, withPerson) {
  return `<div class="table-wrap"><table class="data-table fin-receivable-table"><thead><tr>${withPerson ? '<th>Pessoa</th>' : ''}<th>Referente a</th><th>Data</th><th style="text-align:right;">Valor</th><th>Situação</th><th style="text-align:right;">Ações</th></tr></thead><tbody>
    ${list.map(it => {
      const can = actionsFor(it);
      const button = (action, label, kind = 'btn-ghost') => `<button type="button" class="btn ${kind} btn-xs" data-cp="${action}" data-key="${esc(it.key)}">${label}</button>`;
      return `<tr data-cpsearch="${esc(personKey([it.person, it.title, it.area].join(' ')))}">
        ${withPerson ? `<td data-label="Pessoa"><strong>${esc(it.person)}</strong></td>` : ''}
        <td data-label="Referente a"><strong>${esc(it.title)}</strong><div class="text-dim" style="font-size:11.5px;">${esc(it.area)}${it.target?.proofReview?.reason ? ' • ' + esc(it.target.proofReview.reason) : ''}</div></td>
        <td data-label="Data" style="white-space:nowrap;">${day(it.date)}</td>
        <td data-label="Valor" class="tabular" style="text-align:right;white-space:nowrap;"><strong>${fmtBRL(it.amount)}</strong></td>
        <td data-label="Situação">${status(it.status)}</td>
        <td data-label="Ações"><div class="pill-btns" style="justify-content:flex-end;flex-wrap:wrap;">
          ${it.proof ? button('view', 'Ver', 'btn-secondary') : ''}
          ${can.approve ? button('approve', 'Aprovar', 'btn-success') : ''}
          ${can.reject ? button('reject', 'Recusar', 'btn-danger') : ''}
          ${can.pending ? button('pending', 'Deixar pendente') : ''}
          ${can.review ? button('review', 'Voltar para análise') : ''}
          ${can.undo ? button('undo', 'Desfazer aprovação') : ''}
          ${can.replace ? `<label class="btn btn-ghost btn-xs">${it.proof ? 'Trocar' : 'Anexar'}<input type="file" accept="image/*,application/pdf" data-cpfile="${esc(it.key)}" hidden/></label>` : ''}
        </div></td>
      </tr>`;
    }).join('')}
  </tbody></table></div>`;
}

export function viewComprovantes(ctx) {
  const { state, persist, toast, rerender, openModal, closeModal } = ctx;
  const all = collectProofs(state);
  const folders = groupByPerson(all);
  const open = mode === 'pastas' && folders.find(f => f.key === person);
  const scope = open ? open.items : all;
  const count = s => scope.filter(i => i.status === s).length;
  const list = (filter === 'todos' ? scope : scope.filter(i => i.status === filter));

  let body;
  if (mode === 'pastas' && !open) {
    const shown = folders.map(f => ({ ...f, matching: f.items.filter(i => filter === 'todos' || i.status === filter) })).filter(f => f.matching.length);
    body = shown.length ? `<div class="table-wrap"><table class="data-table fin-receivable-table"><thead><tr><th>Pessoa</th><th>Onde</th><th>Comprovantes</th><th style="text-align:right;">Aprovado</th><th>Situação</th><th style="text-align:right;">Pasta</th></tr></thead><tbody>
      ${shown.map(f => {
        const review = f.items.filter(i => i.status === 'Em análise').length;
        return `<tr data-cpsearch="${esc(personKey([f.name, ...f.items.map(i => i.title)].join(' ')))}">
          <td data-label="Pessoa"><strong>${esc(f.name)}</strong></td>
          <td data-label="Onde">${esc([...new Set(f.items.map(i => i.area))].join(', '))}</td>
          <td data-label="Comprovantes">${f.items.filter(i => i.proof).length}</td>
          <td data-label="Aprovado" class="tabular" style="text-align:right;">${fmtBRL(sum(f.items.filter(i => i.status === 'Aprovado'), i => i.amount))}</td>
          <td data-label="Situação">${review ? badge(review + ' em análise', 'warning') : f.items.every(i => i.status === 'Aprovado') ? badge('Tudo aprovado', 'success') : badge('Em aberto', 'neutral')}</td>
          <td data-label="Pasta" style="text-align:right;"><button type="button" class="btn btn-secondary btn-xs" data-cpopen="${esc(f.key)}">Abrir pasta</button></td>
        </tr>`;
      }).join('')}
    </tbody></table></div>` : emptyState('📎', 'Nenhuma pasta neste filtro', 'As pastas aparecem quando há cobranças ou comprovantes.');
  } else {
    body = list.length ? itemRows(list, !open) : emptyState('📎', 'Nenhum comprovante neste filtro', 'Troque o filtro para ver os demais.');
  }

  return {
    html: `<div class="grid-3" style="margin-bottom:14px;">${kpi('Em análise', count('Em análise'), 'Esperando sua conferência', 'warning')}${kpi('Aprovados', count('Aprovado'), fmtBRL(sum(scope.filter(i => i.status === 'Aprovado'), i => i.amount)), 'success')}${kpi('Pendentes ou recusados', count('Pendente') + count('Recusado'), 'Aguardando novo envio ou decisão', 'accent')}</div>
      <div class="card">
        <div class="card-header fin-flex">
          <div><div class="card-title">${open ? 'Pasta de ' + esc(open.name) : 'Comprovantes'}</div><div class="card-subtitle">${open ? `${open.items.length} cobrança(s) dessa pessoa` : 'Uma pasta por pessoa, com tudo que ela pagou e enviou'}</div></div>
          <div class="pill-btns">
            ${open ? '<button type="button" class="btn btn-secondary btn-sm" id="cpBack">Voltar às pastas</button>' : ''}
            <button type="button" class="btn btn-secondary btn-sm" id="cpSync">Buscar comprovantes enviados</button>
          </div>
        </div>
        <div class="fin-flex" style="margin-bottom:12px;">${filterChips([{ id: 'pastas', label: 'Pastas por pessoa' }, { id: 'tudo', label: 'Ver tudo', count: all.length }], mode, 'data-cpmode')}</div>
        <div class="fin-flex" style="margin-bottom:12px;">${filterChips(FILTERS.map(([id, label]) => ({ id, label })), filter, 'data-cpf')}</div>
        <div class="fin-flex" style="margin-bottom:12px;"><input class="input" id="cpQuery" aria-label="Buscar comprovante" placeholder="Buscar nome, evento ou pedido" value="${esc(query)}"/><span id="cpCount" class="text-muted"></span></div>
        ${body}
      </div>`,
    bind(root) {
      const search = root.querySelector('#cpQuery');
      const apply = () => {
        const words = personKey(search.value).split(' ').filter(Boolean);
        let n = 0;
        root.querySelectorAll('[data-cpsearch]').forEach(row => { row.hidden = !words.every(w => row.dataset.cpsearch.includes(w)); if (!row.hidden) n++; });
        root.querySelector('#cpCount').textContent = n + ' resultado(s)';
      };
      search.addEventListener('input', () => { query = search.value; apply(); });
      apply();
      root.querySelectorAll('[data-cpmode]').forEach(b => b.addEventListener('click', () => { mode = b.dataset.cpmode; person = ''; rerender(); }));
      root.querySelectorAll('[data-cpf]').forEach(b => b.addEventListener('click', () => { filter = b.dataset.cpf; rerender(); }));
      root.querySelectorAll('[data-cpopen]').forEach(b => b.addEventListener('click', () => { person = b.dataset.cpopen; query = ''; rerender(); }));
      root.querySelector('#cpBack')?.addEventListener('click', () => { person = ''; rerender(); });
      root.querySelector('#cpSync')?.addEventListener('click', () => ctx.syncIncomingProofs?.(false));

      const find = key => all.find(i => i.key === key);
      // O comprovante enviado pelo site também recebe a decisão.
      const sync = async (item, value) => {
        if (!item.target?.proofId) return;
        const { error } = await updatePaymentProofStatus(item.target.proofId, value);
        if (error) toast('Salvo aqui, mas o envio do site não foi atualizado.');
      };
      const run = (item, action, done) => {
        try { action(); } catch (error) { toast(error.message); return false; }
        toast(done);
        rerender();
        return true;
      };
      root.querySelectorAll('[data-cp]').forEach(button => button.addEventListener('click', () => {
        const item = find(button.dataset.key);
        if (!item) return;
        const what = button.dataset.cp;
        if (what === 'view') openProofModal(openModal, item.proof, { title: 'Comprovante — ' + item.title, subtitle: `${item.person} • ${fmtBRL(item.amount)} • ${item.status}` });
        if (what === 'approve') {
          const { info, apply: change } = approval(state, item);
          openReceiptReview(ctx, info, change, async () => { await sync(item, 'Aprovado'); rerender(); });
        }
        if (what === 'reject') confirmDialog(openModal, closeModal, 'Recusar comprovante', `Recusar o comprovante de ${item.person} (${fmtBRL(item.amount)})? A cobrança continua em aberto.`, () => {
          if (run(item, () => setReview(state, persist, item, 'Recusado'), 'Comprovante recusado.')) sync(item, 'Recusado');
        }, 'Recusar');
        if (what === 'pending') { if (run(item, () => setReview(state, persist, item, 'Pendente'), 'Deixado como pendente.')) sync(item, 'Em análise'); }
        if (what === 'review') { if (run(item, () => setReview(state, persist, item, null), 'Voltou para análise.')) sync(item, 'Em análise'); }
        if (what === 'undo') confirmDialog(openModal, closeModal, 'Desfazer aprovação', `A entrada de ${fmtBRL(item.amount)} sai do caixa e a cobrança de ${item.person} volta para pendente.`, () => {
          if (run(item, () => undoApproval(state, persist, item), 'Aprovação desfeita.')) sync(item, 'Em análise');
        }, 'Desfazer');
      }));
      root.querySelectorAll('[data-cpfile]').forEach(input => input.addEventListener('change', async () => {
        const item = find(input.dataset.cpfile), file = input.files[0];
        if (!item || !file) return;
        if (file.size > 5 * 1048576 || !(/^image\//.test(file.type) || file.type === 'application/pdf')) { toast('Envie uma imagem ou PDF de até 5 MB.'); return; }
        let proof;
        try { proof = /^image\//.test(file.type) ? await compressImage(file, 1200) : await readFileAsDataUrl(file); }
        catch { toast('Não foi possível ler o arquivo.'); return; }
        const save = () => run(item, () => replaceProof(state, persist, item, proof), item.proof ? 'Comprovante trocado.' : 'Comprovante anexado.');
        if (!item.proof) save();
        else confirmDialog(openModal, closeModal, 'Trocar comprovante', `O arquivo atual de ${item.person} será substituído pelo novo.`, save, 'Trocar', false);
      }));
    }
  };
}
