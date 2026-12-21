// Simulador bancário independente (demonstração).
// Representa o retorno que futuramente virá do PagBank: as transações nascem aqui, numa fonte
// separada (state.bankFeed), e o sistema só aprova uma cobrança depois de cruzar esse retorno com
// a cobrança: referência, valor, conta, prazo, taxa e duplicidade. Nada movimenta dinheiro real.
import {pdvChargeStatus,pdvChargeOpen,resolvePdvCharge,reconcilePdvCharge,pdvSaleFinance} from './pdv-core.js';

const cents=n=>Math.round(Number(n||0)*100);
const brl=n=>n/100;
const norm=v=>String(v??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim();
const GENERIC_BUYERS=new Set(['','cliente balcao','nao identificado','cliente']);
const BLOCKING=new Set(['sem_cobranca','duplicado','valor_inferior','valor_superior','conta','atrasado','encerrada']);

export const BANK_SOURCE='Simulador bancário (demonstração)';
export const BANK_SCENARIOS=[
 ['correto','Pagamento correto'],
 ['terceiro','Pagamento por terceiro'],
 ['inferior','Valor inferior'],
 ['superior','Valor superior'],
 ['atrasado','Pagamento após expirar'],
 ['conta','Crédito em outra conta'],
 ['taxa','Taxa divergente'],
 ['duplicado','Pagamento duplicado'],
 ['sem_cobranca','Recebimento sem cobrança'],
 ['estorno','Estorno bancário']
];
export const ISSUE_INFO={
 sem_cobranca:{label:'Recebimento sem cobrança',severity:'danger',action:'Identificar manualmente'},
 duplicado:{label:'Pagamento duplicado',severity:'danger',action:'Crédito bloqueado'},
 valor_inferior:{label:'Valor inferior',severity:'danger',action:'Destacar divergência'},
 valor_superior:{label:'Valor superior',severity:'danger',action:'Destacar divergência'},
 conta:{label:'Conta divergente',severity:'warning',action:'Solicitar conferência'},
 atrasado:{label:'Pago após expirar',severity:'warning',action:'Conferir antes de aceitar'},
 encerrada:{label:'Cobrança encerrada',severity:'danger',action:'Conferir antes de aceitar'},
 taxa:{label:'Taxa divergente',severity:'warning',action:'Demonstrar diferença'},
 terceiro:{label:'Pago por terceiro',severity:'info',action:'Registrar pagador'},
 sem_recebimento:{label:'Sem recebimento bancário',severity:'danger',action:'Manter pendente'},
 estorno:{label:'Estorno bancário',severity:'warning',action:'Vincular à operação original'},
 estorno_sem_sistema:{label:'Estorno sem registro no sistema',severity:'danger',action:'Registrar estorno na origem'}
};
const methodOf=pay=>pay==='Pix parcelado'?'Pix':pay==='Crédito 2x+'?'Crédito parcelado':pay||'Pix';
const expectedFeeCents=(charge,gross)=>Math.round(cents(gross)*Math.max(0,Number(charge?.draft?.rate)||0)/100);
function newTxId(rows,now){let id;do id='BNK-'+new Date(now).toISOString().slice(2,10).replace(/-/g,'')+'-'+Math.random().toString(36).slice(2,8).toUpperCase();while(rows.some(r=>r.id===id));return id;}

// Acrescenta transações à fonte bancária. Rejeita identificador repetido (idempotência da origem).
export function ingestBankRows(state,rows){
 const feed=(state.bankFeed||=[]),known=new Set(feed.map(r=>r.id)),added=[];
 for(const r of rows){
  if(!r?.id||known.has(r.id))throw Error('Transação bancária repetida: '+(r?.id||'sem identificador'));
  if(!['PAGO','ESTORNADO'].includes(r.status)||!Number.isFinite(Number(r.gross))||cents(r.gross)<=0||!Number.isFinite(Number(r.fee))||cents(r.fee)<0||cents(r.net)!==cents(r.gross)-cents(r.fee)||!r.at||Number.isNaN(Date.parse(r.at)))throw Error('Transação bancária inválida: '+r.id);
  known.add(r.id);feed.unshift(r);added.push(r);
 }
 return added;
}

// Gera o retorno bancário de um cenário. A cobrança só fornece o que o banco também conheceria
// (referência enviada, valor cobrado, conta contratada, taxa contratada).
export function simulateBankEvent(state,{scenario,chargeId,payer='',amount,originalId}={},now=Date.now()){
 const next=structuredClone(state),feed=next.bankFeed||[],charge=(next.pdvCharges||[]).find(c=>c.id===chargeId);
 if(!BANK_SCENARIOS.some(([id])=>id===scenario))throw Error('Cenário bancário inválido.');
 const at=new Date(now).toISOString(),base={source:BANK_SOURCE,scenario,createdAt:at,demo:true};
 let row;
 if(scenario==='estorno'){
  const original=feed.find(r=>r.id===originalId&&r.status==='PAGO');
  if(!original)throw Error('Selecione a transação paga que será estornada.');
  const refunded=feed.filter(r=>r.status==='ESTORNADO'&&r.originalId===original.id).reduce((s,r)=>s+cents(r.gross),0);
  const value=amount==null||amount===''?cents(original.gross)-refunded:cents(amount);
  if(!(value>0)||refunded+value>cents(original.gross))throw Error('Estorno superior ao valor pago no banco.');
  row={...base,id:newTxId(feed,now),reference:original.reference,payer:original.payer,at,gross:brl(value),fee:0,net:brl(value),accountId:original.accountId,accountName:original.accountName,method:original.method,status:'ESTORNADO',originalId:original.id};
 }else if(scenario==='sem_cobranca'){
  if(!(cents(amount)>0))throw Error('Informe o valor recebido sem cobrança.');
  const account=(next.accounts||[]).find(a=>a.id===(next.storeConfig?.receivingAccountId||'acc-1'))||(next.accounts||[])[0];
  row={...base,id:newTxId(feed,now),reference:'',payer:String(payer||'').trim()||'Pagador não identificado',at,gross:brl(cents(amount)),fee:0,net:brl(cents(amount)),accountId:account?.id||'',accountName:account?.name||'',method:'Pix',status:'PAGO'};
 }else{
  if(!charge)throw Error('Selecione a cobrança enviada ao banco.');
  const status=pdvChargeStatus(charge,now);
  if(scenario==='duplicado'&&!feed.some(r=>r.status==='PAGO'&&r.reference===charge.code))throw Error('O pagamento duplicado precisa de um pagamento anterior desta cobrança.');
  if(scenario!=='duplicado'&&scenario!=='atrasado'&&!pdvChargeOpen(charge,now))throw Error('A cobrança '+charge.code+' não está aguardando pagamento ('+status+').');
  let gross=cents(charge.amount);
  if(scenario==='inferior')gross=Math.max(1,gross-Math.max(1,cents(amount)||Math.round(gross*0.1)));
  if(scenario==='superior')gross=gross+Math.max(1,cents(amount)||Math.round(gross*0.1));
  let fee=expectedFeeCents(charge,brl(gross));
  if(scenario==='taxa')fee=fee+Math.max(1,Math.round(gross*0.005));
  let accountId=charge.accountId,accountName=charge.accountName;
  if(scenario==='conta'){const other=(next.accounts||[]).find(a=>a.id!==charge.accountId&&a.active!==false&&!/caixa/i.test((a.type||'')+' '+a.name));if(!other)throw Error('Não há outra conta cadastrada para simular o crédito divergente.');accountId=other.id;accountName=other.name;}
  if(scenario==='atrasado'){
   const c=next.pdvCharges.find(x=>x.id===charge.id);
   if(pdvChargeOpen(c,now)){c.expiresAt=new Date(now-1000).toISOString();(c.history||=[]).push({status:'Expirado',at:new Date(now-1000).toISOString(),actor:'Simulador',note:'Prazo encerrado antes do pagamento'});}
  }
  const name=String(payer||'').trim()||(scenario==='terceiro'?'Terceiro pagador':charge.buyer&&!GENERIC_BUYERS.has(norm(charge.buyer))?charge.buyer:'Pagador não identificado');
  row={...base,id:newTxId(feed,now),reference:charge.code,payer:name,at,gross:brl(gross),fee:brl(fee),net:brl(gross-fee),accountId,accountName,method:methodOf(charge.pay),status:'PAGO'};
 }
 ingestBankRows(next,[row]);
 return {next,row};
}

// Cruza a fonte bancária com as cobranças e devolve as divergências encontradas, sem alterar nada.
export function analyzeBank(state,now=Date.now()){
 const feed=[...(state.bankFeed||[])].sort((a,b)=>String(a.at).localeCompare(String(b.at))||String(a.id).localeCompare(String(b.id)));
 const charges=state.pdvCharges||[],byCode=new Map(charges.map(c=>[c.code,c])),byId=new Map(feed.map(r=>[r.id,r]));
 const firstByGroup=new Map(),rows=[],chargeInfo=new Map();
 const info=id=>{let x=chargeInfo.get(id);if(!x){x={rows:[],issues:[],paid:0,refunded:0};chargeInfo.set(id,x);}return x;};
 const issue=(code,detail='')=>({code,detail,...ISSUE_INFO[code]});
 for(const r of feed){
  const charge=byCode.get(r.reference),issues=[];
  if(r.status==='ESTORNADO'){
   const original=byId.get(r.originalId);issues.push(issue('estorno','Original '+(r.originalId||'não encontrado')));
   if(charge){
    const x=info(charge.id);x.rows.push(r.id);x.refunded+=cents(r.gross);
    const sale=(state.pdvSales||[]).find(s=>s.id===charge.saleId),fin=sale?pdvSaleFinance(state,sale):null;
    const bankRefunded=feed.filter(o=>o.status==='ESTORNADO'&&byCode.get(o.reference)?.id===charge.id&&String(o.at)<=String(r.at)).reduce((s,o)=>s+cents(o.gross),0);
    if(!fin||cents(fin.refunded)<bankRefunded)issues.push(issue('estorno_sem_sistema','Banco estornou '+brl(bankRefunded).toFixed(2)+'; sistema registra '+(fin?fin.refunded:0).toFixed(2)));
   }
   rows.push({row:r,kind:'estorno',original,charge,issues});continue;
  }
  if(!charge){issues.push(issue('sem_cobranca',r.reference?'Referência '+r.reference+' não encontrada':'Sem referência'));rows.push({row:r,kind:'pagamento',charge:null,issues});continue;}
  const group=charge.requestId||charge.id,x=info(charge.id);x.rows.push(r.id);
  if(firstByGroup.has(group))issues.push(issue('duplicado','Já pago em '+firstByGroup.get(group).id));
  else{
   firstByGroup.set(group,r);x.paid+=cents(r.gross);
   const diff=cents(r.gross)-cents(charge.amount);
   if(diff<0)issues.push(issue('valor_inferior','Faltam '+brl(-diff).toFixed(2)));
   if(diff>0)issues.push(issue('valor_superior','Excedente de '+brl(diff).toFixed(2)));
   if(r.accountId!==charge.accountId)issues.push(issue('conta','Creditado em '+(r.accountName||r.accountId)+'; esperado '+(charge.accountName||charge.accountId)));
   if(Date.parse(r.at)>Date.parse(charge.expiresAt)&&charge.status!=='Aprovado')issues.push(issue('atrasado','Cobrança expirou em '+charge.expiresAt));
   else if(['Recusado','Cancelado'].includes(charge.status))issues.push(issue('encerrada','Cobrança '+charge.status.toLowerCase()));
   const feeDiff=cents(r.fee)-expectedFeeCents(charge,r.gross);
   if(feeDiff)issues.push(issue('taxa','Banco cobrou '+(feeDiff>0?'+':'')+brl(feeDiff).toFixed(2)+' em relação ao contratado'));
   if(norm(r.payer)&&!GENERIC_BUYERS.has(norm(charge.buyer))&&norm(r.payer)!==norm(charge.buyer)&&!/nao identificado/.test(norm(r.payer)))issues.push(issue('terceiro',r.payer+' pagou por '+charge.buyer));
  }
  rows.push({row:r,kind:'pagamento',charge,issues});
 }
 for(const c of charges){
  if(pdvChargeStatus(c,now)!=='Aprovado')continue;
  const x=info(c.id),paidRow=feed.find(r=>r.status==='PAGO'&&r.reference===c.code&&firstByGroup.get(c.requestId||c.id)===r);
  if(!paidRow)x.issues.push(issue('sem_recebimento',c.approvalSource==='Manual'?'Aprovada manualmente: '+(c.manualReason||'sem motivo'):'Nenhuma transação bancária com a referência '+c.code));
 }
 for(const r of rows)if(r.charge){const x=info(r.charge.id);for(const i of r.issues)if(!x.issues.some(o=>o.code===i.code))x.issues.push(i);}
 for(const r of rows){r.blocking=r.issues.some(i=>BLOCKING.has(i.code));r.label=r.issues.find(i=>i.severity==='danger')?.label||r.issues.find(i=>i.severity==='warning')?.label||(r.issues.length?'Correto · '+r.issues[0].label.toLowerCase():'Correto');r.severity=r.issues.some(i=>i.severity==='danger')?'danger':r.issues.some(i=>i.severity==='warning')?'warning':'success';}
 const paid=rows.filter(r=>r.kind==='pagamento'),refunds=rows.filter(r=>r.kind==='estorno');
 const totals={count:rows.length,gross:brl(paid.reduce((s,r)=>s+cents(r.row.gross),0)),fee:brl(paid.reduce((s,r)=>s+cents(r.row.fee),0)),net:brl(paid.reduce((s,r)=>s+cents(r.row.net),0)),refunded:brl(refunds.reduce((s,r)=>s+cents(r.row.gross),0)),correct:paid.filter(r=>!r.issues.some(i=>i.severity!=='info')).length,divergent:rows.filter(r=>r.issues.some(i=>i.severity!=='info')).length,unknown:paid.filter(r=>!r.charge).length,duplicated:paid.filter(r=>r.issues.some(i=>i.code==='duplicado')).length,withoutReceipt:[...chargeInfo.values()].filter(x=>x.issues.some(i=>i.code==='sem_recebimento')).length};
 return {rows:rows.reverse(),charges:chargeInfo,totals};
}

// Processa retornos ainda não tratados, como faria um webhook: aprova a cobrança somente quando o
// retorno confere. Divergências ficam retidas para a tesouraria, sem crédito no extrato.
export function processBankFeed(state,now=Date.now()){
 let next=structuredClone(state);const results=[];
 const pending=(next.bankFeed||[]).filter(r=>!r.processedAt).sort((a,b)=>String(a.at).localeCompare(String(b.at)));
 for(const raw of pending){
  const analysis=analyzeBank(next,now).rows.find(x=>x.row.id===raw.id),charge=analysis.charge;
  let outcome='retido',note=analysis.issues.filter(i=>i.severity!=='info').map(i=>i.label).join(', ');
  if(analysis.kind==='estorno'){outcome='estorno';note=analysis.issues.map(i=>i.label).join(', ');}
  else if(!analysis.blocking&&charge){
   const current=next.pdvCharges.find(c=>c.id===charge.id);
   if(pdvChargeOpen(current,now)){
    try{next=resolvePdvCharge(next,current.id,'Aprovado',now,{payer:raw.payer,reference:raw.id,bankTxId:raw.id}).next;outcome='aprovou';note=analysis.issues.map(i=>i.label).join(', ')||'Retorno conferido';}
    catch(e){outcome='erro';note=e.message;}
   }else if(current.status==='Aprovado'&&!current.bankTxId){const c=next.pdvCharges.find(x=>x.id===current.id);c.bankTxId=raw.id;(c.history||=[]).push({status:'Retorno bancário',at:new Date(now).toISOString(),actor:'Banco simulado',note:raw.id});outcome='vinculou';note='Aprovação manual vinculada ao retorno';}
   else{outcome='retido';note='Cobrança '+pdvChargeStatus(current,now).toLowerCase();}
  }
  const row=next.bankFeed.find(r=>r.id===raw.id);row.processedAt=new Date(now).toISOString();row.outcome=outcome;row.outcomeNote=note;row.chargeId=charge?.id||'';
  results.push({id:raw.id,outcome,note,chargeId:row.chargeId});
 }
 return {next,results};
}

// Conciliação com o retorno bancário vinculado: referência, valor líquido e conta vêm do banco.
export function reconcileFromBank(state,chargeId,now=Date.now()){
 const charge=(state.pdvCharges||[]).find(c=>c.id===chargeId);
 const row=charge?.bankTxId&&(state.bankFeed||[]).find(r=>r.id===charge.bankTxId);
 if(!row)throw Error('Esta cobrança não tem retorno bancário vinculado.');
 if(charge.paymentReference!==row.id)throw Error('A aprovação não usou a referência do banco. Confira manualmente.');
 if(cents(row.net)!==cents(charge.received))throw Error('Líquido do banco ('+brl(cents(row.net)).toFixed(2)+') difere do lançado ('+Number(charge.received).toFixed(2)+'). Diferença de taxa a justificar.');
 return reconcilePdvCharge(state,chargeId,{reference:row.id,amount:row.net,accountId:row.accountId},now);
}
