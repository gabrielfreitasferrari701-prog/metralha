import {fulfillmentRows} from './fulfillment-core.js';
/* Fases 41–43: planejamento, custos de aquisição e recebimentos em memória. */
import {stockRows,stockMin,unitCost,pendingDemand,hasVariantStock,variantOf,optionList,changeStock,stockLog} from './shop-core.js';
import {todayIso} from './ui.js';
const validQty=n=>Number.isSafeInteger(n)&&n>=0;
const costCents=v=>v===null||v===undefined||String(v).trim()===''?null:Number.isFinite(Number(v))&&Number(v)>=0&&Number(v)<=999999999?Math.round(Number(v)*100):null;
export const freightOf=po=>(costCents(po?.freightCost)??0)/100;
const open=po=>['Rascunho','Solicitado','Parcial'].includes(po.status);
const key=(id,o,c='')=>JSON.stringify([id,o,c||'']);
const sum=(xs,f)=>xs.reduce((n,x)=>n+f(x),0);
export function purchaseSummary(po){
 const items=po.items||[],ordered=sum(items,i=>Number(i.qty)||0),received=sum(items,i=>Number(i.received)||0);
 const knownOrder=sum(items,i=>(costCents(i.cost)??0)*(Number(i.qty)||0)),knownReceived=sum(items,i=>(costCents(i.cost)??0)*(Number(i.received)||0));
 const unknownOrder=sum(items,i=>costCents(i.cost)===null?Number(i.qty)||0:0),unknownReceived=sum(items,i=>costCents(i.cost)===null?Number(i.received)||0:0);
 return {ordered,received,pending:Math.max(0,ordered-received),freight:freightOf(po),totalCost:(knownOrder+(costCents(po.freightCost)??0))/100,knownOrder:knownOrder/100,knownReceived:knownReceived/100,unknownOrder,unknownReceived};
}
export function reorderPlan(s){
 const incoming=new Map(),produced=new Map(),byOption=new Map();
 for(const r of fulfillmentRows(s)){const n=Math.max(0,r.produced-r.picked),k=key(r.li.productId,r.li.option,r.li.color),o=key(r.li.productId,r.li.option);produced.set(k,(produced.get(k)||0)+n);byOption.set(o,(byOption.get(o)||0)+n);}
 for(const po of (s.purchaseOrders||[]).filter(open))for(const i of po.items||[]){
  const k=key(i.productId,i.option,i.color),r=incoming.get(k)||{draft:0,ordered:0};r[po.status==='Rascunho'?'draft':'ordered']+=Math.max(0,(Number(i.qty)||0)-(Number(i.received)||0));incoming.set(k,r);
 }
 return (s.products||[]).flatMap(p=>stockRows(p).map(v=>{
  const made=p.stockControl===false,c=hasVariantStock(p)?v.color:undefined,demand=Math.max(0,pendingDemand(s,p,v.option,c)-(made?((c===undefined?byOption.get(key(p.id,v.option)):produced.get(key(p.id,v.option,c)))||0):0)),r=incoming.get(key(p.id,v.option,v.color))||{draft:0,ordered:0};
  const need=Math.max(0,Math.ceil(demand+(made?0:stockMin(p))-(made?0:v.qty)-r.ordered-r.draft)),cost=unitCost(p);
  return {product:p.id,name:p.name,supplier:p.supplierId||'',option:v.option,color:v.color,made,available:made?null:v.qty,demand,minimum:made?0:stockMin(p),...r,need,estimate:cost===null?null:Math.round(need*cost*100)/100};
 }));
}
export function supplierPerformance(s,today=todayIso()){
 return (s.suppliers||[]).map(sup=>{
  const list=(s.purchaseOrders||[]).filter(p=>p.supplierId===sup.id),completed=list.filter(p=>p.status==='Recebido'),dated=completed.filter(p=>p.completedDate&&p.due);
  return {id:sup.id,name:sup.name,open:list.filter(open).length,late:list.filter(p=>['Solicitado','Parcial'].includes(p.status)&&p.due&&p.due<today).length,completed:completed.length,onTime:dated.length?Math.round(100*dated.filter(p=>p.completedDate<=p.due).length/dated.length):null,dated:dated.length};
 });
}
export function acquisitionHistory(s){
 const rows=[];
 for(const po of s.purchaseOrders||[])for(const receipt of po.history||[])for(const i of receipt.items||[]){
  if(receipt.type!=='receipt')continue;
  rows.push({code:po.code,supplier:po.supplierName,at:receipt.date||receipt.at,productId:i.productId,name:i.name,option:i.option,color:i.color,qty:i.qty,cost:i.cost,amount:i.cost===null?null:Math.round(i.qty*i.cost*100)/100});
 }
 return rows.sort((a,b)=>String(b.at).localeCompare(String(a.at)));
}
const find=(s,id)=>{const list=(s.purchaseOrders||[]).filter(p=>p.id===id);if(list.length!==1)throw Error('Pedido indisponível.');return list[0];};
const history=(s,po,entry)=>{(po.history||=[]).push({at:new Date().toISOString(),by:s.user?.name||'Diretoria',...entry});};
export function editPurchaseCosts(s,id,values,freight){
 const po=find(s,id);if(po.status!=='Rascunho'||po.items.some(i=>Number(i.received)>0)||(s.finObligations||[]).some(o=>(!o.cancelled||(o.payments||[]).length)&&o.sourceLink?.type==='purchase'&&o.sourceLink.id===id))throw Error('Somente rascunhos sem recebimentos ou vínculos permitem alterar custos.');
 if(!Array.isArray(values)||values.length!==po.items.length)throw Error('Custos inválidos.');
 const costs=values.map(v=>{if(v===null||v===undefined||String(v).trim()==='')return null;const n=costCents(v);if(n===null)throw Error('Custo unitário inválido.');return n/100;});
 if(freight!==undefined){const f=String(freight??'').trim()===''?0:costCents(freight);if(f===null)throw Error('Frete inválido.');po.freightCost=String(freight??'').trim()===''?0:f/100;}po.items.forEach((i,n)=>i.cost=costs[n]);history(s,po,{type:'costs',text:'Custos revisados no rascunho.'});return po;
}
export function transitionPurchase(s,id,action){
 const po=find(s,id);
 if(action==='request'){if(po.status!=='Rascunho'||!po.items?.length)throw Error('Apenas rascunhos podem ser solicitados.');po.status='Solicitado';}
 else if(action==='cancel'){if(!['Rascunho','Solicitado'].includes(po.status)||po.items.some(i=>Number(i.received)>0))throw Error('Pedido com recebimentos não pode ser cancelado.');if((s.finObligations||[]).some(o=>(!o.cancelled||(o.payments||[]).length)&&o.sourceLink?.type==='purchase'&&o.sourceLink.id===id))throw Error('Há compromisso financeiro vinculado. Confira-o com a Tesouraria antes de cancelar.');po.status='Cancelado';}
 else throw Error('Ação inválida.');
 history(s,po,{type:action,text:action==='request'?'Solicitado internamente, sem envio.':'Cancelado antes de receber.'});return po;
}
export function receivePurchase(s,id,quantities,receiptId,date=todayIso()){
 const original=find(s,id);
 if(!receiptId||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Identificação de recebimento inválida.');
 if((original.history||[]).some(h=>h.receiptId===receiptId))return null;
 if(!['Solicitado','Parcial'].includes(original.status))throw Error('Marque o pedido como solicitado antes de receber.');
 if(!Array.isArray(quantities)||quantities.length!==original.items.length)throw Error('Quantidades inválidas.');
 const next={...s,products:structuredClone(s.products||[]),purchaseOrders:structuredClone(s.purchaseOrders||[]),stockMovements:structuredClone(s.stockMovements||[])},po=find(next,id);
 const changes=po.items.map((i,index)=>({i,n:Number(quantities[index]),p:next.products.find(p=>p.id===i.productId)})).filter(x=>x.n!==0);
 if(!changes.length||changes.some(({i,n,p})=>!validQty(n)||!validQty(Number(i.qty))||!validQty(Number(i.received||0))||n>i.qty-(i.received||0)||!p||!optionList(p).includes(i.option)||(i.isMade!== (p.stockControl===false)&&!(i.isMade===undefined&&p.stockControl!==false))||(!i.isMade&&hasVariantStock(p)&&!variantOf(p,i.option,i.color))))throw Error('Revise quantidades, variantes e controle de estoque. Nenhum recebimento registrado.');
 const records=[];
 for(const {i,n,p} of changes){
  if(!i.isMade)changeStock(next,p,i.option,i.color,n,'Recebimento fornecedor',po.code,po.id);
  else stockLog(next,p,{option:i.option,color:i.color,type:'Produção recebida',reason:po.code+' · encomenda, sem entrada física',ref:po.id});
  i.received=(Number(i.received)||0)+n;
  records.push({productId:i.productId,name:i.name,option:i.option,color:i.color,qty:n,cost:costCents(i.cost)===null?null:costCents(i.cost)/100});
 }
 po.status=po.items.every(i=>Number(i.received)===Number(i.qty))?'Recebido':'Parcial';if(po.status==='Recebido')po.completedDate=date;
 history(next,po,{type:'receipt',receiptId,date,items:records});return next;
}
