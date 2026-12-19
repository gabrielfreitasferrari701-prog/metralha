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
export const variantKey=(option,color='')=>JSON.stringify([String(option||'Único'),String(color||'')]);
export const hasVariantStock=p=>Array.isArray(p.variants)&&p.variants.length>0;
export const variantOf=(p,option,color)=>p.variants?.find(v=>v.option===option&&v.color===(color||''));
export function stockOf(p, option, color) {
  if (p.stockControl === false) return Infinity;
  if(hasVariantStock(p)){const rows=p.variants.filter(v=>v.option===option&&(color===undefined||v.color===color));return sum(rows,v=>Math.max(0,Number(v.qty)||0));}
  return Math.max(0, Number((p.stockByOption || {})[option] ?? 0));
}
export function totalStock(p) {
  if (p.stockControl === false) return Infinity;
  return sum(optionList(p), o => stockOf(p, o));
}
export const stockRows=p=>hasVariantStock(p)?p.variants.map(v=>({...v,qty:Math.max(0,Number(v.qty)||0)})):optionList(p).map(option=>({option,color:'',qty:p.stockControl===false?0:stockOf(p,option),sku:p.sku||'',photo:''}));
export function syncProductStock(p){if(hasVariantStock(p))p.stockByOption=Object.fromEntries(optionList(p).map(o=>[o,sum(p.variants.filter(v=>v.option===o),v=>Number(v.qty)||0)]));p.stock=p.stockControl===false?0:totalStock(p);}
export function stockLog(state,p,{option='',color='',delta=0,type,reason='',ref='',before=null,after=null}){const h=state.stockMovements||=[];h.unshift({id:uid('stk'),at:new Date().toISOString(),productId:p.id,product:p.name,option,color,delta,type,reason,ref,before,after,by:state.user?.name||'Loja pública'});if(h.length>1000)h.length=1000;}
export function changeStock(state,p,option,color,delta,type='Ajuste',reason='',ref=''){
 if(p.stockControl===false)throw Error('Produto sob encomenda: habilite o estoque antes de registrar uma entrada.');
 if(!optionList(p).includes(option))throw Error('Opção não cadastrada.');
 const d=Number(delta);if(!Number.isInteger(d))throw Error('Quantidade deve ser inteira.');
 const v=hasVariantStock(p)?variantOf(p,option,color):null;if(hasVariantStock(p)&&!v)throw Error('Selecione uma combinação válida de tamanho e cor.');
 const before=stockOf(p,option,v?color:undefined),after=before+d;if(after<0)throw Error('Quantidade superior ao estoque disponível.');
 if(v)v.qty=after;else (p.stockByOption||={})[option]=after;syncProductStock(p);if(d)stockLog(state,p,{option,color:v?color:'',delta:d,type,reason,ref,before,after});return after;
}
export const isCommitted=o=>o.inventoryCommitted===true||(o.inventoryCommitted===undefined&&o.status==='Aprovado');
export const pickedQty=li=>Math.max(0,Math.min(Number(li.qty)||0,Number(li.pickedQty ?? (li.pickedUp?li.qty:0))||0));
export const isMadeToOrder=(state,li)=>li.stockTracked===false||(li.stockTracked===undefined&&state.products.find(p=>p.id===li.productId)?.stockControl===false);
export const readyQty=(state,o,li)=>Math.max(pickedQty(li),Math.min(Number(li.qty)||0,Number(li.readyQty ?? (!isMadeToOrder(state,li)&&isCommitted(o)?li.qty:0))||0));
export const remainingQty=li=>Math.max(0,(Number(li.qty)||0)-pickedQty(li));
export const orderBalance=o=>Math.max(0,Math.round((Number(o.total||0)-(o.installments?.length?sum(o.installments.filter(i=>i.status==='Pago'),i=>Number(i.amount)||0):o.status==='Aprovado'?Number(o.total)||0:0))*100)/100);
export const pickupAvailable=(state,o,li)=>o.status==='Aprovado'&&orderBalance(o)===0?Math.max(0,readyQty(state,o,li)-pickedQty(li)):0;
export function orderStage(state,o){
 if(o.status!=='Aprovado')return o.status;
 if(pickupStatus(o)==='Concluído')return 'Concluído';
 if(orderBalance(o)>0)return 'Pagamento pendente';
 if((o.lineItems||[]).some(li=>pickupAvailable(state,o,li)>0))return 'Pronto para retirar';
 return (o.lineItems||[]).some(li=>li.productionStarted)?'Em produção':'A preparar';
}
export function orderLog(state,o,text){(o.orderLog||=[]).unshift({at:new Date().toISOString(),text,by:state.user?.name||'Diretoria'});}
export function setLineReady(state,o,li,qty){
 qty=Number(qty);if(o.status!=='Aprovado'||!Number.isInteger(qty)||qty<pickedQty(li)||qty>Number(li.qty))throw Error('Quantidade pronta inválida.');
 li.readyQty=qty;li.productionStarted=true;orderLog(state,o,li.name+': '+qty+' de '+li.qty+' prontas.');
}
export function deliverOrder(state,o,quantities,recipient){
 if(o.status!=='Aprovado'||orderBalance(o)>0)throw Error('Confirme a quitação antes da retirada.');
 recipient=String(recipient||'').trim();if(!recipient)throw Error('Informe quem está retirando.');
 const lines=o.lineItems||[],nums=lines.map((li,i)=>Number(quantities[i]||0));
 if(!nums.some(n=>n>0)||nums.some((n,i)=>!Number.isInteger(n)||n<0||n>pickupAvailable(state,o,lines[i])))throw Error('Informe somente quantidades prontas e ainda não retiradas.');
 nums.forEach((n,i)=>{if(!n)return;const li=lines[i],p=state.products.find(p=>p.id===li.productId);li.pickedQty=pickedQty(li)+n;li.pickedUp=li.pickedQty===Number(li.qty);li.pickedAt=new Date().toISOString();li.pickedBy=recipient;if(p)stockLog(state,p,{option:li.option,color:li.color,type:'Entrega',reason:n+' un. — Pedido #'+o.code,ref:o.id,delta:0});});
 const description=nums.map((n,i)=>n?n+'x '+lines[i].name:'').filter(Boolean).join(', ')+' → '+recipient;
 (o.pickupLog||=[]).push({at:new Date().toISOString(),text:description});orderLog(state,o,'Retirada: '+description);
}
export function reservedQty(state,p,option,color){return sum((state.orders||[]).filter(o=>['Aprovado','Pendente'].includes(o.status)&&isCommitted(o)).flatMap(o=>o.lineItems||[]).filter(li=>li.productId===p.id&&!li.pickedUp&&!isMadeToOrder(state,li)&&(!option||li.option===option)&&(color===undefined||(li.color||'')===color)),li=>remainingQty(li));}
export function pendingDemand(state,p,option,color){return sum((state.orders||[]).filter(o=>['Aprovado','Pendente'].includes(o.status)&&(p.stockControl===false||!isCommitted(o))).flatMap(o=>o.lineItems||[]).filter(li=>li.productId===p.id&&!li.pickedUp&&(!option||li.option===option)&&(color===undefined||(li.color||'')===color)),li=>remainingQty(li));}
export function unitCost(p){if(p.unitCost===null||p.unitCost===undefined||p.unitCost==='')return null;const n=Number(p.unitCost);return Number.isFinite(n)&&n>=0?n:null;}
export const stockMin=p=>Math.max(0,Number(p.minStock??3)||0);
export function lowStock(p){return p.stockControl!==false&&stockRows(p).some(v=>v.qty<=stockMin(p));}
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
export function buildShopOrder(state, { lines, items: legacyItems, buyer, customer, whatsapp = '', phone = '', email = '', cpf = '', isSocio = false, couponCode = '', channel = 'Online', payment = 'Pix', status = 'Aprovado', sellerName = '', deliveredNow=false }) {
  buyer=buyer||customer||'Cliente';whatsapp=whatsapp||phone||'';lines=lines||legacyItems||[];
  const items = [],requested=new Map(),totals=new Map();
  for (const l of lines) {
    const p = state.products.find(x => x.id === l.productId);
    if (!p) throw new Error('Produto não encontrado');
    const qty=Number(l.qty);if(!qty)continue;if(!Number.isInteger(qty)||qty<1)throw Error('Quantidade inválida.');
    const option=l.option||optionList(p)[0],color=l.color||p.colors?.[0]||'';
    if(!optionList(p).includes(option))throw Error('Opção não cadastrada: '+p.name);
    if(p.colors?.length&&!p.colors.includes(color))throw Error('Cor não cadastrada: '+p.name);
    if(hasVariantStock(p)&&!variantOf(p,option,color))throw Error('Variante indisponível: '+p.name);
    const key=JSON.stringify([p.id,option,hasVariantStock(p)?color:'']),n=(requested.get(key)||0)+qty;requested.set(key,n);
    const st=stockOf(p,option,hasVariantStock(p)?color:undefined);
    if(n>st)throw Error('Estoque insuficiente: '+p.name+' ('+option+(color?' · '+color:'')+')');
    const total=(totals.get(p.id)||0)+qty;totals.set(p.id,total);if(p.limitPerOrder&&total>p.limitPerOrder)throw Error('Limite de '+p.limitPerOrder+' por pedido em '+p.name);
    const unit=priceInfo(p,isSocio).final;
    items.push({productId:p.id,name:p.name+(option!=='Único'?' ('+option+')':'')+(color&&p.colors?.length>1?' • '+color:''),option,color,qty,unit,unitCost:unitCost(p),stockTracked:p.stockControl!==false,pickedUp:!!deliveredNow,pickedAt:deliveredNow?new Date().toISOString():'',pickedBy:deliveredNow?buyer:''});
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
    status, inventoryCommitted:false, reason: '', proof: '', pickedUpByOther: false, otherPersonName: '', pickupLog: [],
    createdAt: now.toISOString(), date: now.toLocaleString('pt-BR').slice(0, 17)
  };
}
/* Baixa (sign=1) ou devolve (sign=-1) o estoque e conta o cupom. */
export function commitShopOrder(state,o,sign=1){
 if(sign===1&&isCommitted(o)||sign===-1&&!isCommitted(o))return false;
 if(sign===-1&&(o.lineItems||[]).some(li=>pickedQty(li)>0))throw Error('Já houve retirada. Registre a devolução física antes do estorno.');
 const grouped=new Map();
 for(const li of o.lineItems||[]){const p=state.products.find(x=>x.id===li.productId);if(!p){if(sign===1)throw Error('Produto não encontrado: '+li.name);continue;}if(p.stockControl===false||li.stockTracked===false)continue;
 const option=li.option||optionList(p)[0],color=hasVariantStock(p)?li.color||'':'';
 if(!optionList(p).includes(option)||hasVariantStock(p)&&!variantOf(p,option,color))throw Error('Variante de pedido não cadastrada: '+li.name);
 const qty=Number(li.qty);if(!Number.isInteger(qty)||qty<1)throw Error('Quantidade inválida.');
 const key=JSON.stringify([p.id,option,color]),a=grouped.get(key)||{p,option,color,qty:0};a.qty+=qty;grouped.set(key,a);}
 if(sign===1)for(const a of grouped.values())if(a.qty>stockOf(a.p,a.option,hasVariantStock(a.p)?a.color:undefined))throw Error('Estoque insuficiente: '+a.p.name+' ('+a.option+')');
 for(const a of grouped.values())changeStock(state,a.p,a.option,a.color,-sign*a.qty,sign===1?'Reserva / venda':'Devolução ao disponível','Pedido #'+o.code,o.id);
 o.inventoryCommitted=sign===1;
 if(o.coupon){const c=state.coupons.find(x=>x.code===o.coupon);if(c){c.uses=Math.max(0,(c.uses||0)+sign);const key=(o.cpf||o.whatsapp||o.email||'').replace(/\W/g,'');if(sign>0&&key)c.usedBy=[...new Set([...(c.usedBy||[]),key])];}}
 return true;
}
export function pickupStatus(o) {
  const items = o.lineItems || [];
  if (!items.length) return 'Concluído';
  const done = sum(items,pickedQty), total=sum(items,i=>Number(i.qty)||0);
  return done === 0 ? 'Pendente' : done < total ? 'Parcial' : 'Concluído';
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
  (state.forms || []).forEach(f => { f.kind ||= /processo seletivo/i.test(f.title)?'Seleção':'Formulário'; (f.fields || []).forEach(fl => { fl.help = fl.help || ''; fl.options = fl.options || []; }); f.responses = f.responses || []; f.closesAt = f.closesAt || ''; f.limit = f.limit || 0; f.slug = f.slug || f.id; });
}

