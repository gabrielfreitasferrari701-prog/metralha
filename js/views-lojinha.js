import {renderEstoque} from './views-estoque.js';
/* Lojinha: produtos (até 6 fotos, desconto de sócio, estoque por opção, promoção agendada, kits, ordem), pedidos com painel,
   retirada parcial ou por terceiro, PDV, cupons, formulários (construtor), prévia da página e configurações. */
import { fmtBRL, esc, renderQrSvg } from './store.js';
import { uid, todayIso, fmtDate, kpi, badge, statusBadge, toggleRow, emptyState, filterChips, waLink, downloadCsvRows, downloadText, printDocument, pct, compressImage, readFileAsDataUrl, confirmDialog, openDrawer, closeDrawer, discountInput, bindSegs, readDiscount, discountLabel, imageGrid, bindImageGrid, bindDragSort, copyText, toInputDateTime, sum, money, openProofModal } from './ui.js';
import { priceInfo, promoActive, optionList, stockOf, totalStock, buildShopOrder, commitShopOrder, pickupStatus, stockRows, stockMin, lowStock, unitCost, hasVariantStock, stockLog, reservedQty, pendingDemand, isCommitted, changeStock, FIELD_TYPES, hasOptions, formFieldsHtml, readFormAnswers, formOpen } from './shop-core.js';
import { proofBoxHtml, bindProof, installmentsHtml, bindInstallments, paidSoFar, recordSalePayment } from './sales-extras.js';
import { viewPdvLojinha } from './views-pdv.js';

let prodFilter = 'Todos', prodSearch = '';
let ordFilter = 'Todos', ordSearch = '';
let pickFilter = 'Pendente', pickSearch = '', pickMode = 'lista';
let pdvCart = []; let pdvSearch = ''; let pdvSocio = false;

const TABS = [['produtos', 'Produtos'], ['estoque','Estoque'], ['pedidos', 'Pedidos'], ['retirada', 'Retirada'], ['pdv', 'Ponto de venda'], ['cupons', 'Cupons'], ['formularios', 'Formulários'], ['pagina', 'Prévia da página'], ['config', 'Configurações']];

export function renderLojinha(ctx) {
  const { state, navigate } = ctx;
  const subtab = ctx.subtab || 'produtos';
  const views = { produtos: viewProducts, estoque: renderEstoque, pedidos: viewOrders, retirada: viewPickup, pdv: viewPdvLojinha, cupons: viewCoupons, formularios: viewForms, pagina: viewPage, config: viewConfig };
  const v = (views[subtab] || viewProducts)(ctx);
  const pend = state.orders.filter(o => o.status === 'Pendente').length;
  const toPick = state.orders.filter(o => o.status === 'Aprovado' && pickupStatus(o) !== 'Concluído').length;
  return {
    html: `<div class="page-hero"><div><h1>Lojinha da Metralha</h1><p>${state.products.length} produtos • ${state.storeConfig.isOnline !== false ? 'loja no ar' : 'loja pausada'} • ${pend} pedido(s) para conferir</p></div><div class="hero-actions"><a class="btn btn-white" href="/?aba=loja" target="_blank" rel="noopener" style="text-decoration:none;">Ver loja pública ↗</a></div></div>
    <div class="subtabs" style="overflow-x:auto;">${TABS.map(([id, l]) => `<button class="subtab-btn ${subtab === id ? 'active' : ''}" data-subtab="${id}">${l}${id === 'pedidos' && pend ? ` (${pend})` : ''}${id === 'retirada' && toPick ? ` (${toPick})` : ''}</button>`).join('')}</div>${v.html}`,
    bind(root) { root.querySelectorAll('[data-subtab]').forEach(b => b.addEventListener('click', () => navigate('lojinha', b.dataset.subtab))); root.querySelector('#shopGoPdv')?.addEventListener('click', () => navigate('pdv', 'lojinha')); v.bind?.(root); }
  };
}

