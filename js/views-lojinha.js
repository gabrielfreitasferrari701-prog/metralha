import {updatePaymentProofStatus} from './supabase.js';
import {openReceiptReview} from './receipt-review.js';
import {renderShopService} from './views-shop-service.js';
import {renderCommerce} from './views-commerce.js';
import {commitLocal} from './local-commit.js';
import {renderPickup,renderProduction,focusPickup,matchesOrder} from './views-pedidos-operacao.js';
import {postTx} from './members-core.js';
import {renderEstoque} from './views-estoque.js';
/* Lojinha: produtos (até 6 fotos, desconto de sócio, estoque por opção, promoção agendada, kits, ordem), pedidos com painel,
   retirada parcial ou por terceiro, PDV, cupons, formulários (construtor), prévia da página e configurações. */
import { fmtBRL, esc, renderQrSvg } from './store.js';
import { uid, todayIso, fmtDate, kpi, badge, statusBadge, toggleRow, emptyState, filterChips, waLink, downloadCsvRows, downloadText, printDocument, pct, compressImage, readFileAsDataUrl, confirmDialog, openDrawer, closeDrawer, discountInput, bindSegs, readDiscount, discountLabel, imageGrid, bindImageGrid, bindDragSort, copyText, toInputDateTime, sum, money, openProofModal } from './ui.js';
import { orderStage, orderBalance, orderLog, pickedQty, readyQty, isMadeToOrder, priceInfo, promoActive, optionList, stockOf, totalStock, buildShopOrder, commitShopOrder, pickupStatus, stockRows, stockMin, lowStock, unitCost, hasVariantStock, stockLog, reservedQty, pendingDemand, isCommitted, changeStock, FIELD_TYPES, hasOptions, formFieldsHtml, readFormAnswers, formOpen, bindFormLogic, realResponses } from './shop-core.js';
import { proofBoxHtml, bindProof, installmentsHtml, bindInstallments, paidSoFar, recordSalePayment } from './sales-extras.js';
import { viewPdvLojinha } from './views-pdv.js';

let prodFilter = 'Todos', prodSearch = '';
let ordFilter = 'Todos', ordSearch = '', ordStage='Todos', ordChannel='Todos';
let pdvCart = []; let pdvSearch = ''; let pdvSocio = false;

/* Menu enxuto: 7 itens. As abas antigas continuam válidas como subabas internas, então links de outros módulos seguem funcionando. */
const TABS = [['produtos', 'Produtos'], ['pedidos', 'Pedidos'], ['retirada', 'Retirada'], ['pdv', 'Ponto de Venda'], ['formularios', 'Formulários'], ['pagina', 'Prévia'], ['config', 'Configurações']];
const GROUP = { cupons: 'produtos', posvenda: 'pedidos', comercial: 'pedidos', estoque: 'retirada', encomendas: 'retirada' };
const INNER = { pedidos: [['pedidos', 'Pedidos'], ['posvenda', 'Pós-venda'], ['comercial', 'Desempenho']], retirada: [['retirada', 'Lista de retirada'], ['estoque', 'Estoque'], ['encomendas', 'Encomendas']] };

/* Ícones SVG finos (sem emojis na interface). */
const svg = (d) => `<svg class="ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICO = {
  eye: svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>'),
  up: svg('<path d="m6 15 6-6 6 6"/>'),
  down: svg('<path d="m6 9 6 6 6-6"/>'),
  edit: svg('<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m14 6 4 4"/>'),
  trash: svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
  ext: svg('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
  copy: svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
  qr: svg('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>'),
  wa: svg('<path d="M4 20l1.3-3.9A8 8 0 1 1 8 19.1L4 20Z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 1c-1-.5-2-1.5-2.5-2.5l1-1-1-2L9 9.5Z"/>'),
  box: svg('<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5v-9Z"/><path d="m3 7.5 9 4.5 9-4.5M12 12v9"/>'),
  tag: svg('<path d="M3 12V4h8l10 10-8 8L3 12Z"/><circle cx="7.5" cy="7.5" r="1.5"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  grip: svg('<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>')
};

/* Ordem única da loja: a mesma no painel, na prévia e na vitrine. Os 4 primeiros publicados viram Destaques. */
export function shopOrder(state) { return state.products.slice().sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0)); }
function applyOrder(state, ids) {
  const rest = shopOrder(state).filter(p => !ids.includes(p.id)).map(p => p.id);
  let pub = 0;
  [...ids, ...rest].forEach((id, i) => { const p = state.products.find(x => x.id === id); if (!p) return; p.sortOrder = i; p.featured = !!p.published && pub++ < 4; });
}

export function renderLojinha(ctx) {
  const { state, navigate } = ctx;
  const subtab = ctx.subtab || 'produtos';
  const main = GROUP[subtab] || (TABS.some(([id]) => id === subtab) ? subtab : 'produtos');
  const views = { produtos: viewProducts, cupons: viewProducts, estoque: renderEstoque, pedidos: viewOrders, comercial: viewPerformance, encomendas: renderProduction, retirada: renderPickup, posvenda: renderShopService, pdv: viewPdvLojinha, formularios: viewForms, pagina: viewPage, config: viewConfig };
  const v = (views[subtab] || viewProducts)(ctx);
  const pend = state.orders.filter(o => o.status === 'Pendente').length;
  const toPick = state.orders.filter(o => o.status === 'Aprovado' && pickupStatus(o) !== 'Concluído').length;
  const count = (id) => id === 'pedidos' && pend ? `<span class="shop-nav-count">${pend}</span>` : id === 'retirada' && toPick ? `<span class="shop-nav-count">${toPick}</span>` : '';
  const inner = INNER[main] ? `<div class="shop-subnav" role="tablist">${INNER[main].map(([id, l]) => `<button class="shop-subnav-btn ${subtab === id ? 'active' : ''}" data-subtab="${id}">${l}</button>`).join('')}</div>` : '';
  return {
    html: `<header class="shop-head"><div><h1>Lojinha da Metralha</h1><p>${state.products.length} produtos · ${state.storeConfig.isOnline !== false ? 'loja no ar' : 'loja pausada'} · ${pend} pedido(s) para conferir</p></div><a class="btn btn-secondary btn-sm" href="/?aba=loja" target="_blank" rel="noopener">Ver loja pública ${ICO.ext}</a></header>
    <nav class="shop-nav subtabs" aria-label="Lojinha">${TABS.map(([id, l]) => `<button class="subtab-btn ${main === id ? 'active' : ''}" data-subtab="${id}">${l}${count(id)}</button>`).join('')}</nav>${inner}${v.html}`,
    bind(root) {
      root.querySelectorAll('[data-subtab]').forEach(b => b.addEventListener('click', () => navigate('lojinha', b.dataset.subtab)));
      root.querySelector('#shopGoPdv')?.addEventListener('click', () => navigate('pdv', 'lojinha'));
      v.bind?.(root);
      /* Link antigo "Cupons": abre o modal de cupons sobre a tela de Produtos. */
      if (subtab === 'cupons') queueMicrotask(() => { navigate('lojinha', 'produtos'); openCouponsModal(ctx); });
    }
  };
}

/* ---------------- Produtos ---------------- */
function prodCard(p, i, n) {
  const pi = priceInfo(p); const st = totalStock(p);
  const stockTxt = st === Infinity ? 'Sob encomenda' : st === 0 ? 'Esgotado' : `${st} em estoque`;
  const stockCls = st === 0 ? 'text-danger' : st !== Infinity && lowStock(p) ? 'text-warning' : 'text-dim';
  const img = p.images?.[0] || p.img;
  return `<article class="prod-tile" data-prod="${p.id}">
    <div class="prod-tile-top">
      <div class="prod-tile-thumb">${img ? `<img src="${esc(img)}" alt="" loading="lazy"/>` : ICO.box}</div>
      <div class="prod-tile-info">
        <strong class="prod-tile-name" title="${esc(p.name)}">${esc(p.name)}</strong>
        <div class="prod-tile-price">${pi.struck ? `<s>${fmtBRL(pi.base)}</s>` : ''}<strong class="tabular">${fmtBRL(pi.final)}</strong>${pi.socio !== null ? `<span class="prod-tile-socio tabular">sócio ${fmtBRL(pi.socio)}</span>` : ''}</div>
        <div class="prod-tile-stock ${stockCls}">${stockTxt}${p.isKit ? ' · kit' : ''}${promoActive(p) ? ' · em promoção' : ''}</div>
      </div>
      <span class="shop-pill ${p.published ? 'on' : ''}">${p.published ? 'Publicado' : 'Oculto'}</span>
    </div>
    <div class="prod-tile-foot">
      <label class="prod-tile-pub"><span class="switch"><input type="checkbox" data-pub="${p.id}" ${p.published ? 'checked' : ''}/><span class="switch-track"></span></span>Publicar na loja</label>
      <div class="prod-tile-actions">
        <a class="icon-btn" href="/?produto=${esc(p.id)}" target="_blank" rel="noopener" title="Ver na loja" aria-label="Ver ${esc(p.name)} na loja">${ICO.eye}</a>
        <button class="icon-btn" data-move="${p.id}|-1" title="Subir" aria-label="Subir ${esc(p.name)}" ${i === 0 ? 'disabled' : ''}>${ICO.up}</button>
        <button class="icon-btn" data-move="${p.id}|1" title="Descer" aria-label="Descer ${esc(p.name)}" ${i === n - 1 ? 'disabled' : ''}>${ICO.down}</button>
        <button class="icon-btn" data-edit-prod="${p.id}" title="Editar" aria-label="Editar ${esc(p.name)}">${ICO.edit}</button>
        <button class="icon-btn icon-btn-danger" data-del-prod="${p.id}" title="Excluir" aria-label="Excluir ${esc(p.name)}">${ICO.trash}</button>
      </div>
    </div>
  </article>`;
}
function viewProducts(ctx) {
  const { state, persist, toast, rerender } = ctx;
  const prods = shopOrder(state);
  const cats = [...new Set(prods.map(p => p.category))];
  let list = prods.filter(p => prodFilter === 'Todos' || (prodFilter === 'Publicados' ? p.published : prodFilter === 'Ocultos' ? !p.published : prodFilter === 'Esgotados' ? totalStock(p) === 0 : prodFilter==='Estoque baixo'?lowStock(p):prodFilter==='Sob encomenda'?p.stockControl===false: prodFilter === 'Em promoção' ? promoActive(p) : p.category === prodFilter));
  if (prodSearch) list = list.filter(p => [p.name,p.sku,p.collection,p.category].join(' ').toLowerCase().includes(prodSearch.toLowerCase()));
  const filtered = prodFilter !== 'Todos' || !!prodSearch;
  return {
    html: `<section class="shop-wrap">
    <div class="shop-bar">
      <div class="shop-bar-left"><strong class="shop-count">${list.length} produto(s)</strong><input class="input input-sm" id="pQ" type="search" placeholder="Buscar produto" aria-label="Buscar produto" value="${esc(prodSearch)}"/>
        <select class="select input-sm" aria-label="Filtrar produtos" id="catalogFilter">${['Todos', 'Publicados', 'Ocultos', 'Em promoção', 'Esgotados', 'Estoque baixo','Sob encomenda', ...cats].map(label => `<option value="${esc(label)}" ${prodFilter === label ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></div>
      <div class="shop-bar-right"><button class="btn btn-secondary btn-sm" id="pBulkPromo">Promoção</button><button class="btn btn-secondary btn-sm" id="pCoupons">Cupons</button><button class="btn btn-secondary btn-sm" id="pNewKit">Novo kit</button><button class="btn btn-primary btn-sm" id="pNew">${ICO.plus} Novo produto</button></div>
    </div>
    ${filtered ? '<p class="shop-hint">Limpe a busca e o filtro para reordenar.</p>' : ''}
    <div class="prod-grid" id="prodList">${list.map((p, i) => prodCard(p, filtered ? -1 : i, filtered ? -1 : list.length)).join('') || emptyState('', 'Nenhum produto', 'Ajuste o filtro ou crie um produto.')}</div></section>`,
    bind(root) {
      root.querySelector('#catalogFilter').addEventListener('change', event => { prodFilter = event.target.value; rerender(); });
      const q = root.querySelector('#pQ'); q.addEventListener('change', () => { prodSearch = q.value; rerender(); });
      root.querySelectorAll('[data-move]').forEach(b => b.addEventListener('click', () => {
        if (filtered) { toast('Limpe a busca e o filtro para reordenar.'); return; }
        const [id, d] = b.dataset.move.split('|'); const ids = prods.map(p => p.id); const i = ids.indexOf(id), j = i + Number(d);
        if (i < 0 || j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]];
        const before = prods.map(p => [p.id, p.sortOrder, p.featured]);
        applyOrder(state, ids);
        if (persist() === false) { before.forEach(([pid, so, f]) => { const p = state.products.find(x => x.id === pid); if (p) { p.sortOrder = so; p.featured = f; } }); return; }
        rerender();
      }));
      root.querySelectorAll('[data-pub]').forEach(c => c.addEventListener('change', () => { const p = state.products.find(x => x.id === c.dataset.pub); p.published = c.checked; if(persist()===false){p.published=!c.checked;c.checked=!c.checked;return;} toast(`${p.name}: ${p.published ? 'publicado' : 'oculto'}`); rerender(); }));
      root.querySelector('#pNew').addEventListener('click', () => openProductModal(ctx, null, false));
      root.querySelector('#pNewKit').addEventListener('click', () => openProductModal(ctx, null, true));
      root.querySelector('#pCoupons').addEventListener('click', () => openCouponsModal(ctx));
      root.querySelectorAll('[data-edit-prod]').forEach(b => b.addEventListener('click', () => { const p = state.products.find(x => x.id === b.dataset.editProd); openProductModal(ctx, p, p.isKit); }));
      root.querySelectorAll('[data-del-prod]').forEach(b => b.addEventListener('click', () => { const p = state.products.find(x => x.id === b.dataset.delProd); if(state.orders.some(o=>(o.lineItems||[]).some(li=>li.productId===p.id))||state.products.some(x=>(x.kitItems||[]).some(k=>k.productId===p.id))||(state.purchaseOrders||[]).some(po=>po.items.some(i=>i.productId===p.id))){toast('Produto com histórico: oculte em vez de apagar.');return;} confirmDialog(ctx.openModal, ctx.closeModal, 'Apagar produto', `Apagar "${p.name}"? Pedidos antigos continuam com o nome do produto.`, () => { state.products = state.products.filter(x => x !== p); if(persist()===false)return; toast('Produto apagado.'); rerender(); }, 'Apagar'); }));
      root.querySelector('#pBulkPromo').addEventListener('click', () => openPromoModal(ctx, cats));
    }
  };
}
function openPromoModal(ctx, cats) {
  const { state, persist, toast, rerender } = ctx;
  ctx.openModal('Promoção', `<form id="bpForm" class="shop-form"><p class="form-help">Aplica um desconto a vários produtos de uma vez. O preço antigo aparece riscado na loja.</p><div class="form-group"><label class="form-label">Aplicar em</label><select class="select" name="cat"><option value="">Todos os produtos publicados</option>${cats.map(c => `<option>${esc(c)}</option>`).join('')}</select></div>${discountInput('promo', { type: 'pct', value: 15 }, 'Desconto da promoção', 'Percentual ou valor fixo por produto.')}<div class="grid-2"><div class="form-group"><label class="form-label">Começa</label><input class="input" type="datetime-local" name="startAt"/></div><div class="form-group"><label class="form-label">Termina</label><input class="input" type="datetime-local" name="endAt"/></div></div><p class="form-help">Sem datas, a promoção vale até você encerrar.</p><div class="modal-footer"><button type="button" class="btn btn-secondary" id="bpOff">Encerrar promoções</button><button class="btn btn-primary">Aplicar</button></div></form>`, (m) => {
    bindSegs(m); const f = m.querySelector('#bpForm');
    const target = () => state.products.filter(p => p.published && (!f.cat.value || p.category === f.cat.value));
    m.querySelector('#bpOff').addEventListener('click', () => { target().forEach(p => { if (p.promo) p.promo.active = false; }); if(persist()===false)return; ctx.closeModal(); toast('Promoções encerradas.'); rerender(); });
    f.addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(f); const d = readDiscount(fd, 'promo'); const t = target(); if(fd.get('startAt')&&fd.get('endAt')&&fd.get('startAt')>fd.get('endAt')){toast('A data final deve ser posterior à inicial.');return;} t.forEach(p => { p.promo = { active: true, ...d, startAt: fd.get('startAt'), endAt: fd.get('endAt') }; }); if(persist()===false)return; ctx.closeModal(); toast(`Promoção aplicada em ${t.length} produto(s).`); rerender(); });
  });
}
/* Desempenho: indicadores do catálogo e "Mais vendidos" saíram do topo de Produtos e ficam aqui. */
function viewPerformance(ctx) {
  const { state } = ctx;
  const prods = state.products;
  const soldBy = {};
  for (const o of state.orders || []) { if (o.status !== 'Aprovado') continue; for (const li of o.lineItems || []) { const id = li.productId || (prods.find(x => x.name === String(li.name).replace(/\s*\([^)]*\)\s*$/, '')) || {}).id; if (id) soldBy[id] = (soldBy[id] || 0) + Number(li.qty || 0); } }
  const top = prods.map(p => ({ p, n: soldBy[p.id] || 0 })).filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 5);
  const c = renderCommerce(ctx);
  return {
    html: `<div class="shop-stats"><span><strong>${prods.filter(p => p.published).length}</strong> de ${prods.length} publicados</span><span><strong>${prods.filter(p => promoActive(p)).length}</strong> em promoção</span><span><strong>${prods.filter(lowStock).length}</strong> com estoque baixo</span><span><strong>${sum(Object.values(soldBy))}</strong> unidades vendidas</span></div>
    ${top.length ? `<section class="card shop-top"><div class="card-title">Mais vendidos</div><ol class="shop-top-list">${top.map(x => `<li><span class="shop-top-name">${esc(x.p.name)}</span><span class="tabular">${x.n} un.</span></li>`).join('')}</ol></section>` : ''}${c.html}`,
    bind: c.bind
  };
}

