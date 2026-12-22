/* Regras de Membros (sócios, carteirinha, cargos) e Financeiro (contas, transações, relatórios).
   Tudo funciona sobre o JSON único do estado; as migrações ficam em migrateMembers / migrateFinance. */
import { parseDate, todayIso, uid, shortCode, MONTHS_SHORT } from './ui.js';

// Chaves históricas continuam no estado, mas não concedem acesso a módulos desativados.
const RETIRED_MODULES = new Set(['gerencia', 'formularios', 'institucional']);
export const isRetiredModule = id => RETIRED_MODULES.has(id);
export const MODULES = [
  ['dashboard', 'Início'], ['agenda', 'Agenda'], ['lojinha', 'Lojinha & Estoque'], ['eventos', 'Eventos & Ingressos'], ['maquininha', 'Maquininha'],
  ['portaria', 'Portaria (QR)'], ['viagens', 'Minhas Viagens'], ['membros', 'Membros & Sócios'], ['financeiro', 'Gestão Financeira'], ['esportes', 'Esportes & Treinos'], ['site', 'Meu Site'], ['historico', 'Histórico de auditoria']
];
const ALL_ON = Object.fromEntries(MODULES.map(([k]) => [k, true]));
/* Cargos = os mesmos da diretoria da atlética. "Tesouraria" e "Presidência" são os únicos que veem o saldo. */
export const BASE_ROLES = {
  'Presidência': { ...ALL_ON },
  'Vice-presidência': { ...ALL_ON },
  'Tesouraria': { dashboard: true, agenda: true, lojinha: true, eventos: true, viagens: true, financeiro: true, membros: true },
  'Secretaria': { dashboard: true, agenda: true, membros: true },
  'Produtos': { dashboard: true, agenda: true, lojinha: true },
  'Eventos': { dashboard: true, agenda: true, eventos: true, portaria: true, viagens: true },
  'Esportes': { dashboard: true, agenda: true, esportes: true, viagens: true },
  'Bateria': { dashboard: true, agenda: true, eventos: true, esportes: true, viagens: true },
  'Marketing': { dashboard: true, agenda: true, lojinha: true, eventos: true, site: true },
  'Filantropia': { dashboard: true, agenda: true, eventos: true }
};
/* Cargos que só enxergam os eventos em que são o "cargo responsável" (Filantropia: só os eventos de filantropia, nada do site). */
export const EVENT_SCOPED_ROLES = ['Filantropia'];
export function eventScope(state) {
  let viewAs = ''; try { viewAs = sessionStorage.getItem('metralha_view_as') || ''; } catch {}
  const roles = viewAs ? [viewAs] : (currentMember(state) ? memberRoles(currentMember(state)) : null);
  if (!roles || (!viewAs && currentMember(state)?.isAdmin)) return '';
  if (roles.some(r => !EVENT_SCOPED_ROLES.includes(r) && state.rolePerms?.[r]?.eventos) || roles.includes('Presidência')) return '';
  return roles.find(r => EVENT_SCOPED_ROLES.includes(r)) || '';
}
export const visibleEvents = (state) => { const sc = eventScope(state); return sc ? (state.events || []).filter(e => e.ownerRole === sc) : (state.events || []); };

export const ALWAYS_ROUTES = ['turmas', 'perfil'];

/* Acesso vindo do banco (painel com login): vale por cima dos cargos gravados no aparelho. */
let serverAccess = null;
export const setServerAccess = access => { serverAccess = access; };

/* ---------------- Datas ---------------- */
export const iso = (d) => { const x = parseDate(d); return x ? `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` : ''; };
export function addMonths(isoDay, n) { const d = parseDate(isoDay) || new Date(); const r = new Date(d.getFullYear(), d.getMonth() + n, 1, 12); r.setDate(Math.min(d.getDate(),new Date(r.getFullYear(),r.getMonth()+1,0).getDate())); return iso(r); }
export const daysBetween = (a, b) => Math.round(((parseDate(b) || new Date()) - (parseDate(a) || new Date())) / 86400000);

