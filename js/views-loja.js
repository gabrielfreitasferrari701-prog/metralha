import { fmtBRL, totalBalance, esc, downloadCsv, getOptionStock } from './store.js';

/* ==================== 1. DASHBOARD (COM CRUD COMPLETO DE VOTAÇÕES) ==================== */
export function renderDashboard(ctx) {
  const { state, navigate, persist, openModal, closeModal, toast, openPublicStore } = ctx;
  const org = state.orgs.find(o => o.id === state.activeOrgId) || state.orgs[0];
  const balance = totalBalance(state);
  const nextEvent = state.events[0] || { name: 'Nenhum evento', date: '—', salesEnabled: false };
  const approvedOrders = state.orders.filter(o => o.status === 'Aprovado');
  const storeRev = approvedOrders.reduce((s, o) => s + o.total, 0);
  const approvalRate = state.orders.length ? Math.round((approvedOrders.length / state.orders.length) * 100) : 100;
  const poll = state.polls[0];
  const totalVotes = poll ? poll.options.reduce((s, o) => s + o.votes, 0) : 0;

  return {
    html: `
      <div class="page-hero">
        <div>
          <h1>Olá, ${esc(state.user.name.split(' ')[0])}! 🦁</h1>
          <p>Painel de gestão da ${esc(org.name)} • ${esc(org.subtitle)} — SELVA!</p>
        </div>
        <div class="hero-actions">
          <button class="btn btn-glass" id="dashOpenPublic">Abrir Loja Pública ↗</button>
          <button class="btn btn-white" id="dashGoPdv">Abrir PDV</button>
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:18px;">
        <div class="kpi-card">
          <div class="kpi-label"><span>Saldo em Caixa</span><span class="badge badge-success">+8,4% no mês</span></div>
          <div class="kpi-value tabular text-success">${fmtBRL(balance)}</div>
          <div class="kpi-meta">${state.accounts.filter(a => a.active).length} contas ativas • <button class="text-accent" id="dashGoFin" style="font-weight:600;">Ver detalhes financeiros →</button></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>Próximo Evento</span><span class="badge badge-accent">${nextEvent.salesEnabled ? 'Vendas abertas' : 'Pausado'}</span></div>
          <div class="kpi-value" style="font-size:20px;">${esc(nextEvent.name)}</div>
          <div class="kpi-meta">${esc(nextEvent.date)} • <button class="text-accent" id="dashGoEvent" style="font-weight:600;">Gerenciar evento →</button></div>
        </div>
      </div>

      <div class="card" style="margin-bottom:18px;">
        <div class="card-header">
          <div>
            <div class="card-title">Lojinha da Atlética</div>
            <div class="card-subtitle">${esc(org.name)} — ${state.products.filter(p => p.published).length} produtos publicados</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" id="dashCopyLink">Copiar link público</button>
            <button class="btn btn-primary btn-sm" id="dashGoStore">Gerenciar Lojinha</button>
          </div>
        </div>
        <div class="grid-3">
          <div class="kpi-card" style="background:var(--bg-elevated);"><div class="kpi-label">Faturamento Aprovado</div><div class="kpi-value tabular">${fmtBRL(storeRev)}</div></div>
          <div class="kpi-card" style="background:var(--bg-elevated);"><div class="kpi-label">Pedidos Pagos</div><div class="kpi-value tabular">${approvedOrders.length}</div></div>
          <div class="kpi-card" style="background:var(--bg-elevated);"><div class="kpi-label">Taxa de Aprovação</div><div class="kpi-value tabular">${approvalRate}%</div></div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div><div class="card-title">Votações da Turma</div><div class="card-subtitle">${poll ? `${esc(poll.question)} (${totalVotes} votos)` : 'Nenhuma votação ativa'}</div></div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
            ${poll ? `<button class="btn btn-secondary btn-xs" id="btnEditPoll">Editar</button><button class="btn btn-danger btn-xs" id="btnDelPoll">Apagar</button>` : ''}
            <button class="btn btn-ghost btn-xs" id="btnPollHistory">Histórico (${state.polls.length})</button>
            <button class="btn btn-primary btn-xs" id="btnNewPoll">+ Nova votação</button>
          </div>
        </div>
        <div>
          ${!poll ? '<p class="text-dim">Clique em "+ Nova votação" para criar uma enquete para a turma.</p>' : poll.options.map(opt => {
            const pct = totalVotes ? Math.round((opt.votes / totalVotes) * 100) : 0;
            const voted = poll.votedOptionId === opt.id;
            return `<button class="poll-opt ${voted ? 'voted' : ''}" data-vote-id="${opt.id}"><div style="display:flex;justify-content:space-between;margin-bottom:6px;font-weight:600;"><span>${esc(opt.label)} ${voted ? '✓' : ''}</span><span class="tabular text-accent">${pct}% (${opt.votes})</span></div><div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div></button>`;
          }).join('')}
        </div>
      </div>
    `,
    bind(root) {
      root.querySelector('#dashOpenPublic')?.addEventListener('click', () => openPublicStore('products'));
      root.querySelector('#dashGoPdv')?.addEventListener('click', () => navigate('lojinha', 'pdv'));
      root.querySelector('#dashGoFin')?.addEventListener('click', () => navigate('financeiro', 'extrato'));
      root.querySelector('#dashGoEvent')?.addEventListener('click', () => navigate('eventos', 'ingressos'));
      root.querySelector('#dashGoStore')?.addEventListener('click', () => navigate('lojinha', 'produtos'));
      root.querySelector('#dashCopyLink')?.addEventListener('click', () => { navigator.clipboard?.writeText('https://' + state.storeConfig.slug).catch(() => {}); toast('Link público copiado: https://' + state.storeConfig.slug); });
      root.querySelectorAll('[data-vote-id]').forEach(btn => btn.addEventListener('click', () => {
        if (!poll) return;
        const id = btn.dataset.voteId;
        if (poll.votedOptionId === id) return;
        if (poll.votedOptionId) { const prev = poll.options.find(o => o.id === poll.votedOptionId); if (prev) prev.votes = Math.max(0, prev.votes - 1); }
        const next = poll.options.find(o => o.id === id);
        if (next) next.votes += 1;
        poll.votedOptionId = id;
        persist(); toast('Voto registrado!'); ctx.rerender();
      }));

      const openPollForm = (existing = null) => {
        openModal(existing ? 'Editar Votação' : 'Nova Votação da Turma', `
          <form id="pollForm">
            <div class="form-group"><label class="form-label">Pergunta da enquete</label><input class="input" name="q" required value="${esc(existing?.question || '')}" placeholder="Ex: Quem vai ser o destaque da próxima festa?" /></div>
            <div class="form-group"><label class="form-label">Opções (uma por linha)</label><textarea class="textarea" name="opts" required>${esc(existing ? existing.options.map(o => o.label).join('\n') : 'Chapa Selva Tricolor\nChapa Renovação Metralha\nVoto em Branco')}</textarea></div>
            <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button type="submit" class="btn btn-primary">${existing ? 'Salvar Alterações' : 'Publicar Votação'}</button></div>
          </form>
        `, (mRoot) => {
          mRoot.querySelector('#pollForm').addEventListener('submit', e => {
            e.preventDefault(); const fd = new FormData(e.target);
            const lines = String(fd.get('opts')).split('\n').map(s => s.trim()).filter(Boolean);
            if (existing) {
              existing.question = fd.get('q');
              existing.options = lines.map((l, i) => ({ id: existing.options[i]?.id || 'o-' + i, label: l, votes: existing.options[i]?.votes || 0 }));
            } else {
              state.polls.unshift({ id: 'poll-' + Date.now(), question: fd.get('q'), votedOptionId: null, options: lines.map((l, i) => ({ id: 'o-' + i, label: l, votes: 0 })) });
            }
            persist(); closeModal(); toast(existing ? 'Votação atualizada!' : 'Nova votação publicada!'); ctx.rerender();
          });
        });
      };

      root.querySelector('#btnNewPoll')?.addEventListener('click', () => openPollForm(null));
      root.querySelector('#btnEditPoll')?.addEventListener('click', () => poll && openPollForm(poll));
      root.querySelector('#btnDelPoll')?.addEventListener('click', () => {
        if (!poll) return;
        state.polls = state.polls.filter(p => p.id !== poll.id);
        persist(); toast('Votação apagada.'); ctx.rerender();
      });
      root.querySelector('#btnPollHistory')?.addEventListener('click', () => {
        openModal('Histórico de Votações', `
          <div class="stack-16">
            ${state.polls.length === 0 ? '<p class="text-dim">Nenhuma votação no histórico.</p>' : state.polls.map((pl, idx) => {
              const tot = pl.options.reduce((s, o) => s + o.votes, 0);
              return `<div class="card" style="background:var(--bg-elevated);padding:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;"><div><strong>${esc(pl.question)}</strong><div class="text-dim" style="font-size:12px;">${tot} votos • ${pl.options.length} opções • ${idx === 0 ? 'Ativa' : 'Encerrada'}</div></div><button class="btn btn-danger btn-xs" data-del-hist-poll="${pl.id}">Apagar</button></div>`;
            }).join('')}
          </div>
          <div class="modal-footer"><button class="btn btn-primary" data-close-modal>Fechar</button></div>
        `, (mRoot) => {
          mRoot.querySelectorAll('[data-del-hist-poll]').forEach(b => b.addEventListener('click', () => {
            state.polls = state.polls.filter(x => x.id !== b.dataset.delHistPoll);
            persist(); closeModal(); toast('Votação apagada!'); ctx.rerender();
          }));
        });
      });
    }
  };
}