/* ---------------- Produtos ---------------- */
function prodCard(p, sold = p.sold || 0) {
  const pi = priceInfo(p); const st = totalStock(p); const opts = optionList(p);
  return `<div class="prod-row" data-drag-id="${p.id}"><span class="drag-handle" title="Arraste para reordenar">⋮⋮</span>
    <div class="product-thumb" style="overflow:hidden;padding:0;">${p.images?.[0] ? `<img src="${esc(p.images[0])}" alt="" style="width:100%;height:100%;object-fit:cover;" loading="lazy"/>` : p.emoji || '📦'}</div>
    <div style="flex:1;min-width:0;"><div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;"><strong>${esc(p.name)}</strong>${p.isKit ? badge('Kit', 'accent') : ''}${promoActive(p) ? badge(`Promo ${discountLabel(p.promo)}`, 'warning') : p.promo?.active ? badge('Promo agendada', 'neutral') : ''}${p.featured ? badge('Destaque', 'accent') : ''}${st !== Infinity && st === 0 ? badge('Esgotado', 'danger') : lowStock(p)?badge('Estoque baixo','warning'):''}</div>
      <div style="display:flex;gap:10px;font-size:12.5px;flex-wrap:wrap;margin-top:2px;">${pi.struck ? `<span class="strike">${fmtBRL(pi.base)}</span>` : ''}<strong class="text-accent tabular">${fmtBRL(pi.final)}</strong>${pi.socio !== null ? `<span class="text-success">sócio ${fmtBRL(pi.socio)}</span>` : ''}<span class="text-dim">${esc(p.category)}${p.collection?' · '+esc(p.collection):''}${p.sku?' · SKU '+esc(p.sku):''} • ${(p.images || []).length} foto(s) • ${sold} vendido${sold === 1 ? '' : 's'}</span></div>
      <div class="size-chips">${st === Infinity ? '<span class="size-chip">Sob encomenda (sem controle de estoque)</span>' : opts.map(o => { const q = stockOf(p, o); return `<span class="size-chip ${q === 0 ? 'zero' : q <= stockMin(p) ? 'low' : ''}">${esc(o)}: <strong>${q}</strong></span>`; }).join('')}</div></div>
    <div style="display:flex;flex-direction:column;gap:6px;align-items:flex-end;">${`<label class="switch" title="Publicado na loja"><input type="checkbox" data-pub="${p.id}" ${p.published ? 'checked' : ''}/><span class="switch-track"></span></label>`}<div class="pill-btns">
      <button class="btn btn-secondary btn-xs" data-edit-prod="${p.id}">Editar</button>
      <details class="act-menu" name="product-actions">
        <summary class="btn btn-ghost btn-xs" title="Mais ações" aria-label="Mais ações de ${esc(p.name)}">⋯</summary>
        <div class="act-menu-pop">
          <button class="btn btn-ghost btn-xs" data-link-prod="${p.id}">🔗 Copiar link</button>
          <button class="btn btn-ghost btn-xs" data-dup-prod="${p.id}">⧉ Duplicar</button>
          <button class="btn btn-danger btn-xs" data-del-prod="${p.id}">🗑️ Apagar</button>
        </div>
      </details></div></div></div>`;
}
function viewProducts(ctx) {
  const { state, persist, toast, rerender } = ctx;
  const prods = state.products.slice().sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const cats = [...new Set(prods.map(p => p.category))];
  let list = prods.filter(p => prodFilter === 'Todos' || (prodFilter === 'Publicados' ? p.published : prodFilter === 'Ocultos' ? !p.published : prodFilter === 'Esgotados' ? totalStock(p) === 0 : prodFilter==='Estoque baixo'?lowStock(p):prodFilter==='Sob encomenda'?p.stockControl===false: prodFilter === 'Em promoção' ? promoActive(p) : p.category === prodFilter));
  if (prodSearch) list = list.filter(p => [p.name,p.sku,p.collection,p.category].join(' ').toLowerCase().includes(prodSearch.toLowerCase()));
  const low = prods.filter(lowStock).length;
  /* Vendas reais: pedidos aprovados (loja e PDV) por produto. */
  const soldBy = {}; let soldRev = 0;
  for (const o of state.orders || []) { if (o.status !== 'Aprovado') continue; soldRev += Number(o.total || 0); for (const li of o.lineItems || []) { const id = li.productId || (prods.find(x => x.name === String(li.name).replace(/\s*\([^)]*\)\s*$/, '')) || {}).id; if (id) soldBy[id] = (soldBy[id] || 0) + Number(li.qty || 0); } }
  const soldOf = (p) => (soldBy[p.id] || 0);
  const top = prods.map(p => ({ p, n: soldOf(p) })).filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 5);
  const topMax = top[0]?.n || 1;
  return {
    html: `<div class="grid-4" style="margin-bottom:18px;">${kpi('Produtos publicados', prods.filter(p => p.published).length, `de ${prods.length}`)}${kpi('Em promoção', prods.filter(p => promoActive(p)).length, prods.some(p => promoActive(p)) ? 'com preço riscado na loja' : 'use “Promoção em massa”')}${kpi('Estoque baixo ou zerado', low, 'limite por variante', low ? 'warning' : '')}${kpi('Unidades vendidas', sum(prods, soldOf), `${fmtBRL(soldRev)} em pedidos aprovados`)}</div>
    ${top.length ? `<div class="card" style="margin-bottom:18px;"><div class="card-header"><div><div class="card-title">🏆 Mais vendidos</div><div class="card-subtitle">Pedidos aprovados da loja e do PDV</div></div></div><div class="top-sellers">${top.map((x, i) => `<div class="top-seller"><span class="top-rank">${i + 1}</span>${(x.p.images || [])[0] || x.p.img ? `<img src="${esc((x.p.images || [])[0] || x.p.img)}" alt=""/>` : '<span class="top-ph">🛍️</span>'}<div style="flex:1;min-width:0;"><div style="display:flex;justify-content:space-between;gap:8px;"><strong style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(x.p.name)}</strong><span class="tabular" style="flex:none;">${x.n} un.</span></div><div class="progress-bar"><div class="progress-fill" style="width:${Math.round(x.n / topMax * 100)}%"></div></div></div></div>`).join('')}</div></div>` : ''}
    <div class="card"><div class="card-header"><div><div class="card-title">Catálogo</div><div class="card-subtitle">Arraste para mudar a ordem em que aparecem na loja</div></div><div style="display:flex;gap:6px;flex-wrap:wrap;"><input class="input" id="pQ" placeholder="Buscar produto" value="${esc(prodSearch)}" style="width:180px;"/><button class="btn btn-secondary btn-sm" id="pBulkPromo">Promoção em massa</button><button class="btn btn-secondary btn-sm" id="pNewKit">+ Kit</button><button class="btn btn-primary btn-sm" id="pNew">+ Produto</button></div></div>
    <div style="display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px">
      <select class="select" aria-label="Filtrar produtos" id="catalogFilter" style="width:auto;max-width:100%">
        ${['Todos', 'Publicados', 'Ocultos', 'Em promoção', 'Esgotados', 'Estoque baixo','Sob encomenda', ...cats].map(label =>
          `<option value="${esc(label)}" ${prodFilter === label ? 'selected' : ''}>Filtro: ${esc(label)}</option>`).join('')}
      </select>
      <span class="text-muted">${list.length} produto(s) exibido(s)</span>
    </div>
    <div class="stack-16" id="prodList">${list.map(p => prodCard(p, soldOf(p))).join('') || emptyState('🛍️', 'Nenhum produto', 'Ajuste o filtro ou crie um produto.')}</div></div>`,
    bind(root) {
      root.querySelector('#catalogFilter').addEventListener('change', event => {
        prodFilter = event.target.value;
        rerender();
      });
      const q = root.querySelector('#pQ'); q.addEventListener('change', () => { prodSearch = q.value; rerender(); });
      if (prodFilter === 'Todos' && !prodSearch) bindDragSort(root.querySelector('#prodList'), (ids) => { ids.forEach((id, i) => { const p = state.products.find(x => x.id === id); if (p) p.sortOrder = i; }); persist(); toast('Ordem salva.'); });
      root.querySelectorAll('[data-pub]').forEach(c => c.addEventListener('change', () => { const p = state.products.find(x => x.id === c.dataset.pub); p.published = c.checked; persist(); toast(`${p.name}: ${p.published ? 'publicado' : 'oculto'}`); }));
      root.querySelector('#pNew').addEventListener('click', () => openProductModal(ctx, null, false));
      root.querySelector('#pNewKit').addEventListener('click', () => openProductModal(ctx, null, true));
      root.querySelectorAll('[data-edit-prod]').forEach(b => b.addEventListener('click', () => { const p = state.products.find(x => x.id === b.dataset.editProd); openProductModal(ctx, p, p.isKit); }));
      root.querySelectorAll('[data-link-prod]').forEach(b => b.addEventListener('click', () => copyText(`${location.origin}/?produto=${b.dataset.linkProd}`, toast)));
      root.querySelectorAll('[data-dup-prod]').forEach(b => b.addEventListener('click', () => { const src = state.products.find(x => x.id === b.dataset.dupProd); const c = JSON.parse(JSON.stringify(src)); c.id = uid('p'); c.name += ' (cópia)'; c.published = false; c.sold = 0; c.sku='';if(c.variants)c.variants.forEach(v=>{v.qty=0;v.sku='';});c.stockByOption=Object.fromEntries(optionList(c).map(o=>[o,0]));c.stock=0;c.sortOrder = -1; state.products.unshift(c); persist(); toast('Produto duplicado como oculto.'); rerender(); }));
      root.querySelectorAll('[data-del-prod]').forEach(b => b.addEventListener('click', () => { const p = state.products.find(x => x.id === b.dataset.delProd); if(state.orders.some(o=>(o.lineItems||[]).some(li=>li.productId===p.id))||state.products.some(x=>(x.kitItems||[]).some(k=>k.productId===p.id))||(state.purchaseOrders||[]).some(po=>po.items.some(i=>i.productId===p.id))){toast('Produto com histórico: oculte em vez de apagar.');return;} confirmDialog(ctx.openModal, ctx.closeModal, 'Apagar produto', `Apagar "${p.name}"? Pedidos antigos continuam com o nome do produto.`, () => { state.products = state.products.filter(x => x !== p); persist(); toast('Produto apagado.'); rerender(); }, 'Apagar'); }));
      root.querySelector('#pBulkPromo').addEventListener('click', () => ctx.openModal('Promoção em massa', `<form id="bpForm"><div class="form-group"><label class="form-label">Aplicar em</label><select class="select" name="cat"><option value="">Todos os produtos publicados</option>${cats.map(c => `<option>${esc(c)}</option>`).join('')}</select></div>${discountInput('promo', { type: 'pct', value: 15 }, 'Desconto da promoção', 'O preço antigo aparece riscado na loja.')}<div class="grid-2"><div class="form-group"><label class="form-label">Começa</label><input class="input" type="datetime-local" name="startAt"/></div><div class="form-group"><label class="form-label">Termina</label><input class="input" type="datetime-local" name="endAt"/></div></div><div class="modal-footer"><button type="button" class="btn btn-secondary" id="bpOff">Encerrar promoções</button><button class="btn btn-primary">Aplicar</button></div></form>`, (m) => {
        bindSegs(m); const f = m.querySelector('#bpForm');
        const target = () => state.products.filter(p => p.published && (!f.cat.value || p.category === f.cat.value));
        m.querySelector('#bpOff').addEventListener('click', () => { target().forEach(p => { p.promo.active = false; }); persist(); ctx.closeModal(); toast('Promoções encerradas.'); rerender(); });
        f.addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(f); const d = readDiscount(fd, 'promo'); const t = target(); if(fd.get('startAt')&&fd.get('endAt')&&fd.get('startAt')>fd.get('endAt')){toast('A data final deve ser posterior à inicial.');return;} t.forEach(p => { p.promo = { active: true, ...d, startAt: fd.get('startAt'), endAt: fd.get('endAt') }; }); persist(); ctx.closeModal(); toast(`Promoção aplicada em ${t.length} produto(s).`); rerender(); });
      }));
    }
  };
}