export function openProductModal(ctx, p, isKit) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  const d = { images: [...(p?.images || [])], options: [...optionList(p || {})], stock: { ...(p?.stockByOption || {}) }, kitItems: [...(p?.kitItems || [])] };
  const cats = [...new Set(state.products.map(x => x.category))];
  const draw = (m) => {
    const f = m.querySelector('#prodForm');
    const keep = f ? Object.fromEntries(new FormData(f).entries()) : null;
    d.adv = !!m.querySelector('details.shop-adv')?.open;
    if (f) { d.stock = Object.fromEntries(d.options.map(o => [o, +(f.querySelector(`[name="st_${CSS.escape(o)}"]`)?.value ?? d.stock[o] ?? 0)])); }
    m.querySelector('#prodBody').innerHTML = formHtml(keep);
    bindAll(m);
  };
  const formHtml = (keep) => {
    const v = (k, def) => esc(keep?.[k] ?? def ?? '');
    const promo = p?.promo || { active: false, type: 'pct', value: 10, startAt: '', endAt: '' };
    const locked = p && hasVariantStock(p);
    const sc = keep ? keep.stockControl === 'on' : p ? p.stockControl !== false : true;
    return `<form id="prodForm" class="shop-form">
      <div class="form-group"><label class="form-label">Fotos</label>${imageGrid(d.images, 6)}<p class="form-help">Até 6 fotos quadradas (ideal 1000×1000). A primeira é a capa.</p><input class="input" id="imgUrl" placeholder="…ou cole o link de uma imagem e tecle Enter"/></div>
      <div class="form-group"><label class="form-label">Nome *</label><input class="input" name="name" required value="${v('name', p?.name)}"/></div>
      <div class="form-group"><label class="form-label">Descrição</label><textarea class="textarea" name="description" rows="3">${v('description', p?.description)}</textarea></div>
      <div class="grid-2"><div class="form-group"><label class="form-label">Preço base (R$) *</label><input class="input" type="number" step="0.01" min="0" name="price" required value="${v('price', p?.price)}"/></div><div class="form-group"><label class="form-label">Categoria</label><input class="input" name="category" list="catList" value="${v('category', p?.category || (isKit ? 'Kit' : ''))}"/><datalist id="catList">${cats.map(c => `<option>${esc(c)}</option>`).join('')}</datalist></div></div>
      ${discountInput('socio', p?.socioDiscount || { type: 'pct', value: 0 }, 'Desconto de sócio', 'Em % ou R$. Aplicado quando o associado entra na loja.')}
      ${isKit ? `<div class="form-group"><label class="form-label">Itens do kit</label><p class="form-help">Kits têm estoque de conjuntos montados, independente do estoque dos componentes.</p><div id="kitBox">${d.kitItems.map((k, i) => `<div class="holder-row"><select class="select" data-kit-p="${i}">${state.products.filter(x => !x.isKit).map(x => `<option value="${x.id}" ${x.id === k.productId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select><input class="input input-qty" type="number" min="1" data-kit-q="${i}" value="${k.qty}"/><button type="button" class="icon-btn" data-kit-del="${i}" aria-label="Remover item">${ICO.close}</button></div>`).join('')}</div><button type="button" class="btn btn-ghost btn-xs" id="kitAdd">+ Item no kit</button></div>` : ''}
      ${toggleRow('stockControl', 'Controlar estoque', 'Desligado = estoque ilimitado (sob encomenda).', sc)}
      <div class="form-group"><label class="form-label">Opções do produto (tamanhos) e estoque</label>
        ${locked ? '<p class="form-help text-warning">Este produto tem variantes por cor. Estoque, fotos e SKU de cada combinação ficam em Retirada › Estoque; tamanhos e cores não mudam aqui.</p>' : '<p class="form-help">Estoque por opção. Sem opções, use “Único”.</p>'}
        <div class="opt-stock">${d.options.map(o => `<div class="opt-chip"><span>${esc(o)}</span><input class="input" type="number" min="0" name="st_${esc(o)}" value="${d.stock[o] ?? 0}" ${locked?'readonly':''}/><button type="button" data-opt-del="${esc(o)}" aria-label="Remover ${esc(o)}" ${locked?'disabled':''}>${ICO.close}</button></div>`).join('')}</div>
        <div class="shop-inline"><input class="input" id="optNew" placeholder="Nova opção (ex.: GG, 500ml)"/><button type="button" class="btn btn-ghost btn-xs" id="optAdd" ${locked?'disabled':''}>+ Adicionar</button><button type="button" class="btn btn-ghost btn-xs" id="optSizes" ${locked?'disabled':''}>PP–GG</button></div></div>
      <div class="form-group"><label class="form-label">Cores (separe por vírgula)</label><input class="input" name="colors" value="${v('colors', (p?.colors || []).join(', '))}" ${locked?'readonly':''}/></div>
      ${toggleRow('published', 'Publicado na loja', 'Desligado, o produto fica oculto no site e no PDV.', keep ? keep.published === 'on' : p ? p.published : true)}
      <details class="shop-adv"${d.adv ? ' open' : ''}><summary>Opções avançadas e gestão de estoque</summary>
        <div class="grid-2"><div class="form-group"><label class="form-label">SKU do produto</label><input class="input" name="sku" maxlength="80" value="${v('sku',p?.sku)}"/></div><div class="form-group"><label class="form-label">Coleção</label><input class="input" name="collection" value="${v('collection',p?.collection)}" placeholder="Ex.: Summer 2027"/></div>
        <div class="form-group"><label class="form-label">Custo unitário de produção (R$)</label><input class="input" name="unitCost" type="number" min="0" step=".01" value="${v('unitCost',p?.unitCost)}" placeholder="Não cadastrado"/></div><div class="form-group"><label class="form-label">Alerta de estoque mínimo (un.)</label><input class="input" type="number" min="0" step="1" name="minStock" value="${v('minStock',p?.minStock??3)}" required/></div></div>
        <div class="grid-2"><div class="form-group"><label class="form-label">Fornecedor</label><select class="select" name="supplierId"><option value="">Sem fornecedor</option>${(state.suppliers||[]).map(s=>`<option value="${esc(s.id)}" ${(keep?.supplierId??p?.supplierId)===s.id?'selected':''}>${esc(s.name)}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Limite por pedido</label><input class="input" type="number" min="0" name="limitPerOrder" value="${v('limitPerOrder', p?.limitPerOrder || 0)}"/><p class="form-help">0 = sem limite.</p></div></div>
        <div class="shop-sub">${toggleRow('promoActive', 'Promoção deste produto', 'Preço cheio aparece riscado. Sem datas, vale até você desligar.', keep ? keep.promoActive === 'on' : promo.active)}${discountInput('promo', promo, 'Desconto')}<div class="grid-2"><div class="form-group"><label class="form-label">Começa</label><input class="input" type="datetime-local" name="promoStart" value="${v('promoStart', toInputDateTime(promo.startAt))}"/></div><div class="form-group"><label class="form-label">Termina</label><input class="input" type="datetime-local" name="promoEnd" value="${v('promoEnd', toInputDateTime(promo.endAt))}"/></div></div></div>
      </details>
      <div class="modal-footer">${p ? `<button type="button" class="btn btn-ghost btn-sm" id="prodLink">${ICO.copy} Copiar link</button><button type="button" class="btn btn-ghost btn-sm" id="prodDup">Duplicar</button>` : ''}<button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">${p ? 'Salvar' : isKit ? 'Criar kit' : 'Criar produto'}</button></div></form>`;
  };
  const bindAll = (m) => {
    m.querySelector('#prodForm [data-close-modal]')?.addEventListener('click', closeModal);
    m.querySelector('#prodLink')?.addEventListener('click', () => copyText(`${location.origin}/?produto=${p.id}`, toast));
    m.querySelector('#prodDup')?.addEventListener('click', () => { const c = JSON.parse(JSON.stringify(p)); c.id = uid('p'); c.name += ' (cópia)'; c.published = false; c.featured = false; c.sold = 0; c.sku='';if(c.variants)c.variants.forEach(v=>{v.qty=0;v.sku='';});c.stockByOption=Object.fromEntries(optionList(c).map(o=>[o,0]));c.stock=0;c.sortOrder = -1; state.products.unshift(c); if(persist()===false){state.products.shift();return;} closeModal(); toast('Produto duplicado como oculto.'); rerender(); });
    bindSegs(m);
    bindImageGrid(m, d.images, () => draw(m), 6, toast);
    m.querySelector('#imgUrl').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (e.target.value.startsWith('http') && d.images.length < 6) { d.images.push(e.target.value.trim()); draw(m); } } });
    m.querySelectorAll('[data-opt-del]').forEach(b => b.addEventListener('click', () => { d.options = d.options.filter(o => o !== b.dataset.optDel); if (!d.options.length) d.options = ['Único']; draw(m); }));
    m.querySelector('#optAdd').addEventListener('click', () => { const v = m.querySelector('#optNew').value.trim(); if (v && !d.options.includes(v)) { d.options = d.options.filter(o => o !== 'Único'); d.options.push(v); draw(m); } });
    m.querySelector('#optSizes').addEventListener('click', () => { d.options = ['PP', 'P', 'M', 'G', 'GG']; draw(m); });
    m.querySelector('#kitAdd')?.addEventListener('click', () => { const first = state.products.find(x => !x.isKit); if (first) { d.kitItems.push({ productId: first.id, qty: 1 }); draw(m); } });
    m.querySelectorAll('[data-kit-del]').forEach(b => b.addEventListener('click', () => { d.kitItems.splice(+b.dataset.kitDel, 1); draw(m); }));
    m.querySelector('#prodForm').addEventListener('submit', (e) => {
      e.preventDefault(); const f = e.target; const fd = new FormData(f);
      const stockByOption = Object.fromEntries(d.options.map(o => [o, Math.max(0, +(f.querySelector(`[name="st_${CSS.escape(o)}"]`)?.value || 0))]));
      const kitItems = isKit ? d.kitItems.map((k, i) => ({ productId: m.querySelector(`[data-kit-p="${i}"]`).value, qty: +m.querySelector(`[data-kit-q="${i}"]`).value || 1 })) : [];
      const data = { sku:String(fd.get('sku')||'').trim(),collection:String(fd.get('collection')||'').trim(),supplierId:fd.get('supplierId')||'',unitCost:fd.get('unitCost')===''?null:Number(fd.get('unitCost')),minStock:Math.max(0,Number(fd.get('minStock'))||0), name: fd.get('name').trim(), category: fd.get('category') || 'Geral', description: fd.get('description'), price: money(fd.get('price')), limitPerOrder: +fd.get('limitPerOrder') || 0, socioDiscount: readDiscount(fd, 'socio'), images: d.images, img: d.images[0] || '', options: d.options, stockByOption, stockControl: !!fd.get('stockControl'), colors: String(fd.get('colors') || '').split(',').map(x => x.trim()).filter(Boolean), promo: { active: !!fd.get('promoActive'), ...readDiscount(fd, 'promo'), startAt: fd.get('promoStart'), endAt: fd.get('promoEnd') }, published: !!fd.get('published'), featured: !!fd.get('published') && !!p?.featured, isKit, kitItems };
      if(!data.name||data.unitCost!==null&&(!Number.isFinite(data.unitCost)||data.unitCost<0)||!Number.isInteger(data.minStock)||Object.values(stockByOption).some(v=>!Number.isInteger(v))){toast('Revise nome, custo e quantidades inteiras.');return;}
      if(data.sku&&state.products.some(x=>x.id!==p?.id&&(String(x.sku||'').toLowerCase()===data.sku.toLowerCase()||(x.variants||[]).some(v=>String(v.sku||'').toLowerCase()===data.sku.toLowerCase())))){toast('SKU já utilizado.');return;}
      if(data.promo.startAt&&data.promo.endAt&&data.promo.startAt>data.promo.endAt){toast('Revise as datas da promoção.');return;}
      if(p&&(state.orders||[]).some(o=>['Aprovado','Pendente'].includes(o.status)&&(o.lineItems||[]).some(li=>li.productId===p.id&&(!data.options.includes(li.option)||li.color&&data.colors.length&&!data.colors.includes(li.color))))){toast('Há pedidos vinculados a opções/cores removidas. Preserve as variantes existentes.');return;}
      if(p&&p.stockControl!==data.stockControl&&reservedQty(state,p)>0){toast('Há reservas: mantenha o controle de estoque até concluir as retiradas.');return;}
      const original=p?Object.fromEntries(optionList(p).map(o=>[o,stockOf(p,o)])):{};
      data.socioPrice = priceInfo({ ...data, promo: null }, true).final; data.stock = data.stockControl ? sum(Object.values(stockByOption)) : 0;
      let saved=p;if(p)Object.assign(p,data);else {saved={id:uid('p'),emoji:isKit?'🎁':'🦁',sold:0,sortOrder:-1,...data};state.products.unshift(saved);}
      if(saved.stockControl&&!hasVariantStock(saved))for(const o of new Set([...Object.keys(original),...data.options])){const before=Number.isFinite(original[o])?original[o]:0,after=Number(stockByOption[o]||0);if(before!==after)stockLog(state,saved,{option:o,delta:after-before,type:'Cadastro / ajuste',reason:'Edição de produto',before,after});}
      if(persist()===false)return; closeModal(); toast(p ? 'Produto salvo!' : 'Produto criado!'); rerender();
    });
  };
  openModal(p ? `Editar ${esc(p.name)}` : isKit ? 'Novo kit' : 'Novo produto', '<div id="prodBody"></div>', (m) => { m.querySelector('#prodBody').innerHTML = formHtml(null); bindAll(m); });
}

