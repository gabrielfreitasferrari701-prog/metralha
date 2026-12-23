import {commitLocal} from './local-commit.js';
import {modalA11y,releaseModalFocus} from './ui.js';
import {doorEligibility,doorHistory} from './events-core.js';
import {cleanCart,reviewCart,filterCatalog} from './cart-core.js';
import './img-fix.js';
import { BRAND, loadState, saveState, fmtBRL, esc, renderQrSvg, migrateState } from './store.js';
import { priceInfo, optionList, stockOf, totalStock, hasVariantStock, variantOf, validateCoupon, buildShopOrder, commitShopOrder, formFieldsHtml, readFormAnswers, formOpen, bindFormLogic, realResponses } from './shop-core.js';
import { logPublicOrder, logFormResponse, fetchPaymentProofsByKey } from './supabase.js';
import { fetchCatalog, fetchCoupon, restoreMember, hydrateLink, hydrateCard, sendPublicProof } from './public-data.js';
import { modalidadesHtml, atleticaHtml, policyHtml, POLICY_TITLES } from './public-pages.js';
import { compressImage, readFileAsDataUrl, fmtDate, copyText } from './ui.js';
import { eventsHtml, bindEvents, getPromoFromUrl } from './public-events.js';
import { tripsHtml, bindTrips, getTripFromUrl } from './public-trips.js';
import { eventStatus, eventDateLabel, currentLot, ticketUrl, ticketSig, ticketState, parseTicketScan, findTicket, orderFinance } from './events-core.js';
import { pixCheckoutCardHtml, bindPixCheckoutCard, recordSalePayment } from './sales-extras.js';
import { tripStatus, tripDateLabel, salesOpen, pkgPrice } from './trips-core.js';
import { memberStatus, findMemberByCard, planLabel, planPrice, perksList, isBanned, membershipPlanIssue, activateMembership, postTx } from './members-core.js';
import { navItems, findPage, homeOrder, extraOf, blocksHtml, isBuiltinTab } from './site-pages.js';
import { sc as SCV, applySiteContent, IS_PREVIEW, mk, stext, slist, lmk, emk, fxImg, fxKey } from './site-content.js';
import { sessionMember, discountActive, openAccount, openLogin, loginAs } from './public-account.js';

const state = loadState();
let currentTab = 'inicio';
let openModalidade = '';
let openEventId = '';
let openTripId = '';
const INITIAL_QS = new URLSearchParams(location.search);
let urlBooted = false;
{ const v = getTripFromUrl(); if (v) { openTripId = v; currentTab = 'viagens'; } }
{ const u = getPromoFromUrl(); const aba = INITIAL_QS.get('aba'); if (aba) currentTab = aba; if (u.evento) { openEventId = u.evento; currentTab = 'eventos'; } if (INITIAL_QS.get('modalidade')) { openModalidade = INITIAL_QS.get('modalidade'); currentTab = 'modalidades'; } }
/* A aba aberta (e o evento, viagem ou modalidade) fica no endereço: recarregar mantém a página e o "voltar" funciona. */
function syncUrl() {
  const qs = new URLSearchParams(location.search);
  ['aba', 'evento', 'viagem', 'modalidade'].forEach(k => qs.delete(k));
  if (urlBooted) ['produto', 'form', 'politica', 'validar', 'parceiro', 'promo', 'parcela', 'pagar', 'ingresso'].forEach(k => qs.delete(k));
  if (openEventId) qs.set('evento', openEventId);
  else if (openTripId) qs.set('viagem', openTripId);
  else if (openModalidade) qs.set('modalidade', openModalidade);
  else if (currentTab !== 'inicio') qs.set('aba', currentTab);
  const q = qs.toString(); const url = location.pathname + (q ? '?' + q : '') + location.hash;
  if (url === location.pathname + location.search + location.hash) return;
  urlBooted ? history.pushState(null, '', url) : history.replaceState(null, '', url);
}
window.addEventListener('popstate', () => {
  const qs = new URLSearchParams(location.search);
  openEventId = qs.get('evento') || ''; openTripId = qs.get('viagem') || ''; openModalidade = qs.get('modalidade') || '';
  currentTab = openEventId ? 'eventos' : openTripId ? 'viagens' : openModalidade ? 'modalidades' : (qs.get('aba') || 'inicio');
  urlBooted = false; render(); urlBooted = true;
});
const S = (k, vars) => stext(state, k, vars);
let isMemberLogged = discountActive(state);
const refreshMember = () => { isMemberLogged = discountActive(state); };
const accountApi = () => ({ state, openModal, closeModal, toast, setTab, onChange: () => { refreshMember(); render(); } });
let filtrosAbertos = false;
let searchQuery = '';
let selectedCat = 'Todas';
let priceRange = 'Todos', availability='Todos', catalogSort='destaques';
let cart = (() => { try { return cleanCart(JSON.parse(localStorage.getItem('metralha_cart') || '[]')); } catch { return []; } })();

function installmentLabel(total, count) {
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / count);
  const remainder = cents % count;
  if (!remainder) return count + 'x de ' + fmtBRL(base / 100);
  return '1x de ' + fmtBRL((base + remainder) / 100) + ' + ' + (count - 1) + 'x de ' + fmtBRL(base / 100);
}

