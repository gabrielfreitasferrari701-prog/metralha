/* Tela de restituições de uma viagem. Usada em Minhas Viagens e no atalho de quem não abre Viagens. */
import { esc, fmtBRL } from './store.js';
import { badge, emptyState, downloadCsvRows, confirmDialog, bindLiveSearch } from './ui.js';
import { canSeeBalance } from './members-core.js';
import { logReg } from './trips-core.js';
import { TIERS, calcRegistrationRestitution, applyRestitution, revertRestitution, canRevert, configOf, normalizeName, normalizeCpf, frequencyText } from './restitution-core.js';

let search = '';
let filter = 'Todos';
let tripId = '';
const FILTERS = ['Todos', 'Elegível', 'Pendente', 'Aplicado', 'Sem direito', 'Sem vínculo'];
const KIND = { 'Elegível': 'warning', Pendente: 'warning', Aplicado: 'success', 'Sem direito': 'neutral', 'Sem vínculo': 'danger' };
const MATCH = { manual: 'vínculo manual', cpf: 'pelo CPF', email: 'pelo e-mail', name: 'pelo nome', none: 'sem atleta' };
const who = state => state.user?.name || 'Diretoria';

const rowsOf = (state, trip) => (trip.registrations || [])
  .filter(r => !['Cancelada', 'Lista de espera'].includes(r.status) || r.restitution?.appliedAt)
  .map(r => calcRegistrationRestitution(state, trip, r))
  .sort((a, b) => (a.reg.name || '').localeCompare(b.reg.name || ''));

