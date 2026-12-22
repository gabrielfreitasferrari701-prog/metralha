/* Esportes > Custos e Materiais: cada lançamento vira saída no extrato (já pago) ou conta a pagar, sempre no centro de custo Esportes. */
import { esc, fmtBRL } from './store.js';
import { uid, todayIso, fmtDate, kpi, badge, emptyState, filterChips, confirmDialog, downloadCsvRows, money, sum, bindLiveSearch, openProofModal } from './ui.js';
import { postTx, refundTx, refundedOf, currentMember, memberRoles, permsForRoles } from './members-core.js';
import { uploadProofFile } from './supabase.js';

export const SPORT_COST_TYPES = ['Treinadores', 'Quadras', 'Amistosos', 'Arbitragem', 'Material esportivo'];
const TONE = { 'Pago': 'success', 'A pagar': 'warning', 'Vencido': 'danger', 'Cancelado': 'neutral', 'Estornado': 'neutral', 'Sem lançamento': 'neutral' };
let typeFilter = '', teamFilter = '', query = '';

/* A situação vem sempre do financeiro, para não existir um segundo controle de pagamento. */
export function sportCostInfo(state, c, today = todayIso()) {
  if (c.obligationId) {
    const o = (state.finObligations || []).find(x => x.id === c.obligationId);
    if (!o) return { status: 'Sem lançamento', amount: c.amount, open: 0, paid: 0 };
    const paid = sum(o.payments || [], p => Number(p.amount || 0)), open = Math.max(0, Math.round((Number(o.amount) - paid) * 100) / 100);
    const status = o.cancelled ? 'Cancelado' : !open ? 'Pago' : o.due && o.due < today ? 'Vencido' : 'A pagar';
    return { status, amount: Number(o.amount), open: o.cancelled ? 0 : open, paid, due: o.due, obligation: o };
  }
  const tx = (state.transactions || []).find(x => x.id === c.txId);
  if (!tx) return { status: 'Sem lançamento', amount: c.amount, open: 0, paid: 0 };
  const paid = Math.max(0, Math.round((Math.abs(Number(tx.amount)) - refundedOf(state, tx.id)) * 100) / 100);
  return { status: paid ? 'Pago' : 'Estornado', amount: Math.abs(Number(tx.amount)), open: 0, paid, tx };
}

const canFinance = (state) => {
  const role = globalThis.sessionStorage?.getItem('metralha_view_as') || '', me = currentMember(state);
  return role ? !!permsForRoles(state, [role]).financeiro : !me || !!permsForRoles(state, memberRoles(me), me.isAdmin).financeiro;
};
const teamName = (state, id) => id ? (state.sports || []).find(t => t.id === id)?.name || 'Time arquivado' : 'Geral';

