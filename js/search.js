/* Busca global do painel (Ctrl+K ou ⌘K): acha membro, pedido, ingresso, produto, evento, viagem,
   inscrito, time ou qualquer tela, e abre direto no lugar certo. */
import { esc, fmtBRL } from './store.js';
import { closeDrawer } from './ui.js';
import { allowedRoutes, currentMember, memberRoles, permsForRoles } from './members-core.js';
import { openMemberDrawer } from './views-membros.js';
import { openOrderDrawer as openShopOrder, openProductModal } from './views-lojinha.js';
import { openOrderDrawer as openEventOrder } from './views-eventos.js';
import { openRegDrawer } from './views-viagens.js';
import { setActiveTeam } from './views-esportes.js';

const PAGES = [
  ['Indicadores gerenciais','gerencia','indicadores','relatório comparativo mês desempenho'], ['Alertas e tarefas','gerencia','alertas','automação notificações regras'], ['Fila de aprovações','gerencia','aprovacoes','decisões pendências conferência'], ['Automações de tarefas','gerencia','automacoes','agenda execução em lote'], ['Conferência de dados','gerencia','revisao','integridade revisão produção'],
  ['Início', 'dashboard', null, 'painel resumo pendências votação enquete'],
  ['Agenda', 'agenda', null, 'calendário compromissos avisos'],
  ['Lojinha da Metralha', 'lojinha', null, 'loja vendas'],
  ['Eventos & Ingressos', 'eventos', null, 'festas bilheteria'],
  ['Maquininha', 'maquininha', null, 'pdv ponto de venda cartão pagamentos'],
  ['Minhas Viagens', 'viagens', null, 'viagens excursões'],
  ['Membros & Sócios', 'membros', null, 'membros associados alunos'],
  ['Gestão Financeira', 'financeiro', null, 'financeiro finanças dinheiro saldo caixa'],
  ['Esportes', 'esportes', null, 'modalidades times atletas'],
  ['Meu Site', 'site', null, 'site edição página pública'],
  ['Histórico', 'historico', null, 'auditoria registro alterações'],
  ['Minhas Turmas', 'turmas', null, 'painéis'],
  ['Meu Perfil', 'perfil', null, 'conta tema aparência senha'],
  ['Meu Site: aviso, logo e título', 'site', 'aviso', 'editar textos site público logo faixa aviso'],
  ['Meu Site: página inicial', 'site', 'inicio', 'editar textos cartões destaques hero vitrine'],
  ['Meu Site: títulos das páginas', 'site', 'paginas', 'editar textos loja sócio modalidades'],
  ['Meu Site: quem somos', 'site', 'atletica', 'editar história atlética diretoria'],
  ['Meu Site: rodapé e contatos', 'site', 'rodape', 'editar whatsapp e-mail instagram redes sociais contato'],
  ['Meu Site: políticas', 'site', 'politicas', 'editar entrega trocas privacidade termos reembolso'],
  ['Histórico de auditoria', 'historico', null, 'log quem mudou alterações registro auditoria segurança'],
  ['Estoque e fornecedores','lojinha','estoque','inventário movimentações compras encomendas reposição sku'],
  ['Produtos da lojinha', 'lojinha', 'produtos', 'loja estoque kit promoção'],
  ['Pedidos da lojinha', 'lojinha', 'pedidos', 'vendas aprovar exportar produção'],
  ['Retirada de produtos', 'lojinha', 'retirada', 'entrega retirar'],
  ['Ponto de venda da lojinha', 'lojinha', 'pdv', 'pdv vender caixa'],
  ['Cupons', 'lojinha', 'cupons', 'desconto código'],
  ['Patrimônio institucional','institucional','patrimonio','inventário bens equipamentos'], ['Contratos','institucional','patrocinadores','patrocínio contrato'], ['Estatuto','institucional','documentos','regimento documentos'], ['Transição','institucional','transicao','relatório anual gestão'], ['Comunicados','institucional','comunicados','portal aluno avisos'], ['Formulários', 'formularios', '', 'inscrição respostas seletivo'], ['Tarefas da diretoria','agenda','tarefas','kanban prazo'], ['Reuniões','agenda','reunioes','ata pauta votação'], ['Competições e materiais','esportes','operacao','convocação instrumentos empréstimo'],
  ['Prévia da página da loja', 'lojinha', 'pagina', 'banner cor slogan site'],
  ['Configurações da loja', 'lojinha', 'config', 'loja no ar retirada cnpj'],
  ['Todos os eventos', 'eventos', 'lista', 'festa'],
  ['Ingressos e lotes', 'eventos', 'ingressos', 'lote combo cortesia'],
  ['Pedidos do evento', 'eventos', 'pedidos', 'ingressos vendidos'],
  ['Portaria (leitor de QR)', 'eventos', 'porta', 'check-in entrada qr porta'],
  ['Ponto de venda do evento', 'eventos', 'pdv', 'pdv ingresso'],
  ['Promoters', 'eventos', 'promoters', 'vendedores link'],
  ['Financeiro do evento', 'eventos', 'financeiro', 'margem custos bar'],
  ['Todas as viagens', 'viagens', 'lista', 'intermed'],
  ['Inscrições da viagem', 'viagens', 'inscricoes', 'inscritos pacote'],
  ['Documentos da viagem', 'viagens', 'documentos', 'matrícula rg comissão'],
  ['Ônibus e embarque', 'viagens', 'onibus', 'assento lista de embarque'],
  ['Programação e avisos da viagem', 'viagens', 'programacao', 'cronograma'],
  ['Tarefas da viagem', 'viagens', 'tarefas', 'checklist'],
  ['Membros', 'membros', 'lista', 'alunos sócios associados'],
  ['Pedidos de associação', 'membros', 'pedidos', 'aprovar sócio'],
  ['Planos de sócio', 'membros', 'planos', 'associação preço'],
  ['Parceiros', 'membros', 'parceiros', 'benefícios descontos'],
  ['Carteirinha', 'membros', 'carteirinha', 'cartão sócio qr'],
  ['Cargos e permissões', 'membros', 'cargos', 'acesso diretoria'],
  ['Rotina da Tesouraria', 'financeiro', 'rotina', 'visão geral vencimentos prioridades agenda financeiro'],
  ['Extrato', 'financeiro', 'extrato', 'caixa saldo transações lançamentos'],
  ['A receber', 'financeiro', 'receber', 'parcelas cobrança links pix'],
  ['A pagar', 'financeiro', 'pagar', 'fornecedores contas vencimentos pagamentos'],
  ['Controle por diretoria','financeiro','diretorias','centro custos orçamento despesas compromissos'],
  ['Prestação de contas','financeiro','prestacao','transparência relatório mensal fechamento'],
  ['Parcerias e fornecedores','financeiro','parcerias','patrocínio contrato pedido fornecedor compromisso'],
  ['Projeção de caixa','financeiro','projecao','fluxo previsão cenário vencimento 30 60 90 180 dias'],
  ['Custos por operação','financeiro','custos','rateio despesa produto evento viagem'],
  ['Rentabilidade','financeiro','viabilidade','ponto de equilíbrio margem contribuição simulação'],
  ['Relatório consolidado','financeiro','consolidado','relatórios financeiro diretoria reunião PDF'],
  ['Metas e resultados','financeiro','metas','indicadores margem rentabilidade desempenho objetivos'],
  ['Planejamento financeiro', 'financeiro', 'planejamento', 'orçamento centros custos projeção fechamento'],
  ['Conciliação', 'financeiro', 'conciliacao', 'mercado pago conferir'],
  ['Reembolsos', 'financeiro', 'reembolsos', 'estorno devolver'],
  ['Relatórios financeiros', 'financeiro', 'relatorios', 'gráficos receitas despesas'],
  ['Contas', 'financeiro', 'contas', 'banco caixinha'],
  ['Categorias e ajustes', 'financeiro', 'config', 'categorias financeiras configurações'],
  ['Times e modalidades', 'esportes', 'times', 'treino bateria'],
  ['Atletas', 'esportes', 'atletas', 'jogadores'],
  ['Calendário de treinos', 'esportes', 'calendario', 'treinos semana'],
  ['Solicitações para entrar em times', 'esportes', 'solicitacoes', 'pedidos atletas']
];