export function openProductModal(ctx, p, isKit) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  const d = { images: [...(p?.images || [])], options: [...optionList(p || {})], stock: { ...(p?.stockByOption || {}) }, kitItems: [...(p?.kitItems || [])] };
  const cats = [...new Set(state.products.map(x => x.category))];
  const draw = (m) => {
    const f = m.querySelector('#prodForm');
    const keep = f ? Object.fromEntries(new FormData(f).entries()) : null;
    if (f) { d.stock = Object.fromEntries(d.options.map(o => [o, +(f.querySelector(`[name="st_${CSS.escape(o)}"]`)?.value ?? d.stock[o] ?? 0)])); }
    m.querySelector('#prodBody').innerHTML = formHtml(keep);
    bindAll(m);
  };
  const formHtml = (keep) => {
    const v = (k, def) => esc(keep?.[k] ?? def ?? '');
    const promo = p?.promo || { active: false, type: 'pct', value: 10, startAt: '', endAt: '' };
    return `<form id="prodForm">
      <label class="form-label">Fotos (até 6; a primeira é a capa)</label>${imageGrid(d.images, 6)}
      <div class="form-group" style="margin-top:6px;"><input class="input" id="imgUrl" placeholder="…ou cole o link de uma imagem e tecle Enter"/></div>
      <div class="grid-2"><div class="form-group"><label class="form-label">Nome *</label><input class="input" name="name" required value="${v('name', p?.name)}"/></div><div class="form-group"><label class="form-label">Categoria</label><input class="input" name="category" list="catList" value="${v('category', p?.category || (isKit ? 'Kit' : ''))}"/><datalist id="catList">${cats.map(c => `<option>${esc(c)}</option>`).join('')}</datalist></div></div>
      <div class="grid-2"><div class="form-group"><label class="form-label">SKU do produto</label><input class="input" name="sku" maxlength="80" value="${v('sku',p?.sku)}"/></div><div class="form-group"><label class="form-label">Coleção</label><input class="input" name="collection" value="${v('collection',p?.collection)}" placeholder="Ex.: Summer 2027"/></div><div class="form-group"><label class="form-label">Custo de produção por unidade (R$)</label><input class="input" name="unitCost" type="number" min="0" step=".01" value="${v('unitCost',p?.unitCost)}" placeholder="Não cadastrado"/></div><div class="form-group"><label class="form-label">Alerta de estoque por variante (un.)</label><input class="input" type="number" min="0" step="1" name="minStock" value="${v('minStock',p?.minStock??3)}" required/></div></div>
      <div class="form-group"><label class="form-label">Fornecedor</label><select class="select" name="supplierId"><option value="">Sem fornecedor</option>${(state.suppliers||[]).map(s=>`<option value="${esc(s.id)}" ${(keep?.supplierId??p?.supplierId)===s.id?'selected':''}>${esc(s.name)}</option>`).join('')}</select></div>
      ${isKit?'<p class="text-muted">Kits têm estoque de conjuntos montados, independente do estoque dos componentes.</p>':''}
      ${p&&hasVariantStock(p)?'<p class="text-warning">Este produto tem variantes. Modifique estoque, fotos e SKU de cada combinação na aba Estoque; tamanhos e cores não podem ser alterados neste formulário.</p>':''}
      <div class="form-group"><label class="form-label">Descrição</label><textarea class="textarea" name="description" rows="3">${v('description', p?.description)}</textarea></div>
      <div class="grid-2"><div class="form-group"><label class="form-label">Preço (R$) *</label><input class="input" type="number" step="0.01" min="0" name="price" required value="${v('price', p?.price)}"/></div><div class="form-group"><label class="form-label">Limite por pedido (0 = sem)</label><input class="input" type="number" min="0" name="limitPerOrder" value="${v('limitPerOrder', p?.limitPerOrder || 0)}"/></div></div>
      ${discountInput('socio', p?.socioDiscount || { type: 'pct', value: 0 })}
      ${isKit ? `<label class="form-label">Itens do kit</label><div id="kitBox">${d.kitItems.map((k, i) => `<div class="holder-row"><select class="select" data-kit-p="${i}">${state.products.filter(x => !x.isKit).map(x => `<option value="${x.id}" ${x.id === k.productId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select><input class="input" type="number" min="1" data-kit-q="${i}" value="${k.qty}" style="width:80px;"/><button type="button" class="icon-btn" data-kit-del="${i}">✕</button></div>`).join('')}</div><button type="button" class="btn btn-ghost btn-xs" id="kitAdd">+ Item no kit</button>` : ''}
      <div class="form-group" style="margin-top:12px;"><div style="display:flex;justify-content:space-between;align-items:center;"><label class="form-label">Tamanhos / opções e estoque</label>${toggle2('stockControl', (keep ? keep.stockControl === 'on' : p ? p.stockControl !== false : true), 'Controlar estoque')}</div>
        <div class="opt-stock">${d.options.map(o => `<div class="opt-chip"><span>${esc(o)}</span><input class="input" type="number" min="0" name="st_${esc(o)}" value="${d.stock[o] ?? 0}" ${p&&hasVariantStock(p)?'readonly':''}/><button type="button" data-opt-del="${esc(o)}" ${p&&hasVariantStock(p)?'disabled':''}>✕</button></div>`).join('')}</div>
        <div style="display:flex;gap:6px;margin-top:6px;"><input class="input" id="optNew" placeholder="Nova opção (ex.: GG, 500ml)" style="max-width:220px;"/><button type="button" class="btn btn-ghost btn-xs" id="optAdd" ${p&&hasVariantStock(p)?'disabled':''}>+ Adicionar</button><button type="button" class="btn btn-ghost btn-xs" id="optSizes" ${p&&hasVariantStock(p)?'disabled':''}>PP–GG</button></div></div>
      <div class="form-group"><label class="form-label">Cores (separe por vírgula)</label><input class="input" name="colors" value="${v('colors', (p?.colors || []).join(', '))}" ${p&&hasVariantStock(p)?'readonly':''}/></div>
      <div class="card" style="background:var(--bg-elevated);padding:12px;margin:12px 0;"><div style="display:flex;justify-content:space-between;align-items:center;"><strong>Promoção</strong>${toggle2('promoActive', keep ? keep.promoActive === 'on' : promo.active, 'Ativa')}</div>${discountInput('promo', promo, 'Desconto', 'O preço cheio aparece riscado. Sem datas, vale até você desligar.')}<div class="grid-2"><div class="form-group"><label class="form-label">Começa</label><input class="input" type="datetime-local" name="promoStart" value="${v('promoStart', toInputDateTime(promo.startAt))}"/></div><div class="form-group"><label class="form-label">Termina</label><input class="input" type="datetime-local" name="promoEnd" value="${v('promoEnd', toInputDateTime(promo.endAt))}"/></div></div></div>
      ${toggleRow('published', 'Publicado na loja', '', keep ? keep.published === 'on' : p ? p.published : true)}
      ${toggleRow('featured', 'Destaque na página inicial', '', keep ? keep.featured === 'on' : !!p?.featured)}
      <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">${p ? 'Salvar' : 'Criar produto'}</button></div></form>`;
  };
  const bindAll = (m) => {
    m.querySelector('#prodForm [data-close-modal]')?.addEventListener('click', closeModal);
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
      const data = { sku:String(fd.get('sku')||'').trim(),collection:String(fd.get('collection')||'').trim(),supplierId:fd.get('supplierId')||'',unitCost:fd.get('unitCost')===''?null:Number(fd.get('unitCost')),minStock:Math.max(0,Number(fd.get('minStock'))||0), name: fd.get('name').trim(), category: fd.get('category') || 'Geral', description: fd.get('description'), price: money(fd.get('price')), limitPerOrder: +fd.get('limitPerOrder') || 0, socioDiscount: readDiscount(fd, 'socio'), images: d.images, img: d.images[0] || '', options: d.options, stockByOption, stockControl: !!fd.get('stockControl'), colors: String(fd.get('colors') || '').split(',').map(x => x.trim()).filter(Boolean), promo: { active: !!fd.get('promoActive'), ...readDiscount(fd, 'promo'), startAt: fd.get('promoStart'), endAt: fd.get('promoEnd') }, published: !!fd.get('published'), featured: !!fd.get('featured'), isKit, kitItems };
      if(!data.name||data.unitCost!==null&&(!Number.isFinite(data.unitCost)||data.unitCost<0)||!Number.isInteger(data.minStock)||Object.values(stockByOption).some(v=>!Number.isInteger(v))){toast('Revise nome, custo e quantidades inteiras.');return;}
      if(data.sku&&state.products.some(x=>x.id!==p?.id&&(String(x.sku||'').toLowerCase()===data.sku.toLowerCase()||(x.variants||[]).some(v=>String(v.sku||'').toLowerCase()===data.sku.toLowerCase())))){toast('SKU já utilizado.');return;}
      if(data.promo.startAt&&data.promo.endAt&&data.promo.startAt>data.promo.endAt){toast('Revise as datas da promoção.');return;}
      if(p&&(state.orders||[]).some(o=>['Aprovado','Pendente'].includes(o.status)&&(o.lineItems||[]).some(li=>li.productId===p.id&&(!data.options.includes(li.option)||li.color&&data.colors.length&&!data.colors.includes(li.color))))){toast('Há pedidos vinculados a opções/cores removidas. Preserve as variantes existentes.');return;}
      if(p&&p.stockControl!==data.stockControl&&reservedQty(state,p)>0){toast('Há reservas: mantenha o controle de estoque até concluir as retiradas.');return;}
      const original=p?Object.fromEntries(optionList(p).map(o=>[o,stockOf(p,o)])):{};
      data.socioPrice = priceInfo({ ...data, promo: null }, true).final; data.stock = data.stockControl ? sum(Object.values(stockByOption)) : 0;
      let saved=p;if(p)Object.assign(p,data);else {saved={id:uid('p'),emoji:isKit?'🎁':'🦁',sold:0,sortOrder:-1,...data};state.products.unshift(saved);}
      if(saved.stockControl&&!hasVariantStock(saved))for(const o of new Set([...Object.keys(original),...data.options])){const before=Number.isFinite(original[o])?original[o]:0,after=Number(stockByOption[o]||0);if(before!==after)stockLog(state,saved,{option:o,delta:after-before,type:'Cadastro / ajuste',reason:'Edição de produto',before,after});}
      persist(); closeModal(); toast(p ? 'Produto salvo!' : 'Produto criado!'); rerender();
    });
  };
  openModal(p ? `Editar ${esc(p.name)}` : isKit ? 'Novo kit' : 'Novo produto', '<div id="prodBody"></div>', (m) => { m.querySelector('#prodBody').innerHTML = formHtml(null); bindAll(m); }, true);
}
const toggle2 = (name, on, label) => `<label style="display:flex;gap:8px;align-items:center;font-size:12.5px;">${label}<span class="switch"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}/><span class="switch-track"></span></span></label>`;

