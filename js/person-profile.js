// Ficha da pessoa: qualquer nome no painel vira um atalho para ela.
import { esc, fmtBRL } from './store.js';
import { fmtDate, badge, statusBadge, kpi, sum, avatar, waLink, onlyDigits, openDrawer, closeDrawer, openProofModal } from './ui.js';
import { personKey } from './comprovantes-core.js';
import { personIndex, personRecord } from './person-core.js';

const SKIP = 'a,input,textarea,select,option,label,svg,script,style,h1,.person-head,.person-link,.sheet-table,.subtabs,[contenteditable]';
const SPLIT = /(\s+[•·|—–-]\s+|\s*[,;()]\s*)/;

function decorate(root, names) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const found = [], own = root.dataset.person; // a própria ficha não vira atalho para ela mesma
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.nodeValue.trim() || node.parentElement.closest(SKIP)) continue;
    // Em botão, só quando o botão é o próprio nome; os demais continuam com a ação deles.
    const button = node.parentElement.closest('button');
    if (button && !names.has(personKey(button.textContent))) continue;
    const parts = node.nodeValue.split(SPLIT);
    if (parts.some(p => names.has(personKey(p)) && personKey(p) !== own)) found.push([node, parts]);
  }
  for (const [node, parts] of found) {
    node.replaceWith(...parts.map(part => {
      const key = personKey(part);
      if (!names.has(key) || key === own) return document.createTextNode(part);
      const span = document.createElement('span');
      span.className = 'person-link';
      span.dataset.person = key;
      span.setAttribute('role', 'button');
      span.tabIndex = 0;
      span.title = 'Ver ficha';
      span.textContent = part;
      return span;
    }));
  }
}

