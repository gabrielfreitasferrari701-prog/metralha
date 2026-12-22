import {siteSnapshot,applySiteSnapshot,siteEqual,saveVersion} from './site-revision.js';
/* "Meu Site": a diretoria edita à mão todos os textos, fotos e links do site público, sem precisar de ajuda técnica.
   "Histórico": registro de auditoria de quem mudou o quê. */
import { esc, siteUrl } from './store.js';
import { badge, emptyState, filterChips, downloadCsvRows, compressImage, confirmDialog, uid, fmtDate, copyText, bindDragSort } from './ui.js';
import { SITE_GROUPS, SITE_FIELD, SITE_LISTS, sc, scIsSet, siteWhere, blockOf, blockTitle } from './site-content.js';
import { quickHtml, bindQuick, parseRef } from './inline-edit.js';
import { navItems, findPage, homeOrder, HOME_SECTIONS, BLOCK_TYPES, newBlock, blockSummary, blockList, ensureNav, moveNav, toggleNav, addPage, addLink, delNav, moveHome, toggleHome } from './site-pages.js';
import { POLICIES } from './content.js';
import { AUDIT_CATS } from './audit.js';

let histCat = 'Todas', histWho = '', histQ = '', histDays = 'all', histN = 60;
let msSeen = false, draftMode=false;
let msMode = 'text', msBp = 'inicio';
let msRef = null, msGid = 'aviso', msView = 'edit', msDevice = 'desktop', msFrameReady = false, msMsgHandler = null;

