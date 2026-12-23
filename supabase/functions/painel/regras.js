// O que cada acesso lê e grava do painel. Sem rede e sem dependências, para poder testar.
import { soFilantropia } from './acesso.js';

const porArea = {
  lojinha: ['products', 'coupons', 'orders', 'forms', 'suppliers', 'purchaseOrders', 'stockMovements'],
  eventos: ['events', 'combos'],
  viagens: ['trips'],
  membros: ['members', 'plans', 'partners', 'bannedMembers', 'cardValidations'],
  financeiro: ['transactions', 'accounts', 'finBudgets', 'finCategories', 'finCenters', 'finClosings', 'finGoals', 'finObligations', 'finSettings', 'finSheets', 'finViability', 'reconciliations', 'reimbursements', 'refunds', 'bankFeed', 'paymentLinks', 'financialHistory'],
  esportes: ['sports', 'athletes', 'sportCosts', 'sportGames', 'sportLoans', 'sportAssets', 'sportRequests'],
  maquininha: ['pdvShifts', 'pdvCharges', 'pdvSales', 'pdvClosings', 'pagbankTerminals', 'posMachineProducts', 'posConfig'],
  site: ['siteContent', 'siteLists', 'sitePages', 'siteNav', 'siteHome', 'siteExtra', 'siteDraft', 'siteVersions', 'siteMedia', 'siteCampaigns']
};
// Todos com acesso leem; grava quem edita alguma área.
const COMUNS = ['agenda', 'polls', 'boardTasks', 'boardMeetings'];
// Todos leem, ninguém sem ser administrador grava por aqui.
const SO_LEITURA = ['_mig', 'activeOrgId', 'orgs', 'activeEventId', 'activeTripId', 'rolePerms', 'siteContent', 'siteLists', 'sitePages', 'siteNav', 'siteHome', 'siteExtra', 'storeConfig'];
const CONTATO = /^(?!seller|support)\w*(cpf|phone|whats|whatsapp|email)$|^(rg|docs|emergencyContact)$/i;
const SALDO = /^(balance|openingBalance)$/;
const SAUDE = /^(health|emergency|medical|allerg|blood)/i;
// Dar dinheiro como recebido ou devolvido.
const PAGO = /^(pago|paga|aprovado|aprovada|confirmado|confirmada|estornado|estornada|reembolsado|reembolsada)$/i;
// Listas em que apagar um item exige a permissão de apagar.
const PROTEGIDAS = new Set([...Object.values(porArea).flat(), ...COMUNS, 'orders', 'registrations']);
// Lançamento que uma venda cria no Financeiro, mesmo por quem não vê o Financeiro.
const ORIGENS = { lojinha: /^(shop:|Lojinha$)/, maquininha: /^(shop:|ev:|Lojinha$)/, eventos: /^(ev:|combo:)/, viagens: /^trip:/, membros: /^socio:/, esportes: /^esporte:/ };

const obj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const ordenado = v => Array.isArray(v) ? v.map(ordenado) : v !== null && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ordenado(v[k])])) : v;
const igual = (a, b) => a === b || JSON.stringify(ordenado(a)) === JSON.stringify(ordenado(b));
const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
const vazio = v => Array.isArray(v) ? [] : obj(v) ? {} : typeof v === 'string' ? '' : null;
// Parcelas não têm id: valem pelo número.
const chaveDe = x => obj(x) ? x.id ?? x.n ?? x.code : undefined;
const comId = v => Array.isArray(v) && v.length > 0 && v.every(x => chaveDe(x) !== undefined);
const temOculto = (v, teste) => Array.isArray(v) ? v.some(x => temOculto(x, teste)) : obj(v) && Object.entries(v).some(([k, x]) => teste(k) || temOculto(x, teste));

function semCampos(v, teste) {
  if (Array.isArray(v)) return v.map(x => semCampos(x, teste));
  if (!obj(v)) return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    // Saldo escondido vira zero (a tela faz conta com ele); o resto simplesmente não vai.
    if (!teste(k)) out[k] = semCampos(x, teste);
    else if (SALDO.test(k)) out[k] = 0;
  }
  return out;
}
const escondidos = ({ perms }) => k => (!perms.chaves.contato && (CONTATO.test(k) || k === 'usedBy')) || (!perms.chaves.saldo && SALDO.test(k))
  // Saúde e emergência: só para quem organiza a viagem.
  || (SAUDE.test(k) && !(perms.chaves.contato && perms.areas.viagens === 2));