/* ---------------- Pedidos ---------------- */
function viewOrders(ctx) {
  const { state, rerender, toast } = ctx;
  const all = state.orders.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  let list = all.filter(o => ordFilter === 'Todos' || o.status === ordFilter || o.channel === ordFilter);
  if (ordSearch) { const q = ordSearch.toLowerCase(); list = list.filter(o => o.buyer.toLowerCase().includes(q) || String(o.code).toLowerCase().includes(q) || o.items.toLowerCase().includes(q)); }
  const ok = all.filter(o => o.status === 'Aprovado');
  return {
    html: `<div class="grid-4" style="margin-bottom:18px;">${kpi('Faturamento aprovado', fmtBRL(sum(ok, o => o.total)), '', 'success')}${kpi('Pedidos aprovados', ok.length)}${kpi('Para conferir', all.filter(o => o.status === 'Pendente').length, 'comprovante ou pagamento', 'warning')}${kpi('Ticket médio', fmtBRL(ok.length ? sum(ok, o => o.total) / ok.length : 0))}</div>
    <div class="card"><div class="card-header"><div><div class="card-title">Pedidos da lojinha</div><div class="card-subtitle">Clique para ver detalhes, comprovante e ações</div></div><div style="display:flex;gap:6px;flex-wrap:wrap;"><input class="input" id="oQ" placeholder="Nome, código ou produto" value="${esc(ordSearch)}" style="width:200px;"/><button class="btn btn-secondary btn-sm" id="oExport">Exportar</button></div></div>
    ${filterChips(['Todos', 'Pendente', 'Aprovado', 'Rejeitado', 'Estornado', 'Online', 'PDV'].map(id => ({ id, label: id, count: id === 'Todos' ? all.length : all.filter(o => o.status === id || o.channel === id).length })), ordFilter)}
    ${list.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Comprador</th><th>Itens</th><th>Canal</th><th>Pagamento</th><th>Total</th><th>Status</th><th>Retirada</th></tr></thead><tbody>${list.map(o => `<tr data-open-ord="${o.id}" style="cursor:pointer;"><td><strong>${esc(o.buyer)}</strong><div class="text-dim" style="font-size:11.5px;">#${esc(o.code)} • ${fmtDate(o.createdAt, true)}</div></td><td style="max-width:280px;font-size:12.5px;">${esc(o.items)}</td><td>${esc(o.channel || 'Online')}</td><td>${esc(o.payment)}${o.proof ? ' 📎' : ''}</td><td class="tabular"><strong>${fmtBRL(o.total)}</strong>${o.coupon ? `<div class="text-dim" style="font-size:11px;">${esc(o.coupon)}</div>` : ''}</td><td>${statusBadge(o.status)}</td><td>${o.status === 'Aprovado' ? statusBadge(pickupStatus(o)) : '—'}</td></tr>`).join('')}</tbody></table></div>` : emptyState('🧾', 'Nenhum pedido', 'Os pedidos do site e do PDV aparecem aqui.')}</div>`,
    bind(root) {
      root.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => { ordFilter = b.dataset.filter; rerender(); }));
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
  const prod = {}; approved.forEach(o => (o.lineItems || []).forEach(li => { const k = li.name; prod[k] = (prod[k] || 0) + li.qty; }));
  const build = () => {
    if (mode === 'geral') return { title: 'Pedidos — Lojinha Metralha', header: ['Código', 'Data', 'Comprador', 'WhatsApp', 'Itens', 'Canal', 'Pagamento', 'Cupom', 'Total', 'Status', 'Retirada'], rows: list.map(o => [o.code, fmtDate(o.createdAt, true), o.buyer, o.whatsapp, o.items, o.channel, o.payment, o.coupon || '', o.total.toFixed(2), o.status, o.status === 'Aprovado' ? pickupStatus(o) : '']), text: `PEDIDOS — LOJINHA METRALHA\n${new Date().toLocaleString('pt-BR')}\n\n` + list.map(o => `#${o.code} • ${o.buyer} • ${o.whatsapp || ''}\n${o.items}\n${fmtBRL(o.total)} • ${o.payment} • ${o.status}\n`).join('\n') };
    return { title: 'Produção — Lojinha Metralha', header: ['Produto / opção', 'Quantidade'], rows: Object.entries(prod).sort().map(([k, v]) => [k, v]), text: `PEDIDO DE PRODUÇÃO — METRALHA\n(somente pedidos aprovados)\n\n` + Object.entries(prod).sort().map(([k, v]) => `• ${k}: ${v} un`).join('\n') + `\n\nTotal de peças: ${sum(Object.values(prod))}` };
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
  const html = `<div class="drawer-head"><div><div class="text-dim" style="font-size:12px;">Pedido #${esc(o.code)} • ${fmtDate(o.createdAt, true)}</div><h2 style="font-family:var(--font-display);font-size:20px;">${esc(buyerName)}</h2><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;">${statusBadge(o.status)} ${instBadge} ${o.status === 'Aprovado' ? statusBadge(pickupStatus(o)) : ''}</div></div><button class="icon-btn" data-close-drawer>✕</button></div>
    <div class="drawer-section"><h4>Comprador</h4><dl class="kv"><dt>Canal</dt><dd>${esc(o.channel || 'Online')}${o.sellerName ? ` • ${esc(o.sellerName)}` : ''}</dd><dt>Pagamento</dt><dd>${esc(o.payment)}</dd><dt>WhatsApp</dt><dd>${waNum && waNum !== '—' ? `<a class="text-accent" target="_blank" href="${waLink(waNum, `Oi ${buyerName.split(' ')[0]}! Sobre seu pedido #${o.code} da Lojinha Metralha:`)}">${esc(waNum)}</a>` : '—'}</dd><dt>E-mail</dt><dd>${esc(o.email || '—')}</dd><dt>CPF</dt><dd>${esc(o.cpf || '—')}</dd><dt>Sócio</dt><dd>${o.isSocio ? 'Sim' : 'Não'}</dd>${o.reason ? `<dt>Motivo</dt><dd class="text-danger">${esc(o.reason)}</dd>` : ''}</dl></div>
    <div class="drawer-section"><h4>Itens e valores</h4>${(o.lineItems || []).map(li => `<div style="display:flex;justify-content:space-between;font-size:13px;"><span>${li.qty}x ${esc(li.name)}</span><span class="tabular">${fmtBRL((li.unit || 0) * li.qty)}</span></div>`).join('')}${o.discount ? `<div style="display:flex;justify-content:space-between;font-size:13px;" class="text-success"><span>Cupom ${esc(o.coupon)}</span><span>− ${fmtBRL(o.discount)}</span></div>` : ''}<div style="display:flex;justify-content:space-between;font-weight:800;margin-top:6px;"><span>Total</span><span class="tabular">${fmtBRL(o.total)}</span></div></div>
    ${instTotal ? `<div class="drawer-section"><h4>Parcelas Pix</h4>${installmentsHtml(state, o, null)}</div>` : ''}
    <div class="drawer-section"><h4>Comprovante</h4>${proofBoxHtml(o.proof, { label: `Comprovante #${o.code}` })}<label class="btn btn-secondary btn-xs" style="margin-top:8px;">📎 Anexar / trocar comprovante<input type="file" hidden id="oProof" accept="image/*,application/pdf"/></label></div>
    ${(o.pickupLog || []).length ? `<div class="drawer-section"><h4>Histórico de retirada</h4>${o.pickupLog.map(l => `<div class="text-dim" style="font-size:12px;">${fmtDate(l.at, true)} • ${esc(l.text)}</div>`).join('')}</div>` : ''}
    <div class="drawer-section" style="display:flex;gap:6px;flex-wrap:wrap;">${o.status === 'Pendente' ? '<button class="btn btn-success btn-sm" id="oOk">Aprovar</button><button class="btn btn-danger btn-sm" id="oNo">Rejeitar</button>' : ''}${o.status === 'Aprovado' ? '<button class="btn btn-secondary btn-sm" id="oPick">Ir para retirada</button><button class="btn btn-danger btn-sm" id="oRefund">Estornar</button>' : ''}<button class="btn btn-ghost btn-sm" id="oDel">Apagar pedido</button></div>`;
  openDrawer(html, (root) => {
    bindProof(root, ctx.openModal, `Comprovante Lojinha #${o.code}`);
    if (instTotal) bindInstallments(root, ctx, o, null);
    root.querySelector('#oProof').addEventListener('change', async (e) => {
      const fl = e.target.files[0]; if (!fl) return;
      o.proof = /^image\//.test(fl.type) ? await compressImage(fl, 1200) : await readFileAsDataUrl(fl);
      persist(); toast('Comprovante anexado.'); openOrderDrawer(ctx, o);
    });
    root.querySelector('#oOk')?.addEventListener('click', () => {
      try { commitShopOrder(state,o,1); } catch(err){toast(err.message);return;}
      o.status = 'Aprovado'; o.reason = '';
      const paidNow = o.installments ? paidSoFar(o) : o.total;
      if (paidNow > 0) recordSalePayment(state, { pay: o.payment || 'Pix', amount: paidNow, desc: `Lojinha #${o.code} — ${buyerName}`, category: 'Vendas Lojinha', origin: `shop:${o.id}`, proof: o.proof || '' });
      persist(); closeDrawer(); toast('Pedido aprovado e estoque baixado.'); rerender();
    });
    root.querySelector('#oNo')?.addEventListener('click', () => ctx.openModal('Rejeitar pedido', `<div class="form-group"><label class="form-label">Motivo</label><select class="select" id="rs"><option>Comprovante inválido</option><option>Valor diferente</option><option>Pagamento não identificado</option><option>Produto esgotado</option><option value="">Outro…</option></select><input class="input" id="rt" placeholder="Escreva o motivo" style="margin-top:6px;"/></div><div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Voltar</button><button class="btn btn-danger" id="rOk">Rejeitar</button></div>`, (m) => m.querySelector('#rOk').addEventListener('click', () => { try{commitShopOrder(state,o,-1);}catch(err){toast(err.message);return;} o.status = 'Rejeitado'; o.reason = m.querySelector('#rt').value || m.querySelector('#rs').value || 'Rejeitado'; persist(); ctx.closeModal(); closeDrawer(); toast('Pedido rejeitado.'); rerender(); })));
    root.querySelector('#oRefund')?.addEventListener('click', () => confirmDialog(ctx.openModal, ctx.closeModal, 'Estornar pedido', `Tem certeza que deseja estornar ${fmtBRL(o.total)} para ${buyerName}? Os itens voltam ao estoque.`, () => { try{commitShopOrder(state,o,-1);}catch(err){toast(err.message);return;} o.status = 'Estornado'; o.reason = 'Estornado pela diretoria'; addFinTx(state, `Estorno lojinha #${o.code} — ${buyerName}`, -o.total, 'Estornos'); (state.refunds = state.refunds || []).unshift({ id: uid('rf'), date: todayIso(), origin: 'Lojinha', ref: o.code, name: buyerName, amount: o.total, reason: 'Estorno de pedido', status: 'Concluído' }); persist(); closeDrawer(); toast('Pedido estornado.'); rerender(); }, 'Estornar'));
    root.querySelector('#oPick')?.addEventListener('click', () => { closeDrawer(); pickSearch = o.code; pickFilter = 'Todos'; ctx.navigate('lojinha', 'retirada'); });
    root.querySelector('#oDel').addEventListener('click', () => {if(isCommitted(o)){toast('Pedido com estoque comprometido: rejeite ou estorne antes de apagar.');return;}confirmDialog(ctx.openModal, ctx.closeModal, 'Apagar pedido', `Tem certeza que deseja apagar o pedido #${o.code} de ${buyerName}?`, () => { state.orders = state.orders.filter(x => x !== o); persist(); closeDrawer(); rerender(); }, 'Apagar');});
  }, 500);
}
function addFinTx(state, desc, amount, category) {
  const acc = state.accounts.find(a => a.id === state.storeConfig.receivingAccountId) || state.accounts[0];
  (state.transactions = state.transactions || []).unshift({ id: uid('tx'), date: new Date().toLocaleDateString('pt-BR'), desc, account: acc?.name || '', accountId: acc?.id || '', category, type: amount >= 0 ? 'Receita' : 'Despesa', amount });
}

