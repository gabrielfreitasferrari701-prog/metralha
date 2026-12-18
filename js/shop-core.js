/* Regras da lojinha usadas no painel e no site: preço com promoção e desconto de sócio, estoque por opção, cupons, pedidos. */
import { applyDiscount, uid, shortCode, parseDate, sum, readFileAsDataUrl } from './ui.js';

export function promoActive(p, now = new Date()) {
  const pr = p.promo;
  if (!pr || !pr.active || !Number(pr.value)) return false;
  const s = parseDate(pr.startAt), e = parseDate(pr.endAt);
  if (s && s > now) return false;
  if (e && e < now) return false;
  return true;
}
/* Preço final: promoção primeiro, depois desconto de sócio sobre o preço cheio (vale o menor). */
export function priceInfo(p, isSocio = false, now = new Date()) {
  const base = Number(p.price || 0);
  const promo = promoActive(p, now) ? applyDiscount(base, p.promo) : null;
  const socio = Number(p.socioDiscount?.value) ? applyDiscount(base, p.socioDiscount) : null;
  let final = promo ?? base;
  let reason = promo !== null ? 'promo' : '';
  if (isSocio && socio !== null && socio < final) { final = socio; reason = 'socio'; }
  return { base, final, promo, socio, reason, struck: final < base ? base : null };
}

export function optionList(p) { return (p.options && p.options.length) ? p.options : ['Único']; }
export function stockOf(p, option) {
  if (p.stockControl === false) return Infinity;
  return Math.max(0, Number((p.stockByOption || {})[option] ?? 0));
}
export function totalStock(p) {
  if (p.stockControl === false) return Infinity;
  return sum(optionList(p), o => stockOf(p, o));
}

export function validateCoupon(state, code, subtotal, buyerKey = '') {
  code = String(code || '').trim().toUpperCase();
  if (!code) return { ok: false, msg: '' };
  const c = (state.coupons || []).find(x => x.code === code);
  if (!c || !c.active) return { ok: false, msg: 'Cupom inválido ou pausado.' };
  if (c.validUntil && parseDate(c.validUntil + 'T23:59') < new Date()) return { ok: false, msg: 'Cupom vencido.' };
  if (c.maxUses && c.uses >= c.maxUses) return { ok: false, msg: 'Cupom esgotado.' };
  if (c.minValue && subtotal < c.minValue) return { ok: false, msg: `Cupom vale para compras a partir de R$ ${c.minValue}.` };
  if (c.onePerPerson && buyerKey && (c.usedBy || []).includes(buyerKey)) return { ok: false, msg: 'Você já usou este cupom.' };
  const discount = Math.min(subtotal, c.type === 'brl' ? Number(c.value) : Math.round(subtotal * Number(c.value)) / 100);
  return { ok: true, coupon: c, discount, msg: `Cupom ${c.code} aplicado.` };
}

