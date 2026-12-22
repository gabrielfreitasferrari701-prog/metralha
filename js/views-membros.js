import {renderMemberOps} from './views-operacao.js';
import { fmtBRL, esc, renderQrSvg } from './store.js';
import { uid, todayIso, fmtDate, badge, statusBadge, kpi, filterChips, emptyState, avatar, waLink, openDrawer, closeDrawer, confirmDialog, compressImage, downloadCsvRows, printDocument, copyText, bindDragSort, toggle, onlyDigits } from './ui.js';
import { memberStatus, memberRoles, isBoard, activateMembership, membershipPlanIssue, logMember, planEndDate, planLabel, planPrice, isExemptPlan, MEMBER_KINDS, KIND_MONTHS, membershipKind, perksList, MODULES, BASE_ROLES, newCardCode, findMemberByCard, postTx, currentMember, addMonths, daysBetween } from './members-core.js';

const TABS = [['lista', 'Membros'], ['pedidos', 'Pedidos de associação'], ['planos', 'Planos'], ['parceiros', 'Parceiros'], ['carteirinha', 'Carteirinha'], ['operacao','Segmentos e importação'], ['cargos', 'Cargos e permissões']];
let q = '', filter = 'todos', sortBy = 'name', reqFilter = 'Pendente';

export function renderMembros(ctx) {
  const { state, navigate } = ctx;
  const subtab = ctx.subtab === 'assinaturas' ? 'pedidos' : ctx.subtab === 'permissoes' ? 'cargos' : (ctx.subtab || 'lista');
  const views = { lista: viewList, pedidos: viewRequests, planos: viewPlans, parceiros: viewPartners, carteirinha: viewCard, cargos: viewRoles, operacao: renderMemberOps };
  const v = (views[subtab] || viewList)(ctx);
  const pend = state.members.filter(m => m.status === 'Pendente').length;
  const active = state.members.filter(m => memberStatus(m) === 'Ativo').length;
  return {
    html: `<div class="page-hero"><div><h1>Membros & Sócios</h1><p>${state.members.length} pessoas • ${active} sócios ativos • ${pend} pedido(s) para analisar</p></div><div class="hero-actions"><a class="btn btn-white" href="/?aba=associado" target="_blank" rel="noopener">Ver página de sócios ↗</a></div></div>
    <div class="subtabs" style="overflow-x:auto;">${TABS.map(([id, l]) => `<button class="subtab-btn ${subtab === id ? 'active' : ''}" data-subtab="${id}">${l}${id === 'pedidos' && pend ? ` (${pend})` : ''}</button>`).join('')}</div>${v.html}`,
    bind(root) { root.querySelectorAll('[data-subtab]').forEach(b => b.addEventListener('click', () => navigate('membros', b.dataset.subtab))); v.bind?.(root); }
  };
}

const fmtD = (isoDay) => isoDay ? fmtDate(isoDay) : '—';
const planOf = (state, m) => state.plans.find(p => p.id === m.planId) || state.plans.find(p => p.name === m.plan) || null;
const roleOptions = (state) => ['Membro', ...Object.keys(state.rolePerms || {})];

/* ---------------- Lista de membros ---------------- */
function viewList(ctx) {
  const { state, persist, toast, rerender } = ctx;
  const today = todayIso();
  const st = (m) => memberStatus(m, today);
  const counts = {
    todos: state.members.filter(m => m.status !== 'Recusado').length,
    ativos: state.members.filter(m => st(m) === 'Ativo').length,
    vencendo: state.members.filter(m => st(m) === 'Ativo' && m.validUntil && daysBetween(today, m.validUntil) <= 30).length,
    vencidos: state.members.filter(m => st(m) === 'Vencido').length,
    nao: state.members.filter(m => st(m) === 'Não sócio' || st(m) === 'Revogado').length,
    diretoria: state.members.filter(isBoard).length
  };
  const ql = q.toLowerCase().trim();
  let list = state.members.filter(m => m.status !== 'Recusado' && m.status !== 'Pendente' || filter === 'todos' && m.status === 'Pendente');
  list = list.filter(m => {
    const s = st(m);
    if (filter === 'ativos' && s !== 'Ativo') return false;
    if (filter === 'vencendo' && !(s === 'Ativo' && m.validUntil && daysBetween(today, m.validUntil) <= 30)) return false;
    if (filter === 'vencidos' && s !== 'Vencido') return false;
    if (filter === 'nao' && !(s === 'Não sócio' || s === 'Revogado')) return false;
    if (filter === 'diretoria' && !isBoard(m)) return false;
    if (!ql) return true;
    return [m.name, m.email, m.phone, m.turma, m.cardCode, m.plan, ...memberRoles(m)].some(x => String(x || '').toLowerCase().includes(ql)) || (onlyDigits(ql) && onlyDigits(m.phone).includes(onlyDigits(ql)));
  });
  const sorters = { name: (a, b) => a.name.localeCompare(b.name), valid: (a, b) => (a.validUntil || '9').localeCompare(b.validUntil || '9'), recent: (a, b) => (b.since || '').localeCompare(a.since || '') };
  list.sort(sorters[sortBy] || sorters.name);

  const row = (m) => {
    const s = st(m); const days = m.validUntil ? daysBetween(today, m.validUntil) : null;
    return `<tr data-open-member="${m.id}" style="cursor:pointer;">
      <td data-label="Membro"><div style="display:flex;gap:10px;align-items:center;">${avatar(m.name, m.photo)}<div><strong>${esc(m.name)}</strong>${m.isAdmin ? ' ' + badge('Admin', 'accent') : ''}<div class="text-dim" style="font-size:11.5px;">${esc(m.email || '—')} • ${esc(m.phone || '—')}${m.turma ? ` • ${esc(m.turma)}` : ''}</div></div></div></td>
      <td data-label="Cargos"><div style="display:flex;gap:4px;flex-wrap:wrap;">${memberRoles(m).map(r => badge(r, r === 'Membro' ? 'neutral' : 'accent')).join('')}</div></td>
      <td data-label="Plano">${m.socio ? esc(m.plan || '—') : '<span class="text-dim">—</span>'}</td>
      <td data-label="Validade">${m.validUntil ? `${fmtD(m.validUntil)}${s === 'Ativo' && days !== null && days <= 30 ? `<div class="text-warning" style="font-size:11px;">vence em ${days} dia(s)</div>` : ''}` : '—'}</td>
      <td data-label="Status">${statusBadge(s)}</td>
      <td data-label="Ações"><div class="pill-btns">${m.phone ? `<a class="btn btn-ghost btn-xs" href="${waLink(m.phone, `Olá, ${m.name.split(' ')[0]}!`)}" target="_blank" rel="noopener" data-stop>WhatsApp</a>` : ''}<button class="btn btn-secondary btn-xs" data-open-member="${m.id}">Detalhes</button></div></td></tr>`;
  };

  return {
    html: `<div class="grid-4" style="margin-bottom:16px;">${kpi('Sócios ativos', counts.ativos, `${state.members.filter(m => m.socio).length} com plano`, 'success')}${kpi('Vencem em 30 dias', counts.vencendo, 'lembre de renovar', 'warning')}${kpi('Vencidos', counts.vencidos, 'sem desconto até renovar', 'danger')}${kpi('Diretoria', counts.diretoria, 'membros com cargo')}</div>
    <div class="card">
      <div class="card-header" style="flex-wrap:wrap;gap:10px;">
        <input class="input" id="mSearch" placeholder="Buscar por nome, e-mail, WhatsApp, turma, cargo ou código da carteirinha" value="${esc(q)}" style="max-width:420px;flex:1;"/>
        <div style="display:flex;gap:8px;flex-wrap:wrap;"><select class="select" id="mSort" style="width:auto;"><option value="name" ${sortBy === 'name' ? 'selected' : ''}>Ordenar: nome</option><option value="valid" ${sortBy === 'valid' ? 'selected' : ''}>Ordenar: validade</option><option value="recent" ${sortBy === 'recent' ? 'selected' : ''}>Ordenar: mais recentes</option></select><button class="btn btn-secondary btn-sm" id="mExport">Exportar CSV</button><button class="btn btn-secondary btn-sm" id="mRemind" ${counts.vencendo + counts.vencidos ? '' : 'disabled'}>Lembrar renovação (${counts.vencendo + counts.vencidos})</button><button class="btn btn-primary btn-sm" id="mAdd">+ Adicionar membro</button></div>
      </div>
      ${filterChips([{ id: 'todos', label: 'Todos', count: counts.todos }, { id: 'ativos', label: 'Sócios ativos', count: counts.ativos }, { id: 'vencendo', label: 'Vencendo', count: counts.vencendo }, { id: 'vencidos', label: 'Vencidos', count: counts.vencidos }, { id: 'nao', label: 'Não sócios', count: counts.nao }, { id: 'diretoria', label: 'Diretoria', count: counts.diretoria }], filter, 'data-mf')}
      ${list.length ? `<div class="table-wrap"><table class="data-table fin-receivable-table member-table"><thead><tr><th>Membro</th><th>Cargos</th><th>Plano</th><th>Validade</th><th>Status</th><th></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>` : emptyState('👥', 'Ninguém encontrado', 'Mude o filtro ou a busca.')}
    </div>`,
    bind(root) {
      const s = root.querySelector('#mSearch');
      s?.addEventListener('input', () => { q = s.value; rerender(); const n = document.getElementById('mSearch'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } });
      root.querySelector('#mSort')?.addEventListener('change', (e) => { sortBy = e.target.value; rerender(); });
      root.querySelectorAll('[data-mf]').forEach(b => b.addEventListener('click', () => { filter = b.dataset.mf; rerender(); }));
      root.querySelectorAll('[data-stop]').forEach(a => a.addEventListener('click', e => e.stopPropagation()));
      root.querySelectorAll('[data-open-member]').forEach(el => el.addEventListener('click', (e) => { e.stopPropagation(); openMemberDrawer(ctx, el.dataset.openMember); }));
      root.querySelector('#mAdd')?.addEventListener('click', () => memberForm(ctx, null));
      root.querySelector('#mExport')?.addEventListener('click', () => {
        downloadCsvRows('membros-metralha.csv', ['Nome', 'E-mail', 'WhatsApp', 'Turma', 'Cargos', 'Plano', 'Status', 'Sócio desde', 'Válido até', 'Carteirinha'], list.map(m => [m.name, m.email, m.phone, m.turma, memberRoles(m).join(', '), m.socio ? m.plan : '', memberStatus(m), m.since ? fmtDate(m.since) : '', m.validUntil ? fmtDate(m.validUntil) : '', m.cardCode || '']));
        
      });
      root.querySelector('#mRemind')?.addEventListener('click', () => {
        const targets = state.members.filter(m => (memberStatus(m) === 'Vencido' || (memberStatus(m) === 'Ativo' && m.validUntil && daysBetween(today, m.validUntil) <= 30)) && m.phone);
        ctx.openModal('Lembrar renovação', `<p class="text-muted" style="margin-bottom:12px;">Clique em cada nome para abrir o WhatsApp com a mensagem pronta. O envio é feito por você.</p><div class="stack-16" style="gap:8px;">${targets.map(m => `<a class="product-item" style="justify-content:space-between;text-decoration:none;" target="_blank" rel="noopener" href="${waLink(m.phone, `Oi, ${m.name.split(' ')[0]}! Sua associação Metralha ${memberStatus(m) === 'Vencido' ? 'venceu' : 'vence'} em ${fmtDate(m.validUntil)}. Renove pelo site: ${location.origin}/?aba=associado 🦁`)}"><span><strong>${esc(m.name)}</strong> <span class="text-dim">${esc(m.phone)}</span></span>${statusBadge(memberStatus(m))}</a>`).join('') || '<p class="text-dim">Ninguém com WhatsApp cadastrado.</p>'}</div><div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Fechar</button></div>`);
      });
    }
  };
}