/* ---------------- Retirada ---------------- */
function viewPickup(ctx) {
  const { state, persist, toast, rerender } = ctx;
  const ok = state.orders.filter(o => o.status === 'Aprovado');
  let list = ok.filter(o => pickFilter === 'Todos' || pickupStatus(o) === pickFilter);
  if (pickSearch) { const q = pickSearch.toLowerCase(); list = list.filter(o => o.buyer.toLowerCase().includes(q) || String(o.code).toLowerCase().includes(q) || (o.whatsapp || '').includes(q)); }
  const counts = { Pendente: 0, Parcial: 0, Concluído: 0 }; ok.forEach(o => counts[pickupStatus(o)]++);
  return {
    html: `<div class="card"><div class="card-header"><div style="display:flex;gap:8px;"><button class="btn btn-sm ${pickMode === 'lista' ? 'btn-primary' : 'btn-secondary'}" data-pm="lista">Retirada</button><button class="btn btn-sm ${pickMode === 'estoque' ? 'btn-primary' : 'btn-secondary'}" data-pm="estoque">Estoque</button></div>${pickMode === 'lista' ? `<input class="input" id="pkQ" placeholder="Buscar por código, nome ou WhatsApp" value="${esc(pickSearch)}" style="width:260px;"/>` : ''}</div>
    ${pickMode === 'lista' ? `${filterChips(['Pendente', 'Parcial', 'Concluído', 'Todos'].map(id => ({ id, label: id, count: id === 'Todos' ? ok.length : counts[id] })), pickFilter)}
      <p class="text-dim" style="font-size:12.5px;margin-bottom:12px;">${esc(state.storeConfig.pickupInstructions || '')}</p>
      <div class="stack-16">${list.map(o => { const st = pickupStatus(o); return `<div class="pick-card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;"><div><strong>${esc(o.buyer)}</strong> <span class="text-dim" style="font-size:12px;">#${esc(o.code)} • ${esc(o.whatsapp || '')}</span></div><div style="display:flex;gap:6px;align-items:center;">${statusBadge(st)}${st !== 'Concluído' ? `<button class="btn btn-success btn-xs" data-pick-all="${o.id}">Entregar tudo</button>` : ''}</div></div>
        ${(o.lineItems || []).map((li, i) => `<label class="pick-item ${li.pickedUp ? 'done' : ''}"><span><input type="checkbox" data-pick="${o.id}|${i}" ${li.pickedUp ? 'checked' : ''}/> ${li.qty}x ${esc(li.name)}</span><span class="text-dim" style="font-size:11.5px;">${li.pickedUp ? `entregue ${li.pickedAt ? fmtDate(li.pickedAt, true) : ''}${li.pickedBy ? ' para ' + esc(li.pickedBy) : ''}` : 'a retirar'}</span></label>`).join('')}
        <div class="pick-other"><label style="display:flex;gap:8px;align-items:center;font-size:12.5px;"><span class="switch"><input type="checkbox" data-other="${o.id}" ${o.pickedUpByOther ? 'checked' : ''}/><span class="switch-track"></span></span>Outra pessoa vai retirar</label>${o.pickedUpByOther ? `<input class="input" data-other-name="${o.id}" placeholder="Nome e documento de quem retira" value="${esc(o.otherPersonName || '')}" style="max-width:280px;"/>` : ''}</div></div>`; }).join('') || emptyState('📦', 'Nada por aqui', pickFilter === 'Pendente' ? 'Todas as retiradas estão em dia.' : 'Nenhum pedido neste filtro.')}</div>` :
    `<div class="table-wrap"><table class="data-table"><thead><tr><th>Produto</th><th>Estoque por opção</th><th>Reservado (a retirar)</th><th>Total</th></tr></thead><tbody>${state.products.map(p => { const reserved = sum(ok.flatMap(o => (o.lineItems || []).filter(li => li.productId === p.id && !li.pickedUp)), li => li.qty); const st = totalStock(p); return `<tr><td><strong>${esc(p.name)}</strong></td><td>${st === Infinity ? '<span class="text-dim">Sob encomenda</span>' : `<div style="display:flex;gap:6px;flex-wrap:wrap;">${optionList(p).map(opt => { const q = stockOf(p, opt); return `<span class="size-chip ${q === 0 ? 'zero' : q <= 3 ? 'low' : ''}">${esc(opt)}: <strong>${q}</strong> <button class="btn btn-xs" style="padding:0 4px;" data-st="${p.id}|${esc(opt)}|-1">−</button><button class="btn btn-xs" style="padding:0 4px;" data-st="${p.id}|${esc(opt)}|1">+</button></span>`; }).join('')}</div>`}</td><td class="tabular">${reserved || '—'}</td><td class="tabular"><strong>${st === Infinity ? '∞' : st}</strong></td></tr>`; }).join('')}</tbody></table></div>`}</div>`,
    bind(root) {
      root.querySelectorAll('[data-pm]').forEach(b => b.addEventListener('click', () => { if(b.dataset.pm==='estoque'){ctx.navigate('lojinha','estoque');return;}pickMode = b.dataset.pm; rerender(); }));
      root.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => { pickFilter = b.dataset.filter; rerender(); }));
      const q = root.querySelector('#pkQ'); q?.addEventListener('change', () => { pickSearch = q.value; rerender(); });
      const log = (o, text) => { (o.pickupLog = o.pickupLog || []).push({ at: new Date().toISOString(), text: `${text} (${state.user.name})` }); };
      const who = (o) => (o.pickedUpByOther && o.otherPersonName) ? o.otherPersonName : o.buyer;
      root.querySelectorAll('[data-pick]').forEach(c => c.addEventListener('change', () => { const [oid, i] = c.dataset.pick.split('|'); const o = state.orders.find(x => x.id === oid); const li = o.lineItems[i]; const p=state.products.find(x=>x.id===li.productId);if(p)stockLog(state,p,{option:li.option,color:li.color,type:c.checked?'Entrega':'Entrega desfeita',reason:'Pedido #'+o.code,ref:o.id,delta:0}); li.pickedUp = c.checked; li.pickedAt = c.checked ? new Date().toISOString() : ''; li.pickedBy = c.checked ? who(o) : ''; log(o, `${c.checked ? 'Entregue' : 'Desfeito'}: ${li.qty}x ${li.name}`); persist(); toast(c.checked ? 'Item entregue.' : 'Entrega desfeita.'); rerender(); }));
      root.querySelectorAll('[data-pick-all]').forEach(b => b.addEventListener('click', () => { const o = state.orders.find(x => x.id === b.dataset.pickAll); if (o.pickedUpByOther && !o.otherPersonName) { toast('Escreva o nome de quem está retirando.'); return; } o.lineItems.forEach(li => { if (!li.pickedUp) {const p=state.products.find(x=>x.id===li.productId);if(p)stockLog(state,p,{option:li.option,color:li.color,type:'Entrega',reason:'Pedido #'+o.code,ref:o.id,delta:0}); li.pickedUp = true; li.pickedAt = new Date().toISOString(); li.pickedBy = who(o); } }); log(o, 'Entregue tudo'); persist(); toast(`Pedido #${o.code} entregue para ${who(o)}.`); rerender(); }));
      root.querySelectorAll('[data-other]').forEach(c => c.addEventListener('change', () => { const o = state.orders.find(x => x.id === c.dataset.other); o.pickedUpByOther = c.checked; persist(); rerender(); }));
      root.querySelectorAll('[data-other-name]').forEach(i => i.addEventListener('change', () => { const o = state.orders.find(x => x.id === i.dataset.otherName); o.otherPersonName = i.value.trim(); persist(); toast('Nome salvo.'); }));
      root.querySelectorAll('[data-st]').forEach(b => b.addEventListener('click', () => { const [pid, opt, d] = b.dataset.st.split('|'); const p = state.products.find(x => x.id === pid); p.stockByOption = p.stockByOption || {}; p.stockByOption[opt] = Math.max(0, (p.stockByOption[opt] || 0) + +d); p.stock = totalStock(p); persist(); rerender(); }));
    }
  };
}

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
          pdvCart = []; pdvSocio = false; persist();
          openModal('Venda registrada', `<div style="text-align:center;"><div class="kpi-value tabular text-success">${fmtBRL(o.total)}</div><p class="text-muted" style="margin:6px 0 12px;">${esc(o.buyer)} • ${esc(o.payment)} • pedido #${esc(o.code)}</p>${o.payment === 'Pix' ? `<div class="qr-box" style="margin:0 auto;">${renderQrSvg('PIX-' + o.code + '-' + o.total.toFixed(2), 130)}</div><div class="text-dim" style="font-size:11px;">Pix simulado</div>` : ''}</div><div class="modal-footer">${o.whatsapp ? `<a class="btn btn-secondary" target="_blank" href="${waLink(o.whatsapp, `🦁 Obrigado pela compra na Lojinha Metralha! Pedido #${o.code}: ${o.items} — ${fmtBRL(o.total)}`)}" style="text-decoration:none;">Enviar recibo no WhatsApp</a>` : ''}<button class="btn btn-primary" data-close-modal>Nova venda</button></div>`);
          rerender();
        } catch (err) { toast(err.message); }
      });
    }
  };
}