/* ==================== 2. AGENDA (CRIAR, EDITAR, APAGAR) ==================== */
export function renderAgenda(ctx) {
  const { state, persist, openModal, closeModal, toast } = ctx;
  const year = 2026, month = 11, firstDay = new Date(year, month, 1).getDay(), daysInMonth = new Date(year, month + 1, 0).getDate();
  const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'], cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(`<div class="cal-day empty"></div>`);
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `2026-12-${String(d).padStart(2, '0')}`;
    const items = state.agenda.filter(a => a.date === iso);
    cells.push(`<div class="cal-day ${d === 16 ? 'today' : ''}" data-cal-date="${iso}"><span class="cal-day-num">${d}</span>${items.map(it => `<span class="cal-pill" title="${esc(it.title)}">${esc(it.time)} ${esc(it.title)}</span>`).join('')}</div>`);
  }
  return {
    html: `
      <div class="page-hero"><div><h1>Agenda da Turma</h1><p>Compromissos, treinos, reuniões da diretoria e eventos</p></div><div class="hero-actions"><button class="btn btn-white" id="addAgendaBtn">+ Novo compromisso</button></div></div>
      <div class="card" style="margin-bottom:18px;"><div class="card-header"><div class="card-title">Dezembro 2026</div><span class="badge badge-accent">${state.agenda.length} compromissos</span></div><div class="calendar-grid">${weekdays.map(w => `<div class="cal-weekday">${w}</div>`).join('')}${cells.join('')}</div></div>
      <div class="card"><div class="card-header"><div class="card-title">Próximos compromissos</div></div><div class="stack-16">${state.agenda.slice().sort((a,b) => a.date.localeCompare(b.date)).map(ev => `<div class="product-item" style="justify-content:space-between;flex-wrap:wrap;"><div><strong>${esc(ev.title)}</strong><div class="text-muted" style="font-size:12.5px;">${ev.date.split('-').reverse().join('/')} às ${esc(ev.time)} • ${esc(ev.location)}</div></div><div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><span class="badge badge-neutral">${esc(ev.visibility || 'Toda a turma')}</span><span class="badge badge-accent">${esc(ev.category)}</span><button class="btn btn-secondary btn-xs" data-edit-agenda="${ev.id}">Editar</button><button class="btn btn-danger btn-xs" data-del-agenda="${ev.id}">Apagar</button></div></div>`).join('')}</div></div>
    `,
    bind(root) {
      const openAgendaModal = (existing = null, defaultDate = '2026-12-18') => {
        openModal(existing ? 'Editar Compromisso' : 'Novo Compromisso', `
          <form id="agendaForm">
            <div class="form-group"><label class="form-label">Título</label><input class="input" name="title" required value="${esc(existing?.title || '')}" placeholder="Ex: Reunião da diretoria" /></div>
            <div class="grid-2">
              <div class="form-group"><label class="form-label">Data</label><input class="input" type="date" name="date" value="${esc(existing?.date || defaultDate)}" required /></div>
              <div class="form-group"><label class="form-label">Horário</label><input class="input" type="time" name="time" value="${esc(existing?.time || '19:00')}" required /></div>
            </div>
            <div class="grid-2">
              <div class="form-group"><label class="form-label">Local</label><input class="input" name="location" value="${esc(existing?.location || 'Sede Metralha — UFMT')}" required /></div>
              <div class="form-group"><label class="form-label">Quem vê</label><select class="select" name="visibility">${['Toda a turma', 'Privado (Diretoria)', 'Público'].map(v => `<option ${existing?.visibility === v ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
            </div>
            <div class="form-group"><label class="form-label">Categoria</label><select class="select" name="category">${['Evento', 'Esportes', 'Gestão', 'Lojinha'].map(c => `<option ${existing?.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
            <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button type="submit" class="btn btn-primary">${existing ? 'Salvar Alterações' : 'Salvar'}</button></div>
          </form>
        `, (mRoot) => {
          mRoot.querySelector('#agendaForm').addEventListener('submit', e => {
            e.preventDefault(); const fd = new FormData(e.target);
            const payload = { title: fd.get('title'), date: fd.get('date'), time: fd.get('time'), category: fd.get('category'), location: fd.get('location'), visibility: fd.get('visibility') };
            if (existing) Object.assign(existing, payload);
            else state.agenda.push({ id: 'ag-' + Date.now(), ...payload });
            persist(); closeModal(); toast(existing ? 'Compromisso atualizado!' : 'Compromisso salvo!'); ctx.rerender();
          });
        });
      };
      root.querySelector('#addAgendaBtn')?.addEventListener('click', () => openAgendaModal(null));
      root.querySelectorAll('[data-cal-date]').forEach(el => el.addEventListener('click', () => openAgendaModal(null, el.dataset.calDate)));
      root.querySelectorAll('[data-edit-agenda]').forEach(btn => btn.addEventListener('click', () => { const ag = state.agenda.find(a => a.id === btn.dataset.editAgenda); if (ag) openAgendaModal(ag); }));
      root.querySelectorAll('[data-del-agenda]').forEach(btn => btn.addEventListener('click', () => { state.agenda = state.agenda.filter(a => a.id !== btn.dataset.delAgenda); persist(); toast('Compromisso apagado.'); ctx.rerender(); }));
    }
  };
}

/* ==================== 3. LOJINHA COMPLETA (FULL CRUD EM PRODUTOS, CUPONS, PEDIDOS, FORMULÁRIOS E LINKS) ==================== */
const pdvCart = {};
let orderFilter = 'Todos', pickupFilter = 'Todos', pickupMode = 'lista', pdvSearch = '';

export function renderLojinha(ctx) {
  const { state, subtab = 'produtos', navigate, persist, openModal, closeModal, toast, openPublicStore } = ctx;
  const tabs = [{ id: 'produtos', label: 'Produtos' }, { id: 'pedidos', label: 'Pedidos' }, { id: 'retirada', label: 'Retirada' }, { id: 'pdv', label: 'Ponto de Venda' }, { id: 'formularios', label: 'Formulários' }, { id: 'pagina', label: 'Página' }, { id: 'config', label: 'Configurações' }];
  let bodyHtml = '';

  if (subtab === 'produtos') {
    bodyHtml = `
      <div class="card">
        <div class="card-header">
          <div><div class="card-title">${state.products.length} produto(s) e kits</div><div class="card-subtitle">Crie, edite, publique ou apague qualquer item do catálogo</div></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" id="btnPromoModal">Promoção</button>
            <button class="btn btn-secondary btn-sm" id="btnCoupons">Cupons (${state.coupons.length})</button>
            <button class="btn btn-secondary btn-sm" id="btnNewKit">+ Novo kit</button>
            <button class="btn btn-primary btn-sm" id="btnNewProduct">+ Novo produto</button>
          </div>
        </div>
        <div class="grid-2">
          ${state.products.map(p => `
            <div class="product-item" style="align-items:flex-start;">
              <div class="product-thumb" style="overflow:hidden;padding:0;">${p.img ? `<img src="${esc(p.img)}" alt="${esc(p.name)}" style="width:100%;height:100%;object-fit:cover;" loading="lazy" />` : p.emoji}</div>
              <div style="flex:1;min-width:0;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong>${esc(p.name)}</strong>
                  ${p.isKit ? '<span class="badge badge-accent">Kit</span>' : ''}
                  ${p.promo ? '<span class="badge badge-warning">Promo</span>' : ''}
                </div>
                <div style="display:flex;gap:10px;align-items:baseline;margin-top:2px;flex-wrap:wrap;">
                  <span class="text-accent tabular" style="font-weight:700;">${fmtBRL(p.price)}</span>
                  ${p.socioPrice ? `<span class="text-success tabular" style="font-size:12px;">Sócio: ${fmtBRL(p.socioPrice)}</span>` : ''}
                </div>
                <div class="text-dim" style="font-size:12px;">${esc(p.category)} • Estoque total: <strong>${p.stock}</strong></div>
                <div class="size-chips">
                  ${Object.entries(getOptionStock(p)).map(([opt, q]) => `<span class="size-chip ${q === 0 ? 'zero' : q <= 3 ? 'low' : ''}">${esc(opt)}: <strong>${q}</strong></span>`).join('')}
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button class="btn btn-secondary btn-xs" data-edit-prod="${p.id}">Editar</button>
                  <button class="btn btn-danger btn-xs" data-del-prod="${p.id}">Apagar</button>
                </div>
              </div>
              <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex-shrink:0;">
                <label class="switch" title="Publicar na lojinha"><input type="checkbox" data-toggle-pub="${p.id}" ${p.published ? 'checked' : ''} /><span class="switch-track"></span></label>
                <span class="text-dim" style="font-size:11px;">${p.published ? 'Publicado' : 'Oculto'}</span>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  } else if (subtab === 'pedidos') {
    const approved = state.orders.filter(o => o.status === 'Aprovado'), pending = state.orders.filter(o => o.status === 'Pendente'), rev = approved.reduce((s, o) => s + o.total, 0), rate = state.orders.length ? Math.round((approved.length / state.orders.length) * 100) : 100;
    const filtered = orderFilter === 'Todos' ? state.orders : state.orders.filter(o => o.status === orderFilter);
    bodyHtml = `
      <div class="grid-4" style="margin-bottom:18px;"><div class="kpi-card"><div class="kpi-label">Faturamento Aprovado</div><div class="kpi-value tabular text-success">${fmtBRL(rev)}</div></div><div class="kpi-card"><div class="kpi-label">Pedidos Pagos</div><div class="kpi-value tabular">${approved.length}</div></div><div class="kpi-card"><div class="kpi-label">Pendentes</div><div class="kpi-value tabular text-warning">${pending.length}</div></div><div class="kpi-card"><div class="kpi-label">Taxa de Aprovação</div><div class="kpi-value tabular">${rate}%</div></div></div>
      <div class="card">
        <div class="card-header"><div style="display:flex;gap:6px;flex-wrap:wrap;">${['Todos', 'Pendente', 'Aprovado', 'Rejeitado'].map(st => `<button class="btn btn-sm ${orderFilter === st ? 'btn-primary' : 'btn-secondary'}" data-order-filter="${st}">${st}</button>`).join('')}</div><button class="btn btn-secondary btn-sm" id="openExportReportModal">Exportar relatórios (Geral / Produção)</button></div>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>Comprador</th><th>Itens</th><th>Pagamento</th><th>Valor</th><th>Status</th><th>Ações</th></tr></thead><tbody>
          ${filtered.map(o => { const cls = o.status === 'Aprovado' ? 'badge-success' : o.status === 'Pendente' ? 'badge-warning' : 'badge-danger'; return `<tr><td><strong>${esc(o.buyer)}</strong><div class="text-dim" style="font-size:11.5px;">${esc(o.date)}</div></td><td>${esc(o.items)}</td><td>${esc(o.payment)}</td><td class="tabular"><strong>${fmtBRL(o.total)}</strong></td><td><span class="badge ${cls}">${esc(o.status)}</span></td><td><div style="display:flex;gap:6px;flex-wrap:wrap;">${o.status !== 'Aprovado' ? `<button class="btn btn-secondary btn-xs" data-order-approve="${o.id}">Aprovar</button>` : ''}<button class="btn btn-ghost btn-xs" data-order-view="${o.id}">Visualizar</button><button class="btn btn-danger btn-xs" data-del-order="${o.id}">Apagar</button></div></td></tr>`; }).join('')}
        </tbody></table></div>
      </div>
    `;
  } else if (subtab === 'retirada') {
    const approvedOrders = state.orders.filter(o => o.status === 'Aprovado');
    const getPickupStatus = (o) => { const items = o.lineItems || []; if (!items.length) return 'Concluído'; const done = items.filter(i => i.pickedUp).length; return done === 0 ? 'Pendente' : done < items.length ? 'Parcial' : 'Concluído'; };
    const filtered = approvedOrders.filter(o => pickupFilter === 'Todos' || getPickupStatus(o) === pickupFilter);
    bodyHtml = `<div class="card"><div class="card-header"><div style="display:flex;gap:6px;"><button class="btn btn-sm ${pickupMode === 'lista' ? 'btn-primary' : 'btn-secondary'}" data-pmode="lista">Lista de Retirada</button><button class="btn btn-sm ${pickupMode === 'estoque' ? 'btn-primary' : 'btn-secondary'}" data-pmode="estoque">Controle de Estoque</button></div>${pickupMode === 'lista' ? `<div style="display:flex;gap:6px;flex-wrap:wrap;">${['Todos', 'Pendente', 'Parcial', 'Concluído'].map(f => `<button class="btn btn-xs ${pickupFilter === f ? 'btn-primary' : 'btn-secondary'}" data-pfilter="${f}">${f}</button>`).join('')}</div>` : ''}</div>${pickupMode === 'lista' ? `<div class="stack-16">${filtered.map(o => { const st = getPickupStatus(o); const cls = st === 'Concluído' ? 'badge-success' : st === 'Parcial' ? 'badge-warning' : 'badge-neutral'; return `<div class="card" style="background:var(--bg-elevated);padding:16px;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;"><div><strong>${esc(o.buyer)}</strong> <span class="text-dim" style="font-size:12px;">• ${esc(o.id)} • ${esc(o.whatsapp)}</span></div><span class="badge ${cls}">${st}</span></div><div class="stack-16" style="gap:8px;margin-bottom:10px;">${(o.lineItems || []).map((li, idx) => `<label style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:var(--bg-card);border-radius:8px;cursor:pointer;"><span style="display:flex;align-items:center;gap:8px;"><input type="checkbox" data-pickup-check="${o.id}:${idx}" ${li.pickedUp ? 'checked' : ''} /><span style="${li.pickedUp ? 'text-decoration:line-through;opacity:0.65;' : ''}">${li.qty}x ${esc(li.name)}</span></span><span class="badge ${li.pickedUp ? 'badge-success' : 'badge-warning'}">${li.pickedUp ? 'Entregue' : 'A retirar'}</span></label>`).join('')}</div><div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;color:var(--text-secondary);gap:8px;flex-wrap:wrap;"><span>Retirado por outra pessoa? ${o.pickedUpByOther && o.otherPersonName ? `<strong class="text-accent">(${esc(o.otherPersonName)})</strong>` : ''}</span><div style="display:flex;align-items:center;gap:8px;">${o.pickedUpByOther ? `<input class="input" style="padding:4px 8px;font-size:12px;width:190px;" placeholder="Nome de quem retirou" value="${esc(o.otherPersonName || '')}" data-pickup-other-name="${o.id}" />` : ''}<label class="switch"><input type="checkbox" data-pickup-other="${o.id}" ${o.pickedUpByOther ? 'checked' : ''} /><span class="switch-track"></span></label></div></div></div>`; }).join('')}</div>` : `<div class="table-wrap"><table class="data-table"><thead><tr><th>Produto</th><th>Categoria</th><th>Estoque por Tamanho / Variação</th><th>Total</th></tr></thead><tbody>${state.products.map(p => { const map = getOptionStock(p); return `<tr><td><strong>${p.emoji} ${esc(p.name)}</strong></td><td>${esc(p.category)}</td><td><div style="display:flex;gap:6px;flex-wrap:wrap;">${Object.entries(map).map(([opt, qty]) => `<span class="size-chip ${qty === 0 ? 'zero' : qty <= 3 ? 'low' : ''}" style="padding:3px 6px;">${esc(opt)}: <strong>${qty}</strong> <button class="btn btn-xs" style="padding:0 4px;color:#fca5a5;" data-opt-stock="${p.id}::${esc(opt)}::-1">-</button><button class="btn btn-xs" style="padding:0 4px;color:#34d399;" data-opt-stock="${p.id}::${esc(opt)}::1">+</button></span>`).join('')}</div></td><td class="tabular"><strong>${p.stock} un</strong></td></tr>`; }).join('')}</tbody></table></div>`}</div>`;
  } else if (subtab === 'pdv') {
    const cartEntries = Object.entries(pdvCart).filter(([, qty]) => qty > 0);
    const total = cartEntries.reduce((s, [id, qty]) => { const p = state.products.find(x => x.id === id); return s + (p ? p.price * qty : 0); }, 0);
    const filteredProds = state.products.filter(p => !pdvSearch || p.name.toLowerCase().includes(pdvSearch.toLowerCase()));
    bodyHtml = `<div class="pdv-layout"><div class="card"><div class="card-header"><div class="card-title">Ponto de Venda</div><input class="input" id="pdvSearchInput" placeholder="Buscar produto..." value="${esc(pdvSearch)}" style="max-width:220px;" /></div><div class="pdv-grid">${filteredProds.map(p => { const q = pdvCart[p.id] || 0; return `<button class="pdv-tile" data-pdv-add="${p.id}"><div class="pdv-tile-emoji" style="overflow:hidden;padding:0;">${p.img ? `<img src="${esc(p.img)}" alt="${esc(p.name)}" style="width:100%;height:100%;object-fit:cover;" loading="lazy" />` : p.emoji}</div><strong style="font-size:13px;line-height:1.25;">${esc(p.name)}</strong><div style="display:flex;justify-content:space-between;align-items:center;width:100%;"><span class="text-accent tabular" style="font-weight:700;">${fmtBRL(p.price)}</span>${q > 0 ? `<span class="badge badge-accent">${q}x</span>` : ''}</div></button>`; }).join('')}</div></div><div class="card"><div class="card-header"><div class="card-title">Dados da Venda</div></div><form id="pdvForm"><div class="form-group"><label class="form-label">WhatsApp do comprador</label><input class="input" name="whatsapp" placeholder="(65) 99999-9999" /></div><div class="form-group"><label class="form-label">Nome completo</label><input class="input" name="buyer" required placeholder="Nome completo" /></div><div class="form-group"><label class="form-label">Forma de pagamento</label><select class="select" name="payment"><option>Pix</option><option>Cartão de Crédito</option><option>Cartão de Débito</option><option>Dinheiro</option></select></div><div style="border-top:1px solid var(--border-subtle);padding-top:12px;margin:12px 0;"><div class="form-label" style="margin-bottom:8px;">Itens (${cartEntries.reduce((s, [,q]) => s + q, 0)})</div>${cartEntries.length === 0 ? '<div class="text-dim" style="font-size:12.5px;">Clique nos produtos à esquerda.</div>' : cartEntries.map(([id, qty]) => { const p = state.products.find(x => x.id === id); if (!p) return ''; return `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:13px;"><span>${qty}x ${esc(p.name)}</span><div style="display:flex;align-items:center;gap:6px;"><span class="tabular">${fmtBRL(p.price * qty)}</span><button type="button" class="btn btn-secondary btn-xs" data-pdv-dec="${p.id}">-</button></div></div>`; }).join('')}</div><div style="display:flex;justify-content:space-between;align-items:center;padding:12px;background:var(--bg-elevated);border-radius:10px;margin-bottom:14px;"><span class="text-muted">Total</span><strong class="tabular" style="font-size:20px;color:#fff;">${fmtBRL(total)}</strong></div><button type="submit" class="btn btn-primary" style="width:100%;" ${total <= 0 ? 'disabled' : ''}>Ir para o Pix / Finalizar (${fmtBRL(total)})</button></form></div></div>`;
  } else if (subtab === 'formularios') {
    bodyHtml = `
      <div class="card">
        <div class="card-header"><div><div class="card-title">Formulários da Atlética (${state.forms.length})</div><div class="card-subtitle">Processos seletivos, inscrições da bateria, encomendas e pesquisas</div></div><button class="btn btn-primary btn-sm" id="btnNewForm">+ Novo formulário</button></div>
        <div class="grid-2">
          ${state.forms.map(f => `
            <div class="card" style="background:var(--bg-elevated);">
              <div class="card-header" style="margin-bottom:8px;"><strong>${esc(f.title)}</strong><span class="badge ${f.active ? 'badge-success' : 'badge-neutral'}">${f.active ? 'Ativo' : 'Encerrado'}</span></div>
              <p class="text-muted" style="font-size:12.5px;margin-bottom:12px;">${esc(f.description)}</p>
              <div class="text-dim" style="font-size:12px;margin-bottom:12px;">${f.fields.length} campos • <strong>${f.responsesCount} respostas</strong></div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn btn-primary btn-xs" data-view-form-res="${f.id}">Ver Respostas (${(f.responses || []).length || f.responsesCount})</button>
                <button class="btn btn-secondary btn-xs" data-test-form="${f.id}">Testar</button>
                <button class="btn btn-secondary btn-xs" data-edit-form="${f.id}">Editar</button>
                <button class="btn btn-secondary btn-xs" data-copy-form="${f.id}">Copiar link</button>
                <button class="btn btn-danger btn-xs" data-del-form="${f.id}">Apagar</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  } else if (subtab === 'pagina') {
    const swatches = ['#C01A1A', '#1F125A', '#9e1b24', '#1e3a8a', '#f5d018', '#8b5cf6', '#10b981'];
    bodyHtml = `
      <div class="grid-2">
        <div class="card">
          <div class="card-header"><div class="card-title">Personalização da Página Pública</div></div>
          <div class="form-group"><label class="form-label">Cor principal</label><div class="swatch-row">${swatches.map(c => `<button class="swatch ${state.storeConfig.primaryColor === c ? 'active' : ''}" style="background:${c};" data-pick-color="${c}"></button>`).join('')}</div></div>
          <div class="form-group"><label class="form-label">Descrição pública</label><textarea class="textarea" id="storeTaglineInput">${esc(state.storeConfig.tagline)}</textarea></div>
          <button class="btn btn-primary btn-sm" id="saveStoreConfig">Salvar personalização</button>
          <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--border-subtle);">
            <div class="card-title" style="font-size:14px;margin-bottom:10px;">Links Públicos</div>
            ${state.storeConfig.publicLinks.map(l => `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;background:var(--bg-elevated);border-radius:8px;margin-bottom:8px;gap:8px;"><div style="min-width:0;"><strong style="font-size:13px;">${esc(l.title)}</strong><div class="text-dim" style="font-size:11.5px;overflow:hidden;text-overflow:ellipsis;">${esc(l.url)}</div></div><div style="display:flex;gap:6px;"><button class="btn btn-secondary btn-xs" data-edit-link="${l.id}">Editar</button><button class="btn btn-danger btn-xs" data-del-link="${l.id}">Apagar</button></div></div>`).join('')}
            <button class="btn btn-secondary btn-sm" id="addPublicLinkBtn">+ Adicionar link</button>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><div class="card-title">Preview da Loja Pública</div><button class="btn btn-primary btn-sm" id="openFullStoreBtn">Abrir Loja Oficial ↗</button></div>
          <div style="border:1px solid var(--border-strong);border-radius:14px;overflow:hidden;background:#080b18;"><div style="background:linear-gradient(135deg, #1F125A, ${state.storeConfig.primaryColor});padding:22px 18px;"><strong style="font-size:17px;color:#fff;">🦁 Atlética Metralha • Medicina UFMT</strong><p style="font-size:12px;color:rgba(255,255,255,0.88);margin-top:4px;">${esc(state.storeConfig.tagline)}</p></div><div style="padding:14px;display:grid;grid-template-columns:1fr 1fr;gap:10px;">${state.products.filter(p => p.published).slice(0, 4).map(p => `<div style="background:var(--bg-elevated);padding:10px;border-radius:10px;"><div style="font-size:12px;font-weight:600;">${esc(p.name)}</div><div class="tabular" style="font-size:12px;color:#f87171;font-weight:700;">${fmtBRL(p.price)}</div></div>`).join('')}</div></div>
        </div>
      </div>
    `;
  } else {
    bodyHtml = `<div class="card" style="max-width:720px;"><div class="card-header"><div class="card-title">Configurações da Lojinha</div><label class="switch" title="Loja no ar"><input type="checkbox" id="storeOnlineSwitch" ${state.storeConfig.isOnline !== false ? 'checked' : ''} /><span class="switch-track"></span></label></div><form id="storeSettingsForm"><div class="card" style="background:var(--bg-elevated);margin-bottom:16px;padding:14px;"><strong style="font-size:13.5px;">Identidade do Vendedor (obrigatório por lei)</strong><div class="grid-2" style="margin-top:10px;"><div class="form-group" style="margin-bottom:0;"><label class="form-label">E-mail de contato</label><input class="input" name="sellerEmail" value="${esc(state.storeConfig.sellerEmail || 'contato@atleticametralha.com.br')}" /></div><div class="form-group" style="margin-bottom:0;"><label class="form-label">WhatsApp de suporte</label><input class="input" name="sellerPhone" value="${esc(state.storeConfig.sellerPhone || '(65) 9964-6528')}" /></div></div></div><div class="form-group"><label class="form-label">Endereço da loja</label><input class="input" name="slug" value="${esc(state.storeConfig.slug)}" required /></div><div class="form-group"><label class="form-label">Instruções de retirada</label><textarea class="textarea" name="pickupInstructions">${esc(state.storeConfig.pickupInstructions)}</textarea></div><div class="form-group"><label class="form-label">Conta recebedora</label><select class="select" name="receivingAccountId">${state.accounts.map(a => `<option value="${a.id}" ${a.id === state.storeConfig.receivingAccountId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div><div class="stack-16" style="margin:16px 0;"><div style="display:flex;justify-content:space-between;align-items:center;"><div><strong>Pix automático (Mercado Pago)</strong></div><label class="switch"><input type="checkbox" name="autoPix" ${state.storeConfig.autoPix ? 'checked' : ''} /><span class="switch-track"></span></label></div><div style="display:flex;justify-content:space-between;align-items:center;"><div><strong>Aceitar cartão de crédito</strong></div><label class="switch"><input type="checkbox" name="acceptCard" ${state.storeConfig.acceptCard ? 'checked' : ''} /><span class="switch-track"></span></label></div></div><button type="submit" class="btn btn-primary">Salvar configurações</button></form></div>`;
  }

  return {
    html: `<div class="page-hero"><div><h1>Lojinha da Metralha</h1><p>Produtos, pedidos, retirada, PDV, formulários, página pública e configurações</p></div><div class="hero-actions"><button class="btn btn-glass" id="storeOpenPublicHero">Ver Loja Pública ↗</button></div></div><div class="subtabs">${tabs.map(t => `<button class="subtab-btn ${subtab === t.id ? 'active' : ''}" data-subtab="${t.id}">${t.label}</button>`).join('')}</div>${bodyHtml}`,
    bind(root) {
      root.querySelector('#storeOpenPublicHero')?.addEventListener('click', () => openPublicStore('products'));
      root.querySelectorAll('[data-subtab]').forEach(b => b.addEventListener('click', () => navigate('lojinha', b.dataset.subtab)));
      root.querySelectorAll('[data-toggle-pub]').forEach(chk => chk.addEventListener('change', () => { const p = state.products.find(x => x.id === chk.dataset.togglePub); if (p) { p.published = chk.checked; persist(); toast(`${p.name}: ${p.published ? 'publicado' : 'oculto'}`); ctx.rerender(); } }));

      const openProdModal = (isKit = false, existing = null) => {
        openModal(existing ? `Editar Produto — ${existing.name}` : (isKit ? 'Novo Kit / Combo' : 'Novo Produto'), `
          <form id="prodCrudForm">
            <div class="form-group"><label class="form-label">Nome</label><input class="input" name="name" required value="${esc(existing?.name || '')}" placeholder="Ex: Jaqueta College Metralha" /></div>
            <div class="grid-3">
              <div class="form-group"><label class="form-label">Preço Base (R$)</label><input class="input" type="number" step="0.01" name="price" required value="${existing ? existing.price : (isKit ? '129.90' : '89.90')}" /></div>
              <div class="form-group"><label class="form-label">Preço Sócio (R$)</label><input class="input" type="number" step="0.01" name="socioPrice" value="${existing?.socioPrice ?? (isKit ? '109.90' : '74.90')}" /></div>
              <div class="form-group"><label class="form-label">Estoque</label><input class="input" type="number" name="stock" required value="${existing?.stock ?? 30}" /></div>
            </div>
            <div class="grid-2">
              <div class="form-group"><label class="form-label">Categoria</label><input class="input" name="category" value="${esc(existing?.category || (isKit ? 'Kit' : 'Vestuário'))}" required /></div>
              <div class="form-group"><label class="form-label">Opções / Tamanhos (vírgula)</label><input class="input" name="options" value="${esc((existing?.options || ['P', 'M', 'G', 'GG']).join(', '))}" /></div>
            </div>
            <div class="form-group"><label class="form-label">URL da Foto do Produto (opcional)</label><input class="input" name="img" value="${esc(existing?.img || '')}" placeholder="https://..." /></div>
            <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button type="submit" class="btn btn-primary">${existing ? 'Salvar Alterações' : 'Criar'}</button></div>
          </form>
        `, (mRoot) => {
          mRoot.querySelector('#prodCrudForm').addEventListener('submit', e => {
            e.preventDefault(); const fd = new FormData(e.target);
            const payload = {
              name: fd.get('name'), price: parseFloat(fd.get('price')), socioPrice: parseFloat(fd.get('socioPrice')) || null,
              stock: parseInt(fd.get('stock'), 10), category: fd.get('category'), img: String(fd.get('img') || '').trim(),
              options: String(fd.get('options')).split(',').map(s => s.trim()).filter(Boolean)
            };
            if (existing) Object.assign(existing, payload);
            else state.products.unshift({ id: 'p-' + Date.now(), emoji: isKit ? '🎁' : '🦁', published: true, promo: false, isKit, colors: ['Azul escuro'], ...payload });
            persist(); closeModal(); toast(existing ? 'Produto atualizado!' : 'Produto cadastrado!'); ctx.rerender();
          });
        });
      };

      root.querySelector('#btnNewProduct')?.addEventListener('click', () => openProdModal(false, null));
      root.querySelector('#btnNewKit')?.addEventListener('click', () => openProdModal(true, null));
      root.querySelectorAll('[data-edit-prod]').forEach(b => b.addEventListener('click', () => { const p = state.products.find(x => x.id === b.dataset.editProd); if (p) openProdModal(p.isKit, p); }));
      root.querySelectorAll('[data-del-prod]').forEach(b => b.addEventListener('click', () => {
        const p = state.products.find(x => x.id === b.dataset.delProd);
        if (!p) return;
        state.products = state.products.filter(x => x.id !== p.id);
        persist(); toast(`Produto "${p.name}" apagado.`); ctx.rerender();
      }));

      root.querySelector('#btnPromoModal')?.addEventListener('click', () => { openModal('Criar Promoção', `<form id="promoForm"><div class="form-group"><label class="form-label">Produto</label><select class="select" name="pid">${state.products.map(p => `<option value="${p.id}">${esc(p.name)} (${fmtBRL(p.price)})</option>`).join('')}</select></div><div class="grid-2"><div class="form-group"><label class="form-label">Desconto (%)</label><input class="input" type="number" name="pct" min="5" max="80" value="20" required /></div><div class="form-group"><label class="form-label">Válida até</label><input class="input" type="date" name="until" value="2026-12-31" /></div></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button type="submit" class="btn btn-primary">Aplicar</button></div></form>`, (mRoot) => { mRoot.querySelector('#promoForm').addEventListener('submit', e => { e.preventDefault(); const fd = new FormData(e.target); const p = state.products.find(x => x.id === fd.get('pid')); const pct = Number(fd.get('pct')); if (p) { p.oldPrice = p.oldPrice || p.price; p.price = Number((p.oldPrice * (1 - pct / 100)).toFixed(2)); p.promo = true; persist(); closeModal(); toast(`Promoção aplicada em ${p.name}!`); ctx.rerender(); } }); }); });

      const openCouponsModal = () => {
        openModal('Cupons de Desconto (Criar / Editar / Apagar)', `
          <div class="stack-16">
            ${state.coupons.map(c => `<div class="product-item" style="justify-content:space-between;"><div><strong>${esc(c.code)}</strong><div class="text-dim" style="font-size:12px;">${c.discountPct}% OFF • ${c.uses} usos</div></div><div style="display:flex;gap:6px;"><button class="btn btn-secondary btn-xs" data-toggle-coup="${c.id}">${c.active ? 'Ativo' : 'Pausado'}</button><button class="btn btn-danger btn-xs" data-del-coup="${c.id}">Apagar</button></div></div>`).join('')}
            <form id="couponForm" class="stack-16" style="padding-top:12px;border-top:1px solid var(--border-subtle);">
              <div class="grid-2"><div class="form-group"><label class="form-label">Novo Código</label><input class="input" name="code" placeholder="EX: INTERMED20" required style="text-transform:uppercase;" /></div><div class="form-group"><label class="form-label">Desconto (%)</label><input class="input" type="number" name="pct" value="15" required /></div></div>
              <button class="btn btn-primary" type="submit">+ Criar Cupom</button>
            </form>
          </div>
        `, (mRoot) => {
          mRoot.querySelectorAll('[data-toggle-coup]').forEach(b => b.addEventListener('click', () => { const c = state.coupons.find(x => x.id === b.dataset.toggleCoup); if (c) { c.active = !c.active; persist(); openCouponsModal(); ctx.rerender(); } }));
          mRoot.querySelectorAll('[data-del-coup]').forEach(b => b.addEventListener('click', () => { state.coupons = state.coupons.filter(x => x.id !== b.dataset.delCoup); persist(); toast('Cupom apagado.'); openCouponsModal(); ctx.rerender(); }));
          mRoot.querySelector('#couponForm').addEventListener('submit', e => { e.preventDefault(); const fd = new FormData(e.target); state.coupons.push({ id: 'c-' + Date.now(), code: String(fd.get('code')).toUpperCase(), discountPct: Number(fd.get('pct')), uses: 0, unlimited: true, onePerPerson: false, active: true }); persist(); toast('Cupom criado!'); openCouponsModal(); ctx.rerender(); });
        });
      };
      root.querySelector('#btnCoupons')?.addEventListener('click', openCouponsModal);

      root.querySelector('#openExportReportModal')?.addEventListener('click', () => { let mode = 'geral'; const renderExport = () => { const approved = state.orders.filter(o => o.status === 'Aprovado'); const geralTxt = `Pedidos Confirmados — Atlética Metralha\n\n` + approved.map(o => `Comprador: ${o.buyer}\nItens: ${o.items}\nValor: ${fmtBRL(o.total)} (${o.payment})\n`).join('\n'); const prodCounts = {}; approved.forEach(o => (o.lineItems || []).forEach(li => { prodCounts[li.name] = (prodCounts[li.name] || 0) + li.qty; })); const prodTxt = `Relatório de Produção — Atlética Metralha\n\n` + Object.entries(prodCounts).map(([k, v]) => `- ${k}: ${v} un`).join('\n'); const txt = mode === 'geral' ? geralTxt : prodTxt; openModal('Exportar Relatórios', `<div style="display:flex;gap:8px;margin-bottom:14px;"><button class="btn btn-sm ${mode === 'geral' ? 'btn-primary' : 'btn-secondary'}" id="repTabGeral">Geral (Vendas)</button><button class="btn btn-sm ${mode === 'producao' ? 'btn-primary' : 'btn-secondary'}" id="repTabProd">Produção (Fornecedor)</button></div><pre style="background:var(--bg-input);padding:14px;border-radius:10px;font-size:12px;max-height:240px;overflow:auto;white-space:pre-wrap;border:1px solid var(--border-subtle);">${esc(txt)}</pre><div class="modal-footer"><button class="btn btn-secondary btn-sm" id="repCopyTxt">Copiar Texto</button><button class="btn btn-primary btn-sm" id="repExportCsv">Exportar CSV</button></div>`, (mRoot) => { mRoot.querySelector('#repTabGeral').addEventListener('click', () => { mode = 'geral'; renderExport(); }); mRoot.querySelector('#repTabProd').addEventListener('click', () => { mode = 'producao'; renderExport(); }); mRoot.querySelector('#repCopyTxt').addEventListener('click', () => { navigator.clipboard?.writeText(txt).catch(() => {}); toast('Texto copiado!'); }); mRoot.querySelector('#repExportCsv').addEventListener('click', () => { if (mode === 'geral') downloadCsv('pedidos-metralha.csv', ['ID,Comprador,Itens,Pagamento,Valor,Status', ...state.orders.map(o => `${o.id},"${o.buyer}","${o.items}",${o.payment},${o.total.toFixed(2)},${o.status}`)]); else downloadCsv('producao-fornecedor-metralha.csv', ['Item,Quantidade', ...Object.entries(prodCounts).map(([k, v]) => `"${k}",${v}`)]); toast('CSV exportado!'); }); }, true); }; renderExport(); });
      root.querySelectorAll('[data-pmode]').forEach(b => b.addEventListener('click', () => { pickupMode = b.dataset.pmode; ctx.rerender(); }));
      root.querySelectorAll('[data-pfilter]').forEach(b => b.addEventListener('click', () => { pickupFilter = b.dataset.pfilter; ctx.rerender(); }));
      root.querySelectorAll('[data-pickup-check]').forEach(chk => chk.addEventListener('change', () => { const [oid, idx] = chk.dataset.pickupCheck.split(':'); const o = state.orders.find(x => x.id === oid); if (o && o.lineItems?.[idx]) { o.lineItems[idx].pickedUp = chk.checked; persist(); toast('Retirada atualizada!'); ctx.rerender(); } }));
      root.querySelectorAll('[data-pickup-other]').forEach(chk => chk.addEventListener('change', () => { const o = state.orders.find(x => x.id === chk.dataset.pickupOther); if (o) { o.pickedUpByOther = chk.checked; persist(); ctx.rerender(); } }));
      root.querySelectorAll('[data-pickup-other-name]').forEach(inp => inp.addEventListener('change', () => { const o = state.orders.find(x => x.id === inp.dataset.pickupOtherName); if (o) { o.otherPersonName = inp.value.trim(); persist(); toast('Nome de quem retirou salvo!'); } }));
      root.querySelectorAll('[data-opt-stock]').forEach(b => b.addEventListener('click', () => {
        const [pid, opt, deltaStr] = b.dataset.optStock.split('::');
        const p = state.products.find(x => x.id === pid);
        if (!p) return;
        const map = getOptionStock(p);
        map[opt] = Math.max(0, (map[opt] || 0) + Number(deltaStr));
        p.stockByOption = map;
        p.stock = Object.values(map).reduce((s, v) => s + v, 0);
        persist(); toast(`${p.name} (${opt}): ${map[opt]} un`); ctx.rerender();
      }));
      root.querySelector('#pdvSearchInput')?.addEventListener('input', e => { pdvSearch = e.target.value; ctx.rerender(); });
      root.querySelectorAll('[data-pdv-add]').forEach(btn => btn.addEventListener('click', () => { pdvCart[btn.dataset.pdvAdd] = (pdvCart[btn.dataset.pdvAdd] || 0) + 1; ctx.rerender(); }));
      root.querySelectorAll('[data-pdv-dec]').forEach(btn => btn.addEventListener('click', () => { pdvCart[btn.dataset.pdvDec] = Math.max(0, (pdvCart[btn.dataset.pdvDec] || 0) - 1); ctx.rerender(); }));
      root.querySelector('#pdvForm')?.addEventListener('submit', e => { e.preventDefault(); const fd = new FormData(e.target); const entries = Object.entries(pdvCart).filter(([, q]) => q > 0); if (!entries.length) return; let total = 0; const labels = []; const lineItems = []; entries.forEach(([id, q]) => { const p = state.products.find(x => x.id === id); if (p) { total += p.price * q; p.stock = Math.max(0, p.stock - q); labels.push(`${q}x ${p.name}`); lineItems.push({ name: p.name, qty: q, pickedUp: true }); } delete pdvCart[id]; }); const buyer = fd.get('buyer'), payment = fd.get('payment'); state.orders.unshift({ id: 'ord-' + Math.floor(200 + Math.random() * 799), buyer, whatsapp: fd.get('whatsapp') || '—', items: labels.join(', '), lineItems, pickedUpByOther: false, otherPersonName: '', total, payment, status: 'Aprovado', date: '16/12/2026 Agora' }); if (state.accounts[0]) state.accounts[0].balance += total; state.transactions.unshift({ id: 'tx-' + Date.now(), date: '16/12/2026', desc: `PDV Lojinha — ${buyer}`, account: state.accounts[0]?.name || 'Mercado Pago', category: 'Vendas Lojinha', type: 'Receita', amount: total }); persist(); openModal('Cobrança Confirmada (Pix / PDV)', `<div style="text-align:center;padding:10px 0;"><div class="kpi-value tabular text-success">${fmtBRL(total)}</div><p class="text-muted" style="margin-top:6px;">Venda registrada para <strong>${esc(buyer)}</strong> via ${esc(payment)}.</p></div><div class="modal-footer"><button class="btn btn-primary" data-close-modal>Concluir</button></div>`); ctx.rerender(); });

      root.querySelectorAll('[data-order-filter]').forEach(btn => btn.addEventListener('click', () => { orderFilter = btn.dataset.orderFilter; ctx.rerender(); }));
      root.querySelectorAll('[data-order-approve]').forEach(btn => btn.addEventListener('click', () => { const o = state.orders.find(x => x.id === btn.dataset.orderApprove); if (o) { o.status = 'Aprovado'; if (state.accounts[0]) state.accounts[0].balance += o.total; persist(); toast('Pedido aprovado!'); ctx.rerender(); } }));
      root.querySelectorAll('[data-del-order]').forEach(btn => btn.addEventListener('click', () => { state.orders = state.orders.filter(x => x.id !== btn.dataset.delOrder); persist(); toast('Pedido apagado.'); ctx.rerender(); }));
      root.querySelectorAll('[data-order-view]').forEach(btn => btn.addEventListener('click', () => {
        const o = state.orders.find(x => x.id === btn.dataset.orderView); if (!o) return;
        openModal(`Pedido — ${o.id}`, `
          <form id="editOrderForm" class="stack-16">
            <div class="grid-2"><div class="form-group" style="margin:0;"><label class="form-label">Comprador</label><input class="input" name="buyer" value="${esc(o.buyer)}" required /></div><div class="form-group" style="margin:0;"><label class="form-label">WhatsApp</label><input class="input" name="whatsapp" value="${esc(o.whatsapp)}" /></div></div>
            <div class="grid-2"><div class="form-group" style="margin:0;"><label class="form-label">Status</label><select class="select" name="status">${['Pendente', 'Aprovado', 'Rejeitado'].map(s => `<option ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div><div class="form-group" style="margin:0;"><label class="form-label">Valor (R$)</label><input class="input" type="number" step="0.01" name="total" value="${o.total}" required /></div></div>
            <div class="card" style="background:var(--bg-elevated);padding:12px;"><div class="text-dim" style="font-size:11.5px;margin-bottom:6px;">ITENS</div>${(o.lineItems || [{ name: o.items, qty: 1, pickedUp: false }]).map(li => `<div style="display:flex;justify-content:space-between;font-size:13px;padding:3px 0;"><span>${li.qty}x ${esc(li.name)}</span><span class="badge ${li.pickedUp ? 'badge-success' : 'badge-neutral'}">${li.pickedUp ? 'Retirado' : 'A retirar'}</span></div>`).join('')}</div>
            <div class="modal-footer"><button type="button" class="btn btn-secondary btn-sm" data-close-modal>Fechar</button><button type="submit" class="btn btn-primary btn-sm">Salvar Alterações</button></div>
          </form>
        `, (mRoot) => {
          mRoot.querySelector('#editOrderForm').addEventListener('submit', e => {
            e.preventDefault(); const fd = new FormData(e.target);
            o.buyer = fd.get('buyer'); o.whatsapp = fd.get('whatsapp'); o.status = fd.get('status'); o.total = parseFloat(fd.get('total'));
            persist(); closeModal(); toast('Pedido atualizado!'); ctx.rerender();
          });
        });
      }));

      const openFormModal = (existing = null) => {
        openModal(existing ? 'Editar Formulário' : 'Novo Formulário', `
          <form id="crudFrm">
            <div class="form-group"><label class="form-label">Título</label><input class="input" name="title" required value="${esc(existing?.title || '')}" /></div>
            <div class="form-group"><label class="form-label">Descrição</label><textarea class="textarea" name="description" required>${esc(existing?.description || '')}</textarea></div>
            <div class="form-group"><label class="form-label">Perguntas (uma por linha)</label><textarea class="textarea" name="fields" required>${esc(existing ? existing.fields.map(f => f.label).join('\n') : 'Semestre / Turma\nModalidade de interesse')}</textarea></div>
            <div style="display:flex;justify-content:space-between;align-items:center;"><span style="font-size:13px;">Formulário ativo na loja</span><label class="switch"><input type="checkbox" name="active" ${existing?.active !== false ? 'checked' : ''} /><span class="switch-track"></span></label></div>
            <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button type="submit" class="btn btn-primary">${existing ? 'Salvar' : 'Criar'}</button></div>
          </form>
        `, (mRoot) => {
          mRoot.querySelector('#crudFrm').addEventListener('submit', e => {
            e.preventDefault(); const fd = new FormData(e.target);
            const lines = String(fd.get('fields')).split('\n').map(s => s.trim()).filter(Boolean);
            const payload = { title: fd.get('title'), description: fd.get('description'), active: fd.get('active') === 'on', fields: lines.map((l, i) => ({ id: 'f-' + i, label: l, type: 'Texto curto', required: true })) };
            if (existing) Object.assign(existing, payload);
            else state.forms.unshift({ id: 'frm-' + Date.now(), responsesCount: 0, ...payload });
            persist(); closeModal(); toast(existing ? 'Formulário atualizado!' : 'Formulário criado!'); ctx.rerender();
          });
        });
      };
      root.querySelector('#btnNewForm')?.addEventListener('click', () => openFormModal(null));
      root.querySelectorAll('[data-edit-form]').forEach(b => b.addEventListener('click', () => { const f = state.forms.find(x => x.id === b.dataset.editForm); if (f) openFormModal(f); }));
      root.querySelectorAll('[data-del-form]').forEach(b => b.addEventListener('click', () => { state.forms = state.forms.filter(x => x.id !== b.dataset.delForm); persist(); toast('Formulário apagado.'); ctx.rerender(); }));
      root.querySelectorAll('[data-copy-form]').forEach(b => b.addEventListener('click', () => { toast('Link público do formulário copiado!'); }));
      root.querySelectorAll('[data-view-form-res]').forEach(b => b.addEventListener('click', () => {
        const f = state.forms.find(x => x.id === b.dataset.viewFormRes); if (!f) return;
        if (!Array.isArray(f.responses) || !f.responses.length) {
          f.responses = [
            { id: 'r1', date: '16/12/2026 14:20', answers: Object.fromEntries(f.fields.map((fld, i) => [fld.label, i === 0 ? 'Turma 79 • 2º Semestre' : i === 1 ? 'Diretoria de Eventos / Bateria' : 'Quero ajudar a Metralha no Intermed!'])) },
            { id: 'r2', date: '15/12/2026 19:05', answers: Object.fromEntries(f.fields.map((fld, i) => [fld.label, i === 0 ? 'Turma 77 • 6º Semestre' : i === 1 ? 'Produtos / Lojinha' : 'Tenho experiência com vendas e design.'])) }
          ];
          persist();
        }
        const drawResponses = () => {
          openModal(`Respostas — ${f.title} (${f.responses.length})`, `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:8px;">
              <span class="text-dim" style="font-size:12.5px;">Total registrado: <strong>${f.responses.length}</strong> resposta(s)</span>
              <button class="btn btn-secondary btn-xs" id="btnExportFormCsv">Exportar CSV</button>
            </div>
            <div class="stack-16" style="gap:10px;">
              ${f.responses.length === 0 ? '<p class="text-dim">Nenhuma resposta ainda.</p>' : f.responses.map(r => `
                <div class="card" style="background:var(--bg-elevated);padding:12px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                    <span class="badge badge-neutral">${esc(r.date)}</span>
                    <button class="btn btn-danger btn-xs" data-del-fres="${r.id}">Apagar</button>
                  </div>
                  ${Object.entries(r.answers || {}).map(([k, v]) => `<div style="font-size:12.5px;margin-bottom:4px;"><span class="text-dim">${esc(k)}:</span> <strong>${esc(v)}</strong></div>`).join('')}
                </div>
              `).join('')}
            </div>
            <div class="modal-footer"><button class="btn btn-primary btn-sm" data-close-modal>Fechar</button></div>
          `, (mRoot) => {
            mRoot.querySelector('#btnExportFormCsv')?.addEventListener('click', () => {
              const cols = f.fields.map(x => x.label);
              downloadCsv(`respostas-${f.id}.csv`, ['Data,' + cols.map(c => `"${c}"`).join(','), ...f.responses.map(r => `"${r.date}",` + cols.map(c => `"${(r.answers?.[c] || '').replace(/"/g, "'")}"`).join(','))]);
              toast('Respostas exportadas em CSV!');
            });
            mRoot.querySelectorAll('[data-del-fres]').forEach(db => db.addEventListener('click', () => {
              f.responses = f.responses.filter(x => x.id !== db.dataset.delFres);
              f.responsesCount = f.responses.length;
              persist(); toast('Resposta apagada.'); drawResponses(); ctx.rerender();
            }));
          }, true);
        };
        drawResponses();
      }));
      root.querySelectorAll('[data-test-form]').forEach(b => b.addEventListener('click', () => { const f = state.forms.find(x => x.id === b.dataset.testForm); if (!f) return; openModal(f.title, `<form id="fillFrm"><p class="text-muted" style="font-size:13px;margin-bottom:14px;">${esc(f.description)}</p>${f.fields.map((fld, idx) => `<div class="form-group"><label class="form-label">${esc(fld.label)} ${fld.required ? '*' : ''}</label>${fld.type === 'Texto longo' ? `<textarea class="textarea" name="q${idx}" ${fld.required ? 'required' : ''}></textarea>` : `<input class="input" name="q${idx}" ${fld.required ? 'required' : ''} />`}</div>`).join('')}<div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button type="submit" class="btn btn-primary">Enviar</button></div></form>`, (mRoot) => { mRoot.querySelector('#fillFrm').addEventListener('submit', e => { e.preventDefault(); const fd = new FormData(e.target); f.responses = f.responses || []; f.responses.unshift({ id: 'r-' + Date.now(), date: 'Agora', answers: Object.fromEntries(f.fields.map((fld, idx) => [fld.label, fd.get('q' + idx) || '—'])) }); f.responsesCount = f.responses.length; persist(); closeModal(); toast('Resposta registrada!'); ctx.rerender(); }); }); }));

      root.querySelectorAll('[data-pick-color]').forEach(btn => btn.addEventListener('click', () => { state.storeConfig.primaryColor = btn.dataset.pickColor; document.documentElement.style.setProperty('--accent', btn.dataset.pickColor); persist(); toast('Cor principal atualizada!'); ctx.rerender(); }));
      root.querySelector('#saveStoreConfig')?.addEventListener('click', () => { state.storeConfig.tagline = root.querySelector('#storeTaglineInput').value; persist(); toast('Personalização salva!'); ctx.rerender(); });
      root.querySelector('#openFullStoreBtn')?.addEventListener('click', () => openPublicStore('products'));

      const openLinkModal = (existing = null) => {
        openModal(existing ? 'Editar Link Público' : 'Adicionar Link Público', `<form id="linkForm"><div class="form-group"><label class="form-label">Título</label><input class="input" name="title" required value="${esc(existing?.title || '')}" /></div><div class="form-group"><label class="form-label">URL</label><input class="input" name="url" required value="${esc(existing?.url || '')}" placeholder="https://..." /></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button type="submit" class="btn btn-primary">${existing ? 'Salvar' : 'Adicionar'}</button></div></form>`, (mRoot) => {
          mRoot.querySelector('#linkForm').addEventListener('submit', e => { e.preventDefault(); const fd = new FormData(e.target); if (existing) { existing.title = fd.get('title'); existing.url = fd.get('url'); } else state.storeConfig.publicLinks.push({ id: 'l-' + Date.now(), title: fd.get('title'), url: fd.get('url') }); persist(); closeModal(); toast(existing ? 'Link atualizado!' : 'Link adicionado!'); ctx.rerender(); });
        });
      };
      root.querySelector('#addPublicLinkBtn')?.addEventListener('click', () => openLinkModal(null));
      root.querySelectorAll('[data-edit-link]').forEach(b => b.addEventListener('click', () => { const l = state.storeConfig.publicLinks.find(x => x.id === b.dataset.editLink); if (l) openLinkModal(l); }));
      root.querySelectorAll('[data-del-link]').forEach(btn => btn.addEventListener('click', () => { state.storeConfig.publicLinks = state.storeConfig.publicLinks.filter(l => l.id !== btn.dataset.delLink); persist(); toast('Link apagado.'); ctx.rerender(); }));
      root.querySelector('#storeOnlineSwitch')?.addEventListener('change', e => { state.storeConfig.isOnline = e.target.checked; persist(); toast(e.target.checked ? 'Loja pública no ar!' : 'Loja pública pausada.'); });
      root.querySelector('#storeSettingsForm')?.addEventListener('submit', e => { e.preventDefault(); const fd = new FormData(e.target); state.storeConfig.sellerEmail = fd.get('sellerEmail'); state.storeConfig.sellerPhone = fd.get('sellerPhone'); state.storeConfig.slug = fd.get('slug'); state.storeConfig.pickupInstructions = fd.get('pickupInstructions'); state.storeConfig.receivingAccountId = fd.get('receivingAccountId'); state.storeConfig.autoPix = fd.get('autoPix') === 'on'; state.storeConfig.acceptCard = fd.get('acceptCard') === 'on'; persist(); toast('Configurações da lojinha salvas!'); });
    }
  };
}