/* ---------------- Pedidos ---------------- */
function viewOrders(ctx) {
  const { state, rerender } = ctx;
  const all = state.orders.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  let list = all.filter(o => (ordFilter === 'Todos' || o.status === ordFilter) && (ordChannel === 'Todos' || (o.channel || 'Online') === ordChannel));
  if (ordSearch) list=list.filter(o=>matchesOrder(o,ordSearch));
  if(ordStage!=='Todos')list=list.filter(o=>orderStage(state,o)===ordStage);
  const ok = all.filter(o => o.status === 'Aprovado');
  const decided = all.filter(o => o.status !== 'Pendente').length;
  const pend = all.filter(o => o.status === 'Pendente');
  const chips = [['Todos', 'Todos'], ['Pendente', 'Para conferir'], ['Aprovado', 'Aprovados'], ['Rejeitado', 'Rejeitados'], ['Estornado', 'Estornados']];
  return {
    html: `<section class="shop-wrap">
    <div class="grid-4 shop-kpis">${kpi('Faturamento aprovado', fmtBRL(sum(ok, o => o.total)), `${ok.length} pedido(s)`, 'success')}${kpi('Para conferir', pend.length, pend.some(o => o.proof) ? `${pend.filter(o => o.proof).length} com comprovante` : 'comprovante ou pagamento', pend.length ? 'warning' : '')}${kpi('Taxa de aprovação', decided ? pct(ok.length, decided) + '%' : '—', 'aprovados sobre conferidos')}${kpi('Ticket médio', fmtBRL(ok.length ? sum(ok, o => o.total) / ok.length : 0))}</div>
    <div class="shop-bar"><div class="shop-bar-left">${chips.map(([id, l]) => `<button class="chip ${ordFilter === id ? 'active' : ''}" data-filter="${id}">${l} <span class="chip-count">${id === 'Todos' ? all.length : all.filter(o => o.status === id).length}</span></button>`).join('')}</div>
      <div class="shop-bar-right"><button class="btn btn-secondary btn-sm" id="oExport">Exportar relatórios</button></div></div>
    <div class="shop-bar shop-bar-tools"><input class="input input-sm" id="oQ" type="search" placeholder="Nome, código, produto ou WhatsApp" aria-label="Buscar pedido" value="${esc(ordSearch)}"/><select class="select input-sm" id="oChannel" aria-label="Canal">${['Todos','Online','PDV'].map(v=>`<option value="${v}" ${ordChannel===v?'selected':''}>${v==='Todos'?'Todos os canais':v}</option>`).join('')}</select><select class="select input-sm" id="oStage" aria-label="Etapa operacional">${['Todos','A preparar','Em produção','Pronto para retirar','Pagamento pendente','Concluído'].map(v=>`<option value="${v}" ${ordStage===v?'selected':''}>${v==='Todos'?'Todas as etapas':v}</option>`).join('')}</select></div>
    ${list.length ? `<div class="card shop-table-card"><table class="data-table shop-orders"><thead><tr><th>Comprador</th><th>Total / Canal</th><th>Status</th><th><span class="sr-only">Ação</span></th></tr></thead><tbody>${list.map(o => `<tr data-open-ord="${o.id}"><td><strong>${esc(o.buyer || o.customer || 'Cliente')}</strong><div class="text-dim shop-small">#${esc(o.code)} · ${fmtDate(o.createdAt, true)}</div></td><td><strong class="tabular">${fmtBRL(o.total)}</strong><div class="text-dim shop-small">${esc(o.channel || 'Online')} · ${esc(o.payment || '')}${o.proof ? ' · comprovante' : ''}</div></td><td>${statusBadge(o.status)}${o.status === 'Aprovado' ? `<div class="text-dim shop-small">${esc(orderStage(state,o))}</div>` : ''}</td><td class="shop-act"><button class="btn btn-ghost btn-xs" data-view-ord="${o.id}">Visualizar</button></td></tr>`).join('')}</tbody></table></div>` : emptyState('', 'Nenhum pedido', 'Os pedidos do site e do PDV aparecem aqui.')}</section>`,
    bind(root) {
      root.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => { ordFilter = b.dataset.filter; rerender(); }));
      root.querySelector('#oStage').onchange=e=>{ordStage=e.target.value;rerender();};
      root.querySelector('#oChannel').onchange=e=>{ordChannel=e.target.value;rerender();};
      const q = root.querySelector('#oQ'); q.addEventListener('change', () => { ordSearch = q.value; rerender(); });
      root.querySelectorAll('[data-open-ord]').forEach(r => r.addEventListener('click', () => openOrderDrawer(ctx, state.orders.find(o => o.id === r.dataset.openOrd))));
      root.querySelector('#oExport').addEventListener('click', () => openExport(ctx, list));
    }
  };
}