function toast(msg) {
  const root = document.getElementById('sfToastRoot');
  const el = document.createElement('div');
  el.className = 'sf-toast';
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

function closeModal() {
  const root = document.getElementById('sfModalRoot');
  root.classList.add('hidden');
  root.innerHTML = '';releaseModalFocus(root);
}

let modalSck = '';
function openModal(title, html, onBind) {
  const root = document.getElementById('sfModalRoot');
  if(!root.__modalFocus&&!root.contains(document.activeElement))root.__modalFocus=document.activeElement;
  root.innerHTML = `<div class="sf-modal"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;"><h3 style="font-family:var(--font-display);color:var(--navy);font-size:19px;">${title}</h3><button style="font-size:20px;color:#525252;" data-close-modal>✕</button></div><div>${html}</div></div>`;
  root.classList.remove('hidden');
  if (IS_PREVIEW && modalSck) root.querySelector('.sf-modal')?.setAttribute('data-sck', modalSck); modalSck = '';
  root.querySelectorAll('[data-close-modal]').forEach(b => b.addEventListener('click', closeModal));
  root.onclick = (e) => { if (e.target === root) closeModal(); };
  if (onBind) onBind(root);modalA11y(root,root.querySelector('.sf-modal'),closeModal);
}

function unitPrice(p) { return priceInfo(p, isMemberLogged).final; }
const prodImg = (p) => (p.images && p.images[0]) || p.img || '';
const cartLines = () => cart.map(it => ({ productId: it.id, option: it.option, color: it.color, qty: it.qty }));
const cartReview=()=>reviewCart(state,cart,isMemberLogged);
const cartSubtotal=()=>cartReview().subtotal;

function syncStoreDock(count) {
  const dock=document.getElementById('sfMobileDock');if(!dock)return;
  dock.querySelectorAll('[data-md-tab]').forEach(b=>{
    const active=b.dataset.mdTab===currentTab;b.classList.toggle('active',active);
    if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  });
  const badge=dock.querySelector('#sfDockCount'),cartButton=dock.querySelector('[data-md-cart]');
  if(!badge)return;
  const prior=Number(badge.textContent||0);
  badge.textContent=String(count);badge.hidden=count<=0;
  cartButton?.setAttribute('aria-label','Sacola ('+count+' itens)');
  if(count>prior){badge.classList.remove('pop');void badge.offsetWidth;badge.classList.add('pop');}
}
function updateHeaderUI() {
  document.querySelectorAll('.sf-nav-link').forEach(b => {
    b.classList.toggle('active', b.dataset.sfTab === currentTab);
  });
  const count = cart.reduce((s, it) => s + it.qty, 0);
  syncStoreDock(count);
  document.getElementById('sfCartCount').textContent = count;
  const stripBtn = document.getElementById('stripSocioToggle');
  const me = sessionMember(state);
  stripBtn.textContent = me ? (isMemberLogged ? `✓ Olá, ${String(me.name).split(' ')[0]} • desconto de associado ativo` : `Olá, ${String(me.name).split(' ')[0]} • associação ${memberStatus(me).toLowerCase()}`) : 'Entrar como associado';
  stripBtn.classList.toggle('active', isMemberLogged);
document.getElementById('sfAccountLabel').textContent = me ? String(me.name).split(' ')[0] + (isMemberLogged ? ' ✓' : '') : 'Entrar';
  const pc = state.storeConfig?.primaryColor; if (pc) document.documentElement.style.setProperty('--red', pc);
}

function renderProductCard(p) {
  const pi = priceInfo(p, isMemberLogged); const st = totalStock(p);
  return `
    <article class="sf-prod-card">
      <div class="sf-prod-img-wrap" data-open-prod="${p.id}"${emk('prod', p.id)}>
        ${prodImg(p) ? `<img src="${esc(prodImg(p))}" alt="${esc(p.name)}" loading="lazy" />` : `<div class="sf-prod-noimg">${p.emoji || '🦁'}</div>`}
        ${pi.promo !== null ? `<span class="sf-prod-badge">-${p.promo.type === 'brl' ? fmtBRL(p.promo.value) : p.promo.value + '%'}</span>` : p.featured ? '<span class="sf-prod-badge">Destaque</span>' : ''}
        ${st === Infinity ? '<span class="sf-prod-badge sf-preorder">Sob encomenda</span>' : ''}
        ${st === 0 ? '<span class="sf-prod-badge" style="left:auto;right:10px;background:#525252;">Esgotado</span>' : st !== Infinity && st <= 5 ? `<span class="sf-prod-badge" style="left:auto;right:10px;background:#1F125A;">Últimas ${st} un</span>` : ''}
        ${(p.images || []).length > 1 ? `<span class="sf-prod-count">${p.images.length} fotos</span>` : ''}
      </div>
      <div class="sf-prod-body">
        <span class="sf-prod-cat">${esc(p.category)}</span>
        <h3 class="sf-prod-title" data-open-prod="${p.id}"${emk('prod', p.id)}>${esc(p.name)}</h3>
        <div class="sf-prod-prices">
          <div>
            ${pi.struck ? `<span class="sf-price-old tabular">${fmtBRL(pi.base)}</span>` : ''}
            <span class="sf-price-main tabular">${fmtBRL(pi.final)}</span>
          </div>
          ${pi.socio !== null ? `<div class="sf-price-socio tabular">${isMemberLogged && pi.reason === 'socio' ? 'Preço de associado aplicado ✓' : `Associado: ${fmtBRL(Math.min(pi.socio, pi.final))}`}</div>` : ''}
        </div>
        <button type="button" class="sf-quick-add" data-quick-add="${p.id}" ${st === 0 ? 'disabled' : ''} aria-label="${st === 0 ? 'Esgotado' : 'Adicionar ' + esc(p.name) + ' ao carrinho'}" title="${st === 0 ? 'Esgotado' : 'Adicionar ao carrinho'}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
      </div>
    </article>
  `;
}

function openProductModal(prodId) {
  const p = state.products.find(x => x.id === prodId && x.published);
  if (!p) {toast('Produto indisponível na loja.');return;}
  const pi = priceInfo(p, isMemberLogged);
  const imgs = (p.images && p.images.length) ? p.images : (p.img ? [p.img] : []);
  modalSck = `E:prod:${p.id}`;
  const opts = optionList(p);
  const inCart=(o,c)=>cart.filter(it=>it.id===p.id&&it.option===o&&(c===undefined||!hasVariantStock(p)||it.color===c)).reduce((s,it)=>s+it.qty,0);const totalInCart=()=>cart.filter(it=>it.id===p.id).reduce((s,it)=>s+it.qty,0);
  const avail=(o,c)=>{if(hasVariantStock(p)&&c!==undefined&&!variantOf(p,o,c))return 0;const s=stockOf(p,o,c);return s===Infinity?Infinity:Math.max(0,s-inCart(o,c));};
  const firstOk = opts.find(o => avail(o) > 0) || opts[0];
  const kit = p.isKit && (p.kitItems || []).length ? `<div class="sf-kit-box"><strong>O kit inclui:</strong><ul>${p.kitItems.map(k => { const kp = state.products.find(x => x.id === k.productId); return kp ? `<li>${k.qty}x ${esc(kp.name)}</li>` : ''; }).join('')}</ul></div>` : '';
  openModal(esc(p.name), `
    <div class="sf-grid-2" style="align-items:start;">
      <div class="sf-pgallery">${imgs.length ? `<img id="sfGalMain" src="${esc(imgs[0])}" alt="${esc(p.name)}" />${imgs.length > 1 ? `<div class="sf-gal-thumbs">${imgs.map((src, i) => `<button type="button" data-gal="${i}" class="${i === 0 ? 'active' : ''}"><img src="${esc(src)}" alt=""/></button>`).join('')}</div>` : ''}` : `<div class="sf-prod-noimg" style="aspect-ratio:1/1;">${p.emoji || '🦁'}</div>`}</div>
      <form id="addProdCartForm">
        <div style="font-size:12px;color:var(--text-light);text-transform:uppercase;margin-bottom:4px;">${esc(p.category)}</div>
        <div style="margin-bottom:12px;">
          ${pi.struck ? `<span class="sf-price-old tabular" style="font-size:14px;">${fmtBRL(pi.base)}</span>` : ''}
          <strong class="tabular" style="font-size:24px;color:var(--navy);">${fmtBRL(pi.final)}</strong>
          ${pi.promo !== null && p.promo.endAt ? `<div class="sf-promo-end">Promoção até ${esc(new Date(p.promo.endAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}</div>` : ''}
          ${pi.socio !== null ? `<div class="sf-price-socio tabular">Associados: ${fmtBRL(Math.min(pi.socio, pi.promo ?? pi.base))} • Não associados: ${fmtBRL(pi.promo ?? pi.base)}${isMemberLogged ? '' : ' • <a href="#" id="sfBeSocio">Sou associado</a>'}</div>` : ''}
        </div>
        ${p.description ? `<p class="sf-prod-desc">${esc(p.description)}</p>` : ''}
        ${kit}
        <div class="sf-form-group">
          <label>Tamanho / opção</label>
          <div class="sf-opt-row">${opts.map(o => { const a = avail(o); return `<label class="sf-opt ${a === 0 ? 'off' : ''}"><input type="radio" name="opt" value="${esc(o)}" ${a === 0 ? 'disabled' : ''} ${o === firstOk && a !== 0 ? 'checked' : ''}/><span>${esc(o)}</span></label>`; }).join('')}</div>
          <div class="sf-stock-hint" id="sfStockHint"></div>
        </div>
        ${(p.colors || []).length > 1 ? `<div class="sf-form-group"><label>Cor</label><select class="sf-select" name="color">${p.colors.map(c => `<option>${esc(c)}</option>`).join('')}</select></div>` : ''}
        <div class="sf-form-group">
          <label>Quantidade${p.limitPerOrder ? ` (máx. ${p.limitPerOrder} por pedido)` : ''}</label>
          <input class="sf-input" type="number" name="qty" min="1" value="1" inputmode="numeric" step="1" required />
        </div>
        <button type="submit" class="sf-btn sf-btn-primary" style="width:100%;margin-top:6px;" ${avail(firstOk) === 0 ? 'disabled' : ''}>Adicionar ao carrinho • ${fmtBRL(pi.final)}</button>
        <button type="button" class="sf-btn sf-btn-outline sf-btn-sm" id="sfShareProd" style="width:100%;margin-top:8px;">Copiar link do produto</button>
      </form>
    </div>
  `, (mRoot) => {
    const f = mRoot.querySelector('#addProdCartForm');
    const hint=()=>{const color=f.elements.color?.value||p.colors?.[0]||'';const radios=[...f.querySelectorAll('[name="opt"]')];for(const r of radios){const a=avail(r.value,color);r.disabled=a<=0;r.closest('label').classList.toggle('off',r.disabled);}if(!radios.some(r=>r.checked&&!r.disabled)){const r=radios.find(r=>!r.disabled);if(r)r.checked=true;else radios.forEach(r=>r.checked=false);}const o=radios.find(r=>r.checked)?.value,a=o?avail(o,color):0,max=Math.min(a,p.limitPerOrder?p.limitPerOrder-totalInCart():Infinity);f.qty.max=max===Infinity?'':Math.max(1,max);if(Number(f.qty.value)>max&&max>0)f.qty.value=max;f.querySelector('[type="submit"]').disabled=max<=0||state.storeConfig.isOnline===false;const photo=variantOf(p,o,color)?.photo;const main=mRoot.querySelector('#sfGalMain');if(main)main.src=photo||imgs[0]||'';mRoot.querySelector('#sfStockHint').textContent=a===Infinity?'Produzido sob encomenda':a===0?'Esgotado nesta cor':a<=5?'Só '+a+' disponível(is)':a+' disponíveis';};
    const updateTotal=()=>{const submit=f.querySelector('[type=submit]');submit.textContent=state.storeConfig.isOnline===false?'Loja pausada':'Adicionar ao carrinho • '+fmtBRL(pi.final*(Number(f.qty.value)||1));};hint();updateTotal();f.addEventListener('input',updateTotal);f.querySelectorAll('[name="opt"],[name="color"]').forEach(r=>r.addEventListener('change',hint));
    mRoot.querySelectorAll('[data-gal]').forEach(b => b.addEventListener('click', () => { mRoot.querySelector('#sfGalMain').src = imgs[+b.dataset.gal]; mRoot.querySelectorAll('[data-gal]').forEach(x => x.classList.toggle('active', x === b)); }));
    mRoot.querySelector('#sfBeSocio')?.addEventListener('click', (e) => { e.preventDefault(); closeModal(); openMemberAreaModal(); });
    mRoot.querySelector('#sfShareProd').addEventListener('click', () => { const url = `${location.origin}/?produto=${p.id}`; copyText(url,toast); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(f);
      const opt = fd.get('opt');
      if (!opt) { toast('Escolha um tamanho.'); return; }
      const color = fd.get('color') || (p.colors?.[0] || '');
      const qty=Number(fd.get('qty'));if(!Number.isSafeInteger(qty)||qty<1||state.storeConfig.isOnline===false){toast('Quantidade inválida ou loja pausada.');return;}
      if (qty > avail(opt,color)) { toast(`Só restam ${avail(opt,color)} unidade(s) de ${opt}.`); return; }
      if (p.limitPerOrder && qty + totalInCart() > p.limitPerOrder) { toast(`Limite de ${p.limitPerOrder} por pedido.`); return; }
      const existing = cart.find(it => it.id === p.id && it.option === opt && it.color === color);
      if (existing) existing.qty += qty;
      else cart.push({ id: p.id, name: p.name, img: variantOf(p,opt,color)?.photo||prodImg(p), option: opt, color, price: pi.final, qty });
      saveCart(); updateHeaderUI(); closeModal();
      toast(`${p.name} adicionado ao carrinho!`);
      openCartDrawer();
    });
  });
}
/* Botão "+" do card: produto de opção única entra direto no carrinho; com tamanhos ou cores, abre a escolha. */
function quickAdd(prodId) {
  const p = state.products.find(x => x.id === prodId && x.published);
  if (!p) { toast('Produto indisponível na loja.'); return; }
  const opts = optionList(p);
  if (opts.length !== 1 || (p.colors || []).length > 1) { openProductModal(prodId); return; }
  if (state.storeConfig.isOnline === false) { toast('A lojinha está pausada no momento.'); return; }
  const opt = opts[0], color = p.colors?.[0] || '';
  const inCart = cart.filter(it => it.id === p.id).reduce((s, it) => s + it.qty, 0);
  const s = stockOf(p, opt, color); const avail = s === Infinity ? Infinity : Math.max(0, s - inCart);
  if (avail < 1) { toast('Sem estoque disponível.'); return; }
  if (p.limitPerOrder && inCart + 1 > p.limitPerOrder) { toast(`Limite de ${p.limitPerOrder} por pedido.`); return; }
  const pi = priceInfo(p, isMemberLogged);
  const existing = cart.find(it => it.id === p.id && it.option === opt && it.color === color);
  if (existing) existing.qty += 1; else cart.push({ id: p.id, name: p.name, img: variantOf(p, opt, color)?.photo || prodImg(p), option: opt, color, price: pi.final, qty: 1 });
  saveCart(); updateHeaderUI(); toast(`${p.name} adicionado ao carrinho!`);
}
function saveCart() { try { localStorage.setItem('metralha_cart', JSON.stringify(cart)); } catch { toast('Sua sacola está disponível nesta página, mas não pôde ser salva neste navegador.'); } }

function openCartDrawer() {
  const backdrop = document.getElementById('sfCartBackdrop');
  const drawer = document.getElementById('sfCartDrawer');
  const review=cartReview(), subtotal=review.subtotal;
  const offline = state.storeConfig.isOnline === false;
  drawer.innerHTML = `
    <div class="sf-drawer-head">
      <strong style="font-family:var(--font-display);font-size:17px;color:var(--navy);">Seu carrinho (${cart.reduce((s, i) => s + i.qty, 0)})</strong>
      <button style="font-size:20px;" id="closeCartBtn">✕</button>
    </div>
    <div class="sf-drawer-body">
      ${cart.length === 0 ? `<div style="text-align:center;padding:40px 10px;color:var(--text-light);"><p style="margin-bottom:14px;">Seu carrinho está vazio.</p><button class="sf-btn sf-btn-navy sf-btn-sm" id="cartGoShop">Explorar a loja</button></div>` : review.rows.map(({it,p,unit:up,issue,changed}, idx) => { const st = p?stockOf(p,it.option,hasVariantStock(p)?it.color:undefined):0;const matching=cart.filter(x=>x.id===it.id&&x.option===it.option&&(!hasVariantStock(p||{})||x.color===it.color)).reduce((n,x)=>n+x.qty,0);const totalQty=cart.filter(x=>x.id===it.id).reduce((n,x)=>n+x.qty,0); return `
        <div style="display:flex;gap:12px;align-items:center;border-bottom:1px solid var(--border);padding-bottom:12px;">
          ${it.img ? `<img src="${esc(it.img)}" alt="${esc(it.name)}" style="width:62px;height:62px;object-fit:cover;border-radius:8px;border:1px solid var(--border);" />` : `<div class="sf-prod-noimg" style="width:62px;height:62px;font-size:26px;">${p?.emoji || '🦁'}</div>`}
          <div style="flex:1;min-width:0;">
            <strong style="font-size:13px;color:var(--navy);display:block;">${esc(it.name)}</strong>
            <span style="font-size:12px;color:var(--text-light);">${esc(it.option)}${it.color ? ` • ${esc(it.color)}` : ''}${p?.stockControl===false?' • Sob encomenda':''}</span>
            ${issue?`<div class="sf-cart-warning">${esc(issue)}</div>`:''}${changed&&!issue?'<div class="sf-small">Preço atualizado</div>':''}<div style="display:flex;align-items:center;justify-content:space-between;margin-top:6px;gap:4px;flex-wrap:wrap;">
              <strong class="tabular" style="color:var(--red);">${fmtBRL(up * it.qty)}</strong>
              <div style="display:flex;align-items:center;gap:6px;">
                <button class="sf-btn sf-btn-outline sf-btn-sm" style="padding:2px 8px;" aria-label="Diminuir quantidade" data-cart-dec="${idx}">−</button>
                <span class="tabular" style="font-weight:700;">${it.qty}</span>
                <button class="sf-btn sf-btn-outline sf-btn-sm" style="padding:2px 8px;" aria-label="Aumentar quantidade" data-cart-inc="${idx}" ${issue||matching >= st || (p?.limitPerOrder && totalQty >= p?.limitPerOrder) ? 'disabled' : ''}>+</button>
              </div>
            </div><button type="button" class="sf-remove-line" data-cart-remove="${idx}">Remover</button>
          </div>
        </div>`; }).join('')}
    </div>
    ${cart.length > 0 ? `
      <div class="sf-drawer-foot">
        ${review.valid && !isMemberLogged && cart.some(it => priceInfo(state.products.find(x => x.id === it.id), true).final < unitPrice(state.products.find(x => x.id === it.id))) ? `<div class="sf-cart-tip">Associados pagariam ${fmtBRL(cart.reduce((s, it) => s + priceInfo(state.products.find(x => x.id === it.id), true).final * it.qty, 0))} neste carrinho.</div>` : ''}
        <div style="display:flex;justify-content:space-between;margin-bottom:12px;font-size:16px;">
          <span>Subtotal</span><strong class="tabular" style="color:var(--navy);">${fmtBRL(subtotal)}</strong>
        </div>
        ${!review.valid?'<p class="sf-cart-warning">Ajuste os itens indisponíveis antes de continuar.</p>':''}<button class="sf-btn sf-btn-primary" id="openCheckoutBtn" style="width:100%;" ${offline||!review.valid ? 'disabled' : ''}>${offline ? 'Loja pausada no momento' : 'Finalizar compra'}</button>
      </div>
    ` : ''}
  `;
  backdrop.classList.remove('hidden');
  drawer.querySelector('#closeCartBtn').addEventListener('click', () => backdrop.classList.add('hidden'));
  backdrop.onclick = (e) => { if (e.target === backdrop) backdrop.classList.add('hidden'); };
  drawer.querySelector('#cartGoShop')?.addEventListener('click', () => { backdrop.classList.add('hidden'); setTab('loja'); });
  drawer.querySelectorAll('[data-cart-inc]').forEach(b => b.addEventListener('click', () => { cart[b.dataset.cartInc].qty += 1; saveCart(); updateHeaderUI(); openCartDrawer(); }));
  drawer.querySelectorAll('[data-cart-remove]').forEach(b=>b.onclick=()=>{cart.splice(Number(b.dataset.cartRemove),1);saveCart();updateHeaderUI();openCartDrawer();});
  drawer.querySelectorAll('[data-cart-dec]').forEach(b => b.addEventListener('click', () => {
    const idx = Number(b.dataset.cartDec);
    if (cart[idx].qty > 1) cart[idx].qty -= 1; else cart.splice(idx, 1);
    saveCart(); updateHeaderUI(); openCartDrawer();
  }));
  drawer.querySelector('#openCheckoutBtn')?.addEventListener('click', () => {
    backdrop.classList.add('hidden');
    openCheckoutModal();
  });
}

function openCheckoutModal() {
  const review=cartReview();if(!review.valid||state.storeConfig.isOnline===false){toast('Revise os itens antes de finalizar.');openCartDrawer();return;}
  const sc = state.storeConfig;
  const needsProof = !sc.autoPix || sc.requireApproval;
  let couponState = { ok: false, discount: 0, msg: '' };
  const askedCoupons = new Set();
  const subtotal = cartSubtotal();
  const draw = () => {
    const total = Math.max(0, subtotal - couponState.discount);
    return `
    <form id="sfCheckoutForm">
      <div class="sf-checkout-steps"><span class="active" data-step="1">1. Seus dados</span><span data-step="2">2. Pagamento</span></div><div class="sf-demo-notice">Ambiente de demonstração. Nenhum valor será cobrado.</div>
      <div style="background:var(--surface);padding:12px 14px;border-radius:10px;margin-bottom:14px;font-size:13px;">
        <strong>Resumo (${(() => { const n = cart.reduce((s, i) => s + i.qty, 0); return `${n} ${n === 1 ? "item" : "itens"}`; })()})${isMemberLogged ? ' • preço de associado' : ''}:</strong>
        <div style="margin-top:6px;color:var(--text-muted);">${cart.map(it => `${it.qty}x ${esc(it.name)} (${esc(it.option)}${it.color?' • '+esc(it.color):''}) — ${fmtBRL(unitPrice(state.products.find(x => x.id === it.id)) * it.qty)}`).join('<br/>')}</div>
        <div style="margin-top:8px;display:flex;justify-content:space-between;"><span>Subtotal</span><span class="tabular">${fmtBRL(subtotal)}</span></div>
        <div id="sfCpLine" style="display:${couponState.ok ? 'flex' : 'none'};justify-content:space-between;color:#15803d;"><span>Cupom</span><span class="tabular">− ${fmtBRL(couponState.discount)}</span></div>
        <div style="margin-top:4px;font-size:16px;font-weight:800;color:var(--navy);display:flex;justify-content:space-between;">Total <span class="tabular" id="sfTotal">${fmtBRL(total)}</span></div>
      </div>
      <div id="sfCheckoutData">
      <div class="sf-grid-2">
        <div class="sf-form-group"><label>Nome completo *</label><input class="sf-input" name="buyer" required minlength="3" autocomplete="name" placeholder="Seu nome" value="${esc(sessionMember(state)?.name || '')}" /></div>
        <div class="sf-form-group"><label>WhatsApp *</label><input class="sf-input" name="whatsapp" type="tel" inputmode="tel" autocomplete="tel" required placeholder="(65) 99999-9999" value="${esc(sessionMember(state)?.phone || '')}" /></div>
      </div>
      <div class="sf-grid-2">
        <div class="sf-form-group"><label>E-mail</label><input class="sf-input" type="email" name="email" autocomplete="email" placeholder="Seu e-mail (opcional)" value="${esc(sessionMember(state)?.email || '')}" /></div>
        <div class="sf-form-group"><label>CPF</label><input class="sf-input" name="cpf" inputmode="numeric" placeholder="Opcional" value="${esc(sessionMember(state)?.cpf || '')}" /></div>
      </div>
      <div class="sf-form-group"><label>Cupom</label><div style="display:flex;gap:6px;"><input class="sf-input" name="coupon" id="sfCoupon" placeholder="Código do cupom" style="text-transform:uppercase;flex:1;" /><button type="button" class="sf-btn sf-btn-outline sf-btn-sm" id="sfCpApply">Aplicar</button></div><div id="sfCpMsg" class="sf-stock-hint"></div></div>
      <div class="sf-checkout-actions"><button type="button" class="sf-btn sf-btn-outline" id="sfBackCart">Voltar ao carrinho</button><button type="button" class="sf-btn sf-btn-primary" id="sfNextPay">Continuar</button></div></div>
      <div id="sfCheckoutPayment" hidden>
      <div class="sf-form-group"><label>Pagamento</label>
        <div class="sf-pay-opts"><label class="sf-opt"><input type="radio" name="payment" value="Pix" checked/><span>Pix</span></label>${sc.acceptCard !== false ? `<label class="sf-opt"><input type="radio" name="payment" value="Cartão de crédito"/><span>Cartão${sc.maxInstallments > 1 ? ` (até ${sc.maxInstallments}x)` : ''}</span></label>` : ''}</div>
      </div>
      <div id="sfPayBox"></div>
      <p style="font-size:12px;color:var(--text-light);margin:10px 0 14px;">📦 ${esc(sc.pickupInstructions || `Retirada combinada pelo WhatsApp ${BRAND.whatsapp}.`)}</p>
      <p style="font-size:11px;color:var(--text-light);margin-bottom:10px;">Vendido por ${esc(sc.sellerName || '')}${sc.cnpj ? ` • CNPJ ${esc(sc.cnpj)}` : ''}. Ao confirmar, você aceita a <a href="#" data-pol="trocas">política de trocas</a> e a <a href="#" data-pol="reembolso">de reembolso</a>.</p>
      <div class="sf-checkout-actions"><button type="button" class="sf-btn sf-btn-outline" id="sfBackData">Voltar</button><button type="submit" class="sf-btn sf-btn-primary" id="sfConfirmOrder">Confirmar pedido simulado</button></div><div id="sfCheckoutError" role="alert" class="sf-cart-warning"></div></div>
    </form>`;
  };
  openModal('Finalizar pedido — Loja Metralha', draw(), (mRoot) => {
    const f = mRoot.querySelector('#sfCheckoutForm');
    const payBox = () => {
      const pay = f.querySelector('[name="payment"]:checked').value; const total = Math.max(0, subtotal - couponState.discount);
      mRoot.querySelector('#sfPayBox').innerHTML = pay === 'Pix'
        ? `<div class="sf-pix-box"><div style="font-size:12.5px;"><strong>Pix de demonstração</strong><br/>${sc.autoPix && !sc.requireApproval ? 'A aprovação será simulada automaticamente.' : 'Anexe somente um arquivo fictício para simular a conferência pela diretoria.'}<br/>Valor: <strong>${fmtBRL(total)}</strong></div></div>${needsProof ? '<div class="sf-form-group"><label>Comprovante *</label><input class="sf-input" type="file" name="proof" accept="image/*,application/pdf" required/></div>' : ''}`
        : `<div class="sf-form-group"><label>Parcelas</label><select class="sf-select" name="inst">${Array.from({ length: sc.maxInstallments || 1 }, (_, i) => `<option value="${i + 1}">${installmentLabel(total, i + 1)}</option>`).join('')}</select><div class="sf-stock-hint">Pagamento com cartão simulado. Integração PagBank futura; não informe dados bancários.</div></div>`;
    };
    payBox(); f.querySelectorAll('[name="payment"]').forEach(r => r.addEventListener('change', payBox));
    mRoot.querySelectorAll('[data-pol]').forEach(a => a.addEventListener('click', (e) => { e.preventDefault(); window.open(`/?aba=atletica&politica=${a.dataset.pol}`, '_blank'); }));
    const apply = () => {
      const key = (f.cpf.value || f.whatsapp.value || f.email.value).replace(/\W/g, '');
      // O cupom é conferido um a um no servidor; a lista de cupons não vai para o navegador.
      const typed = f.coupon.value.trim().toUpperCase();
      if (typed.length > 2 && !askedCoupons.has(typed)) {
        askedCoupons.add(typed);
        fetchCoupon(typed).then(c => { if (c) { state.coupons = [...(state.coupons || []).filter(x => x.id !== c.id), c]; apply(); } }).catch(() => askedCoupons.delete(typed));
      }
      couponState = f.coupon.value.trim() ? validateCoupon(state, f.coupon.value, subtotal, key) : { ok: false, discount: 0, msg: '' };
      if (!couponState.ok) couponState.discount = 0;
      mRoot.querySelector('#sfCpMsg').textContent = couponState.msg || '';
      mRoot.querySelector('#sfCpMsg').style.color = couponState.ok ? '#15803d' : 'var(--red)';
      mRoot.querySelector('#sfCpLine').style.display = couponState.ok ? 'flex' : 'none';
      mRoot.querySelector('#sfCpLine span:last-child').textContent = '− ' + fmtBRL(couponState.discount);
      mRoot.querySelector('#sfTotal').textContent = fmtBRL(Math.max(0, subtotal - couponState.discount));
      payBox();
    };
    let step=1,busy=false;
    const setStep=n=>{step=n;mRoot.querySelector('#sfCheckoutData').hidden=n!==1;mRoot.querySelector('#sfCheckoutPayment').hidden=n!==2;mRoot.querySelectorAll('[data-step]').forEach(el=>el.classList.toggle('active',Number(el.dataset.step)===n));const proof=f.querySelector('[name=proof]');if(proof)proof.required=n===2&&needsProof;mRoot.querySelector('.sf-modal').scrollTop=0;};
    const validateData=()=>{for(const input of mRoot.querySelectorAll('#sfCheckoutData input'))if(!input.reportValidity())return false;if(f.buyer.value.trim().length<3||!/^\d{10,11}$/.test(f.whatsapp.value.replace(/\D/g,''))){toast('Informe nome e WhatsApp com DDD (10 ou 11 dígitos).');return false;}if(f.cpf.value.trim()&&f.cpf.value.replace(/\D/g,'').length!==11){toast('Informe 11 dígitos no CPF ou deixe vazio.');return false;}return true;};
    mRoot.querySelector('#sfCpApply').addEventListener('click', apply);
    mRoot.querySelector('#sfBackCart').onclick=()=>{closeModal();openCartDrawer();};
    mRoot.querySelector('#sfNextPay').onclick=()=>{if(!validateData())return;apply();if(f.coupon.value.trim()&&!couponState.ok){toast('Corrija ou remova o cupom.');return;}setStep(2);};
    mRoot.querySelector('#sfBackData').onclick=()=>setStep(1);setStep(1);
    f.addEventListener('submit', async e => {
      e.preventDefault();if(step!==2||busy)return;
      if (state.storeConfig.isOnline === false) { toast('A loja está pausada no momento.'); return; }
      const current=cartReview();if(!current.valid||current.subtotal!==subtotal){toast('O carrinho mudou. Revise e confirme novamente.');closeModal();openCartDrawer();return;}
      const fd = new FormData(f);
      const pay = fd.get('payment');
      const pending = pay === 'Pix' ? needsProof : !!sc.requireApproval;
      const next=structuredClone(state);let order;
      try {
        order = buildShopOrder(next, { lines: cartLines(), buyer: String(fd.get('buyer')).trim(), whatsapp: String(fd.get('whatsapp')).trim(), email: fd.get('email') || '', cpf: fd.get('cpf') || '', isSocio: isMemberLogged, couponCode: fd.get('coupon') || '', channel: 'Online', payment: pay === 'Pix' ? 'Pix' : `Cartão ${fd.get('inst') || 1}x`, status: pending ? 'Pendente' : 'Aprovado' });
      } catch (err) { toast(err.message); return; }
      if(Math.abs(order.total-Math.max(0,subtotal-couponState.discount))>0.009){toast('O valor mudou. Confira o cupom e confirme novamente.');setStep(1);apply();return;}
      const proofFile = fd.get('proof');const submit=mRoot.querySelector('#sfConfirmOrder'),error=mRoot.querySelector('#sfCheckoutError');
      if(proofFile?.size>3*1048576){error.textContent='O comprovante deve ter até 3 MB.';return;}
      busy=true;submit.disabled=true;submit.textContent='Registrando pedido…';error.textContent='';
      try{
        if(proofFile&&proofFile.size)order.proof=/^image\//.test(proofFile.type)?await compressImage(proofFile,1200):await readFileAsDataUrl(proofFile);
        if(state.storeConfig.isOnline===false)throw Error('Loja pausada.');
        commitShopOrder(next,order,1);order.demoPayment=true;
        if(!pending)recordSalePayment(next,{pay:order.payment,amount:order.total,desc:'Lojinha #'+order.code+' — '+order.buyer,category:'Vendas Lojinha',origin:'shop:'+order.id,proof:order.proof||'',notes:'Pagamento de demonstração'});
        next.orders.unshift(order);
        if(!saveState(next))throw Error('Não foi possível salvar. Recarregue a página; seu carrinho será mantido.');
        Object.assign(state,next);
      }catch(err){error.textContent=err.message||'Não foi possível concluir o pedido.';busy=false;submit.disabled=false;submit.textContent='Confirmar pedido simulado';return;}
      logPublicOrder(order);
      try { const mine = JSON.parse(localStorage.getItem('metralha_my_orders') || '[]'); mine.unshift(order.id); localStorage.setItem('metralha_my_orders', JSON.stringify(mine.slice(0, 30))); } catch {}
      cart = []; saveCart();
      updateHeaderUI();
      openModal(pending ? 'Pedido recebido!' : 'Pedido confirmado!', `<div style="text-align:center;"><div style="font-size:42px;">${pending ? '⏳' : '🦁'}</div><p style="margin:8px 0;">Pedido <strong>#${esc(order.code)}</strong> • ${fmtBRL(order.total)}</p><p style="font-size:13px;color:var(--text-muted);">${pending ? 'Pedido de teste aguardando conferência.' : 'Pagamento simulado aprovado; nenhum valor cobrado.'} ${esc(sc.pickupInstructions || '')}</p><div style="background:var(--surface);border-radius:10px;padding:10px;margin:12px 0;font-size:12.5px;text-align:left;">${esc(order.items)}</div><a class="sf-btn sf-btn-primary" target="_blank" rel="noopener" style="text-decoration:none;display:inline-block;" href="https://wa.me/55${String(sc.sellerPhone || BRAND.whatsapp).replace(/\D/g, '')}?text=${encodeURIComponent(`Olá! Fiz o pedido #${order.code} na Lojinha Metralha (${order.items}) e quero combinar a retirada.`)}">Combinar retirada no WhatsApp</a><button class="sf-btn sf-btn-outline" id="sfReceiptOrders" style="width:100%;margin-top:8px;">Meus pedidos</button><button class="sf-btn sf-btn-outline sf-btn-sm" id="sfReceiptCopy" style="width:100%;margin-top:8px;">Copiar número do pedido</button></div>`,m=>{m.querySelector('#sfReceiptOrders').onclick=()=>{closeModal();openAccount(accountApi(),'compras');};m.querySelector('#sfReceiptCopy').onclick=()=>copyText(String(order.code),toast);});
      render();
    });
  });
}

function openPublicForm(fid) {
  const f = state.forms.find(x => x.id === fid || x.slug === fid); if (!f) { toast('Formulário não encontrado.'); return; }
  if (!formOpen(f)) { openModal(esc(f.title), `<p style="color:var(--text-muted);">Este formulário não está recebendo respostas no momento.</p>`); return; }
  openModal(esc(f.title), `<form id="sfPubFrm">${/^#[0-9a-f]{6}$/i.test(f.color||'')?`<div style="height:5px;background:${f.color};border-radius:6px;margin-bottom:12px"></div>`:''}<p style="font-size:13px;color:var(--text-muted);margin-bottom:12px;white-space:pre-line;">${esc(f.description)}</p>${formFieldsHtml(f, 'sf-input')}<button type="submit" class="sf-btn sf-btn-primary" style="width:100%;">Enviar resposta</button></form>`, (mRoot) => {
    const form=mRoot.querySelector('#sfPubFrm');bindFormLogic(f,form);let sending=false;form.addEventListener('submit', async e => {
      e.preventDefault();
      if(sending)return;if(!formOpen(f))return toast('Formulário fechado ou limite atingido.');
      sending=true;const button=form.querySelector('[type=submit]');button.disabled=true;let answers;
      try{answers=await readFormAnswers(f,form,compressImage);}catch(err){sending=false;button.disabled=false;return toast(err.message,'error');}
      if(!formOpen(f)){sending=false;button.disabled=false;return toast('Formulário fechado ou limite atingido.');}
      f.responses = f.responses || [];
      const response={ id: 'r-' + Date.now(), date: new Date().toLocaleString('pt-BR').slice(0, 17), submittedAt:new Date().toISOString(), answers };
      f.responses.unshift(response);f.responsesCount=realResponses(f).length;
      if(!saveState(state)){f.responses.shift();f.responsesCount=realResponses(f).length;sending=false;button.disabled=false;return toast('Resposta não salva. Recarregue e tente novamente.');}
      logFormResponse(f.id, f.title, Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, String(v).startsWith('data:') ? '(arquivo)' : v])));
      closeModal(); toast('Resposta enviada. Obrigado!');
    });
  });
}

function openInfoModal(kind) {
  openModal(POLICY_TITLES[kind] || 'Informações', policyHtml(kind, BRAND, state));
}

function openMemberAreaModal() { openAccount(accountApi()); }

function setTab(tab) {
  openModalidade = '';
  openEventId = '';
  openTripId = '';
  currentTab = tab;
  document.getElementById('sfNav').classList.remove('open');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  render();
}

/* Início: próximos rolês e a próxima viagem, com contagem regressiva. */
/* Página Links (?aba=links): a "link na bio" do Instagram, com os atalhos que mais vendem e os links editados no painel. */
function linksPageHtml() {
  const sc = state.storeConfig || {};
  const ev = (state.events || []).filter(e => e.published !== false && !e.cancelled && eventStatus(e) === 'Próximo').sort((a, b) => new Date(a.startAt) - new Date(b.startAt))[0];
  const trip = (state.trips || []).filter(t => t.published !== false && !t.cancelled && tripStatus(t) === 'Próxima' && salesOpen(t)).sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)))[0];
  const featured = [
    ev ? { ico: '🎟️', t: ev.name, s: `${eventDateLabel(ev)} • garanta seu ingresso`, attr: `data-lk-ev="${esc(ev.id)}"`, hot: true } : null,
    trip ? { ico: '🚌', t: trip.name, s: `${tripDateLabel(trip)} • inscrições abertas`, attr: `data-lk-trip="${esc(trip.id)}"`, hot: !ev } : null,
    { ico: '🛍️', t: 'Lojinha oficial', s: `${(state.products || []).filter(p => p.published !== false).length} produtos • associado tem desconto`, attr: 'data-sf-tab="loja"' },
    { ico: '🦁', t: 'Seja associado', s: 'Desconto na loja, nos eventos e nas viagens', attr: 'data-sf-tab="associado"' },
    { ico: '🏅', t: 'Modalidades e Bateria', s: 'Horários dos treinos e como entrar', attr: 'data-sf-tab="modalidades"' }
  ].filter(Boolean);
  const custom = (sc.publicLinks || []).filter(l => l.url);
  const so = BRAND.socials || {};
  const socials = [['Instagram', so.instagram, '📸'], ['TikTok', so.tiktok, '🎵'], ['YouTube', so.youtube, '▶️'], ['X', so.x, '✖️'], ['Facebook', so.facebook, '👍'], ['WhatsApp', BRAND.whatsappLink, '💬']].filter(x => x[1]);
  return `<section class="sf-section lk-page"><div class="lk-wrap">
    <div class="lk-head"><img class="lk-crest" src="${esc(sc.logoImg || BRAND.favicon)}" alt="Metralha"/><h1>Atlética Metralha</h1><p>A.A.A.P.H.K. • Medicina UFMT • SELVA! 🦁</p></div>
    <div class="lk-list">${featured.map(f => `<button class="lk-btn ${f.hot ? 'hot' : ''}" ${f.attr}><span class="lk-ico">${f.ico}</span><span class="lk-txt"><strong>${esc(f.t)}</strong><span>${esc(f.s)}</span></span><span class="lk-arrow">→</span></button>`).join('')}
    ${custom.map(l => `<a class="lk-btn" href="${esc(l.url)}" target="_blank" rel="noopener"><span class="lk-ico">🔗</span><span class="lk-txt"><strong>${esc(l.title)}</strong></span><span class="lk-arrow">↗</span></a>`).join('')}</div>
    <div class="lk-socials">${socials.map(([n, u, i]) => `<a href="${esc(u)}" target="_blank" rel="noopener" aria-label="${n}" title="${n}">${i}</a>`).join('')}</div>
    <button class="lk-share" id="lkShare">Compartilhar esta página</button>
  </div></section>`;
}