/* ---------------- Cupons ---------------- */
function viewCoupons(ctx) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  const modal = (c) => openModal(c ? `Editar cupom ${esc(c.code)}` : 'Novo cupom', `<form id="cpForm"><div class="form-group"><label class="form-label">Código *</label><input class="input" name="code" required value="${esc(c?.code || '')}" style="text-transform:uppercase;" placeholder="EX.: INTERMED20"/></div>${discountInput('cp', { type: c?.type || 'pct', value: c?.value ?? 10 }, 'Desconto', 'Vale para o total do carrinho.')}<div class="grid-3"><div class="form-group"><label class="form-label">Limite de usos (0 = sem)</label><input class="input" type="number" min="0" name="maxUses" value="${c?.maxUses || 0}"/></div><div class="form-group"><label class="form-label">Compra mínima (R$)</label><input class="input" type="number" min="0" step="0.01" name="minValue" value="${c?.minValue || 0}"/></div><div class="form-group"><label class="form-label">Válido até</label><input class="input" type="date" name="validUntil" value="${esc(c?.validUntil || '')}"/></div></div>${toggleRow('onePerPerson', 'Um uso por pessoa', 'Confere pelo CPF ou WhatsApp.', !!c?.onePerPerson)}${toggleRow('active', 'Ativo', '', c ? c.active : true)}<div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (m) => {
    bindSegs(m);
    m.querySelector('#cpForm').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); const code = String(fd.get('code')).trim().toUpperCase().replace(/\s+/g, ''); if (state.coupons.some(x => x.code === code && x !== c)) { toast('Já existe um cupom com esse código.'); return; } const dsc = readDiscount(fd, 'cp'); const data = { code, type: dsc.type, value: dsc.value, discountPct: dsc.type === 'pct' ? dsc.value : 0, maxUses: +fd.get('maxUses') || 0, minValue: money(fd.get('minValue')), validUntil: fd.get('validUntil'), onePerPerson: !!fd.get('onePerPerson'), active: !!fd.get('active') }; if (c) Object.assign(c, data); else state.coupons.push({ id: uid('c'), uses: 0, usedBy: [], ...data }); persist(); closeModal(); toast('Cupom salvo!'); rerender(); });
  });
  return {
    html: `<div class="card"><div class="card-header"><div><div class="card-title">Cupons de desconto (${state.coupons.length})</div><div class="card-subtitle">Valem no site e no PDV</div></div><button class="btn btn-primary btn-sm" id="cpNew">+ Cupom</button></div>
    ${state.coupons.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Código</th><th>Desconto</th><th>Usos</th><th>Regras</th><th>Status</th><th></th></tr></thead><tbody>${state.coupons.map(c => `<tr><td><strong>${esc(c.code)}</strong></td><td>${c.type === 'brl' ? fmtBRL(c.value) : c.value + '%'}</td><td class="tabular">${c.uses}${c.maxUses ? '/' + c.maxUses : ''}</td><td style="font-size:12px;">${[c.onePerPerson ? '1 por pessoa' : '', c.minValue ? 'mín. ' + fmtBRL(c.minValue) : '', c.validUntil ? 'até ' + fmtDate(c.validUntil) : ''].filter(Boolean).join(' • ') || '—'}</td><td>${c.active ? badge('Ativo', 'success') : badge('Pausado', 'neutral')}</td><td><button class="btn btn-ghost btn-xs" data-cp-copy="${esc(c.code)}">Copiar</button><button class="btn btn-secondary btn-xs" data-cp-edit="${c.id}">Editar</button><button class="btn btn-ghost btn-xs" data-cp-del="${c.id}">✕</button></td></tr>`).join('')}</tbody></table></div>` : emptyState('🏷️', 'Nenhum cupom', 'Crie cupons para turmas, eventos ou parceiros.')}</div>`,
    bind(root) {
      root.querySelector('#cpNew').addEventListener('click', () => modal(null));
      root.querySelectorAll('[data-cp-edit]').forEach(b => b.addEventListener('click', () => modal(state.coupons.find(c => c.id === b.dataset.cpEdit))));
      root.querySelectorAll('[data-cp-copy]').forEach(b => b.addEventListener('click', () => copyText(b.dataset.cpCopy, toast)));
      root.querySelectorAll('[data-cp-del]').forEach(b => b.addEventListener('click', () => { state.coupons = state.coupons.filter(c => c.id !== b.dataset.cpDel); persist(); rerender(); }));
    }
  };
}