function openExport(ctx, list) {
  const { state, openModal, toast } = ctx;
  let mode = 'geral', fmt = 'texto';
  const approved = list.filter(o => o.status === 'Aprovado');
  const prod = {}; approved.forEach(o => (o.lineItems || []).forEach(li => { if(!isMadeToOrder(state,li))return;const k=li.name+' / '+(li.option||'Único')+' / '+(li.color||'—');const n=Math.max(0,li.qty-readyQty(state,o,li));if(n)prod[k]=(prod[k]||0)+n; }));
  const build = () => {
    if (mode === 'geral') return { title: 'Pedidos — Lojinha Metralha', header: ['Código', 'Data', 'Comprador', 'WhatsApp', 'Itens', 'Canal', 'Pagamento', 'Cupom', 'Total', 'Status', 'Retirada'], rows: list.map(o => [o.code, fmtDate(o.createdAt, true), o.buyer, o.whatsapp, o.items, o.channel, o.payment, o.coupon || '', o.total.toFixed(2), o.status, o.status === 'Aprovado' ? pickupStatus(o) : '']), text: `PEDIDOS — LOJINHA METRALHA\n${new Date().toLocaleString('pt-BR')}\n\n` + list.map(o => `#${o.code} • ${o.buyer} • ${o.whatsapp || ''}\n${o.items}\n${fmtBRL(o.total)} • ${o.payment} • ${o.status}\n`).join('\n') };
    return { title: 'Produção — Lojinha Metralha', header: ['Produto / opção', 'Quantidade'], rows: Object.entries(prod).sort().map(([k, v]) => [k, v]), text: `PEDIDO DE PRODUÇÃO — METRALHA\n(encomendas aprovadas ainda não prontas)\n\n` + Object.entries(prod).sort().map(([k, v]) => `• ${k}: ${v} un`).join('\n') + `\n\nTotal de peças: ${sum(Object.values(prod))}` };
  };
  const draw = () => { const b = build(); openModal('Exportar pedidos', `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;"><div class="seg" id="expMode"><button data-v="geral" class="${mode === 'geral' ? 'active' : ''}">Geral (vendas)</button><button data-v="producao" class="${mode === 'producao' ? 'active' : ''}">Produção (fornecedor)</button></div></div><pre class="export-pre">${esc(b.text)}</pre><div class="modal-footer"><button class="btn btn-secondary btn-sm" id="exTxt">Copiar texto</button><button class="btn btn-secondary btn-sm" id="exCsv">CSV</button><button class="btn btn-primary btn-sm" id="exPdf">PDF</button></div>`, (m) => {
    m.querySelectorAll('#expMode button').forEach(x => x.addEventListener('click', () => { mode = x.dataset.v; draw(); }));
    m.querySelector('#exTxt').addEventListener('click', () => copyText(b.text, toast));
    m.querySelector('#exCsv').addEventListener('click', () => downloadCsvRows(mode === 'geral' ? 'pedidos-lojinha.csv' : 'producao-lojinha.csv', b.header, b.rows));
    m.querySelector('#exPdf').addEventListener('click', () => printDocument(b.title, `<table><thead><tr>${b.header.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`));
  }, true); };
  draw();
}

export function openOrderDrawer(ctx, o) {
  const { state, persist, toast, rerender } = ctx;
  const instPaid = o.installments ? o.installments.filter(x => x.status === 'Pago').length : 0;
  const instTotal = o.installments ? o.installments.length : 0;
  const instBadge = instTotal ? badge(`${instPaid}/${instTotal} pago${instPaid < instTotal ? ` • Deve ${instTotal - instPaid}` : ' • Quitado'}`, instPaid < instTotal ? 'warn' : 'success') : '';
  const buyerName = o.buyer || o.customer || 'Cliente';
  const waNum = o.whatsapp || o.phone || '';
  const pending = o.status === 'Pendente';
  const waHref = waNum && waNum !== '—' ? waLink(waNum, `Oi ${buyerName.split(' ')[0]}! Sobre seu pedido #${o.code} da Lojinha Metralha:`) : '';
  const proofBtns = `${o.proof ? '<button class="btn btn-secondary btn-sm" id="oViewProof">Ver comprovante</button>' : '<span class="text-dim">Nenhum comprovante anexado.</span>'}<label class="btn btn-ghost btn-sm">${o.proof ? 'Trocar' : 'Anexar'} comprovante<input type="file" hidden id="oProof" accept="image/*,application/pdf"/></label>`;
  const html = `<div class="drawer-head"><div><div class="text-dim shop-small">Pedido #${esc(o.code)} · ${fmtDate(o.createdAt, true)}</div><h2 class="shop-drawer-title">${esc(buyerName)}</h2><div class="shop-badges">${statusBadge(o.status)} ${instBadge} ${o.status === 'Aprovado' ? statusBadge(pickupStatus(o)) : ''}</div></div><button class="icon-btn" data-close-drawer aria-label="Fechar">${ICO.close}</button></div>
    <div class="shop-drawer-total"><div><span class="text-dim shop-small">Total</span><strong class="tabular">${fmtBRL(o.total)}</strong></div><div class="text-dim shop-small">${esc(o.channel || 'Online')}${o.sellerName ? ` · ${esc(o.sellerName)}` : ''} · ${esc(o.payment || '')}</div></div>
    ${pending ? `<div class="drawer-section shop-recon"><h4>Conciliação</h4><p class="form-help">Confira o comprovante no extrato antes de aprovar. A baixa só acontece depois de confirmar o recebimento.</p><div class="shop-inline">${proofBtns}</div><div class="shop-inline shop-recon-actions"><button class="btn btn-success btn-sm" id="oOk">Confirmar recebimento</button><button class="btn btn-danger btn-sm" id="oNo">Rejeitar</button></div></div>` : ''}
    ${waHref ? `<a class="btn btn-wa btn-sm shop-wa" target="_blank" rel="noopener" href="${waHref}">${ICO.wa} Conversar no WhatsApp</a>` : ''}
    <div class="drawer-section"><h4>Itens</h4>${(o.lineItems || []).map(li => `<div class="shop-line"><span>${li.qty}x ${esc(li.name)}<small class="text-dim"> · ${pickedQty(li)} retiradas · ${readyQty(state,o,li)} prontas</small></span><span class="tabular">${fmtBRL((li.unit || 0) * li.qty)}</span></div>`).join('')}${o.discount ? `<div class="shop-line text-success"><span>Cupom ${esc(o.coupon)}</span><span>− ${fmtBRL(o.discount)}</span></div>` : ''}<div class="shop-line shop-line-total"><span>Total</span><span class="tabular">${fmtBRL(o.total)}</span></div></div>
    ${instTotal ? `<div class="drawer-section"><h4>Pix parcelado</h4>${o.installments.map(i=>`<div class="order-line"><div>Parcela ${i.n} · ${fmtBRL(i.amount)}<div class="text-dim">Vence ${fmtDate(i.due)}${i.paidAt ? ' · paga ' + fmtDate(i.paidAt) : ''}</div></div><div class="shop-inline">${statusBadge(i.status)}${o.status === 'Aprovado' && i.status !== 'Pago' ? `<button class="btn btn-secondary btn-xs" data-inst-pay="${i.n}">Dar baixa</button>` : ''}</div></div>`).join('')}<p>Em aberto: <strong>${fmtBRL(orderBalance(o))}</strong></p><button class="btn btn-ghost btn-sm" id="oFinance">Ver no Financeiro</button></div>` : ''}
    <div class="drawer-section"><h4>Comprador</h4><dl class="kv"><dt>WhatsApp</dt><dd>${esc(waNum || '—')}</dd><dt>E-mail</dt><dd>${esc(o.email || '—')}</dd><dt>CPF</dt><dd>${esc(o.cpf || '—')}</dd><dt>Sócio</dt><dd>${o.isSocio ? 'Sim' : 'Não'}</dd>${o.reason ? `<dt>Motivo</dt><dd class="text-danger">${esc(o.reason)}</dd>` : ''}</dl></div>
    ${pending ? '' : `<div class="drawer-section"><h4>Comprovante</h4><div class="shop-inline">${proofBtns}</div></div>`}
    ${(o.pickupLog || []).length ? `<div class="drawer-section"><h4>Histórico de retirada</h4>${o.pickupLog.map(l => `<div class="text-dim shop-small">${fmtDate(l.at, true)} · ${esc(l.text)}</div>`).join('')}</div>` : ''}
    <div class="drawer-section"><h4>Operação</h4>${badge(orderStage(state,o),'accent')}<div class="text-dim shop-log">${(o.orderLog||[]).map(l=>`<div>${fmtDate(l.at,true)} · ${esc(l.text)} · ${esc(l.by||'')}</div>`).join('')||'Sem novos registros.'}</div><div class="order-tools"><input class="input" id="oNote" placeholder="Anotação interna"/><button class="btn btn-secondary btn-sm" id="oNoteSave">Salvar</button></div></div>
    <div class="drawer-section shop-inline">${o.status === 'Aprovado' ? '<button class="btn btn-secondary btn-sm" id="oPick">Ir para retirada</button><button class="btn btn-danger btn-sm" id="oRefund">Estornar</button>' : ''}<button class="btn btn-ghost btn-sm" id="oDel">Apagar pedido</button></div>`;
  openDrawer(html, (root) => {
    root.querySelector('#oNoteSave').onclick=()=>{const v=root.querySelector('#oNote').value.trim();if(!v)return;orderLog(state,o,'Nota: '+v);if(persist()===false)return;openOrderDrawer(ctx,o);};
    root.querySelector('#oViewProof')?.addEventListener('click',()=>openProofModal(ctx.openModal,o.proof,{title:'Comprovante #'+o.code}));
    root.querySelector('#oFinance')?.addEventListener('click',()=>{closeDrawer();ctx.navigate('financeiro','receber');});
    root.querySelectorAll('[data-inst-pay]').forEach(b=>b.addEventListener('click',()=>{
      const inst=o.installments.find(i=>i.n===Number(b.dataset.instPay));if(!inst)return;
      openReceiptReview(ctx,{origin:'shop:'+o.id+':p'+inst.n,payer:buyerName,amount:inst.amount,proof:inst.proof||'',desc:'Lojinha #'+o.code+' • Parcela '+inst.n+'/'+o.installments.length+' — '+buyerName,category:'Vendas Lojinha'},proof=>{
        if(o.status!=='Aprovado'||inst.status==='Pago')throw Error('Parcela já paga ou pedido indisponível.');
        inst.proof=proof;inst.status='Pago';inst.paidAt=new Date().toISOString();orderLog(state,o,'Parcela '+inst.n+' conferida no extrato');
      },async()=>{if(inst.proofId){const {error}=await updatePaymentProofStatus(inst.proofId,'Aprovado');if(error)toast('Baixa salva; sincronização do comprovante falhou.');}openOrderDrawer(ctx,o);rerender();});
    }));
    root.querySelector('#oProof').addEventListener('change', async (e) => {
      const fl = e.target.files[0]; if (!fl) return;
      o.proof = /^image\//.test(fl.type) ? await compressImage(fl, 1200) : await readFileAsDataUrl(fl);
      orderLog(state,o,'Comprovante anexado');if(persist()===false)return; toast('Comprovante anexado.'); openOrderDrawer(ctx, o);
    });
    root.querySelector('#oOk')?.addEventListener('click', () => {
      const inst=o.installments?.[0];
      if(inst||o.proof||/pix/i.test(o.payment||'Pix')){
        openReceiptReview(ctx,{origin:'shop:'+o.id+(inst?':p'+inst.n:''),payer:buyerName,amount:inst?inst.amount:o.total,proof:inst?.proof||o.proof,desc:'Lojinha #'+o.code+' — '+buyerName,category:'Vendas Lojinha'},proof=>{
          if(o.status!=='Pendente')throw Error('Pedido já processado.');
          commitShopOrder(state,o,1);o.status='Aprovado';o.reason='';o.proof=proof;if(inst){inst.status='Pago';inst.paidAt=new Date().toISOString();inst.proof=proof;}orderLog(state,o,'Pagamento conferido no extrato');
        },async()=>{if(inst?.proofId){const {error}=await updatePaymentProofStatus(inst.proofId,'Aprovado');if(error)toast('Baixa salva; sincronização do comprovante falhou.');}closeDrawer();rerender();});return;
      }
      try{commitLocal(state,persist,()=>{commitShopOrder(state,o,1);
      o.status = 'Aprovado'; o.reason = '';
      if(o.installments?.length){const first=o.installments[0];first.status='Pago';first.paidAt ||= new Date().toISOString();first.proof ||= o.proof||'';for(const i of o.installments.filter(i=>i.status==='Pago'))recordSalePayment(state,{pay:o.payment||'Pix',amount:i.amount,desc:'Lojinha #'+o.code+' • Parcela '+i.n,category:'Vendas Lojinha',origin:'shop:'+o.id+':p'+i.n,proof:i.proof||''});}else recordSalePayment(state,{pay:o.payment||'Pix',amount:o.total,desc:'Lojinha #'+o.code+' — '+buyerName,category:'Vendas Lojinha',origin:'shop:'+o.id,proof:o.proof||''});orderLog(state,o,'Pedido aprovado');
      });}catch(err){return toast(err.message);} closeDrawer(); toast('Pedido aprovado e estoque baixado.'); rerender();
    });
    root.querySelector('#oNo')?.addEventListener('click', () => ctx.openModal('Rejeitar pedido', `<div class="form-group"><label class="form-label">Motivo</label><select class="select" id="rs"><option>Comprovante inválido</option><option>Valor diferente</option><option>Pagamento não identificado</option><option>Produto esgotado</option><option value="">Outro…</option></select><input class="input" id="rt" placeholder="Escreva o motivo" style="margin-top:6px;"/></div><div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Voltar</button><button class="btn btn-danger" id="rOk">Rejeitar</button></div>`, (m) => m.querySelector('#rOk').addEventListener('click', () => { try{commitShopOrder(state,o,-1);}catch(err){toast(err.message);return;} o.status = 'Rejeitado'; orderLog(state,o,'Pedido rejeitado');o.reason = m.querySelector('#rt').value || m.querySelector('#rs').value || 'Rejeitado'; if(persist()===false)return; ctx.closeModal(); closeDrawer(); toast('Pedido rejeitado.'); rerender(); })));
    root.querySelector('#oRefund')?.addEventListener('click', () => {
      if((o.lineItems||[]).some(li=>pickedQty(li)>0)){toast('Já houve retirada. Não é possível estornar automaticamente.');return;}
      const prefix='shop:'+o.id, credits=(state.transactions||[]).filter(t=>Number(t.amount)>0&&(t.origin===prefix||t.origin?.startsWith(prefix+':p'))), amount=sum(credits,t=>Number(t.amount)||0);
      confirmDialog(ctx.openModal,ctx.closeModal,'Estornar pedido (simulação)',`Cancelar #${o.code}, liberar estoque e registrar ${fmtBRL(amount)} de estorno sobre recebimentos vinculados? Nenhum pagamento externo será feito.`,()=>{try{commitLocal(state,persist,()=>{commitShopOrder(state,o,-1);for(const t of credits)postTx(state,{accountId:t.accountId,amount:t.amount,kind:'out',desc:'Estorno lojinha #'+o.code,category:'Estornos',origin:'shop-refund:'+o.id+':'+t.id});o.status='Estornado';o.reason='Estornado pela diretoria (simulação)';orderLog(state,o,o.reason);(state.refunds||=[]).unshift({id:uid('rf'),date:todayIso(),origin:'Lojinha',ref:o.code,name:buyerName,amount,reason:'Estorno simulado de pedido',status:'Concluído'});});}catch(err){return toast(err.message);}closeDrawer();toast('Estorno interno registrado.');rerender();},'Estornar');
    });
    root.querySelector('#oPick')?.addEventListener('click', () => { closeDrawer(); focusPickup(o.code); ctx.navigate('lojinha', 'retirada'); });
    root.querySelector('#oDel').addEventListener('click', () => {if(isCommitted(o)||o.status==='Aprovado'||o.status==='Estornado'||(o.orderLog||[]).length){toast('Pedido com histórico operacional ou financeiro: mantenha o registro.');return;}confirmDialog(ctx.openModal, ctx.closeModal, 'Apagar pedido', `Tem certeza que deseja apagar o pedido #${o.code} de ${buyerName}?`, () => { state.orders = state.orders.filter(x => x !== o); if(persist()===false)return; closeDrawer(); rerender(); }, 'Apagar');});
  }, 440);
}
function addFinTx(state, desc, amount, category) {
  const acc = state.accounts.find(a => a.id === state.storeConfig.receivingAccountId) || state.accounts[0];
  (state.transactions = state.transactions || []).unshift({ id: uid('tx'), date: new Date().toLocaleDateString('pt-BR'), desc, account: acc?.name || '', accountId: acc?.id || '', category, type: amount >= 0 ? 'Receita' : 'Despesa', amount });
}

