import { remoteLogin, remoteLogout } from './public-data.js';
import {pickedQty,orderBalance,orderStage,pickupAvailable} from './shop-core.js';
import { ticketUrl } from './events-core.js';
/* Área do associado no site público: entrar com o código da carteirinha (ou e-mail) + WhatsApp cadastrado,
   carteirinha digital com QR de validação, benefícios e parceiros, e tudo o que a pessoa comprou:
   pedidos da Lojinha, ingressos e inscrições em viagens (deste aparelho e os ligados ao cadastro). */
import { esc, fmtBRL, renderQrSvg, saveState } from './store.js';
import { memberStatus, findMemberByCard, perksList, planLabel } from './members-core.js';
import { myTickets } from './public-events.js';
import { myTripRegs } from './public-trips.js';
import { regDue, regPaid, regTotal, tripDateLabel, docStatus } from './trips-core.js';
import { eventDateLabel, orderFinance } from './events-core.js';

const KEY = 'metralha_member_session';
const digits = (s) => String(s || '').replace(/\D/g, '');
const low = (s) => String(s || '').trim().toLowerCase();
const fmtD = (v) => { const s = String(v || ''); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10).split('-').reverse().join('/') : s; };
const myOrderIds = () => { try { return JSON.parse(localStorage.getItem('metralha_my_orders') || '[]'); } catch { return []; } };

export function getSession() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } }
export function sessionMember(state) {
  const s = getSession(); if (!s?.memberId) return null;
  const m = (state.members || []).find(x => x.id === s.memberId);
  return m && m.status !== 'Recusado' ? m : null;
}
export const discountActive = (state) => { const m = sessionMember(state); return !!m && memberStatus(m) === 'Ativo'; };
export function logout() { localStorage.removeItem(KEY); remoteLogout(); }
export function loginAs(m) { try { localStorage.setItem(KEY, JSON.stringify({ memberId: m.id, at: new Date().toISOString() })); return true; } catch { return false; } }

/* Confere identificação (carteirinha ou e-mail) + WhatsApp (últimos 8 dígitos). */
export function tryLogin(state, ident, phone) {
  const id = String(ident || '').trim(); const ph = digits(phone);
  if (!id || ph.length < 8) return { error: 'Informe a carteirinha (ou e-mail) e o WhatsApp com DDD.' };
  const m = id.includes('@') ? (state.members || []).find(x => low(x.email) === low(id)) : findMemberByCard(state, id);
  if (!m || digits(m.phone).slice(-8) !== ph.slice(-8)) return { error: 'Não encontramos um cadastro com esses dados. Confira o código e o WhatsApp informado na associação.' };
  if (m.status === 'Recusado') return { error: 'Seu pedido de associação foi recusado. Fale com a diretoria pelo WhatsApp.' };
  if (!loginAs(m)) return { error: 'Não foi possível salvar sua sessão neste navegador. Confira o armazenamento e tente novamente.' }; return { member: m };
}

const sameBuyer = (m, o) => !!m && ((m.email && low(o.email) === low(m.email)) || (m.cpf && digits(o.cpf) && digits(o.cpf) === digits(m.cpf)) || (digits(m.phone).length >= 8 && digits(o.whatsapp || o.phone).replace(/^55(?=\d{10,11}$)/,'') === digits(m.phone).replace(/^55(?=\d{10,11}$)/,'')));