function homeAgendaHtml() {
  const now = new Date();
  const evs = (state.events || []).filter(e => e.published !== false && !e.cancelled && eventStatus(e) === 'Próximo').sort((a, b) => new Date(a.startAt) - new Date(b.startAt)).slice(0, 3);
  const trip = (state.trips || []).filter(t => t.published !== false && !t.cancelled && tripStatus(t) === 'Próxima').sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)))[0];
  if (!evs.length && !trip) return '';
  const days = (d) => Math.max(0, Math.ceil((d - now) / 864e5));
  const evMin = (e) => { const ps = (e.ticketTypes || []).map(t => currentLot(t, 'online')).filter(Boolean).map(l => Number(l.price)); return ps.length ? Math.min(...ps) : null; };
  const bg = (img, pos, fit) => img ? `background-image:url('${esc(img)}')${pos && fit !== 'contain' ? `;background-position:${esc(pos)}` : ''}${fit === 'contain' ? ';background-size:contain;background-repeat:no-repeat;background-color:#150c3d' : ''}` : '';
  const tripMin = trip ? (() => { const pk = (trip.packages || []).filter(p => p.active !== false); return pk.length ? Math.min(...pk.map(p => pkgPrice(p, isMemberLogged))) : null; })() : null;
  return `<section class="sf-section" data-hs="agenda">
    <div class="sf-container">
      <div class="sf-heading"><div class="sf-eyebrow">${S('agenda.eyebrow')}</div><h2>${S('agenda.title')}</h2><p>${S('agenda.sub')}</p></div>
      ${trip ? `<div class="home-trip" data-home-trip="${esc(trip.id)}" style="${bg(trip.image, trip.imagePos, trip.imageFit)}">
        <div class="home-trip-shade"></div>
        <div class="home-trip-body"><span class="sf-trip-kind">${esc(trip.kind || 'Viagem')}</span><h3>${esc(trip.name)}</h3><div>${esc(tripDateLabel(trip))}${trip.city ? ` • 📍 ${esc(trip.city)}` : ''}</div>
          <div class="home-trip-cta">${trip.startDate ? `<span class="home-count"><strong>${days(new Date(trip.startDate + 'T12:00:00'))}</strong> dias</span>` : ''}${salesOpen(trip) ? `<span class="sf-btn sf-btn-primary sf-btn-sm">Garantir vaga${tripMin ? ` • a partir de ${fmtBRL(tripMin)}` : ''} →</span>` : '<span class="sf-btn sf-btn-outline sf-btn-sm">Inscrições em breve</span>'}</div></div>
      </div>` : ''}
      ${evs.length ? `<div class="sf-grid-3 home-ev-grid n${evs.length}" style="margin-top:${trip ? 18 : 0}px;">${evs.map(e => { const d = new Date(e.startAt); const min = evMin(e); return `<article class="sf-card home-ev" data-home-ev="${esc(e.id)}"><div class="home-ev-img ${e.image ? '' : 'ph-stripes'}" style="${bg(e.image, e.imagePos)}">${e.image ? '' : `<span class="ph-name">${esc(e.name)}</span>`}<span class="home-ev-date"><strong>${d.getDate()}</strong>${d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</span></div><div class="home-ev-body"><h3>${esc(e.name)}</h3><div class="sf-small">${esc(eventDateLabel(e))}${e.location ? ` • ${esc(e.location)}` : ''}</div><div class="home-ev-foot">${min !== null ? `<span>a partir de <strong>${fmtBRL(min)}</strong></span>` : '<span class="sf-small">Ingressos em breve</span>'}<span class="sf-link">${days(d) === 0 ? 'É hoje!' : `em ${days(d)} dia${days(d) > 1 ? 's' : ''}`} →</span></div></div></article>`; }).join('')}</div>` : ''}
      <div style="text-align:center;margin-top:22px;"><button class="sf-btn sf-btn-navy" data-sf-tab="eventos">Ver todos os eventos →</button></div>
    </div>
  </section>`;
}