const nivel = (acesso, area) => acesso.perms.areas[area] || 0;
const areaDe = chave => Object.keys(porArea).find(a => porArea[a].includes(chave));
const algum = (acesso, areas, n = 1) => areas.some(a => nivel(acesso, a) >= n);
const resumoPessoa = m => ({ id: m.id, name: m.name, turma: m.turma, socio: m.socio, status: m.status, validUntil: m.validUntil, planId: m.planId, plan: m.plan, roles: m.roles, role: m.role, ...(m.cpf !== undefined ? { cpf: m.cpf } : {}), ...(m.phone !== undefined ? { phone: m.phone } : {}), ...(m.email !== undefined ? { email: m.email } : {}) });
const resumoConta = a => ({ id: a.id, name: a.name, type: a.type, kind: a.kind, bank: a.bank, active: a.active, isSubcash: a.isSubcash, pixKey: a.pixKey, balance: 0 });

/* A cópia que sai do servidor. O que não pode ser visto vai vazio (não ausente), para a tela não preencher com padrão. */
export function filtrar(estado, acesso) {
  const out = {};
  const vende = algum(acesso, ['lojinha', 'eventos', 'viagens', 'maquininha'], 2);
  for (const [k, v] of Object.entries(estado || {})) {
    const area = areaDe(k);
    let ve = SO_LEITURA.includes(k) || COMUNS.includes(k) || (area && nivel(acesso, area) > 0);
    let valor = v;
    if (k === 'members' && !nivel(acesso, 'membros')) {
      ve = algum(acesso, ['lojinha', 'eventos', 'viagens', 'maquininha', 'esportes']);
      if (ve) valor = v.map(resumoPessoa);
    }
    if (k === 'accounts' && !nivel(acesso, 'financeiro') && vende) { ve = true; valor = v.map(resumoConta); }
    if (k === 'sports' && algum(acesso, ['viagens', 'membros'])) ve = true;
    if (k === 'transactions' && !nivel(acesso, 'financeiro')) {
      const meus = Object.entries(ORIGENS).filter(([a]) => nivel(acesso, a) === 2).map(([, r]) => r);
      valor = (v || []).filter(t => meus.some(r => r.test(t.origin || '')));
      ve = meus.length > 0;
    }
    if (k === 'events' && ve && soFilantropia(acesso.funcoes)) valor = v.filter(e => e.ownerRole === 'Filantropia');
    if (k === 'personContacts') { ve = acesso.perms.chaves.contato && algum(acesso, ['membros', 'lojinha', 'eventos', 'viagens', 'financeiro']); }
    if (k === 'audit') ve = acesso.gerir;
    // Itens do histórico, chave da planilha e o que não conhecemos: não saem.
    out[k] = ve ? semCampos(clone(valor), escondidos(acesso)) : vazio(v);
  }
  out.user = { name: acesso.nome || '', email: acesso.email || '', initials: '', phone: '', role: '', isSocio: false };
  if (out.sheetSync) out.sheetSync = {};
  return out;
}

const podeGravar = (acesso, k) => {
  if (COMUNS.includes(k)) return algum(acesso, Object.keys(porArea), 2);
  if (k === 'storeConfig') return nivel(acesso, 'site') === 2 || (nivel(acesso, 'lojinha') === 2 && acesso.perms.chaves.confirmar);
  const area = areaDe(k);
  if (!area || nivel(acesso, area) !== 2) return false;
  return true;
};

/* Aplica sobre o dado completo só a diferença entre o que a pessoa recebeu (antes) e o que devolveu (depois). */
function aplicar(atual, antes, depois, ctx, nome) {
  if (igual(antes, depois)) return atual;
  if (comId(antes) || comId(depois)) {
    if (!Array.isArray(depois) || !depois.every(x => chaveDe(x) !== undefined)) { ctx.recusado.add(nome); return atual; }
    const id = x => String(chaveDe(x));
    const a = new Map((antes || []).map(x => [id(x), x]));
    const d = new Map(depois.map(x => [id(x), x]));
    const existe = new Set((atual || []).map(id));
    const out = [];
    for (const item of atual || []) {
      const k = id(item);
      if (!a.has(k)) { out.push(item); continue; }          // não foi enviado: não mexe
      if (!d.has(k)) {
        if (PROTEGIDAS.has(nome) && !ctx.acesso.perms.chaves.apagar) { ctx.recusado.add(nome); out.push(item); }
        continue;
      }
      out.push(aplicar(item, a.get(k), d.get(k), ctx, nome));
    }
    // Novos entram na posição em que a tela os colocou (começo ou fim).
    const novos = depois.filter(x => !a.has(id(x)) && !existe.has(id(x))).map(x => semCampos(x, k => !ctx.acesso.perms.chaves.saldo && SALDO.test(k)));
    return depois.length && !a.has(id(depois[0])) ? [...novos, ...out] : [...out, ...novos];
  }
  // Lista sem identificação não pode ser trocada inteira se guarda campos que a pessoa não recebeu.
  if (Array.isArray(depois) && temOculto(atual, escondidos(ctx.acesso))) { ctx.recusado.add(nome); return atual; }
  if (obj(antes) && obj(depois)) {
    const out = { ...(obj(atual) ? atual : {}) };
    for (const k of new Set([...Object.keys(antes), ...Object.keys(depois)])) {
      if (igual(antes[k], depois[k])) continue;
      if (escondidos(ctx.acesso)(k)) continue;
      if (!ctx.acesso.perms.chaves.confirmar && /^(status|paymentStatus)$/.test(k) && chaveDe(out) !== undefined && PAGO.test(depois[k] || '')) { ctx.recusado.add('confirmar'); continue; }
      if (!ctx.acesso.perms.chaves.confirmar && k === 'paidAt' && depois[k]) { ctx.recusado.add('confirmar'); continue; }
      if (!(k in depois)) { delete out[k]; continue; }
      const filho = ['orders', 'registrations', 'installments'].includes(k) ? k : nome + '.' + k;
      out[k] = k in antes ? aplicar(out[k], antes[k], depois[k], ctx, filho) : clone(depois[k]);
    }
    return out;
  }
  return clone(depois);
}