export function renderSportCosts(ctx) {
  const { state, persist, toast, rerender } = ctx;
  state.sportCosts ||= [];
  const rows = state.sportCosts.map(c => ({ c, i: sportCostInfo(state, c) })).sort((a, b) => String(b.c.date).localeCompare(String(a.c.date)));
  const q = query.toLowerCase().trim();
  const scoped = rows.filter(({ c }) => !teamFilter || c.teamId === teamFilter);
  const list = scoped.filter(({ c }) => (!typeFilter || c.type === typeFilter) && (!q || [c.desc, c.party, c.type, teamName(state, c.teamId)].join(' ').toLowerCase().includes(q)));
  const year = todayIso().slice(0, 4);
  const overdue = scoped.filter(x => x.i.status === 'Vencido');
  return {
    html: `<div class="grid-4 fin-block">${kpi('Pago no ano', fmtBRL(sum(scoped.filter(x => String(x.c.date).startsWith(year)), x => x.i.paid)), 'centro de custo Esportes', 'success')}${kpi('Em aberto', fmtBRL(sum(scoped, x => x.i.open)), 'em Financeiro › A pagar', 'warning')}${kpi('Vencidos', fmtBRL(sum(overdue, x => x.i.open)), `${overdue.length} lançamento(s)`, overdue.length ? 'danger' : '')}${kpi('Sem comprovante', scoped.filter(x => !x.c.attachment && !['Cancelado', 'Estornado'].includes(x.i.status)).length, 'lançamentos')}</div>
      <div class="card spc-card"><div class="trip-header"><div><div class="card-title">Custos e materiais</div><div class="card-subtitle">Treinadores, quadras, amistosos, arbitragem e material esportivo.</div></div><div class="trip-actions"><button class="btn btn-secondary btn-sm" id="spcCsv">Exportar CSV</button><button class="btn btn-primary btn-sm" id="spcNew">+ Lançar custo</button></div></div>
        <div class="spc-tools"><input class="input" id="spcSearch" placeholder="Buscar descrição ou fornecedor" aria-label="Buscar custos" value="${esc(query)}"/><select class="select" id="spcTeam" aria-label="Time"><option value="">Todos os times</option>${state.sports.map(t => `<option value="${esc(t.id)}" ${teamFilter === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
        ${filterChips([{ id: '', label: 'Todos', count: scoped.length }, ...SPORT_COST_TYPES.map(t => ({ id: t, label: t, count: scoped.filter(x => x.c.type === t).length }))], typeFilter, 'data-spctype')}
        ${list.length ? `<div class="spc-list">${list.map(({ c, i }) => `<button type="button" class="spc-row" data-spc="${esc(c.id)}"><span class="spc-main"><strong>${esc(c.desc)}</strong><span class="text-dim">${esc([c.party, teamName(state, c.teamId)].filter(Boolean).join(' • '))}</span></span><span class="text-dim">${fmtDate(i.due || c.date)}</span><span class="text-dim">${esc(c.type)}</span><span>${badge(i.status, TONE[i.status])}</span><strong class="tabular spc-value">${fmtBRL(i.amount)}</strong></button>`).join('')}</div>` : emptyState('', 'Nenhum custo aqui', 'Lance o primeiro custo do esporte.')}
      </div>`,
    bind(root) {
      bindLiveSearch(root.querySelector('#spcSearch'), v => { query = v; }, rerender);
      root.querySelector('#spcTeam').onchange = e => { teamFilter = e.target.value; rerender(); };
      root.querySelectorAll('[data-spctype]').forEach(b => b.onclick = () => { typeFilter = b.dataset.spctype; rerender(); });
      root.querySelector('#spcNew').onclick = () => costForm(ctx);
      root.querySelector('#spcCsv').onclick = () => downloadCsvRows('custos-esportes.csv', ['Data', 'Descrição', 'Tipo', 'Time', 'Fornecedor', 'Situação', 'Valor', 'Pago'], list.map(({ c, i }) => [c.date, c.desc, c.type, teamName(state, c.teamId), c.party, i.status, i.amount, i.paid]));
      root.querySelectorAll('[data-spc]').forEach(b => b.onclick = () => costDetail(ctx, state.sportCosts.find(c => c.id === b.dataset.spc)));
    }
  };
}

function costForm(ctx) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  const finance = canFinance(state);
  let attachment = '', loading = false;
  openModal('Lançar custo do esporte', `<form id="spcForm" class="single-column">
    <div class="form-group"><label class="form-label">Tipo</label><select class="select" name="type">${SPORT_COST_TYPES.map(t => `<option>${t}</option>`).join('')}</select></div>
    <div class="form-group"><label class="form-label">Time</label><select class="select" name="teamId"><option value="">Geral (sem time)</option>${state.sports.map(t => `<option value="${esc(t.id)}" ${teamFilter === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
    <div class="form-group"><label class="form-label">Descrição *</label><input class="input" name="desc" required maxlength="140" placeholder="Ex.: Quadra de terça, bolas de futsal"/></div>
    <div class="form-group"><label class="form-label">Fornecedor ou profissional *</label><input class="input" name="party" required maxlength="120"/></div>
    <div class="form-group"><label class="form-label">Valor (R$) *</label><input class="input" name="amount" inputmode="decimal" required placeholder="0,00"/></div>
    <div class="form-group"><label class="form-label">Situação</label><select class="select" name="mode"><option value="due">A pagar (vai para aprovação da Tesouraria)</option>${finance ? '<option value="paid">Já pago (sai do caixa agora)</option>' : ''}</select></div>
    <div class="form-group"><label class="form-label" id="spcDateLabel">Vencimento</label><input class="input" type="date" name="date" value="${todayIso()}" required/></div>
    <div class="form-group" id="spcAccount" hidden><label class="form-label">Conta que pagou</label><select class="select" name="accountId">${(state.accounts || []).map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></div>
    <div id="spcStock" hidden><label class="opt-chip"><input type="checkbox" name="toStock"/> Somar ao inventário de materiais do time</label><div class="form-group"><label class="form-label">Quantidade</label><input class="input" type="number" min="1" step="1" name="qty" value="1"/></div></div>
    <div class="form-group"><label class="form-label">Comprovante (imagem ou PDF)</label><input class="input" type="file" name="file" accept="image/*,application/pdf"/></div>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, m => {
    const f = m.querySelector('#spcForm');
    const sync = () => {
      const paid = f.elements.mode.value === 'paid';
      m.querySelector('#spcAccount').hidden = !paid; m.querySelector('#spcDateLabel').textContent = paid ? 'Data do pagamento' : 'Vencimento';
      m.querySelector('#spcStock').hidden = !(f.elements.type.value === 'Material esportivo' && f.elements.teamId.value);
    };
    f.addEventListener('change', sync); sync();
    f.elements.file.onchange = async e => {
      const file = e.target.files[0]; attachment = ''; if (!file) return; loading = true;
      try { attachment = await uploadProofFile(file, { scope: 'esportes' }); } catch (err) { e.target.value = ''; toast(err.message || 'Não foi possível ler o arquivo.', 'error'); } finally { loading = false; }
    };
    f.onsubmit = e => {
      e.preventDefault(); if (loading) return toast('Aguarde o comprovante terminar de enviar.', 'error');
      const fd = new FormData(f), amount = money(fd.get('amount')), mode = fd.get('mode'), date = String(fd.get('date')), type = String(fd.get('type')), teamId = String(fd.get('teamId'));
      const desc = String(fd.get('desc')).trim(), party = String(fd.get('party')).trim(), toStock = fd.get('toStock') === 'on' && type === 'Material esportivo' && !!teamId, qty = Number(fd.get('qty'));
      if (!desc || !party || !(amount > 0) || !date) return toast('Preencha descrição, fornecedor, valor e data.', 'error');
      if (mode === 'paid' && date > todayIso()) return toast('Pagamento não pode ter data futura.', 'error');
      if (toStock && !(Number.isInteger(qty) && qty > 0)) return toast('Informe a quantidade do material.', 'error');
      if (mode === 'paid' && state.finClosings?.[date.slice(0, 7)]) return toast('O mês dessa data já foi fechado.', 'error');
      const id = uid('spc'), cost = { id, type, teamId, desc, party, date, amount, attachment, createdAt: new Date().toISOString(), by: state.user.name };
      try {
        if (mode === 'paid') {
          const tx = postTx(state, { date, desc: `${type}: ${desc} — ${party}`, category: 'Esportes', accountId: fd.get('accountId'), amount: -amount, kind: 'out', attachment, origin: 'esporte:' + id });
          tx.center = 'Esportes'; cost.txId = tx.id;
        } else {
          const o = { id: uid('ob'), kind: 'out', title: `${type}: ${desc}`, party, amount, due: date, category: 'Esportes', center: 'Esportes', notes: teamName(state, teamId), attachment, approved: false, payments: [], createdAt: cost.createdAt, history: [{ at: cost.createdAt, by: state.user.name, text: 'Criado em Esportes' }] };
          (state.finObligations ||= []).push(o); cost.obligationId = o.id;
        }
      } catch (err) { return toast(err.message || 'Não foi possível ler o arquivo.', 'error'); }
      if (toStock) { (state.sportAssets ||= []).push({ id: uid('asset'), teamId, name: desc, qty, maintenance: 0, notes: 'Comprado de ' + party }); }
      state.sportCosts.push(cost);
      if (persist() === false) return; closeModal(); toast(mode === 'paid' ? 'Custo lançado no caixa.' : 'Conta a pagar criada.'); rerender();
    };
  });
}

function costDetail(ctx, c) {
  const { state, persist, toast, openModal, closeModal, rerender, navigate } = ctx;
  if (!c) return;
  const i = sportCostInfo(state, c), finance = canFinance(state);
  const cancelable = i.status !== 'Cancelado' && i.status !== 'Estornado' && (c.obligationId ? !(i.obligation?.payments || []).length : finance);
  openModal('Detalhes do custo', `<div class="single-column"><p><strong>${esc(c.desc)}</strong><br><span class="text-dim">${esc(c.type)} • ${esc(teamName(state, c.teamId))} • ${esc(c.party)}</span></p>
    <p>${badge(i.status, TONE[i.status])} <strong class="tabular">${fmtBRL(i.amount)}</strong>${i.open && i.paid ? ` <span class="text-dim">falta ${fmtBRL(i.open)}</span>` : ''}</p>
    <p class="text-dim">${c.obligationId ? 'Vencimento' : 'Pago em'} ${fmtDate(i.due || c.date)} • lançado por ${esc(c.by || 'Diretoria')}</p>
    <div class="pill-btns">${c.attachment ? '<button type="button" class="btn btn-secondary btn-sm" id="spcProof">Ver comprovante</button>' : ''}<label class="btn btn-secondary btn-sm">${c.attachment ? 'Trocar comprovante' : 'Anexar comprovante'}<input type="file" hidden id="spcFile" accept="image/*,application/pdf"/></label>${finance && c.obligationId && i.open ? '<button type="button" class="btn btn-secondary btn-sm" id="spcPay">Abrir em A pagar</button>' : ''}${cancelable ? `<button type="button" class="btn btn-danger btn-sm" id="spcCancel">${c.obligationId ? 'Cancelar conta' : 'Estornar'}</button>` : ''}</div></div>`, m => {
    m.querySelector('#spcProof')?.addEventListener('click', () => openProofModal(openModal, c.attachment, { title: 'Comprovante do custo', subtitle: `${c.desc} • ${fmtBRL(i.amount)}` }));
    m.querySelector('#spcPay')?.addEventListener('click', () => { closeModal(); navigate('financeiro', 'pagar'); });
    m.querySelector('#spcFile').addEventListener('change', async e => {
      const file = e.target.files[0]; if (!file) return;
      try { c.attachment = await uploadProofFile(file, { scope: 'esportes', refId: c.id }); } catch (err) { return toast(err.message || 'Não foi possível ler o arquivo.', 'error'); }
      if (i.obligation) i.obligation.attachment = c.attachment; if (i.tx) i.tx.attachment = c.attachment;
      if (persist() === false) return; closeModal(); toast('Comprovante salvo.'); rerender();
    });
    m.querySelector('#spcCancel')?.addEventListener('click', () => confirmDialog(openModal, closeModal, c.obligationId ? 'Cancelar conta a pagar' : 'Estornar custo', c.obligationId ? 'A conta deixa de ser cobrada. O histórico continua guardado.' : 'O valor volta para a conta por um lançamento de estorno. O registro original é mantido.', () => {
      try {
        if (c.obligationId) { const o = i.obligation; o.cancelled = true; (o.history ||= []).unshift({ at: new Date().toISOString(), by: state.user.name, text: 'Cancelada em Esportes' }); }
        else refundTx(state, c.txId, { amount: i.paid, reason: 'Custo do esporte estornado' });
      } catch (err) { return toast(err.message || 'Não foi possível ler o arquivo.', 'error'); }
      if (persist() === false) return; toast(c.obligationId ? 'Conta cancelada.' : 'Custo estornado.'); rerender();
    }, c.obligationId ? 'Cancelar conta' : 'Estornar'));
  });
}
