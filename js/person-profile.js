import { plansOf, cachedPlans, planLink } from './especial-core.js';
// Ficha da pessoa: qualquer nome no painel vira um atalho para ela.
import { esc, fmtBRL } from './store.js';
import { personIndex, personRecord, phoneIndex, dialable } from './person-core.js';
import { pixKeyOf } from './views-receber.js';
import { proofLinks, todayIso, fmtDate, badge, statusBadge, kpi, sum, avatar, openDrawer, closeDrawer, openProofModal } from './ui.js';
import { personKey } from './comprovantes-core.js';

const SKIP = 'a,input,textarea,select,option,label,svg,script,style,h1,.person-head,.person-link,.sheet-table,.subtabs,[contenteditable],.person-phone,.acc-list';
const SPLIT = /(\s+[•·|—–-]\s+|\s*[,;()]\s*)/;

const WA_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.1 5.1 0 0 0 1.1 2.7 11.7 11.7 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>';

const waAnchor = (name, phone, className, label = '') => `<a class="${className}" href="https://wa.me/${phone}" target="_blank" rel="noopener" title="Conversar no WhatsApp" aria-label="WhatsApp de ${esc(name)}">${WA_ICON}${label}</a>`;

/* Cobrança pronta: tudo o que está atrasado desta pessoa numa mensagem só. Quem envia é quem está no painel. */
export function overdueMessage(name, charges, plans, pixKey, today = todayIso()) {
  const lines = charges.filter(c => !c.paid && c.status === 'Atrasado').map(c => ({ cents: Math.round(c.amount * 100), due: c.due,
    text: `${c.item}${c.total > 1 ? ` (parcela ${c.n}/${c.total})` : ''}` }));
  let link = '';
  for (const plan of plans) {
    if (plan.status === 'cancelado') continue;
    for (const part of plan.parcels) {
      if (part.status !== 'pendente' || !(part.due_date < today)) continue;
      lines.push({ cents: part.amount_cents, due: part.due_date, text: `${plan.description} (${part.number ? 'parcela ' + part.number : 'entrada'})` });
      if (plan.link_active && !link) link = planLink(plan.token);
    }
  }
  if (!lines.length) return '';
  lines.sort((a, b) => String(a.due).localeCompare(String(b.due)));
  const total = lines.reduce((n, l) => n + l.cents, 0);
  return `Oi ${String(name).trim().split(/\s+/)[0]}! Tudo bem? Aqui é da Atlética Metralha. Consta em aberto:\n`
    + lines.slice(0, 10).map(l => `• ${l.text}: ${fmtBRL(l.cents / 100)}, venceu em ${fmtDate(l.due)}`).join('\n')
    + (lines.length > 10 ? `\n• e mais ${lines.length - 10} cobrança(s)` : '')
    + (lines.length > 1 ? `\nTotal: ${fmtBRL(total / 100)}` : '')
    + (pixKey ? `\nChave Pix: ${pixKey}` : '') + (link ? `\nLink do parcelamento: ${link}` : '')
    + '\nAssim que pagar, pode me mandar o comprovante por aqui!';
}

/* Quem só existe no parcelamento especial também tem ficha (a lista vem vazia para quem não é do financeiro). */
function index(state) {
  const names = personIndex(state);
  for (const p of cachedPlans()) if (!names.has(personKey(p.person_name))) names.set(personKey(p.person_name), p.person_name);
  return names;
}
function phones_(state, can) {
  const phones = phoneIndex(state, can);
  if (can('financeiro')) for (const p of cachedPlans()) {
    const key = personKey(p.person_name), phone = dialable(p.phone);
    if (phone && !phones.has(key)) phones.set(key, phone);
  }
  return phones;
}

/* O botão fica fora do nome (e fora do botão do nome, quando houver). */
function addWhatsApp(root, phones) {
  for (const link of root.querySelectorAll('.person-link:not([data-wa])')) {
    const phone = phones.get(link.dataset.person);
    if (!phone) continue;
    link.dataset.wa = '1';
    (link.closest('button') || link).insertAdjacentHTML('afterend', waAnchor(link.textContent, phone, 'person-wa'));
  }
}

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

