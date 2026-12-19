// Testes de integração do protótipo. Cópia temporária, sem rede nem dados reais.
import assert from 'node:assert/strict';
import {cpSync,mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const dir=mkdtempSync(join(tmpdir(),'metralha-integracao-'));
const checks=[];
const test=(name,fn)=>{fn();checks.push(name);console.log('OK:',name);};
try{
 cpSync(new URL('./js/',import.meta.url),join(dir,'js'),{recursive:true});
 writeFileSync(join(dir,'package.json'),'{"type":"module"}');
 const supa=join(dir,'js','supabase.js');
 const exports=[...readFileSync(supa,'utf8').matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map(m=>m[1]);
 writeFileSync(supa,exports.map(n=>'export const '+n+' = '+(n==='supabase'?'{}':/^[A-Z_]+$/.test(n)?'""':'async()=>({data:[],error:null})')+';').join('\n'));
 const imp=n=>import(pathToFileURL(join(dir,'js',n+'.js')).href);
 const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};
 globalThis.localStorage=storage();globalThis.sessionStorage=storage();globalThis.location={origin:'https://example.test',search:'',hash:''};
 const shop=await imp('shop-core'),evc=await imp('events-core'),sales=await imp('sales-extras'),members=await imp('members-core'),trips=await imp('trips-core'),pdv=await imp('pdv-core'),sheet=await imp('sheet-core'),ui=await imp('ui'),site=await imp('site-revision');
 const state=()=>({products:[{id:'p',name:'Teste',price:100,stockControl:true,options:['M'],stockByOption:{M:3},colors:[],socioDiscount:{type:'pct',value:20}}],orders:[],coupons:[],events:[],accounts:[{id:'acc-1',name:'Banco',balance:100},{id:'cash',name:'Caixa',type:'Caixa',balance:0}],transactions:[],storeConfig:{receivingAccountId:'acc-1'},user:{name:'QA'},members:[]});
 const line=qty=>({productId:'p',option:'M',qty});
 const event=()=>({id:'ev',name:'Teste',ticketTypes:[{id:'t',name:'Pista',lots:[{id:'l',name:'Lote',price:50,qty:3,sold:0,active:true}]}],combos:[{id:'cb',name:'Dupla',price:90,active:true,limit:1,sold:0,items:[{typeId:'t',qty:2}]}],orders:[],capacity:3,maxPerOrder:3});
 const item=qty=>({kind:'lot',typeId:'t',qty}),order=(ev,items,status='Aprovado')=>evc.buildOrder(ev,{items,buyer:'QA',status});
 test('Lojinha: desconto, estoque agregado, baixa única e retirada parcial',()=>{
  const s=state();assert.equal(shop.priceInfo(s.products[0],true).final,80);assert.throws(()=>shop.buildShopOrder(s,{lines:[line(2),line(2)]}));
  const o=shop.buildShopOrder(s,{lines:[line(2)],isSocio:true});assert.equal(o.total,160);assert(shop.commitShopOrder(s,o));assert.equal(shop.stockOf(s.products[0],'M'),1);assert.equal(shop.commitShopOrder(s,o),false);
  shop.deliverOrder(s,o,[1],'QA');assert.equal(shop.pickupStatus(o),'Parcial');assert.throws(()=>shop.commitShopOrder(s,o,-1));assert.throws(()=>shop.deliverOrder(s,o,[2],'QA'));
  shop.deliverOrder(s,o,[1],'QA');assert.equal(shop.pickupStatus(o),'Concluído');
 });
 test('Eventos: reserva concorrente simulada, capacidade, combo, reversão e QR',()=>{
  const ev=event(),a=order(ev,[{kind:'combo',comboId:'cb',qty:1}]),b=order(ev,[item(2)]),c=order(ev,[item(1)]);
  ev.orders.push(a);assert(evc.commitOrder(ev,a));assert.equal(evc.commitOrder(ev,a),false);assert.equal(ev.combos[0].sold,1);
  assert.throws(()=>evc.commitOrder(ev,b));assert.equal(ev.ticketTypes[0].lots[0].sold,2);
  ev.orders.push(c);assert(evc.commitOrder(ev,c));assert.equal(ev.ticketTypes[0].lots[0].sold,3);
  const old=c.tickets[0].code;evc.transferTicket(ev,c,c.tickets[0],'Novo titular','','QA');assert.equal(evc.findTicket([ev],old),null);assert(evc.findTicket([ev],c.tickets[0].code));
  c.tickets[0].checkedInAt='2026-12-19T20:00';assert(evc.doorEligibility(ev,c,c.tickets[0]));assert.throws(()=>evc.commitOrder(ev,c,-1));
  assert(evc.commitOrder(ev,a,-1));a.status='Estornado';assert.equal(evc.commitOrder(ev,a,-1),false);assert.equal(ev.combos[0].sold,0);assert.equal(ev.ticketTypes[0].lots[0].sold,1);
 });
 test('Financeiro: transferência válida e inválida, estorno de saldo, crédito sem duplicação',()=>{
  const s=state();const before=structuredClone(s);assert.throws(()=>members.postTx(s,{accountId:'acc-1',toAccountId:'err',amount:50,kind:'transfer'}));assert.deepEqual(s,before);
  assert.throws(()=>members.postTx(s,{accountId:'acc-1',toAccountId:'acc-1',amount:50,kind:'transfer'}));assert.throws(()=>members.postTx(s,{accountId:'acc-1',amount:Infinity}));
  const tx=members.postTx(s,{accountId:'acc-1',toAccountId:'cash',amount:40,kind:'transfer'});assert.deepEqual(s.accounts.map(a=>a.balance),[60,40]);members.undoTx(s,tx);assert.deepEqual(s.accounts.map(a=>a.balance),[100,0]);
  const credit=sales.recordSalePayment(s,{amount:50,origin:'qa'});assert.equal(sales.recordSalePayment(s,{amount:50,origin:'qa'}).id,credit.id);assert.equal(s.accounts[0].balance,150);
 });
 test('Comprovante e parcelas: centavos, revisão sem crédito, cancelamento',()=>{
  const s=state(),ev=event(),o=order(ev,[item(2)],'Pendente');evc.commitOrder(ev,o);ev.orders.push(o);
  o.installments=sales.makePlan(o.total,3,'',false);assert.equal(o.installments.reduce((n,i)=>n+Math.round(i.amount*100),0),10000);assert.equal(sales.makePlan(100,2.5).length,2);
  assert(sales.attachProof(s,o,'data:application/pdf;base64,VEVT', {ev}));assert.equal(o.status,'Pendente');assert.equal(o.installments[0].status,'Em análise');assert.equal(s.transactions.length,0);assert.equal(sales.paidSoFar(o),0);
  o.status='Rejeitado';assert.equal(sales.attachProof(s,o,'novo',{ev}),false);
 });
 test('PDV: dinheiro, troco, estoque, caixa e fechamento sem repetição',()=>{
  const s=state(),draft={items:[{kind:'shop',...line(1),unit:100}],pay:'Dinheiro',cashIn:120,expectedTotal:100,deliveredNow:true,buyer:'QA'};
  assert.throws(()=>pdv.executePdvSale(s,{...draft,cashIn:20}));assert.equal(s.transactions.length,0);
  const {next,sale}=pdv.executePdvSale(s,draft);assert.equal(sale.change,20);assert.equal(next.accounts[1].balance,100);assert.equal(shop.stockOf(next.products[0],'M'),2);assert.equal(shop.pickupStatus(next.orders[0]),'Concluído');
  assert.equal(pdv.shiftSummary(next,'QA').cash,100);assert.equal(pdv.closePdvShift(next,'QA',100,0).cashDiff,0);assert.equal(pdv.shiftSummary(next,'QA').sales.length,0);
 });
 test('Viagens: vagas, CPF duplicado, fila, parcelas, assentos, documentos e comissão',()=>{
  const t={id:'t',kind:'Intermed',packages:[{id:'p',price:100,capacity:2,includesBus:true}],registrations:[],requiredDocs:[{id:'d',required:true}],buses:[{id:'b',seats:2}],addons:[]};
  const reg=cpf=>trips.buildRegistration(t,{name:'QA',cpf,packageId:'p'});const a=reg('11111111111');t.registrations.push(a);assert.throws(()=>reg('11111111111'));const b=reg('22222222222');t.registrations.push(b);const w=reg('33333333333');t.registrations.push(w);assert.equal(w.status,'Lista de espera');assert.throws(()=>trips.addPayment(w,{amount:20}));assert.throws(()=>trips.addPayment(a,{amount:101}));trips.addPayment(a,{amount:30});trips.addPayment(a,{amount:70});assert.equal(a.status,'Confirmada');
  a.busId='b';a.seat='01';w.busId='b';w.seat='2';assert.equal(trips.autoSeats(t),1);assert.equal(b.seat,'2');assert.equal(trips.busSeatsTaken(t,'b'),2);assert(!trips.tripReadiness(t,a).ready);a.docs={d:{status:'Aprovado'}};a.committeeStatus='Confirmado pela comissão';assert(trips.tripReadiness(t,a).ready);
 });
 test('Associação: plano vencido, ativação e limite',()=>{
  const s=state(),m={id:'m',name:'QA'};s.members.push(m);assert(members.membershipPlanIssue(s,m,{id:'x',validityMode:'fixed',fixedEnd:'2000-01-01'}));const plan={id:'p',name:'Plano teste',months:12,maxMembers:1};assert.equal(members.membershipPlanIssue(s,m,plan),'');members.activateMembership(s,m,plan);assert.equal(members.memberStatus(m),'Ativo');assert(members.membershipPlanIssue(s,{id:'other'},plan));
 });
 test('Planilha: fórmula, ciclo, divisão por zero e CSV',()=>{
  const s=sheet.makeSheet('s','QA',[[1,2,'=SOMA(A1:B1)'],['=A2','=1/0']]);const get=sheet.evaluator(s);assert.equal(get(0,2),3);assert.equal(get(1,0),'#CICLO!');assert.equal(get(1,1),'#DIV/0!');assert.deepEqual(sheet.parseDelimited('a;b\n"c;d";e'),[['a','b'],['c;d','e']]);
 });
 test('Datas brasileiras e ISO: válidas, impossíveis e horário local',()=>{
  assert.equal(ui.toInputDate('31/12/2026, 14:30'),'2026-12-31');assert.equal(ui.toInputDate('2026-12-31'),'2026-12-31');assert.equal(ui.parseDate('31/02/2026'),null);assert.equal(ui.parseDate('2026-02-31T12:00:00Z'),null);assert.equal(ui.parseDate('29/02/2024').getDate(),29);
 });
 test('Site: restaurar conteúdo editorial preservando pedidos e caixa',()=>{
  const s=state();s.siteContent={title:'Antes'};const snap=site.siteSnapshot(s);s.siteContent.title='Depois';s.orders.push({id:'qa'});site.applySiteSnapshot(s,snap);assert.equal(s.siteContent.title,'Antes');assert.equal(s.orders.length,1);assert.equal(s.accounts[0].balance,100);
 });
 const finance=await imp('views-financeiro');
 test('Rotina financeira: saldo parcial, vencidos, hoje, próximos, revisão e cancelamentos',()=>{
  const s=state();s.finObligations=[
   {id:'o1',kind:'out',amount:90,payments:[{amount:20}],approved:true,due:'2026-12-18',title:'Parcial'},
   {id:'o2',kind:'out',amount:25,due:'2026-12-19',title:'Aprovar'},
   {id:'o3',kind:'in',amount:50,due:'2026-12-26',title:'Receber'},
   {id:'o4',kind:'out',amount:100,due:'2027-01-10',title:'Futuro'},
   {id:'o5',kind:'out',amount:100,cancelled:true,due:'2026-12-19',title:'Cancelado'},
   {id:'o6',kind:'in',amount:100,due:'2026-02-31',title:'Data inválida'}];
  s.paymentLinks=[{id:'l1',code:'QA',title:'Revisão',amount:40,due:'2026-12-18',status:'Em análise'},{id:'l2',code:'NO',title:'Cancelado',amount:999,due:'2026-12-19',status:'Cancelado'},{id:'l3',code:'OK',title:'Pago',amount:20,due:'2026-12-19',status:'Pago'}];
  s.events=[{id:'ev',name:'Cancelado',cancelled:true,orders:[{status:'Pendente',installments:[{n:1,amount:999,due:'2026-12-19'}]}]}];
  s.reconciliations=[{status:'Pendente'}];s.reimbursements=[{status:'Aprovado'}];
  const snapshot=structuredClone(s),d=finance.financeRoutine(s,'2026-12-19',7);
  assert.deepEqual(s,snapshot);assert.equal(d.incoming,90);assert.equal(d.outgoing,95);assert.equal(d.totalsOut.vencido,70);assert.equal(d.totalsOut.hoje,25);assert.equal(d.totalsIn.proximo,50);assert.equal(d.reviews.length,1);assert.equal(d.approvals.length,2);assert.equal(d.recon.length,1);assert.equal(d.refunds.length,1);assert.equal(d.undated.length,1);assert.equal(finance.financeRoutine(s,'2026-12-19',30).outgoing,195);
 });
 const {DEFAULT_STATE,migrateState}=await imp('store');
 const sample=migrateState(structuredClone(DEFAULT_STATE));
 const routineView=finance.renderFinanceiro({state:sample});
 assert(routineView.html.includes('Rotina da Tesouraria'));assert(routineView.html.includes('Agenda de vencimentos'));assert(!routineView.html.includes('NaN'));assert(!routineView.html.includes('Planilha inteligente'));
 for(const subtab of ['receber','pagar','extrato']){const v=finance.renderFinanceiro({state:sample,subtab});assert(v.html.includes('Gestão Financeira'));assert.equal(typeof v.bind,'function');}
 globalThis.sessionStorage.setItem('metralha_view_as','Produtos');const restricted=finance.renderFinanceiro({state:sample,subtab:'rotina'});assert(!restricted.html.includes('Rotina da Tesouraria'));assert(restricted.html.includes('somente leitura'));globalThis.sessionStorage.removeItem('metralha_view_as');
 console.log('OK: visão geral, telas financeiras e acesso de transparência.');
 console.log(checks.length+' cenários integrados aprovados.');
}finally{rmSync(dir,{recursive:true,force:true});}