function fieldHtml(state, f) {
  const set = scIsSet(state, f.k);
  const v = sc(state, f.k);
  const w = siteWhere(f.k);
  let input;
  if (f.type === 'toggle') input = `<label class="switch"><input type="checkbox" data-sk="${f.k}" ${v ? 'checked' : ''}/><span class="switch-track"></span></label>`;
  else if (f.type === 'area') input = `<textarea class="input" rows="${f.rows || 3}" data-sk="${f.k}" placeholder="${esc(f.def)}">${esc(set ? v : '')}</textarea>`;
  else if (f.type === 'image') input = `<div class="ms-img">${v ? `<img src="${esc(v)}" alt=""/>` : '<span class="text-dim">Sem imagem própria (usa a original)</span>'}<label class="btn btn-sm btn-outline">Escolher foto<input type="file" accept="image/*" data-sk-file="${f.k}" hidden/></label>${(state.siteMedia||[]).length?`<select class="select" data-sk-media="${f.k}"><option value="">Escolher da biblioteca</option>${state.siteMedia.map(m=>`<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select>`:''}</div>`;
  else input = `<input class="input" type="${f.type === 'url' ? 'url' : 'text'}" data-sk="${f.k}" value="${esc(set ? v : '')}" placeholder="${esc(f.def)}"/>`;
  return `<div class="ms-field ${f.type === 'toggle' ? 'ms-row' : ''}" data-fk="${f.k}">
    <div class="ms-lab"><strong>${esc(f.label)}</strong>${set ? ' <span class="ms-edited">editado</span>' : ''}${f.hint ? `<div class="text-dim" style="font-size:12px;">${esc(f.hint)}</div>` : ''}
      <div class="ms-where">📍 ${esc(w.label)} <button type="button" class="ms-see" data-sk-see="${f.k}">Mostrar na prévia</button></div></div>
    ${input}
    ${set ? `<button class="ms-reset" data-sk-reset="${f.k}" title="Voltar ao texto original">↺ Restaurar original</button>` : (f.type === 'text' || f.type === 'area' || f.type === 'url') && f.def ? `<div class="ms-def">Texto atual do site: ${esc(String(f.def).slice(0, 140))}${String(f.def).length > 140 ? '…' : ''}</div>` : ''}
  </div>`;
}
function groupHtml(state, g) {
  const blocks = []; const idx = {};
  g.fields.forEach(f => { const b = blockOf(f.k); if (!(b in idx)) { idx[b] = blocks.length; blocks.push({ b, fs: [] }); } blocks[idx[b]].fs.push(f); });
  const one = blocks.length === 1 && g.id === 'politicas';
  return blocks.map(x => `<section class="ms-block">${one ? '' : `<h4>${esc(blockTitle(x.b))}</h4>`}<div class="ms-grid">${x.fs.map(f => fieldHtml(state, f)).join('')}</div></section>`).join('');
}
function blkListHtml(state, page, where, title, hint) {
  const arr = blockList(state, page, where) || [];
  const rows = arr.map((b, i) => `<div draggable="true" class="bd-row bd-blk ${b.hidden ? 'off' : ''}" data-bd-ref="B:${page}:${where}:${i}"><span class="bd-name">${esc(blockSummary(b))}${b.hidden ? ' <small>(oculto)</small>' : ''}</span><span class="bd-btns"><button data-bd-act="bup" data-w="${where}" data-i="${i}" ${i === 0 ? 'disabled' : ''} title="Subir">↑</button><button data-bd-act="bdown" data-w="${where}" data-i="${i}" ${i >= arr.length - 1 ? 'disabled' : ''} title="Descer">↓</button><button data-bd-act="bhide" data-w="${where}" data-i="${i}" title="${b.hidden ? 'Mostrar' : 'Ocultar'}">${b.hidden ? '🙈' : '👁'}</button><button data-bd-act="bdel" data-w="${where}" data-i="${i}" title="Excluir">🗑</button></span></div>`).join('');
  return `<div class="bd-sec"><h4>${esc(title)}</h4>${hint ? `<p class="text-dim bd-hint">${esc(hint)}</p>` : ''}${rows || '<p class="text-dim bd-hint">Nenhum bloco ainda.</p>'}
    <details class="bd-add"><summary>＋ Adicionar bloco</summary><div class="bd-pal">${Object.entries(BLOCK_TYPES).map(([t, T]) => `<button data-bd-add="${t}" data-w="${where}">${T.icon}<span>${esc(T.label)}</span></button>`).join('')}</div></details></div>`;
}
function buildHtml(state) {
  const nav = navItems(state); const sel = nav.find(n => n.id === msBp) || nav[0]; msBp = sel.id;
  const menu = nav.map((n, i) => `<div class="bd-row ${n.id === msBp ? 'on' : ''} ${n.hidden ? 'off' : ''}" data-bd-sel="${esc(n.id)}"><span class="bd-name">${esc(n.label)}${n.kind === 'link' ? ' 🔗' : n.builtin ? '' : ' ✨'}${n.hidden ? ' <small>(oculta)</small>' : ''}</span><span class="bd-btns"><button data-bd-act="nup" data-id="${esc(n.id)}" ${i === 0 ? 'disabled' : ''} title="Mover para a esquerda">↑</button><button data-bd-act="ndown" data-id="${esc(n.id)}" ${i >= nav.length - 1 ? 'disabled' : ''} title="Mover para a direita">↓</button><button data-bd-act="nhide" data-id="${esc(n.id)}" title="${n.hidden ? 'Mostrar no menu' : 'Ocultar do menu'}">${n.hidden ? '🙈' : '👁'}</button><button data-bd-act="nedit" data-id="${esc(n.id)}" title="Renomear">✏️</button>${n.builtin ? '' : `<button data-bd-act="ndel" data-id="${esc(n.id)}" title="Excluir">🗑</button>`}</span></div>`).join('');
  let page = '';
  if (sel.kind === 'link') page = `<div class="bd-sec"><h4>Link do menu</h4><p class="text-dim bd-hint">Esta aba abre o endereço ${esc(sel.url || '(vazio)')} em vez de uma página. Clique em ✏️ para mudar o nome ou o endereço.</p></div>`;
  else if (sel.kind === 'page') page = blkListHtml(state, sel.id, 'blocks', `Blocos da página “${sel.label}”`, 'Monte a página adicionando blocos. Clique num bloco para editar, ou dê 2 cliques nele na prévia.');
  else page = blkListHtml(state, sel.id, 'top', 'Blocos no topo da aba', 'Aparecem antes do conteúdo original desta aba.') + blkListHtml(state, sel.id, 'bottom', 'Blocos no fim da aba', 'Aparecem depois do conteúdo original desta aba.');
  let home = '';
  if (sel.id === 'inicio') { const o = homeOrder(state), hid = state.siteHome?.hidden || {}; home = `<div class="bd-sec"><h4>Seções da página inicial</h4><p class="text-dim bd-hint">Mude a ordem ou esconda as partes originais do início.</p>${o.map((id, i) => `<div class="bd-row ${hid[id] ? 'off' : ''}"><span class="bd-name">${esc(HOME_SECTIONS.find(h => h.id === id).label)}${hid[id] ? ' <small>(oculta)</small>' : ''}</span><span class="bd-btns"><button data-bd-act="hup" data-id="${id}" ${i === 0 ? 'disabled' : ''}>↑</button><button data-bd-act="hdown" data-id="${id}" ${i >= o.length - 1 ? 'disabled' : ''}>↓</button><button data-bd-act="hhide" data-id="${id}">${hid[id] ? '🙈' : '👁'}</button></span></div>`).join('')}</div>`; }
  return `<div class="card ms-card"><h3 style="margin:0 0 4px;">🧱 Abas e páginas</h3><p class="text-dim" style="margin:0 0 12px;font-size:13px;">Crie, renomeie, esconda, reordene ou exclua abas. Toque numa aba para ver e montar o conteúdo dela.</p>
    <div class="bd-sec"><h4>Menu do site</h4>${menu}<div class="bd-new"><input class="input" id="bdName" placeholder="Nome da nova aba"/><button class="btn btn-sm btn-primary" data-bd-act="newpage">＋ Nova página</button><button class="btn btn-sm btn-outline" data-bd-act="newlink">＋ Link externo</button></div></div></div>
    <div class="card ms-card" style="margin-top:12px;"><h3 style="margin:0 0 8px;">Conteúdo de “${esc(sel.label)}”</h3>${page}${home}</div>`;
}
const groupOf = (k) => SITE_GROUPS.find(g => g.fields.some(f => f.k === k));

export function renderSite(ctx) {
  const { state:live, persist:commit, toast } = ctx;
  if(ctx.subtab==='versoes'||ctx.subtab==='midias'||ctx.subtab==='campanhas')return renderSiteManage(ctx);
  if(draftMode&&!live.siteDraft)draftMode=false;
  const state=draftMode?applySiteSnapshot({...live},live.siteDraft.snapshot):live;
  const persist=()=>{if(draftMode){live.siteDraft.snapshot=siteSnapshot(state);live.siteDraft.updatedAt=new Date().toISOString();}const ok=commit();if(ok===false)toast('Não foi possível salvar. Verifique o espaço ou recarregue.');return ok;};
  if (SITE_GROUPS.some(g => g.id === ctx.subtab)) msGid = ctx.subtab;
  if (!msSeen) { msSeen = true; if (innerWidth <= 1100) msDevice = 'mobile'; }
  const countG = (x) => x.fields.filter(f => scIsSet(state, f.k)).length;
  const edited = Object.keys(state.siteContent || {}).filter(k => SITE_FIELD[k] && scIsSet(state, k)).length;
  const tabsHtml = () => SITE_GROUPS.map(x => `<button class="subtab-btn ${msGid === x.id ? 'active' : ''}" data-ms-tab="${x.id}">${x.icon} ${x.label}${countG(x) ? ` <span class="chip-count">${countG(x)}</span>` : ''}</button>`).join('');
  const g0 = SITE_GROUPS.find(x => x.id === msGid);
  return {
    html: `<div class="page-hero"><div><h1>Meu Site</h1><p>Edite à esquerda e veja o resultado na hora à direita. <strong>Como usar:</strong> na prévia, <strong>1 clique</strong> navega como no site de verdade e <strong>2 cliques</strong> abrem a edição do que está embaixo do mouse (texto, foto, produto, aba…). ${edited ? `${edited} item(ns) personalizado(s).` : ''}</p></div>
      <div class="hero-actions"><a class="btn btn-white" href="${siteUrl()}/" target="_blank" rel="noopener">Abrir o site ↗</a></div></div>
    ${siteManageTabs('editor')}<div class="card ops-row" style="margin-bottom:12px"><div><strong>${draftMode?'Editando rascunho — não publicado':'Editando o conteúdo publicado'}</strong><div class="text-dim">${draftMode?'Publique apenas quando estiver pronto.':'Use um rascunho para experimentar sem alterar o site.'}</div></div><div class="pill-btns">${draftMode?'<button class="btn btn-secondary btn-sm" id="msExitDraft">Sair do rascunho</button><button class="btn btn-primary btn-sm" id="msPublish">Publicar rascunho</button>':'<button class="btn btn-secondary btn-sm" id="msDraft">'+(live.siteDraft?'Continuar rascunho':'Criar rascunho')+'</button><button class="btn btn-secondary btn-sm" id="msCheckpoint">Salvar versão</button>'}</div></div><div class="ms-seg"><button class="${msView === 'edit' ? 'active' : ''}" data-ms-view="edit">✏️ Editar</button><button class="${msView === 'prev' ? 'active' : ''}" data-ms-view="prev">👁️ Ver o site</button></div>
    <div class="ms-split" id="msSplit" data-view="${msView}">
      <div class="ms-edit">
        <div class="ms-mode"><button data-ms-mode="text" class="${msMode === 'text' ? 'active' : ''}">✏️ Textos e fotos</button><button data-ms-mode="build" class="${msMode === 'build' ? 'active' : ''}">🧱 Abas e páginas</button></div>
        <div id="msQuick"></div>
        <div id="msBuild" ${msMode === 'build' ? '' : 'hidden'}>${buildHtml(state)}</div>
        <div id="msText" ${msMode === 'text' ? '' : 'hidden'}>
        <div class="subtabs" id="msTabs">${tabsHtml()}</div>
        <div class="card ms-card"><div class="ms-head"><div><h3 id="msTitle" style="margin:0;">${g0.icon} ${esc(g0.label)}</h3><p id="msDesc" class="text-dim" style="margin:4px 0 0;font-size:13px;">${esc(g0.desc)} Salva sozinho ao sair do campo. Em branco, vale o texto original.</p></div><button class="btn btn-sm btn-outline" id="msResetAll" ${countG(g0) ? '' : 'hidden'}>↺ Restaurar esta aba</button></div>
          <div id="msFields">${groupHtml(state, g0)}</div></div>
        </div>
      </div>
      <div class="ms-prev"><div class="ms-ptool"><div class="ms-dev"><button data-ms-dev="desktop" class="${msDevice === 'desktop' ? 'active' : ''}">🖥️ Computador</button><button data-ms-dev="mobile" class="${msDevice === 'mobile' ? 'active' : ''}">📱 Celular</button></div><span class="ms-tip">1 clique: navegar · 2 cliques: editar</span><span id="msPage" class="ms-page">Prévia ao vivo</span></div>
        <div class="ms-tabbar"><span class="ms-tabdot"></span><span id="msTabTitle">${esc(sc(state, 'brand.tab'))}</span></div>
        <div class="ms-stage" id="msStage"><iframe id="msFrame" title="Prévia do site" src="/index.html?preview=1"></iframe></div></div>
    </div>`,
    bind(root) {
      const $ = (s) => root.querySelector(s);
      bindSiteManageTabs(root,ctx);
      $('#msDraft')?.addEventListener('click',()=>{if(!live.siteDraft)live.siteDraft={base:siteSnapshot(live),snapshot:siteSnapshot(live),updatedAt:new Date().toISOString()};if(commit()===false)return toast('Não foi possível guardar o rascunho.');draftMode=true;msRef=null;ctx.rerender();});
      $('#msExitDraft')?.addEventListener('click',()=>{if(persist()===false)return;draftMode=false;msRef=null;ctx.rerender();});
      $('#msCheckpoint')?.addEventListener('click',()=>{saveVersion(live,'Versão manual');if(commit()!==false)toast('Versão guardada.');});
      $('#msPublish')?.addEventListener('click',()=>{if(persist()===false)return;if(!siteEqual(siteSnapshot(live),live.siteDraft.base))return toast('O conteúdo publicado mudou desde a criação do rascunho. Guarde uma versão e revise o rascunho antes de publicar.', 'error');confirmDialog(ctx.openModal,ctx.closeModal,'Publicar rascunho?','O conteúdo editorial atual será guardado como versão anterior. Produtos, membros, pedidos e financeiro não serão alterados.',()=>{const before=siteSnapshot(live),draft=live.siteDraft,versions=[...(live.siteVersions||[])];saveVersion(live,'Antes da publicação');applySiteSnapshot(live,draft.snapshot);delete live.siteDraft;if(commit()===false){applySiteSnapshot(live,before);live.siteDraft=draft;live.siteVersions=versions;return toast('Publicação não salva.');}draftMode=false;msRef=null;toast('Rascunho publicado neste ambiente.');ctx.rerender();},'Publicar');});

      const frame = $('#msFrame'), stage = $('#msStage'), fields = $('#msFields');
      const post = (m) => { try { frame.contentWindow.postMessage(m, location.origin); } catch {} };
      const slices = () => ({ siteContent: state.siteContent || {}, siteLists: state.siteLists || null, siteNav: state.siteNav || null, sitePages: state.sitePages || null, siteExtra: state.siteExtra || null, siteHome: state.siteHome || null, siteCampaigns:state.siteCampaigns||[], products: state.products, plans: state.plans, sports: state.sports, trips: state.trips, events: state.events });
      const quick = $('#msQuick');
      const drawQuick = () => { const r = msRef ? parseRef(msRef) : null; quick.innerHTML = r ? quickHtml(state, r) : ''; quick.classList.toggle('on', !!r); };
      let qt = 0;
      bindQuick(quick, {
        state, toast, ref: () => (msRef ? parseRef(msRef) : null),
        setRef: (k) => { if (k) openRef(k, false); else { msRef = null; drawQuick(); } },
        save: (commit, redraw) => { post({ type: 'sc-set', ...slices() }); if (commit) { clearTimeout(qt); if(persist()===false)return; } if (redraw) drawQuick(); if (commit) { refreshTabs(); if (msMode === 'build') drawBuild(); } }
      });
      const build = $('#msBuild'), textBox = $('#msText');
      const drawBuild = () => { build.innerHTML = buildHtml(state); };
      let draggedRef='';
      build.addEventListener('dragstart',e=>{const el=e.target.closest('[data-bd-ref]');if(!el)return;draggedRef=el.dataset.bdRef;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',draggedRef);});
      build.addEventListener('dragover',e=>{const el=e.target.closest('[data-bd-ref]');if(el&&draggedRef&&draggedRef.split(':').slice(0,3).join(':')===el.dataset.bdRef.split(':').slice(0,3).join(':'))e.preventDefault();});
      build.addEventListener('drop',e=>{const el=e.target.closest('[data-bd-ref]');if(!el||!draggedRef)return;const a=parseRef(draggedRef),b=parseRef(el.dataset.bdRef);if(a.page!==b.page||a.where!==b.where)return;e.preventDefault();const list=blockList(state,a.page,a.where);if(a.i!==b.i){const [item]=list.splice(a.i,1);list.splice(b.i,0,item);msRef=null;drawQuick();changed(false);}draggedRef='';});
      build.addEventListener('dragend',()=>{draggedRef='';});
      const setMode = (m) => {
        msMode = m; build.hidden = m !== 'build'; textBox.hidden = m !== 'text';
        root.querySelectorAll('[data-ms-mode]').forEach(b => b.classList.toggle('active', b.dataset.msMode === m));
        if (m === 'build') { drawBuild(); post({ type: 'sc-set', ...slices() }); post({ type: 'sc-goto', tab: msBp }); }
        else { const g = SITE_GROUPS.find(x => x.id === msGid); if (g && g.id !== 'aviso') sync(g.fields[0].k, false); }
      };
      root.querySelectorAll('[data-ms-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.msMode)));
      const changed = (goto) => { if(persist()===false)return; post({ type: 'sc-set', ...slices() }); drawBuild(); if (goto) setTimeout(() => post({ type: 'sc-goto', tab: msBp }), 60); };
      build.addEventListener('click', (e) => {
        const add = e.target.closest('[data-bd-add]');
        if (add) {
          const w = add.dataset.w; const list = blockList(state, msBp, w, true); list.push(newBlock(add.dataset.bdAdd));
          changed(true); const key = `B:${msBp}:${w}:${list.length - 1}`; msRef = key; drawQuick(); toast('Bloco adicionado.');
          setTimeout(() => post({ type: 'sc-focus', key }), 300); return;
        }
        const act = e.target.closest('[data-bd-act]');
        if (act) {
          e.stopPropagation(); const a = act.dataset.bdAct, id = act.dataset.id, w = act.dataset.w, i = Number(act.dataset.i);
          if (a === 'nup' || a === 'ndown') { moveNav(state, id, a === 'nup' ? -1 : 1); return changed(false); }
          if (a === 'nhide') { toggleNav(state, id); return changed(false); }
          if (a === 'nedit') { msRef = `N:${id}`; drawQuick(); quick.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
          if (a === 'ndel') {
            confirmDialog(ctx.openModal, ctx.closeModal, 'Excluir aba do site', 'Tem certeza que deseja excluir esta aba do menu do site?', () => {
              delNav(state, id); if (msBp === id) msBp = 'inicio'; if (msRef === `N:${id}`) { msRef = null; drawQuick(); } toast('Aba excluída.'); changed(true);
            }, 'Excluir');
            return;
          }
          if (a === 'newpage' || a === 'newlink') {
            const inp = build.querySelector('#bdName'); const name = inp.value.trim() || (a === 'newpage' ? 'Nova página' : 'Novo link');
            const id2 = a === 'newpage' ? addPage(state, name) : addLink(state, name); const o = ensureNav(state).find(n => n.id === id2); if (o) o.label = name;
            msBp = id2; changed(true); msRef = `N:${id2}`; drawQuick(); toast(a === 'newpage' ? 'Página criada. Adicione blocos abaixo.' : 'Link criado. Coloque o endereço no painel acima.'); return;
          }
          if (a === 'bup' || a === 'bdown') { const l = blockList(state, msBp, w), j = a === 'bup' ? i - 1 : i + 1; if (l && l[j]) { [l[i], l[j]] = [l[j], l[i]]; if (msRef) { msRef = null; drawQuick(); } } return changed(false); }
          if (a === 'bhide') { const b = blockList(state, msBp, w)?.[i]; if (b) { if (b.hidden) delete b.hidden; else b.hidden = true; } if (msRef) drawQuick(); return changed(false); }
          if (a === 'bdel') {
            confirmDialog(ctx.openModal, ctx.closeModal, 'Remover bloco', 'Tem certeza que deseja remover este bloco da página?', () => {
              blockList(state, msBp, w)?.splice(i, 1); msRef = null; drawQuick(); toast('Bloco removido.'); changed(false);
            }, 'Remover');
            return;
          }
          if (a === 'hup' || a === 'hdown') { moveHome(state, id, a === 'hup' ? -1 : 1); return changed(false); }
          if (a === 'hhide') { toggleHome(state, id); return changed(false); }
          return;
        }
        const ref = e.target.closest('[data-bd-ref]');
        if (ref) { msRef = ref.dataset.bdRef; drawQuick(); quick.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); setTimeout(() => post({ type: 'sc-focus', key: msRef }), 100); return; }
        const row = e.target.closest('[data-bd-sel]');
        if (row) { msBp = row.dataset.bdSel; drawBuild(); const it = navItems(state).find(n => n.id === msBp); if (it && it.kind !== 'link') post({ type: 'sc-goto', tab: msBp }); }
      });
      function openRef(key, fromPreview = true) {
        const r = parseRef(key); if (!r) return; if(draftMode&&r.type==='E')return toast('Cadastros operacionais só podem ser editados fora do rascunho.');
        if (r.type === 'B' || r.type === 'N') { msBp = r.type === 'B' ? r.page : r.id; if (msMode !== 'build') setMode('build'); else drawBuild(); }
        msRef = key; drawQuick(); setView('edit');
        if (r.type === 'K') { const g = groupOf(key); if (g && g.id !== msGid) showGroup(g.id, false); }
        const tab = r.type === 'L' ? SITE_LISTS[r.id].tab : r.type === 'K' ? siteWhere(key).tab : null;
        if (!fromPreview) { if (tab) post({ type: 'sc-goto', tab }); setTimeout(() => post({ type: 'sc-focus', key }), 250); }
        quick.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        quick.querySelector('input:not([type=file]):not([type=checkbox]), textarea')?.focus({ preventScroll: true });
      }
      const pageNames = { inicio: 'Página inicial', loja: 'Loja', associado: 'Seja Associado', modalidades: 'Modalidades', atletica: 'Atlética' };
      const sync = (k, flash = true) => {
        const w = siteWhere(k);
        post({ type: 'sc-set', ...slices() });
        post({ type: 'sc-goto', tab: w.tab, policy: w.policy || '' });
        $('#msPage').textContent = w.policy ? `Janela: ${POLICIES[w.policy]?.title || ''}` : pageNames[w.tab] || '';
        if (w.foot && !w.policy) setTimeout(() => post({ type: 'sc-scroll', foot: true }), 120);
        if (flash && !w.noEl) setTimeout(() => post({ type: 'sc-focus', key: k }), 260);
      };
      let t = 0; const liveSet = (k) => { clearTimeout(t); t = setTimeout(() => { post({ type: 'sc-set', ...slices() }); const w = siteWhere(k); if (w.policy) post({ type: 'sc-goto', policy: w.policy }); }, 120); };
      /* Escala o site inteiro para caber no quadro: no computador ele é desenhado em 1280 px e encolhido. */
      const fit = () => {
        const W = msDevice === 'mobile' ? 390 : 1280; const sw = stage.clientWidth || 600, sh = stage.clientHeight || 600;
        const sc2 = Math.min(1, sw / W);
        frame.style.width = W + 'px'; frame.style.height = (sh / sc2) + 'px';
        frame.style.transform = `scale(${sc2})`; frame.style.left = Math.max(0, (sw - W * sc2) / 2) + 'px';
      };
      fit(); if (window.ResizeObserver) {const ro=new ResizeObserver(()=>{if(!stage.isConnected)ro.disconnect();else fit();});ro.observe(stage);}
      frame.addEventListener('load', () => { post({ type: 'sc-set', ...slices() }); });
      if (msMsgHandler) window.removeEventListener('message', msMsgHandler);
      msMsgHandler = (e) => {
        if (e.origin !== location.origin || e.source!==frame.contentWindow || !frame.isConnected) return;
        const d = e.data || {};
        if (d.type === 'sc-ready') { post({ type: 'sc-set', ...slices() }); if (msMode === 'build') { post({ type: 'sc-goto', tab: msBp }); return; } const g = SITE_GROUPS.find(x => x.id === msGid); if (g && g.id !== 'aviso') sync(g.fields[0].k, false); }
        if (d.type === 'sc-click') openRef(d.key);
      };
      window.addEventListener('message', msMsgHandler);

      const setView = (v) => { msView = v; $('#msSplit').dataset.view = v; root.querySelectorAll('[data-ms-view]').forEach(b => b.classList.toggle('active', b.dataset.msView === v)); if (v === 'prev') setTimeout(fit, 30); };
      root.querySelectorAll('[data-ms-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.msView)));
      root.querySelectorAll('[data-ms-dev]').forEach(b => b.addEventListener('click', () => { msDevice = b.dataset.msDev; root.querySelectorAll('[data-ms-dev]').forEach(x => x.classList.toggle('active', x === b)); fit(); }));

      const refreshTabs = () => {
        /* Só mexe nos contadores e na aba ativa: trocar os botões no meio de um clique perderia o clique. */
        root.querySelectorAll('[data-ms-tab]').forEach(b => {
          const x = SITE_GROUPS.find(y => y.id === b.dataset.msTab), n = countG(x); b.classList.toggle('active', x.id === msGid);
          let c = b.querySelector('.chip-count');
          if (n && !c) { c = document.createElement('span'); c.className = 'chip-count'; b.append(' ', c); }
          if (c) { if (n) c.textContent = n; else c.remove(); }
        });
        const g = SITE_GROUPS.find(x => x.id === msGid); $('#msResetAll').hidden = !countG(g); $('#msResetAll').textContent = '↺ Restaurar esta aba'; delete $('#msResetAll').dataset.sure; };
      const showGroup = (id, nav = true) => {
        msGid = id; const g = SITE_GROUPS.find(x => x.id === id);
        $('#msTitle').textContent = `${g.icon} ${g.label}`; $('#msDesc').textContent = `${g.desc} Salva sozinho ao sair do campo. Em branco, vale o texto original.`;
        fields.innerHTML = groupHtml(state, g); refreshTabs();
        history.replaceState(null, '', `#/site/${id}`);
        if (nav) sync(g.fields[0].k, false);
      };
      const bindTabs = () => root.querySelectorAll('[data-ms-tab]').forEach(b => b.addEventListener('click', () => showGroup(b.dataset.msTab)));
      bindTabs();
      function openField(k) {
        setView('edit'); const g = groupOf(k); if (g && g.id !== msGid) showGroup(g.id);
        const el = fields.querySelector(`[data-fk="${k}"]`); if (!el) return;
        el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('ms-hl'); setTimeout(() => el.classList.remove('ms-hl'), 2000);
        el.querySelector('input:not([type=file]), textarea')?.focus({ preventScroll: true });
      }

      const apply = (k, val) => {
        state.siteContent = state.siteContent || {}; const f = SITE_FIELD[k];
        if (f.type === 'toggle') { if (val === f.def) delete state.siteContent[k]; else state.siteContent[k] = val; }
        else if (String(val).trim() === '' || val === f.def) delete state.siteContent[k];
        else state.siteContent[k] = val;
        if (k === 'brand.tab') $('#msTabTitle').textContent = sc(state, 'brand.tab');
      };
      const replaceField = (k) => { const old = fields.querySelector(`[data-fk="${k}"]`); if (!old) return; const tmp = document.createElement('div'); tmp.innerHTML = fieldHtml(state, SITE_FIELD[k]); old.replaceWith(tmp.firstElementChild); refreshTabs(); };
      const save = (k, val) => { apply(k, val); if(persist()===false)return; toast(draftMode?'Salvo no rascunho.':'Salvo no site.'); replaceField(k); liveSet(k); };

      fields.addEventListener('input', (e) => { const el = e.target.closest('[data-sk]'); if (!el || el.type === 'checkbox') return; apply(el.dataset.sk, el.value); liveSet(el.dataset.sk); });
      fields.addEventListener('change', async (e) => {
        const media=e.target.closest('[data-sk-media]');if(media&&media.value){const item=(live.siteMedia||[]).find(m=>m.id===media.value);if(item)return save(media.dataset.skMedia,item.url);}
        const el = e.target.closest('[data-sk]');
        if (el) return save(el.dataset.sk, el.type === 'checkbox' ? el.checked : el.value);
        const fi = e.target.closest('[data-sk-file]');
        if (fi && fi.files[0]) { const k = fi.dataset.skFile; apply(k, await compressImage(fi.files[0], k === 'brand.logo' ? 900 : 1600, 0.82)); if(persist()===false)return; toast(draftMode?'Imagem salva no rascunho.':'Imagem salva no site.'); replaceField(k); sync(k); }
      });
      fields.addEventListener('focusin', (e) => { const el = e.target.closest('[data-sk]'); if (el && el.type !== 'checkbox') sync(el.dataset.sk); });
      fields.addEventListener('click', (e) => {
        const see = e.target.closest('[data-sk-see]'); if (see) { setView('prev'); sync(see.dataset.skSee); return; }
        const rs = e.target.closest('[data-sk-reset]'); if (rs) { const f = SITE_FIELD[rs.dataset.skReset]; apply(f.k, f.type === 'toggle' ? f.def : ''); if(persist()===false)return; toast('Voltou ao original.'); replaceField(f.k); sync(f.k); }
      });
      $('#msResetAll').addEventListener('click', (e) => {
        const b = e.currentTarget;
        if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Clique de novo para confirmar'; return; }
        const g = SITE_GROUPS.find(x => x.id === msGid); g.fields.forEach(f => { if (state.siteContent) delete state.siteContent[f.k]; });
        if(persist()===false)return; toast('Aba restaurada.'); showGroup(msGid);
      });
    }
  };
}