/* ---------------- Retirada ---------------- */
/* ---------------- PDV ---------------- */
function viewPdv(ctx) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  const prods = state.products.filter(p => p.published || p.isKit).filter(p => !pdvSearch || p.name.toLowerCase().includes(pdvSearch.toLowerCase())).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const lines = pdvCart.map(l => { const p = state.products.find(x => x.id === l.productId); return { ...l, p, unit: priceInfo(p, pdvSocio).final }; });
  const total = sum(lines, l => l.unit * l.qty);
  const mine = state.orders.filter(o => o.channel === 'PDV' && o.sellerName === state.user.name && o.status === 'Aprovado');
  return {
    html: `<div class="pdv-layout"><div class="card"><div class="card-header"><div class="card-title">Ponto de venda</div><input class="input" id="pdvQ" placeholder="Buscar produto" value="${esc(pdvSearch)}" style="max-width:220px;"/></div><div class="pdv-grid">${prods.map(p => { const st = totalStock(p); const pi = priceInfo(p, pdvSocio); return `<button class="pdv-tile ${st === 0 ? 'disabled' : ''}" data-pdv="${p.id}" ${st === 0 ? 'disabled' : ''}><div class="pdv-tile-emoji" style="overflow:hidden;padding:0;">${p.images?.[0] ? `<img src="${esc(p.images[0])}" alt="" style="width:100%;height:100%;object-fit:cover;" loading="lazy"/>` : p.emoji || '📦'}</div><strong style="font-size:13px;line-height:1.25;">${esc(p.name)}</strong><span class="text-accent tabular" style="font-weight:700;">${fmtBRL(pi.final)}</span><span class="text-dim" style="font-size:11px;">${st === Infinity ? 'sob encomenda' : st === 0 ? 'esgotado' : st + ' em estoque'}</span></button>`; }).join('')}</div></div>
    <div class="card"><div class="card-header"><div class="card-title">Venda atual</div><label class="chip"><input type="checkbox" id="pdvSocio" ${pdvSocio ? 'checked' : ''}/> Comprador é sócio</label></div>
      ${lines.length ? lines.map((l, i) => `<div class="product-item" style="justify-content:space-between;"><div><strong style="font-size:13px;">${esc(l.p.name)}</strong><div class="text-dim" style="font-size:11.5px;">${esc(l.option)}${l.color ? ' • ' + esc(l.color) : ''} • ${fmtBRL(l.unit)}</div></div><div class="qty-ctrl" style="margin:0;"><button data-pl="${i}|-1">−</button><span>${l.qty}</span><button data-pl="${i}|1">+</button></div></div>`).join('') : '<div class="text-dim" style="font-size:13px;padding:10px 0;">Toque nos produtos para adicionar.</div>'}
      <div style="display:flex;justify-content:space-between;align-items:center;padding:12px;background:var(--bg-elevated);border-radius:10px;margin:12px 0;"><span class="text-muted">Total</span><strong class="tabular" style="font-size:22px;">${fmtBRL(total)}</strong></div>
      <form id="pdvForm"><div class="grid-2"><div class="form-group"><label class="form-label">Comprador *</label><input class="input" name="buyer" required/></div><div class="form-group"><label class="form-label">WhatsApp</label><input class="input" name="whatsapp"/></div></div><div class="grid-2"><div class="form-group"><label class="form-label">Pagamento</label><select class="select" name="payment"><option>Pix</option><option>Cartão de crédito</option><option>Cartão de débito</option><option>Dinheiro</option></select></div><div class="form-group"><label class="form-label">Cupom</label><input class="input" name="coupon" style="text-transform:uppercase;"/></div></div>${toggleRow('pickedNow', 'Cliente já levou os produtos', 'Marca a retirada como concluída.', true)}<button class="btn btn-primary" style="width:100%;margin-top:10px;" ${lines.length ? '' : 'disabled'}>Finalizar venda</button></form>
      <div class="text-dim" style="font-size:12px;margin-top:14px;">Minhas vendas hoje: ${mine.filter(o => String(o.createdAt).slice(0, 10) === todayIso()).length} • ${fmtBRL(sum(mine.filter(o => String(o.createdAt).slice(0, 10) === todayIso()), o => o.total))}</div></div></div>`,
    bind(root) {
      const q = root.querySelector('#pdvQ'); q.addEventListener('change', () => { pdvSearch = q.value; rerender(); });
      root.querySelector('#pdvSocio').addEventListener('change', (e) => { pdvSocio = e.target.checked; rerender(); });
      root.querySelectorAll('[data-pdv]').forEach(b => b.addEventListener('click', () => {
        const p = state.products.find(x => x.id === b.dataset.pdv); const opts = optionList(p);
        const add = (option, color) => { const ex = pdvCart.find(l => l.productId === p.id && l.option === option && l.color === color); if (ex) ex.qty++; else pdvCart.push({ productId: p.id, option, color, qty: 1 }); rerender(); };
        if (opts.length === 1 && (p.colors || []).length <= 1) { add(opts[0], p.colors?.[0] || ''); return; }
        openModal(esc(p.name), `<div class="form-group"><label class="form-label">Opção</label><div class="chip-row">${opts.map(o => `<button class="chip" data-o="${esc(o)}" ${stockOf(p, o) === 0 ? 'disabled' : ''}>${esc(o)} <span class="chip-count">${stockOf(p, o) === Infinity ? '∞' : stockOf(p, o)}</span></button>`).join('')}</div></div>${(p.colors || []).length > 1 ? `<div class="form-group"><label class="form-label">Cor</label><select class="select" id="pc">${p.colors.map(c => `<option>${esc(c)}</option>`).join('')}</select></div>` : ''}`, (m) => m.querySelectorAll('[data-o]').forEach(x => x.addEventListener('click', () => { const c = m.querySelector('#pc')?.value || p.colors?.[0] || ''; closeModal(); add(x.dataset.o, c); })));
      }));
      root.querySelectorAll('[data-pl]').forEach(b => b.addEventListener('click', () => { const [i, d] = b.dataset.pl.split('|'); pdvCart[i].qty += +d; if (pdvCart[i].qty <= 0) pdvCart.splice(i, 1); rerender(); }));
      root.querySelector('#pdvForm').addEventListener('submit', (e) => {
        e.preventDefault(); const fd = new FormData(e.target);
        try {
          const o = buildShopOrder(state, { lines: pdvCart, buyer: fd.get('buyer'), whatsapp: fd.get('whatsapp'), isSocio: pdvSocio, couponCode: fd.get('coupon'), channel: 'PDV', payment: fd.get('payment'), sellerName: state.user.name });
          commitShopOrder(state, o, 1);
          if (fd.get('pickedNow')) o.lineItems.forEach(li => { li.pickedUp = true; li.pickedAt = o.createdAt; li.pickedBy = o.buyer; });
          state.orders.unshift(o);
          const acc = fd.get('payment') === 'Dinheiro' ? state.accounts.find(a => /caixa/i.test(a.type + a.name)) : state.accounts.find(a => a.id === state.storeConfig.receivingAccountId); (acc || state.accounts[0]).balance += o.total;
          addFinTx(state, `PDV Lojinha #${o.code} — ${o.buyer}`, o.total, 'Vendas Lojinha');
          pdvCart = []; pdvSocio = false; if(persist()===false)return;
          openModal('Venda registrada', `<div style="text-align:center;"><div class="kpi-value tabular text-success">${fmtBRL(o.total)}</div><p class="text-muted" style="margin:6px 0 12px;">${esc(o.buyer)} • ${esc(o.payment)} • pedido #${esc(o.code)}</p>${o.payment === 'Pix' ? `<div class="qr-box" style="margin:0 auto;">${renderQrSvg('PIX-' + o.code + '-' + o.total.toFixed(2), 130)}</div><div class="text-dim" style="font-size:11px;">Pix simulado</div>` : ''}</div><div class="modal-footer">${o.whatsapp ? `<a class="btn btn-secondary" target="_blank" href="${waLink(o.whatsapp, `🦁 Obrigado pela compra na Lojinha Metralha! Pedido #${o.code}: ${o.items} — ${fmtBRL(o.total)}`)}" style="text-decoration:none;">Enviar recibo no WhatsApp</a>` : ''}<button class="btn btn-primary" data-close-modal>Nova venda</button></div>`);
          rerender();
        } catch (err) { toast(err.message); }
      });
    }
  };
}