/* lines: [{ productId, option, color, qty }] */
export function buildShopOrder(state, { lines, buyer, whatsapp = '', email = '', cpf = '', isSocio = false, couponCode = '', channel = 'Online', payment = 'Pix', status = 'Aprovado', sellerName = '' }) {
  const items = [];
  for (const l of lines) {
    const p = state.products.find(x => x.id === l.productId);
    if (!p) throw new Error('Produto não encontrado');
    if (!l.qty) continue;
    const st = stockOf(p, l.option);
    if (l.qty > st) throw new Error(st ? `Só restam ${st} de ${p.name} (${l.option})` : `${p.name} (${l.option}) esgotado`);
    if (p.limitPerOrder && l.qty > p.limitPerOrder) throw new Error(`Limite de ${p.limitPerOrder} por pedido em ${p.name}`);
    const unit = priceInfo(p, isSocio).final;
    items.push({ productId: p.id, name: `${p.name}${l.option && l.option !== 'Único' ? ` (${l.option})` : ''}${l.color && (p.colors || []).length > 1 ? ` • ${l.color}` : ''}`, option: l.option, color: l.color || '', qty: l.qty, unit, pickedUp: false, pickedAt: '', pickedBy: '' });
  }
  if (!items.length) throw new Error('Carrinho vazio');
  const subtotal = sum(items, i => i.unit * i.qty);
  const cp = validateCoupon(state, couponCode, subtotal, (cpf || whatsapp || email).replace(/\W/g, ''));
  if (couponCode && !cp.ok) throw new Error(cp.msg);
  const discount = cp.ok ? cp.discount : 0;
  const now = new Date();
  return {
    id: uid('ord'), code: shortCode().slice(0, 6), buyer, whatsapp, email, cpf, isSocio, channel, payment, sellerName,
    items: items.map(i => `${i.qty}x ${i.name}`).join(', '), lineItems: items,
    subtotal, discount, coupon: cp.ok ? cp.coupon.code : '', total: Math.max(0, subtotal - discount),
    status, reason: '', proof: '', pickedUpByOther: false, otherPersonName: '', pickupLog: [],
    createdAt: now.toISOString(), date: now.toLocaleString('pt-BR').slice(0, 17)
  };
}
/* Baixa (sign=1) ou devolve (sign=-1) o estoque e conta o cupom. */
export function commitShopOrder(state, o, sign = 1) {
  for (const li of o.lineItems || []) {
    const p = state.products.find(x => x.id === li.productId);
    if (!p || p.stockControl === false) continue;
    p.stockByOption = p.stockByOption || {};
    p.stockByOption[li.option] = Math.max(0, Number(p.stockByOption[li.option] || 0) - sign * li.qty);
    p.stock = totalStock(p);
    p.sold = Math.max(0, (p.sold || 0) + sign * li.qty);
  }
  if (o.coupon) { const c = state.coupons.find(x => x.code === o.coupon); if (c) { c.uses = Math.max(0, (c.uses || 0) + sign); const key = (o.cpf || o.whatsapp || o.email || '').replace(/\W/g, ''); if (sign > 0 && key) c.usedBy = [...new Set([...(c.usedBy || []), key])]; } }
}
export function pickupStatus(o) {
  const items = o.lineItems || [];
  if (!items.length) return 'Concluído';
  const done = items.filter(i => i.pickedUp).length;
  return done === 0 ? 'Pendente' : done < items.length ? 'Parcial' : 'Concluído';
}

/* ---------- Migração ---------- */
export function migrateShop(state) {
  const legacyStock = (p) => { const opts = optionList(p); if (p.stockByOption) return p.stockByOption; const base = Math.floor((p.stock || 0) / opts.length); let rem = (p.stock || 0) - base * opts.length; const out = {}; opts.forEach(o => { out[o] = base + (rem-- > 0 ? 1 : 0); }); return out; };
  (state.products || []).forEach((p, i) => {
    if (p.images) return;
    p.images = p.img ? [p.img] : [];
    p.socioDiscount = p.socioPrice && p.socioPrice < p.price ? { type: 'brl', value: Math.round((p.price - p.socioPrice) * 100) / 100 } : { type: 'pct', value: 0 };
    if (p.oldPrice) { p.promo = { active: true, type: 'pct', value: Math.round((1 - p.price / p.oldPrice) * 100), startAt: '', endAt: '' }; p.price = p.oldPrice; delete p.oldPrice; }
    else p.promo = { active: false, type: 'pct', value: 10, startAt: '', endAt: '' };
    p.featured = p.promo.active || p.featured === true;
    p.stockControl = !/encomenda/i.test(p.note || '');
    p.stockByOption = legacyStock(p);
    p.stock = totalStock(p) === Infinity ? 0 : totalStock(p);
    p.sortOrder = i;
    p.description = p.description || p.note || '';
    p.limitPerOrder = /limite: ?1/i.test(p.note || '') ? 1 : 0;
    p.kitItems = p.kitItems || [];
    p.sold = p.sold || 0;
  });
  (state.coupons || []).forEach(c => { if (c.type) return; c.type = 'pct'; c.value = c.discountPct; c.maxUses = c.unlimited ? 0 : 50; c.validUntil = ''; c.minValue = 0; c.usedBy = []; });
  (state.orders || []).forEach(o => {
    if (o.createdAt) return;
    const d = parseDate(o.date); o.createdAt = (d || new Date()).toISOString();
    o.code = String(o.id).replace(/\D/g, '').slice(-6) || shortCode().slice(0, 6);
    o.channel = o.channel || 'Online'; o.reason = ''; o.proof = ''; o.email = ''; o.cpf = ''; o.coupon = ''; o.discount = 0; o.subtotal = o.total; o.pickupLog = [];
    o.lineItems = (o.lineItems || []).map(li => { const name = li.name.replace(/\s*\(([^)]+)\)\s*$/, ''); const opt = (li.name.match(/\(([^)]+)\)\s*$/) || [])[1] || 'Único'; const p = state.products.find(x => x.name === name); return { productId: p?.id || '', name: li.name, option: opt, color: '', qty: li.qty, unit: p ? p.price : 0, pickedUp: !!li.pickedUp, pickedAt: '', pickedBy: '' }; });
  });
  const sc = state.storeConfig = state.storeConfig || {};
  sc.bannerImg = sc.bannerImg || ''; sc.logoImg = sc.logoImg || ''; sc.slogan = sc.slogan || 'SELVA! 🦁';
  sc.cnpj = sc.cnpj || '31.736.574/0001-56'; sc.sellerName = sc.sellerName || 'Associação Atlética Acadêmica Paulo Henrique Kohatsu';
  sc.requireApproval = sc.requireApproval ?? false; sc.maxInstallments = sc.maxInstallments || 3;
  (state.forms || []).forEach(f => { (f.fields || []).forEach(fl => { fl.help = fl.help || ''; fl.options = fl.options || []; }); f.responses = f.responses || []; f.closesAt = f.closesAt || ''; f.limit = f.limit || 0; f.slug = f.slug || f.id; });
}