export function renderRestituicoes(ctx, trip, { canConfig = false } = {}) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  if (!trip) return { html: `<div class="card">${emptyState('', 'Nenhuma viagem', 'Crie uma viagem em Minhas Viagens.')}</div>` };
  const cfg = configOf(trip), money = canSeeBalance(state);
  if (!cfg.enabled && !(trip.registrations || []).some(r => r.restitution?.appliedAt)) {
    return {
      html: `<div class="card">${emptyState('', 'Restituição desativada nesta viagem', canConfig ? 'Ative as regras em Pacotes e Config.' : 'Peça à diretoria para ativar as regras nesta viagem.')}${canConfig ? '<div class="rest-center"><button class="btn btn-primary btn-sm" data-rest-config>Configurar regras</button></div>' : ''}</div>`,
      bind(root) { root.querySelector('[data-rest-config]')?.addEventListener('click', () => ctx.navigate('viagens', 'config')); }
    };
  }
  const all = rowsOf(state, trip);
  const q = normalizeName(search), digits = search.replace(/\D/g, '');
  const list = all.filter(c => (filter === 'Todos' || c.status === filter) && (!q || normalizeName(c.reg.name).includes(q) || (digits && normalizeCpf(c.reg.cpf).includes(digits))));
  const open = all.filter(c => c.status === 'Elegível');
  const total = (items, key) => items.reduce((s, c) => s + c[key], 0);
  const actions = c => {
    const id = esc(c.reg.id), out = [];
    if (!c.alreadyApplied) {
      out.push(`<button class="btn btn-ghost btn-xs" data-rest-link="${id}">${c.athlete ? 'Trocar atleta' : 'Vincular atleta'}</button>`);
      out.push(`<button class="btn btn-ghost btn-xs" data-rest-exc="${id}">Exceção manual</button>`);
      if (money && c.status === 'Elegível') out.push(`<button class="btn btn-primary btn-xs" data-rest-apply="${id}">Aplicar</button>`);
    } else if (money && canRevert(state, c.reg)) out.push(`<button class="btn btn-secondary btn-xs" data-rest-revert="${id}">Reverter</button>`);
    return out.join('');
  };
  const row = c => {
    const o = c.reg.restitution || {};
    return `<tr><td data-label="Inscrito"><strong>${esc(c.reg.name)}</strong><span class="rest-sub">${esc(c.athlete ? `${c.athlete.name} · ${MATCH[c.matchType]}` : 'sem atleta vinculado')}</span></td>
      <td data-label="Pacote"><span>${esc((trip.packages || []).find(p => p.id === c.reg.packageId)?.name || '—')}</span><span class="rest-sub">${esc([c.purchasedTier || 'sem categoria', c.lote].filter(Boolean).join(' · '))}</span></td>
      <td data-label="Frequência"><span>${esc(c.finalTier)}${o.overrideTier && o.overrideTier !== c.autoTier ? ` <span class="rest-sub">automático: ${esc(c.autoTier)}</span>` : ''}</span><span class="rest-sub">${esc(frequencyText(c) || 'sem treinos no período')}</span></td>
      <td data-label="Restituição"><strong class="tabular">${c.amount > 0 ? fmtBRL(c.amount) : '—'}</strong>${c.amount > 0 ? `<span class="rest-sub tabular">abate ${fmtBRL(c.abatimentoAmount)} · estorna ${fmtBRL(c.estornoAmount)}</span>` : ''}</td>
      <td data-label="Status">${badge(c.status, KIND[c.status])}${c.reimbursement ? `<span class="rest-sub">reembolso: ${esc(c.reimbursement.status)}</span>` : ''}${o.overrideReason ? `<span class="rest-sub">Exceção: ${esc(o.overrideReason)}</span>` : ''}${c.notes.map(n => `<span class="rest-sub rest-note">${esc(n)}</span>`).join('')}</td>
      <td data-label="Ações"><div class="rest-actions">${actions(c)}</div></td></tr>`;
  };
  const kpiBox = (label, value) => `<div class="rest-kpi"><span>${label}</span><strong class="tabular">${value}</strong></div>`;
  const periodText = all[0] ? `Treinos de ${all[0].from.split('-').reverse().join('/')} a ${all[0].to.split('-').reverse().join('/')}` : 'Sem inscrições';
  return {
    html: `<div class="rest-kpis">${kpiBox('Elegíveis', all.filter(c => c.amount > 0).length)}${kpiBox('Total a abater', fmtBRL(total(open, 'abatimentoAmount')))}${kpiBox('Total a estornar', fmtBRL(total(open, 'estornoAmount')))}${kpiBox('Pendentes de ação', all.filter(c => ['Elegível', 'Pendente', 'Sem vínculo'].includes(c.status)).length)}</div>
    <div class="card"><div class="rest-bar"><input class="input" id="restSearch" aria-label="Buscar inscrito" placeholder="Buscar nome ou CPF" value="${esc(search)}"/><select class="select" id="restFilter" aria-label="Status">${FILTERS.map(f => `<option ${f === filter ? 'selected' : ''}>${f}</option>`).join('')}</select>${money ? '<button class="btn btn-secondary btn-sm" id="restCsv">Exportar CSV</button>' : ''}</div>
    <div class="card-subtitle">${periodText} · ${cfg.freqMode === 'count' ? `mínimo ${cfg.minCount} presenças` : `mínimo ${cfg.minPct}% de presença`}</div>
    ${list.length ? `<div class="rest-wrap"><table class="rest-table"><thead><tr><th>Inscrito</th><th>Pacote comprado</th><th>Frequência / Categoria</th><th>Restituição</th><th>Status</th><th>Ações</th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>` : emptyState('', 'Nada neste filtro', 'Ajuste a busca ou o status.')}</div>`,
    bind(root) {
      const find = id => (trip.registrations || []).find(r => r.id === id);
      const done = msg => { if (persist() === false) return; closeModal(); toast(msg); rerender(); };
      bindLiveSearch(root.querySelector('#restSearch'), v => { search = v; }, rerender);
      root.querySelector('#restFilter').addEventListener('change', e => { filter = e.target.value; rerender(); });
      root.querySelector('#restCsv')?.addEventListener('click', () => downloadCsvRows(`restituicoes-${trip.slug || trip.id}.csv`,
        ['Inscrito', 'CPF', 'Pacote', 'Categoria comprada', 'Categoria final', 'Frequência', 'Restituição', 'Abatimento', 'Estorno', 'Status', 'Exceção'],
        list.map(c => [c.reg.name, c.reg.cpf || '', (trip.packages || []).find(p => p.id === c.reg.packageId)?.name || '', c.purchasedTier, c.finalTier, frequencyText(c), c.amount, c.abatimentoAmount, c.estornoAmount, c.status, c.reg.restitution?.overrideReason || ''])));
      root.querySelectorAll('[data-rest-link]').forEach(b => b.addEventListener('click', () => {
        const r = find(b.dataset.restLink);
        const options = (state.athletes || []).slice().sort((a, b) => a.name.localeCompare(b.name));
        openModal('Vincular atleta', `<form id="restLink"><p class="rest-lead">${esc(r.name)}</p><div class="form-group"><label class="form-label">Atleta</label><select class="select" name="athlete"><option value="">Vínculo automático</option>${options.map(a => `<option value="${esc(a.id)}" ${r.athleteId === a.id ? 'selected' : ''}>${esc([a.name, a.turma, (a.teamIds || []).map(id => (state.sports || []).find(s => s.id === id)?.name).filter(Boolean).join(', ')].filter(Boolean).join(' · '))}</option>`).join('')}</select></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, m => {
          m.querySelector('#restLink').addEventListener('submit', e => { e.preventDefault(); r.athleteId = new FormData(e.target).get('athlete'); logReg(r, r.athleteId ? 'Atleta vinculado para restituição' : 'Vínculo manual de atleta removido', who(state)); done('Vínculo salvo.'); });
        });
      }));
      root.querySelectorAll('[data-rest-exc]').forEach(b => b.addEventListener('click', () => {
        const r = find(b.dataset.restExc), o = r.restitution || {};
        openModal('Exceção manual', `<form id="restExc"><p class="rest-lead">${esc(r.name)}</p><div class="form-group"><label class="form-label">Categoria aprovada</label><select class="select" name="tier"><option value="">Manter a automática</option>${TIERS.slice(0, 2).map(t => `<option ${o.overrideTier === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Valor em reais (vazio = calculado)</label><input class="input" name="amount" inputmode="decimal" value="${o.overrideAmount != null ? String(o.overrideAmount).replace('.', ',') : ''}"/></div><div class="form-group"><label class="form-label">Justificativa</label><textarea class="textarea" name="reason" required rows="3">${esc(o.overrideReason || '')}</textarea></div><div class="modal-footer">${o.overrideReason ? '<button type="button" class="btn btn-danger" id="restExcOff">Remover exceção</button>' : ''}<button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, m => {
          m.querySelector('#restExcOff')?.addEventListener('click', () => { const { overrideTier, overrideAmount, overrideReason, overrideBy, overrideAt, ...keep } = r.restitution; r.restitution = keep; logReg(r, 'Exceção de restituição removida', who(state)); done('Exceção removida.'); });
          m.querySelector('#restExc').addEventListener('submit', e => {
            e.preventDefault(); const fd = new FormData(e.target);
            const tier = String(fd.get('tier') || ''), raw = String(fd.get('amount') || '').trim(), reason = String(fd.get('reason') || '').trim();
            const amount = raw ? Number(raw.replace(/\./g, '').replace(',', '.')) : null;
            if (!reason) return toast('Escreva a justificativa.');
            if (raw && !(Number.isFinite(amount) && amount >= 0 && amount <= Number(r.amount || 0))) return toast('Valor inválido ou maior que a inscrição.');
            if (!tier && amount == null) return toast('Informe a categoria ou o valor.');
            r.restitution = { ...(r.restitution || {}), overrideTier: tier, overrideAmount: amount, overrideReason: reason, overrideBy: who(state), overrideAt: new Date().toISOString() };
            logReg(r, `Exceção de restituição: ${reason}`, who(state)); done('Exceção salva.');
          });
        });
      }));
      root.querySelectorAll('[data-rest-apply]').forEach(b => b.addEventListener('click', () => {
        if (!money) return;
        const r = find(b.dataset.restApply), c = calcRegistrationRestitution(state, trip, r);
        confirmDialog(openModal, closeModal, 'Aplicar restituição', `${esc(r.name)}: abater ${fmtBRL(c.abatimentoAmount)} do saldo e ${c.estornoAmount > 0 ? `abrir um reembolso de ${fmtBRL(c.estornoAmount)}` : 'sem estorno'}.`, () => {
          try { applyRestitution(state, trip, r, { by: who(state) }); } catch (err) { return toast(err.message); }
          if (persist() === false) return; toast('Restituição aplicada.'); rerender();
        }, 'Aplicar');
      }));
      root.querySelectorAll('[data-rest-revert]').forEach(b => b.addEventListener('click', () => {
        if (!money) return;
        const r = find(b.dataset.restRevert);
        confirmDialog(openModal, closeModal, 'Reverter restituição', `Desfazer a restituição de ${esc(r.name)}? O pedido de reembolso pendente fica como cancelado.`, () => {
          try { revertRestitution(state, trip, r, { by: who(state) }); } catch (err) { return toast(err.message); }
          if (persist() === false) return; toast('Restituição revertida.'); rerender();
        }, 'Reverter');
      }));
    }
  };
}

/* Atalho "Restituições" para Tesouraria, Esportes e Bateria, que não abrem Minhas Viagens. */
export function renderRestituicoesPage(ctx) {
  const trips = (ctx.state.trips || []).filter(t => !t.cancelled);
  const enabled = trips.filter(t => configOf(t).enabled);
  const trip = trips.find(t => t.id === tripId) || enabled[0] || trips[0];
  const view = renderRestituicoes(ctx, trip);
  return {
    html: `<div class="rest-page"><header class="rest-head"><h1>Restituições</h1>${trips.length > 1 ? `<select class="select" id="restTrip" aria-label="Viagem">${trips.map(t => `<option value="${esc(t.id)}" ${t === trip ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>` : `<p>${esc(trip?.name || '')}</p>`}</header>${view.html}</div>`,
    bind(root) {
      root.querySelector('#restTrip')?.addEventListener('change', e => { tripId = e.target.value; ctx.rerender(); });
      view.bind?.(root);
    }
  };
}