export function myShopOrders(state, m) {
  const ids = new Set(myOrderIds());
  return (state.orders || []).filter(o => m ? sameBuyer(m,o) : ids.has(o.id)).sort((a, b) => String(b.createdAt || b.date || '').localeCompare(String(a.createdAt || a.date || '')));
}
export function myEventTickets(state, m) {
  const seen = new Set(); const out = [];const holder=(tk)=>!!m?.cpf&&digits(tk.cpf)===digits(m.cpf);const permitted=(o,tk)=>tk.transferredAt?holder(tk):sameBuyer(m,o)||holder(tk);
  for (const t of myTickets()) { seen.add(t.code); const ev = (state.events || []).find(e => e.id === t.eventId); const o = ev?.orders?.find(x => x.id === t.orderId); const tk = o?.tickets?.find(x => x.code === t.code); if(!tk||!o||(m&&!permitted(o,tk)))continue;out.push({ ...t, status: o?.status || t.status, checkedInAt: tk?.checkedInAt || '', evStatus: ev ? eventDateLabel(ev) : t.eventDate }); }
  if (m) for (const ev of state.events || []) for (const o of ev.orders || []) for (const tk of o.tickets || []) if (!seen.has(tk.code)&&permitted(o,tk)) { seen.add(tk.code); out.push({ orderId: o.id, eventId: ev.id, eventName: ev.name, eventDate: eventDateLabel(ev), code: tk.code, holder: tk.holder, typeName: tk.typeName, lotName: tk.lotName, status: o.status, checkedInAt: tk.checkedInAt || '' }); }
  return out;
}
export function myTrips(state, m) {
  const out = []; const seen = new Set();
  for (const x of myTripRegs()) { const t = (state.trips || []).find(y => y.id === x.tripId); const r = t?.registrations?.find(y => y.id === x.regId); if (t && r && (!m||sameBuyer(m,r)) && !seen.has(r.id)) { seen.add(r.id); out.push({ t, r }); } }
  if (m) for (const t of state.trips || []) for (const r of t.registrations || []) if (!seen.has(r.id) && sameBuyer(m, r)) { seen.add(r.id); out.push({ t, r }); }
  return out;
}

const pill = (txt, color, bg) => `<span class="sf-acc-pill" style="color:${color};background:${bg};">${esc(txt)}</span>`;
const STATUS_PILL = {
  Ativo: ['Associado ativo', '#047857', '#d1fae5'], Vencido: ['Associação vencida', '#b45309', '#fef3c7'], Revogado: ['Carteirinha revogada', '#b91c1c', '#fee2e2'],
  Pendente: ['Aguardando aprovação', '#1d4ed8', '#dbeafe'], 'Não sócio': ['Não associado', '#475569', '#e2e8f0']
};
const orderPill = (s) => s === 'Aprovado' || s === 'Confirmada' ? pill(s, '#047857', '#d1fae5') : s === 'Pendente' ? pill('Aguardando pagamento', '#b45309', '#fef3c7') : /Cancel|Recus|Estorn/.test(s) ? pill(s, '#b91c1c', '#fee2e2') : pill(s || '—', '#475569', '#e2e8f0');