/* ---------------- Histórico de auditoria ---------------- */
const CAT_KIND = { Lojinha: 'accent', Pedido: 'warning', Plano: 'info', Membro: 'info', Evento: 'accent', Viagem: 'accent', Esporte: 'success', Financeiro: 'danger', Agenda: 'neutral', Site: 'success', Cargos: 'danger', Configuração: 'neutral' };
function fmtWhen(iso) { return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }

export function renderHistorico(ctx) {
  const { state, rerender, toast } = ctx;
  const all = state.audit || [];
  const people = [...new Set(all.map(a => a.by))];
  const cut = histDays === 'all' ? 0 : Date.now() - Number(histDays) * 86400000;
  const q = histQ.trim().toLowerCase();
  const rows = all.filter(a => (histCat === 'Todas' || a.cat === histCat) && (!histWho || a.by === histWho) && (!cut || new Date(a.at).getTime() >= cut) && (!q || `${a.action} ${a.text} ${a.by}`.toLowerCase().includes(q)));
  const cats = [{ id: 'Todas', label: 'Todas', count: all.length }, ...AUDIT_CATS.map(c => ({ id: c, label: c, count: all.filter(a => a.cat === c).length })).filter(c => c.count)];
  return {
    html: `<div class="page-hero"><div><h1>Histórico de auditoria</h1><p>Registro de quem mudou o quê no painel e no site. Serve para conferir e dar segurança à diretoria. ${all.length} registro(s).</p></div>
      <div class="hero-actions"><button class="btn btn-white" id="auCsv">Exportar CSV</button></div></div>
    <div class="card" style="padding:14px 16px;">
      ${filterChips(cats, histCat, 'data-au-cat')}
      <div class="au-filters"><input class="input" id="auQ" placeholder="Buscar no histórico…" value="${esc(histQ)}"/>
        <select class="input" id="auWho"><option value="">Todas as pessoas</option>${people.map(p => `<option ${histWho === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
        <select class="input" id="auDays">${[['all', 'Todo o período'], ['1', 'Últimas 24 h'], ['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias']].map(([v, l]) => `<option value="${v}" ${histDays === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
    ${rows.length ? `<div class="card au-list">${rows.slice(0, histN).map(a => `<div class="au-row"><div class="au-when"><strong>${esc(fmtWhen(a.at))}</strong><span>${esc(a.by)}</span></div><div class="au-what">${badge(a.cat, CAT_KIND[a.cat] || 'neutral')} <strong>${esc(a.action)}</strong>${a.n > 1 ? ` <span class="text-dim">×${a.n}</span>` : ''}${a.text ? `<div class="au-text">${esc(a.text)}</div>` : ''}</div></div>`).join('')}
      ${rows.length > histN ? `<button class="btn btn-outline" id="auMore" style="margin:12px auto 4px;display:block;">Mostrar mais (${rows.length - histN})</button>` : ''}</div>`
      : emptyState('🕘', all.length ? 'Nada com esses filtros' : 'Ainda não há registros', all.length ? 'Tente limpar a busca ou escolher outra categoria.' : 'A partir de agora, cada mudança (produto, pedido, cupom, plano, cargo, texto do site…) aparece aqui com data, hora e responsável.')}`,
    bind(root) {
      root.querySelectorAll('[data-au-cat]').forEach(b => b.addEventListener('click', () => { histCat = b.dataset.auCat; histN = 60; rerender(); }));
      root.querySelector('#auWho').addEventListener('change', (e) => { histWho = e.target.value; histN = 60; rerender(); });
      root.querySelector('#auDays').addEventListener('change', (e) => { histDays = e.target.value; histN = 60; rerender(); });
      root.querySelector('#auQ').addEventListener('input', (e) => { histQ = e.target.value; histN = 60; rerender(); const i = document.getElementById('auQ'); i.focus(); i.setSelectionRange(histQ.length, histQ.length); });
      root.querySelector('#auMore')?.addEventListener('click', () => { histN += 120; rerender(); });
      root.querySelector('#auCsv').addEventListener('click', () => { downloadCsvRows(`historico-metralha-${new Date().toISOString().slice(0, 10)}.csv`, ['Data', 'Responsável', 'Categoria', 'Ação', 'Detalhe'], rows.map(a => [new Date(a.at).toLocaleString('pt-BR'), a.by, a.cat, a.action, a.text]));  });
    }
  };
}

function siteManageTabs(active){return `<div class="subtabs">${[['editor','Editor visual'],['versoes','Rascunhos e versões'],['midias','Biblioteca de mídia'],['campanhas','Campanhas']].map(([k,l])=>`<button class="subtab-btn ${k===active?'active':''}" data-site-manage="${k}">${l}</button>`).join('')}</div>`;}
function bindSiteManageTabs(root,ctx){root.querySelectorAll('[data-site-manage]').forEach(b=>b.onclick=()=>ctx.navigate('site',b.dataset.siteManage==='editor'?'aviso':b.dataset.siteManage));}
function renderSiteManage(ctx){
 const {state,toast,persist,openModal,closeModal,rerender,navigate}=ctx,sub=ctx.subtab,media=state.siteMedia||=[],versions=state.siteVersions||=[],campaigns=state.siteCampaigns||=[];
 const line=(title,detail,act='')=>`<div class="ops-row"><div><strong>${esc(title)}</strong><div class="text-dim">${esc(detail)}</div></div><div class="pill-btns">${act}</div></div>`;
 let html='';
 if(sub==='versoes')html=`<div class="card" style="margin-bottom:16px"><div class="card-header"><div class="card-title">Rascunho editorial</div></div>${state.siteDraft?line('Rascunho guardado',fmtDate(state.siteDraft.updatedAt,true),'<button class="btn btn-primary btn-sm" id="resumeDraft">Continuar</button><button class="btn btn-secondary btn-sm" id="discardDraft">Descartar</button>'):line('Nenhum rascunho','O conteúdo publicado não muda até você confirmar a publicação.','<button class="btn btn-primary btn-sm" id="resumeDraft">Criar rascunho</button>')}</div><div class="card"><div class="card-header"><div><div class="card-title">Histórico de versões</div><div class="card-subtitle">Até 5 versões recentes, conforme espaço disponível. Restaurar gera um rascunho.</div></div><button class="btn btn-secondary btn-sm" id="versionNow">Guardar versão atual</button></div>${versions.map(v=>line(v.label,fmtDate(v.at,true)+' • '+v.by,`<button class="btn btn-secondary btn-sm" data-restore="${esc(v.id)}">Restaurar como rascunho</button>`)).join('')||emptyState('🗂️','Sem versões','Guarde uma cópia do conteúdo antes de editar.')}</div>`;
 if(sub==='midias')html=`<div class="card"><div class="card-header"><div><div class="card-title">Biblioteca de imagens</div><div class="card-subtitle">Reutilize imagens no editor, por arquivo ou link HTTPS.</div></div><button class="btn btn-primary btn-sm" id="mediaNew">+ Imagem</button></div><div class="grid-3">${media.map(m=>`<div class="card"><img src="${esc(m.url)}" alt="${esc(m.name)}" loading="lazy" style="width:100%;height:136px;object-fit:contain;background:var(--bg-elevated);border-radius:8px"/><strong>${esc(m.name)}</strong><div class="ops-tools"><button class="btn btn-secondary btn-sm" data-copy-media="${esc(m.id)}">Copiar referência</button><button class="btn btn-ghost btn-sm" data-del-media="${esc(m.id)}">Remover</button></div></div>`).join('')}</div>${media.length?'':emptyState('🖼️','Biblioteca vazia','Adicione imagens reutilizáveis ao site.')}</div>`;
 if(sub==='campanhas')html=`<div class="card"><div class="card-header"><div><div class="card-title">Campanhas na faixa do site</div><div class="card-subtitle">A faixa original volta quando a campanha encerra. Em caso de sobreposição, vale a campanha com início mais recente.</div></div><button class="btn btn-primary btn-sm" id="campaignNew">+ Campanha</button></div>${campaigns.map(c=>line(c.title,(c.active?'Ativada':'Pausada')+' • '+(c.start?fmtDate(c.start,true):'sem início')+' — '+(c.end?fmtDate(c.end,true):'sem término'),`<button class="btn btn-secondary btn-sm" data-edit-campaign="${esc(c.id)}">Editar</button><button class="btn btn-secondary btn-sm" data-toggle-campaign="${esc(c.id)}">${c.active?'Pausar':'Ativar'}</button>`)).join('')||emptyState('📣','Nenhuma campanha','Crie uma faixa de divulgação com período de exibição.')}</div>`;
 const save=msg=>{if(persist()===false)return toast('Não foi possível salvar.');closeModal();toast(msg);rerender();};
 const editCampaign=c=>openModal(c?'Editar campanha':'Nova campanha',`<form id="campForm"><div class="form-group"><label>Nome interno</label><input class="input" name="title" required value="${esc(c?.title||'')}"/></div><div class="form-group"><label>Texto da faixa pública</label><textarea class="textarea" name="text" required rows="3">${esc(c?.text||'')}</textarea></div><div class="grid-2"><div class="form-group"><label>Início</label><input class="input" name="start" type="datetime-local" value="${esc(c?.start||'')}"/></div><div class="form-group"><label>Fim</label><input class="input" name="end" type="datetime-local" value="${esc(c?.end||'')}"/></div></div><label class="chip"><input type="checkbox" name="active" ${c?.active?'checked':''}/> Ativar campanha</label><div class="modal-footer"><button class="btn btn-primary">Salvar</button></div></form>`,m=>m.querySelector('#campForm').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target),data={...Object.fromEntries(f),active:f.has('active')};if(data.start&&data.end&&data.start>=data.end)return toast('O fim deve ser posterior ao início.');saveVersion(state,'Antes de alterar campanha');if(c)Object.assign(c,data);else campaigns.push({id:uid('cam'),...data});save('Campanha salva.');});
 return {html:`<div class="page-hero"><div><h1>Meu Site</h1><p>Conteúdo, versões, mídia e divulgação</p></div><div class="hero-actions"><a class="btn btn-white" href="${siteUrl()}/" target="_blank" rel="noopener">Abrir site ↗</a></div></div>${siteManageTabs(sub)}${html}`,bind(root){bindSiteManageTabs(root,ctx);
 root.querySelector('#resumeDraft')?.addEventListener('click',()=>{if(!state.siteDraft)state.siteDraft={base:siteSnapshot(state),snapshot:siteSnapshot(state),updatedAt:new Date().toISOString()};if(persist()===false)return toast('Não foi possível salvar.');draftMode=true;msRef=null;navigate('site','aviso');});
 root.querySelector('#discardDraft')?.addEventListener('click',()=>confirmDialog(openModal,closeModal,'Descartar rascunho?','O conteúdo publicado será mantido.',()=>{delete state.siteDraft;draftMode=false;save('Rascunho descartado.');},'Descartar'));
 root.querySelector('#versionNow')?.addEventListener('click',()=>{saveVersion(state,'Versão manual');save('Versão guardada.');});
 root.querySelectorAll('[data-restore]').forEach(b=>b.onclick=()=>{const v=versions.find(x=>x.id===b.dataset.restore);confirmDialog(openModal,closeModal,'Restaurar versão como rascunho?','Substitui o rascunho existente, mas não altera o conteúdo publicado.',()=>{state.siteDraft={base:siteSnapshot(state),snapshot:structuredClone(v.snapshot),updatedAt:new Date().toISOString()};if(persist()===false)return toast('Não foi possível guardar.');draftMode=true;msRef=null;navigate('site','aviso');},'Restaurar');});
 root.querySelector('#mediaNew')?.addEventListener('click',()=>openModal('Adicionar imagem',`<form id="mediaForm"><div class="form-group"><label>Nome</label><input class="input" name="name" required/></div><div class="form-group"><label>URL HTTPS (opcional)</label><input class="input" type="url" name="url"/></div><div class="form-group"><label>Ou arquivo JPEG, PNG ou WebP (até 2 MB)</label><input class="input" type="file" name="file" accept="image/jpeg,image/png,image/webp"/></div><div class="modal-footer"><button class="btn btn-primary">Guardar imagem</button></div></form>`,m=>m.querySelector('#mediaForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),file=f.get('file');let url=String(f.get('url')||'').trim();if(file?.size){if(file.size>2097152||!['image/jpeg','image/png','image/webp'].includes(file.type))return toast('Formato inválido ou arquivo acima de 2 MB.');url=await compressImage(file,1200,.75);}if(!/^https:\/\//i.test(url)&&!/^data:image\/(jpeg|png|webp);base64,/i.test(url))return toast('Escolha arquivo ou link HTTPS.');if(media.length>=40)return toast('Biblioteca limitada a 40 imagens nesta demonstração.');media.push({id:uid('media'),name:f.get('name'),url});save('Imagem guardada.');}));
 root.querySelectorAll('[data-copy-media]').forEach(b=>b.onclick=()=>copyText(media.find(m=>m.id===b.dataset.copyMedia).url,toast));
 root.querySelectorAll('[data-del-media]').forEach(b=>b.onclick=()=>confirmDialog(openModal,closeModal,'Remover da biblioteca?','Imagens já usadas no site continuarão no conteúdo.',()=>{state.siteMedia=media.filter(x=>x.id!==b.dataset.delMedia);save('Imagem removida da biblioteca.');},'Remover'));
 root.querySelector('#campaignNew')?.addEventListener('click',()=>editCampaign());root.querySelectorAll('[data-edit-campaign]').forEach(b=>b.onclick=()=>editCampaign(campaigns.find(c=>c.id===b.dataset.editCampaign)));root.querySelectorAll('[data-toggle-campaign]').forEach(b=>b.onclick=()=>{const c=campaigns.find(x=>x.id===b.dataset.toggleCampaign);saveVersion(state,'Antes de alterar campanha');c.active=!c.active;save('Campanha atualizada.');});
 }};
}