function memberForm(ctx, m) {
  const { state, openModal, closeModal, persist, toast, rerender } = ctx;
  const roles = memberRoles(m || {});
  openModal(m ? `Editar ${esc(m.name)}` : 'Adicionar membro', `<form id="memForm">
    <div class="form-group"><label class="form-label">Nome completo *</label><input class="input" name="name" value="${esc(m?.name || '')}" required/></div>
    <div class="grid-2"><div class="form-group"><label class="form-label">E-mail</label><input class="input" type="email" name="email" value="${esc(m?.email || '')}"/></div><div class="form-group"><label class="form-label">WhatsApp *</label><input class="input" name="phone" value="${esc(m?.phone || '')}" required placeholder="(65) 99999-9999"/></div></div>
    <div class="grid-3"><div class="form-group"><label class="form-label">Turma</label><input class="input" name="turma" value="${esc(m?.turma || '')}" placeholder="T79"/></div><div class="form-group"><label class="form-label">CPF</label><input class="input" name="cpf" value="${esc(m?.cpf || '')}" placeholder="opcional"/></div><div class="form-group"><label class="form-label">Nascimento</label><input class="input" type="date" name="birth" value="${esc(m?.birth || '')}"/></div></div>
    <div class="form-group"><label class="form-label">Cargos</label><div class="opt-list">${roleOptions(state).map(r => `<label class="opt-chip"><input type="checkbox" name="roles" value="${esc(r)}" ${roles.includes(r) || (!m && r === 'Membro') ? 'checked' : ''}/> ${esc(r)}</label>`).join('')}</div><div class="text-dim" style="font-size:11.5px;">Os cargos definem quais módulos do painel a pessoa vê (aba Cargos e permissões).</div></div>
    ${m ? '' : `<div class="grid-2"><div class="form-group"><label class="form-label">Plano de sócio</label><select class="select" name="planId"><option value="">Não é sócio</option>${state.plans.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Pagamento</label><select class="select" name="pay"><option value="">Não registrar no caixa</option>${state.accounts.map(a => `<option value="${a.id}">Recebido em ${esc(a.name)}</option>`).join('')}</select></div></div>`}
    <div class="form-group"><label class="form-label">Observações internas</label><textarea class="textarea" name="notes" rows="2">${esc(m?.notes || '')}</textarea></div>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">${m ? 'Salvar' : 'Adicionar'}</button></div></form>`, (r) => {
    r.querySelector('#memForm').addEventListener('submit', (e) => {
      e.preventDefault(); const fd = new FormData(e.target);
      const roles = fd.getAll('roles'); if (!roles.length) roles.push('Membro');
      const data = { name: String(fd.get('name')).trim(), email: String(fd.get('email') || '').trim().toLowerCase(), phone: String(fd.get('phone') || '').trim(), turma: String(fd.get('turma') || '').trim(), cpf: String(fd.get('cpf') || '').trim(), birth: fd.get('birth') || '', notes: String(fd.get('notes') || ''), roles, role: roles.find(x => x !== 'Membro') || 'Membro' };
      if (!data.name || state.members.some(x=>x!==m && ((data.email && String(x.email||'').toLowerCase()===data.email) || (data.cpf && onlyDigits(data.cpf)===onlyDigits(x.cpf)) || (onlyDigits(data.phone) && onlyDigits(data.phone)===onlyDigits(x.phone))))) return toast('Cadastro duplicado ou nome inválido.','error');
      if (m) { Object.assign(m, data); logMember(m, 'Dados editados', state.user.name); }
      else {
        const nm = { id: uid('m'), socio: false, plan: '—', planId: '', status: 'Não sócio', validUntil: '', since: '', history: [], isAdmin: false, ...data };
        const pl = state.plans.find(p => p.id === fd.get('planId'));
        if (pl) { const issue=membershipPlanIssue(state,nm,pl); if(issue) return toast(issue,'error'); activateMembership(state, nm, pl, { by: state.user.name }); if (fd.get('pay') && planPrice(pl) > 0) postTx(state, { desc: `Associação ${pl.name} — ${nm.name}`, category: 'Sócios', accountId: fd.get('pay'), amount: planPrice(pl), origin: 'socio:' + nm.id }); }
        logMember(nm, 'Cadastrado pela diretoria', state.user.name);
        state.members.unshift(nm);
      }
      if(persist()===false)return; closeModal(); toast(m ? 'Membro atualizado.' : 'Membro adicionado.'); rerender();
    });
  });
}

/* Painel lateral com tudo sobre a pessoa. */
export function openMemberDrawer(ctx, id) {
  const { state, persist, toast, rerender, openModal, closeModal } = ctx;
  const m = state.members.find(x => x.id === id); if (!m) return;
  const s = memberStatus(m); const pl = planOf(state, m);
  const email = String(m.email || '').toLowerCase(), phone = onlyDigits(m.phone);
  const shop = (state.orders || []).filter(o => (email && String(o.email || '').toLowerCase() === email) || (phone && onlyDigits(o.whatsapp || o.phone) === phone));
  const evOrders = (state.events || []).flatMap(ev => (ev.orders || []).filter(o => (email && String(o.email || '').toLowerCase() === email) || (phone && onlyDigits(o.whatsapp || o.phone) === phone)).map(o => ({ ...o, evName: ev.name })));
  const athlete = (state.athletes || []).find(a => (email && String(a.email || '').toLowerCase() === email) || (phone && onlyDigits(a.phone) === phone) || a.name === m.name);
  const teams = athlete ? (state.sports || []).filter(t => athlete.teamIds?.includes(t.id)).map(t => t.name) : [];
  const spent = shop.filter(o => o.status === 'Aprovado').reduce((a, o) => a + Number(o.total || 0), 0) + evOrders.filter(o => o.status === 'Aprovado' || o.status === 'Pago').reduce((a, o) => a + Number(o.total || 0), 0);
  const html = `<div class="drawer-head"><div style="display:flex;gap:12px;align-items:center;">${avatar(m.name, m.photo)}<div><h3 style="margin:0;">${esc(m.name)}</h3><div class="text-dim" style="font-size:12px;">${esc(m.email || '')}</div></div></div><button class="btn btn-ghost btn-sm" data-close-drawer>✕</button></div>
  <div class="drawer-body stack-16">
    <div style="display:flex;gap:6px;flex-wrap:wrap;">${statusBadge(s)}${memberRoles(m).map(r => badge(r, r === 'Membro' ? 'neutral' : 'accent')).join('')}${m.isAdmin ? badge('Administrador', 'accent') : ''}</div>
    <div class="card" style="background:var(--bg-elevated);padding:14px;"><div class="grid-2" style="gap:8px;font-size:12.5px;">
      <div><span class="text-dim">WhatsApp</span><div><strong>${esc(m.phone || '—')}</strong></div></div><div><span class="text-dim">Turma</span><div><strong>${esc(m.turma || '—')}</strong></div></div>
      <div><span class="text-dim">Plano</span><div><strong>${m.socio ? esc(m.plan) : 'Não sócio'}</strong></div></div><div><span class="text-dim">Válido até</span><div><strong>${fmtD(m.validUntil)}</strong></div></div>
      <div><span class="text-dim">Sócio desde</span><div><strong>${fmtD(m.since)}</strong></div></div><div><span class="text-dim">Total gasto</span><div><strong class="tabular">${fmtBRL(spent)}</strong></div></div>
      ${m.cpf ? `<div><span class="text-dim">CPF</span><div><strong>${esc(m.cpf)}</strong></div></div>` : ''}${teams.length ? `<div><span class="text-dim">Times</span><div><strong>${esc(teams.join(', '))}</strong></div></div>` : ''}
    </div>${m.notes ? `<div class="text-muted" style="font-size:12px;margin-top:8px;">📝 ${esc(m.notes)}</div>` : ''}</div>
    ${m.cardCode ? `<div class="card" style="padding:14px;display:flex;gap:14px;align-items:center;${m.cardRevoked ? 'opacity:.55;' : ''}"><div style="background:#fff;padding:6px;border-radius:8px;line-height:0;">${renderQrSvg(validationUrl(m.cardCode), 84)}</div><div style="flex:1;min-width:0;"><div class="text-dim" style="font-size:11px;">CARTEIRINHA DIGITAL</div><strong style="font-size:13px;word-break:break-all;">${esc(m.cardCode)}</strong><div class="text-dim" style="font-size:11.5px;">${m.cardRevoked ? 'Revogada' : `Parceiros validam lendo o QR`}</div><div class="pill-btns" style="margin-top:6px;"><button class="btn btn-ghost btn-xs" data-d="copycard">Copiar link de validação</button><button class="btn btn-ghost btn-xs" data-d="printcard">Imprimir</button></div></div></div>` : ''}
    <div><div class="form-label">Ações</div><div class="pill-btns" style="flex-wrap:wrap;">
      <button class="btn btn-secondary btn-sm" data-d="edit">Editar dados</button>
      <button class="btn btn-secondary btn-sm" data-d="roles">Gerenciar cargos</button>
      <button class="btn btn-secondary btn-sm" data-d="plan">${m.socio ? 'Renovar / trocar plano' : 'Tornar sócio'}</button>
      ${m.socio ? `<button class="btn btn-secondary btn-sm" data-d="validity">Mudar validade</button>` : ''}
      ${m.cardCode ? `<button class="btn btn-secondary btn-sm" data-d="revoke">${m.cardRevoked ? 'Reativar carteirinha' : 'Revogar carteirinha'}</button>` : ''}
      <button class="btn btn-secondary btn-sm" data-d="admin">${m.isAdmin ? 'Tirar de admin' : 'Promover a admin'}</button>
      ${m.phone ? `<a class="btn btn-secondary btn-sm" target="_blank" rel="noopener" href="${waLink(m.phone, `Olá, ${m.name.split(' ')[0]}!`)}">WhatsApp</a>` : ''}
      <button class="btn btn-danger btn-sm" data-d="remove">Remover</button>
      <button class="btn btn-danger btn-sm" data-d="ban">Expulsar</button>
    </div></div>
    <div><div class="form-label">Compras (${shop.length + evOrders.length})</div>${shop.length + evOrders.length ? `<div class="stack-16" style="gap:6px;">${shop.slice(0, 8).map(o => `<div class="product-item" style="justify-content:space-between;padding:8px 10px;"><span>🛍️ Lojinha #${esc(o.code || o.id)} <span class="text-dim">${fmtDate(o.createdAt || o.date)}</span></span><span><strong class="tabular">${fmtBRL(o.total)}</strong> ${statusBadge(o.status)}</span></div>`).join('')}${evOrders.slice(0, 8).map(o => `<div class="product-item" style="justify-content:space-between;padding:8px 10px;"><span>🎟️ ${esc(o.evName)} <span class="text-dim">#${esc(o.code || '')}</span></span><span><strong class="tabular">${fmtBRL(o.total)}</strong> ${statusBadge(o.status)}</span></div>`).join('')}</div>` : '<div class="text-dim" style="font-size:12.5px;">Nenhuma compra com este e-mail ou WhatsApp.</div>'}</div>
    ${(m.memberships || []).length ? `<div><div class="form-label">Associações (${m.memberships.length})</div><div class="member-periods">${m.memberships.slice(0, 24).map(x => `<div class="member-period"><div><strong>${esc(x.kind)}</strong><div class="text-dim">${esc(x.planName || '')} • ${fmtD(x.start)} a ${fmtD(x.end)}</div></div><span class="tabular">${fmtBRL(x.amount)}</span></div>`).join('')}</div></div>` : ''}
    <div><div class="form-label">Histórico</div>${(m.history || []).length ? `<div class="stack-16" style="gap:4px;font-size:12px;">${m.history.slice(0, 15).map(h => `<div><span class="text-dim">${fmtDate(h.at, true)}</span> — ${esc(h.text)}${h.by ? ` <span class="text-dim">(${esc(h.by)})</span>` : ''}</div>`).join('')}</div>` : '<div class="text-dim" style="font-size:12.5px;">Sem registros.</div>'}</div>
  </div>`;
  openDrawer(html, (d) => {
    const done = (msg) => { if(persist()===false)return; toast(msg); closeDrawer(); rerender(); openMemberDrawer(ctx, m.id); };
    const MODALS = ['roles', 'plan', 'validity', 'remove', 'ban'];
    const act = (k, fn) => d.querySelector(`[data-d="${k}"]`)?.addEventListener('click', () => { if (MODALS.includes(k)) closeDrawer(); fn(); });
    act('copycard', () => copyText(validationUrl(m.cardCode), toast));
    act('printcard', () => printDocument(`Carteirinha ${m.name}`, cardHtml(state, m, true)));
    act('edit', () => { closeDrawer(); memberForm(ctx, m); });
    act('roles', () => {
      const cur = memberRoles(m);
      openModal(`Cargos de ${esc(m.name)}`, `<form id="rf"><div class="opt-list">${roleOptions(state).map(r => `<label class="opt-chip"><input type="checkbox" name="roles" value="${esc(r)}" ${cur.includes(r) ? 'checked' : ''}/> ${esc(r)}</label>`).join('')}</div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (r) => r.querySelector('#rf').addEventListener('submit', (e) => { e.preventDefault(); const roles = new FormData(e.target).getAll('roles'); m.roles = roles.length ? roles : ['Membro']; m.role = m.roles.find(x => x !== 'Membro') || 'Membro'; logMember(m, `Cargos: ${m.roles.join(', ')}`, state.user.name); closeModal(); done('Cargos atualizados.'); }));
    });
    act('plan', () => {
      openModal(m.socio ? 'Renovar ou trocar plano' : 'Tornar sócio', `<form id="pf"><div class="form-group"><label class="form-label">Plano</label><select class="select" name="planId">${state.plans.map(p => `<option value="${p.id}" ${p.id === m.planId ? 'selected' : ''}>${esc(p.name)} — ${fmtBRL(planPrice(p))} (${esc(planLabel(p))})</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Tipo de associação</label><select class="select" name="kind"><option value="">Automático (pelo plano e histórico)</option>${MEMBER_KINDS.map(k => `<option>${k}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Pagamento</label><select class="select" name="pay"><option value="">Não registrar no caixa (cortesia ou já lançado)</option>${state.accounts.map(a => `<option value="${a.id}">Recebido em ${esc(a.name)}</option>`).join('')}</select></div><p class="text-dim" style="font-size:12px;">Se a associação ainda estiver válida, o novo período soma a partir do fim do atual.</p><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Confirmar</button></div></form>`, (r) => r.querySelector('#pf').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); const p = state.plans.find(x => x.id === fd.get('planId')); if (!p) return; const issue=membershipPlanIssue(state,m,p); if(issue) return toast(issue,'error'); const kind = String(fd.get('kind') || ''); activateMembership(state, m, p, { by: state.user.name, kind }); const due = m.memberships[0].amount; if (fd.get('pay') && due > 0) postTx(state, { desc: `Associação ${p.name} — ${m.name}`, category: 'Sócios', accountId: fd.get('pay'), amount: due, origin: 'socio:' + m.id }); closeModal(); done('Associação ativa.'); }));
    });
    act('validity', () => openModal('Mudar validade', `<form id="vf"><div class="form-group"><label class="form-label">Válido até</label><input class="input" type="date" name="d" value="${esc(m.validUntil || '')}" required/></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (r) => r.querySelector('#vf').addEventListener('submit', (e) => { e.preventDefault(); m.validUntil = new FormData(e.target).get('d'); logMember(m, `Validade alterada para ${fmtDate(m.validUntil)}`, state.user.name); closeModal(); done('Validade alterada.'); })));
    act('revoke', () => { m.cardRevoked = !m.cardRevoked; logMember(m, m.cardRevoked ? 'Carteirinha revogada' : 'Carteirinha reativada', state.user.name); done(m.cardRevoked ? 'Carteirinha revogada: parceiros verão como inválida.' : 'Carteirinha reativada.'); });
    act('admin', () => {
      const admins = state.members.filter(x => x.isAdmin);
      if (m.isAdmin && admins.length <= 1) { toast('Precisa ficar pelo menos um administrador.'); return; }
      m.isAdmin = !m.isAdmin; logMember(m, m.isAdmin ? 'Promovido a administrador' : 'Deixou de ser administrador', state.user.name); done(m.isAdmin ? 'Agora é administrador (acesso a tudo).' : 'Não é mais administrador.');
    });
    act('remove', () => confirmDialog(openModal, closeModal, 'Remover membro', `Remover ${m.name} da lista? As compras continuam registradas. Ele pode pedir para entrar de novo.`, () => { state.members = state.members.filter(x => x.id !== m.id); if(persist()===false)return; closeDrawer(); toast('Membro removido.'); rerender(); }, 'Remover'));
    act('ban', () => openModal(`Expulsar ${esc(m.name)}`, `<form id="bf"><p class="text-muted" style="margin-bottom:10px;">A pessoa sai da lista, a carteirinha fica inválida e novos pedidos de associação com este e-mail ou WhatsApp são bloqueados.</p><div class="form-group"><label class="form-label">Motivo (interno)</label><textarea class="textarea" name="r" required rows="2"></textarea></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-danger">Expulsar</button></div></form>`, (r) => r.querySelector('#bf').addEventListener('submit', (e) => { e.preventDefault(); state.bannedMembers.unshift({ id: uid('ban'), name: m.name, email: String(m.email || '').toLowerCase(), phone: onlyDigits(m.phone), reason: new FormData(e.target).get('r'), at: new Date().toISOString(), by: state.user.name, cardCode: m.cardCode || '' }); state.members = state.members.filter(x => x.id !== m.id); if(persist()===false)return; closeModal(); closeDrawer(); toast('Membro expulso e bloqueado.'); rerender(); })));
  }, 480);
}

export const validationUrl = (code) => `${location.origin}/?validar=${encodeURIComponent(code)}`;
export function cardHtml(state, m, print = false) {
  const s = memberStatus(m);
  return `<div style="max-width:360px;border-radius:16px;overflow:hidden;background:linear-gradient(135deg,#7a0d16,#c41624);color:#fff;padding:18px;font-family:Inter,Arial,sans-serif;${print ? '' : 'box-shadow:0 10px 30px rgba(0,0,0,.35);'}">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;"><div><div style="font-size:11px;letter-spacing:.12em;opacity:.8;">ATLÉTICA METRALHA • A.A.A.P.H.K.</div><div style="font-size:18px;font-weight:800;margin-top:6px;">${esc(m.name)}</div><div style="font-size:12px;opacity:.85;">${esc(m.plan || '')}${m.turma ? ' • ' + esc(m.turma) : ''}</div></div><div style="font-size:28px;">🦁</div></div>
    <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:14px;gap:10px;"><div style="font-size:11.5px;"><div style="opacity:.75;">Válida até</div><strong style="font-size:14px;">${m.validUntil ? fmtDate(m.validUntil) : '—'}</strong><div style="margin-top:6px;opacity:.75;">Código</div><strong style="font-size:11px;">${esc(m.cardCode || '')}</strong><div style="margin-top:6px;display:inline-block;padding:2px 8px;border-radius:999px;background:${s === 'Ativo' ? '#10b981' : '#ef4444'};font-weight:700;">${esc(s)}</div></div><div style="background:#fff;padding:6px;border-radius:8px;line-height:0;">${renderQrSvg(validationUrl(m.cardCode || ''), 92)}</div></div></div>`;
}

/* ---------------- Pedidos de associação ---------------- */
function viewRequests(ctx) {
  const { state, persist, toast, rerender, openModal, closeModal } = ctx;
  const all = state.members.filter(m => m.requestedAt || m.status === 'Pendente' || m.status === 'Recusado');
  const counts = { Pendente: all.filter(m => m.status === 'Pendente').length, Aprovado: all.filter(m => m.status !== 'Pendente' && m.status !== 'Recusado').length, Recusado: all.filter(m => m.status === 'Recusado').length };
  const list = all.filter(m => reqFilter === 'Aprovado' ? (m.status !== 'Pendente' && m.status !== 'Recusado') : m.status === reqFilter).sort((a, b) => (b.requestedAt || '').localeCompare(a.requestedAt || ''));
  const decided = counts.Aprovado + counts.Recusado;
  const rate = decided ? Math.round(counts.Aprovado / decided * 100) + '%' : '—';
  const card = (m) => { const pl = planOf(state, m); return `<div class="card" style="padding:14px;"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;"><div><strong>${esc(m.name)}</strong> ${statusBadge(m.status === 'Pendente' || m.status === 'Recusado' ? m.status : 'Aprovado')}<div class="text-dim" style="font-size:12px;">${esc(m.email || '')} • ${esc(m.phone || '')}${m.turma ? ` • ${esc(m.turma)}` : ''}</div><div style="font-size:12.5px;margin-top:4px;">Plano: <strong>${esc(m.plan)}</strong>${pl ? ` • ${fmtBRL(pl.price)}` : ''} • pedido em ${fmtD(m.requestedAt)}</div>${m.payMethod ? `<div style="font-size:12px;" class="text-muted">Pagamento: ${esc(m.payMethod)}${m.paid ? ' • <span class="text-success">pago</span>' : ' • aguardando'}</div>` : ''}${m.rejectReason ? `<div class="text-danger" style="font-size:12px;">Motivo: ${esc(m.rejectReason)}</div>` : ''}${m.proof ? `<a href="${esc(m.proof)}" target="_blank" rel="noopener" style="font-size:12px;">Ver comprovante de matrícula/pagamento</a>` : ''}${m.answers ? `<div class="text-dim" style="font-size:12px;">${Object.entries(m.answers).map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(' • ')}</div>` : ''}</div>
    <div class="pill-btns" style="align-items:flex-start;">${m.phone ? `<a class="btn btn-ghost btn-xs" href="${waLink(m.phone, `Olá, ${m.name.split(' ')[0]}! Sobre seu pedido de associação Metralha (${m.plan})...`)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}${m.status === 'Pendente' ? `<button class="btn btn-primary btn-xs" data-ok="${m.id}">Aprovar</button><button class="btn btn-danger btn-xs" data-no="${m.id}">Recusar</button>` : m.status === 'Recusado' ? `<button class="btn btn-secondary btn-xs" data-reopen="${m.id}">Reabrir</button>` : `<button class="btn btn-secondary btn-xs" data-view="${m.id}">Ver membro</button>`}</div></div></div>`; };
  return {
    html: `<div class="grid-3" style="margin-bottom:16px;">${kpi('Aguardando análise', counts.Pendente, 'aprove para liberar a carteirinha', 'warning')}${kpi('Aprovados', counts.Aprovado, '', 'success')}${kpi('Taxa de aprovação', rate, decided ? `${counts.Recusado} recusado(s)` : 'Sem decisões registradas')}</div>
    ${filterChips([{ id: 'Pendente', label: 'Pendentes', count: counts.Pendente }, { id: 'Aprovado', label: 'Aprovados', count: counts.Aprovado }, { id: 'Recusado', label: 'Recusados', count: counts.Recusado }], reqFilter, 'data-rf')}
    <div class="stack-16" style="margin-top:12px;">${list.map(card).join('') || emptyState('📭', 'Nada por aqui', reqFilter === 'Pendente' ? 'Nenhum pedido aguardando. Pedidos feitos no site aparecem aqui.' : 'Sem registros neste filtro.')}</div>
    ${state.bannedMembers.length ? `<div class="card" style="margin-top:18px;"><div class="card-header"><div class="card-title">Bloqueados (${state.bannedMembers.length})</div></div><div class="stack-16" style="gap:6px;">${state.bannedMembers.map(b => `<div class="product-item" style="justify-content:space-between;padding:8px 12px;"><span><strong>${esc(b.name)}</strong> <span class="text-dim" style="font-size:12px;">${esc(b.email)} • ${fmtDate(b.at)} • ${esc(b.reason)}</span></span><button class="btn btn-ghost btn-xs" data-unban="${b.id}">Desbloquear</button></div>`).join('')}</div></div>` : ''}`,
    bind(root) {
      root.querySelectorAll('[data-rf]').forEach(b => b.addEventListener('click', () => { reqFilter = b.dataset.rf; rerender(); }));
      root.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => openMemberDrawer(ctx, b.dataset.view)));
      root.querySelectorAll('[data-reopen]').forEach(b => b.addEventListener('click', () => { const m = state.members.find(x => x.id === b.dataset.reopen); m.status = 'Pendente'; m.rejectReason = ''; if(persist()===false)return; rerender(); }));
      root.querySelectorAll('[data-unban]').forEach(b => b.addEventListener('click', () => { state.bannedMembers = state.bannedMembers.filter(x => x.id !== b.dataset.unban); if(persist()===false)return; toast('Desbloqueado.'); rerender(); }));
      root.querySelectorAll('[data-ok]').forEach(b => b.addEventListener('click', () => {
        const m = state.members.find(x => x.id === b.dataset.ok); const pl = planOf(state, m);
        const recv = state.storeConfig?.receivingAccountId || state.accounts[0]?.id;
        openModal(`Aprovar ${esc(m.name)}`, `<form id="af"><div class="form-group"><label class="form-label">Plano</label><select class="select" name="planId">${state.plans.map(p => `<option value="${p.id}" ${p.id === pl?.id ? 'selected' : ''}>${esc(p.name)} — ${fmtBRL(p.price)}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Pagamento</label><select class="select" name="pay"><option value="">${m.paid ? 'Já registrado no caixa' : 'Não registrar (cortesia ou pago fora)'}</option>${m.paid ? '' : state.accounts.map(a => `<option value="${a.id}" ${a.id === recv ? 'selected' : ''}>Recebido em ${esc(a.name)}</option>`).join('')}</select></div><p class="text-dim" style="font-size:12px;">A carteirinha digital é gerada na hora e a validade segue o plano (${esc(planLabel(pl))}).</p><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Aprovar</button></div></form>`, (r) => r.querySelector('#af').addEventListener('submit', (e) => {
          e.preventDefault(); const fd = new FormData(e.target); const p = state.plans.find(x => x.id === fd.get('planId'));
          const issue=membershipPlanIssue(state,m,p); if(issue) return toast(issue,'error');
          activateMembership(state, m, p, { by: state.user.name });
          const due = planPrice(p, String(m.requestedAt || '').slice(0, 10) || todayIso());
          if (fd.get('pay') && due > 0) { postTx(state, { desc: `Associação ${p.name} — ${m.name}`, category: 'Sócios', accountId: fd.get('pay'), amount: due, origin: 'socio:' + m.id }); m.paid = true; }
          if(persist()===false)return; closeModal(); toast(`${m.name} aprovado. Carteirinha liberada.`); rerender();
          if (m.phone) setTimeout(() => window.open(waLink(m.phone, `Oi, ${m.name.split(' ')[0]}! Sua associação Metralha (${m.plan}) foi aprovada 🦁 Válida até ${fmtDate(m.validUntil)}. Sua carteirinha: ${validationUrl(m.cardCode)}`), '_blank', 'noopener'), 50);
        }));
      }));
      root.querySelectorAll('[data-no]').forEach(b => b.addEventListener('click', () => {
        const m = state.members.find(x => x.id === b.dataset.no);
        openModal(`Recusar ${esc(m.name)}`, `<form id="nf"><div class="form-group"><label class="form-label">Motivo (vai na mensagem para a pessoa)</label><select class="select" name="pre"><option>Não encontramos a matrícula ativa em Medicina UFMT</option><option>Comprovante ilegível ou ausente</option><option>Plano escolhido não corresponde à turma</option><option>Pagamento não identificado</option><option value="">Outro (escrever abaixo)</option></select></div><div class="form-group"><textarea class="textarea" name="txt" rows="2" placeholder="Detalhe (opcional)"></textarea></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-danger">Recusar</button></div></form>`, (r) => r.querySelector('#nf').addEventListener('submit', (e) => {
          e.preventDefault(); const fd = new FormData(e.target); m.status = 'Recusado'; m.socio = false; m.rejectReason = [fd.get('pre'), fd.get('txt')].filter(Boolean).join(' — ') || 'Recusado'; logMember(m, `Pedido recusado: ${m.rejectReason}`, state.user.name);
          if(persist()===false)return; closeModal(); toast('Pedido recusado.'); rerender();
          if (m.phone) setTimeout(() => window.open(waLink(m.phone, `Oi, ${m.name.split(' ')[0]}. Seu pedido de associação Metralha não foi aprovado: ${m.rejectReason}. Qualquer dúvida, é só responder aqui.`), '_blank', 'noopener'), 50);
        }));
      }));
    }
  };
}

/* ---------------- Planos ---------------- */
function viewPlans(ctx) {
  const { state, persist, toast, rerender } = ctx;
  const plans = state.plans.slice().sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const cnt = (p) => state.members.filter(m => (m.planId === p.id || m.plan === p.name) && memberStatus(m) === 'Ativo').length;
  const revenue = (p) => cnt(p) * planPrice(p);
  return {
    html: `<div class="card-header" style="margin-bottom:12px;"><div><div class="card-title">Planos de sócio (${plans.length})</div><div class="card-subtitle">Arraste para mudar a ordem no site. Desligue para esconder da página de sócios.</div></div><button class="btn btn-primary btn-sm" id="plNew">+ Novo plano</button></div>
    <div class="stack-16" id="plList">${plans.map(p => `<div class="card" data-drag-id="${p.id}" style="padding:16px;${p.active === false ? 'opacity:.6;' : ''}"><div style="display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap;"><span class="drag-handle">⋮⋮</span>${p.img ? `<img src="${esc(p.img)}" alt="" style="width:74px;height:74px;object-fit:cover;border-radius:10px;"/>` : '<div class="product-thumb">🦁</div>'}
      <div style="flex:1;min-width:220px;"><div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;"><strong>${esc(p.name)}</strong>${badge(p.category || 'Geral')}${p.recurring ? badge('Recorrente no cartão', 'accent') : ''}${p.active === false ? badge('Inativo') : ''}${p.requireProof ? badge('Pede comprovante', 'warning') : ''}</div>
        ${p.kind ? badge(p.kind) : ''}${p.nextPriceFrom && p.nextPriceFrom > todayIso() ? `<div class="text-dim">Passa a ${fmtBRL(p.nextPrice)} em ${fmtDate(p.nextPriceFrom)}</div>` : ''}<div class="text-accent tabular" style="font-size:20px;font-weight:800;margin-top:2px;">${fmtBRL(planPrice(p))} <span class="text-dim" style="font-size:12px;font-weight:500;">${esc(planLabel(p))}</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">${perksList(p).slice(0, 6).map(x => `<span class="size-chip">✓ ${esc(x)}</span>`).join('')}</div></div>
      <div style="text-align:right;min-width:140px;"><div style="font-size:12.5px;"><strong>${cnt(p)}</strong> sócio(s) ativo(s)${p.maxMembers ? ` de ${p.maxMembers}` : ''}</div><div class="text-dim" style="font-size:12px;">${fmtBRL(revenue(p))} em associações</div><div style="display:flex;gap:6px;justify-content:flex-end;align-items:center;margin-top:8px;"><span class="text-dim" style="font-size:11px;">No site</span><label class="switch"><input type="checkbox" data-plpub="${p.id}" ${p.showOnStore !== false && p.published !== false ? 'checked' : ''}/><span class="switch-track"></span></label></div><div class="pill-btns" style="justify-content:flex-end;margin-top:8px;"><button class="btn btn-ghost btn-xs" data-plcopy="${p.id}">Link</button><button class="btn btn-secondary btn-xs" data-pledit="${p.id}">Editar</button><button class="btn btn-ghost btn-xs" data-pldup="${p.id}">Duplicar</button><button class="btn btn-danger btn-xs" data-pldel="${p.id}">Apagar</button></div></div></div></div>`).join('')}</div>`,
    bind(root) {
      bindDragSort(root.querySelector('#plList'), (ids) => { ids.forEach((id, i) => { const p = state.plans.find(x => x.id === id); if (p) p.sortOrder = i; }); state.plans.sort((a, b) => a.sortOrder - b.sortOrder); if(persist()===false)return; toast('Ordem salva.'); });
      root.querySelector('#plNew')?.addEventListener('click', () => planForm(ctx, null));
      root.querySelectorAll('[data-pledit]').forEach(b => b.addEventListener('click', () => planForm(ctx, state.plans.find(x => x.id === b.dataset.pledit))));
      root.querySelectorAll('[data-plcopy]').forEach(b => b.addEventListener('click', () => copyText(`${location.origin}/?aba=associado&plano=${b.dataset.plcopy}`, toast)));
      root.querySelectorAll('[data-pldup]').forEach(b => b.addEventListener('click', () => { const p = state.plans.find(x => x.id === b.dataset.pldup); const c = JSON.parse(JSON.stringify(p)); c.id = uid('pl'); c.name += ' (cópia)'; c.showOnStore = false; c.published = false; c.sortOrder = state.plans.length; state.plans.push(c); if(persist()===false)return; toast('Plano duplicado (escondido do site).'); rerender(); }));
      root.querySelectorAll('[data-plpub]').forEach(c => c.addEventListener('change', () => { const p = state.plans.find(x => x.id === c.dataset.plpub); p.showOnStore = c.checked; p.published = c.checked; if(persist()===false)return; toast(c.checked ? 'Plano visível no site.' : 'Plano escondido do site.'); }));
      root.querySelectorAll('[data-pldel]').forEach(b => b.addEventListener('click', () => { const p = state.plans.find(x => x.id === b.dataset.pldel); if (cnt(p)) { toast('Há sócios ativos neste plano. Desative-o em vez de apagar.'); return; } confirmDialog(ctx.openModal, ctx.closeModal, 'Apagar plano', `Apagar o plano ${p.name}?`, () => { state.plans = state.plans.filter(x => x.id !== p.id); if(persist()===false)return; rerender(); }, 'Apagar'); }));
    }
  };
}

function planForm(ctx, p) {
  const { state, openModal, closeModal, persist, toast, rerender } = ctx;
  let img = p?.img || '';
  openModal(p ? 'Editar plano' : 'Novo plano', `<form id="plf">
    <div class="grid-2"><div class="form-group"><label class="form-label">Nome *</label><input class="input" name="name" value="${esc(p?.name || '')}" required/></div><div class="form-group"><label class="form-label">Categoria</label><input class="input" name="category" value="${esc(p?.category || 'Acadêmico')}" list="plcats"/><datalist id="plcats"><option>Acadêmico</option><option>Egresso</option><option>Calouro</option><option>Apoiador</option></datalist></div></div>
    <div class="grid-3"><div class="form-group"><label class="form-label">Tipo</label><select class="select" name="kind" id="plKind"><option value="">Automático (associação ou reassociação)</option>${MEMBER_KINDS.map(k => `<option ${p?.kind === k ? 'selected' : ''}>${k}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Novo preço (R$)</label><input class="input" type="number" step="0.01" min="0" name="nextPrice" value="${p?.nextPrice ?? ''}"/></div><div class="form-group"><label class="form-label">A partir de</label><input class="input" type="date" name="nextPriceFrom" value="${esc(p?.nextPriceFrom || '')}"/></div></div>
    <div class="grid-3"><div class="form-group"><label class="form-label">Preço (R$) *</label><input class="input" type="number" step="0.01" min="0" name="price" value="${p?.price ?? 100}" required/></div><div class="form-group"><label class="form-label">Validade</label><select class="select" name="validityMode" id="plMode"><option value="months" ${p?.validityMode !== 'fixed' ? 'selected' : ''}>Meses após aprovação</option><option value="fixed" ${p?.validityMode === 'fixed' ? 'selected' : ''}>Até uma data fixa</option></select></div><div class="form-group" id="plMonthsBox"><label class="form-label">Duração (meses)</label><input class="input" type="number" min="1" max="60" name="durationMonths" value="${p?.durationMonths ?? 12}"/></div><div class="form-group" id="plFixedBox"><label class="form-label">Válido até</label><input class="input" type="date" name="fixedEnd" value="${esc(p?.fixedEnd || `${new Date().getFullYear()}-12-31`)}"/></div></div>
    <div class="form-group"><label class="form-label">Benefícios (um por linha)</label><textarea class="textarea" name="perks" rows="5">${esc(perksList(p || {}).join('\n'))}</textarea></div>
    <div class="form-group"><label class="form-label">Imagem do plano</label><div style="display:flex;gap:10px;align-items:center;"><div id="plImgPrev">${img ? `<img src="${esc(img)}" style="width:64px;height:64px;object-fit:cover;border-radius:8px;"/>` : ''}</div><input type="file" accept="image/*" id="plImg"/><input class="input" name="imgUrl" placeholder="ou cole um link" value="${img.startsWith('data:') ? '' : esc(img)}" style="flex:1;"/></div></div>
    <div class="grid-2"><div class="form-group"><label class="form-label">Limite de sócios (0 = sem limite)</label><input class="input" type="number" min="0" name="maxMembers" value="${p?.maxMembers ?? 0}"/></div><div class="form-group"><label class="form-label">Política de reembolso</label><input class="input" name="refund" value="${esc(p?.refund || 'Até 7 dias após a compra, se a carteirinha não tiver sido usada.')}"/></div></div>
    <div class="stack-16" style="gap:6px;">${[['active', 'Plano ativo', 'Desligado: ninguém consegue assinar.', p?.active !== false], ['showOnStore', 'Mostrar na página de sócios do site', '', p ? p.showOnStore !== false : true], ['recurring', 'Assinatura recorrente no cartão', 'Renova sozinho a cada período (cobrança simulada por enquanto).', !!p?.recurring], ['requireProof', 'Pedir comprovante de matrícula', 'O aluno anexa o atestado no pedido.', !!p?.requireProof], ['requireApproval', 'Diretoria aprova cada pedido', 'Desligado: com pagamento confirmado, a associação ativa sozinha.', p ? p.requireApproval !== false : true]].map(([n, l, h, c]) => `<div class="toggle-row"><div><strong>${l}</strong>${h ? `<div class="text-dim" style="font-size:12px;">${h}</div>` : ''}</div>${toggle(n, c)}</div>`).join('')}</div>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">${p ? 'Salvar' : 'Criar plano'}</button></div></form>`, (r) => {
    const mode = r.querySelector('#plMode');
    const sync = () => { r.querySelector('#plMonthsBox').style.display = mode.value === 'fixed' ? 'none' : ''; r.querySelector('#plFixedBox').style.display = mode.value === 'fixed' ? '' : 'none'; };
    mode.addEventListener('change', sync); sync();
    r.querySelector('#plKind').addEventListener('change', (e) => {
      const months = KIND_MONTHS[e.target.value]; if (months) { mode.value = 'months'; r.querySelector('[name=durationMonths]').value = months; sync(); }
      if (isExemptPlan({ kind: e.target.value })) { r.querySelector('[name=price]').value = 0; r.querySelector('[name=durationMonths]').max = 120; }
    });
    r.querySelector('#plImg').addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; img = await compressImage(f, 800); r.querySelector('#plImgPrev').innerHTML = `<img src="${img}" style="width:64px;height:64px;object-fit:cover;border-radius:8px;"/>`; });
    r.querySelector('#plf').addEventListener('submit', (e) => {
      e.preventDefault(); const fd = new FormData(e.target);
      const perks = String(fd.get('perks') || '').split('\n').map(s => s.trim()).filter(Boolean);
      const url = String(fd.get('imgUrl') || '').trim();
      const nextFrom = String(fd.get('nextPriceFrom') || ''), nextRaw = String(fd.get('nextPrice') || '').trim();
      if (!!nextFrom !== !!nextRaw || nextRaw && !(Number(nextRaw) >= 0)) { toast('Para a virada de preço, informe o novo valor e a data.'); return; }
      const data = { kind: String(fd.get('kind') || ''), nextPrice: nextRaw ? Number(nextRaw) : '', nextPriceFrom: nextFrom, name: String(fd.get('name')).trim(), category: fd.get('category'), price: isExemptPlan({ kind: fd.get('kind') }) ? 0 : Number(fd.get('price')), validityMode: fd.get('validityMode'), durationMonths: Math.max(1, Number(fd.get('durationMonths')) || 12), fixedEnd: fd.get('fixedEnd') || '', perksList: perks, perks: perks.join(' • '), img: url || img, maxMembers: Number(fd.get('maxMembers')) || 0, refund: fd.get('refund'), active: fd.has('active'), showOnStore: fd.has('showOnStore'), published: fd.has('showOnStore'), recurring: fd.has('recurring'), requireProof: fd.has('requireProof'), requireApproval: fd.has('requireApproval') };
      if(!data.name||!Number.isFinite(data.price)||data.price<0||!Number.isInteger(data.durationMonths)||!Number.isInteger(data.maxMembers)||data.maxMembers<0){toast('Confira nome, preço, duração e limite de sócios.');return;}
      if (data.recurring && data.validityMode === 'fixed') data.validityMode = 'months';
      data.period = data.recurring ? (data.durationMonths === 1 ? 'mês (recorrente)' : `${data.durationMonths} meses (recorrente)`) : planLabel(data);
      if (p) Object.assign(p, data); else state.plans.push({ id: uid('pl'), membersCount: 0, sortOrder: state.plans.length, ...data });
      if(persist()===false)return; closeModal(); toast(p ? 'Plano salvo.' : 'Plano criado.'); rerender();
    });
  }, true);
}

