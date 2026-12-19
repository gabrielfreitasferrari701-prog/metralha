import {uid} from './ui.js';
import {pickedQty,isMadeToOrder,changeStock,orderLog,stockRows,reservedQty,hasVariantStock,stockLog} from './shop-core.js';
export const serviceTypes=['Troca','Devolução','Defeito'];
export const serviceStates=['Aberto','Em atendimento','Concluído','Cancelado'];
export const serviceCases=s=>(s.orders||[]).flatMap(o=>(o.afterSales||[]).map(c=>({o,c})));
export function serviceAvailable(o,i){
 const l=o.lineItems?.[i];if(!l)return 0;
 return Math.max(0,pickedQty(l)-(o.afterSales||[]).filter(c=>c.line===i&&c.status!=='Cancelado').reduce((n,c)=>n+c.qty,0));
}
export function createService(state,o,{line,qty,type,reason}){
 const l=o.lineItems?.[line];qty=Number(qty);reason=String(reason||'').trim();
 if(!state.orders.includes(o)||o.status!=='Aprovado'||!l||!serviceTypes.includes(type)||!Number.isSafeInteger(qty)||qty<1||qty>serviceAvailable(o,line)||!reason)throw Error('Confira o item entregue, a quantidade e o motivo.');
 const c={id:uid('pos'),line,productId:l.productId,name:l.name,option:l.option,color:l.color,qty,type,reason,status:'Aberto',createdAt:new Date().toISOString(),history:[]};
 (o.afterSales||=[]).unshift(c);orderLog(state,o,'Pós-venda aberto: '+type+' · '+qty+'x '+l.name);return c;
}
export function transitionService(state,o,c,status,{note='',restock=0}={}){
 note=String(note).trim();restock=Number(restock);
 if(!state.orders.includes(o)||!o.afterSales?.includes(c)||!note||!Number.isSafeInteger(restock)||restock<0||restock>c.qty)throw Error('Informe a resolução e a quantidade válida.');
 const choices=c.status==='Aberto'?['Em atendimento','Cancelado']:c.status==='Em atendimento'?['Concluído','Cancelado']:[];
 if(!choices.includes(status)||restock&&status!=='Concluído')throw Error('Transição inválida.');
 if(restock){
  const l=o.lineItems?.[c.line],p=state.products.find(p=>p.id===c.productId);
  if(!l||l.productId!==c.productId||l.option!==c.option||(l.color||'')!==(c.color||'')||!p||isMadeToOrder(state,l))throw Error('Item sem estoque rastreável; registre a resolução sem reintegração.');
  changeStock(state,p,c.option,c.color||'',restock,'Pós-venda',note,c.id);
 }
 c.status=status;c.restocked=restock;c.updatedAt=new Date().toISOString();
 c.history.unshift({status,note,restock,at:c.updatedAt,by:state.user?.name||'Diretoria'});
 orderLog(state,o,'Pós-venda '+status+': '+c.name+' · '+note);
 return c;
}
export function countSnapshot(state,p){
 if(!state.products.includes(p)||p.stockControl===false)throw Error('Produto sem controle de estoque.');
 return stockRows(p).map(v=>({option:v.option,color:v.color||'',available:v.qty,reserved:reservedQty(state,p,v.option,hasVariantStock(p)?v.color:undefined)}));
}
export function registerCount(state,p,snapshot,counts,reason){
 reason=String(reason||'').trim();const current=countSnapshot(state,p);
 if(JSON.stringify(current)!==JSON.stringify(snapshot))throw Error('O estoque mudou. Reabra a contagem antes de confirmar.');
 if(!reason||!Array.isArray(counts)||counts.length!==current.length||!current.length)throw Error('Informe todas as contagens e o motivo.');
 const nums=counts.map(v=>v===''||v==null?NaN:Number(v));
 if(nums.some((n,i)=>!Number.isSafeInteger(n)||n<current[i].reserved||n>100000))throw Error('Conte unidades inteiras, incluindo as reservadas. Não pode faltar uma reserva.');
 const ref=uid('inv');
 current.forEach((r,i)=>{const delta=nums[i]-r.reserved-r.available;if(delta)changeStock(state,p,r.option,r.color,delta,'Contagem física',reason,ref);else stockLog(state,p,{option:r.option,color:r.color,type:'Contagem física',reason,ref,before:r.available,after:r.available});});
 return ref;
}
