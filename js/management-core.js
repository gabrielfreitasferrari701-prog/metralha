/* Indicadores e alertas derivados do estado existente. Não movimenta dinheiro nem envia mensagens. */
import {todayIso,parseDate,uid} from './ui.js';
import {allowedRoutes,visibleEvents,memberStatus,txKind,currentMember,memberRoles,permsForRoles} from './members-core.js';
import {lowStock,remainingQty,unitCost} from './shop-core.js';
import {regDue,docStatus,tripStatus} from './trips-core.js';
import {eventStatus} from './events-core.js';
const arr=x=>Array.isArray(x)?x:[];
const number=x=>Number.isFinite(Number(x))?Number(x):0;
const sum=(a,f)=>a.reduce((s,x)=>s+number(f(x)),0);
const date=x=>{const d=parseDate(x);if(!d||isNaN(d.getTime()))return '';const iso=todayIso(d),s=String(x||'');if(/^\d{4}-\d{2}-\d{2}$/.test(s)&&s!==iso)return '';if(/^\d{2}\/\d{2}\/\d{4}/.test(s)&&s.slice(0,10).split('/').reverse().join('-')!==iso)return '';return iso;};
const addDays=(iso,n)=>{const d=parseDate(iso);d.setDate(d.getDate()+n);return todayIso(d);};
const approved=o=>o.status==='Aprovado';
export function scopeFor(state,allowed){
 let viewAs='';try{viewAs=sessionStorage.getItem('metralha_view_as')||'';}catch{}
 allowed=allowed||allowedRoutes(state,viewAs);
 const yes=(r,key)=>allowed.has(r)?arr(state[key]):[];
 const me=currentMember(state);
 const eventFull=allowed.has('eventos')&&(viewAs?!!permsForRoles(state,[viewAs]).eventos:!me||!!permsForRoles(state,memberRoles(me),!!me.isAdmin).eventos);
 if(!eventFull&&allowed.has('eventos')){allowed=new Set(allowed);allowed.delete('eventos');}
 const financeFull=viewAs?!!permsForRoles(state,[viewAs]).financeiro:!me||!!permsForRoles(state,memberRoles(me),!!me.isAdmin).financeiro;
 if(!financeFull&&allowed.has('financeiro')){allowed=new Set(allowed);allowed.delete('financeiro');}
 return {allowed, orders:yes('lojinha','orders'),products:yes('lojinha','products'),events:eventFull?visibleEvents(state):[],trips:yes('viagens','trips'),members:yes('membros','members'),transactions:yes('financeiro','transactions'),tasks:yes('agenda','boardTasks'),athletes:yes('esportes','athletes'),sports:yes('esportes','sports'),forms:yes('formularios','forms'),institution:allowed.has('institucional')?(state.institution||{}):{},reconciliations:yes('financeiro','reconciliations'),reimbursements:yes('financeiro','reimbursements'),accounts:yes('financeiro','accounts')};
}
export function monthlyMetrics(scope,month){
 const inMonth=x=>date(x).slice(0,7)===month;
 const orders=scope.orders.filter(o=>approved(o)&&inMonth(o.createdAt||o.date));
 const eventOrders=scope.events.flatMap(e=>arr(e.orders)).filter(o=>approved(o)&&inMonth(o.createdAt||o.date));
 const regs=scope.trips.flatMap(t=>arr(t.registrations)).filter(r=>!['Cancelada','Lista de espera'].includes(r.status)&&inMonth(r.createdAt||r.date));
 const tx=scope.transactions.filter(t=>inMonth(t.date)&&txKind(t)!=='transfer');
 return {shopOrders:orders.length,shopSales:sum(orders,o=>o.total),eventOrders:eventOrders.length,eventTickets:sum(eventOrders,o=>arr(o.tickets).length),eventSales:sum(eventOrders,o=>o.total),tripRegs:regs.length,tripPayments:sum(scope.trips.flatMap(t=>arr(t.registrations)).filter(r=>r.status!=='Cancelada').flatMap(r=>arr(r.payments)).filter(p=>inMonth(p.date||p.at)),p=>p.amount),income:sum(tx.filter(t=>txKind(t)==='in'),t=>Math.abs(number(t.amount))),expense:sum(tx.filter(t=>txKind(t)==='out'),t=>Math.abs(number(t.amount)))};
}
export const RULES=[
 ['shop-pay','lojinha','Pedidos aguardando pagamento','Produtos','Normal','pedidos'],
 ['shop-pick','lojinha','Retiradas pendentes','Produtos','Normal','retirada'],
 ['stock','lojinha','Estoque mínimo atingido','Produtos','Alta','estoque'],
 ['event-pay','eventos','Pedidos de evento pendentes','Eventos','Alta','pedidos'],
 ['trip-doc','viagens','Documentos de viagem em análise','Eventos','Alta','documentos'],
 ['trip-pay','viagens','Inscrições com saldo pendente','Eventos','Normal','inscricoes'],
 ['renew','membros','Associações a vencer em 30 dias','Secretaria','Normal','lista'],
 ['recon','financeiro','Conciliações pendentes','Tesouraria','Alta','conciliacao'],
 ['contract','institucional','Contratos vencidos ou a vencer em 30 dias','Presidência','Alta','patrocinadores'],
 ['handover','institucional','Itens de transição atrasados','Secretaria','Alta','transicao'],
 ['task-late','agenda','Tarefas atrasadas','Secretaria','Alta','tarefas']
];
export function currentAlerts(scope,settings={},today=todayIso()){
 const end=addDays(today,30),out=[];
 const add=(key,items,ref='',name='',due='')=>{
  const r=RULES.find(x=>x[0]===key);
  if(!r||!scope.allowed.has(r[1])||settings[key]===false||!items.length)return;
  out.push({key:key+(ref?':'+ref:''),rule:key,route:r[1],title:r[2]+(name?' • '+name:''),department:r[3],priority:r[4],tab:r[5],count:items.length,ref,due:due||today});
 };
 add('shop-pay',scope.orders.filter(o=>o.status==='Pendente'));
 add('shop-pick',scope.orders.filter(o=>approved(o)&&arr(o.lineItems).some(li=>remainingQty(li)>0)));
 add('stock',scope.products.filter(p=>p.published!==false&&lowStock(p)));
 for(const e of scope.events.filter(e=>eventStatus(e)==='Próximo'))add('event-pay',arr(e.orders).filter(o=>o.status==='Pendente'),e.id,e.name);
 for(const t of scope.trips.filter(t=>!['Já rolou','Cancelada'].includes(tripStatus(t,today)))){
  const regs=arr(t.registrations).filter(r=>!['Cancelada','Lista de espera'].includes(r.status));
  add('trip-doc',regs.filter(r=>docStatus(t,r)==='Em análise'),t.id,t.name);
  add('trip-pay',regs.filter(r=>regDue(r)>0),t.id,t.name);
 }
 const renew=scope.members.filter(m=>memberStatus(m,today)==='Ativo'&&date(m.validUntil)>=today&&date(m.validUntil)<=end);
 add('renew',renew,'','',renew.map(m=>date(m.validUntil)).sort()[0]);
 add('recon',scope.reconciliations.filter(r=>r.status==='Pendente'));
 const contracts=arr(scope.institution.contracts).filter(c=>c.status==='Vigente'&&c.end&&c.end<=end);
 add('contract',contracts,'','',contracts.map(c=>c.end).sort()[0]);
 const hand=arr(scope.institution.handover).filter(h=>h.status!=='Entregue'&&h.due&&h.due<today);
 add('handover',hand,'','',hand.map(h=>h.due).sort()[0]);
 add('task-late',scope.tasks.filter(t=>!t.automationKey&&t.status!=='Concluída'&&t.due&&t.due<today));
 return out.sort((a,b)=>(b.priority==='Alta')-(a.priority==='Alta')||a.due.localeCompare(b.due));
}
export function makeAlertTask(state,alert,today=todayIso()){
 if(!alert||alert.rule==='task-late'||!alert.count)return null;
 const tasks=state.boardTasks||=[];
 if(tasks.some(t=>t.automationKey===alert.key&&t.status!=='Concluída'))return null;
 const t={id:uid('task'),title:alert.title,department:alert.department,owner:'',priority:alert.priority,status:'A fazer',due:alert.due<today?today:alert.due,related:alert.ref?(alert.route==='eventos'?'events:':'trips:')+alert.ref:'',notes:'Tarefa sugerida pela Central de gestão. '+alert.count+' registro(s) identificados; confira a situação atual no módulo de origem.',automationKey:alert.key,createdAt:new Date().toISOString(),comments:[],history:[]};
 tasks.push(t);return t;
}
/* Verificação não destrutiva: alerta para revisão humana, nunca altera registros. */
export function integrityChecks(scope){
 const out=[];
 const add=(route,title,count,tab,hint)=>{if(scope.allowed.has(route))out.push({route,title,count,tab,hint});};
 const duplicates=list=>{const seen=new Set();let n=0;for(const x of list){if(!x.id||seen.has(x.id))n++;else seen.add(x.id);}return n;};
 add('lojinha','Pedidos sem ID ou com ID duplicado',duplicates(scope.orders),'pedidos','Identificadores devem ser únicos.');
 add('lojinha','Itens de pedidos vinculados a produtos ausentes',sum(scope.orders,o=>arr(o.lineItems).filter(li=>li.productId&&!scope.products.some(p=>p.id===li.productId)).length),'pedidos','Pode ser histórico de produto removido; preserve o pedido.');
 add('eventos','Ingressos com QR repetido ou ausente',sum(scope.events,e=>{const seen=new Set();let n=0;for(const o of arr(e.orders).filter(approved))for(const t of arr(o.tickets)){const key=t.code||t.qrCode||t.token;if(!key||seen.has(key))n++;else seen.add(key);}return n;}),'lista','Verifique os códigos antes da portaria.');
 add('viagens','Inscrições com pacote não encontrado',sum(scope.trips,t=>arr(t.registrations).filter(r=>r.status!=='Cancelada'&&r.packageId&&!arr(t.packages).some(p=>p.id===r.packageId)).length),'lista','Confirme se o pacote foi arquivado ou excluído.');
 add('membros','Membros sem ID ou com ID duplicado',duplicates(scope.members),'lista','Evite cadastros duplicados.');
 add('financeiro','Lançamentos sem data válida',scope.transactions.filter(t=>!date(t.date)).length,'extrato','Não entram em relatórios mensais.');
 add('agenda','Tarefas abertas sem prazo',scope.tasks.filter(t=>t.status!=='Concluída'&&!date(t.due)).length,'tarefas','Defina um prazo para acompanhamento.');
 add('lojinha','Produtos sem custo cadastrado',scope.products.filter(p=>unitCost(p)===null).length,'estoque','Margens e patrimônio precisam de custos conhecidos.');
 add('lojinha','Produtos sem fornecedor',scope.products.filter(p=>!p.supplierId).length,'estoque','Vincule o fornecedor para organizar reposição.');
 add('financeiro','Origens de lançamento repetidas',(()=>{const seen=new Set();let n=0;for(const t of scope.transactions){if(!t.origin||! /^(shop:|ev:|link:|shop-refund:|reembolso:)/.test(t.origin))continue;if(seen.has(t.origin))n++;seen.add(t.origin);}return n;})(),'extrato','Confira duplicidade de origens com referência individual.');
 add('financeiro','Reembolsos pagos sem vínculo confirmado',arr(scope.reimbursements).filter(r=>r.status==='Pago'&&!scope.transactions.some(t=>txKind(t)==='out'&&(t.id===r.paidTxId||t.origin==='reembolso:'+r.id))).length,'reembolsos','Registros antigos podem precisar de vínculo manual; confira antes de lançar.');
 add('financeiro','Movimentos sem conta correspondente',scope.transactions.filter(t=>t.accountId&&!arr(scope.accounts).some(a=>a.id===t.accountId)).length,'extrato','Confira a conta de origem do lançamento.');
 return out;
}