/* ---------------- Formulários ---------------- */
function viewForms(ctx) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  return {
    html: `<div class="card"><div class="card-header"><div><div class="card-title">Formulários (${state.forms.length})</div><div class="card-subtitle">Processos seletivos, inscrições, encomendas e pesquisas, com até 50 perguntas</div></div><button class="btn btn-primary btn-sm" id="fNew">+ Formulário</button></div>
    <div class="grid-2">${state.forms.map(f => `<div class="card" style="background:var(--bg-elevated);"><div class="card-header" style="margin-bottom:6px;"><strong>${esc(f.title)}</strong>${formOpen(f) ? badge('Aberto', 'success') : badge('Fechado', 'neutral')}</div><p class="text-muted" style="font-size:12.5px;margin-bottom:8px;">${esc(f.description)}</p><div class="text-dim" style="font-size:12px;margin-bottom:10px;">${f.fields.length} perguntas • <strong>${(f.responses || []).length} respostas</strong>${f.limit ? ` • limite ${f.limit}` : ''}${f.closesAt ? ` • fecha ${fmtDate(f.closesAt, true)}` : ''}</div><div class="pill-btns"><button class="btn btn-primary btn-xs" data-f-res="${f.id}">Respostas</button><button class="btn btn-secondary btn-xs" data-f-edit="${f.id}">Editar</button><button class="btn btn-secondary btn-xs" data-f-test="${f.id}">Testar</button><button class="btn btn-ghost btn-xs" data-f-link="${f.id}">Copiar link</button><button class="btn btn-ghost btn-xs" data-f-dup="${f.id}">Duplicar</button><button class="btn btn-ghost btn-xs" data-f-del="${f.id}">✕</button></div></div>`).join('') || emptyState('📝', 'Nenhum formulário', 'Crie o primeiro.')}</div></div>`,
    bind(root) {
      root.querySelector('#fNew').addEventListener('click', () => openFormBuilder(ctx, null));
      root.querySelectorAll('[data-f-edit]').forEach(b => b.addEventListener('click', () => openFormBuilder(ctx, state.forms.find(f => f.id === b.dataset.fEdit))));
      root.querySelectorAll('[data-f-link]').forEach(b => b.addEventListener('click', () => copyText(`${location.origin}/?form=${b.dataset.fLink}`, toast)));
      root.querySelectorAll('[data-f-dup]').forEach(b => b.addEventListener('click', () => { const s = state.forms.find(f => f.id === b.dataset.fDup); const c = JSON.parse(JSON.stringify(s)); c.id = uid('frm'); c.title += ' (cópia)'; c.responses = []; c.responsesCount = 0; c.active = false; state.forms.unshift(c); persist(); rerender(); }));
      root.querySelectorAll('[data-f-del]').forEach(b => b.addEventListener('click', () => { const f = state.forms.find(x => x.id === b.dataset.fDel); confirmDialog(openModal, closeModal, 'Apagar formulário', `Apagar "${f.title}" e ${(f.responses || []).length} respostas?`, () => { state.forms = state.forms.filter(x => x !== f); persist(); rerender(); }, 'Apagar'); }));
      root.querySelectorAll('[data-f-test]').forEach(b => b.addEventListener('click', () => { const f = state.forms.find(x => x.id === b.dataset.fTest); openModal(esc(f.title), `<form id="ft"><p class="text-muted" style="font-size:13px;margin-bottom:12px;">${esc(f.description)}</p>${formFieldsHtml(f, 'input')}<div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Enviar teste</button></div></form>`, (m) => m.querySelector('#ft').addEventListener('submit', async (e) => { e.preventDefault(); const answers = await readFormAnswers(f, e.target, compressImage); f.responses.unshift({ id: uid('r'), date: new Date().toLocaleString('pt-BR').slice(0, 17), answers, test: true }); f.responsesCount = f.responses.length; persist(); closeModal(); toast('Resposta de teste registrada.'); rerender(); }), true); }));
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
    <div class="fb-foot"><label class="chip"><input type="checkbox" data-fl="${i}|required" ${fl.required ? 'checked' : ''}/> Obrigatória</label><div class="pill-btns"><button type="button" class="btn btn-ghost btn-xs" data-fdup="${i}">Duplicar</button><button type="button" class="btn btn-ghost btn-xs" data-fdel="${i}">Remover</button></div></div></div>`;
  const read = (m) => { m.querySelectorAll('[data-fl]').forEach(el => { const [i, k] = el.dataset.fl.split('|'); const fl = d.fields[i]; if (!fl) return; if (k === 'required') fl.required = el.checked; else if (k === 'options') fl.options = el.value.split('\n').map(x => x.trim()).filter(Boolean); else fl[k] = el.value; }); };
  const drawFields = (m) => { m.querySelector('#fbList').innerHTML = d.fields.map(fieldHtml).join(''); m.querySelector('#fbCount').textContent = `${d.fields.length}/50 perguntas`; bindFields(m); };
  const bindFields = (m) => {
    m.querySelectorAll('[data-fl$="|type"]').forEach(s => s.addEventListener('change', () => { read(m); drawFields(m); }));
    m.querySelectorAll('[data-fdel]').forEach(b => b.addEventListener('click', () => { read(m); d.fields.splice(+b.dataset.fdel, 1); drawFields(m); }));
    m.querySelectorAll('[data-fdup]').forEach(b => b.addEventListener('click', () => { read(m); if (d.fields.length >= 50) return; const c = { ...d.fields[+b.dataset.fdup], id: uid('f') }; d.fields.splice(+b.dataset.fdup + 1, 0, c); drawFields(m); }));
    bindDragSort(m.querySelector('#fbList'), (ids) => { read(m); d.fields.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); drawFields(m); });
  };
  openModal(f ? 'Editar formulário' : 'Novo formulário', `<form id="fbForm"><div class="form-group"><label class="form-label">Título *</label><input class="input" name="title" required value="${esc(f?.title || '')}"/></div><div class="form-group"><label class="form-label">Descrição</label><textarea class="textarea" name="description" rows="2">${esc(f?.description || '')}</textarea></div>
    <div class="grid-2"><div class="form-group"><label class="form-label">Fecha em (opcional)</label><input class="input" type="datetime-local" name="closesAt" value="${toInputDateTime(f?.closesAt)}"/></div><div class="form-group"><label class="form-label">Limite de respostas (0 = sem)</label><input class="input" type="number" min="0" name="limit" value="${f?.limit || 0}"/></div></div>
    ${toggleRow('active', 'Aberto para respostas', 'Aparece no site, aba Atlética, e pelo link.', f ? f.active : true)}
    <div style="display:flex;justify-content:space-between;align-items:center;margin:14px 0 8px;"><strong>Perguntas</strong><span class="text-dim" id="fbCount" style="font-size:12px;"></span></div><div id="fbList" class="stack-16"></div>
    <button type="button" class="btn btn-secondary btn-sm" id="fbAdd" style="margin-top:10px;">+ Pergunta</button>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar formulário</button></div></form>`, (m) => {
    drawFields(m);
    m.querySelector('#fbAdd').addEventListener('click', () => { read(m); if (d.fields.length >= 50) { toast('Máximo de 50 perguntas.'); return; } d.fields.push({ id: uid('f'), label: '', type: 'Texto curto', required: false, help: '', options: [] }); drawFields(m); });
    m.querySelector('#fbForm').addEventListener('submit', (e) => { e.preventDefault(); read(m); const fd = new FormData(e.target); const fields = d.fields.filter(x => x.label.trim()); if (!fields.length) { toast('Coloque pelo menos uma pergunta.'); return; } if (fields.some(x => hasOptions(x.type) && !(x.options || []).length)) { toast('Perguntas de escolha precisam de opções.'); return; } const data = { title: fd.get('title'), description: fd.get('description'), closesAt: fd.get('closesAt'), limit: +fd.get('limit') || 0, active: !!fd.get('active'), fields }; if (f) Object.assign(f, data); else state.forms.unshift({ id: uid('frm'), responses: [], responsesCount: 0, ...data }); persist(); closeModal(); toast('Formulário salvo!'); rerender(); });
  }, true);
}
function openResponses(ctx, f) {
  const { persist, toast, openModal, rerender } = ctx;
  const cols = f.fields.map(x => x.label);
  const isData = (v) => String(v).startsWith('data:');
  const draw = () => openModal(`Respostas — ${esc(f.title)} (${f.responses.length})`, `<div style="display:flex;justify-content:flex-end;gap:6px;margin-bottom:10px;"><button class="btn btn-secondary btn-xs" id="rCsv">CSV</button><button class="btn btn-secondary btn-xs" id="rPdf">PDF</button></div>${f.responses.length ? `<div class="table-wrap" style="max-height:60vh;"><table class="data-table"><thead><tr><th>Data</th>${cols.map(c => `<th>${esc(c)}</th>`).join('')}<th></th></tr></thead><tbody>${f.responses.map(r => `<tr><td style="white-space:nowrap;">${esc(r.date)}${r.test ? ' ' + badge('teste', 'neutral') : ''}</td>${cols.map(c => { const v = r.answers?.[c] ?? ''; return `<td>${isData(v) ? `<a href="${esc(v)}" target="_blank" class="text-accent">arquivo</a>` : esc(v)}</td>`; }).join('')}<td><button class="btn btn-ghost btn-xs" data-rdel="${r.id}">✕</button></td></tr>`).join('')}</tbody></table></div>` : emptyState('📭', 'Sem respostas', 'Compartilhe o link do formulário.')}`, (m) => {
    m.querySelector('#rCsv').addEventListener('click', () => downloadCsvRows(`respostas-${f.title}.csv`, ['Data', ...cols], f.responses.map(r => [r.date, ...cols.map(c => isData(r.answers?.[c]) ? '(arquivo)' : r.answers?.[c] || '')])));
    m.querySelector('#rPdf').addEventListener('click', () => printDocument(`Respostas — ${f.title}`, `<table><thead><tr><th>Data</th>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${f.responses.map(r => `<tr><td>${esc(r.date)}</td>${cols.map(c => `<td>${isData(r.answers?.[c]) ? '(arquivo)' : esc(r.answers?.[c] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`));
    m.querySelectorAll('[data-rdel]').forEach(b => b.addEventListener('click', () => { f.responses = f.responses.filter(r => r.id !== b.dataset.rdel); f.responsesCount = f.responses.length; persist(); toast('Resposta apagada.'); draw(); rerender(); }));
  }, true);
  draw();
}

/* ---------------- Prévia da página ---------------- */
function viewPage(ctx) {
  const { state, persist, toast, rerender } = ctx;
  const sc = state.storeConfig;
  const sw = ['#C01A1A', '#1F125A', '#9e1b24', '#1e3a8a', '#0f766e', '#7c3aed', '#ea580c'];
  const prev = (c) => `<div class="store-prev"><div class="store-prev-banner" style="background:${c.bannerImg ? `url('${esc(c.bannerImg)}') center/cover` : `linear-gradient(135deg,#1F125A,${c.primaryColor})`};"><div class="store-prev-crest">${c.logoImg ? `<img src="${esc(c.logoImg)}"/>` : '🦁'}</div></div><div style="padding:12px 14px;"><strong style="font-size:16px;">Atlética Metralha</strong><div style="font-size:12px;color:${c.primaryColor};font-weight:700;">${esc(c.slogan || '')}</div><p style="font-size:12px;opacity:.75;margin-top:4px;">${esc(c.tagline || '')}</p><div class="store-prev-grid">${state.products.filter(p => p.published).sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0)).slice(0, 4).map(p => { const pi = priceInfo(p); return `<div><div class="sp-img" style="${p.images?.[0] ? `background-image:url('${esc(p.images[0])}')` : ''}"></div><div style="font-size:11px;font-weight:600;">${esc(p.name)}</div><div style="font-size:11px;font-weight:800;color:${c.primaryColor};">${pi.struck ? `<s style="opacity:.6;font-weight:400;">${fmtBRL(pi.base)}</s> ` : ''}${fmtBRL(pi.final)}</div></div>`; }).join('')}</div><div class="store-prev-btn" style="background:${c.primaryColor};">Ver produtos</div></div></div>`;
  return {
    html: `<div class="grid-2" style="align-items:start;"><div class="card"><div class="card-header"><div class="card-title">Visual da loja</div></div><form id="pgForm">
      <div class="form-group"><label class="form-label">Cor principal</label><div class="swatch-row">${sw.map(c => `<button type="button" class="swatch ${sc.primaryColor === c ? 'active' : ''}" style="background:${c};" data-color="${c}"></button>`).join('')}<input type="color" name="primaryColor" value="${esc(sc.primaryColor)}" style="width:36px;height:32px;border:none;background:none;"/></div></div>
      <div class="form-group"><label class="form-label">Slogan</label><input class="input" name="slogan" value="${esc(sc.slogan || '')}"/></div>
      <div class="form-group"><label class="form-label">Descrição da loja</label><textarea class="textarea" name="tagline" rows="3">${esc(sc.tagline || '')}</textarea></div>
      <div class="grid-2"><div class="form-group"><label class="form-label">Banner (capa)</label><input type="file" accept="image/*" class="input" id="pgBanner"/>${sc.bannerImg ? '<button type="button" class="btn btn-ghost btn-xs" id="pgBannerDel">Remover banner</button>' : ''}</div><div class="form-group"><label class="form-label">Brasão</label><input type="file" accept="image/*" class="input" id="pgLogo"/>${sc.logoImg ? '<button type="button" class="btn btn-ghost btn-xs" id="pgLogoDel">Remover brasão</button>' : ''}</div></div>
      <button class="btn btn-primary">Salvar visual</button></form>
      <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--border-subtle);"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;"><div><div class="card-title" style="font-size:14px;">Links da página Links</div><div class="text-dim" style="font-size:11.5px;">Use o endereço na bio do Instagram: eventos, viagem, loja e sócio aparecem sozinhos no topo.</div></div><div style="display:flex;gap:6px;"><button type="button" class="btn btn-secondary btn-xs" id="lkCopyBio">Copiar link da bio</button><a class="btn btn-secondary btn-xs" href="/?aba=links" target="_blank" rel="noopener">Abrir ↗</a></div></div><div id="lkList" class="stack-16">${sc.publicLinks.map(l => `<div class="product-item" data-drag-id="${l.id}" style="justify-content:space-between;"><span class="drag-handle">⋮⋮</span><div style="flex:1;min-width:0;"><strong style="font-size:13px;">${esc(l.title)}</strong><div class="text-dim" style="font-size:11.5px;overflow:hidden;text-overflow:ellipsis;">${esc(l.url)}</div></div><button class="btn btn-ghost btn-xs" data-lk-edit="${l.id}">Editar</button><button class="btn btn-ghost btn-xs" data-lk-del="${l.id}">✕</button></div>`).join('')}</div><button class="btn btn-secondary btn-sm" id="lkAdd" style="margin-top:8px;">+ Link</button></div></div>
      <div class="card" style="position:sticky;top:16px;"><div class="card-header"><div><div class="card-title">Prévia</div><div class="card-subtitle">Atualiza enquanto você edita</div></div><a class="btn btn-secondary btn-sm" href="/?aba=loja" target="_blank" style="text-decoration:none;">Abrir loja ↗</a></div><div id="pgPrev">${prev(sc)}</div></div></div>`,
    bind(root) {
      const f = root.querySelector('#pgForm'); const d = { ...sc };
      const upd = () => { const fd = new FormData(f); Object.assign(d, { primaryColor: fd.get('primaryColor'), slogan: fd.get('slogan'), tagline: fd.get('tagline') }); root.querySelector('#pgPrev').innerHTML = prev(d); };
      f.addEventListener('input', upd);
      root.querySelectorAll('[data-color]').forEach(b => b.addEventListener('click', () => { f.primaryColor.value = b.dataset.color; root.querySelectorAll('[data-color]').forEach(x => x.classList.toggle('active', x === b)); upd(); }));
      root.querySelector('#pgBanner').addEventListener('change', async (e) => { if (e.target.files[0]) { d.bannerImg = await compressImage(e.target.files[0], 1600, 0.8); upd(); } });
      root.querySelector('#pgLogo').addEventListener('change', async (e) => { if (e.target.files[0]) { d.logoImg = await compressImage(e.target.files[0], 400, 0.9); upd(); } });
      root.querySelector('#pgBannerDel')?.addEventListener('click', () => { d.bannerImg = ''; upd(); });
      root.querySelector('#pgLogoDel')?.addEventListener('click', () => { d.logoImg = ''; upd(); });
      f.addEventListener('submit', (e) => { e.preventDefault(); upd(); Object.assign(sc, { primaryColor: d.primaryColor, slogan: d.slogan, tagline: d.tagline, bannerImg: d.bannerImg, logoImg: d.logoImg }); persist(); toast('Visual da loja salvo!'); rerender(); });
      root.querySelector('#lkCopyBio')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(location.origin + '/?aba=links'); ctx.toast('Link da bio copiado: ' + location.host + '/?aba=links'); } catch { ctx.toast(location.origin + '/?aba=links'); } });
      bindDragSort(root.querySelector('#lkList'), (ids) => { sc.publicLinks.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); persist(); });
      const lk = (l) => ctx.openModal(l ? 'Editar link' : 'Novo link', `<form id="lkF"><div class="form-group"><label class="form-label">Título</label><input class="input" name="title" required value="${esc(l?.title || '')}"/></div><div class="form-group"><label class="form-label">URL</label><input class="input" name="url" type="url" required value="${esc(l?.url || '')}"/></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (m) => m.querySelector('#lkF').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); if (l) { l.title = fd.get('title'); l.url = fd.get('url'); } else sc.publicLinks.push({ id: uid('l'), title: fd.get('title'), url: fd.get('url') }); persist(); ctx.closeModal(); rerender(); }));
      root.querySelector('#lkAdd').addEventListener('click', () => lk(null));
      root.querySelectorAll('[data-lk-edit]').forEach(b => b.addEventListener('click', () => lk(sc.publicLinks.find(l => l.id === b.dataset.lkEdit))));
      root.querySelectorAll('[data-lk-del]').forEach(b => b.addEventListener('click', () => { sc.publicLinks = sc.publicLinks.filter(l => l.id !== b.dataset.lkDel); persist(); rerender(); }));
    }
  };
}