function profileHtml(name, data, can, hasOriginal, phone, pixKey) {
  const money = can('financeiro');
  const c = data.contact;
  const member = data.members[0];
  const open = data.charges.filter(x => !x.paid);
  const debt = money ? overdueMessage(name, data.charges, plansOf(name, personKey), pixKey) : '';
  const personal = money || can('membros') || can('viagens');
  const facts = personal ? [['CPF', c.cpf], ['RG', c.rg], ['E-mail', c.email], ['WhatsApp', phone && phone.slice(2).replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3')], ['Turma', c.turma]].filter(f => f[1]) : [['Turma', c.turma]].filter(f => f[1]);
  const contact = personal || can('lojinha') || can('eventos') || can('esportes');
  const phoneForm = contact ? `<details class="person-phone"><summary>${phone ? 'Trocar número do WhatsApp' : 'Adicionar WhatsApp'}</summary><form data-phone><input class="input" name="phone" type="tel" inputmode="tel" required placeholder="DDD + número" aria-label="Número do WhatsApp"/><button type="submit" class="btn btn-secondary btn-sm">Salvar</button></form></details>` : '';
  const showMoney = x => money || can({ Viagens: 'viagens', Associação: 'membros', Lojinha: 'lojinha', Eventos: 'eventos' }[x.source] || 'financeiro');
  const charges = data.charges.filter(showMoney);
  const chargeRow = x => [esc(x.title), date(x.paid ? x.paidAt : x.due), fmtBRL(x.amount), statusBadge(x.status)];
  const proofs = money ? data.proofs : [];
  const sheetRows = money ? [
    ...data.members.flatMap(m => (m.memberships || []).map(x => [`Associação ${x.planName || x.kind || ''}`, x])),
    ...data.trips.map(({ trip, reg }) => [trip.name, reg]),
    ...data.orders.map(o => [`Pedido: ${typeof o.items === 'string' ? o.items : o.code}`, o]),
    ...data.transactions.map(t => [t.desc, t])
  ].filter(([, x]) => x.proofLinks?.length) : [];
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
    money ? specialSection(name) : '',
    money ? section('Extrato', list(data.transactions, ['Lançamento', 'Data', 'Valor'], t => [esc(t.desc || '—'), date(t.date), fmtBRL(t.amount)])) : '',
    money ? section('Reembolsos', list(data.reimbursements, ['Descrição', 'Valor', 'Situação'], r => [esc(r.desc || '—'), fmtBRL(r.amount), statusBadge(r.status || '—')])) : '',
    money ? section('Comprovantes', list(proofs.map((p, i) => ({ p, i })), ['Referente a', 'Valor', 'Arquivo'], ({ p, i }) => [esc(p.title), fmtBRL(p.amount), `<button type="button" class="btn btn-secondary btn-xs" data-proof="${i}">Ver comprovante</button>`])
      + (data.files.length ? `<p class="text-dim fin-small">Citados na planilha e ainda não enviados: ${data.files.slice(0, 20).map(esc).join(', ')}</p>` : '')
      || (sheetRows.length ? '' : '<p class="text-dim fin-small">Nenhum comprovante enviado.</p>')) : '',
    section('Comprovantes da planilha antiga', list(sheetRows, ['Referente a', 'Arquivo'], ([title, x]) => [esc(title), proofLinks(x.proofLinks)]))
  ].join('');
  const kpis = [money ? kpi('Em aberto', fmtBRL(sum(open, x => x.amount)), `${open.length} cobrança(s)`, open.length ? 'warning' : 'success') : '',
    money ? kpi('Atrasado', fmtBRL(sum(open.filter(x => x.status === 'Atrasado'), x => x.amount)), '', '') : '',
    can('lojinha') || money ? kpi('Pedidos', data.orders.length + data.eventOrders.length) : '', can('viagens') || money ? kpi('Viagens', data.trips.length) : ''].join('');
  return `<div class="person-head">${avatar(name, member?.photo)}<div><h2>${esc(name)}</h2><div>${member?.socio ? badge('Sócio', 'success') : badge('Sem associação ativa')}</div></div>
      <button type="button" class="btn btn-ghost btn-sm" data-close-drawer>Fechar</button></div>
    <div class="pill-btns">${debt && phone ? `<a class="btn btn-primary btn-sm person-collect" href="https://wa.me/${phone}?text=${encodeURIComponent(debt)}" target="_blank" rel="noopener">Cobrar atrasado no WhatsApp</a>` : ''}${hasOriginal ? '<button type="button" class="btn btn-primary btn-sm" data-original>Abrir este registro</button>' : ''}${phone ? waAnchor(name, phone, 'btn btn-success btn-sm', ' Conversar no WhatsApp') : ''}${member && can('membros') ? '<button type="button" class="btn btn-secondary btn-sm" data-manage>Editar cadastro</button>' : ''}</div>
    ${debt && !phone ? '<p class="person-phone">Há pagamento atrasado. Salve o WhatsApp abaixo para cobrar com a mensagem pronta.</p>' : ''}
    ${phoneForm}
    <div class="grid-4 person-kpis">${kpis}</div>
    <div class="drawer-body">${body || '<p class="text-dim">Nada registrado para esta pessoa nas áreas que você acessa.</p>'}</div>
    ${data.similar.length ? section('Nomes parecidos', `<p class="text-dim fin-small">Pode ser a mesma pessoa escrita de outro jeito.</p><div class="pill-btns">${data.similar.map(([key, other]) => `<button type="button" class="btn btn-ghost btn-xs" data-similar="${esc(key)}">${esc(other)}</button>`).join('')}</div>`) : ''}`;
}

/* Parcelamento especial: só aparece para admin e tesouraria (o banco não entrega para outras contas). */
function specialSection(name) {
  const rows = plansOf(name, personKey).flatMap(plan => plan.parcels.map(part => ({ plan, part })));
  if (!rows.length) return '';
  const day = iso => String(iso).split('-').reverse().join('/');
  const status = ({ plan, part }) => part.status === 'pago' ? 'Pago' : plan.status === 'cancelado' ? 'Cancelado' : part.status === 'em_analise' ? 'Conferir' : part.due_date < todayIso() ? 'Atrasado' : 'A vencer';
  return section('Parcelamento especial (Pix)', list(rows, ['Referente a', 'Vencimento', 'Valor', 'Situação'], row => [
    esc(`${row.plan.description} • ${row.part.number ? 'parcela ' + row.part.number : 'entrada'}`), day(row.part.due_date), fmtBRL(row.part.amount_cents / 100), statusBadge(status(row))]));
}

/* getState e getContext vêm do painel; allowed diz quais áreas a pessoa logada pode ver. */
export function mountPersonProfiles({ getState, getContext, allowed, manage }) {
  let queued = false;
  const scan = () => {
    queued = false;
    if (!document.body || document.body.classList.contains('locked')) return;
    const state = getState(), names = index(state), areas = allowed();
    const phones = phones_(state, area => areas.has(area));
    for (const id of ['mainContent', 'modalRoot', 'drawerRoot']) { const root = document.getElementById(id); if (root) { decorate(root, names); addWhatsApp(root, phones); } }
  };
  const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(scan); } };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });

  let passing = false;
  function show(key, original = null) {
    const state = getState(), name = index(state).get(key);
    if (!name) return;
    const data = personRecord(state, key), areas = allowed(), can = area => areas.has(area);
    document.getElementById('modalRoot').classList.remove('over-drawer');
    const phones = phones_(state, can);
    openDrawer(profileHtml(name, data, can, !!original, phones.get(key) || '', pixKeyOf(state)), root => {
      root.classList.add('person-drawer');
      root.dataset.person = key;
      // O botão que era o nome continua acessível por aqui.
      root.querySelector('[data-original]')?.addEventListener('click', () => { closeDrawer(); if (!original.isConnected) return; passing = true; original.click(); passing = false; });
      root.querySelector('[data-phone]')?.addEventListener('submit', event => {
        event.preventDefault();
        const { toast, persist, rerender } = getContext();
        const phone = dialable(new FormData(event.target).get('phone'));
        if (!phone) { toast('Número incompleto. Use DDD + número.'); return; }
        (state.personContacts ||= {})[key] = phone;
        if (persist() === false) return;
        toast('WhatsApp salvo.');
        rerender();
        show(key);
      });
      root.querySelectorAll('[data-similar]').forEach(b => b.addEventListener('click', () => show(b.dataset.similar)));
      root.querySelector('[data-manage]')?.addEventListener('click', () => { closeDrawer(); manage(data.members[0].id); });
      root.querySelectorAll('[data-proof]').forEach(b => b.addEventListener('click', () => {
        const item = data.proofs[Number(b.dataset.proof)];
        document.getElementById('modalRoot').classList.add('over-drawer');
        openProofModal(getContext().openModal, item.proof, { title: 'Comprovante', subtitle: `${name} • ${fmtBRL(item.amount)}` });
      }));
    }, 720);
  }

  /* O nome não precisa de mira: vale o bloco da pessoa (avatar, nome e a linha de baixo) e,
     nas listas em que a linha não faz mais nada, a linha inteira. */
  const personZone = target => {
    if (!target.closest || target.closest('a,button,input,select,textarea,label,summary,[contenteditable],.dash-pend-row')) return null;
    const zone = target.closest('#mainContent td, #mainContent .event-door-person, #mainContent .pick-row, #mainContent .event-door-row, #mainContent .ops-row');
    const links = zone ? zone.querySelectorAll('.person-link') : [];
    if (links.length === 1) return links[0];
    /* Na portaria, o bloco é do titular do ingresso (o primeiro nome); o comprador continua clicável no nome dele. */
    if (zone?.matches('.event-door-person, .event-door-row') && links.length) return links[0];
    const row = target.closest('#mainContent .ledger-table tbody tr');
    const inRow = row ? row.querySelectorAll('.person-link') : [];
    return inRow.length === 1 ? inRow[0] : null;
  };

  const activate = event => {
    if (passing) return;
    // O WhatsApp abre sem acionar a linha onde ele está.
    if (event.target.closest?.('.person-wa')) { event.stopPropagation(); return; }
    const link = event.target.closest?.('.person-link') || (event.type === 'click' ? personZone(event.target) : null);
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