const GROUP_W = { Eventos: 0, Viagens: 0, Times: 0, Membros: 0.1, Telas: 0.2, 'Pedidos da lojinha': 0.3, Ingressos: 0.3, 'Inscritos em viagens': 0.3, Produtos: 0.4 };
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const digits = (s) => String(s || '').replace(/\D/g, '');

function buildIndex(state) {
  const out = [];
  const role=sessionStorage.getItem('metralha_view_as') || '',me=currentMember(state);
  const allowed=allowedRoutes(state,role),financeFull=role?!!permsForRoles(state,[role]).financeiro:!me||!!permsForRoles(state,memberRoles(me),me.isAdmin).financeiro;
  const groupRoutes = {
    Membros: 'membros', 'Pedidos da lojinha': 'lojinha', Produtos: 'lojinha',
    Eventos: 'eventos', Ingressos: 'eventos', Viagens: 'viagens',
    'Inscritos em viagens': 'viagens', Times: 'esportes'
  };
  const add = (group, icon, title, sub, hay, run) => {
    if (group !== 'Telas' && !allowed.has(groupRoutes[group])) return;
    out.push({ group, icon, title, sub, hay: norm(title + ' ' + sub + ' ' + hay), dig: digits(hay), run });
  };
  for (const [l, r, s, k] of PAGES) if (allowed.has(r)&&(r!=='financeiro'||financeFull||s==='prestacao')) add('Telas', '↪', l, '', k, (c) => c.navigate(r, s));
  for (const m of state.members || []) add('Membros', '👤', m.name, [m.turma, m.status || (m.socio ? 'Sócio' : 'Não sócio')].filter(Boolean).join(' • '), `${m.email} ${m.phone} ${m.cpf}`, (c) => { c.navigate('membros', 'lista'); openMemberDrawer(c, m.id); });
  for (const o of state.orders || []) add('Pedidos da lojinha', '🛍️', `#${o.code} — ${o.buyer || 'Comprador'}`, `${fmtBRL(o.total || 0)} • ${o.status}`, `${o.code} ${o.whatsapp} ${o.email} ${o.cpf}`, (c) => { c.navigate('lojinha', 'pedidos'); openShopOrder(c, o); });
  for (const p of state.products || []) add('Produtos', p.emoji || '📦', p.name, `${fmtBRL(p.price || 0)}${p.published === false ? ' • não publicado' : ''}`, `${p.category}`, (c) => { c.navigate('lojinha', 'produtos'); openProductModal(c, p, !!p.isKit); });
  for (const ev of state.events || []) {
    add('Eventos', '🎟️', ev.name, `${ev.location || ''}`, '', (c) => { c.state.activeEventId = ev.id; c.navigate('eventos', 'geral'); });
    for (const o of ev.orders || []) {
      const codes = (o.tickets || []).map(t => `${t.code} ${t.holder} ${t.cpf}`).join(' ');
      add('Ingressos', '🎫', `#${o.code} — ${o.buyer}`, `${ev.name} • ${o.status}`, `${o.code} ${o.cpf} ${o.email} ${o.phone} ${codes}`, (c) => { c.state.activeEventId = ev.id; c.navigate('eventos', 'pedidos'); openEventOrder(c, ev, o); });
    }
  }
  for (const t of state.trips || []) {
    add('Viagens', '🚌', t.name, `${t.destination || t.city || ''}`, '', (c) => { c.state.activeTripId = t.id; c.navigate('viagens', 'geral'); });
    for (const r of t.registrations || []) add('Inscritos em viagens', '🧳', r.name, `${t.name} • ${r.status || ''}`, `${r.code} ${r.cpf} ${r.email} ${r.whatsapp} ${r.turma}`, (c) => { c.state.activeTripId = t.id; c.navigate('viagens', 'inscricoes'); openRegDrawer(c, t, r); });
  }
  for (const s of state.sports || []) add('Times', s.icon || '🏅', s.name, s.coach ? `Técnico(a): ${s.coach}` : (s.kind || ''), s.slug || '', (c) => { setActiveTeam(s.id); c.navigate('esportes', 'times'); });
  return out;
}