/* ---------------- Planos ---------------- */
export function planEndDate(plan, startIso = todayIso()) {
  if (!plan) return '';
  if (plan.validityMode === 'fixed' && plan.fixedEnd) return plan.fixedEnd;
  return addMonths(startIso, Math.max(1, Number(plan.durationMonths) || 12));
}
export const MEMBER_KINDS = ['Associação', 'Reassociação', 'Formando', 'Calouro', 'Egresso Mensal', 'Egresso Anual', 'Bônus 6 anos (isento)'];
export const KIND_MONTHS = { 'Egresso Mensal': 1, 'Egresso Anual': 12, 'Bônus 6 anos (isento)': 72 };
export const isExemptPlan = (plan) => plan?.kind === 'Bônus 6 anos (isento)';
/* Virada de preço: a partir de nextPriceFrom o plano passa a custar nextPrice. */
export function planPrice(plan, date = todayIso()) {
  if (!plan || isExemptPlan(plan)) return 0;
  const next = plan.nextPrice;
  return plan.nextPriceFrom && next !== '' && next !== null && next !== undefined && date >= plan.nextPriceFrom ? Number(next) : Number(plan.price || 0);
}
/* Quem já foi sócio e volta a um plano comum entra como Reassociação. */
export function membershipKind(m, plan) {
  const had = !!(m?.memberships?.length || m?.since);
  if (plan?.kind && plan.kind !== 'Associação') return plan.kind;
  return had ? 'Reassociação' : 'Associação';
}
export function planLabel(plan) {
  if (!plan) return '';
  if (plan.recurring) return `${plan.durationMonths === 1 ? 'mensal' : `a cada ${plan.durationMonths} meses`}, renovação automática no cartão`;
  if (plan.validityMode === 'fixed' && plan.fixedEnd) return `válido até ${plan.fixedEnd.split('-').reverse().join('/')}`;
  return `${plan.durationMonths} ${plan.durationMonths === 1 ? 'mês' : 'meses'} a partir da aprovação`;
}
export const perksList = (plan) => (plan?.perksList?.length ? plan.perksList : String(plan?.perks || '').split(/•|\n/).map(s => s.trim()).filter(Boolean));