const arred = n => Math.round(Number(n || 0) * 100) / 100;

export function mesclar(estado, acesso, recebido) {
  const antes = filtrar(estado, acesso);
  const novo = { ...estado };
  const ctx = { acesso, recusado: new Set() };
  const financeiro = nivel(acesso, 'financeiro') === 2;
  for (const [k, depois] of Object.entries(recebido || {})) {
    if (['user', 'audit', 'sheetSync', '_mig', 'activeEventId', 'activeTripId', 'activeOrgId'].includes(k)) continue;
    const base = k in antes ? antes[k] : (Array.isArray(depois) ? [] : obj(depois) ? {} : null);
    if (igual(base, depois)) continue;
    if (!podeGravar(acesso, k)) {
      // Vendas criam lançamento e mexem no saldo; isso é tratado abaixo. A fila de conciliação o administrador refaz sozinho.
      if (!['transactions', 'accounts', 'reconciliations', 'finSettings'].includes(k)) ctx.recusado.add(k);
      continue;
    }
    novo[k] = aplicar(estado[k], base, depois, ctx, k);
    // Filantropia só alcança os eventos dela (só eles foram enviados) e o que cria nasce dela.
    if (k === 'events' && soFilantropia(acesso.funcoes)) {
      const meus = new Set((base || []).map(e => String(e.id))), antigos = new Set((estado.events || []).map(e => String(e.id)));
      novo.events = novo.events.map(e => meus.has(String(e.id)) || !antigos.has(String(e.id)) ? { ...e, ownerRole: 'Filantropia' } : e);
    }
  }
  if (!financeiro && Array.isArray(recebido?.transactions)) {
    const regras = Object.entries(ORIGENS).filter(([a]) => nivel(acesso, a) === 2).map(([, r]) => r);
    const tem = new Set((estado.transactions || []).map(t => String(t.id)));
    const contas = clone(estado.accounts || []);
    const novas = [];
    for (const t of recebido.transactions) {
      if (!obj(t) || t.id === undefined || tem.has(String(t.id))) continue;
      const conta = contas.find(c => c.id === t.accountId);
      const valor = Number(t.amount);
      const entrada = t.kind === 'in' && valor > 0, estorno = t.kind === 'out' && valor < 0 && acesso.perms.chaves.confirmar;
      if (!conta || !Number.isFinite(valor) || !(entrada || estorno) || !regras.some(r => r.test(t.origin || ''))) { ctx.recusado.add('transactions'); continue; }
      conta.balance = arred(Number(conta.balance || 0) + valor);
      novas.push(clone(t));
      tem.add(String(t.id));
    }
    if (novas.length) { novo.transactions = [...novas, ...(estado.transactions || [])]; novo.accounts = contas; }
  }
  // Pagamento sem permissão ou lançamento recusado: nada é gravado, para pedido, estoque e caixa não divergirem.
  if (ctx.recusado.has('confirmar') || ctx.recusado.has('transactions')) return { estado, recusado: [...ctx.recusado] };
  // Histórico: só entram registros novos, assinados pelo servidor.
  const conhecidos = new Set((estado.audit || []).map(x => x.id));
  const linhas = (Array.isArray(recebido?.audit) ? recebido.audit : []).filter(x => obj(x) && x.id && !conhecidos.has(x.id)).slice(0, 50)
    .map(x => ({ id: String(x.id), at: new Date().toISOString(), by: acesso.nome || acesso.email, cat: String(x.cat || '').slice(0, 40), action: String(x.action || '').slice(0, 80), text: String(x.text || '').slice(0, 200) }));
  if (linhas.length && !igual(estado, novo)) novo.audit = [...linhas, ...(estado.audit || [])].slice(0, 600);
  return { estado: novo, recusado: [...ctx.recusado] };
}