export const FIELD_TYPES = ['Texto curto', 'Texto longo', 'Número', 'E-mail', 'Telefone', 'CPF', 'Data', 'Múltipla escolha', 'Caixas de seleção', 'Lista suspensa', 'Arquivo'];
export const hasOptions = (t) => ['Múltipla escolha', 'Caixas de seleção', 'Lista suspensa'].includes(t);
/* Campos de formulário para o site e para o teste no painel. cls: classe dos inputs */
export function formFieldsHtml(f, cls = 'input') {
  return f.fields.map((fl, i) => {
    const req = fl.required ? 'required' : '';
    const name = 'q' + i;
    let input;
    switch (fl.type) {
      case 'Texto longo': input = `<textarea class="${cls}" name="${name}" rows="3" ${req}></textarea>`; break;
      case 'Número': input = `<input class="${cls}" type="number" name="${name}" ${req}/>`; break;
      case 'E-mail': input = `<input class="${cls}" type="email" name="${name}" ${req}/>`; break;
      case 'Telefone': input = `<input class="${cls}" type="tel" name="${name}" placeholder="(65) 99999-9999" ${req}/>`; break;
      case 'CPF': input = `<input class="${cls}" name="${name}" placeholder="000.000.000-00" pattern="[0-9.\\-]{11,14}" ${req}/>`; break;
      case 'Data': input = `<input class="${cls}" type="date" name="${name}" ${req}/>`; break;
      case 'Múltipla escolha': input = `<div class="opt-list">${fl.options.map(o => `<label><input type="radio" name="${name}" value="${escA(o)}" ${req}/> ${escA(o)}</label>`).join('')}</div>`; break;
      case 'Caixas de seleção': input = `<div class="opt-list">${fl.options.map(o => `<label><input type="checkbox" name="${name}" value="${escA(o)}"/> ${escA(o)}</label>`).join('')}</div>`; break;
      case 'Lista suspensa': input = `<select class="${cls}" name="${name}" ${req}><option value="">Selecione…</option>${fl.options.map(o => `<option>${escA(o)}</option>`).join('')}</select>`; break;
      case 'Arquivo': input = `<input class="${cls}" type="file" name="${name}" accept="image/*,application/pdf" ${req}/>`; break;
      default: input = `<input class="${cls}" name="${name}" ${req}/>`;
    }
    return `<div class="form-group sf-form-group"><label class="form-label">${escA(fl.label)}${fl.required ? ' *' : ''}</label>${fl.help ? `<div class="field-help">${escA(fl.help)}</div>` : ''}${input}</div>`;
  }).join('');
}
const escA = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/* Lê as respostas (arquivos viram dataURL comprimido). */
export async function readFormAnswers(f, form, compress) {
  const fd = new FormData(form); const answers = {};
  for (let i = 0; i < f.fields.length; i++) {
    const fl = f.fields[i]; const name = 'q' + i;
    if (fl.type === 'Caixas de seleção') answers[fl.label] = fd.getAll(name).join(', ');
    else if (fl.type === 'Arquivo') { const file = fd.get(name); answers[fl.label] = file && file.size ? (file.size > 3 * 1048576 ? '(arquivo acima de 3 MB)' : (/^image\//.test(file.type) ? await compress(file, 1400) : await readFileAsDataUrl(file))) : ''; }
    else answers[fl.label] = fd.get(name) || '';
  }
  return answers;
}
export function formOpen(f) {
  if (!f.active) return false;
  if (f.closesAt && parseDate(f.closesAt) < new Date()) return false;
  if (f.limit && (f.responses || []).length >= f.limit) return false;
  return true;
}