/* ---------------- Membros ---------------- */
export function memberStatus(m, today = todayIso()) {
  if (m.status === 'Pendente' || m.status === 'Recusado') return m.status;
  if (!m.socio) return 'Não sócio';
  if (m.cardRevoked) return 'Revogado';
  if (m.validUntil && m.validUntil < today) return 'Vencido';
  return 'Ativo';
}
export const memberRoles = (m) => (m.roles?.length ? m.roles : [m.role || 'Membro']).filter(Boolean);
export const isBoard = (m) => m.isAdmin || memberRoles(m).some(r => r !== 'Membro');
export function newCardCode(state, m = null) {
  const n = (state.members || []).filter(x => x.cardCode).length + 1;
  /* Sufixo derivado do id do membro: o mesmo cadastro gera sempre o mesmo código (estável mesmo sem salvar). */
  const h = m?.id ? [...String(m.id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36).toUpperCase().padStart(4, '0').slice(-4) : shortCode().slice(0, 4);
  return `AAAPHK-${new Date().getFullYear()}-${String(n).padStart(4, '0')}-${h}`;
}
export function logMember(m, text, by = '') { (m.history = m.history || []).unshift({ at: new Date().toISOString(), text, by }); }
export function findMemberByCard(state, code) {
  const c = String(code || '').trim().toUpperCase();
  return (state.members || []).find(m => m.cardCode && m.cardCode.toUpperCase() === c) || null;
}
/* Ativa (ou renova) a associação: valida até o fim do plano, gera carteirinha. */
export function membershipPlanIssue(state,m,plan){
  if(!plan) return 'Selecione um plano.';
  if(plan.validityMode==='fixed'&&plan.fixedEnd&&plan.fixedEnd<todayIso())return 'O período de validade deste plano terminou.';
  const same=m?.planId===plan.id && memberStatus(m)==='Ativo';
  if(plan.active===false && !same) return 'Plano inativo.';
  const cap=Number(plan.maxMembers||0);
  if(cap>0 && !same && (state.members||[]).filter(x=>x!==m && x.planId===plan.id && memberStatus(x)==='Ativo').length>=cap) return 'Plano sem vagas disponíveis.';
  return '';
}
export function activateMembership(state, m, plan, { startIso = todayIso(), by = '', kind = '' } = {}) {
  const type = kind || membershipKind(m, plan);
  m.socio = true; m.planId = plan?.id || m.planId; m.plan = plan?.name || m.plan;
  const base = m.validUntil && m.validUntil > startIso ? m.validUntil : startIso;
  m.validUntil = planEndDate(plan, base);
  m.since = m.since || startIso; m.status = 'Ativo'; m.cardRevoked = false; m.rejectReason = '';
  if (!m.cardCode) m.cardCode = newCardCode(state, m);
  /* Histórico de períodos: a mesma pessoa acumula as renovações, sem novo cadastro. */
  (m.memberships ||= []).unshift({ id: uid('mb'), kind: type, planId: m.planId, planName: m.plan, start: base, end: m.validUntil, amount: type === 'Bônus 6 anos (isento)' ? 0 : planPrice(plan, m.requestedAt || startIso), at: new Date().toISOString(), by });
  logMember(m, `Associação ativa no plano ${m.plan} até ${m.validUntil.split('-').reverse().join('/')}`, by);
}
export function isBanned(state, email, phone) {
  const e = String(email || '').trim().toLowerCase(), p = String(phone || '').replace(/\D/g, '');
  return (state.bannedMembers || []).some(b => (e && b.email === e) || (p && b.phone && b.phone === p));
}

/* Permissões: o que o usuário atual (ou o cargo simulado) pode abrir no painel. */
export function permsForRoles(state, roles, isAdmin = false) {
  if (isAdmin || roles.includes('Presidência')) return { ...ALL_ON };
  const out = {};
  for (const r of roles) Object.entries(state.rolePerms?.[r] || {}).forEach(([k, v]) => { if (v && !isRetiredModule(k)) out[k] = true; });
  if (out.eventos || out.lojinha) { out.maquininha = true; out.pdv = true; }
  return out;
}
export function currentMember(state) {
  const email = String(state.user?.email || '').toLowerCase();
  return (state.members || []).find(m => String(m.email || '').toLowerCase() === email) || null;
}
/* Saldo em caixa: só Presidência e Tesouraria enxergam (as demais áreas veem o resto do financeiro, sem o saldo). */
export const BALANCE_ROLES = ['Presidência', 'Tesouraria'];
export function canSeeBalance(state) {
  if (serverAccess) return serverAccess.finance;
  let viewAs = ''; try { viewAs = sessionStorage.getItem('metralha_view_as') || ''; } catch {}
  if (viewAs) return BALANCE_ROLES.includes(viewAs);
  const me = currentMember(state); if (!me) return true;
  return !!me.isAdmin || memberRoles(me).some(r => BALANCE_ROLES.includes(r));
}
/* Conciliação de vendas: todo pagamento aprovado por Pix ou cartão (loja e eventos) chega sozinho à fila de conciliação.
   A diretoria confere o extrato do banco e clica em "Confirmar recebimento" (anti-golpe: Pix estornado, leitor de extrato falho).
   Só entram vendas feitas depois que a função rodou pela primeira vez (não inunda com o histórico). */
export function queueSalesRecon(state) {
  const fs = (state.finSettings = state.finSettings || {});
  if (!fs.reconFrom) { fs.reconFrom = new Date().toISOString(); return 1; }
  const recs = (state.reconciliations = state.reconciliations || []);
  const seen = new Set(recs.map(r => r.ref).filter(Boolean));
  const acc = state.storeConfig?.receivingAccountId || (state.accounts || [])[0]?.id || '';
  let n = 0;
  const add = (ref, o, desc, cat, over = {}) => {
    if (seen.has(ref)) { const ex = recs.find(r => r.ref === ref); const pf = over.proof ?? o.proof ?? ''; if (ex && !ex.proof && pf) ex.proof = pf; return; }
    const pay = String(o.payment || o.paymentMethod || 'Pix');
    if (/dinheiro|cortesia|presencial|cash|boleto/i.test(pay) || !(Number(over.amount ?? o.total) > 0) || o.status !== 'Aprovado') return;
    const tx=(state.transactions||[]).find(t=>t.origin===ref.replace(/^sale:/,'')&&txKind(t)==='in');
    const at=tx?.createdAt||over.at||o.createdAt||'';if(!tx||!at||String(at)<fs.reconFrom)return;
    recs.unshift({ id: uid('rec'), ref, date: txDate(tx)||todayIso(), desc, amount: round2(Number(tx.amount)), proof: over.proof ?? o.proof ?? '', channel: o.channel || '', kind: 'in', category: cat, accountId: tx.accountId||acc, toAccountId: '', status: 'Pendente', confirmOnly: true, payment: pay });
    seen.add(ref); n++;
  };
  for (const o of state.orders || []) {if(o.installments?.length){for(const i of o.installments)if(i.status==='Pago')add('sale:shop:'+o.id+':p'+i.n,o,'Pix recebido — Lojinha #'+o.code+' · parcela '+i.n,'Vendas Lojinha',{amount:i.amount,at:i.paidAt,proof:i.proof});continue;}add('sale:shop:' + o.id, o, `${/pix/i.test(String(o.payment || 'Pix')) ? 'Pix' : 'Cartão'} recebido — Lojinha #${o.code || o.id} (${o.buyer || ''})`, 'Vendas Lojinha');}
  for (const ev of state.events || []) for (const o of ev.orders || []) {
    if (o.installments?.length) {
      for (const i of o.installments) if (i.status === 'Pago') add(`sale:ev:${ev.id}:${o.id}:p${i.n}`, o, `Pix recebido — parcela ${i.n}/${o.installments.length} — ${ev.name} #${o.code || o.id} (${o.buyer || ''})`, 'Eventos', { amount: i.amount, at: i.paidAt, proof: i.n === 1 ? (i.proof || o.proof) : i.proof });
      continue;
    }
    add('sale:ev:' + ev.id + ':' + o.id, o, `${/pix/i.test(String(o.payment || 'Pix')) ? 'Pix' : 'Cartão'} recebido — ${ev.name} #${o.code || o.id} (${o.buyer || ''})`, 'Eventos');
  }
  for(const l of state.paymentLinks||[])if(l.status==='Pago')add('sale:link:'+l.code,{...l,status:'Aprovado',payment:'Pix',total:l.amount},'Pix recebido — '+l.title,l.category||'Outras receitas',{amount:l.amount,at:l.paidAt,proof:l.proof});
  return n;
}
export function allowedRoutes(state, viewAsRole = '') {
  if (serverAccess) return new Set(serverAccess.routes);
  let perms;
  if (viewAsRole) perms = permsForRoles(state, [viewAsRole], false);
  else { const me = currentMember(state); perms = me ? permsForRoles(state, memberRoles(me), !!me.isAdmin) : { ...ALL_ON }; }
  const roles = viewAsRole ? [viewAsRole] : (currentMember(state) ? memberRoles(currentMember(state)) : []);
  if (state.finSettings?.transparency && roles.some(r => (state.finSettings.transparencyRoles || []).includes(r))) perms.financeiro = true;
  const routes = new Set(ALWAYS_ROUTES);
  Object.entries(perms).forEach(([k, v]) => { if (v) routes.add(k === 'portaria' ? 'eventos' : k); });
  return routes;
}

export function migrateMembers(state) {
  const today = todayIso();
  const plans = state.plans || [];
  for (const pl of plans) {
    if (pl.durationMonths === undefined) {
      pl.recurring = !!pl.recurring;
      pl.durationMonths = pl.recurring ? 1 : 12;
      pl.validityMode = !pl.recurring && /31\/12/.test(pl.period || '') ? 'fixed' : 'months';
      pl.fixedEnd = pl.validityMode === 'fixed' ? `${new Date().getFullYear()}-12-31` : '';
      pl.perksList = perksList(pl);
      pl.active = pl.active !== false;
      pl.showOnStore = pl.published !== false;
      pl.requireApproval = true;
      pl.requireProof = /formandos|reassocia|turma/i.test(pl.name);
      pl.maxMembers = 0;
      pl.sortOrder = plans.indexOf(pl);
    }
  }
  for (const m of state.members || []) {
    if (m.roles) continue;
    m.roles = [m.role || 'Membro'];
    m.isAdmin = m.role === 'Presidência';
    const pl = plans.find(p => p.name === m.plan);
    m.planId = pl?.id || '';
    m.validUntil = /^\d{2}\/\d{2}\/\d{4}$/.test(m.validUntil || '') ? iso(m.validUntil) : (m.socio && m.status === 'Ativo' && pl ? planEndDate(pl, today) : '');
    m.since = m.since || (m.socio && m.status === 'Ativo' ? `${new Date().getFullYear()}-01-10` : '');
    m.turma = m.turma || ((m.name.match(/T(\d{2})/) || [])[1] ? `T${m.name.match(/T(\d{2})/)[1]}` : '');
    m.cpf = m.cpf || ''; m.notes = m.notes || ''; m.history = m.history || [];
    m.requestedAt = m.requestedAt || (m.status === 'Pendente' ? today : '');
    m.cardRevoked = false;
    if (m.status === 'Não sócio') m.socio = false;
  }
  for (const m of state.members || []) if (m.socio && m.status === 'Ativo' && !m.cardCode) m.cardCode = newCardCode(state, m);
  const me = currentMember(state);
  if (me && state.user?.socioCode) me.cardCode = state.user.socioCode;
  state.bannedMembers = state.bannedMembers || [];
  state.cardValidations = state.cardValidations || [];
  /* Cargos: as chaves antigas continuam; novos módulos ganham padrão sensato. */
  const rp = state.rolePerms || {};
  /* Cargos da diretoria: "Financeiro" virou "Tesouraria", "Portaria" deixou de ser cargo. */
  if (rp['Financeiro'] && !rp['Tesouraria']) rp['Tesouraria'] = rp['Financeiro']; delete rp['Financeiro']; delete rp['Portaria'];
  for (const m of state.members || []) {
    const rs = memberRoles(m).map(r => (r === 'Financeiro' ? 'Tesouraria' : r)).filter(r => r !== 'Portaria');
    if (JSON.stringify(rs) !== JSON.stringify(memberRoles(m))) { m.roles = rs.length ? rs : ['Membro']; m.role = m.roles[0]; }
  }
  if (state.finSettings?.transparencyRoles) state.finSettings.transparencyRoles = state.finSettings.transparencyRoles.map(r => (r === 'Financeiro' ? 'Tesouraria' : r)).filter(r => r !== 'Portaria');
  if (rp['Filantropia']) { rp['Filantropia'].site = false; rp['Filantropia'].historico = false; rp['Filantropia'].lojinha = false; rp['Filantropia'].financeiro = false; }
  for (const [r, base] of Object.entries(BASE_ROLES)) {
    if (!rp[r]) rp[r] = { ...Object.fromEntries(MODULES.map(([k]) => [k, false])), ...base };
    for (const [k] of MODULES) if (rp[r][k] === undefined) rp[r][k] = !!base[k] || (k === 'dashboard');
  }
  for (const r of Object.keys(rp)) for (const [k] of MODULES) if (rp[r][k] === undefined) rp[r][k] = k === 'dashboard' || k === 'agenda';
  state.rolePerms = rp;
  for (const p of state.partners || []) {
    p.logo = p.logo || ''; p.showOnStore = p.showOnStore !== false; p.active = p.active !== false;
    p.link = p.link || ''; p.address = p.address || ''; p.requiresCard = p.requiresCard !== false; p.validUntil = p.validUntil || '';
  }
}

/* ---------------- Financeiro ---------------- */
export const ACCOUNT_TYPES = [
  { id: 'mp', label: 'Mercado Pago', icon: '💳', hint: 'Recebe Pix e cartão da loja e dos eventos. Conectado por autorização.' },
  { id: 'bank', label: 'Conta bancária', icon: '🏦', hint: 'Conta corrente ou poupança da Atlética.' },
  { id: 'cash', label: 'Caixinha (dinheiro)', icon: '💵', hint: 'Dinheiro vivo da sede, do PDV e da portaria.' },
  { id: 'other', label: 'Outra / investimento', icon: '📈', hint: 'Aplicações, cofrinho, cartão pré-pago etc.' }
];
export const accountType = (a) => ACCOUNT_TYPES.find(t => t.id === a?.kind) || ACCOUNT_TYPES[3];
export const txDate = (t) => iso(t.date) || '';
export const txKind = (t) => t.kind || (t.type === 'Transferência' ? 'transfer' : Number(t.amount) >= 0 ? 'in' : 'out');
export const accById = (state, id) => (state.accounts || []).find(a => a.id === id) || null;
export const accOfTx = (state, t) => accById(state, t.accountId) || (state.accounts || []).find(a => a.name === t.account) || null;

/* Lança uma transação e mexe no saldo da(s) conta(s). amount: + entrada / - saída. */
export function postTx(state, { date = todayIso(), desc, category = 'Outros', accountId, toAccountId = '', amount = 0, kind = '', notes = '', attachment = '', origin = '' }) {
  const acc = accById(state, accountId) || (!accountId ? state.accounts[0] : null);
  const k = kind || (toAccountId ? 'transfer' : amount >= 0 ? 'in' : 'out');
  if(!['in','out','transfer'].includes(k)||!Number.isFinite(Number(amount))||!acc)throw Error('Valor ou conta inválida.');
  if(k==='transfer'&&(!accountId||!toAccountId||accountId===toAccountId||!accById(state,toAccountId)||Number(amount)===0))throw Error('Informe duas contas diferentes e um valor válido.');
  amount=round2(Number(amount));
  const signed = k === 'transfer' ? -Math.abs(amount) : k === 'out' ? -Math.abs(amount) : Math.abs(amount);
  if (acc) acc.balance = round2(Number(acc.balance || 0) + signed);
  let to = null;
  if (k === 'transfer') { to = accById(state, toAccountId); if (to) to.balance = round2(Number(to.balance || 0) + Math.abs(amount)); }
  const tx = { id: uid('tx'), date, desc, category: k === 'transfer' ? 'Transferência' : category, account: acc?.name || '', accountId: acc?.id || '', toAccountId: to?.id || '', toAccount: to?.name || '', type: k === 'transfer' ? 'Transferência' : signed >= 0 ? 'Receita' : 'Despesa', kind: k, amount: signed, notes, attachment, origin, createdAt: new Date().toISOString() };
  if (k === 'transfer') tx.transferId = uid('trf');
  (state.transactions = state.transactions || []).unshift(tx);
  return tx;
}
export function undoTx(state, t) {
  const acc = accOfTx(state, t); if (acc) acc.balance = round2(Number(acc.balance || 0) - Number(t.amount || 0));
  if (txKind(t) === 'transfer') { const to = accById(state, t.toAccountId) || (state.accounts || []).find(a => a.name === t.toAccount); if (to) to.balance = round2(Number(to.balance || 0) - Math.abs(t.amount)); }
}
export const round2 = (v) => Math.round(Number(v || 0) * 100) / 100;

/* Extrato e relatórios compartilham os mesmos lançamentos. */
export function monthlySeries(state, months = 6, endDate = new Date()) {
  const out = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(endDate.getFullYear(), endDate.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const txs = (state.transactions || []).filter(t => txKind(t) !== 'transfer' && txDate(t).startsWith(key));
    let revenue = txs.filter(t => t.amount > 0).reduce((s, t) => s + Number(t.amount || 0), 0);
    let expense = txs.filter(t => t.amount < 0).reduce((s, t) => s - t.amount, 0);
    out.push({ key, label: MONTHS_SHORT[d.getMonth()], revenue: round2(revenue), expense: round2(expense), net: round2(revenue - expense) });
  }
  /* Patrimônio: parte do saldo atual e volta mês a mês. */
  let eq = (state.accounts || []).filter(a => a.active !== false).reduce((s, a) => s + Number(a.balance || 0), 0);
  for (let i = out.length - 1; i >= 0; i--) { out[i].equity = round2(eq); eq -= out[i].net; }
  return out;
}
export function runwayMonths(state) {
  const s = monthlySeries(state, 3);
  const avg = s.reduce((a, m) => a + m.expense, 0) / Math.max(1, s.length);
  const bal = (state.accounts || []).filter(a => a.active !== false).reduce((x, a) => x + Number(a.balance || 0), 0);
  return avg > 0 ? bal / avg : Infinity;
}

/* Extratos: CSV (data;descrição;valor) e OFX (<STMTTRN>). */
export function parseStatement(text) {
  const out = [];
  if (/<STMTTRN>/i.test(text)) {
    for (const blk of text.split(/<STMTTRN>/i).slice(1)) {
      const get = (tag) => (blk.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i')) || [])[1]?.trim() || '';
      const dt = get('DTPOSTED'); const amt = parseFloat(get('TRNAMT').replace(',', '.'));
      if (!dt || isNaN(amt)) continue;
      out.push({ date: `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}`, desc: get('MEMO') || get('NAME') || 'Lançamento', amount: amt, fitid: get('FITID') });
    }
    return out;
  }
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  for (const l of lines) {
    const unquoted=l.replace(/"([^"]|"")*"/g,'');
    const delimiter=unquoted.includes(';')?';':unquoted.includes('\t')?'\t':',';
    const cols=[];let field='',quoted=false;
    for(let i=0;i<l.length;i++){const ch=l[i];if(ch==='"'){if(quoted&&l[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}else if(ch===delimiter&&!quoted){cols.push(field.trim());field='';}else field+=ch;}
    cols.push(field.trim());if(quoted)continue;
    if (cols.length < 3) continue;
    const dIdx = cols.findIndex(c => /^\d{2}\/\d{2}\/\d{4}$|^\d{4}-\d{2}-\d{2}$/.test(c));
    if (dIdx < 0) continue;
    const amtCol = [...cols].reverse().find(c => /^-?\(?R?\$?\s?-?[\d.]+,\d{2}\)?$|^-?\d+(\.\d+)?$/.test(c.replace(/\s/g, '')));
    if (amtCol === undefined) continue;
    let s = amtCol.replace(/[R$\s]/g, ''); const neg = /^\(|^-/.test(s);
    s = s.replace(/[()\-]/g, ''); if (/,\d{2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    const amount = (neg ? -1 : 1) * parseFloat(s);
    if (!Number.isFinite(amount) || !amount) continue;
    const desc = cols.filter((c, i) => i !== dIdx && c !== amtCol).sort((a, b) => b.length - a.length)[0] || 'Lançamento';
    const date=iso(cols[dIdx]); if(!date || !/^\d{4}-\d{2}-\d{2}$/.test(date))continue; out.push({ date, desc, amount:round2(amount) });
  }
  return out;
}
export function guessCategory(desc, amount) {
  const d = String(desc).toLowerCase();
  if (/taxa|tarifa|iof|juros/.test(d)) return 'Taxas bancárias';
  if (/lojinha|loja|camis|moletom|caneca|produto/.test(d)) return 'Lojinha';
  if (/ingresso|evento|lote|festa|bilhet/.test(d)) return 'Eventos';
  if (/associa|sócio|socio|anuidade|plano/.test(d)) return 'Sócios';
  if (/patroc/.test(d)) return 'Patrocínios';
  if (/intermed|ônibus|onibus|viagem/.test(d)) return 'Viagens';
  if (/treino|bola|quadra|esporte|bateria/.test(d)) return 'Esportes';
  if (/reembolso/.test(d)) return 'Reembolsos';
  return amount >= 0 ? 'Outras receitas' : 'Operacional';
}

export function migrateFinance(state) {
  const kindOf = (a) => /mercado|pagseguro|gateway/i.test(a.name + a.type) ? 'mp' : /caix|dinheiro/i.test(a.name + a.type) ? 'cash' : /banco|corrente|poupan/i.test(a.name + a.type) ? 'bank' : 'other';
  for (const a of state.accounts || []) {
    if (a.kind) continue;
    a.kind = kindOf(a);
    a.active = a.active !== false;
    a.isSubcash = !!a.isSubcash; a.bank = a.bank || ''; a.pixKey = a.pixKey || ''; a.notes = a.notes || '';
    a.color = a.color || ({ mp: '#38bdf8', bank: '#10b981', cash: '#f5d018', other: '#a78bfa' })[a.kind];
    if (a.kind === 'mp') { a.connected = true; a.connectedAt = todayIso(); a.tokenExpires = addMonths(todayIso(), 6); a.mpUser = 'A.A.A.P.H.K. (simulado)'; }
  }
  state.finCategories = (state.finCategories && state.finCategories.length ? state.finCategories : ['Lojinha', 'Eventos', 'Sócios', 'Viagens', 'Esportes', 'Patrocínios', 'Operacional', 'Reembolsos', 'Estrutura']);
  for (const c of ['Taxas bancárias', 'Fornecedores', 'Outras receitas']) if (!state.finCategories.includes(c)) state.finCategories.push(c);
  for (const t of state.transactions || []) {
    if (t.kind) continue;
    t.date = iso(t.date) || todayIso();
    t.kind = txKind(t);
    const acc = (state.accounts || []).find(a => a.name === t.account); t.accountId = t.accountId || acc?.id || '';
    if (t.category === 'Vendas Lojinha') t.category = 'Lojinha';
    t.notes = t.notes || ''; t.attachment = t.attachment || '';
  }
  for (const r of state.reconciliations || []) {
    if (r.kind) continue;
    r.date = iso(r.date) || todayIso(); r.kind = r.amount >= 0 ? 'in' : 'out';
    r.accountId = r.accountId || (state.accounts || []).find(a => /mercado|pagseguro/i.test(a.name))?.id || state.accounts?.[0]?.id || '';
    r.toAccountId = ''; r.status = r.approved ? 'Conciliado' : 'Pendente';
    if (r.category === 'Vendas Lojinha') r.category = 'Lojinha';
    if (r.category === 'Taxas Bancárias') r.category = 'Taxas bancárias';
  }
  state.reimbursements = state.reimbursements || [
    { id: 'rb-1', requester: 'Diretoria de Esportes', desc: 'Compra de bolas oficiais de futsal e gelo para os treinos', amount: 340.00, date: '2026-12-15', status: 'Pendente' },
    { id: 'rb-2', requester: 'Isabela Pizzol - T75', desc: 'Embalagens e etiquetas da Lojinha', amount: 118.50, date: '2026-12-12', status: 'Pago' }
  ];
  for (const r of state.reimbursements) {
    if (r.phone !== undefined) continue;
    r.date = iso(r.date) || todayIso(); r.phone = ''; r.pixKey = ''; r.category = r.category || 'Operacional';
    r.attachment = ''; r.reason = ''; r.paidFromId = ''; r.paidAt = r.status === 'Pago' ? r.date : '';
    if (r.requester === 'Diego Ribeiro') r.requester = 'Diretoria de Esportes';
  }
  state.finSettings = state.finSettings || { transparency: false, transparencyRoles: [], monthlyGoal: 0, lowBalanceAlert: 1000 };
}


/* ---------- Subcaixas (ex.: Caixa Bateria) e estornos ---------- */
export const inCashBox = (state, t, box) => {
  if (!box) return true;
  const ids = [accOfTx(state, t)?.id, t.toAccountId].filter(Boolean);
  return box === 'geral' ? ids.some(id => !accById(state, id)?.isSubcash) : ids.includes(box);
};
export const refundedOf = (state, id) => round2((state.transactions || []).filter(t => t.refundOfTxId === id).reduce((s, t) => s + Math.abs(Number(t.amount || 0)), 0));
export function refundTx(state, id, { amount, date = todayIso(), reason = '' }) {
  const original = (state.transactions || []).find(t => t.id === id);
  if (!original || txKind(original) === 'transfer' || original.refundOfTxId) throw Error('Esse lançamento não aceita estorno.');
  const value = round2(amount), left = round2(Math.abs(original.amount) - refundedOf(state, id));
  if (!(value > 0) || value > left) throw Error('O estorno precisa ser maior que zero e não passar do que resta.');
  if (state.finClosings?.[String(date).slice(0, 7)]) throw Error('O mês dessa data já foi fechado.');
  const out = txKind(original) === 'in';
  const tx = postTx(state, { date, desc: 'Estorno: ' + original.desc, category: original.category, accountId: accOfTx(state, original)?.id, amount: out ? -value : value, kind: out ? 'out' : 'in', notes: reason, origin: 'estorno:' + id });
  tx.refundOfTxId = id;
  tx.center = original.center || 'Geral';
  if (original.centerSplit) tx.centerSplit = original.centerSplit.map(x => ({ center: x.center, cents: Math.round(x.cents * value / Math.abs(original.amount)) }));
  return tx;
}