/* ---- Construtor do site: menu, páginas e blocos criados pela diretoria ---- */
function renderNav() {
  const nav = document.getElementById('sfNav'); if (!nav) return;
  const html = navItems(state).filter(n => !n.hidden || IS_PREVIEW).map(n => `<button class="sf-nav-link${n.id === currentTab ? ' active' : ''}${n.hidden ? ' nav-off' : ''}" ${n.kind === 'link' ? `data-sf-url="${esc(n.url)}"` : `data-sf-tab="${esc(n.id)}"`}${IS_PREVIEW ? ` data-sck="N:${esc(n.id)}"` : ''}>${esc(n.label)}</button>`).join('');
  if (nav.dataset.sig !== html) { nav.dataset.sig = html; nav.innerHTML = html; }
}
const blockFn = () => ({
  wa: BRAND.whatsappLink || 'https://wa.me/556599646528',
  products: (b) => { const n = Math.max(1, Math.min(12, Number(b.n) || 4)); const l = state.products.filter(p => p.published && (!b.cat || p.category === b.cat)).sort((a, c) => (c.featured ? 1 : 0) - (a.featured ? 1 : 0) || (a.sortOrder ?? 0) - (c.sortOrder ?? 0)).slice(0, n); return l.length ? `<div class="sf-prod-grid">${l.map(renderProductCard).join('')}</div>` : '<div class="blk-empty">🛍️ Nenhum produto publicado nessa categoria</div>'; },
  events: (b) => { const n = Math.max(1, Math.min(9, Number(b.n) || 3)); const l = (state.events || []).filter(e => e.published !== false && !e.cancelled && eventStatus(e) === 'Próximo').sort((a, c) => new Date(a.startAt) - new Date(c.startAt)).slice(0, n); return l.length ? `<div class="sf-grid-3">${l.map(e => `<article class="sf-card home-ev" data-home-ev="${esc(e.id)}"><div class="home-ev-img ${e.image ? '' : 'ph-stripes'}" style="${e.image ? `background-image:url('${esc(e.image)}')` : ''}">${e.image ? '' : `<span class="ph-name">${esc(e.name)}</span>`}</div><div style="padding:12px 14px;"><strong>${esc(e.name)}</strong><div class="sf-small">${esc(eventDateLabel(e))}</div></div></article>`).join('')}</div>` : '<div class="blk-empty">🎟️ Nenhum evento próximo no momento</div>'; },
  trips: (b) => { const n = Math.max(1, Math.min(9, Number(b.n) || 3)); const l = (state.trips || []).filter(t => t.published !== false && !t.cancelled && tripStatus(t) === 'Próxima').sort((a, c) => String(a.startDate).localeCompare(String(c.startDate))).slice(0, n); return l.length ? `<div class="sf-grid-3">${l.map(t => `<article class="sf-card home-ev" data-home-trip="${esc(t.id)}"><div class="home-ev-img ${t.image ? '' : 'ph-stripes'}" style="${t.image ? `background-image:url('${esc(t.image)}')` : ''}">${t.image ? '' : `<span class="ph-name">${esc(t.name)}</span>`}</div><div style="padding:12px 14px;"><strong>${esc(t.name)}</strong><div class="sf-small">${esc(tripDateLabel(t))}</div></div></article>`).join('')}</div>` : '<div class="blk-empty">🚌 Nenhuma viagem próxima no momento</div>'; },
  plans: () => { const l = (state.plans || []).filter(pl => pl.active !== false && pl.showOnStore !== false && pl.published !== false).sort((a, c) => (a.sortOrder ?? 0) - (c.sortOrder ?? 0)); return `<div class="sf-grid-3">${l.map(pl => `<div class="sf-card" style="padding:16px;"><h3 style="font-family:var(--font-display);color:var(--navy);">${esc(pl.name)}</h3><div class="sf-plan-price tabular">${fmtBRL(planPrice(pl))}</div><button class="sf-btn sf-btn-primary" style="width:100%;margin-top:10px;" data-join-plan="${pl.id}">Quero me associar</button></div>`).join('')}</div>`; }
});
function layoutHome(main) {
  const order = homeOrder(state), hidden = state.siteHome?.hidden || {}; const els = {};
  main.querySelectorAll(':scope > [data-hs]').forEach(e => { els[e.dataset.hs] = e; });
  order.forEach(id => { const e = els[id]; if (!e) return; if (hidden[id] && !IS_PREVIEW) { e.remove(); return; } if (hidden[id]) e.classList.add('hs-hidden'); if (IS_PREVIEW) e.setAttribute('data-sck', `H:${id}`); main.appendChild(e); });
}
function applyBlocks(main) {
  const cp = findPage(state, currentTab);
  if (cp) {
    main.innerHTML = `<div class="blk-page">${blocksHtml(cp.blocks, (i) => `B:${cp.id}:blocks:${i}`, blockFn()) || (IS_PREVIEW ? '<section class="sf-section"><div class="sf-container"><div class="blk-empty">✨ Página vazia. Use "Adicionar bloco" no painel à esquerda.</div></div></section>' : '<section class="sf-section"><div class="sf-container"><div class="sf-heading"><h2>Em breve</h2></div></div></section>')}</div>`;
    return;
  }
  if (!isBuiltinTab(currentTab) || openEventId || openTripId || openModalidade) return;
  if (currentTab === 'inicio') layoutHome(main);
  const ex = extraOf(state, currentTab);
  if (ex.top?.length) main.insertAdjacentHTML('afterbegin', blocksHtml(ex.top, (i) => `B:${currentTab}:top:${i}`, blockFn()));
  if (ex.bottom?.length) main.insertAdjacentHTML('beforeend', blocksHtml(ex.bottom, (i) => `B:${currentTab}:bottom:${i}`, blockFn()));
}