/* ---------------- Cupons (modal aberto pela barra de Produtos) ---------------- */
function openCouponsModal(ctx) {
  const { state, persist, toast, openModal, closeModal } = ctx;
  const edit = (c) => openModal(c ? `Editar cupom ${esc(c.code)}` : 'Novo cupom', `<form id="cpForm" class="shop-form"><div class="form-group"><label class="form-label">Código *</label><input class="input input-upper" name="code" required value="${esc(c?.code || '')}" placeholder="EX.: INTERMED20"/></div>${discountInput('cp', { type: c?.type || 'pct', value: c?.value ?? 10 }, 'Desconto', 'Vale para o total do carrinho, no site e no PDV.')}<div class="grid-3"><div class="form-group"><label class="form-label">Limite de usos</label><input class="input" type="number" min="0" name="maxUses" value="${c?.maxUses || 0}"/><p class="form-help">0 = sem limite.</p></div><div class="form-group"><label class="form-label">Compra mínima (R$)</label><input class="input" type="number" min="0" step="0.01" name="minValue" value="${c?.minValue || 0}"/></div><div class="form-group"><label class="form-label">Válido até</label><input class="input" type="date" name="validUntil" value="${esc(c?.validUntil || '')}"/></div></div>${toggleRow('onePerPerson', 'Um uso por pessoa', 'Confere pelo CPF ou WhatsApp.', !!c?.onePerPerson)}${toggleRow('active', 'Ativo', 'Desligado, o código deixa de valer.', c ? c.active : true)}<div class="modal-footer"><button type="button" class="btn btn-secondary" id="cpBack">Voltar</button><button class="btn btn-primary">Salvar</button></div></form>`, (m) => {
    bindSegs(m);
    m.querySelector('#cpBack').addEventListener('click', list);
    m.querySelector('#cpForm').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); const code = String(fd.get('code')).trim().toUpperCase().replace(/\s+/g, ''); if (!code){toast('Informe um código para o cupom.');return;} if (state.coupons.some(x => x.code === code && x !== c)) { toast('Já existe um cupom com esse código.'); return; } const dsc = readDiscount(fd, 'cp'); const data = { code, type: dsc.type, value: dsc.value, discountPct: dsc.type === 'pct' ? dsc.value : 0, maxUses: +fd.get('maxUses') || 0, minValue: money(fd.get('minValue')), validUntil: fd.get('validUntil'), onePerPerson: !!fd.get('onePerPerson'), active: !!fd.get('active') }; const old = c ? { ...c } : null; if (c) Object.assign(c, data); else state.coupons.push({ id: uid('c'), uses: 0, usedBy: [], ...data }); if(persist()===false){ if (c) Object.assign(c, old); else state.coupons.pop(); return; } toast('Cupom salvo!'); list(); });
  });
  const list = () => openModal(`Cupons (${state.coupons.length})`, `<div class="shop-modal-bar"><p class="form-help">Valem no site e no PDV.</p><button class="btn btn-primary btn-sm" id="cpNew">${ICO.plus} Novo cupom</button></div>
    ${state.coupons.length ? `<div class="shop-coupons">${state.coupons.map(c => `<div class="shop-coupon"><div><strong>${esc(c.code)}</strong> <span class="tabular">${c.type === 'brl' ? fmtBRL(c.value) : c.value + '%'}</span><div class="text-dim shop-small">${c.uses}${c.maxUses ? '/' + c.maxUses : ''} usos${[c.onePerPerson ? '1 por pessoa' : '', c.minValue ? 'mín. ' + fmtBRL(c.minValue) : '', c.validUntil ? 'até ' + fmtDate(c.validUntil) : ''].filter(Boolean).map(x => ' · ' + x).join('')}</div></div><span class="shop-pill ${c.active ? 'on' : ''}">${c.active ? 'Ativo' : 'Pausado'}</span><div class="shop-inline"><button class="icon-btn" data-cp-copy="${esc(c.code)}" title="Copiar código" aria-label="Copiar ${esc(c.code)}">${ICO.copy}</button><button class="icon-btn" data-cp-edit="${c.id}" title="Editar" aria-label="Editar ${esc(c.code)}">${ICO.edit}</button><button class="icon-btn icon-btn-danger" data-cp-del="${c.id}" title="Excluir" aria-label="Excluir ${esc(c.code)}">${ICO.trash}</button></div></div>`).join('')}</div>` : emptyState('', 'Nenhum cupom', 'Crie cupons para turmas, eventos ou parceiros.')}`, (m) => {
    m.querySelector('#cpNew').addEventListener('click', () => edit(null));
    m.querySelectorAll('[data-cp-edit]').forEach(b => b.addEventListener('click', () => edit(state.coupons.find(c => c.id === b.dataset.cpEdit))));
    m.querySelectorAll('[data-cp-copy]').forEach(b => b.addEventListener('click', () => copyText(b.dataset.cpCopy, toast)));
    m.querySelectorAll('[data-cp-del]').forEach(b => b.addEventListener('click', () => { const c = state.coupons.find(x => x.id === b.dataset.cpDel); state.coupons = state.coupons.filter(x => x !== c); if(persist()===false){ state.coupons.push(c); return; } list(); }));
  });
  list();
}