function search(index, q) {
  const nq = norm(q).trim(), dq = digits(q);
  if (!nq) return index.filter(i => i.group === 'Telas').slice(0, 8);
  const words = nq.split(/\s+/);
  const scored = [];
  for (const it of index) {
    let ok = words.every(w => it.hay.includes(w));
    if (!ok && dq.length >= 4 && it.dig.includes(dq)) ok = true;
    if (!ok) continue;
    const t = norm(it.title);
    const score = (t.startsWith(nq) ? 0 : t.includes(nq) ? 1 : 2) + (GROUP_W[it.group] ?? 0.3);
    scored.push([score, it]);
  }
  return scored.sort((a, b) => a[0] - b[0]).slice(0, 40).map(x => x[1]);
}

export function openSearch(ctx) {
  if (document.getElementById('gsRoot')) return;
  const index = buildIndex(ctx.state);
  const root = document.createElement('div');
  root.id = 'gsRoot';
  root.className = 'gs-overlay';
  root.innerHTML = `<div class="gs-box" role="dialog" aria-label="Buscar no painel"><div class="gs-input-row"><span class="gs-ico">🔎</span><input class="gs-input" id="gsQ" placeholder="Buscar membro, pedido, ingresso, CPF, produto, tela…" autocomplete="off"/><button type="button" class="gs-kbd" id="gsX" aria-label="Fechar">Esc</button></div><div class="gs-results" id="gsRes"></div><div class="gs-foot"><span><kbd>↑</kbd><kbd>↓</kbd> navegar</span><span><kbd>Enter</kbd> abrir</span><span class="gs-count" id="gsCount"></span></div></div>`;
  document.body.appendChild(root);
  const q = root.querySelector('#gsQ'), res = root.querySelector('#gsRes');
  let list = [], sel = 0;
  const previousFocus = document.activeElement;
  const close = () => {
    root.remove(); document.removeEventListener('keydown', onKey, true);
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  };
  const go = (it) => { if (!it) return; close(); closeDrawer(); ctx.closeModal?.(); it.run(ctx); };
  const draw = () => {
    list = search(index, q.value);
    sel = Math.min(sel, Math.max(0, list.length - 1));
    let last = '';
    res.innerHTML = list.length ? list.map((it, i) => { const head = it.group !== last ? `<div class="gs-group">${esc(it.group)}</div>` : ''; last = it.group; return `${head}<button class="gs-item ${i === sel ? 'active' : ''}" data-i="${i}"><span class="gs-item-ico">${esc(it.icon)}</span><span class="gs-item-txt"><strong>${esc(it.title)}</strong>${it.sub ? `<span>${esc(it.sub)}</span>` : ''}</span><span class="gs-enter">↵</span></button>`; }).join('') : `<div class="gs-empty">Nada encontrado para “${esc(q.value)}”. Tente nome, CPF, telefone ou código do pedido.</div>`;
    root.querySelector('#gsCount').textContent = q.value.trim() ? `${list.length} resultado${list.length === 1 ? '' : 's'}` : 'atalho: Ctrl+K';
    res.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => go(list[+b.dataset.i])));
    res.querySelector('.gs-item.active')?.scrollIntoView({ block: 'nearest' });
  };
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.max(0, Math.min(sel + 1, list.length - 1)); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); go(list[sel]); }
  }
  document.addEventListener('keydown', onKey, true);
  root.querySelector('#gsX').addEventListener('click', () => close());
  root.addEventListener('mousedown', (e) => { if (e.target === root) close(); });
  q.addEventListener('input', () => { sel = 0; draw(); });
  draw();
  setTimeout(() => q.focus(), 0);
}