let lastScreen = '';
function render() {
  applySiteContent(state);
  renderNav();
  syncUrl();
  updateHeaderUI();
  const main = document.getElementById('sfMain');
  const screen = [currentTab, openEventId, openTripId, openModalidade].join('/');
  main.classList.toggle('is-still', screen === lastScreen);
  lastScreen = screen;
  const pubProducts = state.products.filter(p => p.published).sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const offlineBanner = state.storeConfig.isOnline === false ? '<div class="sf-offline">A lojinha está pausada no momento. Você pode ver os produtos, mas os pedidos voltam em breve.</div>' : '';

  if (currentTab === 'inicio') {
    main.innerHTML = `
      <nav class="sf-atalhos" aria-label="Atalhos">${[['loja', 'Comprar'], ['eventos', 'Ingressos'], ['associado', 'Ser sócio'], ['modalidades', 'Treinos']].filter(([id]) => !navItems(state).some(n => n.id === id && n.hidden)).map(([id, nome]) => `<button type="button" data-sf-tab="${id}">${nome}</button>`).join('')}</nav>
      <section class="sf-container" data-hs="hero">
        <div class="hero-trio">
          <div class="hero-tile" data-sf-tab="associado">
            <img${mk('hero1.img')}${fxImg(fxKey(state, 'hero1.img'))} src="${esc(SCV(state, 'hero1.img') || BRAND.banners.heroAssoc)}" alt="Planos de Associação 2026" />
            <div class="hero-tile-overlay">
              <span class="hero-tile-tag">${S('hero1.tag')}</span>
              <h2>${S('hero1.title')}</h2>
              <span class="sf-btn sf-btn-primary sf-btn-sm">${S('hero1.btn')}</span>
            </div>
          </div>
          <div class="hero-tile" data-sf-tab="loja">
            <img${mk('hero2.img')}${fxImg(fxKey(state, 'hero2.img'))} src="${esc(SCV(state, 'hero2.img') || BRAND.banners.heroLoja)}" alt="Loja Oficial Metralha" />
            <div class="hero-tile-overlay">
              <span class="hero-tile-tag">${S('hero2.tag')}</span>
              <h2>${S('hero2.title')}</h2>
              <span class="sf-btn sf-btn-primary sf-btn-sm">${S('hero2.btn')}</span>
            </div>
          </div>
          <div class="hero-tile" data-sf-tab="modalidades">
            <img${mk('hero3.img')}${fxImg(fxKey(state, 'hero3.img'))} src="${esc(SCV(state, 'hero3.img') || BRAND.banners.heroBateria)}" alt="Bateria Metralha" />
            <div class="hero-tile-overlay">
              <span class="hero-tile-tag">${S('hero3.tag')}</span>
              <h2>${S('hero3.title')}</h2>
              <span class="sf-btn sf-btn-primary sf-btn-sm">${S('hero3.btn')}</span>
            </div>
          </div>
        </div>
      </section>

      <section class="sf-container" data-hs="trust">
        <div class="trust-grid">
          <div class="trust-item"><div class="trust-icon">📦</div><div><h3>${S('trust1.title')}</h3><p>${S('trust1.text', { retirada: BRAND.pickupContact })}</p></div></div>
          <div class="trust-item"><div class="trust-icon">💳</div><div><h3>${S('trust2.title')}</h3><p>${S('trust2.text')}</p></div></div>
          <div class="trust-item"><div class="trust-icon">🦁</div><div><h3>${S('trust3.title')}</h3><p>${S('trust3.text', { n: pubProducts.length })}</p></div></div>
          <div class="trust-item"><div class="trust-icon">🔒</div><div><h3>${S('trust4.title')}</h3><p>${S('trust4.text')}</p></div></div>
        </div>
      </section>

      <section class="sf-section" data-hs="shelf">
        <div class="sf-container">
          <div class="sf-heading">
            <div class="sf-eyebrow">${S('shelf.eyebrow')}</div>
            <h2>${S('shelf.title')}</h2>
            <p>${esc(state.storeConfig.tagline)}</p>
          </div>
          <div class="sf-prod-grid">
            ${pubProducts.slice(0, 8).map(renderProductCard).join('')}
          </div>
          <div style="text-align:center;margin-top:28px;">
            <button class="sf-btn sf-btn-navy" data-sf-tab="loja">Ver Todos os ${pubProducts.length} Produtos →</button>
          </div>
        </div>
      </section>

      ${homeAgendaHtml()}

      <section class="sf-section sf-section-gray" data-hs="cats">
        <div class="sf-container">
          <div class="cat-banner-grid">
            ${slist(state, 'cat').map((c, i) => `<div class="cat-banner" data-go-cat="${esc(c.go || '')}"${lmk('cat', i)}><div><h3>${esc(c.title)}</h3><p>${esc(c.sub)}</p><span class="sf-btn sf-btn-outline sf-btn-sm">Ver na Loja</span></div><img src="${esc(c.img || [BRAND.banners.catBandana, BRAND.banners.catBucket, BRAND.banners.catCamiseta, BRAND.banners.catCropped][i % 4])}" alt="${esc(c.title)}"${fxImg(c)} /></div>`).join('')}
          </div>
        </div>
      </section>
    `;
  } else if (currentTab === 'loja') {
    const categories = ['Todas', ...Array.from(new Set(pubProducts.map(p => p.category)))];
    if(!categories.includes(selectedCat))selectedCat='Todas';
    const filtered=filterCatalog(pubProducts,{query:searchQuery,category:selectedCat,range:priceRange,availability,sort:catalogSort,isSocio:isMemberLogged});

    main.innerHTML = `
      <section class="sf-section">
        <div class="sf-container">
          ${offlineBanner}
          <div class="sf-heading">
            <div class="sf-eyebrow">${S('loja.eyebrow')}</div>
            <h2>${S('loja.title', { n: filtered.length })}</h2>
            <p>${S('loja.sub')} • ${isMemberLogged ? 'Exibindo preços com desconto de Associado 2026 ✓' : 'Associado? Entre no topo da página para ver seus descontos.'}</p>
          </div>
          <div class="sf-filter-bar${filtrosAbertos || selectedCat !== 'Todas' || priceRange !== 'Todos' || availability !== 'Todos' ? ' aberto' : ''}">
            <input class="sf-input" id="sfCatalogSearch" placeholder="Buscar camiseta, caneca, moletom..." value="${esc(searchQuery)}" aria-label="Buscar produtos" style="flex:1;min-width:0;" />
            <button type="button" class="sf-btn sf-btn-outline sf-filtros" id="sfFiltros">Filtros e ordem</button>
            <select class="sf-select" id="sfCatSelect" aria-label="Categoria">${categories.map(c => `<option value="${esc(c)}" ${selectedCat === c ? 'selected' : ''}>${c === 'Todas' ? 'Categorias' : esc(c)}</option>`).join('')}</select>
            <select class="sf-select" id="sfPriceSelect" aria-label="Faixa de preço">
              <option value="Todos" ${priceRange === 'Todos' ? 'selected' : ''}>Preços</option>
              <option value="ate49" ${priceRange === 'ate49' ? 'selected' : ''}>Até R$ 49,99</option>
              <option value="50a99" ${priceRange === '50a99' ? 'selected' : ''}>R$ 50 – R$ 99,99</option>
              <option value="100a199" ${priceRange === '100a199' ? 'selected' : ''}>R$ 100 – R$ 199,99</option>
              <option value="200mais" ${priceRange === '200mais' ? 'selected' : ''}>R$ 200+</option>
            </select>
            <select class="sf-select" id="sfAvailability" aria-label="Disponibilidade">${[['Todos','Entrega'],['disponivel','Pronta entrega'],['encomenda','Sob encomenda'],['promo','Promoções']].map(([v,l])=>`<option value="${v}" ${availability===v?'selected':''}>${l}</option>`).join('')}</select>
            <select class="sf-select" id="sfSortCatalog" aria-label="Ordenação">${[['destaques','Destaques'],['menor','Menor preço'],['maior','Maior preço'],['nome','Nome A–Z']].map(([v,l])=>`<option value="${v}" ${catalogSort===v?'selected':''}>${l}</option>`).join('')}</select>
          </div>
          ${!searchQuery && selectedCat === 'Todas' && priceRange === 'Todos' && availability === 'Todos' && pubProducts.length > 4 ? `<div class="sf-featured"><h3 class="sf-featured-title">Destaques</h3><div class="sf-prod-grid sf-featured-grid">${pubProducts.slice(0, 4).map(renderProductCard).join('')}</div></div>` : ''}
          <div class="sf-catalog-results"><span aria-live="polite">${filtered.length} produto(s)</span><button class="sf-btn sf-btn-outline sf-btn-sm" id="sfClearFilters">Limpar filtros</button></div>
          <div class="sf-prod-grid" id="sfCatalogGrid">
            ${filtered.length?filtered.map(renderProductCard).join(''):'<div class="sf-no-results">Nenhum produto encontrado. Altere a busca ou limpe os filtros.</div>'}
          </div>
        </div>
      </section>
    `;
  } else if (currentTab === 'associado') {
    main.innerHTML = `
      <section class="sf-section">
        <div class="sf-container">
          <div class="sf-heading">
            <div class="sf-eyebrow">${S('socio.eyebrow')}</div>
            <h2>${S('socio.title')}</h2>
            <p>${S('socio.sub')}</p>
          </div>
          ${(() => {
            const visiblePlans = state.plans.filter(pl => pl.active !== false && pl.showOnStore !== false && pl.published !== false);
            const cats = [...new Set(visiblePlans.map(pl => pl.category || 'Associado'))];
            return cats.length > 1 ? `<div class="sf-plan-filters" style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-bottom:22px;">
              <button type="button" class="sf-btn sf-btn-primary" data-plan-cat="Todos" style="padding:8px 14px;font-size:12.5px;">Todos (${visiblePlans.length})</button>
              ${cats.map(c => `<button type="button" class="sf-btn sf-btn-outline" data-plan-cat="${esc(c)}" style="padding:8px 14px;font-size:12.5px;">${esc(c)}</button>`).join('')}
            </div>` : '';
          })()}
          <div class="sf-grid-3">
            ${state.plans.filter(pl => pl.active !== false && pl.showOnStore !== false && pl.published !== false).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)).map(pl => { const full = pl.maxMembers && state.members.filter(m => m.planId === pl.id && memberStatus(m) === 'Ativo').length >= pl.maxMembers; return `
              <div class="sf-plan-card" data-plan-cat-card="${esc(pl.category || 'Associado')}" id="plan-${pl.id}"${emk('plan', pl.id)}>
                ${pl.img ? `<img src="${esc(pl.img)}" alt="${esc(pl.name)}"${fxImg({ pos: pl.imagePos, fit: pl.imageFit })} />` : ''}
                <div class="sf-plan-body">
                  <span style="font-size:11px;font-weight:700;color:var(--red);text-transform:uppercase;">${esc(pl.category || 'Associado')}${pl.recurring ? ' • recorrente' : ''}</span>
                  <h3 style="font-family:var(--font-display);font-size:17px;color:var(--navy);">${esc(pl.name)}</h3>
                  <div class="sf-plan-price tabular">${fmtBRL(planPrice(pl))}</div>
                  <div style="font-size:12px;color:var(--text-light);margin-bottom:8px;">${esc(planLabel(pl))}</div>
                  <ul class="sf-perks">${perksList(pl).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
                  ${pl.refund ? `<p style="font-size:11.5px;color:var(--text-light);">Reembolso: ${esc(pl.refund)}</p>` : ''}
                  <button class="sf-btn sf-btn-primary" style="width:100%;" data-join-plan="${pl.id}" ${full ? 'disabled' : ''}>${full ? 'Vagas esgotadas' : pl.recurring ? 'Assinar' : 'Quero me associar'}</button>
                </div>
              </div>
            `; }).join('')}
          </div>
          <div class="sf-heading" style="margin-top:36px;"><div class="sf-eyebrow">JÁ É SÓCIO?</div><h2>Confira sua carteirinha</h2><p>Parceiros podem validar qualquer carteirinha lendo o QR ou digitando o código.</p><button class="sf-btn sf-btn-outline" id="sfOpenValidate">Validar uma carteirinha</button></div>
        </div>
      </section>
    `;
  } else if (currentTab === 'eventos') {
    main.innerHTML = eventsHtml(state, openEventId, isMemberLogged);
  } else if (currentTab === 'viagens') {
    main.innerHTML = tripsHtml(state, openTripId, isMemberLogged);
  } else if (currentTab === 'modalidades') {
    main.innerHTML = modalidadesHtml(state, openModalidade);
  } else if (currentTab === 'links') {
    main.innerHTML = linksPageHtml();
  } else {
    main.innerHTML = atleticaHtml(state, BRAND);
  }

  applyBlocks(main);
  // Bind dynamic interactions
  main.querySelector('#sfFiltros')?.addEventListener('click', e => { filtrosAbertos = e.currentTarget.closest('.sf-filter-bar').classList.toggle('aberto'); });
  main.querySelectorAll('[data-sf-tab]').forEach(el => el.addEventListener('click', () => setTab(el.dataset.sfTab)));
  main.querySelectorAll('[data-lk-ev]').forEach(el => el.addEventListener('click', () => { openModalidade = ''; openTripId = ''; openEventId = el.dataset.lkEv; currentTab = 'eventos'; window.scrollTo({ top: 0 }); render(); }));
  main.querySelectorAll('[data-lk-trip]').forEach(el => el.addEventListener('click', () => { openModalidade = ''; openEventId = ''; openTripId = el.dataset.lkTrip; currentTab = 'viagens'; window.scrollTo({ top: 0 }); render(); }));
  main.querySelector('#lkShare')?.addEventListener('click', async () => { const url = location.origin + '/?aba=links'; try { if (navigator.share) await navigator.share({ title: 'Atlética Metralha', url }); else await copyText(url,toast); } catch(err) {if(err?.name!=='AbortError')await copyText(url,toast);} });
  main.querySelectorAll('[data-home-ev]').forEach(el => el.addEventListener('click', () => { openModalidade = ''; openTripId = ''; openEventId = el.dataset.homeEv; currentTab = 'eventos'; window.scrollTo({ top: 0 }); render(); }));
  main.querySelectorAll('[data-home-trip]').forEach(el => el.addEventListener('click', () => { openModalidade = ''; openEventId = ''; openTripId = el.dataset.homeTrip; currentTab = 'viagens'; window.scrollTo({ top: 0 }); render(); }));
  main.querySelectorAll('[data-go-cat]').forEach(el => el.addEventListener('click', () => { selectedCat = el.dataset.goCat; setTab('loja'); }));
  main.querySelectorAll('[data-open-prod]').forEach(el => el.addEventListener('click', () => openProductModal(el.dataset.openProd)));
  main.querySelectorAll('[data-quick-add]').forEach(el => el.addEventListener('click', () => quickAdd(el.dataset.quickAdd)));
  main.querySelector('#sfCatalogSearch')?.addEventListener('input', e => {
    searchQuery=e.target.value;
    const list=filterCatalog(pubProducts,{query:searchQuery,category:selectedCat,range:priceRange,availability,sort:catalogSort,isSocio:isMemberLogged});
    const grid=main.querySelector('#sfCatalogGrid');
    grid.innerHTML=list.length?list.map(renderProductCard).join(''):'<div class="sf-no-results">Nenhum produto encontrado. Altere a busca ou limpe os filtros.</div>';
    grid.querySelectorAll('[data-open-prod]').forEach(el=>el.addEventListener('click',()=>openProductModal(el.dataset.openProd)));
    grid.querySelectorAll('[data-quick-add]').forEach(el=>el.addEventListener('click',()=>quickAdd(el.dataset.quickAdd)));
    main.querySelector('.sf-catalog-results span').textContent=list.length+' produto(s)';
    main.querySelector('.sf-heading h2').innerHTML=S('loja.title',{n:list.length});
  });
  main.querySelector('#sfAvailability')?.addEventListener('change',e=>{availability=e.target.value;render();});
  main.querySelector('#sfSortCatalog')?.addEventListener('change',e=>{catalogSort=e.target.value;render();});
  main.querySelector('#sfClearFilters')?.addEventListener('click',()=>{searchQuery='';selectedCat=priceRange=availability='Todos';catalogSort='destaques';render();});
  main.querySelector('#sfCatSelect')?.addEventListener('change', e => { selectedCat = e.target.value; render(); });
  main.querySelector('#sfPriceSelect')?.addEventListener('change', e => { priceRange = e.target.value; render(); });

  main.querySelectorAll('[data-plan-cat]').forEach(btn => btn.addEventListener('click', () => {
        const cat = btn.dataset.planCat;
        main.querySelectorAll('[data-plan-cat]').forEach(x => { x.classList.toggle('sf-btn-primary', x === btn); x.classList.toggle('sf-btn-outline', x !== btn); });
        main.querySelectorAll('[data-plan-cat-card]').forEach(c => { c.style.display = (cat === 'Todos' || c.dataset.planCatCard === cat) ? '' : 'none'; });
      }));
      main.querySelector('#sfOpenValidate')?.addEventListener('click', () => openValidation(''));
  main.querySelectorAll('[data-join-plan]').forEach(b => b.addEventListener('click', () => {
    const pl = state.plans.find(x => x.id === b.dataset.joinPlan); if (!pl) return;
    openModal(`Associação — ${pl.name}`, `
      <form id="sfJoinPlanForm">
        <p style="font-size:13px;color:var(--text-muted);margin-bottom:12px;"><strong style="color:var(--red);">${fmtBRL(planPrice(pl))}</strong> • ${esc(planLabel(pl))}</p>
        <div class="sf-form-group"><label>Nome completo *</label><input class="sf-input" name="name" required /></div>
        <div class="sf-grid-2">
          <div class="sf-form-group"><label>WhatsApp *</label><input class="sf-input" name="phone" required placeholder="(65) 99999-9999" /></div>
          <div class="sf-form-group"><label>E-mail *</label><input class="sf-input" type="email" name="email" required /></div>
        </div>
        <div class="sf-grid-2">
          <div class="sf-form-group"><label>Turma</label><input class="sf-input" name="turma" placeholder="Ex.: T79" /></div>
          <div class="sf-form-group"><label>CPF</label><input class="sf-input" name="cpf" placeholder="opcional" /></div>
        </div>
        ${pl.requireProof ? '<div class="sf-form-group"><label>Atestado de matrícula *</label><input class="sf-input" type="file" name="proof" accept="image/*,application/pdf" required /><span class="field-help">Foto ou PDF do atestado do semestre.</span></div>' : ''}
        <div class="sf-form-group"><label>Pagamento</label><div class="sf-pay-opts"><label class="sf-opt"><input type="radio" name="pay" value="Pix" checked /> Pix</label><label class="sf-opt"><input type="radio" name="pay" value="Cartão${pl.recurring ? ' (recorrente)' : ''}" /> Cartão${pl.recurring ? ' (renova sozinho)' : ''}</label></div><span class="field-help">Pagamento simulado nesta versão: nada é cobrado.</span></div>
        <label style="display:flex;gap:8px;font-size:12.5px;margin:8px 0 12px;"><input type="checkbox" required /> Li e aceito a <a href="/?politica=privacidade" target="_blank">política de privacidade</a>${pl.refund ? ' e a regra de reembolso do plano' : ''}.</label>
        <button type="submit" class="sf-btn sf-btn-primary" style="width:100%;">${pl.requireApproval !== false ? 'Pagar e enviar para aprovação' : 'Pagar e ativar'}</button>
      </form>
    `, (mRoot) => {
      mRoot.querySelector('#sfJoinPlanForm').addEventListener('submit', async (e) => {
        e.preventDefault(); const fd = new FormData(e.target);
        if (isBanned(state, fd.get('email'), fd.get('phone'))) { toast('Não foi possível concluir. Fale com a diretoria pelo WhatsApp.'); return; }
        const email = String(fd.get('email')).trim().toLowerCase();
        if (state.members.some(m => String(m.email || '').toLowerCase() === email && m.status === 'Pendente')) { toast('Já existe um pedido com este e-mail aguardando aprovação.'); return; }
        const file = fd.get('proof'); let proof = '';
        if (file && file.size) { if (file.size > 6 * 1048576) { toast('Arquivo acima de 6 MB.'); return; } proof = file.type.startsWith('image/') ? await compressImage(file, 1200) : await readFileAsDataUrl(file); }
        let m = state.members.find(x => String(x.email || '').toLowerCase() === email);
        const issue=membershipPlanIssue(state,m,pl); if(issue) return toast(issue,'error');
        if(m && memberStatus(m)==='Ativo' && pl.requireApproval!==false) return toast('Sua associação ainda está ativa. Peça a renovação antecipada à diretoria.');
        const base = { name: String(fd.get('name')).trim(), email, phone: String(fd.get('phone')).trim(), turma: String(fd.get('turma') || '').trim(), cpf: String(fd.get('cpf') || '').trim() };
        try{commitLocal(state,()=>saveState(state),()=>{if (!m) { m = { id: 'm-' + Date.now(), roles: ['Membro'], role: 'Membro', socio: false, history: [], isAdmin: false, ...base }; state.members.unshift(m); } else Object.assign(m, base);
        Object.assign(m, { planId: pl.id, plan: pl.name, requestedAt: new Date().toISOString().slice(0, 10), payMethod: fd.get('pay'), paid: true, proof, rejectReason: '' });
        const acc = state.storeConfig?.receivingAccountId || state.accounts?.[0]?.id;
        if(planPrice(pl)>0) postTx(state, { desc: `Associação ${pl.name} — ${m.name} (site)`, category: 'Sócios', accountId: acc, amount: planPrice(pl), origin: 'socio:' + m.id });
        if (pl.requireApproval === false) { activateMembership(state, m, pl, { by: 'site' });  }
        else { m.status = 'Pendente'; (m.history = m.history || []).unshift({ at: new Date().toISOString(), text: `Pedido de associação pelo site (${pl.name})`, by: 'site' }); }
        });}catch(err){return toast(err.message,'error');} if(!loginAs(m))toast('Cadastro realizado, mas não foi possível manter a sessão neste navegador.');refreshMember();updateHeaderUI();
        logFormResponse(`plan-${pl.id}`, `Associação ${pl.name}`, { ...base, pagamento: fd.get('pay') });
        closeModal();
        openModal(pl.requireApproval === false ? 'Associação ativa! 🦁' : 'Pedido enviado! 🦁', pl.requireApproval === false ? `<p style="font-size:14px;">Bem-vindo(a) à Metralha! Sua carteirinha:</p><div style="display:flex;justify-content:center;margin:12px 0;">${renderQrSvg(location.origin + '/?validar=' + m.cardCode, 140)}</div><p style="text-align:center;font-weight:700;">${esc(m.cardCode)}</p><p style="font-size:12.5px;color:var(--text-muted);text-align:center;">Válida até ${m.validUntil.split('-').reverse().join('/')}. Guarde este código.</p>` : `<p style="font-size:14px;">Recebemos seu pedido do plano <strong>${esc(pl.name)}</strong>. A diretoria confere ${pl.requireProof ? 'o atestado e ' : ''}o pagamento e avisa pelo WhatsApp. Depois da aprovação, sua carteirinha digital aparece na Área do Associado.</p>`);
      });
    });
  }));

  bindEvents(main, { state, openModal, closeModal, toast, saveState, logPublicOrder, render, isSocio: () => isMemberLogged, setOpenEvent: (id) => { openEventId = id; render(); }, member: sessionMember(state) });

  main.querySelectorAll('[data-open-mod]').forEach(b => b.addEventListener('click', (e) => { if (e.target.closest('[data-req-sport]')) return; e.stopPropagation(); openModalidade = b.dataset.openMod; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }));
  main.querySelectorAll('[data-req-sport]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const sp = state.sports.find(x => x.id === b.dataset.reqSport); if (!sp) return;
    let attestation = '';
    openModal(`Quero entrar — ${sp.name}`, `
      <form id="sfSportForm">
        ${sp.image ? `<div class="sf-join-hero" style="background-image:linear-gradient(180deg,rgba(21,12,61,0) 40%,rgba(21,12,61,.85)),url('${esc(sp.image)}')"><span>${esc(sp.icon || '')} ${esc(sp.name)}</span></div>` : ''}
        <p style="font-size:13px;color:var(--text-muted);margin-bottom:12px;">${(sp.schedule || []).length ? 'Treinos: ' + esc(sp.schedule.map(x => ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'][x.weekday] + ' ' + x.start + (x.end ? '–' + x.end : '')).join(' • ')) : 'Horário a definir com a diretoria.'} A diretoria analisa seu pedido e chama você no WhatsApp.</p>
        <div class="sf-form-group"><label>Nome completo</label><input class="sf-input" name="name" required /></div>
        <div class="sf-grid-2">
          <div class="sf-form-group"><label>WhatsApp</label><input class="sf-input" name="phone" required placeholder="(65) 99999-9999" /></div>
          <div class="sf-form-group"><label>Turma</label><input class="sf-input" name="turma" required placeholder="Ex.: Turma 79" /></div>
        </div>
        <div class="sf-form-group"><label>E-mail</label><input class="sf-input" type="email" name="email" /></div>
        <div class="sf-form-group"><label>${sp.id === 'sp-bateria' ? 'Instrumento de interesse / experiência' : 'Posição / experiência'}</label><input class="sf-input" name="note" placeholder="${sp.id === 'sp-bateria' ? 'Ex.: Caixa, nunca toquei' : 'Ex.: Ala, joguei no ensino médio'}" /></div>
        ${sp.requireAttestation ? '<div class="sf-form-group"><label>Atestado médico (foto ou PDF, até 3 MB) *</label><input class="sf-input" type="file" id="sfAtt" accept="image/*,application/pdf" required /></div>' : ''}
        <button type="submit" class="sf-btn sf-btn-primary" style="width:100%;">Enviar pedido</button>
      </form>
    `, (mRoot) => {
      mRoot.querySelector('#sfAtt')?.addEventListener('change', async (ev) => { const f = ev.target.files[0]; if (!f) return; if (f.size > 3 * 1048576) { toast('Arquivo acima de 3 MB.'); ev.target.value = ''; return; } attestation = await compressImage(f, 1400); });
      mRoot.querySelector('#sfSportForm').addEventListener('submit', e => {
        e.preventDefault(); const fd = new FormData(e.target);
        if (sp.requireAttestation && !attestation) { toast('Anexe o atestado médico.'); return; }
        try{commitLocal(state,()=>saveState(state),()=>{(state.sportRequests = state.sportRequests || []).unshift({ id: 'sr-' + Date.now(), name: fd.get('name'), phone: fd.get('phone'), turma: fd.get('turma'), email: fd.get('email'), note: fd.get('note'), attestation, sportId: sp.id, sportName: sp.name, date: new Date().toLocaleDateString('pt-BR'), status: 'Pendente' });
        });}catch(err){return toast(err.message,'error');}
        logFormResponse(`sport-${sp.id}`, `Inscrição ${sp.name}`, { name: fd.get('name'), phone: fd.get('phone'), turma: fd.get('turma'), email: fd.get('email'), note: fd.get('note'), atestado: attestation ? 'anexado' : 'não' });
        closeModal(); toast(`Pedido enviado para ${sp.name}! A diretoria vai te chamar no WhatsApp.`);
      });
    });
  }));

  bindTrips(main, { state, openModal, closeModal, toast, saveState, logPublicOrder, render, isSocio: () => isMemberLogged, setOpenTrip: (id) => { openTripId = id; render(); }, member: () => sessionMember(state) });

  main.querySelectorAll('[data-open-form]').forEach(b => b.addEventListener('click', () => openPublicForm(b.dataset.openForm)));
  main.querySelectorAll('.sf-gallery-src').forEach(g => { let imgs = []; try { imgs = JSON.parse(g.dataset.gallery || '[]'); } catch {} g.querySelectorAll('[data-lb]').forEach(b => b.addEventListener('click', (e) => { e.stopPropagation(); openLightbox(imgs, +b.dataset.lb); })); });
}

