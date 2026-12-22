import { cachedPlans, proofUrl, wanted } from './especial-core.js';
// Aba Comprovantes do Financeiro: pasta por pessoa e lista completa.
import { fmtBRL, esc } from './store.js';
import { fmtDate, sum, statusBadge, badge, kpi, filterChips, emptyState, confirmDialog, openProofModal, bindLiveSearch } from './ui.js';
import { openReceiptReview } from './receipt-review.js';
import { updatePaymentProofStatus, uploadProofFile } from './supabase.js';
import { collectProofs, groupByPerson, personKey, actionsFor, setReview, replaceProof, approval, undoApproval } from './comprovantes-core.js';

/* Comprovantes do parcelamento especial (só o financeiro recebe esses dados do banco). */
function specialBlock() {
  const rows = cachedPlans().flatMap(plan => plan.parcels.flatMap(part => (part.proofs || []).map(proof => ({ plan, part, proof }))))
    .sort((a, b) => String(b.proof.at).localeCompare(String(a.proof.at)));
  if (!rows.length) return '';
  const state = ({ plan, part }) => part.status === 'pago' ? 'Aprovado' : plan.status === 'cancelado' ? 'Recusado' : part.status === 'em_analise' ? 'Em análise' : 'Pendente';
  return `<div class="card fin-block"><div class="card-header"><div><div class="card-title">Parcelamento especial</div><div class="card-subtitle">Aprovar ou recusar é feito na própria parcela</div></div></div>
    <div class="table-wrap"><table class="data-table fin-receivable-table"><thead><tr><th>Pessoa</th><th>Referente a</th><th class="fin-right">Valor</th><th>Situação</th><th>Ações</th></tr></thead><tbody>
    ${rows.map(row => `<tr><td data-label="Pessoa"><strong>${esc(row.plan.person_name)}</strong></td><td data-label="Referente a">${esc(row.plan.description)} • ${row.part.number ? 'parcela ' + row.part.number : 'entrada'}</td>
      <td data-label="Valor" class="fin-right tabular">${fmtBRL(row.part.amount_cents / 100)}</td><td data-label="Situação">${status(state(row))}</td>
      <td data-label="Ações"><div class="rcv-actions"><button type="button" class="btn btn-secondary btn-xs" data-esp-see="${esc(row.proof.path)}">Ver</button><button type="button" class="btn btn-ghost btn-xs" data-esp-open="${row.plan.id}">Abrir parcela</button></div></td></tr>`).join('')}
    </tbody></table></div></div>`;
}

let mode = 'pastas', person = '', filter = 'todos', query = '';
const FILTERS = [['todos', 'Todos'], ['Em análise', 'Em análise'], ['Aprovado', 'Aprovados'], ['Pendente', 'Pendentes'], ['Recusado', 'Recusados'], ['Sem comprovante', 'Sem comprovante']];
const status = s => s === 'Recusado' ? badge(s, 'danger') : s === 'Sem comprovante' ? badge(s, 'neutral') : statusBadge(s);
const day = d => d ? fmtDate(String(d).slice(0, 10)) : '—';

export function proofsInReview(state) {
  return collectProofs(state).filter(i => i.status === 'Em análise').length;
}