const date = v => v ? fmtDate(String(v).slice(0, 10)) : '—';
const table = (head, rows) => `<div class="table-wrap"><table class="data-table fin-receivable-table"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(cells => `<tr>${cells.map((c, i) => `<td data-label="${head[i]}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const section = (title, body) => body ? `<section class="person-section"><div class="card-title">${title}</div>${body}</section>` : '';
const list = (items, head, row) => items.length ? table(head, items.map(row)) : '';

function profileHtml(name, data, can, hasOriginal) {
  const money = can('financeiro');
  const c = data.contact;
  const member = data.members[0];
  const open = data.charges.filter(x => !x.paid);
  const personal = money || can('membros') || can('viagens');
  const facts = personal ? [['CPF', c.cpf], ['RG', c.rg], ['E-mail', c.email], ['WhatsApp', c.phone], ['Turma', c.turma]].filter(f => f[1]) : [['Turma', c.turma]].filter(f => f[1]);
  const phone = onlyDigits(c.phone);
  const showMoney = x => money || can({ Viagens: 'viagens', Associação: 'membros', Lojinha: 'lojinha', Eventos: 'eventos' }[x.source] || 'financeiro');
  const charges = data.charges.filter(showMoney);
  const chargeRow = x => [esc(x.title), date(x.paid ? x.paidAt : x.due), fmtBRL(x.amount), statusBadge(x.status)];
  const proofs = money ? data.proofs : [];
  const body = [
    facts.length ? `<dl class="person-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : '',
    section('Em aberto', list(charges.filter(x => !x.paid), ['Referente a', 'Vencimento', 'Valor', 'Situação'], chargeRow)),
    section('Já pago', list(charges.filter(x => x.paid), ['Referente a', 'Pago em', 'Valor', 'Situação'], chargeRow)),
    can('membros') || money ? section('Associação', list(data.members, ['Plano', 'Validade', 'Situação'], m => [esc(m.plan || (m.memberships?.at(-1)?.planName) || '—'), date(m.validUntil || m.memberships?.at(-1)?.end), statusBadge(m.status || (m.socio ? 'Ativo' : 'Não sócio'))])
      + list(data.members.flatMap(m => m.memberships || []), ['Período', 'Plano', 'Valor'], p => [`${date(p.start)} a ${date(p.end)}`, esc(p.planName || p.kind || '—'), fmtBRL(p.amount)])) : '',
    can('viagens') || money ? section('Viagens', list(data.trips, ['Viagem', 'Lote', 'Pacote e pago', 'Situação'], ({ trip, reg, paid }) => [
      `${esc(trip.name)}${reg.notes ? `<div class="text-dim fin-small">${esc(reg.notes)}</div>` : ''}${reg.busExtraAmount ? `<div class="text-dim fin-small">Ônibus ${fmtBRL(reg.busExtraAmount)}: ${esc(reg.busExtraStatus || '—')}</div>` : ''}`,
      esc([reg.lot, reg.category].filter(Boolean).join(' • ') || '—'), `${fmtBRL(reg.amount)}<div class="text-dim fin-small">pago ${fmtBRL(paid)}</div>`, statusBadge(reg.status || '—')])
      + list(data.dayUse, ['Responsável por', 'Viagem'], ({ trip, reg }) => [esc(reg.name), esc(trip.name)])) : '',
    can('lojinha') || money ? section('Pedidos da loja', list(data.orders, ['Itens', 'Data', 'Total', 'Situação'], o => [esc(Array.isArray(o.items) ? o.items.map(i => `${i.qty || 1}x ${i.name}`).join(', ') : o.items || o.code || '—'), date(o.date || o.createdAt), fmtBRL(o.total), statusBadge(o.status || '—')])) : '',
    can('eventos') || money ? section('Eventos e ingressos', list(data.eventOrders, ['Evento', 'Ingressos', 'Total', 'Situação'], ({ event, order }) => [esc(event.name), String((order.tickets || []).length), fmtBRL(order.total), statusBadge(order.status || '—')])) : '',
    can('esportes') ? section('Esportes', list(data.athletes, ['Atleta', 'Times'], a => [esc(a.name), String((a.teamIds || []).length)])) : '',
    money ? section('Extrato', list(data.transactions, ['Lançamento', 'Data', 'Valor'], t => [esc(t.desc || '—'), date(t.date), fmtBRL(t.amount)])) : '',
    money ? section('Reembolsos', list(data.reimbursements, ['Descrição', 'Valor', 'Situação'], r => [esc(r.desc || '—'), fmtBRL(r.amount), statusBadge(r.status || '—')])) : '',
    money ? section('Comprovantes', list(proofs.map((p, i) => ({ p, i })), ['Referente a', 'Valor', 'Arquivo'], ({ p, i }) => [esc(p.title), fmtBRL(p.amount), `<button type="button" class="btn btn-secondary btn-xs" data-proof="${i}">Ver comprovante</button>`])
      + (data.files.length ? `<p class="text-dim fin-small">Citados na planilha e ainda não enviados: ${data.files.slice(0, 20).map(esc).join(', ')}</p>` : '')
      || '<p class="text-dim fin-small">Nenhum comprovante enviado.</p>') : ''
  ].join('');
  const kpis = [money ? kpi('Em aberto', fmtBRL(sum(open, x => x.amount)), `${open.length} cobrança(s)`, open.length ? 'warning' : 'success') : '',
    money ? kpi('Atrasado', fmtBRL(sum(open.filter(x => x.status === 'Atrasado'), x => x.amount)), '', '') : '',
    can('lojinha') || money ? kpi('Pedidos', data.orders.length + data.eventOrders.length) : '', can('viagens') || money ? kpi('Viagens', data.trips.length) : ''].join('');
  return `<div class="person-head">${avatar(name, member?.photo)}<div><h2>${esc(name)}</h2><div>${member?.socio ? badge('Sócio', 'success') : badge('Sem associação ativa')}</div></div>
      <button type="button" class="btn btn-ghost btn-sm" data-close-drawer>Fechar</button></div>
    <div class="pill-btns">${hasOriginal ? '<button type="button" class="btn btn-primary btn-sm" data-original>Abrir este registro</button>' : ''}${phone.length >= 10 && personal ? `<a class="btn btn-secondary btn-sm" href="${esc(waLink(phone))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}${member && can('membros') ? '<button type="button" class="btn btn-secondary btn-sm" data-manage>Editar cadastro</button>' : ''}</div>
    <div class="grid-4 person-kpis">${kpis}</div>
    <div class="drawer-body">${body || '<p class="text-dim">Nada registrado para esta pessoa nas áreas que você acessa.</p>'}</div>
    ${data.similar.length ? section('Nomes parecidos', `<p class="text-dim fin-small">Pode ser a mesma pessoa escrita de outro jeito.</p><div class="pill-btns">${data.similar.map(([key, other]) => `<button type="button" class="btn btn-ghost btn-xs" data-similar="${esc(key)}">${esc(other)}</button>`).join('')}</div>`) : ''}`;
}

/* getState e getContext vêm do painel; allowed diz quais áreas a pessoa logada pode ver. */
export function mountPersonProfiles({ getState, getContext, allowed, manage }) {
  let queued = false;
  const scan = () => {
    queued = false;
    if (!document.body || document.body.classList.contains('locked')) return;
    const names = personIndex(getState());
    for (const id of ['mainContent', 'modalRoot', 'drawerRoot']) { const root = document.getElementById(id); if (root) decorate(root, names); }
  };
  const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(scan); } };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });

  let passing = false;
  function show(key, original = null) {
    const state = getState(), name = personIndex(state).get(key);
    if (!name) return;
    const data = personRecord(state, key), areas = allowed(), can = area => areas.has(area);
    document.getElementById('modalRoot').classList.remove('over-drawer');
    openDrawer(profileHtml(name, data, can, !!original), root => {
      root.classList.add('person-drawer');
      root.dataset.person = key;
      // O botão que era o nome continua acessível por aqui.
      root.querySelector('[data-original]')?.addEventListener('click', () => { closeDrawer(); if (!original.isConnected) return; passing = true; original.click(); passing = false; });
      root.querySelectorAll('[data-similar]').forEach(b => b.addEventListener('click', () => show(b.dataset.similar)));
      root.querySelector('[data-manage]')?.addEventListener('click', () => { closeDrawer(); manage(data.members[0].id); });
      root.querySelectorAll('[data-proof]').forEach(b => b.addEventListener('click', () => {
        const item = data.proofs[Number(b.dataset.proof)];
        document.getElementById('modalRoot').classList.add('over-drawer');
        openProofModal(getContext().openModal, item.proof, { title: 'Comprovante', subtitle: `${name} • ${fmtBRL(item.amount)}` });
      }));
    }, 720);
  }

  const activate = event => {
    if (passing) return;
    const link = event.target.closest?.('.person-link');
    if (!link || (event.type === 'keydown' && !['Enter', ' '].includes(event.key))) return;
    event.preventDefault();
    event.stopPropagation();
    show(link.dataset.person, link.closest('button'));
  };
  document.addEventListener('click', activate, true);
  document.addEventListener('keydown', activate, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented && document.querySelector('.person-drawer') && document.getElementById('modalRoot').classList.contains('hidden')) closeDrawer(); });
  window.addEventListener('hashchange', closeDrawer);
  schedule();
}
