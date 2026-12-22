import {buildOrder,commitOrder,currentLot,lotPrice} from './events-core.js';
import {buildShopOrder,commitShopOrder,priceInfo,orderLog} from './shop-core.js';
import {recordSalePayment,makePlan,paidSoFar} from './sales-extras.js';
import {uid,todayIso,shortCode} from './ui.js';
const cents=n=>Math.round(Number(n||0)*100);
const validMoney=v=>v!=null&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0&&Math.abs(Number(v)*100-cents(v))<1e-6;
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
function actorMatches(state,entry,actor){
 if(entry.cobradorId)return entry.cobradorId===actor.id;
 return entry.operator===actor.name&&pdvActors(state).filter(a=>a.name===actor.name).length===1;
}
function actorFrom(state,actor){if(typeof actor!=='string')return actor||pdvActor(state);const a=pdvActors(state),id=a.find(x=>x.id===actor),matches=a.filter(x=>x.name===actor);if(!id&&matches.length>1)throw Error('Selecione o cobrador pelo identificador.');return id||matches[0]||{id:'legacy:'+actor,name:actor};}
export function activePdvShift(state,actor=pdvActor(state)){return (state.pdvShifts||[]).find(s=>s.status==='Aberto'&&s.actorId===actorFrom(state,actor).id)||null;}
export function openPdvShift(state,{point,eventId='',openingCash=0},now=Date.now()){
 const actor=pdvActor(state),label=String(point||'').trim();
 if(!label||!validMoney(openingCash))throw Error('Informe o ponto de venda e o fundo de troco válido.');
 if(activePdvShift(state,actor))throw Error('Este cobrador já tem um turno aberto.');
 if((state.pdvShifts||[]).some(s=>s.status==='Aberto'&&s.point.toLowerCase()===label.toLowerCase()))throw Error('Este ponto de venda já está em operação. Selecione outro caixa.');
 const event=eventId&&(state.events||[]).find(e=>e.id===eventId&&!e.cancelled);if(eventId&&!event)throw Error('Evento indisponível.');
 const shift={id:uid('shift'),actorId:actor.id,operator:actor.name,point:label,eventId:eventId||'',eventName:event?.name||'',openingCash:Number(openingCash),status:'Aberto',openedAt:new Date(now).toISOString(),movements:[]};
 (state.pdvShifts||=[]).unshift(shift);
 const done=new Set((state.pdvClosings||[]).flatMap(c=>c.saleIds||[]));
 // Mantém o histórico anterior e atribui apenas registros ainda não fechados, sem inferir homônimos.
 for(const sale of state.pdvSales||[])if(!sale.shiftId&&!done.has(sale.id)&&actorMatches(state,sale,actor)){sale.shiftId=shift.id;if(!sale.cobradorId)sale.cobradorId=actor.id;}
 for(const charge of state.pdvCharges||[])if(!charge.shiftId&&pdvChargeOpen(charge,now)&&actorMatches(state,charge,actor)){charge.shiftId=shift.id;charge.cobradorId=actor.id;charge.draft.shiftId=shift.id;charge.draft.cobrador=actor;}
 return shift;
}
function saleShift(state,draft,actor){
 const active=activePdvShift(state,actor);
 if(draft.shiftId&&active?.id!==draft.shiftId)throw Error('O turno desta cobrança não está aberto.');
 if(draft.requireShift&&!active)throw Error('Abra um turno antes de cobrar.');
 return active||null;
}
export function executePdvSale(state,draft){
 const actor=draft.cobrador||pdvActor(state);const shift=saleShift(state,draft,actor);
 const clean={...draft,shiftId:shift?.id||draft.shiftId||'',point:shift?.point||draft.point||'Caixa geral',eventId:shift?.eventId||draft.eventId||''};
 validateHeldStock(state,clean,draft.now??Date.now(),draft.excludeChargeId);
 return executeSaleRaw(state,clean);
}
function executeSaleRaw(state,draft){
 const next=structuredClone(state),items=draft.items||[],extra=Number(draft.extra||0),pay=draft.pay||'Pix',channel=draft.channel||'PDV',buyer=String(draft.buyer||'').trim()||'Cliente balcão',phone=String(draft.phone||'').trim();
 if(!validMoney(extra)||!validMoney(draft.expectedTotal)||!validMoney(draft.discount??0)||!Number.isFinite(Number(draft.rate??0))||Number(draft.rate??0)<0||Number(draft.rate??0)>=100||items.some(i=>!Number.isSafeInteger(i.qty)||i.qty<=0))throw Error('Quantidade ou valor inválido.');
 if(extra>0&&!String(draft.customDesc||'').trim())throw Error('Descreva o valor avulso.');
 const card=['Débito','Crédito 1x','Crédito 2x+'].includes(pay),pending=channel==='Externa'&&pay!=='Dinheiro'&&!draft.proof&&!draft.confirmedDemoPayment;
 if(channel==='Externa'&&(!draft.buyer?.trim()||!/^\d{10,11}$/.test(phone.replace(/\D/g,''))))throw Error('Venda externa: informe nome e WhatsApp com DDD.');
 if(channel==='Externa'&&pay==='Dinheiro')throw Error('Dinheiro exige recebimento presencial.');
 if(card&&!next.pagbankTerminals?.some(t=>t.id===draft.terminalId&&t.active!==false))throw Error('Selecione uma Moderninha ativa.');
 const actor=draft.cobrador||pdvActor(state),seller=draft.seller||null,account=receivingAccount(next,pay,draft.receivingAccountId);
 const groups=[],evGroups=new Map(),shop=[],maq=[];
 for(const i of items){if(i.kind==='shop')shop.push(i);else if(i.kind==='maq')maq.push(i);else if(i.kind==='ev_lot'||i.kind==='ev_combo'){const a=evGroups.get(i.evId)||[];a.push(i);evGroups.set(i.evId,a);}else throw Error('Tipo de item inválido.');}
 if(draft.eventId&&[...evGroups.keys()].some(id=>id!==draft.eventId))throw Error('O ingresso pertence a outro evento. Abra o turno correspondente.');
 if(evGroups.size>1)throw Error('Conclua um evento por venda.');
 if(evGroups.size&&!draft.buyer?.trim())throw Error('Informe o comprador dos ingressos.');
 for(const [id,lines] of evGroups){const ev=next.events.find(e=>e.id===id);validateEvent(ev,lines);const o=buildOrder(ev,{items:lines.map(i=>i.kind==='ev_combo'?{kind:'combo',comboId:i.comboId,qty:i.qty}:{kind:'lot',typeId:i.typeId,qty:i.qty}),buyer,cpf:draft.cpf||'',phone,isSocio:draft.isSocio,channel,payment:pay,promoterId:channel==='Externa'?draft.promoterId||'':'',sellerName:seller?.name||'',status:pending?'Pendente':'Aprovado'});groups.push({kind:'ev',ev,o,raw:cents(o.total)});}
 if(draft.couponCode&&(evGroups.size||maq.length||extra>0||!shop.length))throw Error('Cupom exclusivo da Lojinha.');
 if(shop.length){const o=buildShopOrder(next,{lines:shop.map(i=>({productId:i.productId,option:i.option,color:i.color,qty:i.qty})),buyer,phone,isSocio:draft.isSocio,couponCode:draft.couponCode||'',channel,payment:pay,sellerName:seller?.name||'',status:pending?'Pendente':'Aprovado',deliveredNow:false});if(o.coupon&&next.coupons.find(c=>c.code===o.coupon)?.onePerPerson&&!/^\d{10,11}$/.test(phone.replace(/\D/g,'')))throw Error('Informe WhatsApp com DDD para cupom individual.');groups.push({kind:'shop',o,raw:cents(o.subtotal)});}
 if(maq.length||extra>0){let raw=cents(extra);for(const i of maq){const p=next.posMachineProducts.find(p=>p.id===i.prodId&&p.active!==false);if(!p)throw Error('Produto de maquininha indisponível.');raw+=cents(p.price)*i.qty;}groups.push({kind:'maq',raw,lines:maq});}
 if(pending&&groups.length>1)throw Error('Venda externa pendente: separe cada catálogo para não duplicar cobranças.');
 if(pay==='Pix parcelado'&&(groups.length!==1||groups[0].kind==='maq'))throw Error('Pix parcelado: venda apenas de uma encomenda ou de um evento por vez.');
 const weights=groups.map(g=>g.raw),gross=sum(weights),discount=Math.min(gross,Math.max(0,cents(draft.discount))+sum(groups,g=>g.kind==='shop'?cents(g.o.discount):0)),total=gross-discount;
 if(total<=0)throw Error('Informe um valor final positivo.');
 if(cents(draft.expectedTotal)!==total)throw Error('O preço mudou. Revise o carrinho antes de confirmar.');
 if(pay==='Dinheiro'&&(!validMoney(draft.cashIn)||cents(draft.cashIn)<total))throw Error('Valor recebido menor que o total.');
 const fee=Math.round(total*Math.max(0,Math.min(100,Number(draft.rate)||0))/100),discounts=allocateCents(discount,weights),paid=weights.map((w,i)=>w-discounts[i]),fees=allocateCents(fee,paid);
 const saleId=uid('pdv'),refs=[],details=[];let received=0,actualFee=0;
 for(const [i,g] of groups.entries()){
  const amount=brl(paid[i]),net=brl(paid[i]-fees[i]);let origin,category,desc,amountReceived=pending?0:net;
  if(g.o){const o=g.o;o.total=amount;o.discount=brl(discounts[i]);o.pdvSaleId=saleId;o.proof=draft.proof||'';o.reason=pending?'Aguardando conferência do pagamento':'';o.demoPayment=true;
   if(pay==='Pix parcelado'){o.installments=makePlan(amount,draft.instN,draft.proof||'',!pending);amountReceived=pending?0:paidSoFar(o);}
   if(g.kind==='ev'){o.reserved=true;o.awaitingCredit=pending&&!o.installments;o.mdrFee=brl(fees[i]);commitOrder(g.ev,o);g.ev.orders.unshift(o);origin='ev:'+g.ev.id+':'+o.id;category='Eventos';desc=g.ev.name+' #'+o.code;refs.push({kind:'ev',evId:g.ev.id,id:o.id,code:o.code});}
   else{if(!pending&&channel==='PDV'&&draft.deliveredNow&&pay!=='Pix parcelado')for(const li of o.lineItems)if(li.stockTracked!==false){li.pickedUp=true;li.pickedQty=li.qty;li.pickedAt=new Date().toISOString();li.pickedBy=buyer;}o.mdrFee=brl(fees[i]);commitShopOrder(next,o);orderLog(next,o,'Venda PDV '+saleId);next.orders.unshift(o);origin='shop:'+o.id;category='Vendas Lojinha';desc='Lojinha #'+o.code;refs.push({kind:'shop',id:o.id,code:o.code});}
   if(o.installments)origin+=':p1';
  }else{origin='pdv:'+saleId;category='Outras receitas';desc=String(draft.customDesc||'Maquininha / avulso').trim();if(pending){const code='PDV-'+shortCode().slice(0,6);const link={id:uid('pl'),code,title:desc,amount,due:todayIso(),category,payerName:buyer,payerWhatsapp:phone,status:'Pendente',proof:'',createdAt:new Date().toISOString(),pdvSaleId:saleId,demoPayment:true};(next.paymentLinks||=[]).unshift(link);refs.push({kind:'link',id:link.id,code});}
   if(!pending)for(const mi of g.lines){const p=next.posMachineProducts.find(p=>p.id===mi.prodId);p.sold=Number(p.sold||0)+mi.qty;}
  }
  const tx=amountReceived>0?recordSalePayment(next,{pay,amount:amountReceived,desc:'PDV — '+desc+' ('+buyer+')',category,origin,accountId:account.id,proof:draft.proof||'',notes:'Venda simulada '+saleId+(draft.paymentReference?' • '+draft.paymentReference:'')}):null;
  if(tx&&draft.paymentReference)tx.pdvPaymentReference=draft.paymentReference;
  received+=cents(amountReceived);actualFee+=pending?0:fees[i];details.push({kind:g.kind,amount,net,received:amountReceived,origin,txId:tx?.id||''});
 }
 const sale={id:saleId,code:shortCode().slice(0,6),date:todayIso(),createdAt:new Date().toISOString(),operator:actor.name,cobradorId:actor.id,shiftId:draft.shiftId||'',point:draft.point||'Caixa geral',eventId:draft.eventId||'',sellerName:seller?.name||'',sellerId:seller?.id||'',receivingAccountId:account.id,receivingAccountName:account.name,paymentReference:draft.paymentReference||'',terminalId:card?draft.terminalId:'',channel,buyer,phone,pay,status:pending?'Pendente':received+actualFee<total?'Parcial':'Aprovado',subtotal:brl(gross),discount:brl(discount),total:brl(total),fee:brl(fee),net:brl(total-fee),received:brl(received),receivedFee:brl(actualFee),cashIn:pay==='Dinheiro'?Number(draft.cashIn):0,change:pay==='Dinheiro'?brl(cents(draft.cashIn)-total):0,items:items.map(i=>({...i,sub:brl(cents(i.unit)*i.qty)})).concat(extra>0?[{qty:1,name:draft.customDesc,unit:extra,sub:extra}]:[]),refs,details,demo:true};
 (next.pdvSales||=[]).unshift(sale);return {next,sale};
}
// A cobrança demonstrativa é persistida antes de qualquer baixa ou crédito.
export function pdvChargeStatus(charge,now=Date.now()){
 return ['Aguardando','Processando','Em análise'].includes(charge.status)&&Number(new Date(charge.expiresAt))<=now?'Expirado':charge.status;
}
export const pdvChargeOpen=(c,now=Date.now())=>['Aguardando','Processando','Em análise'].includes(pdvChargeStatus(c,now));
function resourceKeys(draft){return new Set((draft.items||[]).flatMap(i=>i.kind==='shop'?['shop:'+i.productId]:i.evId?['event:'+i.evId]:[]));}
// Simulação de reservas: só projeta vendas em memória; não lança nem altera o estoque real.
function validateHeldStock(state,draft,now,excludeId){
 const keys=resourceKeys(draft);if(!keys.size)return;
 let projected=state;
 for(const charge of (state.pdvCharges||[]).filter(c=>c.id!==excludeId&&pdvChargeOpen(c,now)).reverse()){
  if(![...resourceKeys(charge.draft||{})].some(k=>keys.has(k)))continue;
  try{projected=executeSaleRaw(projected,{...charge.draft,confirmedDemoPayment:true}).next;}
  catch{throw Error('Há uma reserva em aberto com preço ou estoque alterado. Resolva a cobrança '+charge.code+' antes de continuar.');}
 }
 // Valida a disponibilidade restante, inclusive combos e variantes.
 executeSaleRaw(projected,draft);
}
export function createPdvCharge(state,draft,now=Date.now()){
 if(!['Pix','Débito','Crédito 1x','Crédito 2x+','Pix parcelado'].includes(draft.pay))throw Error('Forma de pagamento não disponível para cobrança.');
 const clean=structuredClone(draft);delete clean.done;delete clean.lastCtx;delete clean.variants;
 clean.confirmedDemoPayment=true;
 clean.cobrador=pdvActor(state);
 const shift=saleShift(state,clean,clean.cobrador);clean.shiftId=shift?.id||'';clean.point=shift?.point||clean.point||'Caixa geral';clean.eventId=shift?.eventId||clean.eventId||'';
 clean.receivingAccountId=receivingAccount(state,clean.pay,clean.receivingAccountId).id;
 const account=receivingAccount(state,clean.pay,clean.receivingAccountId);
 const {sale}=executePdvSale(state,{...clean,now});
 const id=uid('charge'),code='COB-'+shortCode().slice(0,8);
 const at=new Date(now).toISOString(),charge={id,code,requestId:id,attempt:1,demo:true,status:'Aguardando',createdAt:at,expiresAt:new Date(now+20*60*1000).toISOString(),operator:clean.cobrador.name,cobradorId:clean.cobrador.id,shiftId:clean.shiftId,eventId:clean.eventId||'',sellerName:clean.seller?.name||'',point:clean.point||'Caixa geral',accountId:account.id,accountName:account.name,accountBank:account.bank||'',pay:sale.pay,channel:sale.channel,buyer:sale.buyer,phone:sale.phone,terminalId:sale.terminalId,total:sale.total,amount:sale.pay==='Pix parcelado'?sale.received:sale.total,fee:sale.fee,net:sale.net,items:sale.items,draft:clean,history:[{status:'Aguardando',at,actor:clean.cobrador.name}]};
 const next=structuredClone(state);(next.pdvCharges||=[]).unshift(charge);return {next,charge};
}
export function retryPdvCharge(state,id,now=Date.now()){
 const old=(state.pdvCharges||[]).find(c=>c.id===id);
 if(!old?.demo||!['Recusado','Cancelado','Expirado'].includes(pdvChargeStatus(old,now)))throw Error('A cobrança não permite uma nova tentativa.');
 const group=old.requestId||old.id;
 const attempts=state.pdvCharges.filter(c=>(c.requestId||c.id)===group);
 if(attempts.some(c=>pdvChargeOpen(c,now)||c.status==='Aprovado'))throw Error('Já existe outra tentativa aberta ou aprovada.');
 const result=createPdvCharge(state,{...old.draft,shiftId:'',eventId:'',requireShift:old.draft?.requireShift||Boolean(old.shiftId)},now);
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
  const reference=String(meta.reference||'').trim()||'DEMO-'+charge.id;
  if(!meta.bankTxId&&meta.requireReason&&!String(meta.manualReason||'').trim())throw Error('Informe o motivo da aprovação sem retorno bancário.');
  if(meta.requireProof&&!(typeof meta.proof==='object'?meta.proof?.storagePath:String(meta.proof||'').startsWith('data:')))throw Error('Anexe o comprovante do Pix antes de confirmar.');
  const original=charge.cobradorId?{id:charge.cobradorId,name:charge.operator}:actorFrom(state,charge.operator);
  saleShift(state,{...charge.draft,shiftId:charge.shiftId||charge.draft.shiftId},original);
  ({next,sale}=executeSaleRaw(state,{...charge.draft,shiftId:charge.shiftId||charge.draft.shiftId||'',cobrador:original,paymentReference:reference,confirmedDemoPayment:true}));
  sale.chargeId=id;sale.chargeCode=charge.code;sale.payerName=String(meta.payer||'').trim()||'Não identificado';sale.confirmedBy=actor.name;if(meta.bankTxId)sale.bankTxId=meta.bankTxId;if(meta.proof)sale.proof=meta.proof;
 }else next=structuredClone(state);
 const updated=next.pdvCharges.find(c=>c.id===id);updated.status=action;updated.resolvedAt=at;updated.resolvedBy=actor.name;if(meta.proof)updated.proof=meta.proof;if(meta.manualReason&&!meta.bankTxId)updated.manualReason=String(meta.manualReason).trim();
 (updated.history||=[]).push({status:action,at,actor:actor.name});
 if(sale){Object.assign(updated,{saleId:sale.id,saleCode:sale.code,payerName:sale.payerName,paymentReference:sale.paymentReference,received:sale.received,accountId:sale.receivingAccountId,accountName:sale.receivingAccountName,txIds:sale.details.map(d=>d.txId).filter(Boolean),confirmedBy:actor.name,confirmedAt:at});if(meta.bankTxId){updated.bankTxId=meta.bankTxId;updated.approvalSource='Banco';updated.history[updated.history.length-1].note='Retorno bancário '+meta.bankTxId;}else{updated.approvalSource='Manual';updated.manualReason=String(meta.manualReason||'').trim();if(updated.manualReason)updated.history[updated.history.length-1].note='Sem retorno bancário: '+updated.manualReason;}}
 return {next,charge:updated,sale};
}
function chargeLedgerValid(state,charge){
 const txs=(state.transactions||[]).filter(t=>charge.txIds?.includes(t.id));
 return txs.length>0&&txs.length===charge.txIds.length&&txs.every(t=>t.accountId===charge.accountId&&t.kind==='in'&&(t.pdvPaymentReference===charge.paymentReference||(!t.pdvPaymentReference&&t.notes?.includes(charge.paymentReference))))&&sum(txs,t=>cents(t.amount))===cents(charge.received);
}
export function pdvReconciliationStatus(state,charge){
 if(charge.status!=='Aprovado'||!charge.paymentReference)return '';
 if(!chargeLedgerValid(state,charge))return 'Divergente';
 return charge.reconciledAt?'Conciliado':'A conferir';
}
export function reconcilePdvCharge(state,id,{reference,amount,accountId},now=Date.now()){
 const charge=(state.pdvCharges||[]).find(c=>c.id===id);
 if(!charge?.demo||charge.status!=='Aprovado'||!charge.paymentReference||charge.reconciledAt)throw Error('Recebimento indisponível para conferência.');
 if(reference?.trim()!==charge.paymentReference||!validMoney(amount)||cents(amount)!==cents(charge.received)||accountId!==charge.accountId)throw Error('Referência, valor ou conta divergente.');
 if(!chargeLedgerValid(state,charge))throw Error('Lançamentos não correspondem ao recebimento.');
 const next=structuredClone(state),updated=next.pdvCharges.find(c=>c.id===id),actor=pdvActor(state);
 updated.reconciledAt=new Date(now).toISOString();updated.reconciledBy=actor.name;(updated.history||=[]).push({status:'Conciliado',at:updated.reconciledAt,actor:actor.name});
 return {next,charge:updated};
}
// Deriva a situação financeira atual a partir das referências imutáveis e do extrato,
// inclusive parcelas pagas fora do PDV e estornos nos módulos de origem.
export function pdvSaleFinance(state,sale){
 const txs=state.transactions||[],origins=(sale.details||[]).filter(d=>typeof d.origin==='string'&&d.origin).map(d=>d.origin.replace(/:p\d+$/,''));
 if(!origins.length)return {...sale,refunded:0,pending:Math.max(0,(sale.total||0)-(sale.received||0)-(sale.receivedFee||0))};
 const credits=txs.filter(t=>Number(t.amount)>0&&origins.some(o=>t.origin===o||t.origin?.startsWith(o+':p')));
 const refunds=txs.filter(t=>Number(t.amount)<0&&credits.some(c=>t.origin?.endsWith(':'+c.id)&&/^(ev-refund|shop-refund|pdv-refund):/.test(t.origin)));
 const grossReceived=sum(credits,t=>cents(t.amount)),refunded=-sum(refunds,t=>cents(t.amount)),received=grossReceived-refunded;
 const orders=(sale.refs||[]).map(r=>r.kind==='ev'?(state.events||[]).find(e=>e.id===r.evId)?.orders?.find(o=>o.id===r.id):r.kind==='shop'?(state.orders||[]).find(o=>o.id===r.id):null).filter(Boolean);
 const allReturned=orders.length>0&&orders.length===(sale.details||[]).length&&orders.every(o=>o.status==='Estornado'||o.status==='Rejeitado');
 const fee=cents(sale.receivedFee||0),pending=allReturned?0:Math.max(0,cents(sale.total)-grossReceived-fee);
 const status=allReturned?'Estornado':refunded>0?'Estorno parcial':grossReceived<=0?'Pendente':pending>0?'Parcial':'Aprovado';
 return {...sale,received:brl(received),grossReceived:brl(grossReceived),refunded:brl(refunded),pending:brl(pending),status};
}
export function shiftSummary(state,operator=pdvActor(state)){
 const actor=actorFrom(state,operator),shift=activePdvShift(state,actor),done=new Set((state.pdvClosings||[]).flatMap(c=>c.saleIds||[]));
 const sales=(state.pdvSales||[]).filter(s=>!done.has(s.id)&&(shift?s.shiftId===shift.id:!s.shiftId&&actorMatches(state,s,actor))).map(s=>pdvSaleFinance(state,s));
 const openCharges=(state.pdvCharges||[]).filter(c=>pdvChargeOpen(c)&&(shift?c.shiftId===shift.id:!c.shiftId&&actorMatches(state,c,actor)));
 const paid=sales.filter(s=>s.received>0||s.refunded>0),byPay={};
 for(const s of paid){const x=byPay[s.pay]||{count:0,gross:0,fee:0,received:0};x.count++;x.gross+=cents(s.total);x.fee+=cents(s.receivedFee);x.received+=cents(s.received);byPay[s.pay]=x;}
 const cash=brl(sum(paid.filter(s=>s.pay==='Dinheiro'),s=>cents(s.received))),card=brl(sum(paid.filter(s=>s.terminalId),s=>cents(s.total)));
 const openingCash=shift?.openingCash||0,reinforce=sum(shift?.movements||[],m=>m.kind==='Reforço'?cents(m.amount):0),withdraw=sum(shift?.movements||[],m=>m.kind==='Sangria'?cents(m.amount):0);
 return {shift,sales,openCharges,byPay:Object.fromEntries(Object.entries(byPay).map(([k,v])=>[k,{count:v.count,gross:brl(v.gross),fee:brl(v.fee),received:brl(v.received)}])),cash,card,openingCash,reinforce:brl(reinforce),withdraw:brl(withdraw),expectedCash:brl(cents(openingCash)+cents(cash)+reinforce-withdraw),pix:brl(sum(paid.filter(s=>s.pay.startsWith('Pix')),s=>cents(s.received))),received:brl(sum(paid,s=>cents(s.received))),pending:brl(sum(sales,s=>cents(s.pending))+sum(openCharges,c=>cents(c.amount)))};
}
export function movePdvCash(state,{kind,amount,note},now=Date.now()){
 const t=shiftSummary(state),s=t.shift;
 if(!s)throw Error('Abra um turno antes de movimentar o caixa.');
 if(!['Reforço','Sangria'].includes(kind)||!validMoney(amount)||Number(amount)<=0||!String(note||'').trim())throw Error('Informe valor positivo e motivo.');
 if(kind==='Sangria'&&cents(amount)>cents(t.expectedCash))throw Error('Sangria superior ao dinheiro esperado.');
 const movement={id:uid('mov'),kind,amount:Number(amount),note:String(note).trim(),at:new Date(now).toISOString(),by:pdvActor(state).name};
 (s.movements||=[]).push(movement);return movement;
}
export function closePdvShift(state,operator,cash,card,note='',pix){
 const actor=actorFrom(state,operator),t=shiftSummary(state,actor);
 if(!t.shift&&!t.sales.length)throw Error('Não há turno ou vendas abertas.');
 if(t.openCharges.length)throw Error('Resolva as '+t.openCharges.length+' cobranças abertas do turno antes de fechar.');
 if(!validMoney(cash)||!validMoney(card)||(t.shift&&!validMoney(pix)))throw Error('Informe os totais conferidos, inclusive zero.');
 const pixValue=t.shift?Number(pix):t.pix;
 if((cents(cash)!==cents(t.expectedCash)||cents(card)!==cents(t.card)||cents(pixValue)!==cents(t.pix))&&!String(note||'').trim())throw Error('Informe o motivo da diferença antes de fechar o turno.');
 const c={id:uid('turno'),shiftId:t.shift?.id||'',at:new Date().toISOString(),operator:actor.name,cobradorId:actor.id,point:t.shift?.point||'Caixa geral',eventName:t.shift?.eventName||'',openedAt:t.shift?.openedAt||'',saleIds:t.sales.map(s=>s.id),count:t.sales.length,openingCash:t.openingCash,reinforce:t.reinforce,withdraw:t.withdraw,movements:structuredClone(t.shift?.movements||[]),expectedCash:t.expectedCash,physicalCash:Number(cash),cashDiff:brl(cents(cash)-cents(t.expectedCash)),expectedCard:t.card,physicalCard:Number(card),cardDiff:brl(cents(card)-cents(t.card)),expectedPix:t.pix,physicalPix:pixValue,pixDiff:brl(cents(pixValue)-cents(t.pix)),received:t.received,pending:t.pending,byPay:t.byPay,note:String(note).trim(),reviewStatus:'A conferir'};
 if(t.shift){t.shift.status='Fechado';t.shift.closedAt=c.at;t.shift.closingId=c.id;}
 (state.pdvClosings||=[]).unshift(c);return c;
}
export function reviewPdvShift(state,id,action,note=''){
 const closing=(state.pdvClosings||[]).find(c=>c.id===id),actor=pdvActor(state);
 if(!closing||closing.reviewStatus==='Conferido'||!['Conferido','Divergente'].includes(action))throw Error('Fechamento indisponível para conferência.');
 if(closing.cobradorId===actor.id)throw Error('Troque para outro conferente de demonstração.');
 if(action==='Divergente'&&!String(note).trim())throw Error('Informe a divergência.');
 closing.reviewStatus=action;closing.reviewedAt=new Date().toISOString();closing.reviewedBy=actor.name;closing.reviewNote=String(note).trim();(closing.reviewHistory||=[]).push({status:action,by:actor.name,at:closing.reviewedAt,note:closing.reviewNote});return closing;
}