/* ---------------- Configurações ---------------- */
function viewConfig(ctx) {
  const { state, persist, toast, rerender } = ctx;
  const sc = state.storeConfig;
  return {
    html: `<div class="card" style="max-width:780px;"><div class="card-header"><div><div class="card-title">Configurações da lojinha</div><div class="card-subtitle">${sc.isOnline !== false ? 'A loja está no ar' : 'A loja está pausada: o site mostra um aviso e não aceita pedidos'}</div></div><label class="switch" title="Loja no ar"><input type="checkbox" id="cfOnline" ${sc.isOnline !== false ? 'checked' : ''}/><span class="switch-track"></span></label></div>
    <form id="cfForm"><div class="card" style="background:var(--bg-elevated);padding:14px;margin-bottom:14px;"><strong style="font-size:13.5px;">Identidade do vendedor (exigida pelo Código de Defesa do Consumidor)</strong><div class="grid-2" style="margin-top:10px;"><div class="form-group"><label class="form-label">Razão social</label><input class="input" name="sellerName" value="${esc(sc.sellerName || '')}"/></div><div class="form-group"><label class="form-label">CNPJ</label><input class="input" name="cnpj" value="${esc(sc.cnpj || '')}"/></div><div class="form-group"><label class="form-label">E-mail</label><input class="input" type="email" name="sellerEmail" value="${esc(sc.sellerEmail || '')}"/></div><div class="form-group"><label class="form-label">WhatsApp de atendimento</label><input class="input" name="sellerPhone" value="${esc(sc.sellerPhone || '')}"/></div></div></div>
      <div class="form-group"><label class="form-label">Endereço da loja</label><input class="input" name="slug" value="${esc(sc.slug)}"/></div>
      <div class="form-group"><label class="form-label">Instruções de retirada (aparecem no checkout e no comprovante)</label><textarea class="textarea" name="pickupInstructions" rows="3">${esc(sc.pickupInstructions || '')}</textarea></div>
      <div class="grid-2"><div class="form-group"><label class="form-label">Conta que recebe as vendas</label><select class="select" name="receivingAccountId">${state.accounts.map(a => `<option value="${a.id}" ${a.id === sc.receivingAccountId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Parcelamento máximo no cartão</label><select class="select" name="maxInstallments">${[1, 2, 3, 4, 6, 10, 12].map(n => `<option ${+sc.maxInstallments === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
      ${toggleRow('autoPix', 'Pix automático (Mercado Pago, simulado)', 'Ligado, o pedido entra aprovado. Desligado, o comprador manda comprovante e você confere.', sc.autoPix)}
      ${toggleRow('acceptCard', 'Aceitar cartão de crédito', '', sc.acceptCard)}
      <button class="btn btn-primary" style="margin-top:12px;">Salvar configurações</button></form></div>`,
    bind(root) {
      root.querySelector('#cfOnline').addEventListener('change', (e) => { sc.isOnline = e.target.checked; persist(); toast(e.target.checked ? 'Loja no ar!' : 'Loja pausada.'); rerender(); });
      root.querySelector('#cfForm').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); Object.assign(sc, { sellerName: fd.get('sellerName'), cnpj: fd.get('cnpj'), sellerEmail: fd.get('sellerEmail'), sellerPhone: fd.get('sellerPhone'), slug: fd.get('slug'), pickupInstructions: fd.get('pickupInstructions'), receivingAccountId: fd.get('receivingAccountId'), maxInstallments: +fd.get('maxInstallments'), autoPix: !!fd.get('autoPix'), acceptCard: !!fd.get('acceptCard') }); persist(); toast('Configurações salvas!'); });
    }
  };
}