function itemRows(list, withPerson) {
  return `<div class="table-wrap"><table class="data-table fin-receivable-table"><thead><tr>${withPerson ? '<th>Pessoa</th>' : ''}<th>Referente a</th><th>Data</th><th class="fin-right">Valor</th><th>Situação</th><th class="fin-right">Ações</th></tr></thead><tbody>
    ${list.map(it => {
      const can = actionsFor(it);
      const button = (action, label, kind = 'btn-ghost') => `<button type="button" class="btn ${kind} btn-xs" data-cp="${action}" data-key="${esc(it.key)}">${label}</button>`;
      return `<tr>
        ${withPerson ? `<td data-label="Pessoa"><strong>${esc(it.person)}</strong></td>` : ''}
        <td data-label="Referente a"><strong>${esc(it.title)}</strong><div class="text-dim fin-small">${esc(it.area)}${it.reason ? ' • ' + esc(it.reason) : ''}</div></td>
        <td data-label="Data">${day(it.date)}</td>
        <td data-label="Valor" class="tabular fin-right"><strong>${fmtBRL(it.amount)}</strong></td>
        <td data-label="Situação">${status(it.status)}</td>
        <td data-label="Ações"><div class="rcv-actions">
          ${it.proof ? button('view', 'Ver', 'btn-secondary') : ''}
          ${can.approve ? button('approve', 'Aprovar', 'btn-success') : ''}
          ${can.reject ? button('reject', 'Recusar', 'btn-danger') : ''}
          ${can.pending ? button('pending', 'Deixar pendente') : ''}
          ${can.review ? button('review', 'Voltar para análise') : ''}
          ${can.undo ? button('undo', 'Desfazer aprovação') : ''}
          ${can.replace ? `<label class="btn btn-ghost btn-xs">${it.proof ? 'Trocar' : 'Anexar'}<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" data-cpfile="${esc(it.key)}" hidden/></label>` : ''}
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
  const words = personKey(query).split(' ').filter(Boolean);
  const hit = text => words.every(w => personKey(text).includes(w));
  const list = scope.filter(i => (filter === 'todos' || i.status === filter) && hit([i.person, i.title, i.area].join(' ')));

  let body;
  if (mode === 'pastas' && !open) {
    const shown = folders.map(f => ({ ...f, matching: f.items.filter(i => filter === 'todos' || i.status === filter) })).filter(f => f.matching.length && hit([f.name, ...f.items.map(i => i.title)].join(' ')));
    body = shown.length ? `<div class="table-wrap"><table class="data-table fin-receivable-table"><thead><tr><th>Pessoa</th><th>Onde</th><th>Comprovantes</th><th class="fin-right">Aprovado</th><th>Situação</th><th class="fin-right">Pasta</th></tr></thead><tbody>
      ${shown.map(f => {
        const review = f.items.filter(i => i.status === 'Em análise').length;
        return `<tr>
          <td data-label="Pessoa"><strong>${esc(f.name)}</strong></td>
          <td data-label="Onde">${esc([...new Set(f.items.map(i => i.area))].join(', '))}</td>
          <td data-label="Comprovantes">${f.items.filter(i => i.proof).length}</td>
          <td data-label="Aprovado" class="tabular fin-right">${fmtBRL(sum(f.items.filter(i => i.status === 'Aprovado'), i => i.amount))}</td>
          <td data-label="Situação">${review ? badge(review + ' em análise', 'warning') : f.items.every(i => i.status === 'Aprovado') ? badge('Tudo aprovado', 'success') : badge('Em aberto', 'neutral')}</td>
          <td data-label="Pasta" class="fin-right"><button type="button" class="btn btn-secondary btn-xs" data-cpopen="${esc(f.key)}">Abrir pasta</button></td>
        </tr>`;
      }).join('')}
    </tbody></table></div>` : emptyState('', 'Nenhuma pasta neste filtro', 'As pastas aparecem quando há cobranças ou comprovantes.');
  } else {
    body = list.length ? itemRows(list, !open) : emptyState('', 'Nenhum comprovante neste filtro', 'Troque o filtro para ver os demais.');
  }

  return {
    html: `${specialBlock()}<div class="grid-3 fin-block">${kpi('Em análise', count('Em análise'), 'Esperando sua conferência', 'warning')}${kpi('Aprovados', count('Aprovado'), fmtBRL(sum(scope.filter(i => i.status === 'Aprovado'), i => i.amount)), 'success')}${kpi('Pendentes ou recusados', count('Pendente') + count('Recusado'), 'Aguardando novo envio ou decisão', 'accent')}</div>
      <div class="card">
        <div class="card-header fin-flex">
          <div><div class="card-title">${open ? 'Pasta de ' + esc(open.name) : 'Comprovantes'}</div><div class="card-subtitle">${open ? `${open.items.length} cobrança(s) dessa pessoa` : 'Uma pasta por pessoa, com tudo que ela pagou e enviou'}</div></div>
          <div class="pill-btns">
            ${open ? '<button type="button" class="btn btn-secondary btn-sm" id="cpBack">Voltar às pastas</button>' : ''}
            <button type="button" class="btn btn-secondary btn-sm" id="cpSync">Buscar comprovantes enviados</button>
          </div>
        </div>
        <div class="fin-flex fin-block">${filterChips(FILTERS.map(([id, label]) => ({ id, label })), filter, 'data-cpf')}</div>
        <div class="rcv-search"><select class="select" id="cpMode" aria-label="Forma de ver"><option value="pastas" ${mode === 'pastas' ? 'selected' : ''}>Pastas por pessoa</option><option value="tudo" ${mode === 'tudo' ? 'selected' : ''}>Ver tudo (${all.length})</option></select><input class="input" type="search" id="cpQuery" aria-label="Buscar comprovante" placeholder="Buscar nome, evento ou pedido" value="${esc(query)}"/></div>
        ${body}
      </div>`,
    bind(root) {
      root.querySelectorAll('[data-esp-see]').forEach(button => button.onclick = async () => {
        const tab = window.open('', '_blank');
        try { const url = await proofUrl(button.dataset.espSee); if (tab) { tab.opener = null; tab.location = url; } else location.href = url; }
        catch (error) { tab?.close(); toast(error.message); }
      });
      root.querySelectorAll('[data-esp-open]').forEach(button => button.onclick = () => { wanted.plan = button.dataset.espOpen; ctx.navigate('financeiro', 'receber'); });
      bindLiveSearch(root.querySelector('#cpQuery'), v => { query = v; }, rerender);
      root.querySelector('#cpMode')?.addEventListener('change', e => { mode = e.target.value; person = ''; rerender(); });
      root.querySelectorAll('[data-cpf]').forEach(b => b.addEventListener('click', () => { filter = b.dataset.cpf; rerender(); }));
      root.querySelectorAll('[data-cpopen]').forEach(b => b.addEventListener('click', () => { person = b.dataset.cpopen; query = ''; rerender(); }));
      root.querySelector('#cpBack')?.addEventListener('click', () => { person = ''; rerender(); });
      root.querySelector('#cpSync')?.addEventListener('click', () => ctx.syncIncomingProofs?.(false));

      const find = key => all.find(i => i.key === key);
      // O comprovante enviado pelo site também recebe a decisão.
      const sync = async (item, value) => {
        const proofId = item.charge?.inst?.proofId || item.charge?.lk?.proofId;
        if (!proofId) return;
        const { error } = await updatePaymentProofStatus(proofId, value);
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
        let proof;
        toast('Enviando comprovante...');
        try { proof = await uploadProofFile(file, { scope: 'recebimentos' }); } catch (err) { input.value = ''; toast(err.message); return; }
        const save = () => run(item, () => replaceProof(state, persist, item, proof), item.proof ? 'Comprovante trocado.' : 'Comprovante anexado.');
        if (!item.proof) save();
        else confirmDialog(openModal, closeModal, 'Trocar comprovante', `O arquivo atual de ${item.person} será substituído pelo novo.`, save, 'Trocar', false);
      }));
    }
  };
}