/* ---------------- Formulários ---------------- */
export function renderFormularios(ctx){const v=viewForms(ctx);return {html:`<div class="page-hero"><div><h1>Formulários e processos seletivos</h1><p>Inscrições, pesquisas, candidaturas e respostas</p></div></div>${v.html}`,bind:v.bind};}
function viewForms(ctx) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  return {
    html: `<div class="card"><div class="card-header"><div><div class="card-title">Formulários (${state.forms.length})</div><div class="card-subtitle">Processos seletivos, inscrições, encomendas e pesquisas, com até 50 perguntas</div></div><button class="btn btn-primary btn-sm" id="fNew">+ Formulário</button></div>
    <div class="grid-2">${state.forms.map(f => `<div class="card" style="background:var(--bg-elevated);"><div class="card-header" style="margin-bottom:6px;"><strong>${esc(f.title)}</strong>${formOpen(f) ? badge('Aberto', 'success') : badge('Fechado', 'neutral')}</div><p class="text-muted" style="font-size:12.5px;margin-bottom:8px;">${esc(f.description)}</p><div class="text-dim" style="font-size:12px;margin-bottom:10px;">${f.fields.length} perguntas • <strong>${realResponses(f).length} respostas</strong>${f.limit ? ` • limite ${f.limit}` : ''}${f.closesAt ? ` • fecha ${fmtDate(f.closesAt, true)}` : ''}</div><div class="pill-btns"><button class="btn btn-primary btn-xs" data-f-res="${f.id}">Respostas</button><button class="btn btn-secondary btn-xs" data-f-edit="${f.id}">Editar</button><button class="btn btn-secondary btn-xs" data-f-insights="${f.id}">Gráficos</button>${f.kind==='Seleção'?'<button class="btn btn-primary btn-xs" data-f-review="'+esc(f.id)+'">Candidaturas</button>':''}<button class="btn btn-secondary btn-xs" data-f-test="${f.id}">Testar</button><button class="btn btn-ghost btn-xs" data-f-link="${f.id}">Copiar link</button><button class="btn btn-ghost btn-xs" data-f-dup="${f.id}">Duplicar</button><button class="btn btn-ghost btn-xs" data-f-del="${f.id}">✕</button></div></div>`).join('') || emptyState('📝', 'Nenhum formulário', 'Crie o primeiro.')}</div></div>`,
    bind(root) {
      root.querySelector('#fNew').addEventListener('click', () => openFormBuilder(ctx, null));
      root.querySelectorAll('[data-f-edit]').forEach(b => b.addEventListener('click', () => openFormBuilder(ctx, state.forms.find(f => f.id === b.dataset.fEdit))));
      root.querySelectorAll('[data-f-link]').forEach(b => b.addEventListener('click', () => copyText(`${location.origin}/?form=${b.dataset.fLink}`, toast)));
      root.querySelectorAll('[data-f-dup]').forEach(b => b.addEventListener('click', () => { const s = state.forms.find(f => f.id === b.dataset.fDup); const c = JSON.parse(JSON.stringify(s)); c.id = uid('frm'); delete c.slug; c.title += ' (cópia)'; c.responses = []; c.responsesCount = 0; c.active = false; state.forms.unshift(c); if(persist()===false)return; rerender(); }));
      root.querySelectorAll('[data-f-del]').forEach(b => b.addEventListener('click', () => { const f = state.forms.find(x => x.id === b.dataset.fDel); confirmDialog(openModal, closeModal, 'Apagar formulário', `Apagar "${f.title}" e ${(f.responses || []).length} respostas?`, () => { state.forms = state.forms.filter(x => x !== f); if(persist()===false)return; rerender(); }, 'Apagar'); }));
      root.querySelectorAll('[data-f-test]').forEach(b => b.addEventListener('click', () => { const f = state.forms.find(x => x.id === b.dataset.fTest); openModal(esc(f.title), `<form id="ft"><p class="text-muted" style="font-size:13px;margin-bottom:12px;">${esc(f.description)}</p>${formFieldsHtml(f, 'input')}<div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Enviar teste</button></div></form>`, (m) => {const form=m.querySelector('#ft');bindFormLogic(f,form);form.addEventListener('submit', async (e) => { e.preventDefault();const button=form.querySelector('.btn-primary');button.disabled=true;let answers;try{answers=await readFormAnswers(f,e.target,compressImage);}catch(err){button.disabled=false;return toast(err.message,'error');} f.responses.unshift({ id: uid('r'), date: new Date().toLocaleString('pt-BR').slice(0, 17), answers, test: true }); f.responsesCount = realResponses(f).length; if(persist()===false)return; closeModal(); toast('Resposta de teste registrada.'); rerender(); });}, true); }));
      root.querySelectorAll('[data-f-insights]').forEach(b=>b.onclick=()=>openInsights(ctx,state.forms.find(f=>f.id===b.dataset.fInsights)));
      root.querySelectorAll('[data-f-review]').forEach(b=>b.onclick=()=>openCandidates(ctx,state.forms.find(f=>f.id===b.dataset.fReview)));
      root.querySelectorAll('[data-f-res]').forEach(b => b.addEventListener('click', () => openResponses(ctx, state.forms.find(f => f.id === b.dataset.fRes))));
    }
  };
}
function openFormBuilder(ctx, f) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  const d = { fields: JSON.parse(JSON.stringify(f?.fields || [{ id: uid('f'), label: 'Nome completo', type: 'Texto curto', required: true, help: '', options: [] }])) };
  const fieldHtml = (fl, i) => `<div class="fb-field" data-drag-id="${fl.id}"><div class="fb-head"><span class="drag-handle">⋮⋮</span><span class="text-dim" style="font-size:12px;">${i + 1}</span><input class="input" data-fl="${i}|label" value="${esc(fl.label)}" placeholder="Pergunta"/><select class="select" data-fl="${i}|type" style="max-width:170px;">${FIELD_TYPES.map(t => `<option ${t === fl.type ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <input class="input" data-fl="${i}|help" value="${esc(fl.help || '')}" placeholder="Texto de ajuda (opcional)" style="margin-top:6px;font-size:12.5px;"/>
    ${hasOptions(fl.type) ? `<textarea class="textarea" data-fl="${i}|options" rows="2" placeholder="Uma opção por linha" style="margin-top:6px;font-size:12.5px;">${esc((fl.options || []).join('\n'))}</textarea>` : ''}
    <div class="grid-2" style="margin-top:6px"><div class="form-group"><label class="form-label">Exibir se (opcional)</label><select class="select" data-fl="${i}|conditionField"><option value="">Sempre</option>${d.fields.slice(0,i).filter(x=>hasOptions(x.type)).map(x=>`<option value="${esc(x.id)}" ${x.id===fl.conditionField?'selected':''}>${esc(x.label)}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Resposta necessária</label><input class="input" data-fl="${i}|conditionValue" value="${esc(fl.conditionValue||'')}" placeholder="Exatamente como a opção"/></div></div><div class="fb-foot"><label class="chip"><input type="checkbox" data-fl="${i}|required" ${fl.required ? 'checked' : ''}/> Obrigatória</label><div class="pill-btns"><button type="button" class="btn btn-ghost btn-xs" data-fdup="${i}">Duplicar</button><button type="button" class="btn btn-ghost btn-xs" data-fdel="${i}">Remover</button></div></div></div>`;
  const read = (m) => { m.querySelectorAll('[data-fl]').forEach(el => { const [i, k] = el.dataset.fl.split('|'); const fl = d.fields[i]; if (!fl) return; if (k === 'required') fl.required = el.checked; else if (k === 'options') fl.options = el.value.split('\n').map(x => x.trim()).filter(Boolean); else fl[k] = el.value; }); };
  const drawFields = (m) => { m.querySelector('#fbList').innerHTML = d.fields.map(fieldHtml).join(''); m.querySelector('#fbCount').textContent = `${d.fields.length}/50 perguntas`; bindFields(m); };
  const bindFields = (m) => {
    m.querySelectorAll('[data-fl$="|type"]').forEach(s => s.addEventListener('change', () => { read(m); drawFields(m); }));
    m.querySelectorAll('[data-fdel]').forEach(b => b.addEventListener('click', () => { read(m); d.fields.splice(+b.dataset.fdel, 1); drawFields(m); }));
    m.querySelectorAll('[data-fdup]').forEach(b => b.addEventListener('click', () => { read(m); if (d.fields.length >= 50) return; const c = { ...d.fields[+b.dataset.fdup], id: uid('f') }; d.fields.splice(+b.dataset.fdup + 1, 0, c); drawFields(m); }));
    bindDragSort(m.querySelector('#fbList'), (ids) => { read(m); d.fields.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); drawFields(m); });
  };
  openModal(f ? 'Editar formulário' : 'Novo formulário', `<form id="fbForm"><div class="form-group"><label class="form-label">Título *</label><input class="input" name="title" required value="${esc(f?.title || '')}"/></div><div class="form-group"><label class="form-label">Descrição</label><textarea class="textarea" name="description" rows="2">${esc(f?.description || '')}</textarea></div>
    <div class="grid-2"><div class="form-group"><label class="form-label">Tipo</label><select class="select" name="kind"><option>Formulário</option><option ${f?.kind==='Seleção'?'selected':''}>Seleção</option></select></div><div class="form-group"><label class="form-label">Cor de destaque</label><input type="color" name="color" class="input" value="${/^#[0-9a-f]{6}$/i.test(f?.color||'')?f.color:'#c41624'}"/></div><div class="form-group"><label class="form-label">Abre em (opcional)</label><input class="input" type="datetime-local" name="opensAt" value="${toInputDateTime(f?.opensAt)}"/></div><div class="form-group"><label class="form-label">Encerra em (opcional)</label><input class="input" type="datetime-local" name="closesAt" value="${toInputDateTime(f?.closesAt)}"/><p class="form-help">Depois desse horário o formulário para de aceitar respostas.</p></div><div class="form-group"><label class="form-label">Limite de respostas</label><input class="input" type="number" min="0" name="limit" value="${f?.limit || 0}"/><p class="form-help">0 = sem limite. Ao atingir, o formulário fecha sozinho.</p></div></div>
    ${toggleRow('active', 'Aberto para respostas', 'Aparece no site, aba Atlética, e pelo link.', f ? f.active : true)}
    <div style="display:flex;justify-content:space-between;align-items:center;margin:14px 0 8px;"><strong>Perguntas</strong><span class="text-dim" id="fbCount" style="font-size:12px;"></span></div><div id="fbList" class="stack-16"></div>
    <button type="button" class="btn btn-secondary btn-sm" id="fbAdd" style="margin-top:10px;">+ Pergunta</button>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar formulário</button></div></form>`, (m) => {
    drawFields(m);
    m.querySelector('#fbAdd').addEventListener('click', () => { read(m); if (d.fields.length >= 50) { toast('Máximo de 50 perguntas.'); return; } d.fields.push({ id: uid('f'), label: '', type: 'Texto curto', required: false, help: '', options: [] }); drawFields(m); });
    m.querySelector('#fbForm').addEventListener('submit', (e) => { e.preventDefault(); read(m); const fd = new FormData(e.target); const fields = d.fields.filter(x => x.label.trim()).map(x=>({...x,label:x.label.trim(),conditionValue:String(x.conditionValue||'').trim()})); if (!fields.length) { toast('Coloque pelo menos uma pergunta.'); return; } if (fields.some(x => hasOptions(x.type) && !(x.options || []).length)) { toast('Perguntas de escolha precisam de opções.'); return; } if(new Set(fields.map(x=>x.label.toLowerCase())).size!==fields.length)return toast('Cada pergunta deve ter título único.','error');if(fd.get('opensAt')&&fd.get('closesAt')&&fd.get('opensAt')>=fd.get('closesAt'))return toast('A abertura deve ser antes do fechamento.','error');if(fields.some((x,i)=>x.conditionField&&!fields.slice(0,i).some(p=>p.id===x.conditionField&&hasOptions(p.type)&&p.options.includes(x.conditionValue))))return toast('A condição deve apontar para uma opção válida de uma pergunta anterior.','error'); if(realResponses(f||{}).length&&f.fields.some(old=>!fields.some(x=>x.id===old.id&&x.label===old.label&&x.type===old.type)))return toast('Para preservar respostas, duplique o formulário antes de renomear, remover ou trocar tipos.','error');const data = { kind:fd.get('kind'),color:fd.get('color'),opensAt:fd.get('opensAt'),title: fd.get('title'), description: fd.get('description'), closesAt: fd.get('closesAt'), limit: +fd.get('limit') || 0, active: !!fd.get('active'), fields }; if (f) Object.assign(f, data); else state.forms.unshift({ id: uid('frm'), responses: [], responsesCount: 0, ...data }); if(persist()===false)return; closeModal(); toast('Formulário salvo!'); rerender(); });
  }, true);
}
function openResponses(ctx, f) {
  const { persist, toast, openModal, rerender } = ctx;
  const cols = [...new Set([...f.fields.filter(x=>x.type!=='Seção').map(x=>x.label),...f.responses.flatMap(r=>Object.keys(r.answers||{}))])];
  const isData = (v) => String(v).startsWith('data:');
  const draw = () => openModal(`Respostas — ${esc(f.title)} (${f.responses.length})`, `<div style="display:flex;justify-content:flex-end;gap:6px;margin-bottom:10px;"><button class="btn btn-secondary btn-xs" id="rCsv">CSV</button><button class="btn btn-secondary btn-xs" id="rPdf">PDF</button></div>${f.responses.length ? `<div class="table-wrap" style="max-height:60vh;"><table class="data-table"><thead><tr><th>Data</th>${cols.map(c => `<th>${esc(c)}</th>`).join('')}<th></th></tr></thead><tbody>${f.responses.map(r => `<tr><td style="white-space:nowrap;">${esc(r.date)}${r.test ? ' ' + badge('teste', 'neutral') : ''}</td>${cols.map(c => { const v = r.answers?.[c] ?? ''; return `<td>${isData(v) ? `<a href="${esc(v)}" target="_blank" class="text-accent">arquivo</a>` : esc(v)}</td>`; }).join('')}<td><button class="btn btn-secondary btn-xs" data-rview="${r.id}">Abrir</button> <button class="btn btn-ghost btn-xs" data-rdel="${r.id}">✕</button></td></tr>`).join('')}</tbody></table></div>` : emptyState('📭', 'Sem respostas', 'Compartilhe o link do formulário.')}`, (m) => {
    m.querySelector('#rCsv').addEventListener('click', () => downloadCsvRows(`respostas-${f.title}.csv`, ['Data', ...cols], f.responses.map(r => [r.date, ...cols.map(c => isData(r.answers?.[c]) ? '(arquivo)' : r.answers?.[c] || '')])));
    m.querySelector('#rPdf').addEventListener('click', () => printDocument(`Respostas — ${f.title}`, `<table><thead><tr><th>Data</th>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${f.responses.map(r => `<tr><td>${esc(r.date)}</td>${cols.map(c => `<td>${isData(r.answers?.[c]) ? '(arquivo)' : esc(r.answers?.[c] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`));
    m.querySelectorAll('[data-rview]').forEach(b=>b.onclick=()=>{const r=f.responses.find(r=>r.id===b.dataset.rview);openModal('Resposta individual',cols.map(c=>`<div class="ops-row"><div><strong>${esc(c)}</strong><div style="white-space:pre-wrap">${isData(r.answers?.[c])?`<a download="anexo" href="${esc(r.answers[c])}">Baixar arquivo</a>`:esc(r.answers?.[c]||'—')}</div></div></div>`).join('')+'<button class="btn btn-secondary" id="backResponses">Voltar às respostas</button>',n=>n.querySelector('#backResponses').onclick=draw,true);});
    m.querySelectorAll('[data-rdel]').forEach(b => b.addEventListener('click', () => { f.responses = f.responses.filter(r => r.id !== b.dataset.rdel); f.responsesCount = realResponses(f).length; if(persist()===false)return; toast('Resposta apagada.'); draw(); rerender(); }));
  }, true);
  draw();
}

function openInsights(ctx,f){
 const r=realResponses(f),fields=f.fields.filter(x=>hasOptions(x.type));
 ctx.openModal('Resultados — '+f.title,`<div class="grid-2">${kpi('Respostas recebidas',r.length)}${kpi('Testes',(f.responses||[]).filter(x=>x.test).length)}</div>${fields.map(fl=>{const counts=fl.options.map(o=>[o,r.filter(x=>fl.type==='Caixas de seleção'?String(x.answers?.[fl.label]||'').split(', ').includes(o):x.answers?.[fl.label]===o).length]);return `<div class="card" style="margin-top:12px"><strong>${esc(fl.label)}</strong>${counts.map(([o,n])=>`<div style="margin-top:10px"><div class="ops-row"><span>${esc(o)}</span><strong>${n} (${r.length?Math.round(n/r.length*100):0}%)</strong></div><div class="progress-bar"><div class="progress-fill green" style="width:${r.length?n/r.length*100:0}%"></div></div></div>`).join('')}</div>`;}).join('')||'<p class="text-dim">Gráficos disponíveis para perguntas de escolha.</p>'}`,null,true);
}
const candidateStages=['Recebida','Em análise','Entrevista','Selecionada','Não selecionada'];
function openCandidates(ctx,f){
 const real=realResponses(f),candidateName=r=>String(Object.entries(r.answers||{}).find(([k])=>/nome/i.test(k))?.[1]||'Candidatura '+r.id);
 const draw=()=>ctx.openModal('Candidaturas — '+f.title,`<div class="grid-3">${kpi('Candidaturas',real.length)}${kpi('Entrevistas',real.filter(r=>r.review?.stage==='Entrevista').length)}${kpi('Selecionadas',real.filter(r=>r.review?.stage==='Selecionada').length)}</div><div class="ops-tools"><button class="btn btn-secondary" id="candCsv">Exportar avaliação</button></div>${real.map(r=>`<div class="ops-row"><div><strong>${esc(candidateName(r))}</strong><div class="text-dim">${esc(r.review?.stage||'Recebida')} • ${r.review?.score==null?'Sem nota':esc(r.review.score)+' / 10'}${r.review?.interview?' • '+fmtDate(r.review.interview,true):''}</div></div><button class="btn btn-primary btn-sm" data-review="${esc(r.id)}">Avaliar</button></div>`).join('')||emptyState('📋','Sem candidaturas','Compartilhe o link da seleção.')}`,m=>{m.querySelector('#candCsv').onclick=()=>downloadCsvRows('avaliacoes.csv',['Candidatura','Etapa','Nota','Entrevista','Observações'],real.map(r=>[candidateName(r),r.review?.stage||'Recebida',r.review?.score??'',r.review?.interview||'',r.review?.notes||'']));m.querySelectorAll('[data-review]').forEach(b=>b.onclick=()=>{const r=real.find(r=>r.id===b.dataset.review),v=r.review||{};ctx.openModal('Avaliar — '+candidateName(r),`<div class="card">${Object.entries(r.answers||{}).map(([k,val])=>`<div class="ops-row"><div><strong>${esc(k)}</strong><div>${String(val).startsWith('data:')?`<a download="anexo" href="${esc(val)}">Baixar arquivo</a>`:esc(val)}</div></div></div>`).join('')}</div><form id="candForm"><div class="grid-2"><div class="form-group"><label>Etapa</label><select class="select" name="stage">${candidateStages.map(s=>`<option ${s===v.stage?'selected':''}>${s}</option>`).join('')}</select></div><div class="form-group"><label>Nota (0–10)</label><input class="input" name="score" type="number" min="0" max="10" step=".1" value="${esc(v.score??'')}"/></div></div><div class="form-group"><label>Entrevista</label><input class="input" name="interview" type="datetime-local" value="${esc(v.interview||'')}"/></div><div class="form-group"><label>Observações internas</label><textarea class="textarea" name="notes">${esc(v.notes||'')}</textarea></div><div class="modal-footer"><button type="button" class="btn btn-secondary" id="candBack">Voltar</button><button class="btn btn-primary">Salvar avaliação</button></div></form>`,n=>{n.querySelector('#candBack').onclick=draw;n.querySelector('#candForm').onsubmit=e=>{e.preventDefault();const fd=new FormData(e.target);r.review={...Object.fromEntries(fd),score:fd.get('score')===''?null:Number(fd.get('score')),reviewedBy:ctx.state.user?.name,reviewedAt:new Date().toISOString()};if(ctx.persist()===false)return;ctx.toast('Avaliação salva.');draw();};},true);});},true);draw();
}

/* ---------------- Prévia da página ---------------- */
function viewPage(ctx) {
  const { state, persist, toast, rerender } = ctx;
  const sc = state.storeConfig;
  const pubList = shopOrder(state).filter(p => p.published);
  const storeUrl = location.origin + '/?aba=loja';
  const sw = ['#C01A1A', '#1F125A', '#9e1b24', '#1e3a8a', '#0f766e', '#7c3aed', '#ea580c'];
  const prev = (c) => `<div class="store-prev"><div class="store-prev-banner" style="background:${c.bannerImg ? `url('${esc(c.bannerImg)}') center/cover` : `linear-gradient(135deg,#1F125A,${c.primaryColor})`};"><div class="store-prev-crest">${c.logoImg ? `<img src="${esc(c.logoImg)}"/>` : '🦁'}</div></div><div style="padding:12px 14px;"><strong style="font-size:16px;">Atlética Metralha</strong><div style="font-size:12px;color:${c.primaryColor};font-weight:700;">${esc(c.slogan || '')}</div><p style="font-size:12px;opacity:.75;margin-top:4px;">${esc(c.tagline || '')}</p><div class="store-prev-grid">${state.products.filter(p => p.published).sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0)).slice(0, 4).map(p => { const pi = priceInfo(p); return `<div><div class="sp-img" style="${p.images?.[0] ? `background-image:url('${esc(p.images[0])}')` : ''}"></div><div style="font-size:11px;font-weight:600;">${esc(p.name)}</div><div style="font-size:11px;font-weight:800;color:${c.primaryColor};">${pi.struck ? `<s style="opacity:.6;font-weight:400;">${fmtBRL(pi.base)}</s> ` : ''}${fmtBRL(pi.final)}</div></div>`; }).join('')}</div><div class="store-prev-btn" style="background:${c.primaryColor};">Ver produtos</div></div></div>`;
  return {
    html: `<div class="shop-linkbar"><span class="shop-linkbar-label">Link público</span><input class="input input-sm" readonly value="${esc(storeUrl)}" aria-label="Link público da loja"/><button class="btn btn-secondary btn-sm" id="pgCopyLink">${ICO.copy} Copiar</button><a class="btn btn-primary btn-sm" href="/?aba=loja" target="_blank" rel="noopener">Abrir loja ${ICO.ext}</a></div>
    <div class="grid-2 shop-page-grid"><div class="card"><div class="card-header"><div class="card-title">Visual da loja</div></div><form id="pgForm">
      <div class="form-group"><label class="form-label">Cor principal</label><div class="swatch-row">${sw.map(c => `<button type="button" class="swatch ${sc.primaryColor === c ? 'active' : ''}" style="background:${c};" data-color="${c}"></button>`).join('')}<input type="color" name="primaryColor" value="${esc(sc.primaryColor)}" style="width:36px;height:32px;border:none;background:none;"/></div></div>
      <div class="form-group"><label class="form-label">Slogan</label><input class="input" name="slogan" value="${esc(sc.slogan || '')}"/></div>
      <div class="form-group"><label class="form-label">Descrição da loja</label><textarea class="textarea" name="tagline" rows="3">${esc(sc.tagline || '')}</textarea></div>
      <div class="grid-2"><div class="form-group"><label class="form-label">Banner (capa)</label><input type="file" accept="image/*" class="input" id="pgBanner"/>${sc.bannerImg ? '<button type="button" class="btn btn-ghost btn-xs" id="pgBannerDel">Remover banner</button>' : ''}</div><div class="form-group"><label class="form-label">Brasão</label><input type="file" accept="image/*" class="input" id="pgLogo"/>${sc.logoImg ? '<button type="button" class="btn btn-ghost btn-xs" id="pgLogoDel">Remover brasão</button>' : ''}</div></div>
      <button class="btn btn-primary">Salvar visual</button></form>
      <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--border-subtle);"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;"><div><div class="card-title" style="font-size:14px;">Links da página Links</div><div class="text-dim" style="font-size:11.5px;">Use o endereço na bio do Instagram: eventos, viagem, loja e sócio aparecem sozinhos no topo.</div></div><div style="display:flex;gap:6px;"><button type="button" class="btn btn-secondary btn-xs" id="lkCopyBio">Copiar link da bio</button><a class="btn btn-secondary btn-xs" href="/?aba=links" target="_blank" rel="noopener">Abrir ↗</a></div></div><div id="lkList" class="stack-16">${sc.publicLinks.map(l => `<div class="product-item" data-drag-id="${l.id}" style="justify-content:space-between;"><span class="drag-handle">⋮⋮</span><div style="flex:1;min-width:0;"><strong style="font-size:13px;">${esc(l.title)}</strong><div class="text-dim" style="font-size:11.5px;overflow:hidden;text-overflow:ellipsis;">${esc(l.url)}</div></div><button class="btn btn-ghost btn-xs" data-lk-edit="${l.id}">Editar</button><button class="btn btn-ghost btn-xs" data-lk-del="${l.id}">✕</button></div>`).join('')}</div><button class="btn btn-secondary btn-sm" id="lkAdd" style="margin-top:8px;">+ Link</button></div></div>
      <div class="card" style="position:sticky;top:16px;"><div class="card-header"><div><div class="card-title">Prévia</div><div class="card-subtitle">Atualiza enquanto você edita</div></div><a class="btn btn-secondary btn-sm" href="/?aba=loja" target="_blank" style="text-decoration:none;">Abrir loja ↗</a></div><div id="pgPrev">${prev(sc)}</div>
      <div class="shop-order"><div class="card-title">Ordem da vitrine</div><p class="form-help">Arraste para reordenar. Os 4 primeiros viram destaques.</p><ol class="shop-order-list" id="pgOrder">${pubList.map((p, i) => `<li class="shop-order-item ${i < 4 ? 'is-top' : ''}" data-drag-id="${p.id}"><span class="drag-handle" aria-hidden="true">${ICO.grip}</span><span class="shop-order-thumb">${p.images?.[0] || p.img ? `<img src="${esc(p.images?.[0] || p.img)}" alt="" loading="lazy"/>` : ''}</span><span class="shop-order-name">${esc(p.name)}</span>${i < 4 ? '<span class="shop-pill on">Destaque</span>' : ''}</li>`).join('') || '<li class="text-dim">Nenhum produto publicado.</li>'}</ol></div></div></div>`,
    bind(root) {
      const f = root.querySelector('#pgForm'); const d = { ...sc };
      const upd = () => { const fd = new FormData(f); Object.assign(d, { primaryColor: fd.get('primaryColor'), slogan: fd.get('slogan'), tagline: fd.get('tagline') }); root.querySelector('#pgPrev').innerHTML = prev(d); };
      f.addEventListener('input', upd);
      root.querySelectorAll('[data-color]').forEach(b => b.addEventListener('click', () => { f.primaryColor.value = b.dataset.color; root.querySelectorAll('[data-color]').forEach(x => x.classList.toggle('active', x === b)); upd(); }));
      root.querySelector('#pgBanner').addEventListener('change', async (e) => { if (e.target.files[0]) { d.bannerImg = await compressImage(e.target.files[0], 1600, 0.8); upd(); } });
      root.querySelector('#pgLogo').addEventListener('change', async (e) => { if (e.target.files[0]) { d.logoImg = await compressImage(e.target.files[0], 400, 0.9); upd(); } });
      root.querySelector('#pgBannerDel')?.addEventListener('click', () => { d.bannerImg = ''; upd(); });
      root.querySelector('#pgLogoDel')?.addEventListener('click', () => { d.logoImg = ''; upd(); });
      f.addEventListener('submit', (e) => { e.preventDefault(); upd(); Object.assign(sc, { primaryColor: d.primaryColor, slogan: d.slogan, tagline: d.tagline, bannerImg: d.bannerImg, logoImg: d.logoImg }); if(persist()===false)return; toast('Visual da loja salvo!'); rerender(); });
      root.querySelector('#lkCopyBio')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(location.origin + '/?aba=links'); ctx.toast('Link da bio copiado: ' + location.host + '/?aba=links'); } catch { ctx.toast(location.origin + '/?aba=links'); } });
      root.querySelector('#pgCopyLink').addEventListener('click', () => copyText(storeUrl, toast));
      bindDragSort(root.querySelector('#pgOrder'), (ids) => { const before = state.products.map(p => [p, p.sortOrder, p.featured]); applyOrder(state, ids); if (persist() === false) { before.forEach(([p, so, f]) => { p.sortOrder = so; p.featured = f; }); return; } toast('Ordem da vitrine salva.'); rerender(); });
      bindDragSort(root.querySelector('#lkList'), (ids) => { sc.publicLinks.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); if(persist()===false)return; });
      const lk = (l) => ctx.openModal(l ? 'Editar link' : 'Novo link', `<form id="lkF"><div class="form-group"><label class="form-label">Título</label><input class="input" name="title" required value="${esc(l?.title || '')}"/></div><div class="form-group"><label class="form-label">URL</label><input class="input" name="url" type="url" required value="${esc(l?.url || '')}"/></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (m) => m.querySelector('#lkF').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); if (l) { l.title = fd.get('title'); l.url = fd.get('url'); } else sc.publicLinks.push({ id: uid('l'), title: fd.get('title'), url: fd.get('url') }); if(persist()===false)return; ctx.closeModal(); rerender(); }));
      root.querySelector('#lkAdd').addEventListener('click', () => lk(null));
      root.querySelectorAll('[data-lk-edit]').forEach(b => b.addEventListener('click', () => lk(sc.publicLinks.find(l => l.id === b.dataset.lkEdit))));
      root.querySelectorAll('[data-lk-del]').forEach(b => b.addEventListener('click', () => { sc.publicLinks = sc.publicLinks.filter(l => l.id !== b.dataset.lkDel); if(persist()===false)return; rerender(); }));
    }
  };
}

/* ---------------- Configurações ---------------- */
function viewConfig(ctx) {
  const { state, persist, toast, rerender } = ctx;
  const sc = state.storeConfig;
  return {
    html: `<form id="cfForm" class="shop-config">
    <section class="card shop-cfg"><div class="shop-cfg-row"><div><div class="card-title">Loja no ar</div><p class="form-help">${sc.isOnline !== false ? 'A loja está aceitando pedidos.' : 'Pausada: o site mostra um aviso e não aceita pedidos.'}</p></div><label class="switch" title="Loja no ar"><input type="checkbox" id="cfOnline" ${sc.isOnline !== false ? 'checked' : ''}/><span class="switch-track"></span></label></div></section>
    <section class="card shop-cfg"><div class="card-title">Identidade do vendedor</div><p class="form-help">Exigida pelo Código de Defesa do Consumidor. Aparece no rodapé e no comprovante.</p>
      <div class="form-group"><label class="form-label">Razão social</label><input class="input" name="sellerName" value="${esc(sc.sellerName || '')}"/></div>
      <div class="form-group"><label class="form-label">CNPJ</label><input class="input" name="cnpj" value="${esc(sc.cnpj || '')}"/></div>
      <div class="form-group"><label class="form-label">E-mail</label><input class="input" type="email" name="sellerEmail" value="${esc(sc.sellerEmail || '')}"/></div>
      <div class="form-group"><label class="form-label">WhatsApp de atendimento</label><input class="input" name="sellerPhone" value="${esc(sc.sellerPhone || '')}"/></div></section>
    <section class="card shop-cfg"><div class="card-title">Link público</div><div class="form-group"><label class="form-label">Endereço da loja</label><input class="input" name="slug" value="${esc(sc.slug)}"/><p class="form-help">${esc(location.origin)}/?aba=loja</p></div></section>
    <section class="card shop-cfg"><div class="card-title">Retirada</div><div class="form-group"><label class="form-label">Instruções de retirada</label><textarea class="textarea" name="pickupInstructions" rows="3">${esc(sc.pickupInstructions || '')}</textarea><p class="form-help">Aparecem no checkout e no comprovante.</p></div></section>
    <section class="card shop-cfg"><div class="card-title">Pagamento</div>
      <div class="form-group"><label class="form-label">Conta que recebe as vendas</label><select class="select" name="receivingAccountId">${state.accounts.map(a => `<option value="${a.id}" ${a.id === sc.receivingAccountId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div>
      <div class="form-group"><label class="form-label">Parcelamento máximo no cartão</label><select class="select" name="maxInstallments">${[1, 2, 3, 4, 6, 10, 12].map(n => `<option ${+sc.maxInstallments === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      ${toggleRow('autoPix', 'Pix automático (Mercado Pago, simulado)', 'Ligado, o pedido entra aprovado. Desligado, o comprador manda comprovante e você confere.', sc.autoPix)}
      ${toggleRow('acceptCard', 'Aceitar cartão de crédito', 'Desligado, o checkout oferece só Pix.', sc.acceptCard)}</section>
    <div class="shop-cfg-save"><button class="btn btn-primary">Salvar configurações</button></div></form>`,

    bind(root) {
      root.querySelector('#cfOnline').addEventListener('change', (e) => { sc.isOnline = e.target.checked; if(persist()===false)return; toast(e.target.checked ? 'Loja no ar!' : 'Loja pausada.'); rerender(); });
      root.querySelector('#cfForm').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); Object.assign(sc, { sellerName: fd.get('sellerName'), cnpj: fd.get('cnpj'), sellerEmail: fd.get('sellerEmail'), sellerPhone: fd.get('sellerPhone'), slug: fd.get('slug'), pickupInstructions: fd.get('pickupInstructions'), receivingAccountId: fd.get('receivingAccountId'), maxInstallments: +fd.get('maxInstallments'), autoPix: !!fd.get('autoPix'), acceptCard: !!fd.get('acceptCard') }); if(persist()===false)return; toast('Configurações salvas!'); });
    }
  };
}