export const FIELD_TYPES = ['Texto curto', 'Texto longo', 'Número', 'E-mail', 'Telefone', 'CPF', 'Data', 'Múltipla escolha', 'Caixas de seleção', 'Lista suspensa', 'Arquivo', 'Seção'];
export const hasOptions = (t) => ['Múltipla escolha', 'Caixas de seleção', 'Lista suspensa'].includes(t);
/* Campos de formulário para o site e para o teste no painel. cls: classe dos inputs */
export function formFieldsHtml(f, cls = 'input') {
  return f.fields.map((fl, i) => {
    if(fl.type==='Seção')return `<section class="form-section" data-form-field="${i}"><h3>${escA(fl.label)}</h3><p class="field-help">${escA(fl.help||'')}</p></section>`;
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
    return `<div class="form-group sf-form-group" data-form-field="${i}"><label class="form-label">${escA(fl.label)}${fl.required ? ' *' : ''}</label>${fl.help ? `<div class="field-help">${escA(fl.help)}</div>` : ''}${input}</div>`;
  }).join('');
}
const escA = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/* Lê as respostas (arquivos viram dataURL comprimido). */
export function conditionalVisible(fields,index,values,visible=[]){
 const fl=fields[index];if(!fl.conditionField)return true;
 const parent=fields.findIndex(x=>x.id===fl.conditionField);
 return parent>=0&&parent<index&&visible[parent]!==false&&(values[parent]||[]).includes(fl.conditionValue);
}
export function bindFormLogic(f,form){
 const sync=()=>{const flags=[],values=[];for(let i=0;i<f.fields.length;i++){
  const group=form.querySelector('[data-form-field="'+i+'"]');if(!group)continue;
  const on=conditionalVisible(f.fields,i,values,flags);flags[i]=on;group.hidden=!on;
  const inputs=[...group.querySelectorAll('input,select,textarea')];inputs.forEach(el=>el.disabled=!on);
  values[i]=on?inputs.filter(el=>!['checkbox','radio'].includes(el.type)||el.checked).map(el=>el.value):[];
 }};
 form.addEventListener('change',sync);form.addEventListener('input',sync);sync();
}
export async function readFormAnswers(f, form, compress) {
  const fd = new FormData(form); const answers = {}, flags=[],values=[];
  for (let i = 0; i < f.fields.length; i++) {
    const fl = f.fields[i],name = 'q' + i;
    flags[i]=conditionalVisible(f.fields,i,values,flags);values[i]=flags[i]?fd.getAll(name):[];
    if(!flags[i]||fl.type==='Seção')continue;
    if(fl.type==='Caixas de seleção'){if(fl.required&&!values[i].length)throw Error('Responda: '+fl.label);answers[fl.label]=values[i].join(', ');}
    else if (fl.type === 'Arquivo') {const file=fd.get(name);if(fl.required&&!file?.size)throw Error('Anexe: '+fl.label);if(file?.size>3*1048576)throw Error('Arquivo acima de 3 MB: '+fl.label);if(file?.size&&!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type))throw Error('Formato não aceito: '+fl.label);answers[fl.label]=file?.size?(/^image\//.test(file.type)?await compress(file,1400):await readFileAsDataUrl(file)):'';}
    else {const v=String(fd.get(name)||'').trim();if(fl.required&&!v)throw Error('Responda: '+fl.label);answers[fl.label]=v;}
  }
  return answers;
}
export const realResponses=f=>(f.responses||[]).filter(r=>!r.test);
export function formOpen(f,now=new Date()) {
  if (!f.active) return false;
  if (f.opensAt && parseDate(f.opensAt)>now) return false;
  if (f.closesAt && parseDate(f.closesAt) < now) return false;
  if (f.limit && realResponses(f).length >= f.limit) return false;
  return true;
}

export function migrateInventory(state){
 state.stockMovements ||= [];state.suppliers ||= [];state.purchaseOrders ||= [];
 for(const p of state.products||[]){if(p.minStock===undefined)p.minStock=3;if(p.unitCost===undefined)p.unitCost=null;if(p.sku===undefined)p.sku='';if(p.collection===undefined)p.collection='';if(p.supplierId===undefined)p.supplierId='';if(p.variants?.length)syncProductStock(p);}
 for(const o of state.orders||[])if(o.inventoryCommitted===undefined)o.inventoryCommitted=o.status==='Aprovado'||(o.status==='Pendente'&&o.reserved===true);
}
