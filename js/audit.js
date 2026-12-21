/* Histórico de auditoria: quem mudou o quê e quando. Em vez de espalhar chamadas pelo painel, comparamos o estado
   antes e depois de cada gravação (persist) e registramos as diferenças. Fica em state.audit (últimos 600 registros). */
import { SITE_FIELD, SITE_LISTS } from './site-content.js';

const COLS = [
  ['products', 'Produto', 'Lojinha', (p) => p.name],
  ['coupons', 'Cupom', 'Lojinha', (c) => c.code],
  ['forms', 'Formulário', 'Lojinha', (f) => f.title],
  ['stockMovements', 'Movimentação de estoque', 'Lojinha', (m) => m.product],
  ['pdvShifts','Turno de caixa','Financeiro',c=>c.operator+' · '+c.point],
  ['pdvCharges','Cobrança de PDV','Financeiro',c=>c.code+' · '+c.operator],
  ['pdvSales','Venda de PDV','Financeiro',c=>c.code+' · '+c.operator],
  ['pdvClosings','Fechamento de turno','Financeiro',c=>c.operator],
  ['bankFeed','Transação bancária simulada','Financeiro',r=>r.id+' · '+(r.reference||'sem referência')],
  ['orders', 'Pedido', 'Pedido', (o) => `${o.id} · ${o.buyer || ''}`],
  ['plans', 'Plano de sócio', 'Plano', (p) => p.name],
  ['members', 'Membro', 'Membro', (m) => m.name],
  ['partners', 'Parceiro', 'Membro', (p) => p.name],
  ['events', 'Evento', 'Evento', (e) => e.name],
  ['trips', 'Viagem', 'Viagem', (t) => t.name],
  ['sports', 'Modalidade', 'Esporte', (s) => s.name],
  ['athletes', 'Atleta', 'Esporte', (a) => a.name],
  ['transactions', 'Lançamento', 'Financeiro', (t) => t.desc],
  ['accounts', 'Conta', 'Financeiro', (a) => a.name],
  ['reimbursements', 'Reembolso', 'Financeiro', (r) => r.desc],
  ['agenda', 'Compromisso', 'Agenda', (a) => a.title],
  ['polls', 'Votação', 'Agenda', (p) => p.question], ['boardTasks','Tarefa','Agenda',t=>t.title], ['boardMeetings','Reunião','Agenda',m=>m.title], ['sportAssets','Material','Esporte',a=>a.name], ['sportGames','Competição','Esporte',g=>g.title], ['siteCampaigns','Campanha','Site',c=>c.title]
];
export const AUDIT_CATS = ['Lojinha', 'Pedido', 'Plano', 'Membro', 'Evento', 'Viagem', 'Esporte', 'Financeiro', 'Agenda', 'Site', 'Cargos', 'Configuração','Institucional'];
const SINGLES = [
  ['storeConfig', 'Configurações da loja editadas', 'Configuração'],
  ['finSettings', 'Configurações financeiras editadas', 'Financeiro'],
  ['rolePerms', 'Permissões dos cargos alteradas', 'Cargos'], ['institution','Registros institucionais alterados','Institucional'], ['managementRules','Regras da Central alteradas','Configuração']
];

const ser = (v) => { try { return JSON.stringify(v); } catch { return ''; } };
let base = null;

export function snapshot(state) {
  const snap = { cols: {}, single: {}, site: { ...(state.siteContent || {}), ...Object.fromEntries(Object.entries(state.siteLists || {}).map(([id, a]) => ['list:' + id, JSON.stringify(a)])), 'build:menu': ser(state.siteNav || null), 'build:paginas': ser((state.sitePages || []).map(p => [p.id, p.title, p.blocks])), 'build:extras': ser(state.siteExtra || null), 'build:inicio': ser(state.siteHome || null) } };
  for (const [key] of COLS) {
    const m = new Map();
    for (const it of (state[key] || [])) if (it && it.id !== undefined) { const str = ser(it); m.set(String(it.id), { s: str, get it() { return JSON.parse(str); } }); }
    snap.cols[key] = m;
  }
  for (const [key] of SINGLES) snap.single[key] = ser(state[key]);
  return snap;
}
/* Marca o estado atual como "ponto de partida" (depois de carregar da nuvem, por exemplo). */
export function auditBaseline(state) { base = snapshot(state); }
export function auditCheckpoint(){return base;}
export function auditRestore(checkpoint){base=checkpoint;}

