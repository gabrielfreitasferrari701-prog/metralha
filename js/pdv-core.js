import {buildOrder,commitOrder,currentLot,lotPrice} from './events-core.js';
import {buildShopOrder,commitShopOrder,priceInfo,orderLog} from './shop-core.js';
import {recordSalePayment,makePlan,paidSoFar} from './sales-extras.js';
import {uid,todayIso,shortCode} from './ui.js';
const cents=n=>Math.round(Number(n||0)*100);
const brl=n=>n/100;
const sum=(a,f=x=>x)=>a.reduce((s,x)=>s+f(x),0);
export function allocateCents(total,weights){
 const base=sum(weights);if(!base)return weights.map(()=>0);
 const nums=weights.map(w=>Math.floor(total*w/base));let rest=total-sum(nums);
 const order=weights.map((w,i)=>({i,r:total*w%base})).sort((a,b)=>b.r-a.r||a.i-b.i);
 for(const {i} of order){if(!rest)break;nums[i]++;rest--;}return nums;
}
export function pdvAmounts(items,extra=0,discount=0,rate=0,cash=0){
 const gross=sum(items,i=>cents(i.unit)*i.qty)+cents(extra),d=Math.min(gross,Math.max(0,cents(discount))),total=gross-d,fee=Math.round(total*Math.max(0,Math.min(100,Number(rate)||0))/100);
 return {subtotal:brl(gross),discount:brl(d),total:brl(total),fee:brl(fee),net:brl(total-fee),change:brl(Math.max(0,cents(cash)-total))};
}
function validateEvent(ev,items){
 if(!ev||ev.cancelled)throw Error('Evento indisponível.');
 const demand=new Map(),combos=new Map();
 function add(typeId,n){const t=ev.ticketTypes.find(x=>x.id===typeId),l=t&&currentLot(t,'presencial');if(!l)throw Error('Lote indisponível: '+(t?.name||typeId));const old=demand.get(l.id)||{l,n:0};old.n+=n;demand.set(l.id,old);}
 for(const i of items){if(i.kind==='ev_lot')add(i.typeId,i.qty);else{const c=ev.combos.find(c=>c.id===i.comboId&&c.active!==false);if(!c||!c.items?.length)throw Error('Combo indisponível.');combos.set(c.id,(combos.get(c.id)||0)+i.qty);if(c.limit&&Number(c.sold||0)+combos.get(c.id)>c.limit)throw Error('Limite do combo atingido.');for(const ci of c.items)add(ci.typeId,ci.qty*i.qty);}}
 for(const {l,n} of demand.values())if(!l.infinite&&Number(l.sold||0)+n>Number(l.qty))throw Error('Quantidade superior ao lote: '+l.name);
 const count=sum([...demand.values()],x=>x.n);if(ev.maxPerOrder&&count>ev.maxPerOrder)throw Error('Limite de ingressos por pedido: '+ev.maxPerOrder);
}
export function pdvActors(state){
 const user=state.user||{},members=(state.members||[]).filter(m=>m.name&&m.active!==false&&!['Membro','Inativo'].includes(m.role)&&m.status!=='Inativo');
 const current=members.find(m=>m.email&&m.email===user.email)||members.find(m=>m.name===user.name);
 return [...(current?[]:[{id:'current',name:user.name||'Diretoria'}]),...members.map(m=>({id:m.id,name:m.name}))];
}
export function pdvActor(state){const a=pdvActors(state);return a.find(x=>x.id===state.pdvOperatorId)||a.find(x=>x.name===state.user?.name)||a[0];}
function receivingAccount(state,pay,id){
 const accounts=(state.accounts||[]).filter(a=>a.active!==false);
 const account=id?accounts.find(a=>a.id===id):pay==='Dinheiro'?accounts.find(a=>/caixa/i.test(a.type+' '+a.name)):accounts.find(a=>a.id===(state.storeConfig?.receivingAccountId||'acc-1'));
 if(!account)throw Error('Conta de recebimento indisponível. Confira a conta da Metralha.');
 return account;
}
export function executePdvSale(state,draft){
 const next=structuredClone(state),items=draft.items||[],extra=Number(draft.extra||0),pay=draft.pay||'Pix',channel=draft.channel||'PDV',buyer=String(draft.buyer||'').trim()||'Cliente balcão',phone=String(draft.phone||'').trim();
 if(!Number.isFinite(extra)||extra<0||items.some(i=>!Number.isSafeInteger(i.qty)||i.qty<=0))throw Error('Quantidade ou valor inválido.');
 if(extra>0&&!String(draft.customDesc||'').trim())throw Error('Descreva o valor avulso.');
 const card=['Débito','Crédito 1x','Crédito 2x+'].includes(pay),pending=channel==='Externa'&&pay!=='Dinheiro'&&!draft.proof&&!draft.confirmedDemoPayment;
 if(channel==='Externa'&&(!draft.buyer?.trim()||!/^\d{10,11}$/.test(phone.replace(/\D/g,''))))throw Error('Venda externa: informe nome e WhatsApp com DDD.');
 if(channel==='Externa'&&pay==='Dinheiro')throw Error('Dinheiro exige recebimento presencial.');
 if(card&&!next.pagbankTerminals?.some(t=>t.id===draft.terminalId&&t.active!==false))throw Error('Selecione uma Moderninha ativa.');
 const actor=draft.cobrador||pdvActor(state),seller=draft.seller||null,account=receivingAccount(next,pay,draft.receivingAccountId);
 const groups=[],evGroups=new Map(),shop=[],maq=[];
 for(const i of items){if(i.kind==='shop')shop.push(i);else if(i.kind==='maq')maq.push(i);else if(i.kind==='ev_lot'||i.kind==='ev_combo'){const a=evGroups.get(i.evId)||[];a.push(i);evGroups.set(i.evId,a);}else throw Error('Tipo de item inválido.');}
 if(evGroups.size>1)throw Error('Conclua um evento por venda.');
 if(evGroups.size&&!draft.buyer?.trim())throw Error('Informe o comprador dos ingressos.');
 for(const [id,lines] of evGroups){const ev=next.events.find(e=>e.id===id);validateEvent(ev,lines);const o=buildOrder(ev,{items:lines.map(i=>i.kind==='ev_combo'?{kind:'combo',comboId:i.comboId,qty:i.qty}:{kind:'lot',typeId:i.typeId,qty:i.qty}),buyer,cpf:draft.cpf||'',phone,isSocio:draft.isSocio,channel,payment:pay,promoterId:channel==='Externa'?draft.promoterId||'':'',sellerName:seller?.name||'',status:pending?'Pendente':'Aprovado'});groups.push({kind:'ev',ev,o,raw:cents(o.total)});}
 if(shop.length){const o=buildShopOrder(next,{lines:shop.map(i=>({productId:i.productId,option:i.option,color:i.color,qty:i.qty})),buyer,phone,isSocio:draft.isSocio,channel,payment:pay,sellerName:seller?.name||'',status:pending?'Pendente':'Aprovado',deliveredNow:false});groups.push({kind:'shop',o,raw:cents(o.total)});}
 if(maq.length||extra>0){let raw=cents(extra);for(const i of maq){const p=next.posMachineProducts.find(p=>p.id===i.prodId&&p.active!==false);if(!p)throw Error('Produto de maquininha indisponível.');raw+=cents(p.price)*i.qty;}groups.push({kind:'maq',raw,lines:maq});}
 if(pending&&groups.length>1)throw Error('Venda externa pendente: separe cada catálogo para não duplicar cobranças.');
 if(pay==='Pix parcelado'&&(groups.length!==1||groups[0].kind==='maq'))throw Error('Pix parcelado: venda apenas de uma encomenda ou de um evento por vez.');
 const weights=groups.map(g=>g.raw),gross=sum(weights),discount=Math.min(gross,Math.max(0,cents(draft.discount))),total=gross-discount;
 if(total<=0)throw Error('Informe um valor final positivo.');
 if(cents(draft.expectedTotal)!==total)throw Error('O preço mudou. Revise o carrinho antes de confirmar.');
 if(pay==='Dinheiro'&&cents(draft.cashIn)<total)throw Error('Valor recebido menor que o total.');
 const fee=Math.round(total*Math.max(0,Math.min(100,Number(draft.rate)||0))/100),discounts=allocateCents(discount,weights),paid=weights.map((w,i)=>w-discounts[i]),fees=allocateCents(fee,paid);
 const saleId=uid('pdv'),refs=[],details=[];let received=0,actualFee=0;
 for(const [i,g] of groups.entries()){
  const amount=brl(paid[i]),net=brl(paid[i]-fees[i]);let origin,category,desc,amountReceived=pending?0:net;
  if(g.o){const o=g.o;o.total=amount;o.discount=brl(discounts[i]);o.pdvSaleId=saleId;o.proof=draft.proof||'';o.reason=pending?'Aguardando conferência do pagamento':'';o.demoPayment=true;
   if(pay==='Pix parcelado'){o.installments=makePlan(amount,draft.instN,draft.proof||'',!pending);amountReceived=pending?0:paidSoFar(o);}
   if(g.kind==='ev'){o.reserved=true;o.awaitingCredit=pending&&!o.installments;o.mdrFee=brl(fees[i]);commitOrder(g.ev,o);g.ev.orders.unshift(o);origin='ev:'+g.ev.id+':'+o.id;category='Eventos';desc=g.ev.name+' #'+o.code;refs.push({kind:'ev',evId:g.ev.id,id:o.id,code:o.code});}
   else{if(!pending&&channel==='PDV'&&draft.deliveredNow&&pay!=='Pix parcelado')for(const li of o.lineItems)if(li.stockTracked!==false){li.pickedUp=true;li.pickedQty=li.qty;li.pickedAt=new Date().toISOString();li.pickedBy=buyer;}o.mdrFee=brl(fees[i]);commitShopOrder(next,o);orderLog(next,o,'Venda PDV '+saleId);next.orders.unshift(o);origin='shop:'+o.id;category='Vendas Lojinha';desc='Lojinha #'+o.code;refs.push({kind:'shop',id:o.id,code:o.code});}
   if(o.installments)origin+=':p1';
  }else{origin='pdv:'+saleId;category='Outras receitas';desc='Maquininha / avulso';if(pending){const code='PDV-'+shortCode().slice(0,6);const link={id:uid('pl'),code,title:desc,amount,due:todayIso(),category,payerName:buyer,payerWhatsapp:phone,status:'Pendente',proof:'',createdAt:new Date().toISOString(),pdvSaleId:saleId,demoPayment:true};(next.paymentLinks||=[]).unshift(link);refs.push({kind:'link',id:link.id,code});}
   if(!pending)for(const mi of g.lines){const p=next.posMachineProducts.find(p=>p.id===mi.prodId);p.sold=Number(p.sold||0)+mi.qty;}
  }
  const tx=amountReceived>0?recordSalePayment(next,{pay,amount:amountReceived,desc:'PDV — '+desc+' ('+buyer+')',category,origin,accountId:account.id,proof:draft.proof||'',notes:'Venda simulada '+saleId+(draft.paymentReference?' • '+draft.paymentReference:'')}):null;
  received+=cents(amountReceived);actualFee+=pending?0:fees[i];details.push({kind:g.kind,amount,net,received:amountReceived,origin,txId:tx?.id||''});
 }
 const sale={id:saleId,code:shortCode().slice(0,6),date:todayIso(),createdAt:new Date().toISOString(),operator:actor.name,cobradorId:actor.id,sellerName:seller?.name||'',sellerId:seller?.id||'',receivingAccountId:account.id,receivingAccountName:account.name,paymentReference:draft.paymentReference||'',terminalId:card?draft.terminalId:'',channel,buyer,phone,pay,status:pending?'Pendente':'Aprovado',subtotal:brl(gross),discount:brl(discount),total:brl(total),fee:brl(fee),net:brl(total-fee),received:brl(received),receivedFee:brl(actualFee),cashIn:pay==='Dinheiro'?Number(draft.cashIn):0,change:pay==='Dinheiro'?brl(cents(draft.cashIn)-total):0,items:items.map(i=>({...i,sub:brl(cents(i.unit)*i.qty)})).concat(extra>0?[{qty:1,name:draft.customDesc,unit:extra,sub:extra}]:[]),refs,details,demo:true};
 (next.pdvSales||=[]).unshift(sale);return {next,sale};
}
// A cobrança demonstrativa é persistida antes de qualquer baixa ou crédito.
export function pdvChargeStatus(charge,now=Date.now()){
 return charge.status==='Aguardando'&&Number(new Date(charge.expiresAt))<=now?'Expirado':charge.status;
}
export const pdvChargeOpen=c=>['Aguardando','Processando','Em análise'].includes(pdvChargeStatus(c));
export function createPdvCharge(state,draft,now=Date.now()){
 if(!['Pix','Débito','Crédito 1x','Crédito 2x+','Pix parcelado'].includes(draft.pay))throw Error('Forma de pagamento não disponível para cobrança.');
 const clean=structuredClone(draft);delete clean.done;delete clean.lastCtx;delete clean.variants;
 clean.confirmedDemoPayment=true;
 clean.cobrador=pdvActor(state);
 clean.receivingAccountId=receivingAccount(state,clean.pay,clean.receivingAccountId).id;
 const account=receivingAccount(state,clean.pay,clean.receivingAccountId);
 const {sale}=executePdvSale(state,clean);
 const id=uid('charge'),code='COB-'+shortCode().slice(0,8);
 const at=new Date(now).toISOString(),charge={id,code,requestId:id,attempt:1,demo:true,status:'Aguardando',createdAt:at,expiresAt:new Date(now+20*60*1000).toISOString(),operator:clean.cobrador.name,cobradorId:clean.cobrador.id,sellerName:clean.seller?.name||'',point:clean.point||'Caixa geral',accountId:account.id,accountName:account.name,accountBank:account.bank||'',pay:sale.pay,channel:sale.channel,buyer:sale.buyer,phone:sale.phone,terminalId:sale.terminalId,total:sale.total,amount:sale.pay==='Pix parcelado'?sale.received:sale.total,fee:sale.fee,net:sale.net,items:sale.items,draft:clean,history:[{status:'Aguardando',at,actor:clean.cobrador.name}]};
 const next=structuredClone(state);(next.pdvCharges||=[]).unshift(charge);return {next,charge};
}
export function retryPdvCharge(state,id,now=Date.now()){
 const old=(state.pdvCharges||[]).find(c=>c.id===id);
 if(!old?.demo||!['Recusado','Cancelado','Expirado'].includes(pdvChargeStatus(old,now)))throw Error('A cobrança não permite uma nova tentativa.');
 const group=old.requestId||old.id;
 const attempts=state.pdvCharges.filter(c=>(c.requestId||c.id)===group);
 if(attempts.some(c=>pdvChargeOpen(c)||c.status==='Aprovado'))throw Error('Já existe outra tentativa aberta ou aprovada.');
 const result=createPdvCharge(state,old.draft,now);
 Object.assign(result.charge,{requestId:group,attempt:Math.max(...attempts.map(c=>c.attempt||1))+1,previousCode:old.code});
 return result;
}
export function resolvePdvCharge(state,id,action,now=Date.now(),meta={}){
 const charge=(state.pdvCharges||[]).find(c=>c.id===id);
 if(!charge||!charge.demo)throw Error('Cobrança de demonstração não encontrada.');
 const current=pdvChargeStatus(charge,now);
 if(!['Aguardando','Processando','Em análise'].includes(current))throw Error('Esta cobrança já foi concluída ou expirou.');
 if(!['Aprovado','Recusado','Cancelado','Processando','Em análise'].includes(action)||current===action)throw Error('Ação inválida.');
 const actor=pdvActor(state),at=new Date(now).toISOString();
 let next,sale;
 if(action==='Aprovado'){
  const group=charge.requestId||charge.id;
  if(state.pdvCharges.some(c=>c.id!==id&&(c.requestId||c.id)===group&&c.status==='Aprovado'))throw Error('Outra tentativa já foi aprovada.');
  const reference='DEMO-'+charge.id;
  ({next,sale}=executePdvSale(state,{...charge.draft,cobrador:{id:charge.cobradorId||'',name:charge.operator},paymentReference:reference,confirmedDemoPayment:true}));
  sale.chargeId=id;sale.chargeCode=charge.code;sale.payerName=String(meta.payer||'').trim()||'Não identificado';sale.confirmedBy=actor.name;
 }else next=structuredClone(state);
 const updated=next.pdvCharges.find(c=>c.id===id);updated.status=action;updated.resolvedAt=at;updated.resolvedBy=actor.name;
 (updated.history||=[]).push({status:action,at,actor:actor.name});
 if(sale){Object.assign(updated,{saleId:sale.id,saleCode:sale.code,payerName:sale.payerName,paymentReference:sale.paymentReference,received:sale.received,accountId:sale.receivingAccountId,accountName:sale.receivingAccountName,txIds:sale.details.map(d=>d.txId).filter(Boolean),confirmedBy:actor.name,confirmedAt:at});}
 return {next,charge:updated,sale};
}
export function reconcilePdvCharge(state,id,{reference,amount,accountId},now=Date.now()){
 const charge=(state.pdvCharges||[]).find(c=>c.id===id);
 if(!charge?.demo||charge.status!=='Aprovado'||!charge.paymentReference||charge.reconciledAt)throw Error('Recebimento indisponível para conferência.');
 if(reference?.trim()!==charge.paymentReference||!Number.isFinite(Number(amount))||amount===''||cents(amount)!==cents(charge.received)||accountId!==charge.accountId)throw Error('Referência, valor ou conta divergente.');
 const txs=(state.transactions||[]).filter(t=>charge.txIds?.includes(t.id));
 if(!txs.length||txs.length!==charge.txIds.length||txs.some(t=>t.accountId!==accountId||t.kind!=='in'||!t.notes?.includes(charge.paymentReference))||sum(txs,t=>cents(t.amount))!==cents(charge.received))throw Error('Lançamentos não correspondem ao recebimento.');
 const next=structuredClone(state),updated=next.pdvCharges.find(c=>c.id===id),actor=pdvActor(state);
 updated.reconciledAt=new Date(now).toISOString();updated.reconciledBy=actor.name;(updated.history||=[]).push({status:'Conciliado',at:updated.reconciledAt,actor:actor.name});
 return {next,charge:updated};
}
export function shiftSummary(state,operator){
 const done=new Set((state.pdvClosings||[]).flatMap(c=>c.saleIds||[]));const sales=(state.pdvSales||[]).filter(s=>s.operator===operator&&!done.has(s.id));
 const approved=sales.filter(s=>s.status==='Aprovado'),byPay={};
 for(const s of approved){const x=byPay[s.pay]||{count:0,gross:0,fee:0,received:0};x.count++;x.gross+=cents(s.total);x.fee+=cents(s.receivedFee);x.received+=cents(s.received);byPay[s.pay]=x;}
 return {sales,byPay:Object.fromEntries(Object.entries(byPay).map(([k,v])=>[k,{count:v.count,gross:brl(v.gross),fee:brl(v.fee),received:brl(v.received)}])),cash:brl(sum(approved.filter(s=>s.pay==='Dinheiro'),s=>cents(s.received))),card:brl(sum(approved.filter(s=>s.terminalId),s=>cents(s.total))),received:brl(sum(approved,s=>cents(s.received))),pending:brl(sum(sales,s=>s.status==='Pendente'?cents(s.total):Math.max(0,cents(s.total)-cents(s.received)-cents(s.receivedFee))))};
}
export function closePdvShift(state,operator,cash,card,note=''){
 const t=shiftSummary(state,operator);if(!t.sales.length)throw Error('Não há vendas abertas neste turno.');
 if(cash===''||card===''||!Number.isFinite(Number(cash))||!Number.isFinite(Number(card))||Number(cash)<0||Number(card)<0)throw Error('Informe os totais conferidos, inclusive zero.');
 if((cents(cash)!==cents(t.cash)||cents(card)!==cents(t.card))&&!String(note||'').trim())throw Error('Informe o motivo da diferença antes de fechar o turno.');
 const c={id:uid('turno'),at:new Date().toISOString(),operator,saleIds:t.sales.map(s=>s.id),count:t.sales.length,expectedCash:t.cash,physicalCash:Number(cash),cashDiff:brl(cents(cash)-cents(t.cash)),expectedCard:t.card,physicalCard:Number(card),cardDiff:brl(cents(card)-cents(t.card)),received:t.received,pending:t.pending,byPay:t.byPay,note:String(note).trim()};
 (state.pdvClosings||=[]).unshift(c);return c;
}