// Static Header/Footer Listeners
document.getElementById('sfLogoHome').addEventListener('click', e => { e.preventDefault(); setTab('inicio'); });
document.getElementById('sfMobileMenuBtn').addEventListener('click', () => document.getElementById('sfNav').classList.toggle('open'));
document.querySelectorAll('.sf-footer [data-sf-tab]').forEach(b => b.addEventListener('click', () => setTab(b.dataset.sfTab)));
document.getElementById('sfNav').addEventListener('click', (e) => { const b = e.target.closest('.sf-nav-link'); if (!b) return; if (b.dataset.sfUrl) window.open(b.dataset.sfUrl, '_blank', 'noopener'); else setTab(b.dataset.sfTab); });
document.querySelectorAll('[data-sf-info]').forEach(b => b.addEventListener('click', () => openInfoModal(b.dataset.sfInfo)));
document.getElementById('sfSearchBtn').addEventListener('click', () => { setTab('loja'); setTimeout(() => document.getElementById('sfCatalogSearch')?.focus(), 80); });
document.getElementById('sfCartBtn').addEventListener('click', openCartDrawer);
document.getElementById('sfAccountBtn').addEventListener('click', openMemberAreaModal);
document.getElementById('sfFooterOrdersBtn').addEventListener('click',()=>openAccount(accountApi(),'compras'));
document.getElementById('stripSocioToggle').addEventListener('click', openMemberAreaModal);

async function bootCloud() {
  const before = JSON.stringify([state, isMemberLogged]);
  // Sem resposta do servidor a loja segue com o que já tem neste aparelho.
  try {
    const data = await fetchCatalog();
    if (data && Array.isArray(data.products) && data.products.length) {
      Object.assign(state, data); if (!data._mig) state._mig = {}; migrateState(state);
    }
    await restoreMember(state);
    await hydrateLink(state, INITIAL_QS);
  } catch (err) { console.warn('Loja sem conexão com a nuvem', err?.message || err); }
  saveState(state);
  refreshMember();
  // Se o servidor não trouxe nada novo, não redesenha a página.
  if (JSON.stringify([state, isMemberLogged]) !== before) render();
}

function runInitialDeepLink() {
  const qs = INITIAL_QS;
  if (qs.get('produto')) { currentTab = 'loja'; render(); openProductModal(qs.get('produto')); }
  else if (qs.get('form')) openPublicForm(qs.get('form'));
  else if (qs.get('politica')) openInfoModal(qs.get('politica'));
  else if (qs.get('porta')) openDoorReader(qs.get('porta'));
  else if (qs.get('ingresso')) openTicketPage(qs.get('ingresso'));
  else if (qs.get('parcela')) openInstallmentPage(qs.get('parcela'));
  else if (qs.get('pagar')) openPaymentLinkPage(qs.get('pagar'));
  else if (qs.has('validar')) { currentTab = 'associado'; render(); openValidation(qs.get('validar') || '', qs.get('parceiro') || ''); }
  urlBooted = true;
}

const NEEDS_CLOUD_FIRST = ['porta', 'ingresso', 'parcela', 'pagar', 'validar'].some(k => INITIAL_QS.has(k));
render();
if (!IS_PREVIEW && NEEDS_CLOUD_FIRST) {
  openModal('Atlética Metralha 🦁', '<div style="text-align:center;padding:22px;"><div style="font-size:28px;margin-bottom:8px;">⏳</div><p class="sf-small">Sincronizando dados atualizados da Atlética...</p></div>');
  bootCloud().finally(() => { closeModal(); runInitialDeepLink(); });
} else {
  runInitialDeepLink();
}

/* Galeria em tela cheia (fotos do rolê, modalidades, viagens). */
function openLightbox(imgs, start = 0) {
  if (!imgs.length) return;
  let i = start;
  const box = document.createElement('div'); box.className = 'sf-lightbox';
  const draw = () => { box.innerHTML = `<button class="lb-x" aria-label="Fechar">×</button>${imgs.length > 1 ? '<button class="lb-nav lb-prev" aria-label="Anterior">‹</button><button class="lb-nav lb-next" aria-label="Próxima">›</button>' : ''}<img src="${esc(imgs[i])}" alt="Foto ${i + 1}"/><div class="lb-count">${i + 1} / ${imgs.length}</div>`; };
  const close = () => { box.remove(); document.removeEventListener('keydown', key); };
  const go = (d) => { i = (i + d + imgs.length) % imgs.length; draw(); };
  const key = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
  box.addEventListener('click', (e) => { if (e.target === box || e.target.classList.contains('lb-x')) close(); else if (e.target.classList.contains('lb-prev')) go(-1); else if (e.target.classList.contains('lb-next')) go(1); });
  document.addEventListener('keydown', key); draw(); document.body.appendChild(box);
}