function cardHtml(state, m) {
  const st = memberStatus(m); const [label, c, bg] = STATUS_PILL[st] || STATUS_PILL['Não sócio'];
  const plan = (state.plans || []).find(p => p.id === m.planId) || (state.plans || []).find(p => p.name === m.plan);
  const link = `${location.origin}/?validar=${encodeURIComponent(m.cardCode || '')}`;
  const partners = (state.partners || []).filter(p => p.active !== false && p.showOnStore !== false);
  const daysLeft = m.validUntil && /^\d{4}/.test(m.validUntil) ? Math.ceil((new Date(m.validUntil + 'T23:59:59') - new Date()) / 86400000) : null;
  return `
    <div class="sf-mcard ${st === 'Ativo' ? '' : 'off'}">
      <div class="sf-mcard-top"><span>🦁 A.A.A.P.H.K. • METRALHA</span>${pill(label, c, bg)}</div>
      <div class="sf-mcard-body">
        <div style="min-width:0;">
          <div class="sf-mcard-name">${esc(m.name)}</div>
          <div class="sf-mcard-sub">${esc(m.plan || 'Sem plano')}${m.turma ? ' • ' + esc(m.turma) : ''}</div>
          <div class="sf-mcard-code">${esc(m.cardCode || 'carteirinha sai após a aprovação')}</div>
          <div class="sf-mcard-sub">${m.validUntil ? 'Válida até ' + esc(fmtD(m.validUntil)) : ''}${m.since ? ' • sócio desde ' + esc(fmtD(m.since)) : ''}</div>
        </div>
        ${m.cardCode && st === 'Ativo' ? `<div class="sf-mcard-qr">${renderQrSvg(link, 104)}</div>` : ''}
      </div>
    </div>
    ${st === 'Ativo' && daysLeft !== null && daysLeft <= 30 ? `<div class="sf-acc-note warn">Sua associação vence em ${daysLeft} dia${daysLeft === 1 ? '' : 's'}. <a href="#" data-acc-renew>Renovar agora</a></div>` : ''}
    ${st === 'Vencido' ? `<div class="sf-acc-note warn">Sua associação venceu. Renove para voltar a ter desconto na loja, nos eventos e nas viagens. <a href="#" data-acc-renew>Ver planos</a></div>` : ''}
    ${st === 'Pendente' ? `<div class="sf-acc-note">Recebemos seu pedido${m.plan ? ` do plano <strong>${esc(m.plan)}</strong>` : ''}. A diretoria confere o pagamento${plan?.requireProof ? ' e o atestado' : ''} e a carteirinha aparece aqui.</div>` : ''}
    ${st === 'Não sócio' ? `<div class="sf-acc-note">Você ainda não é associado. Com a carteirinha da Metralha você paga menos na Lojinha, nos ingressos e nas viagens, e ganha cupom nos parceiros. <a href="#" data-acc-renew>Quero ser sócio →</a></div>` : ''}
    ${st === 'Revogado' ? `<div class="sf-acc-note warn">Esta carteirinha foi revogada pela diretoria. Fale com a gente pelo WhatsApp.</div>` : ''}
    ${st === 'Ativo' ? `<div class="sf-acc-actions"><button class="sf-btn sf-btn-outline sf-btn-sm" data-acc-copy="${esc(m.cardCode || '')}">Copiar código</button><button class="sf-btn sf-btn-outline sf-btn-sm" data-acc-copy="${esc(link)}">Copiar link de validação</button></div>
      <p class="sf-small" style="margin-top:6px;">Mostre o QR no parceiro ou na portaria: a leitura confirma na hora se a carteirinha está válida.</p>` : ''}
    ${plan ? `<h4 class="sf-acc-h">Seus benefícios • ${esc(plan.name)}</h4><div class="sf-small" style="margin-bottom:6px;">${esc(planLabel(plan))}</div><ul class="sf-perks">${perksList(plan).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${partners.length ? `<h4 class="sf-acc-h">Parceiros do Leão</h4><div class="sf-acc-partners">${partners.map(p => `<div class="sf-acc-partner">${p.logo ? `<img src="${esc(p.logo)}" alt=""/>` : `<span class="sf-acc-plogo sf-mono">${esc(p.name.replace(/[^A-Za-zÀ-ú ]/g, ' ').split(/\s+/).filter(w => w.length > 2).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '🤝')}</span>`}<div style="min-width:0;"><strong>${esc(p.name)}</strong><div class="sf-small">${esc(p.benefit || '')}</div>${st === 'Ativo' && p.coupon ? `<button class="sf-acc-coupon" data-acc-copy="${esc(p.coupon)}">Cupom ${esc(p.coupon)} ⧉</button>` : p.coupon ? '<div class="sf-small" style="color:#b45309;">Cupom liberado para associados ativos</div>' : ''}</div></div>`).join('')}</div>` : ''}`;
}

function ordersHtml(state, m) {
  const list = myShopOrders(state, m);
  if (!list.length) return `<div class="sf-acc-empty">🛍️<p>Nenhum pedido da Lojinha ainda.</p><button class="sf-btn sf-btn-primary sf-btn-sm" data-acc-tab-go="loja">Ver a Lojinha</button></div>`;
  return list.slice(0, 30).map(o => { const li = o.lineItems || []; const picked=li.reduce((s,x)=>s+pickedQty(x),0), total=li.reduce((s,x)=>s+Number(x.qty||0),0); return `
    <div class="sf-acc-row">
      <div style="min-width:0;flex:1;"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;"><strong>#${esc(o.code || o.id)}</strong>${orderPill(o.status)}${o.status==='Aprovado'?pill(orderStage(state,o),'#475569','#e2e8f0'):''}</div>
        <div class="sf-small">${esc(o.items || li.map(x => `${x.qty}x ${x.name}`).join(', '))}</div>
        <div class="sf-small">${esc(fmtD(o.date || o.createdAt))}${o.payment ? ' • ' + esc(o.payment) : ''}${o.status === 'Aprovado' && li.length ? ` • retirada ${picked}/${total} unidades` : ''}${o.reason ? ' • ' + esc(o.reason) : ''}</div>
        ${o.status === 'Aprovado' && li.length && picked < total ? `<div class="sf-acc-progress"><span style="width:${Math.round(picked / total * 100)}%"></span></div>` : ''}
      </div>
      <div style="text-align:right"><strong class="tabular">${fmtBRL(o.total)}</strong>${o.status==='Aprovado'&&picked<total&&orderBalance(o)===0?`<div style="margin-top:8px;display:inline-block;background:white;padding:5px">${renderQrSvg('METRALHA-RETIRADA:'+o.code,72)}</div><div class="sf-small">Código de retirada</div>`:''}</div>
    </div>`; }).join('');
}

function ticketsHtml(state, m) {
  const list = myEventTickets(state, m);
  if (!list.length) return `<div class="sf-acc-empty">🎟️<p>Você ainda não tem ingressos.</p><button class="sf-btn sf-btn-primary sf-btn-sm" data-acc-tab-go="eventos">Ver eventos</button></div>`;
  return `<div class="sf-acc-tickets">${list.map(t => { const ok = t.status === 'Aprovado'; return `
    <div class="sf-acc-ticket ${ok ? '' : 'off'}">
      <div style="min-width:0;flex:1;"><div class="sf-small" style="text-transform:uppercase;font-weight:700;color:var(--red);">${esc(t.eventDate || '')}</div><strong>${esc(t.eventName)}</strong>
        <div class="sf-small">${esc(t.typeName || '')}${t.lotName ? ' • ' + esc(t.lotName) : ''} • ${esc(t.holder || '')}</div>
        <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;">${t.checkedInAt ? pill('Check-in feito', '#475569', '#e2e8f0') : orderPill(t.status)}<code class="sf-small">${esc(t.code)}</code></div></div>
      ${ok && !t.checkedInAt ? `<div class="sf-mcard-qr light">${renderQrSvg(ticketUrl({ id: t.eventId }, t), 84)}</div>` : ''}
    </div>`; }).join('')}</div>`;
}

function tripsHtml(state, m) {
  const list = myTrips(state, m);
  if (!list.length) return `<div class="sf-acc-empty">🚌<p>Nenhuma inscrição em viagem.</p><button class="sf-btn sf-btn-primary sf-btn-sm" data-acc-tab-go="viagens">Ver viagens</button></div>`;
  return list.map(({ t, r }) => { const due = regDue(r); const paid = regPaid(r); const docs = Object.values(r.docs || {}); const refused = docs.filter(d => d?.status === 'Recusado').length; return `
    <div class="sf-acc-row" style="align-items:flex-start;">
      <div style="min-width:0;flex:1;"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;"><strong>${esc(t.name)}</strong>${orderPill(r.status)}</div>
        <div class="sf-small">${esc(tripDateLabel(t))} • inscrição ${esc(r.code || '')}${r.seat ? ' • assento ' + esc(r.seat) : ''}</div>
        <div class="sf-small">Pago ${fmtBRL(paid)} de ${fmtBRL(regTotal(r))}${due > 0.009 ? ` • <strong style="color:#b45309;">falta ${fmtBRL(due)}</strong>` : ' • quitado ✓'}</div>
        ${refused ? `<div class="sf-small" style="color:#b91c1c;font-weight:700;">${refused} documento${refused > 1 ? 's' : ''} recusado${refused > 1 ? 's' : ''}: reenvie na página da viagem.</div>` : ''}
      </div>
      <a class="sf-btn sf-btn-outline sf-btn-sm" href="/?viagem=${encodeURIComponent(t.id)}">Abrir</a>
    </div>`; }).join('');
}

function dataHtml(m) {
  return `<form id="accDataForm">
    <div class="sf-grid-2"><div class="sf-form-group"><label>Nome</label><input class="sf-input" name="name" value="${esc(m.name)}" required/></div><div class="sf-form-group"><label>Turma</label><input class="sf-input" name="turma" value="${esc(m.turma || '')}"/></div></div>
    <div class="sf-grid-2"><div class="sf-form-group"><label>E-mail</label><input class="sf-input" type="email" name="email" value="${esc(m.email || '')}" required/></div><div class="sf-form-group"><label>WhatsApp</label><input class="sf-input" value="${esc(m.phone || '')}" disabled/><span class="field-help">Para trocar o WhatsApp, fale com a diretoria (ele é sua senha de acesso).</span></div></div>
    <button class="sf-btn sf-btn-primary sf-btn-sm">Salvar meus dados</button>
  </form>`;
}

const accRow=(title,detail,action='')=>`<div class="sf-acc-row"><div style="min-width:0;flex:1"><strong>${esc(title)}</strong><div class="sf-small" style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(detail)}</div></div>${action}</div>`;
const athleteMatches=(state,m)=>(state.athletes||[]).filter(a=>sameBuyer(m,a));
export function portalSummary(state,m){
 const orders=myShopOrders(state,m), tickets=myEventTickets(state,m), trips=myTrips(state,m);
 const payments=[...orders.filter(o=>['Aprovado','Pendente'].includes(o.status)&&orderBalance(o)>0).map(o=>({title:'Pedido #'+(o.code||o.id),due:orderBalance(o),tab:'compras'})),...(state.events||[]).flatMap(e=>(e.orders||[]).filter(o=>sameBuyer(m,o)&&['Aprovado','Pendente'].includes(o.status)&&orderFinance(o).remaining>0).map(o=>({title:e.name,due:orderFinance(o).remaining,url:'/?evento='+encodeURIComponent(e.id)}))),...trips.filter(({r})=>['Confirmada','Pendente'].includes(r.status)&&regDue(r)>0).map(({t,r})=>({title:t.name,due:regDue(r),url:'/?viagem='+encodeURIComponent(t.id)}))];
 const athlete=athleteMatches(state,m),teams=(state.sports||[]).filter(t=>athlete.some(a=>a.teamIds?.includes(t.id))),today=new Date().toLocaleDateString('sv-SE');
 const notices=(state.institution?.notices||[]).filter(n=>n.status==='Publicado'&&(!n.start||n.start<=today)&&(!n.end||n.end>=today)&&(n.audience==='Todos cadastrados'||n.audience==='Sócios ativos'&&memberStatus(m)==='Ativo'||n.audience==='Atletas'&&athlete.length)).sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
 return {orders,tickets,trips,payments,teams,athlete,notices};
}
function portalHtml(state,m,tab){
 const p=portalSummary(state,m);
 const jump=(tab,label)=>`<button class="sf-btn sf-btn-outline sf-btn-sm" data-acc-tab="${tab}">${label}</button>`;
 const payRows=p.payments.map(x=>accRow(x.title,'Saldo pendente: '+fmtBRL(x.due),x.url?`<a class="sf-btn sf-btn-outline sf-btn-sm" href="${esc(x.url)}">Abrir</a>`:jump(x.tab,'Abrir')));
 const docs=p.trips.filter(({r})=>r.status!=='Cancelada').flatMap(({t,r})=>(t.requiredDocs||[]).map(d=>accRow(t.name+' — '+d.label,(r.docs?.[d.id]?.status||'Não enviado')+(d.required?' • obrigatório':''),`<a class="sf-btn sf-btn-outline sf-btn-sm" href="/?viagem=${encodeURIComponent(t.id)}">Ver viagem</a>`)));
 if(tab==='pagamentos')return `<div class="sf-acc-note">Saldo registrado no ambiente de demonstração: <strong>${fmtBRL(p.payments.reduce((s,x)=>s+x.due,0))}</strong>. Nenhuma cobrança real.</div>${payRows.join('')||'<div class="sf-acc-empty">Nenhum saldo pendente.</div>'}`;
 if(tab==='documentos')return docs.join('')||'<div class="sf-acc-empty">Nenhuma exigência documental nas suas inscrições.</div>';
 if(tab==='treinos')return p.teams.map(t=>{const days=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'],ids=p.athlete.map(a=>a.id),train=(t.trainings||[]).filter(x=>!x.cancelled&&x.attendanceRecorded!==false&&x.date<=new Date().toLocaleDateString('sv-SE')),present=train.filter(x=>x.presentIds?.some(id=>ids.includes(id))).length;return accRow(t.name,(t.schedule||[]).map(s=>days[s.weekday]+' '+s.start+'–'+(s.end||'')).join(' • ')+'\n'+(t.location||'Local a confirmar')+' • '+(train.length?present+'/'+train.length+' presenças registradas':'Sem chamadas'),`<button class="sf-btn sf-btn-outline sf-btn-sm" data-acc-tab-go="modalidades">Modalidades</button>`);}).join('')||'<div class="sf-acc-empty">Você ainda não está inscrito em uma modalidade. <button class="sf-btn sf-btn-primary sf-btn-sm" data-acc-tab-go="modalidades">Ver modalidades</button></div>';
 if(tab==='comunicados')return p.notices.map(n=>accRow(n.name,n.text||'')).join('')||'<div class="sf-acc-empty">Nenhum comunicado disponível.</div>';
 return `<div class="sf-portal-grid">${[['Carteirinha',memberStatus(m),'carteirinha'],['Compras',p.orders.length,'compras'],['Ingressos',p.tickets.length,'ingressos'],['Viagens',p.trips.length,'viagens'],['Pagamentos',p.payments.length+' pendência(s)','pagamentos'],['Documentos',p.trips.filter(({t,r})=>docStatus(t,r)!=='Aprovado'&&r.status!=='Cancelada').length+' viagem(ns)','documentos'],['Modalidades',p.teams.length,'treinos'],['Comunicados',p.notices.length,'comunicados']].map(([l,v,k])=>`<button class="sf-portal-tile" data-acc-tab="${k}"><span>${esc(l)}</span><strong>${esc(v)}</strong></button>`).join('')}</div>${p.notices.length?`<h4 class="sf-acc-h">Comunicados recentes</h4>${p.notices.slice(0,3).map(n=>accRow(n.name,n.text)).join('')}`:''}`;
}

/* api: { state, openModal, closeModal, toast, onChange, setTab } */
export function openAccount(api, tab = 'resumo') {
  const { state, openModal, closeModal, toast, onChange, setTab } = api;
  const m = sessionMember(state);
  if (!m) return tab==='compras'?openGuest(api,'compras'):openLogin(api);
  const nOrders = myShopOrders(state, m).length, nT = myEventTickets(state, m).length, nTr = myTrips(state, m).length;
  const tabs = [['resumo','Início'],['carteirinha', 'Carteirinha'], ['compras', `Compras${nOrders ? ` (${nOrders})` : ''}`], ['ingressos', `Ingressos${nT ? ` (${nT})` : ''}`], ['viagens', `Viagens${nTr ? ` (${nTr})` : ''}`], ['pagamentos','Pagamentos'],['documentos','Documentos'],['treinos','Treinos'],['comunicados','Comunicados'],['dados', 'Meus dados']];
  const body = tab === 'compras' ? ordersHtml(state, m) : tab === 'ingressos' ? ticketsHtml(state, m) : tab === 'viagens' ? tripsHtml(state, m) : tab === 'dados' ? dataHtml(m) : tab==='carteirinha'?cardHtml(state,m):portalHtml(state,m,tab);
  openModal(`Olá, ${esc(String(m.name).split(' ')[0])} 👋`, `
    <div class="sf-acc-tabs">${tabs.map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-acc-tab="${k}">${l}</button>`).join('')}</div>
    <div class="sf-acc-body">${body}</div>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:18px;border-top:1px solid #eee;padding-top:12px;"><span class="sf-small">Conectado como ${esc(m.cardCode || m.email || '')}</span><button class="sf-btn sf-btn-outline sf-btn-sm" id="accLogout">Sair</button></div>
  `, (r) => {
    r.querySelectorAll('[data-acc-tab]').forEach(b => b.addEventListener('click', () => openAccount(api, b.dataset.accTab)));
    r.querySelectorAll('[data-acc-tab-go]').forEach(b => b.addEventListener('click', () => { closeModal(); setTab(b.dataset.accTabGo); }));
    r.querySelectorAll('[data-acc-renew]').forEach(b => b.addEventListener('click', (e) => { e.preventDefault(); closeModal(); setTab('associado'); }));
    r.querySelectorAll('[data-acc-copy]').forEach(b => b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(b.dataset.accCopy); toast('Copiado!'); } catch { toast(b.dataset.accCopy); } }));
    r.querySelector('#accLogout').addEventListener('click', () => { logout(); closeModal(); onChange(); toast('Você saiu da área do associado.'); });
    r.querySelector('#accDataForm')?.addEventListener('submit', (e) => {
      e.preventDefault(); const fd = new FormData(e.target);
      const email=low(fd.get('email'));if((state.members||[]).some(x=>x!==m&&low(x.email)===email))return toast('E-mail já cadastrado.');const old={name:m.name,turma:m.turma,email:m.email,history:[...(m.history||[])]};m.name = String(fd.get('name')).trim() || m.name; m.turma = String(fd.get('turma') || '').trim(); m.email = low(fd.get('email')) || m.email;
      (m.history = m.history || []).unshift({ at: new Date().toISOString(), text: 'Atualizou os próprios dados pelo site', by: 'site' });
      if(!saveState(state)){Object.assign(m,old);return toast('Não foi possível salvar. Recarregue e tente novamente.');} onChange(); toast('Dados atualizados.'); openAccount(api, 'dados');
    });
  });
}