/* Fases 35–37: triagem local, fila de decisões e automação assistida. */
export function managementActor(state){
 let as='';try{as=sessionStorage.getItem('metralha_view_as')||'';}catch{}
 return JSON.stringify([state.user?.email||state.user?.id||'demo',as]);
}
const signature=a=>JSON.stringify([a.key,a.count,a.priority,a.due]);
export function alertInbox(state,alerts,today=todayIso()){
 const records=state.managementInbox?.[managementActor(state)]||{};
 return alerts.map(a=>{const r=Object.hasOwn(records,a.key)?records[a.key]:null,match=r?.signature===signature(a);
  return {...a,triage:match&&r.until>today?'Adiado':match&&r.read?'Lido':'Novo',until:match?r.until||'':''};});
}
export function triageAlert(state,key,action,today=todayIso()){
 const a=currentAlerts(scopeFor(state),state.managementRules||{},today).find(x=>x.key===key);
 if(!a||!['read','snooze','reset'].includes(action))return false;
 const inbox=state.managementInbox||={},actor=managementActor(state),records={...(inbox[actor]||{})};
 if(action==='reset')delete records[key];else records[key]={signature:signature(a),read:action==='read',until:action==='snooze'?addDays(today,1):''};
 state.managementInbox={...inbox,[actor]:records};return true;
}
export function approvalQueue(state,scope=scopeFor(state),today=todayIso()){
 const out=[];
 const add=(route,tab,title,items,ref='',name='')=>{if(scope.allowed.has(route)&&items.length)out.push({route,tab,title,count:items.length,ref,name});};
 if(scope.allowed.has('financeiro')){
  const obs=arr(state.finObligations).filter(o=>!o.cancelled&&o.kind==='out'&&!o.approved&&number(o.amount)>sum(arr(o.payments),p=>p.amount));
  add('financeiro','pagar','Contas aguardando aprovação',obs);
  add('financeiro','reembolsos','Pedidos de reembolso',arr(state.reimbursements).filter(r=>r.status==='Pendente'));
  add('financeiro','reembolsos','Reembolsos aprovados aguardando baixa',arr(state.reimbursements).filter(r=>r.status==='Aprovado'));
  add('financeiro','conciliacao','Conciliações aguardando conferência',scope.reconciliations.filter(r=>r.status==='Pendente'));
  add('financeiro','receber','Links de pagamento em análise',arr(state.paymentLinks).filter(l=>l.status==='Em análise'));
 }
 add('lojinha','pedidos','Pedidos pendentes da Lojinha',scope.orders.filter(o=>o.status==='Pendente'));
 for(const e of scope.events.filter(e=>!e.cancelled))add('eventos','pedidos','Pedidos pendentes de evento',arr(e.orders).filter(o=>o.status==='Pendente'),e.id,e.name);
 for(const t of scope.trips.filter(t=>!['Já rolou','Cancelada'].includes(tripStatus(t,today))))add('viagens','documentos','Inscrições com documentos em análise',arr(t.registrations).filter(r=>!['Cancelada','Lista de espera'].includes(r.status)&&docStatus(t,r)==='Em análise'),t.id,t.name);
 return out;
}
export function automationPreview(state,priority='all',today=todayIso()){
 const scope=scopeFor(state);if(!scope.allowed.has('gerencia')||!scope.allowed.has('agenda'))return [];
 return alertInbox(state,currentAlerts(scope,state.managementRules||{},today),today).filter(a=>a.rule!=='task-late'&&a.triage!=='Adiado'&&(priority==='all'||a.priority===priority)&&!scope.tasks.some(t=>t.automationKey===a.key&&t.status!=='Concluída'));
}
export function runTaskAutomation(state,confirmed,priority='all',today=todayIso()){
 if(!Array.isArray(confirmed)||!['all','Alta','Normal'].includes(priority))throw Error('Seleção inválida.');
 const keys=new Set(confirmed),candidates=automationPreview(state,priority,today).filter(a=>keys.has(signature(a)));
 if(!candidates.length)return null;
 const tasks=candidates.map(a=>makeAlertTask(state,a,today)).filter(Boolean);
 if(!tasks.length)return null;
 const run={id:uid('run'),actor:managementActor(state),at:new Date().toISOString(),count:tasks.length,routes:[...new Set(candidates.map(a=>a.route))]};
 state.managementRuns=[run,...arr(state.managementRuns)].slice(0,100);return run;
}
export const automationSelection=alerts=>alerts.map(signature);