/* Leitor da equipe de porta: link ?porta=<evento>.<token>, sem login na diretoria. */
export function doorAccess(st, param, now = new Date()) {
  const [evId, token] = String(param || '').split('.');
  const ev = (st.events || []).find(e => e.id === evId);
  const staff = ev?.doorStaff?.find(s => s.token && s.token === token);
  if (!ev || !staff) return { error: 'Link de portaria inválido. Peça um novo link para a diretoria.' };
  if (staff.status === 'Revogado' || staff.active === false) return { error: 'Este acesso foi revogado pela diretoria.' };
  if (staff.expiresAt && new Date(staff.expiresAt) < now) return { error: 'Este link de portaria expirou.' };
  return { ev, staff };
}
function openDoorReader(param) {
  const acc = doorAccess(state, param);
  if (acc.error) { openModal('Portaria', `<div class="sf-card" style="text-align:center;padding:28px;"><div style="font-size:34px;">🔒</div><p style="margin-top:8px;">${esc(acc.error)}</p></div>`); return; }
  const { ev, staff } = acc;
  const tickets = () => ev.orders.filter(o => o.status === 'Aprovado').flatMap(o => o.tickets);
  const allT = () => ev.orders.flatMap(o => (o.tickets || []).map(t => ({ t, o })));
  const find = (q) => {
    const sc = parseTicketScan(q);
    if (sc.code) { const hit = allT().find(x => String(x.t.code).toUpperCase() === sc.code); return hit ? { ...hit, badSig: !!sc.sig && sc.sig !== ticketSig(ev, hit.t.code) } : null; }
    const d = String(q || '').replace(/\D/g, ''); if (d.length >= 11) return allT().find(x => x.o.status === 'Aprovado' && (x.t.cpf || '').replace(/\D/g, '') === d) || null;
    return null;
  };
  let stream = null; const stop = () => { stream?.getTracks().forEach(tr => tr.stop()); stream = null; };
  const head = () => { const all = tickets(); const inn = all.filter(t => t.checkedInAt).length; return `<div class="sf-door-head"><div><strong>${esc(ev.name)}</strong><div class="sf-small">Leitor: ${esc(staff.name)} • ${esc(staff.role || 'Portaria')}</div></div><div class="sf-door-count"><b>${inn}</b>/${all.length}<span>na festa</span></div></div>`; };
  openModal('🎟️ Portaria', `<div id="sfDoorHead">${head()}</div><div class="sf-door-cam"><video id="sfDoorV" playsinline muted class="hidden"></video><button class="sf-btn sf-btn-primary" id="sfDoorCam">📷 Ler QR Code pela câmera</button></div><div id="sfDoorRes"></div><form id="sfDoorForm" style="display:flex;gap:8px;margin-top:10px;"><input class="sf-input" name="q" placeholder="Código MTR-… ou CPF" autocomplete="off"/><button class="sf-btn sf-btn-primary">Validar</button></form><p class="sf-small" style="margin-top:10px;">Cada ingresso entra uma vez só. Na dúvida, chame a coordenação da porta.</p>`, (m) => {
    const show = (ok, text) => { m.querySelector('#sfDoorRes').innerHTML = `<div class="sf-door-res ${ok ? 'ok' : 'bad'}">${ok ? '✓ ENTRADA LIBERADA' : '✕ NÃO LIBERADO'}<span>${esc(text)}</span></div>`; m.querySelector('#sfDoorHead').innerHTML = head(); try { navigator.vibrate?.(ok ? 80 : [60, 60, 60]); } catch {} };
    const handle = (raw) => {
      const hit = find(raw); if (!hit) return show(false, 'Ingresso não encontrado. Confira o número ou peça o QR Code de novo.');
      const { t, o } = hit; if (hit.badSig) return show(false, 'QR Code inválido: o selo de segurança não confere (código adulterado ou digitado errado).');
      const st = ticketState(o, t);
      if (st.key === 'pending') return show(false, `${t.holder}: pagamento ainda não confirmado. Peça o comprovante ou chame a diretoria.`);
      if (st.key === 'cancelled') return show(false, `${t.holder}: ingresso cancelado (${o.status.toLowerCase()}).`);
      if (st.key === 'used') return show(false, `${t.holder} já entrou às ${new Date(t.checkedInAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}${t.checkedBy ? ' (leitor ' + t.checkedBy + ')' : ''}. Ingresso repetido.`);
      const fin = orderFinance(o);
      m.querySelector('#sfDoorRes').innerHTML = `
        <div class="sf-card" style="margin-top:10px;border:2px solid ${fin.hasDebt ? '#f59e0b' : '#10b981'};padding:14px;text-align:left;">
          <div style="font-size:11.5px;font-weight:800;color:#047857;text-transform:uppercase;">Ingresso localizado</div>
          <div style="font-size:18px;font-weight:800;color:#0f172a;">${esc(t.holder)}</div>
          <div class="sf-small">${esc(t.typeName)} (${esc(t.lotName)}) • <strong>${esc(t.code)}</strong></div>
          ${fin.hasDebt ? `<div style="margin-top:6px;padding:6px 10px;border-radius:8px;background:#fffbeb;color:#b45309;font-size:12px;font-weight:600;">⚠️ Pedido aprovado, mas possui ${fin.unpaidCount} parcela(s) a pagar (${fmtBRL(fin.remaining)}).</div>` : ''}
          <button type="button" class="sf-btn sf-btn-primary" id="sfConfirmDoorIn" style="width:100%;margin-top:10px;background:#059669;">✓ Confirmar presença e dar baixa</button>
        </div>`;
      m.querySelector('#sfConfirmDoorIn')?.addEventListener('click', () => {
        const err=doorEligibility(ev,o,t);if(err)return show(false,err);t.checkedInAt=new Date().toISOString();t.checkedBy=staff.name;doorHistory(ev,t,'Entrada',staff.name);if(!saveState(state)){t.checkedInAt='';t.checkedBy='';ev.doorLog.shift();return show(false,'Não foi possível salvar. Recarregue.');}
        show(true, `${t.holder} • ${t.typeName} (${t.lotName}) — Baixa registrada!`);
      });
    };
    m.querySelectorAll('[data-close-modal]').forEach(x => x.addEventListener('click', stop));
    m.querySelector('#sfDoorForm').addEventListener('submit', (e) => { e.preventDefault(); handle(new FormData(e.target).get('q')); e.target.reset(); });
    m.querySelector('#sfDoorCam').addEventListener('click', async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        const v = m.querySelector('#sfDoorV'); v.srcObject = stream; await v.play(); v.classList.remove('hidden'); m.querySelector('#sfDoorCam').classList.add('hidden');
        if (!('BarcodeDetector' in window)) { show(false, 'Este navegador não lê QR pela câmera. Digite o código.'); return; }
        const det = new window.BarcodeDetector({ formats: ['qr_code'] }); let last = '';
        const tick = async () => { if (!stream) return; try { const c = await det.detect(v); if (c.length && c[0].rawValue !== last) { last = c[0].rawValue; handle(last); setTimeout(() => { last = ''; }, 2500); } } catch {} requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      } catch { show(false, 'Câmera indisponível. Use o campo de código.'); }
    });
  });
}