export function openLogin(api, { reason = '' } = {}) {
  const { state, openModal, closeModal, toast, onChange, setTab } = api;
  const guestOrders = myShopOrders(state, null).length + myTickets().length + myTripRegs().length;
  openModal('Área do associado', `
    ${reason ? `<div class="sf-acc-note">${esc(reason)}</div>` : ''}
    <form id="accLoginForm">
      <div class="sf-form-group"><label>Código da carteirinha ou e-mail</label><input class="sf-input" name="ident" required placeholder="AAAPHK-2026-0001-XXXX ou seu@email.com" autocomplete="username"/></div>
      <div class="sf-form-group"><label>WhatsApp cadastrado</label><input class="sf-input" name="phone" required placeholder="(65) 99999-9999" inputmode="tel"/><span class="field-help">O mesmo número informado na associação. Ele confirma que é você.</span></div>
      <div id="accLoginErr" class="sf-acc-err" hidden></div>
      <button class="sf-btn sf-btn-primary" style="width:100%;">Entrar</button>
    </form>
    <div class="sf-acc-split"><span>ou</span></div>
    <div style="display:grid;gap:8px;">
      <button class="sf-btn sf-btn-outline" id="accGoPlans">Quero me associar 🦁</button>
      ${guestOrders ? `<button class="sf-btn sf-btn-outline" id="accGuest">Ver compras feitas neste aparelho (${guestOrders})</button>` : ''}
    </div>
  `, (r) => {
    r.querySelector('#accLoginForm').addEventListener('submit', async (e) => {
      e.preventDefault(); const fd = new FormData(e.target);
      const show = msg => { const el = r.querySelector('#accLoginErr'); el.textContent = msg; el.hidden = false; };
      const button = e.target.querySelector('[type=submit]'); if (button) button.disabled = true;
      try { await remoteLogin(state, fd.get('ident'), fd.get('phone')); }
      catch (err) { if (/tentativas/.test(err.message || '')) { if (button) button.disabled = false; return show(err.message); } }
      if (button) button.disabled = false;
      const res = tryLogin(state, fd.get('ident'), fd.get('phone'));
      if (res.error) { const el = r.querySelector('#accLoginErr'); el.textContent = res.error; el.hidden = false; return; }
      onChange(); const st = memberStatus(res.member);
      toast(st === 'Ativo' ? `Bem-vindo(a), ${String(res.member.name).split(' ')[0]}! Desconto de associado ativado.` : `Bem-vindo(a)! Sua associação está: ${st.toLowerCase()}.`);
      openAccount(api);
    });
    r.querySelector('#accGoPlans').addEventListener('click', () => { closeModal(); setTab('associado'); });
    r.querySelector('#accGuest')?.addEventListener('click', () => openGuest(api));
  });
}

function openGuest(api, tab = 'compras') {
  const { state, openModal } = api;
  const body = tab === 'ingressos' ? ticketsHtml(state, null) : tab === 'viagens' ? tripsHtml(state, null) : ordersHtml(state, null);
  openModal('Compras neste aparelho', `
    <div class="sf-acc-tabs">${[['compras', 'Compras'], ['ingressos', 'Ingressos'], ['viagens', 'Viagens']].map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-g-tab="${k}">${l}</button>`).join('')}</div>
    <div class="sf-acc-body">${body}</div>
    <p class="sf-small" style="margin-top:12px;">Associado? <a href="#" id="accBackLogin">Entre</a> para ver também o que foi comprado com seu e-mail ou WhatsApp quando os registros estiverem sincronizados.</p>
  `, (r) => {
    r.querySelectorAll('[data-g-tab]').forEach(b => b.addEventListener('click', () => openGuest(api, b.dataset.gTab)));
    r.querySelectorAll('[data-acc-tab-go]').forEach(b => b.addEventListener('click', () => { api.closeModal(); api.setTab(b.dataset.accTabGo); }));
    r.querySelector('#accBackLogin').addEventListener('click', (e) => { e.preventDefault(); openLogin(api); });
  });
}
