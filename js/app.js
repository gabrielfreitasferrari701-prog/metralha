import { merge, aplicarNoLugar } from './merge.js';
import { loadPlans } from './especial-core.js';
import {demoRole,stateCheckpoint} from './local-commit.js';
import {modalA11y,releaseModalFocus} from './ui.js';
import './img-fix.js';
import { loadState, saveState, fmtBRL, esc, migrateState } from './store.js';
import { scheduleSheetSync } from './sheets-sync.js';
import { supabase, fetchCloudWorkspace, scheduleCloudSave, logPublicOrder, logFormResponse, fetchPendingPaymentProofs, hydrateIncomingProofs, useCloudVersion, quandoJuntar, painel, usarModoFiltrado, modoFiltrado } from './supabase.js';
import { renderDashboard, renderAgenda } from './views-inicio.js';
import { renderLojinha } from './views-lojinha.js';
import { renderEventos } from './views-eventos.js';
import { renderMaquininha } from './views-pdv.js';
import { renderViagens } from './views-viagens.js';
import { renderTurmas, renderPerfil, applyAppearance } from './views-gestao.js';
import { renderMembros } from './views-membros.js';
import { renderFinanceiro } from './views-financeiro.js';
import { allowedRoutes, isRetiredModule, setServerAccess } from './members-core.js';
import { accessFor, accessFromPerms, AREAS } from './acesso.js';
import { renderAcessos } from './views-acessos.js';
import { renderEsportes } from './views-esportes.js';
import { renderRestituicoesPage } from './views-restituicoes.js';
import { openSearch } from './search.js';
import { renderSite, renderHistorico } from './views-site.js';
import { auditCheck, auditBaseline, auditCheckpoint, auditRestore } from './audit.js';
import { openProofModal } from './ui.js';
import { mountPersonProfiles } from './person-profile.js';
import { openMemberDrawer } from './views-membros.js';
import { syncPdvWatch } from './views-pdv-central.js';

// O link de convite vem depois do # (não vai para os registros do servidor) e é guardado antes de a navegação mexer no endereço.
let conviteToken = /^#convite=([a-f0-9]{48})$/.exec(location.hash)?.[1] || '';
if (conviteToken) history.replaceState(null, '', location.pathname + location.search);
const state = loadState();
let meuAcesso = null;                 // o que o banco liberou para quem entrou
let vendoComo = null;                 // administrador conferindo o painel de outra pessoa

/* ---- O que o acesso esconde na tela ---- */
const ROTA_AREA = { lojinha: 'lojinha', eventos: 'eventos', viagens: 'viagens', maquininha: 'maquininha', pdv: 'maquininha', membros: 'membros', financeiro: 'financeiro', esportes: 'esportes', site: 'site' };
// Abas de dentro que pertencem a uma aba principal.
const ABA_MAE = {
  lojinha: { cupons: 'produtos', posvenda: 'pedidos', comercial: 'pedidos', estoque: 'retirada', encomendas: 'retirada' },
  eventos: { geral: 'ingressos', analises: 'ingressos', operacao: 'porta', config: 'financeiro' },
  viagens: { tarefas: 'programacao', checklist: 'programacao', config: 'financeiro', restituicoes: 'financeiro' }
};
const acessoNaTela = () => vendoComo || (meuAcesso && !meuAcesso.admin ? meuAcesso : null);
const areaDaRota = () => currentRoute === 'restituicoes' ? (acessoNaTela()?.perms.areas.viagens === 2 ? 'viagens' : 'financeiro') : ROTA_AREA[currentRoute];
const soConsulta = () => { const a = acessoNaTela(), area = areaDaRota(); return !!a && !!area && a.perms.areas[area] === 1; };
const abaEscondida = () => {
  const a = acessoNaTela(), area = areaDaRota(), fora = a?.perms.abas[area];
  if (!fora?.length) return false;
  const aba = currentSubtab || AREAS.find(x => x[0] === area)[3][0]?.[0];
  return fora.includes(ABA_MAE[area]?.[aba] || aba);
};
function aplicarAcesso() {
  const a = acessoNaTela();
  document.body.classList.toggle('so-consulta', soConsulta());
  if (!a) return;
  const esconder = el => el.classList.add('acesso-oculto');
  const main = document.getElementById('mainContent');
  for (const aba of a.perms.abas[areaDaRota()] || []) main.querySelectorAll(`[data-subtab="${aba}"], option[value="${aba}"]`).forEach(esconder);
  const botoes = document.querySelectorAll('#mainContent button, #mainContent a, #modalRoot button, #modalRoot a, #drawerRoot button');
  if (!a.perms.chaves.exportar) botoes.forEach(el => { if (/\b(CSV|PDF|Excel|XLSX|Exportar|Baixar)\b/i.test(el.textContent)) esconder(el); });
  if (!a.perms.chaves.apagar) botoes.forEach(el => { if ([el.textContent, el.getAttribute('aria-label'), el.title].some(t => /^\s*(Apagar|Excluir)\b/i.test(t || ''))) esconder(el); });
}
let aplicando = 0;
new MutationObserver(() => { if (!aplicando) aplicando = requestAnimationFrame(() => { aplicando = 0; aplicarAcesso(); }); }).observe(document.body, { childList: true, subtree: true });

function verComo(pessoa) {
  vendoComo = { perms: pessoa.perms, funcoes: pessoa.funcoes, nome: pessoa.nome };
  setServerAccess(accessFromPerms(pessoa.perms, pessoa.funcoes));
  navigate('dashboard');
}
function voltarAoMeu() {
  vendoComo = null;
  setServerAccess(accessFor(['admin']));
  navigate('acessos');
}