/* Página pública do ingresso: ?ingresso=<código>.<selo>. Mostra o QR Code, o número e a situação atual. */
function openTicketPage(param) {
  const hit = findTicket(state.events, param);
  if (!hit) { openModal('Ingresso não encontrado', '<div class="sf-card" style="text-align:center;padding:24px;"><div style="font-size:34px;">❓</div><p style="margin-top:8px;">Não encontramos este ingresso. Confira o link ou fale com a atlética pelo WhatsApp.</p></div>'); return; }
  const { ev, o, t, badSig } = hit; const st = ticketState(o, t); const wa = BRAND.whatsappLink || 'https://wa.me/556599646528';
  const tone = badSig ? 'bad' : st.tone; const label = badSig ? 'Selo de segurança inválido' : st.label;
  const colors = { ok: ['#ecfdf5', '#10b981', '#047857'], warn: ['#fffbeb', '#f59e0b', '#b45309'], bad: ['#fef2f2', '#ef4444', '#b91c1c'] }[tone];
  const parc = (o.installments || []).filter(i => i.status !== 'Pago');
  const url = ticketUrl(ev, t);
  openModal(`🎟️ ${ev.name}`, `<div style="text-align:center;"><div style="padding:10px;border-radius:12px;background:${colors[0]};border:2px solid ${colors[1]};color:${colors[2]};font-weight:800;">${tone === 'ok' ? '✅ ' : tone === 'bad' ? '❌ ' : '⏳ '}${esc(label)}</div>
    <div class="sf-small" style="margin-top:10px;">${esc(eventDateLabel(ev))}${ev.location ? ' • ' + esc(ev.location) : ''}</div>
    <div style="margin:14px auto;background:#fff;padding:12px;border-radius:14px;display:inline-block;" id="sfTkQr">${renderQrSvg(url, 220)}</div>
    <div style="font-size:19px;font-weight:800;">${esc(t.holder)}</div><div class="sf-small">${esc(t.typeName)} • ${esc(t.lotName)}</div>
    <div style="font-size:22px;font-weight:800;letter-spacing:1px;margin:8px 0;">${esc(t.code)}</div>
    <div class="sf-small">Na portaria, mostre este QR Code. Se a câmera falhar, diga o número acima.</div></div>
    ${st.key === 'pending' ? `<a class="sf-btn sf-btn-primary" style="display:block;text-align:center;margin-top:12px;" target="_blank" rel="noopener" href="${esc(wa + (wa.includes('?') ? '&' : '?') + 'text=' + encodeURIComponent(`Oi! Segue o comprovante do ingresso ${t.code} (${t.holder}) do ${ev.name}.`))}">Enviar comprovante no WhatsApp</a>` : ''}
    ${parc.length ? `<div class="sf-card" style="margin-top:12px;"><strong>🗓️ Parcelas a pagar</strong>${parc.map(i => `<div style="display:flex;justify-content:space-between;gap:8px;margin-top:8px;"><span>${i.n}/${o.installments.length} • ${fmtBRL(i.amount)} <span class="sf-small">até ${esc(String(i.due).split('-').reverse().join('/'))}</span></span><a class="sf-btn sf-btn-secondary" href="?parcela=${encodeURIComponent(ev.id)}.${encodeURIComponent(o.id)}.${i.n}">Pagar</a></div>`).join('')}</div>` : ''}
    <div style="display:flex;gap:8px;margin-top:12px;"><button class="sf-btn sf-btn-secondary" id="sfTkPng" style="flex:1;">⬇️ Baixar imagem</button><button class="sf-btn sf-btn-secondary" id="sfTkReload" style="flex:1;">🔄 Atualizar</button></div>`,
    (m) => {
      m.querySelector('#sfTkReload').addEventListener('click', () => location.reload());
      m.querySelector('#sfTkPng').addEventListener('click', async () => { try { const { ticketPng } = await import('./sales-extras.js'); const blob = await ticketPng(ev, t); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `ingresso-${t.code}.png`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); } catch { alert('Não foi possível gerar a imagem. Tire um print desta tela.'); } });
    });
}
/* Validação pública da carteirinha (o QR leva para cá). */
/* Link de cobrança de uma parcela do Pix parcelado: ?parcela=<evento>.<pedido>.<n> */
async function openInstallmentPage(tok) {
  const [evId, ordId, n] = String(tok).split('.');
  const shop = evId === 'shop';
  const ev = shop ? {id:'shop',name:'Lojinha Metralha'} : (state.events || []).find(e => e.id === evId);
  const o = shop ? (state.orders||[]).find(x=>x.id===ordId) : ev?.orders?.find(x => x.id === ordId);
  const inst = o?.installments?.find(i => i.n === Number(n));
  if (!inst || ev?.cancelled || !['Aprovado','Pendente'].includes(o.status)) {
    openModal('Parcela não encontrada', '<div class="sf-card" style="text-align:center;padding:24px;"><div style="font-size:34px;">❓</div><p class="sf-small" style="margin-top:8px;">Não encontramos esta parcela. Confira se o link está completo ou chame a Atlética pelo WhatsApp.</p></div>');
    return;
  }
  const targetKey = `${ev.id}.${o.id}.${inst.n}`;
  const { data: proofs } = await fetchPaymentProofsByKey(targetKey);
  const latestProof = proofs?.[0] || null;
  if (latestProof && inst.status !== 'Pago' && latestProof.status === 'Em análise') {
    inst.status = 'Em análise';
    inst.proof = latestProof.proof_data_url || 'enviado';
  }
  const fin = { ...orderFinance(o) };
  // Baixas parciais já recebidas também contam como pagas.
  const early = o.installments.filter(i => i.status !== 'Pago').reduce((t, i) => t + (i.partials || []).reduce((u, p) => u + Number(p.amount || 0), 0), 0);
  fin.paid = Math.round((Number(fin.paid || 0) + early) * 100) / 100;
  fin.remaining = Math.max(0, Math.round((Number(fin.remaining || 0) - early) * 100) / 100);
  const wa = BRAND.whatsappLink || 'https://wa.me/556599646528';
  const name = String(o.buyer || o.customer || '').split(' ')[0] || 'Comprador';
  const due = fmtDate(inst.due);
  const txid = `MTR${String(o.code || '').replace(/[^A-Z0-9]/gi, '')}P${inst.n}`;

  if (inst.status === 'Pago') {
    openModal(`Parcela ${inst.n}/${o.installments.length} — ${ev.name}`, `<div class="sf-card" style="text-align:center;padding:24px;background:#ecfdf5;border:2px solid #10b981;"><div style="font-size:40px;">✅</div><h4 style="margin:8px 0 4px;color:#047857;">Parcela ${inst.n}/${o.installments.length} quitada!</h4><p class="sf-small">Obrigado, <strong>${esc(name)}</strong>! ${fin.remaining > 0 ? `Ainda restam ${fin.unpaidCount} parcela(s) (${fmtBRL(fin.remaining)}).` : 'Seu pedido está 100% quitado!'}</p></div>`);
    return;
  }

  // Depois de uma baixa parcial, o site cobra só o saldo.
  const openAmount = Math.max(0, Math.round((Number(inst.amount) - (inst.partials || []).reduce((t, p) => t + Number(p.amount || 0), 0)) * 100) / 100);
  const renderInstallmentBody = (submittedProof = inst.status === 'Em análise' ? (inst.proof || latestProof?.proof_data_url) : '') => `
    <div style="display:flex;justify-content:space-between;align-items:center;background:#f1f5f9;padding:10px 12px;border-radius:10px;font-size:12.5px;margin-bottom:10px;flex-wrap:wrap;gap:6px;">
      <span>Titular: <strong>${esc(o.buyer)}</strong> (#${esc(o.code)})</span>
      <span>Parcela <strong>${inst.n} de ${o.installments.length}</strong> • Vence <strong>${esc(due)}</strong></span>
    </div>
    <div style="display:flex;justify-content:space-between;font-size:12px;color:#475569;margin-bottom:6px;padding:0 4px;">
      <span>Já pago no pedido: <strong style="color:#059669;">${fmtBRL(fin.paid)}</strong></span>
      <span>Saldo restante total: <strong style="color:#b45309;">${fmtBRL(fin.remaining)}</strong></span>
    </div>
    ${pixCheckoutCardHtml(state, { amount: openAmount, txid, description: `Parcela ${inst.n}/${o.installments.length} ${ev.name}` })}
    <div class="sf-card" style="margin-top:12px;padding:14px;border:1.5px solid ${submittedProof ? '#0284c7' : '#cbd5e1'};background:${submittedProof ? '#f0f9ff' : '#fff'};">
      ${submittedProof ? `
        <div style="display:flex;align-items:center;gap:8px;color:#0369a1;font-weight:800;font-size:13.5px;margin-bottom:6px;">⏳ Comprovante enviado para a Tesouraria!</div>
        <p class="sf-small" style="margin-bottom:8px;">A diretoria já recebeu seu comprovante no painel e fará a conferência bancária para dar baixa definitiva.</p>
        ${/^data:image/.test(submittedProof) ? `<img src="${esc(submittedProof)}" alt="Comprovante enviado" style="max-height:140px;border-radius:8px;border:1px solid #bae6fd;margin-bottom:8px;display:block;"/>` : ''}
      ` : `<div style="font-weight:800;font-size:14px;color:#0f172a;margin-bottom:4px;">📎 Passo 2 — Envie o comprovante aqui</div>
        <p class="sf-small" style="margin-bottom:10px;">Após pagar o QR Code Pix acima, anexe o print ou PDF do comprovante para dar entrada automática na Tesouraria:</p>`}
      <form id="sfProofUploadForm">
        <input class="sf-input" type="file" id="sfProofFile" accept="image/*,application/pdf" required style="margin-bottom:8px;" />
        <input class="sf-input" type="text" name="notes" placeholder="Observação opcional (ex.: pago pela conta de Maria)" style="margin-bottom:8px;font-size:12.5px;" />
        <button type="submit" class="sf-btn sf-btn-primary" id="sfProofBtn" style="width:100%;">${submittedProof ? '🔄 Reenviar outro comprovante' : '✅ Enviar comprovante para a Atlética'}</button>
      </form>
      <a class="sf-btn sf-btn-outline" style="display:block;text-align:center;margin-top:8px;font-size:12.5px;" target="_blank" rel="noopener" href="${esc(wa + (wa.includes('?') ? '&' : '?') + 'text=' + encodeURIComponent(`Oi! Paguei a parcela ${inst.n}/${o.installments.length} (${fmtBRL(inst.amount)}) do ${ev.name} (pedido #${o.code} - ${o.buyer}) e já anexei o comprovante no link.`))}">💬 Avisar também no WhatsApp (opcional)</a>
    </div>`;

  const mountModal = (proofUrl = '') => {
    openModal(`💳 Parcela ${inst.n}/${o.installments.length} — ${esc(ev.name)}`, renderInstallmentBody(proofUrl), (m) => {
      bindPixCheckoutCard(m, toast);
      m.querySelector('#sfProofUploadForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const file = m.querySelector('#sfProofFile')?.files?.[0];
        if (!file) { toast('Selecione a imagem ou PDF do comprovante.'); return; }
        if (file.size > 5 * 1048576) { toast('Arquivo muito grande (máximo 5 MB). Envie um print.'); return; }
        const btn = m.querySelector('#sfProofBtn');
        btn.disabled = true; btn.textContent = 'Enviando comprovante...';
        try {
          const dataUrl = file.type.startsWith('image/') ? await compressImage(file, 1050, 0.76) : await readFileAsDataUrl(file);
          const notes = String(new FormData(e.target).get('notes') || '').trim();
          await sendPublicProof({ targetKey, payerName: o.buyer, dataUrl, proofName: file.name, notes });
          try{commitLocal(state,()=>saveState(state),()=>{inst.status='Em análise';inst.proof=dataUrl;});}catch{
            toast('Comprovante recebido na nuvem, mas não foi possível atualizar a cópia deste aparelho. Reabra o link para conferir.');btn.type='button';btn.disabled=false;btn.textContent='Recarregar o link para conferir';btn.form.querySelectorAll('input').forEach(el=>el.disabled=true);btn.onclick=()=>openInstallmentPage(tok);return;
          }
          toast('Comprovante enviado com sucesso para a Tesouraria!');
          mountModal(dataUrl);
        } catch (err) {
          btn.disabled = false; btn.textContent = '✅ Enviar comprovante para a Atlética';
          toast('Não foi possível enviar o comprovante. Confira a conexão e o arquivo antes de tentar novamente.');
        }
      });
    });
  };
  mountModal(inst.status === 'Em análise' ? (inst.proof || latestProof?.proof_data_url || '') : '');
}

/* Link avulso de cobrança Pix criado pela Tesouraria: ?pagar=<código> */
async function openPaymentLinkPage(code) {
  const clean = String(code || '').trim().toUpperCase();
  const lk = (state.paymentLinks || []).find(x => String(x.code || '').toUpperCase() === clean);
  if (!lk) {
    openModal('Cobrança não encontrada', '<div class="sf-card" style="text-align:center;padding:24px;"><div style="font-size:34px;">❓</div><p class="sf-small" style="margin-top:8px;">Este link de pagamento não foi encontrado. Confirme o link com a Tesouraria da Atlética Metralha.</p></div>');
    return;
  }
  const targetKey = `link:${lk.code}`;
  const { data: proofs } = await fetchPaymentProofsByKey(targetKey);
  const latest = proofs?.[0] || null;
  if (latest && lk.status !== 'Pago' && latest.status === 'Em análise') { lk.status = 'Em análise'; lk.proof = latest.proof_data_url || 'enviado'; }
  if (lk.status === 'Pago') {
    openModal(`Pagamento confirmado — ${esc(lk.title)}`, `<div class="sf-card" style="text-align:center;padding:24px;background:#ecfdf5;border:2px solid #10b981;"><div style="font-size:40px;">✅</div><h4 style="margin:8px 0 4px;color:#047857;">Cobrança quitada!</h4><p class="sf-small">${esc(lk.title)} • ${fmtBRL(lk.amount)}</p></div>`);
    return;
  }
  const openAmount = Math.max(0, Math.round((Number(lk.amount) - (lk.partials || []).reduce((t, p) => t + Number(p.amount || 0), 0)) * 100) / 100);
  const submitted = lk.status === 'Em análise' ? (lk.proof || latest?.proof_data_url || '') : '';
  openModal(`💳 ${esc(lk.title)}`, `
    <div style="display:flex;justify-content:space-between;background:#f1f5f9;padding:10px 12px;border-radius:10px;font-size:12.5px;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
      <span>Código: <strong>#${esc(lk.code)}</strong>${lk.payerName ? ` • ${esc(lk.payerName)}` : ''}</span>
      <span>Vencimento: <strong>${fmtDate(lk.due)}</strong></span>
    </div>
    ${pixCheckoutCardHtml(state, { amount: openAmount, txid: lk.code, description: lk.title })}
    <div class="sf-card" style="margin-top:12px;padding:14px;border:1.5px solid ${submitted ? '#0284c7' : '#cbd5e1'};background:${submitted ? '#f0f9ff' : '#fff'};">
      ${submitted ? `<div style="color:#0369a1;font-weight:800;font-size:13.5px;margin-bottom:6px;">⏳ Comprovante enviado e em análise pela Tesouraria!</div>` : `<div style="font-weight:800;font-size:14px;color:#0f172a;margin-bottom:6px;">📎 Envie seu comprovante do Pix</div>`}
      <form id="sfLinkProofForm">
        ${!lk.payerName ? '<input class="sf-input" name="payerName" required placeholder="Seu nome completo *" style="margin-bottom:8px;" />' : ''}
        <input class="sf-input" type="file" id="sfLinkProofFile" accept="image/*,application/pdf" required style="margin-bottom:8px;" />
        <button type="submit" class="sf-btn sf-btn-primary" id="sfLinkProofBtn" style="width:100%;">${submitted ? '🔄 Reenviar comprovante' : '✅ Enviar comprovante para a Tesouraria'}</button>
      </form>
    </div>`, (m) => {
    bindPixCheckoutCard(m, toast);
    m.querySelector('#sfLinkProofForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const file = m.querySelector('#sfLinkProofFile')?.files?.[0];
      if (!file) return;
      if(file.size>5*1048576){toast('Arquivo muito grande (máximo 5 MB).');return;}
      const btn = m.querySelector('#sfLinkProofBtn'); btn.disabled = true; btn.textContent = 'Enviando...';
      try {
        const dataUrl = file.type.startsWith('image/') ? await compressImage(file, 1050, 0.76) : await readFileAsDataUrl(file);
        const payer = lk.payerName || String(new FormData(e.target).get('payerName') || 'Pagador').trim();
        await sendPublicProof({ targetKey, payerName: payer, dataUrl, proofName: file.name });
        try{commitLocal(state,()=>saveState(state),()=>{lk.status='Em análise';lk.proof=dataUrl;lk.payerName=payer;});}catch{
          toast('Comprovante recebido na nuvem, mas não foi possível atualizar a cópia deste aparelho. Reabra o link para conferir.');btn.type='button';btn.disabled=false;btn.textContent='Recarregar o link para conferir';btn.form.querySelectorAll('input').forEach(el=>el.disabled=true);btn.onclick=()=>openPaymentLinkPage(code);return;
        }
        toast('Comprovante recebido pela Tesouraria!');
        openPaymentLinkPage(code);
      } catch {
        btn.disabled = false; btn.textContent = '✅ Enviar comprovante para a Tesouraria';
        toast('Não foi possível enviar o comprovante. Confira a conexão e o arquivo antes de tentar novamente.');
      }
    });
  });
}
function openValidation(code, partnerId = '') {
  const partner = (state.partners || []).find(p => p.id === partnerId);
  const show = (c) => {
    const m = c ? findMemberByCard(state, c) : null; const st = m ? memberStatus(m) : 'Não encontrada'; const ok = st === 'Ativo';
    if(c){try{commitLocal(state,()=>saveState(state),()=>{(state.cardValidations||=[]).unshift({id:'cv-'+Date.now(),at:new Date().toISOString(),code:c,name:m?.name||'',memberId:m?.id||'',partnerId,ok,status:st,source:'site'});});}catch{toast('Consulta realizada, mas não foi possível registrar o histórico neste aparelho.');}}
    return !c ? '' : `<div style="margin-top:14px;padding:16px;border-radius:14px;text-align:center;background:${ok ? '#ecfdf5' : '#fef2f2'};border:2px solid ${ok ? '#10b981' : '#ef4444'};"><div style="font-size:40px;">${ok ? '✅' : '❌'}</div><div style="font-size:18px;font-weight:800;color:${ok ? '#047857' : '#b91c1c'};">${ok ? 'Carteirinha válida' : st === 'Não encontrada' ? 'Código não encontrado' : 'Carteirinha ' + st.toLowerCase()}</div>${m ? `<div style="margin-top:6px;font-size:14px;"><strong>${esc(m.name)}</strong><br/>${esc(m.plan || '')}${m.turma ? ' • ' + esc(m.turma) : ''}<br/>${m.validUntil ? 'Válida até ' + m.validUntil.split('-').reverse().join('/') : ''}</div>` : ''}<div style="font-size:11.5px;color:#64748b;margin-top:8px;">Consultado em ${new Date().toLocaleString('pt-BR')}</div></div>`;
  };
  openModal('Validar carteirinha Metralha', `${partner ? `<p style="font-size:13px;">Parceiro: <strong>${esc(partner.name)}</strong> — ${esc(partner.benefit)}</p>` : ''}<form id="sfValForm" style="display:flex;gap:8px;"><input class="sf-input" name="code" value="${esc(code)}" placeholder="Código da carteirinha" required /><button class="sf-btn sf-btn-primary">Validar</button></form><div id="sfValOut">${show(code)}</div>`, (r) => {
    r.querySelector('#sfValForm').addEventListener('submit', async (e) => { e.preventDefault(); const c = String(new FormData(e.target).get('code')).trim(); try { await hydrateCard(state, c); } catch {} r.querySelector('#sfValOut').innerHTML = show(c); });
  });
}
if (IS_PREVIEW) {
  /* Prévia do painel "Meu Site": recebe os textos ao vivo e avisa o painel quando alguém clica num texto editável. */
  const flash = (key) => { const el = document.querySelector(`[data-sck="${key}"]`); if (!el) return; el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.remove('sc-flash'); void el.offsetWidth; el.classList.add('sc-flash'); setTimeout(() => el.classList.remove('sc-flash'), 2200); };
  let lastSig = '';
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.origin !== location.origin || e.source!==window.parent || !d || typeof d !== 'object') return;
    if (d.type === 'sc-set') { const sig = JSON.stringify(d); if (sig === lastSig) return; lastSig = sig; state.siteContent = d.siteContent || {}; state.siteLists = d.siteLists || undefined; ['siteNav', 'sitePages', 'siteExtra', 'siteHome','siteCampaigns'].forEach(c => { state[c] = d[c] || undefined; }); ['products', 'plans', 'sports', 'trips', 'events'].forEach(c => { if (Array.isArray(d[c])) state[c] = d[c]; }); render(); }
    if (d.type === 'sc-goto') { closeModal(); if (d.policy) openInfoModal(d.policy); else if (d.tab && d.tab !== currentTab) { openEventId = ''; openTripId = ''; openModalidade = ''; setTab(d.tab); } }
    if (d.type === 'sc-focus') flash(d.key);
    if (d.type === 'sc-scroll') window.scrollTo({ top: d.foot ? document.body.scrollHeight : 0, behavior: 'smooth' });
  });
  /* Um clique segue o site normalmente (aba, link, abrir produto). Dois cliques abrem a edição do que está por cima, visível na página atual. */
  let pend = null, bypass = false;
  const pick = (e) => {
    const stack = document.elementsFromPoint(e.clientX, e.clientY);
    const bi = stack.findIndex(n => n.matches && n.matches('.sf-modal-backdrop:not(.hidden), .sf-drawer-backdrop:not(.hidden)'));
    const vis = bi >= 0 ? stack.slice(0, bi) : stack;
    const root = vis.find(n => n.matches && n.matches('.sf-modal, .sf-drawer'));
    const pool = root ? vis.filter(n => root.contains(n)) : vis;
    return pool.find(n => n.dataset && n.dataset.sck && n.offsetParent !== null || (n.dataset && n.dataset.sck && getComputedStyle(n).position === 'fixed')) || null;
  };
  document.addEventListener('click', (e) => {
    if (bypass || e.detail > 1) { if (e.detail > 1) { e.preventDefault(); e.stopPropagation(); } return; }
    const t0 = e.target, x = e.clientX, y = e.clientY; e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    clearTimeout(pend); pend = setTimeout(() => { const t = t0.isConnected ? t0 : document.elementFromPoint(x, y); if (!t) return; bypass = true; try { t.click(); } finally { bypass = false; } }, 280);
  }, true);
  document.addEventListener('dblclick', (e) => {
    clearTimeout(pend); pend = null; e.preventDefault(); e.stopPropagation();
    const el = pick(e); if (!el) return;
    parent.postMessage({ type: 'sc-click', key: el.dataset.sck }, location.origin);
  }, true);
  parent.postMessage({ type: 'sc-ready' }, location.origin);
} else if (!NEEDS_CLOUD_FIRST) bootCloud();

/* === Mobile Native Bottom Dock + Badge Pop + Smart Scroll-to-Top + Error Shield (Site Público) === */
(function initSfMobileUX() {
  window.addEventListener('unhandledrejection', (ev) => {
    console.warn('[Metralha Store] Async error caught:', ev.reason);
  });
  if (!document.getElementById('sfMobileDock')) {
    const dock = document.createElement('nav');
    dock.id = 'sfMobileDock';
    dock.className = 'sf-mobile-dock';
    dock.setAttribute('aria-label', 'Navegação rápida');
    dock.innerHTML = `
      <button type="button" data-md-tab="inicio"><span class="dock-ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg></span><span>Início</span></button>
      <button type="button" data-md-tab="loja"><span class="dock-ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg></span><span>Loja</span></button>
      <button type="button" data-md-tab="eventos"><span class="dock-ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/></svg></span><span>Eventos</span></button>
      <button type="button" data-md-tab="associado"><span class="dock-ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></span><span>Sócio</span></button>
      <button type="button" data-md-cart="1"><span class="dock-ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg><em id="sfDockCount" class="dock-badge" hidden>0</em></span><span>Sacola</span></button>
    `;
    document.body.appendChild(dock);
    dock.addEventListener('click', (e) => {
      const btn = e.target.closest('button'); if (!btn) return;
      if (btn.dataset.mdCart) { document.getElementById('sfCartBtn')?.click(); return; }
      if (btn.dataset.mdTab) { setTab(btn.dataset.mdTab); }
    });
    syncStoreDock(cart.reduce((n,i)=>n+i.qty,0));
  }
  if (!document.getElementById('sfTopBtn')) {
    const topBtn = document.createElement('button');
    topBtn.id = 'sfTopBtn';
    topBtn.type = 'button';
    topBtn.className = 'sf-top-btn';
    topBtn.setAttribute('aria-label', 'Voltar ao topo');
    topBtn.textContent = '↑';
    document.body.appendChild(topBtn);
    topBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    window.addEventListener('scroll', () => { topBtn.classList.toggle('show', window.scrollY > 480); }, { passive: true });
  }
})();
