import {optionList,stockOf,hasVariantStock,variantOf,priceInfo} from './shop-core.js';
export const normalized=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function cleanCart(raw){
 if(!Array.isArray(raw))return [];
 const lines=new Map();
 for(const it of raw){if(!it||typeof it.id!=='string'||!Number.isSafeInteger(Number(it.qty))||Number(it.qty)<=0)continue;const option=String(it.option||'Único'),color=String(it.color||''),key=JSON.stringify([it.id,option,color]);const old=lines.get(key);if(old)old.qty+=Number(it.qty);else lines.set(key,{...it,option,color,qty:Number(it.qty)});}
 return [...lines.values()];
}
export function reviewCart(state,cart,isSocio=false){
 const totals=new Map(),variants=new Map();
 for(const it of cart){const p=state.products.find(p=>p.id===it.id);totals.set(it.id,(totals.get(it.id)||0)+it.qty);const k=JSON.stringify([it.id,it.option,hasVariantStock(p||{})?it.color:'']);variants.set(k,(variants.get(k)||0)+it.qty);}
 const rows=cart.map(it=>{const p=state.products.find(p=>p.id===it.id);let issue='';const unit=p?priceInfo(p,isSocio).final:0;
 if(!p||!p.published)issue='Produto indisponível na loja.';
 else if(!optionList(p).includes(it.option)||(p.colors?.length&&!p.colors.includes(it.color))||(hasVariantStock(p)&&!variantOf(p,it.option,it.color)))issue='Combinação indisponível.';
 else if(variants.get(JSON.stringify([it.id,it.option,hasVariantStock(p)?it.color:'']))>stockOf(p,it.option,hasVariantStock(p)?it.color:undefined))issue='Quantidade acima do estoque disponível.';
 else if(p.limitPerOrder&&totals.get(it.id)>p.limitPerOrder)issue='Limite por pedido: '+p.limitPerOrder+' un.';
 return {it,p,unit,issue,total:Math.round(unit*it.qty*100)/100,changed:p&&Number(it.price)!==unit};});
 return {rows,valid:rows.length>0&&!rows.some(r=>r.issue),subtotal:Math.round(rows.reduce((s,r)=>s+r.total,0)*100)/100};
}
export function filterCatalog(products,{query='',category='Todas',range='Todos',availability='Todos',sort='destaques',isSocio=false}={}){
 const q=normalized(query),price=p=>priceInfo(p,isSocio).final;
 const list=products.filter(p=>{const n=price(p),st=p.stockControl===false?Infinity:optionList(p).reduce((s,o)=>s+stockOf(p,o),0);
 return (!q||q.split(/\s+/).every(w=>normalized([p.name,p.category,p.collection,p.description].join(' ')).includes(w)))&&(category==='Todas'||p.category===category)&&
 (range==='Todos'||range==='ate49'&&n<50||range==='50a99'&&n>=50&&n<100||range==='100a199'&&n>=100&&n<200||range==='200mais'&&n>=200)&&
 (availability==='Todos'||availability==='disponivel'&&st>0&&st!==Infinity||availability==='encomenda'&&st===Infinity||availability==='promo'&&priceInfo(p,isSocio).promo!==null);});
 if(sort==='menor')list.sort((a,b)=>price(a)-price(b));else if(sort==='maior')list.sort((a,b)=>price(b)-price(a));else if(sort==='nome')list.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 return list;
}