function who(state) { return state.user?.name || 'Diretoria'; }
function push(state, cat, action, text) {
  state.audit = state.audit || [];
  const at = new Date().toISOString(), by = who(state);
  const last = state.audit[0];
  /* Digitar num campo grava várias vezes seguidas: junta no mesmo registro (mesma pessoa, mesmo texto, até 3 min). */
  if (last && last.by === by && last.cat === cat && last.action === action && last.text === text && Date.now() - new Date(last.at).getTime() < 180000) { last.at = at; last.n = (last.n || 1) + 1; return; }
  state.audit.unshift({ id: 'au-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), at, by, cat, action, text });
  if (state.audit.length > 600) state.audit.length = 600;
}

/* Compara com a última foto e registra o que mudou. Chame a cada gravação. */
export function auditCheck(state) {
  if (!base) { base = snapshot(state); return 0; }
  const now = snapshot(state); let n = 0;
  for (const [key, label, cat, name] of COLS) {
    const a = base.cols[key], b = now.cols[key];
    for (const [id, cur] of b) {
      const old = a.get(id);
      const nm = String(name(cur.it) || id).slice(0, 80);
      if (!old) { push(state, cat, `${label} criado`, nm); n++; continue; }
      if (old.s === cur.s) continue;
      let action = `${label} editado`, text = nm;
      const o = old.it, c = cur.it;
      if (key === 'orders' && o.status !== c.status) { action = `Pedido ${String(c.status || '').toLowerCase()}`; text = `${nm} (${o.status} → ${c.status})`; }
      else if (key === 'members' && o.role !== c.role) { action = 'Cargo alterado'; text = `${nm}: ${o.role || '—'} → ${c.role || '—'}`; }
      else if (key === 'members' && !!o.socio !== !!c.socio) { action = c.socio ? 'Sócio ativado' : 'Sócio desativado'; }
      else if (key === 'products' && (o.price !== c.price || o.socioPrice !== c.socioPrice)) { action = 'Preço alterado'; text = `${nm}: R$ ${o.price} → R$ ${c.price}`; }
      else if (key === 'products' && o.stock !== c.stock) { action = 'Estoque alterado'; text = `${nm}: ${o.stock} → ${c.stock}`; }
      else if (key === 'products' && !!o.published !== !!c.published) { action = c.published ? 'Produto publicado' : 'Produto despublicado'; }
      else if (key === 'coupons' && !!o.active !== !!c.active && o.active !== undefined) { action = c.active === false ? 'Cupom desativado' : 'Cupom ativado'; }
      push(state, cat, action, text); n++;
    }
    for (const [id, old] of a) if (!b.has(id)) { push(state, cat, `${label} removido`, String(name(old.it) || id).slice(0, 80)); n++; }
  }
  for (const [key, text, cat] of SINGLES) if (base.single[key] !== now.single[key]) { push(state, cat, text, ''); n++; }
  const keys = new Set([...Object.keys(base.site), ...Object.keys(now.site)]);
  for (const k of keys) if (base.site[k] !== now.site[k]) {
    if (k.startsWith('build:')) { const T = { menu: 'Menu (abas) do site', paginas: 'Páginas criadas', extras: 'Blocos extras nas abas', inicio: 'Seções da página inicial' }[k.slice(6)]; push(state, 'Site', 'Construtor do site alterado', T); n++; continue; }
    if (k.startsWith('list:')) { const L = SITE_LISTS[k.slice(5)]; push(state, 'Site', now.site[k] === undefined ? 'Lista do site restaurada' : 'Lista do site editada', `${L ? L.label : k} (${now.site[k] ? JSON.parse(now.site[k]).length : 0} itens)`); n++; continue; }
    const f = SITE_FIELD[k.split('@')[0]] && !k.includes('@') ? SITE_FIELD[k] : null;
    const lbl = f ? f.label : k.includes('@') ? `${SITE_FIELD[k.split('@')[0]]?.label || k.split('@')[0]} (enquadramento)` : k;
    const cleared = now.site[k] === undefined || now.site[k] === '';
    push(state, 'Site', cleared ? 'Texto do site restaurado' : 'Site editado', f?.type === 'image' ? `${lbl} (imagem)` : f?.type === 'toggle' ? `${lbl}: ${now.site[k] ? 'ligado' : 'desligado'}` : `${lbl}${cleared ? '' : ': ' + String(now.site[k]).replace(/\s+/g, ' ').slice(0, 70)}`); n++;
  }
  base = snapshot(state);
  return n;
}