/* ---------------- Parceiros ---------------- */
function viewPartners(ctx) {
  const { state, persist, toast, rerender } = ctx;
  const vals = (p) => (state.cardValidations || []).filter(v => v.partnerId === p.id).length;
  return {
    html: `<div class="card-header" style="margin-bottom:12px;"><div><div class="card-title">Clube de parceiros (${state.partners.length})</div><div class="card-subtitle">Aparecem no site e na carteirinha. O parceiro confere o sócio lendo o QR da carteirinha.</div></div><button class="btn btn-primary btn-sm" id="parNew">+ Novo parceiro</button></div>
    <div class="grid-2" id="parList">${state.partners.map(p => `<div class="card" data-drag-id="${p.id}" style="${p.active === false ? 'opacity:.6;' : ''}"><div style="display:flex;gap:12px;align-items:flex-start;"><span class="drag-handle">⋮⋮</span>${p.logo ? `<img src="${esc(p.logo)}" alt="" style="width:56px;height:56px;object-fit:contain;border-radius:10px;background:#fff;"/>` : `<div class="product-thumb">🤝</div>`}<div style="flex:1;min-width:0;"><div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;"><strong>${esc(p.name)}</strong>${p.active === false ? badge('Inativo') : ''}${p.coupon ? badge(p.coupon, 'warning') : ''}</div><div class="text-dim" style="font-size:12px;">${esc(p.category || '')}${p.address ? ' • ' + esc(p.address) : ''}</div><p class="text-muted" style="font-size:12.5px;margin:6px 0;">${esc(p.benefit)}</p><div class="text-dim" style="font-size:11.5px;">${p.requiresCard ? 'Pede carteirinha válida' : 'Só o cupom'}${p.validUntil ? ` • parceria até ${fmtDate(p.validUntil)}` : ''} • ${vals(p)} validação(ões)</div></div></div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;gap:8px;flex-wrap:wrap;"><div style="display:flex;gap:6px;align-items:center;"><span class="text-dim" style="font-size:11px;">No site</span><label class="switch"><input type="checkbox" data-parpub="${p.id}" ${p.showOnStore !== false ? 'checked' : ''}/><span class="switch-track"></span></label></div><div class="pill-btns"><button class="btn btn-ghost btn-xs" data-parlink="${p.id}">Link de validação</button><button class="btn btn-secondary btn-xs" data-paredit="${p.id}">Editar</button><button class="btn btn-danger btn-xs" data-pardel="${p.id}">Apagar</button></div></div></div>`).join('') || emptyState('🤝', 'Sem parceiros', 'Cadastre empresas que dão desconto para sócios.')}</div>`,
    bind(root) {
      bindDragSort(root.querySelector('#parList'), (ids) => { state.partners.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); if(persist()===false)return; toast('Ordem salva.'); });
      root.querySelector('#parNew')?.addEventListener('click', () => partnerForm(ctx, null));
      root.querySelectorAll('[data-paredit]').forEach(b => b.addEventListener('click', () => partnerForm(ctx, state.partners.find(x => x.id === b.dataset.paredit))));
      root.querySelectorAll('[data-parlink]').forEach(b => b.addEventListener('click', () => copyText(`${location.origin}/?validar=&parceiro=${b.dataset.parlink}`, toast)));
      root.querySelectorAll('[data-parpub]').forEach(c => c.addEventListener('change', () => { const p = state.partners.find(x => x.id === c.dataset.parpub); p.showOnStore = c.checked; if(persist()===false)return; toast('Atualizado.'); }));
      root.querySelectorAll('[data-pardel]').forEach(b => b.addEventListener('click', () => confirmDialog(ctx.openModal, ctx.closeModal, 'Apagar parceiro', 'Apagar este parceiro?', () => { state.partners = state.partners.filter(x => x.id !== b.dataset.pardel); if(persist()===false)return; rerender(); }, 'Apagar')));
    }
  };
}
function partnerForm(ctx, p) {
  const { state, openModal, closeModal, persist, toast, rerender } = ctx;
  let logo = p?.logo || '';
  openModal(p ? 'Editar parceiro' : 'Novo parceiro', `<form id="pf">
    <div style="display:flex;gap:12px;align-items:center;margin-bottom:12px;"><div id="logoPrev">${logo ? `<img src="${esc(logo)}" style="width:64px;height:64px;object-fit:contain;background:#fff;border-radius:10px;"/>` : '<div class="product-thumb">🤝</div>'}</div><label class="btn btn-secondary btn-sm">Enviar logo<input type="file" accept="image/*" id="logoIn" hidden/></label></div>
    <div class="grid-2"><div class="form-group"><label class="form-label">Empresa *</label><input class="input" name="name" value="${esc(p?.name || '')}" required/></div><div class="form-group"><label class="form-label">Categoria</label><input class="input" name="category" value="${esc(p?.category || 'Alimentação & Lazer')}"/></div></div>
    <div class="form-group"><label class="form-label">Benefício *</label><textarea class="textarea" name="benefit" rows="2" required>${esc(p?.benefit || '')}</textarea></div>
    <div class="grid-2"><div class="form-group"><label class="form-label">Cupom (opcional)</label><input class="input" name="coupon" value="${esc(p?.coupon || '')}"/></div><div class="form-group"><label class="form-label">Parceria válida até</label><input class="input" type="date" name="validUntil" value="${esc(p?.validUntil || '')}"/></div></div>
    <div class="grid-2"><div class="form-group"><label class="form-label">Site ou Instagram</label><input class="input" name="link" value="${esc(p?.link || '')}" placeholder="https://"/></div><div class="form-group"><label class="form-label">Endereço</label><input class="input" name="address" value="${esc(p?.address || '')}"/></div></div>
    <div class="stack-16" style="gap:6px;">${[['active', 'Parceria ativa', p?.active !== false], ['showOnStore', 'Mostrar no site e na carteirinha', p ? p.showOnStore !== false : true], ['requiresCard', 'Exigir carteirinha válida', p ? p.requiresCard !== false : true]].map(([n, l, c]) => `<div class="toggle-row"><strong>${l}</strong>${toggle(n, c)}</div>`).join('')}</div>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (r) => {
    r.querySelector('#logoIn').addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; logo = await compressImage(f, 400); r.querySelector('#logoPrev').innerHTML = `<img src="${logo}" style="width:64px;height:64px;object-fit:contain;background:#fff;border-radius:10px;"/>`; });
    r.querySelector('#pf').addEventListener('submit', (e) => {
      e.preventDefault(); const fd = new FormData(e.target);
      const data = { name: fd.get('name'), category: fd.get('category'), benefit: fd.get('benefit'), coupon: String(fd.get('coupon') || '').toUpperCase(), validUntil: fd.get('validUntil') || '', link: fd.get('link'), address: fd.get('address'), logo, active: fd.has('active'), showOnStore: fd.has('showOnStore'), requiresCard: fd.has('requiresCard') };
      if (p) Object.assign(p, data); else state.partners.unshift({ id: uid('par'), ...data });
      if(persist()===false)return; closeModal(); toast('Parceiro salvo.'); rerender();
    });
  });
}

/* ---------------- Carteirinha: validar e ver modelo ---------------- */
function viewCard(ctx) {
  const { state, persist, toast, rerender } = ctx;
  const me = currentMember(state) || state.members.find(m => m.cardCode);
  const vals = (state.cardValidations || []).slice(0, 30);
  return {
    html: `<div class="grid-2">
      <div class="card"><div class="card-header"><div><div class="card-title">Validar carteirinha</div><div class="card-subtitle">Digite o código ou leia o QR (abre a página de validação do site).</div></div></div>
        <form id="vForm" style="display:flex;gap:8px;"><input class="input" name="code" placeholder="AAAPHK-2026-0001-XXXX" required/><button class="btn btn-primary">Validar</button></form>
        <div class="form-group" style="margin-top:10px;"><label class="form-label">Parceiro (opcional, para registrar o uso)</label><select class="select" id="vPartner"><option value="">—</option>${state.partners.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>
        <div id="vResult"></div></div>
      <div class="card"><div class="card-header"><div class="card-title">Como fica a carteirinha</div></div>${me ? cardHtml(state, me) : '<p class="text-dim">Nenhum sócio com carteirinha ainda.</p>'}<p class="text-dim" style="font-size:12px;margin-top:10px;">O sócio vê a dele na área do associado do site. O QR leva para ${esc(location.host)}/?validar=código, que mostra na hora se está válida.</p></div>
    </div>
    <div class="card" style="margin-top:16px;"><div class="card-header"><div class="card-title">Últimas validações (${(state.cardValidations || []).length})</div></div>${vals.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Quando</th><th>Sócio</th><th>Parceiro</th><th>Resultado</th></tr></thead><tbody>${vals.map(v => `<tr><td>${fmtDate(v.at, true)}</td><td>${esc(v.name || v.code)}</td><td>${esc(state.partners.find(p => p.id === v.partnerId)?.name || '—')}</td><td>${v.ok ? badge('Válida', 'success') : badge(v.status || 'Inválida', 'danger')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="text-dim">Nenhuma validação registrada.</p>'}</div>`,
    bind(root) {
      root.querySelector('#vForm')?.addEventListener('submit', (e) => {
        e.preventDefault(); const code = String(new FormData(e.target).get('code')).trim();
        const m = findMemberByCard(state, code); const st = m ? memberStatus(m) : 'Não encontrada'; const ok = st === 'Ativo';
        (state.cardValidations = state.cardValidations || []).unshift({ id: uid('cv'), at: new Date().toISOString(), code, name: m?.name || '', memberId: m?.id || '', partnerId: root.querySelector('#vPartner').value, ok, status: st });
        if(persist()===false)return;
        root.querySelector('#vResult').innerHTML = `<div class="card" style="margin-top:12px;padding:14px;border-color:${ok ? 'rgba(16,185,129,.5)' : 'rgba(239,68,68,.5)'};background:${ok ? 'rgba(16,185,129,.08)' : 'rgba(239,68,68,.08)'};"><strong style="font-size:16px;" class="${ok ? 'text-success' : 'text-danger'}">${ok ? '✓ Carteirinha válida' : '✕ ' + esc(st === 'Não encontrada' ? 'Código não encontrado' : `Carteirinha ${st.toLowerCase()}`)}</strong>${m ? `<div style="font-size:13px;margin-top:4px;">${esc(m.name)} • ${esc(m.plan)} • até ${fmtD(m.validUntil)}</div>` : ''}</div>`;
      });
    }
  };
}

/* ---------------- Cargos e permissões ---------------- */
function viewRoles(ctx) {
  const { state, persist, toast, rerender, openModal, closeModal } = ctx;
  const viewAs = sessionStorage.getItem('metralha_view_as') || '';
  const holders = (r) => state.members.filter(m => memberRoles(m).includes(r)).map(m => m.name.split(' ')[0]);
  return {
    html: `<div class="card" style="margin-bottom:16px;padding:14px 18px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;"><div><strong>Testar como um cargo vê o painel</strong><div class="text-dim" style="font-size:12.5px;">O menu passa a mostrar só os módulos liberados para o cargo. Vale só neste navegador.</div></div><div style="display:flex;gap:8px;"><select class="select" id="viewAs" style="width:auto;"><option value="">Meu acesso (completo)</option>${Object.keys(state.rolePerms).map(r => `<option ${viewAs === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div></div>
    <div class="card"><div class="card-header"><div><div class="card-title">Permissões por cargo</div><div class="card-subtitle">Cada cargo libera módulos do painel. Quem tem vários cargos soma as permissões. Administradores e Presidência veem tudo.</div></div><button class="btn btn-primary btn-sm" id="roleNew">+ Novo cargo</button></div>
      <div class="table-wrap"><table class="data-table perm-table"><thead><tr><th>Cargo</th>${MODULES.map(([, l]) => `<th style="font-size:11px;text-align:center;">${esc(l)}</th>`).join('')}<th></th></tr></thead><tbody>
      ${Object.entries(state.rolePerms).map(([r, perms]) => `<tr><td><strong>${esc(r)}</strong><div class="text-dim" style="font-size:11px;">${holders(r).length ? esc(holders(r).slice(0, 4).join(', ')) + (holders(r).length > 4 ? '…' : '') : 'ninguém'}</div></td>${MODULES.map(([k, l]) => `<td data-label="${esc(l)}" style="text-align:center;"><input type="checkbox" data-perm="${esc(r)}::${k}" ${perms[k] || r === 'Presidência' ? 'checked' : ''} ${r === 'Presidência' ? 'disabled' : ''}/></td>`).join('')}<td>${r === 'Presidência' ? badge('Tudo', 'success') : `<div class="pill-btns"><button class="btn btn-ghost btn-xs" data-rren="${esc(r)}">Renomear</button><button class="btn btn-danger btn-xs" data-rdel="${esc(r)}">Apagar</button></div>`}</td></tr>`).join('')}
      </tbody></table></div></div>
    <div class="card" style="margin-top:16px;"><div class="card-header"><div class="card-title">Administradores</div></div><div style="display:flex;gap:8px;flex-wrap:wrap;">${state.members.filter(m => m.isAdmin).map(m => `<span class="size-chip">${esc(m.name)}</span>`).join('') || '<span class="text-dim">Nenhum</span>'}</div><p class="text-dim" style="font-size:12px;margin-top:8px;">Promova ou tire admin no painel do membro (aba Membros → Detalhes).</p></div>`,
    bind(root) {
      root.querySelector('#viewAs')?.addEventListener('change', (e) => { if (e.target.value) sessionStorage.setItem('metralha_view_as', e.target.value); else sessionStorage.removeItem('metralha_view_as'); toast(e.target.value ? `Vendo o painel como ${e.target.value}.` : 'Acesso completo de volta.'); rerender(); });
      root.querySelectorAll('[data-perm]').forEach(c => c.addEventListener('change', () => { const [r, k] = c.dataset.perm.split('::'); state.rolePerms[r][k] = c.checked; if(persist()===false)return; toast(`${r}: ${c.checked ? 'liberado' : 'bloqueado'}.`); }));
      root.querySelector('#roleNew')?.addEventListener('click', () => openModal('Novo cargo', `<form id="nr"><div class="form-group"><label class="form-label">Nome do cargo</label><input class="input" name="n" required placeholder="Ex.: Comunicação"/></div><div class="form-group"><label class="form-label">Copiar permissões de</label><select class="select" name="from"><option value="">Começar só com Início e Agenda</option>${Object.keys(state.rolePerms).map(r => `<option>${esc(r)}</option>`).join('')}</select></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Criar</button></div></form>`, (r) => r.querySelector('#nr').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); const n = String(fd.get('n')).trim(); if (!n || state.rolePerms[n]) { toast('Nome vazio ou já existe.'); return; } state.rolePerms[n] = fd.get('from') ? { ...state.rolePerms[fd.get('from')] } : Object.fromEntries(MODULES.map(([k]) => [k, k === 'dashboard' || k === 'agenda'])); if(persist()===false)return; closeModal(); toast('Cargo criado.'); rerender(); })));
      root.querySelectorAll('[data-rren]').forEach(b => b.addEventListener('click', () => { const old = b.dataset.rren; openModal('Renomear cargo', `<form id="rn"><input class="input" name="n" value="${esc(old)}" required/><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (r) => r.querySelector('#rn').addEventListener('submit', (e) => { e.preventDefault(); const n = String(new FormData(e.target).get('n')).trim(); if (!n || (n !== old && state.rolePerms[n])) return; const v = state.rolePerms[old]; delete state.rolePerms[old]; state.rolePerms[n] = v; state.members.forEach(m => { if (m.roles?.includes(old)) { m.roles = m.roles.map(x => x === old ? n : x); m.role = m.roles.find(x => x !== 'Membro') || 'Membro'; } }); if(persist()===false)return; closeModal(); rerender(); })); }));
      root.querySelectorAll('[data-rdel]').forEach(b => b.addEventListener('click', () => { const r = b.dataset.rdel; confirmDialog(openModal, closeModal, 'Apagar cargo', `Apagar o cargo ${r}? Quem tem esse cargo perde as permissões dele.`, () => { delete state.rolePerms[r]; state.members.forEach(m => { if (m.roles?.includes(r)) { m.roles = m.roles.filter(x => x !== r); if (!m.roles.length) m.roles = ['Membro']; m.role = m.roles.find(x => x !== 'Membro') || 'Membro'; } }); if(persist()===false)return; rerender(); }, 'Apagar'); }));
    }
  };
}