/* Sai e não deixa cópia dos dados no aparelho. */
async function sairDoAparelho(apagar = true) {
  if (apagar) { try { localStorage.removeItem('metralha_gestao_v4'); localStorage.removeItem('metralha_sheet_sync_v1'); } catch {} }
  try { await supabase.auth.signOut(); } catch {}
  sessionStorage.removeItem('metralha_director_ok');
  sessionStorage.removeItem('metralha_view_as');
}
let restoreSavedState=stateCheckpoint(state);
const checkpointSaved=()=>{restoreSavedState=stateCheckpoint(state);};
let currentRoute = 'dashboard';
let currentSubtab = null;

/* Outra aba do painel salvou: atualiza esta sozinha, senão tudo que for salvar aqui é recusado.
   Com janela aberta ou campo sendo digitado, mantém o aviso e atualiza quando terminar. */
function syncOtherTab() {
  if (!document.getElementById('storageWarning')?.textContent.includes('outra aba')
    && !document.getElementById('storageWarning')?.textContent.startsWith('Outra aba')) return;
  const busy = !document.getElementById('modalRoot')?.classList.contains('hidden')
    || document.getElementById('drawerRoot')?.children.length
    || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  if (busy) return;
  const fresh = loadState();
  Object.keys(state).forEach(key => { if (!(key in fresh)) delete state[key]; });
  Object.assign(state, fresh);
  auditBaseline(state); checkpointSaved();
  document.getElementById('storageWarning')?.remove();
  render();
}
window.addEventListener('storage', () => setTimeout(syncOtherTab, 0));
window.addEventListener('focus', syncOtherTab);
document.addEventListener('click', () => setTimeout(syncOtherTab, 0), true);
/* A página atual fica no endereço (#/modulo/aba): recarregar volta para o mesmo lugar e o "voltar" do celular funciona. */
function readHash() {
  const [route, tab] = location.hash.replace(/^#\/?/, '').split('/');
  if (route === 'planilha' || (route === 'financeiro' && tab === 'planilha')) {
    history.replaceState(null, '', location.pathname + location.search + '#/financeiro/extrato');
    return { r: 'financeiro', s: 'extrato' };
  }
  try {
    const r = decodeURIComponent(route), s = tab ? decodeURIComponent(tab) : null;
    if (isRetiredModule(r)) {
      history.replaceState(null, '', location.pathname + location.search + '#/dashboard');
      return { r: 'dashboard', s: null };
    }
    if (r === 'lojinha' && s === 'formularios') {
      history.replaceState(null, '', location.pathname + location.search + '#/lojinha/produtos');
      return { r: 'lojinha', s: 'produtos' };
    }
    return { r, s };
  } catch {
    return { r: 'dashboard', s: null };
  }
}
{ const h = readHash(); if (h.r) { currentRoute = h.r; currentSubtab = h.s; } }
const routeHash = () => `#/${encodeURIComponent(currentRoute)}${currentSubtab ? '/' + encodeURIComponent(currentSubtab) : ''}`;
function syncHash(push) { const h = routeHash(); if (location.hash === h) return; const url = location.pathname + location.search + h; push ? history.pushState(null, '', url) : history.replaceState(null, '', url); }
window.addEventListener('popstate', () => { const h = readHash(); currentRoute = h.r || 'dashboard'; currentSubtab = h.s; render(); });
let authUser = null;
let syncState = 'local'; // local | syncing | synced | saving | error

if (state.storeConfig?.primaryColor) {
  document.documentElement.style.setProperty('--accent', state.storeConfig.primaryColor);
}

const ICONS = {
  acessos: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  dashboard: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>',
  agenda: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  lojinha: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
  eventos: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/></svg>',
  maquininha: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/><line x1="6" y1="15" x2="10" y2="15"/><line x1="14" y1="15" x2="18" y2="15"/></svg>',
  viagens: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/><circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/></svg>',
  restituicoes: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/><circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/></svg>',
  membros: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  financeiro: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
  site: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><path d="M8 14h8"/></svg>',
  historico: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  esportes: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M6.7 6.7l10.6 10.6"/><path d="M17.3 6.7L6.7 17.3"/></svg>',
  turmas: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  perfil: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>'
};

const NAV_GROUPS = [
  { label: 'Principal', items: [{ id: 'dashboard', label: 'Início' }, { id: 'agenda', label: 'Agenda' }, { id: 'lojinha', label: 'Lojinha da Metralha' }, { id: 'eventos', label: 'Eventos & Ingressos' }, { id: 'maquininha', label: 'Maquininha' }, { id: 'viagens', label: 'Minhas Viagens' }, { id: 'restituicoes', label: 'Restituições' }] },
  { label: 'Gestão', items: [{ id: 'membros', label: 'Membros & Sócios' }, { id: 'financeiro', label: 'Gestão Financeira' }, { id: 'esportes', label: 'Esportes' }] },
  { label: 'Site e segurança', items: [{ id: 'site', label: 'Meu Site' }, { id: 'historico', label: 'Histórico' }, { id: 'acessos', label: 'Acessos' }] },
  { label: 'Conta', items: [{ id: 'turmas', label: 'Minhas Turmas' }, { id: 'perfil', label: 'Meu Perfil' }] }
];

/* Só quem cuida do financeiro alimenta a planilha. */
function mirrorToSheet() {
  // Quem recebe só parte dos dados não escreve na planilha: ela ficaria incompleta.
  if (!modoFiltrado() && !vendoComo && allowedRoutes(state, sessionStorage.getItem('metralha_view_as') || '').has('financeiro')) scheduleSheetSync(state);
}

function persist() {
  if (vendoComo || soConsulta()) { restoreSavedState(); toast(vendoComo ? 'Você está só conferindo: nada é salvo.' : 'Seu acesso aqui é só de consulta.'); return false; }
  const checkpoint=auditCheckpoint(), previousAudit=structuredClone(state.audit||[]);
  try { auditCheck(state); } catch (e) { console.warn('auditoria', e); }
  if (!saveState(state)) {
    auditRestore(checkpoint); state.audit=previousAudit; restoreSavedState();applyAppearance(state);
    if(state.storeConfig?.primaryColor)document.documentElement.style.setProperty('--accent',state.storeConfig.primaryColor);
    toast('Alteração não salva. Os dados anteriores foram preservados. Confira o aviso e tente novamente.');
    return false;
  }
  checkpointSaved();
  if (authUser) {
    mirrorToSheet();
    scheduleCloudSave(state, authUser, (status) => {
      syncState = status;
      if (status === 'conflict') toast('Outra pessoa mexeu na mesma venda ou pagamento. Sua última alteração não foi para a nuvem: recarregue a página, confira e refaça.');
      renderAuthBanner();
    });
  }
  return true;
}

function toast(msg) {
  const root = document.getElementById('toastRoot');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function closeModal() {
  const root = document.getElementById('modalRoot');
  root.classList.add('hidden');
  root.innerHTML = '';releaseModalFocus(root);
}

function openModal(title, bodyHtml, onBind, wide = false) {
  const root = document.getElementById('modalRoot');
  if(!root.__modalFocus&&!root.contains(document.activeElement))root.__modalFocus=document.activeElement;
  root.innerHTML = `<div class="modal-box ${wide ? 'wide' : ''}"><div class="modal-header"><strong style="font-family:var(--font-display);font-size:17px;">${title}</strong><button class="icon-btn" data-close-modal aria-label="Fechar">✕</button></div><div>${bodyHtml}</div></div>`;
  root.classList.remove('hidden');
  root.querySelectorAll('[data-close-modal]').forEach(b => b.addEventListener('click', closeModal));
  root.onclick = (e) => { if (e.target === root) closeModal(); };
  if (onBind) onBind(root);modalA11y(root,root.querySelector('.modal-box'),closeModal);
}

/* Interceptor global: qualquer link <a href="data:..."> abre no visualizador seguro de comprovantes (nunca em aba em branco). */
document.addEventListener('click', (e) => {
  const a = e.target?.closest?.('a[href^="data:"]');
  if (!a || a.hasAttribute('download')) return;
  e.preventDefault();
  openProofModal(openModal, a.getAttribute('href'), { title: a.getAttribute('title') || 'Comprovante anexado' });
});

/* ==================== SUPABASE AUTH MODAL ==================== */
function renderAuthBanner() {
  const footer = document.querySelector('.sidebar-footer');
  if (!footer) return;
  let box = document.getElementById('cloudAuthBox');
  if (!box) {
    box = document.createElement('div');
    box.id = 'cloudAuthBox';
    box.style.marginBottom = '10px';
    footer.prepend(box);
  }
  if (authUser) {
    const label = syncState === 'saving' ? 'Salvando na nuvem...' : syncState === 'conflict' ? 'Desatualizado: recarregue' : syncState === 'error' ? 'Erro ao sincronizar' : 'Nuvem Supabase ativa';
    const dot = syncState === 'error' || syncState === 'conflict' ? '#ef4444' : '#10b981';
    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:var(--bg-elevated);border-radius:8px;border:1px solid var(--border-subtle);font-size:11.5px;">
        <span style="display:flex;align-items:center;gap:6px;"><span style="width:8px;height:8px;border-radius:50%;background:${dot};display:inline-block;"></span>${label}</span>
        <button class="text-accent" id="btnLogoutCloud" style="font-weight:600;font-size:11.5px;">Sair</button>
      </div>
    `;
    box.querySelector('#btnLogoutCloud')?.addEventListener('click', async () => {
      await sairDoAparelho(modoFiltrado() || syncState === 'synced');
      location.reload();
    });
  } else {
    box.innerHTML = `
      <div class="text-muted" style="font-size:12px;margin-bottom:6px">Sessão encerrada</div>
      <button class="btn btn-primary btn-sm" id="btnOpenLogin" style="width:100%;">Entrar</button>
    `;
    box.querySelector('#btnOpenLogin')?.addEventListener('click', () => location.reload());
  }
}

/* ==================== LOJA PÚBLICA COMPLETA (6 ABAS DO VÍDEO) ==================== */
/* Abre o site público de verdade (o mesmo que os alunos veem), na aba certa. */
function openPublicStore(initialTab = 'products') {
  const map = { products: 'loja', event: 'eventos', esportes: 'modalidades', socios: 'associado', parceiros: 'parceiros', links: 'links', compras: 'loja' };
  window.open(`https://metralha.vercel.app/?aba=${map[initialTab] || 'inicio'}`, '_blank', 'noopener');
}

const navItems = NAV_GROUPS.flatMap(group => group.items);
const navById = new Map(navItems.map(item => [item.id, item]));
function readNavigation() {
  try {
    const saved = JSON.parse(localStorage.getItem('metralha_navigation') || '{}');
    const valid = list => Array.isArray(list) ? [...new Set(list.filter(id => navById.has(id)))] : [];
    return { collapsed: !!saved?.collapsed, favorites: valid(saved?.favorites), recent: valid(saved?.recent).slice(0, 5) };
  } catch {
    return { collapsed: false, favorites: [], recent: [] };
  }
}
const navigation = readNavigation();
function saveNavigation() {
  try { localStorage.setItem('metralha_navigation', JSON.stringify(navigation)); } catch {}
}
function recordNavigation(allowed) {
  if (!navById.has(currentRoute) || !allowed.has(currentRoute) || navigation.recent[0] === currentRoute) return;
  navigation.recent = [currentRoute, ...navigation.recent.filter(id => id !== currentRoute)].slice(0, 5);
  saveNavigation();
}
function navShortcut(id) {
  const item = navById.get(id);
  return `<button class="nav-shortcut" data-route="${id}" aria-label="Abrir atalho: ${esc(item.label)}">${ICONS[id]}<span>${esc(item.label)}</span></button>`;
}
function renderNavigationTools(allowed) {
  const header = document.querySelector('.sidebar-header');
  let toggle = document.getElementById('sidebarCollapse');
  if (!toggle) {
    toggle = document.createElement('button');
    toggle.id = 'sidebarCollapse';
    toggle.className = 'icon-btn sidebar-collapse';
    toggle.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m7-11-3 3 3 3"/></svg>';
    toggle.onclick = () => { navigation.collapsed = !navigation.collapsed; saveNavigation(); renderSidebar(); };
    header.appendChild(toggle);
  }
  document.body.classList.toggle('sidebar-collapsed', navigation.collapsed);
  toggle.setAttribute('aria-expanded', String(!navigation.collapsed));
  toggle.setAttribute('aria-label', navigation.collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral');
  toggle.title = toggle.getAttribute('aria-label');
  const search = document.getElementById('gsOpen');
  search?.setAttribute('aria-label', 'Buscar no painel');
  if (search) search.title = 'Buscar no painel (Ctrl ou ⌘ + K)';
  let strip = document.getElementById('navigationContext');
  if (!strip) {
    strip = document.createElement('div');
    strip.id = 'navigationContext';
    strip.className = 'navigation-context';
    document.getElementById('mainContent').before(strip);
  }
  const item = navById.get(currentRoute);
  strip.innerHTML = `<div class="context-inner"><span class="context-path">Diretoria <span aria-hidden="true">/</span> <strong>${esc(item?.label || 'Página')}</strong></span>${item && allowed.has(item.id) ? `<button class="context-favorite" aria-pressed="${navigation.favorites.includes(item.id)}" title="Salvar módulo nos favoritos"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/></svg><span>${navigation.favorites.includes(item.id) ? 'Favorito' : 'Favoritar'}</span></button>` : ''}</div>`;
  strip.querySelector('.context-favorite')?.addEventListener('click', () => {
    navigation.favorites = navigation.favorites.includes(item.id) ? navigation.favorites.filter(id => id !== item.id) : [...navigation.favorites, item.id];
    saveNavigation(); renderSidebar();
    strip.querySelector('.context-favorite')?.focus({ preventScroll: true });
  });
}

function renderSidebar() {
  const org = state.orgs.find(o => o.id === state.activeOrgId) || state.orgs[0];
  document.getElementById('sidebarOrgName').textContent = org.name;
  document.getElementById('sidebarOrgSub').textContent = org.subtitle;
  document.getElementById('sidebarUserName').textContent = state.user.name;
  document.getElementById('sidebarUserRole').textContent = authUser ? authUser.email : demoRole(state);
  const nav = document.getElementById('sidebarNav');
  const allowed = allowedRoutes(state, sessionStorage.getItem('metralha_view_as') || '');
  recordNavigation(allowed);
  const favorites = navigation.favorites.filter(id => allowed.has(id));
  const recent = navigation.recent.filter(id => allowed.has(id) && id !== currentRoute && !favorites.includes(id));
  const shortcuts = (ids, label) => ids.length ? `<details class="nav-extra" ${label === 'Favoritos' ? 'open' : ''}><summary>${label}</summary>${ids.map(navShortcut).join('')}</details>` : '';
  const scrollTop = nav.scrollTop;
  const extras = shortcuts(favorites, 'Favoritos') + shortcuts(recent, 'Recentes');
  nav.innerHTML = extras + NAV_GROUPS.map(g => ({ ...g, items: g.items.filter(it => allowed.has(it.id) && !(it.id === 'restituicoes' && allowed.has('viagens'))) })).filter(g => g.items.length).map(g => `<div class="nav-section-label">${g.label}</div>${g.items.map(it => `<button class="nav-item ${currentRoute === it.id ? 'active' : ''}" data-route="${it.id}" title="${esc(it.label)}" aria-label="${esc(it.label)}" ${currentRoute === it.id ? 'aria-current="page"' : ''}>${ICONS[it.id] || ''}<span>${it.label}</span>${it.id === 'lojinha' && state.orders.filter(o => o.status === 'Pendente').length ? `<span class="nav-badge">${state.orders.filter(o => o.status === 'Pendente').length}</span>` : ''}${it.id === 'esportes' && (state.sportRequests || []).filter(r => r.status === 'Pendente').length ? `<span class="nav-badge">${state.sportRequests.filter(r => r.status === 'Pendente').length}</span>` : ''}</button>`).join('')}`).join('');
  nav.scrollTop = scrollTop;
  nav.querySelectorAll('[data-route]').forEach(btn => btn.addEventListener('click', () => { navigate(btn.dataset.route); closeMobileMenu(); }));
  renderAuthBanner();
  renderNavigationTools(allowed);
  syncAdminDock();
}

function syncAdminDock() {
  const dock=document.getElementById('adminMobileDock'); if(!dock)return;
  const allowed=allowedRoutes(state, sessionStorage.getItem('metralha_view_as')||'');
  let n=1;
  dock.querySelectorAll('[data-dock-r]').forEach(b=>{
    const r=b.dataset.dockR; b.hidden=!allowed.has(r);if(!b.hidden)n++;
    const active=r===currentRoute&&(r!=='eventos'||['porta','operacao'].includes(currentSubtab)); b.classList.toggle('active',active);
    if(active&&!b.hidden)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  });
  dock.style.gridTemplateColumns='repeat('+n+', minmax(0,1fr))';
}
function navigate(route, subtab = null) {
  if (isRetiredModule(route)) { route = 'dashboard'; subtab = null; }
  if (route === 'lojinha' && subtab === 'formularios') subtab = 'produtos';
  const changed = route !== currentRoute || subtab !== currentSubtab;
  currentRoute = route; currentSubtab = subtab;
  render(); syncHash(changed);
  if (changed) window.scrollTo({ top: 0, behavior: 'instant' });
}

async function syncIncomingProofs(silent = true) {
  const { data: proofs, error } = await fetchPendingPaymentProofs();
  if(error){if(!silent)toast('Não foi possível buscar os comprovantes. Confira a conexão e tente novamente.');return 0;}
  const n = hydrateIncomingProofs(state, proofs);
  if (n > 0) {
    if(!persist()){if(!silent)toast("Não foi possível guardar os comprovantes recebidos.");return 0;}
    render();
    if (!silent) toast(`${n} novo(s) comprovante(s) recebido(s) pelos links!`);
  } else if (!silent) {
    toast('Nenhum comprovante novo aguardando sincronização.');
  }
  return n;
}

let lastScreen = '';
function render() {
  applyAppearance(state);
  renderSidebar();
  const main = document.getElementById('mainContent');
  const screen = `${currentRoute}/${currentSubtab || ''}`;
  main.classList.toggle('is-still', screen === lastScreen);
  lastScreen = screen;
  const ctx = { state, subtab: currentSubtab || undefined, navigate, persist, openModal, closeModal, toast, openPublicStore, syncIncomingProofs, rerender: render, verComo, sair: async () => { await sairDoAparelho(modoFiltrado() || syncState === 'synced'); location.href = '/admin'; } };
  // Aba tirada do acesso: cai na primeira liberada.
  if (abaEscondida()) {
    const area = areaDaRota(), fora = acessoNaTela().perms.abas[area];
    currentSubtab = AREAS.find(x => x[0] === area)[3].map(t => t[0]).find(t => !fora.includes(t)) || null;
    ctx.subtab = currentSubtab || undefined;
  }
  // Disposição no celular (mobile.css). Só Minhas Turmas fica como sempre foi.
  const comoAntes = currentRoute === 'turmas';
  document.body.dataset.celular = comoAntes ? '' : currentRoute === 'agenda' ? 'lista' : 'grade';
  const map = { acessos: renderAcessos, dashboard: renderDashboard, agenda: renderAgenda, maquininha: renderMaquininha, pdv: renderMaquininha, lojinha: renderLojinha, eventos: renderEventos, viagens: renderViagens, restituicoes: renderRestituicoesPage, membros: renderMembros, financeiro: renderFinanceiro, esportes: renderEsportes, site: renderSite, historico: renderHistorico, turmas: renderTurmas, perfil: renderPerfil };
  const viewAs = sessionStorage.getItem('metralha_view_as') || '';
  const allowed = allowedRoutes(state, viewAs);
  let view;
  if (!Object.hasOwn(map, currentRoute)) {
    view = {
      html: '<div class="card"><h2>Página não encontrada</h2><button class="btn btn-primary" id="goHome">Voltar ao início</button></div>',
      bind: root => root.querySelector('#goHome').addEventListener('click', () => navigate('dashboard'))
    };
  } else if (!allowed.has(currentRoute) || abaEscondida()) {
    const first = ['dashboard', 'agenda', 'lojinha', 'eventos', 'viagens', 'membros', 'financeiro', 'esportes', 'perfil'].find(r => allowed.has(r));
    view = { html: `<div class="card" style="max-width:560px;margin:40px auto;text-align:center;padding:32px;"><div style="font-size:34px;">🔒</div><h2>Sem acesso a este módulo</h2><p class="text-muted">O seu cargo não libera esta área. Fale com a Presidência para ajustar as permissões.</p>${first ? `<button class="btn btn-primary" data-route-go="${first}">Ir para o que você pode acessar</button>` : ''}</div>`, bind: (r) => r.querySelector('[data-route-go]')?.addEventListener('click', (e) => navigate(e.target.dataset.routeGo)) };
  } else view = (map[currentRoute] || renderDashboard)(ctx);
  main.innerHTML = (viewAs ? `<div class="card" style="margin-bottom:14px;padding:10px 16px;display:flex;justify-content:space-between;align-items:center;gap:10px;border-color:rgba(245,208,24,.4);background:rgba(245,208,24,.08);"><span>👁️ Vendo o painel como <strong>${esc(viewAs)}</strong></span><button class="btn btn-secondary btn-xs" id="exitViewAs">Voltar ao meu acesso</button></div>` : '') + view.html;
  if (vendoComo) main.insertAdjacentHTML('afterbegin', `<div class="so-consulta-aviso">Vendo o painel como ${esc(vendoComo.nome)}. Nada é salvo. <button type="button" class="btn btn-secondary btn-sm" id="voltarMeu">Voltar ao meu acesso</button></div>`);
  else if (soConsulta()) main.insertAdjacentHTML('afterbegin', '<div class="so-consulta-aviso">Somente consulta</div>');
  main.querySelector('#voltarMeu')?.addEventListener('click', voltarAoMeu);
  main.querySelector('#exitViewAs')?.addEventListener('click', () => { sessionStorage.removeItem('metralha_view_as'); render(); });
  try { syncPdvWatch(state, navigate, currentRoute); } catch (error) { console.error('Aviso de cobranças indisponível', error); }
  try { if (view.bind) view.bind(main); } catch (error) { console.error("Falha ao ativar a tela",currentRoute,currentSubtab,error); toast("Algumas ações desta tela não carregaram. Reabra o módulo para tentar novamente."); }
  aplicarAcesso();
  /* Abas que não cabem: mostra a ativa e um degradê indicando que dá para arrastar. */
  main.querySelectorAll('.subtabs').forEach(bar => {
    const act = bar.querySelector('.subtab-btn.active');
    if (act && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = Math.max(0, bar.scrollLeft + act.getBoundingClientRect().left - bar.getBoundingClientRect().left - (bar.clientWidth - act.offsetWidth) / 2);
    const upd = () => { bar.classList.toggle('more-right', bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 4); bar.classList.toggle('more-left', bar.scrollLeft > 4); };
    upd(); bar.addEventListener('scroll', upd, { passive: true });
  });
}

const sidebarMedia=window.matchMedia('(max-width: 768px)');
function setSidebarAccessibility(){const sb=document.getElementById('sidebar');sb.inert=sidebarMedia.matches&&!sb.classList.contains('open');}
sidebarMedia.addEventListener('change',setSidebarAccessibility);
setSidebarAccessibility();
function closeMobileMenu() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarOverlay').classList.remove('open');
  document.getElementById('mobileMenuBtn').setAttribute('aria-expanded', 'false');
  setSidebarAccessibility();
}
document.getElementById('mobileMenuBtn').setAttribute('aria-controls', 'sidebar');
document.getElementById('mobileMenuBtn').setAttribute('aria-expanded', 'false');
document.getElementById('mobileMenuBtn').addEventListener('click', () => {
  const open = document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('sidebarOverlay').classList.toggle('open', open);
  document.getElementById('mobileMenuBtn').setAttribute('aria-expanded', String(open));
  setSidebarAccessibility();
});
document.getElementById('sidebarOverlay').addEventListener('click', closeMobileMenu);
document.getElementById('brandHomeBtn').addEventListener('click', () => navigate('dashboard'));
document.getElementById('sidebarProfileBtn').addEventListener('click', () => { navigate('perfil', 'carteirinha'); closeMobileMenu(); });
document.getElementById('mobilePublicBtn')?.addEventListener('click', () => window.open('https://metralha.vercel.app/', '_blank'));

/* ==================== DIRECTOR GATE (ADMIN.HTML) ==================== */
// Sem sessão com acesso liberado, o painel fica escondido e nada é carregado da nuvem.
async function initDirectorGate() {
  const gate = document.getElementById('directorGate');
  const form = document.getElementById('directorGateForm');
  const errEl = document.getElementById('gateErr');
  const btn = document.getElementById('gateSubmitBtn');
  const okEl = document.getElementById('gateOk');
  let convite = null;
  const lock = message => { errEl.textContent = message || ''; gate.classList.remove('hidden'); btn.disabled = false; btn.textContent = convite ? 'Entrar no painel' : 'Entrar no Painel'; };

  // Quem chega pelo link só cria a senha.
  async function abrirConvite() {
    try { convite = await painel('verConvite', { token: conviteToken }); }
    catch (e) { conviteToken = ''; return lock(e.message); }
    okEl.textContent = `${convite.nome}, ${convite.de || 'a diretoria'} liberou seu acesso como ${convite.funcoes.join(' e ')}. Você ${convite.resumo} Crie uma senha de pelo menos 8 caracteres.`;
    form.elements.email.value = convite.email;
    form.elements.email.readOnly = true;
    form.elements.password.minLength = 8;
    form.elements.password.autocomplete = 'new-password';
    document.getElementById('gateRepeatGroup').classList.remove('hidden');
    form.elements.repeat.required = true;
    lock();
  }
  async function aceitarConvite(fd) {
    const senha = String(fd.get('password'));
    if (senha !== String(fd.get('repeat'))) return lock('As duas senhas não são iguais.');
    btn.disabled = true; btn.textContent = 'Criando...'; errEl.textContent = '';
    try { await painel('aceitar', { token: conviteToken, senha }); } catch (e) { return lock(e.message); }
    await sairDoAparelho();
    const { error } = await supabase.auth.signInWithPassword({ email: convite.email, password: senha });
    if (error) return lock('Senha criada. Recarregue a página e entre com ela.');
    conviteToken = ''; convite = null; form.reset();
    form.elements.email.readOnly = false;
    document.getElementById('gateRepeatGroup').classList.add('hidden');
    form.elements.repeat.required = false; okEl.textContent = '';
    await enter();
  }
  async function enter() {
    try {
      const { data: sess } = await supabase.auth.getSession();
      const user = sess?.session?.user;
      if (!user) return lock();
      const { data: rows, error } = await supabase.from('org_memberships').select('role').eq('org_id', 'org-metralha').eq('user_id', user.id).eq('active', true);
      if (error) return lock('Não foi possível conferir seu acesso. Verifique a internet e recarregue a página.');
      sessionStorage.removeItem('metralha_view_as');
      const roles = rows.map(row => row.role);
      if (roles.includes('admin')) {
        meuAcesso = accessFor(roles);
        setServerAccess(meuAcesso);
        abrirPainel();
        return initCloud();
      }
      let eu;
      try { eu = await painel('eu'); }
      catch (e) {
        if (e.status === 401 || e.status === 403) await sairDoAparelho();
        return lock(e.message);
      }
      meuAcesso = accessFromPerms(eu.perms, eu.funcoes);
      setServerAccess(meuAcesso);
      usarModoFiltrado((dados, recusado) => {
        if (dados) { Object.assign(state, dados); if (saveState(state)) { auditBaseline(state); checkpointSaved(); } render(); }
        const area = areaDaRota();
        if (recusado.includes('confirmar')) toast('Confirmar pagamento ou estornar não está no seu acesso. Nada dessa ação foi salvo.');
        else if (recusado.includes('transactions')) toast('O lançamento não está no seu acesso. Nada dessa ação foi salvo.');
        else if (recusado.some(k => (AREA_DADOS[area] || []).includes(k))) toast('Essa mudança não está no seu acesso e não foi salva.');
      });
      // Só mostra depois que a cópia liberada chegou: nada que tenha ficado no aparelho aparece antes.
      if (!await initCloud()) return lock('Não foi possível carregar os dados. Confira a internet e recarregue a página.');
      abrirPainel();
    } catch {
      lock('Não foi possível conferir seu acesso. Verifique a internet e recarregue a página.');
    }
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    if (convite) return aceitarConvite(fd).catch(() => lock('Não foi possível criar o acesso. Verifique a internet.'));
    okEl.textContent = '';
    btn.disabled = true; btn.textContent = 'Entrando...'; errEl.textContent = '';
    const { error } = await supabase.auth.signInWithPassword({ email: String(fd.get('email')).trim(), password: String(fd.get('password')) });
    if (error) return lock(/invalid login/i.test(error.message) ? 'E-mail ou senha incorretos.' : error.message);
    enter();
  });
  function abrirPainel() {
    document.body.classList.remove('locked');
    gate.classList.add('hidden');
    render();
  }
  if (conviteToken) await abrirConvite(); else await enter();
}
const AREA_DADOS = { lojinha: ['products', 'orders', 'coupons', 'forms'], eventos: ['events'], viagens: ['trips'], membros: ['members', 'plans', 'partners'], financeiro: ['transactions', 'accounts', 'paymentLinks'], esportes: ['sports', 'athletes', 'sportCosts'], maquininha: ['pdvShifts', 'pdvCharges'], site: ['siteContent'] };

/* Outra pessoa salvou primeiro: a nuvem já recebeu as duas mudanças juntas; aqui a tela acompanha. */
quandoJuntar((enviado, junto, repetidos) => {
  const agora = merge(enviado, JSON.parse(JSON.stringify(state)), junto);
  const antes = JSON.parse(JSON.stringify(state));
  aplicarNoLugar(state, agora);
  if (!saveState(state)) { aplicarNoLugar(state, antes); return false; }
  auditBaseline(state); checkpointSaved();
  // Não redesenha por cima de quem está digitando.
  if (!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) render();
  if (repetidos.some(p => !/^\.(activeOrgId|activeEventId|user|_mig|audit|finSettings)(\.|$)/.test(p))) toast('Outra pessoa mudou a mesma informação antes de você. Ficou a dela: confira.');
});

/* ==================== BOOT SUPABASE CLOUD SYNC ==================== */
async function initCloud() {
  const { data: cloudData, updatedAt, error: cloudError } = await fetchCloudWorkspace('org-metralha');
  if (!cloudError && !cloudData) useCloudVersion(null);
  if (cloudError) toast('Não foi possível ler a nuvem. Nada será gravado nela até você recarregar a página.');
  if (cloudData && typeof cloudData === 'object') {
    // Cópia filtrada substitui tudo: o que outra conta deixou no aparelho não fica.
    if (modoFiltrado()) { localStorage.removeItem('metralha_gestao_v4'); const vazio = loadState(); Object.keys(state).forEach(k => delete state[k]); Object.assign(state, vazio); }
    const lido = structuredClone(cloudData);
    Object.assign(state, cloudData); if (!cloudData._mig) state._mig = {}; migrateState(state);
    if(saveState(state)){auditBaseline(state);checkpointSaved();useCloudVersion(updatedAt, lido);}else{restoreSavedState();toast("Não foi possível carregar a cópia da nuvem neste aparelho.");}
    if (state.storeConfig?.primaryColor) document.documentElement.style.setProperty('--accent', state.storeConfig.primaryColor);
    render();
  }
  if (modoFiltrado() && !cloudData) return false;
  if (!modoFiltrado() || ['lojinha', 'eventos', 'financeiro'].some(a => meuAcesso.perms.areas[a] === 2)) await syncIncomingProofs(true);

  const { data: sessData } = await supabase.auth.getSession();
  if (sessData?.session?.user) {
    authUser = sessData.session.user;
    syncState = 'synced';
    sessionStorage.setItem('metralha_director_ok', '1');
    document.getElementById('directorGate')?.classList.add('hidden');
    state.user.email = authUser.email || state.user.email;
    if (authUser.user_metadata?.full_name) state.user.name = authUser.user_metadata.full_name;
    render();
    mirrorToSheet();
    // Deixa o histórico da ficha pronto; para quem não é do financeiro o banco devolve vazio.
    loadPlans().then(mirrorToSheet).catch(() => {});
  }

  supabase.auth.onAuthStateChange(async (_event, session) => {
    // O Supabase avisa a cada volta para a aba e renovação de sessão; só redesenha se a pessoa mudou.
    if ((session?.user?.id || null) === (authUser?.id || null)) { authUser = session?.user || null; return; }
    authUser = session?.user || null;
    if (authUser) {
      syncState = 'synced';
      state.user.email = authUser.email || state.user.email;
      if (authUser.user_metadata?.full_name) state.user.name = authUser.user_metadata.full_name;
      // Push initial seed to cloud if cloud was empty
      const { data: existing } = await fetchCloudWorkspace('org-metralha');
      if (!existing) persist();
    } else {
      syncState = 'local';
    }
    render();
  });
  return true;
}

/* Busca global: Ctrl+K / ⌘K, "/" fora de campos, ou o botão da barra lateral. */
const searchCtx = () => ({ state, navigate, persist, openModal, closeModal, toast, openPublicStore, rerender: render, get subtab() { return currentSubtab || undefined; } });
function mountSearchButtons() {
  const head = document.querySelector('.sidebar-header');
  if (head && !document.getElementById('gsOpen')) { const b = document.createElement('button'); b.id = 'gsOpen'; b.className = 'gs-trigger'; b.innerHTML = '<span>🔎 Buscar…</span><kbd>' + (/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K') + '</kbd>'; b.addEventListener('click', () => { closeMobileMenu(); openSearch(searchCtx()); }); head.appendChild(b); }
  const bar = document.querySelector('.mobile-topbar');
  if (bar && !document.getElementById('gsOpenM')) { const b = document.createElement('button'); b.id = 'gsOpenM'; b.className = 'icon-btn'; b.setAttribute('aria-label', 'Buscar'); b.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>'; b.addEventListener('click', () => openSearch(searchCtx())); const last = bar.lastElementChild; bar.insertBefore(b, last); }
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !document.getElementById('gsRoot')) {
    const modal = document.getElementById('modalRoot');
    if (!modal.classList.contains('hidden')) { closeModal(); e.preventDefault(); return; }
    if (document.getElementById('sidebar').classList.contains('open')) { closeMobileMenu(); document.getElementById('mobileMenuBtn').focus(); e.preventDefault(); return; }
  }
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing && !document.querySelector('#modalRoot:not(.hidden)'))) {
    if (document.getElementById('directorGate') && !document.getElementById('directorGate').classList.contains('hidden')) return;
    e.preventDefault(); openSearch(searchCtx());
  }
});
mountSearchButtons();
mountPersonProfiles({ getState: () => state, getContext: searchCtx,
  allowed: () => allowedRoutes(state, sessionStorage.getItem('metralha_view_as') || ''),
  manage: id => { navigate('membros'); openMemberDrawer(searchCtx(), id); } });

auditBaseline(state);checkpointSaved();
render();
initDirectorGate();

/* === Mobile Native UX + Offline Pill + Native Dropdown Closer + Global Error Shield (Admin) === */
(function initAdminMobileUX() {
  window.addEventListener('unhandledrejection', (ev) => {
    console.warn('[Metralha Admin] Async error caught:', ev.reason);
    toast('Não foi possível concluir esta ação. Confira a conexão e tente novamente.');
  });


  if (!document.getElementById('adminMobileDock')) {
    const dock = document.createElement('nav');
    dock.id = 'adminMobileDock';
    dock.className = 'admin-mobile-dock';
    dock.setAttribute('aria-label', 'Acesso rápido mobile');
    dock.innerHTML = `
      <button type="button" data-dock-r="dashboard" data-dock-s=""><span class="dock-ic" aria-hidden="true">${ICONS.dashboard}</span><span>Início</span></button>
      <button type="button" data-dock-r="maquininha" data-dock-s="cobrar"><span class="dock-ic" aria-hidden="true">${ICONS.maquininha}</span><span>PDV</span></button>
      <button type="button" data-dock-r="eventos" data-dock-s="porta"><span class="dock-ic" aria-hidden="true">${ICONS.eventos}</span><span>Portaria</span></button>
      <button type="button" data-dock-r="financeiro" data-dock-s="extrato"><span class="dock-ic" aria-hidden="true">${ICONS.financeiro}</span><span>Caixa</span></button>
      <button type="button" data-dock-menu="1"><span class="dock-ic" aria-hidden="true">☰</span><span>Menu</span></button>
    `;
    document.body.appendChild(dock);
    const syncDock = syncAdminDock;
    dock.addEventListener('click', (e) => {
      const btn = e.target.closest('button'); if (!btn) return;
      if (btn.dataset.dockMenu) { document.getElementById('mobileMenuBtn')?.click(); return; }
      const r = btn.dataset.dockR, sub = btn.dataset.dockS || null;
      if (!allowedRoutes(state, sessionStorage.getItem('metralha_view_as')||'').has(r)) return;
      closeMobileMenu();
      if (typeof navigate === 'function') navigate(r, sub);
      else location.hash = sub ? `#/${r}/${sub}` : `#/${r}`;
      syncDock();
    });
    window.addEventListener('hashchange', syncDock);
    syncDock();
  }


  document.addEventListener('click', (e) => {
    document.querySelectorAll('details.act-menu[open]').forEach(d => {
      if (!d.contains(e.target)) d.removeAttribute('open');
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') document.querySelectorAll('details.act-menu[open]').forEach(d => d.removeAttribute('open'));
  });


  const sb = document.getElementById('sidebar');
  if (sb && !sb.dataset.swipeBound) {
    sb.dataset.swipeBound = '1';
    let sx = 0, sy = 0;
    sb.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    sb.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].clientX - sx;
      const dy = Math.abs(e.changedTouches[0].clientY - sy);
      if (dx < -55 && dy < 70 && sb.classList.contains('open')) document.getElementById('mobileMenuBtn')?.click();
    }, { passive: true });
  }


  if (!document.getElementById('adminTopBtn')) {
    const topBtn = document.createElement('button');
    topBtn.id = 'adminTopBtn';
    topBtn.type = 'button';
    topBtn.className = 'smart-top-btn';
    topBtn.setAttribute('aria-label', 'Voltar ao topo');
    topBtn.textContent = '↑';
    document.body.appendChild(topBtn);
    topBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    window.addEventListener('scroll', () => { topBtn.classList.toggle('show', window.scrollY > 460); }, { passive: true });
  }


  if (!document.getElementById('netStatusPill')) {
    const pill = document.createElement('div');
    pill.id = 'netStatusPill';
    pill.className = 'net-status-pill';
    pill.setAttribute('role', 'status');
    document.body.appendChild(pill);
    let hideT = 0;
    const showNet = (offline) => {
      clearTimeout(hideT);
      pill.textContent = offline ? 'Sem internet · confira se os dados foram salvos' : '🟢 Conexão restabelecida';
      pill.classList.toggle('is-offline', offline);
      pill.classList.add('show');
      if (!offline) hideT = setTimeout(() => pill.classList.remove('show'), 2800);
    };
    window.addEventListener('offline', () => showNet(true));
    window.addEventListener('online', () => showNet(false));
    if (!navigator.onLine) showNet(true);
  }


  const markWideTables = () => {

    document.querySelectorAll('.table-wrap').forEach(tw => {
      tw.classList.toggle('is-scrollable', window.innerWidth <= 768 && tw.scrollWidth > tw.clientWidth + 8);
    });
  };
  new MutationObserver(() => requestAnimationFrame(markWideTables)).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('resize', markWideTables, { passive: true });
  setTimeout(markWideTables, 300);
})();
// Mantém o aviso de cobranças abertas atualizado (expiração) sem redesenhar a tela.
setInterval(() => { try { syncPdvWatch(state, navigate, currentRoute); } catch { /* aviso opcional */ } }, 20000);

