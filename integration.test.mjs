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
 const pb=await imp('pdv-import'),shop=await imp('shop-core'),evc=await imp('events-core'),sales=await imp('sales-extras'),members=await imp('members-core'),trips=await imp('trips-core'),pdv=await imp('pdv-core'),sheet=await imp('sheet-core'),ui=await imp('ui'),site=await imp('site-revision');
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
 test('Cobrança PDV: pendência persistível, confirmação única e conciliação simulada',()=>{
  const s=state(),draft={items:[{kind:'shop',...line(1),unit:100}],pay:'Pix',expectedTotal:100,deliveredNow:true,buyer:'QA'};
  const initial=structuredClone(s),now=Date.now(),{next,charge}=pdv.createPdvCharge(s,draft,now);
  assert.deepEqual(s,initial);assert.equal(charge.status,'Aguardando');assert.equal(next.transactions.length,0);assert.equal(shop.stockOf(next.products[0],'M'),3);assert.equal(next.orders.length,0);
  const reloaded=JSON.parse(JSON.stringify(next));const settled=pdv.resolvePdvCharge(reloaded,charge.id,'Aprovado',now+1000);
  assert.equal(settled.charge.status,'Aprovado');assert.equal(settled.sale.chargeId,charge.id);assert.equal(settled.next.transactions.length,1);assert.equal(shop.stockOf(settled.next.products[0],'M'),2);assert.equal(settled.next.accounts[0].balance,200);assert.equal(settled.next.orders.length,1);
  assert.throws(()=>pdv.resolvePdvCharge(settled.next,charge.id,'Aprovado',now+2000));assert.equal(settled.next.transactions.length,1);
 });
 test('Cobrança PDV: recusa, cancelamento, expiração, estoque e preço alterados',()=>{
  const s=state(),draft={items:[{kind:'shop',...line(1),unit:100}],pay:'Pix',expectedTotal:100,buyer:'QA'},now=Date.now(),{next,charge}=pdv.createPdvCharge(s,draft,now);
  for(const action of ['Recusado','Cancelado']){const result=pdv.resolvePdvCharge(next,charge.id,action,now+1000);assert.equal(result.charge.status,action);assert.equal(result.next.transactions.length,0);assert.equal(shop.stockOf(result.next.products[0],'M'),3);assert.throws(()=>pdv.resolvePdvCharge(result.next,charge.id,'Aprovado',now+2000));}
  assert.equal(pdv.pdvChargeStatus(charge,now+21*60000),'Expirado');assert.throws(()=>pdv.resolvePdvCharge(next,charge.id,'Aprovado',now+21*60000));
  next.products[0].price=120;assert.throws(()=>pdv.resolvePdvCharge(next,charge.id,'Aprovado',now+1000));assert.equal(next.pdvCharges[0].status,'Aguardando');assert.equal(next.transactions.length,0);
  next.products[0].price=100;next.products[0].stockByOption.M=0;assert.throws(()=>pdv.resolvePdvCharge(next,charge.id,'Aprovado',now+1000));assert.equal(next.orders.length,0);
 });
 test('Cobrança PDV: cartão com taxa, terminal e parcelamento apenas após aprovação',()=>{
  const s=state();s.pagbankTerminals=[{id:'t',active:true}];const draft={items:[{kind:'shop',...line(1),unit:100}],pay:'Crédito 1x',terminalId:'t',rate:5,expectedTotal:100,buyer:'QA'};
  const {next,charge}=pdv.createPdvCharge(s,draft);assert.equal(charge.fee,5);assert.equal(charge.net,95);assert.equal(next.transactions.length,0);
  const done=pdv.resolvePdvCharge(next,charge.id,'Aprovado');assert.equal(done.sale.received,95);assert.equal(done.next.accounts[0].balance,195);assert.equal(pdv.shiftSummary(done.next,'QA').card,100);
  const parcel=pdv.createPdvCharge(s,{...draft,pay:'Pix parcelado',rate:0,instN:2});assert.equal(parcel.charge.amount,50);const paid=pdv.resolvePdvCharge(parcel.next,parcel.charge.id,'Aprovado');assert.equal(paid.sale.received,50);assert.equal(paid.next.orders[0].installments.length,2);
 });
 test('PDV Metralha: valor avulso, conta fixada, cobrador, vendedor, pagador, tentativa e conciliação exata',()=>{
  const s=state();s.accounts.push({id:'met',name:'Conta da Atlética Metralha',balance:1000,active:true});s.storeConfig.receivingAccountId='met';
  s.members=[{id:'c',name:'Cobrador QA',role:'Tesouraria'},{id:'v',name:'Vendedor QA',role:'Eventos'},{id:'f',name:'Conferente QA',role:'Tesouraria'}];s.pdvOperatorId='c';
  const draft={items:[],extra:12.34,customDesc:'Contribuição de teste',expectedTotal:12.34,pay:'Pix',buyer:'Comprador QA',seller:{id:'v',name:'Vendedor QA'}};
  const a=pdv.createPdvCharge(s,draft),b=pdv.createPdvCharge(a.next,draft);assert.equal(a.charge.operator,'Cobrador QA');assert.equal(a.charge.sellerName,'Vendedor QA');assert.equal(a.charge.accountId,'met');assert.equal(b.next.accounts[2].balance,1000);
  let next=b.next;next.pdvOperatorId='f';next.storeConfig.receivingAccountId='acc-1';
  const processing=pdv.resolvePdvCharge(next,a.charge.id,'Processando');assert.equal(processing.next.transactions.length,0);
  const analysis=pdv.resolvePdvCharge(processing.next,a.charge.id,'Em análise');assert.equal(analysis.next.accounts[2].balance,1000);
  const paid=pdv.resolvePdvCharge(JSON.parse(JSON.stringify(analysis.next)),a.charge.id,'Aprovado',Date.now(),{payer:'Pagador terceiro'});assert.equal(paid.charge.payerName,'Pagador terceiro');assert.equal(paid.charge.confirmedBy,'Conferente QA');assert.equal(paid.sale.operator,'Cobrador QA');assert.equal(paid.next.accounts[2].balance,1012.34);assert.equal(paid.next.accounts[0].balance,100);
  const refused=pdv.resolvePdvCharge(paid.next,b.charge.id,'Recusado'),retry=pdv.retryPdvCharge(refused.next,b.charge.id);assert.equal(retry.charge.attempt,2);assert.notEqual(retry.charge.code,b.charge.code);assert.equal(retry.charge.requestId,b.charge.id);assert.throws(()=>pdv.retryPdvCharge(retry.next,b.charge.id));assert.throws(()=>pdv.resolvePdvCharge(retry.next,b.charge.id,'Aprovado'));
  const paid2=pdv.resolvePdvCharge(retry.next,retry.charge.id,'Aprovado');assert.equal(paid2.next.accounts[2].balance,1024.68);assert.equal(paid2.next.transactions.length,2);assert.notEqual(paid.charge.paymentReference,paid2.charge.paymentReference);
  const meta={reference:paid.charge.paymentReference,amount:12.34,accountId:'met'};
  for(const wrong of [{reference:paid2.charge.paymentReference},{amount:12.33},{accountId:'acc-1'}])assert.throws(()=>pdv.reconcilePdvCharge(paid2.next,a.charge.id,{...meta,...wrong}));
  const matched=pdv.reconcilePdvCharge(paid2.next,a.charge.id,meta);assert.equal(matched.charge.reconciledBy,'Conferente QA');assert.equal(matched.next.accounts[2].balance,1024.68);assert.equal(matched.next.transactions.length,2);assert.throws(()=>pdv.reconcilePdvCharge(matched.next,a.charge.id,meta));assert.throws(()=>pdv.retryPdvCharge(matched.next,b.charge.id));
 });
 test('PDV: cobrança em processamento ou análise expira e libera reserva; duas cobranças não excedem estoque',()=>{
  const s=state(),now=Date.now(),draft={items:[{kind:'shop',...line(3),unit:100}],pay:'Pix',expectedTotal:300,buyer:'QA'};
  const a=pdv.createPdvCharge(s,draft,now);assert.throws(()=>pdv.createPdvCharge(a.next,draft,now+1),/Estoque/);
  const processing=pdv.resolvePdvCharge(a.next,a.charge.id,'Processando',now+1000);
  assert.equal(pdv.pdvChargeStatus(processing.charge,now+1200001),'Expirado');assert.throws(()=>pdv.resolvePdvCharge(processing.next,a.charge.id,'Aprovado',now+1200001));
  const retry=pdv.retryPdvCharge(processing.next,a.charge.id,now+1200001);assert.equal(retry.charge.attempt,2);assert.equal(retry.next.transactions.length,0);
  const analise=pdv.resolvePdvCharge(retry.next,retry.charge.id,'Em análise',now+1200100);assert.equal(pdv.pdvChargeStatus(analise.charge,now+2400002),'Expirado');
  assert.equal(shop.stockOf(analise.next.products[0],'M'),3);
 });
 test('PDV: turno obrigatório, ponto, homônimos, bloqueio de pendências, reforço, sangria, fechamento e revisão',()=>{
  const s=state(),draft={requireShift:true,items:[],extra:10,customDesc:'QA',expectedTotal:10,pay:'Pix',buyer:'QA'};
  s.members=[{id:'a',name:'Mesmo Nome',role:'Eventos'},{id:'b',name:'Mesmo Nome',role:'Tesouraria'}];s.pdvOperatorId='a';
  assert.throws(()=>pdv.createPdvCharge(s,draft),/Abra um turno/);
  const cashBefore=s.accounts[1].balance,shift=pdv.openPdvShift(s,{point:'Bar 01',openingCash:100});
  assert.equal(s.accounts[1].balance,cashBefore);assert.throws(()=>pdv.openPdvShift(s,{point:'Bar 02',openingCash:0}));
  pdv.movePdvCash(s,{kind:'Reforço',amount:20,note:'Troco'});pdv.movePdvCash(s,{kind:'Sangria',amount:40,note:'Cofre'});assert.throws(()=>pdv.movePdvCash(s,{kind:'Sangria',amount:81,note:'Cofre'}));
  const a=pdv.createPdvCharge(s,draft);assert.equal(a.charge.shiftId,shift.id);assert.throws(()=>pdv.closePdvShift(a.next,pdv.pdvActor(a.next),80,0,'',0),/cobranças abertas/);
  let paid=pdv.resolvePdvCharge(a.next,a.charge.id,'Aprovado').next;paid.pdvOperatorId='b';
  assert.equal(pdv.shiftSummary(paid).sales.length,0);assert.throws(()=>pdv.openPdvShift(paid,{point:'Bar 01',openingCash:0}));pdv.openPdvShift(paid,{point:'Bar 02',openingCash:0});
  paid.pdvOperatorId='a';assert.equal(pdv.shiftSummary(paid).pix,10);assert.equal(pdv.shiftSummary(paid).expectedCash,80);
  assert.throws(()=>pdv.closePdvShift(paid,pdv.pdvActor(paid),79,0,'',10));const c=pdv.closePdvShift(paid,pdv.pdvActor(paid),79,0,'Diferença contagem',10);assert.equal(c.cashDiff,-1);assert.equal(c.pixDiff,0);assert.equal(pdv.activePdvShift(paid),null);assert.throws(()=>pdv.reviewPdvShift(paid,c.id,'Conferido'));
  paid.pdvOperatorId='b';pdv.reviewPdvShift(paid,c.id,'Divergente','Recontar');pdv.reviewPdvShift(paid,c.id,'Conferido','Verificado');assert.equal(c.reviewStatus,'Conferido');assert.equal(paid.accounts[1].balance,cashBefore);assert.equal(paid.transactions.length,1);
 });
 test('PDV: pagamentos parciais evoluem pelo extrato, estornos refletem e conciliação divergente é sinalizada',()=>{
  const s=state(),draft={items:[{kind:'shop',...line(1),unit:100}],pay:'Pix parcelado',expectedTotal:100,buyer:'QA',instN:2};
  const a=pdv.createPdvCharge(s,draft),paid=pdv.resolvePdvCharge(a.next,a.charge.id,'Aprovado'),sale=paid.sale;
  assert.equal(sale.status,'Parcial');assert.equal(pdv.pdvSaleFinance(paid.next,sale).pending,50);
  const reconciled=pdv.reconcilePdvCharge(paid.next,a.charge.id,{reference:paid.charge.paymentReference,amount:50,accountId:'acc-1'});
  assert.equal(pdv.pdvReconciliationStatus(reconciled.next,reconciled.charge),'Conciliado');
  const tx=reconciled.next.transactions.find(t=>t.id===paid.charge.txIds[0]);tx.notes='Observação editável';assert.equal(pdv.pdvReconciliationStatus(reconciled.next,reconciled.charge),'Conciliado');tx.amount=49;assert.equal(pdv.pdvReconciliationStatus(reconciled.next,reconciled.charge),'Divergente');tx.amount=50;
  const order=reconciled.next.orders[0],prefix='shop:'+order.id;
  const tx2=sales.recordSalePayment(reconciled.next,{amount:50,origin:prefix+':p2'});order.installments[1].status='Pago';
  assert.equal(pdv.pdvSaleFinance(reconciled.next,sale).status,'Aprovado');assert.equal(pdv.pdvSaleFinance(reconciled.next,sale).received,100);
  order.status='Estornado';for(const t of [tx,tx2])members.postTx(reconciled.next,{accountId:t.accountId,amount:t.amount,kind:'out',origin:'shop-refund:'+order.id+':'+t.id});
  const f=pdv.pdvSaleFinance(reconciled.next,sale);assert.equal(f.status,'Estornado');assert.equal(f.refunded,100);assert.equal(f.received,0);assert.equal(f.pending,0);
 });
 test('PagBank CSV: status explícito, datas válidas, centavos, IDs únicos e lançamento idempotente',()=>{
  assert.equal(pb.parsePagBankCsv('ID;Data;Valor bruto;Taxa\n1;20/12/2026;100,00;5,00').rows.length,0);
  const r=pb.parsePagBankCsv('ID;Data;Valor bruto;Taxa;Líquido;Status;Descrição\n1;20/12/2026;100,00;5,00;95,00;Pago;"Item; teste"\n2;31/02/2026;100,00;5,00;95,00;Pago;Inválida\n3;20/12/2026;100,00;5,00;97,00;Pago;Diverge\n4;20/12/2026;100,00;;;Pendente;Aguardando\n5;20/12/2026;100,00;5,00;95,00;Pago;Duplicado\n5;20/12/2026;100,00;5,00;95,00;Pago;Duplicado');
  assert.equal(r.rows.length,2);assert.equal(r.issues.length,3);assert.equal(r.rows[0].description,'Item; teste');assert.equal(r.rows[1].status,'WAITING');
  const s=state();s.events=[event()];s.pagbankImported=r.rows;assert.throws(()=>pb.postPagBankDemoRow(s,r.rows[1]));const posted=pb.postPagBankDemoRow(s,{...r.rows[0],event_id:'ev'});assert.equal(s.transactions.length,0);assert.equal(posted.next.accounts[0].balance,195);assert.equal(posted.next.events[0].transactions.length,1);assert.throws(()=>pb.postPagBankDemoRow(posted.next,r.rows[0]));assert.equal(posted.next.transactions.length,1);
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
 const ops=await imp('finance-ops');
 test('Conciliação: vínculo sem duplicação, divergência e novo lançamento justificado',()=>{
  const s=state(),t=members.postTx(s,{date:'2026-12-15',desc:'Venda',kind:'in',amount:100,accountId:'acc-1',origin:'shop:o'});
  const r={id:'r',date:'2026-12-16',desc:'Extrato',amount:100,accountId:'acc-1',kind:'in',status:'Pendente'},q={...r,id:'q',ref:'sale:shop:o',confirmOnly:true};s.reconciliations=[r,q];
  assert.equal(ops.reconcileCandidates(s,r)[0].id,t.id);assert.throws(()=>ops.resolveReconciliation(s,r,{mode:'new'}));assert.equal(s.transactions.length,1);
  assert.throws(()=>ops.resolveReconciliation(s,q,{mode:'new'}));ops.resolveReconciliation(s,r,{mode:'link',txId:t.id});assert.equal(s.accounts[0].balance,200);assert.equal(q.status,'Conciliado');assert.equal(r.txId,t.id);
  assert.throws(()=>ops.resolveReconciliation(s,r,{mode:'new'}));
  const r2={...r,id:'r2',status:'Pendente',amount:-15,kind:'out'};s.reconciliations.push(r2);ops.resolveReconciliation(s,r2,{mode:'new'});assert.equal(s.accounts[0].balance,185);
  const r3={...r,id:'r3',status:'Pendente',amount:999,confirmOnly:true,ref:'sale:shop:o'};assert.throws(()=>ops.resolveReconciliation(s,r3,{mode:'link',txId:t.id}));assert.equal(s.accounts[0].balance,185);
  const same={...r,id:'another',status:'Pendente'};assert.throws(()=>ops.resolveReconciliation(s,same,{mode:'link',txId:t.id}));
  const ignore={...r,id:'ignore',status:'Pendente'};assert.throws(()=>ops.ignoreReconciliation(s,ignore,''));ops.ignoreReconciliation(s,ignore,'Teste');assert.equal(ignore.status,'Ignorado');
 });
 test('Fechamento: transferências separadas, edição sem mudança de total e versões',()=>{
  const s=state();const t=members.postTx(s,{date:'2026-12-10',desc:'Receita',amount:70,kind:'in',accountId:'acc-1'});
  members.postTx(s,{date:'2026-12-11',desc:'Transferência',amount:20,kind:'transfer',accountId:'acc-1',toAccountId:'cash'});
  const v=ops.saveMonthClosing(s,'2026-12','QA');assert.equal(v.income,70);assert.equal(v.transfers,20);assert.equal(v.count,2);assert.equal(ops.closingChanges(s,'2026-12').changed,false);
  t.desc='Corrigida';assert.equal(ops.closingChanges(s,'2026-12').edited.length,1);assert(ops.closingChanges(s,'2026-12').changed);
  const v2=ops.saveMonthClosing(s,'2026-12','Revisado');assert.equal(v2.version,2);assert.equal(v2.previous[0].version,1);assert.equal(ops.closingChanges(s,'2026-12').changed,false);
 });
 test('Reembolso: justificativa, histórico, baixa única e comprovante separado',()=>{
  const s=state(),r={id:'rb',status:'Pendente',requester:'QA',desc:'Material',amount:25,attachment:''};
  assert.throws(()=>ops.refundTransition(s,r,'approve'));ops.refundTransition(s,r,'approve',{reason:'Fictício'});assert.equal(r.status,'Aprovado');
  assert.throws(()=>ops.refundTransition(s,r,'pay',{accountId:'missing'}));const tx=ops.refundTransition(s,r,'pay',{accountId:'acc-1',proof:'data:application/pdf;base64,QA'});assert.equal(s.accounts[0].balance,75);assert.equal(r.paidTxId,tx.id);assert.equal(r.paymentProof,tx.attachment);
  assert.throws(()=>ops.refundTransition(s,r,'pay',{accountId:'acc-1'}));assert.equal(s.transactions.length,1);assert.equal(r.history.length,2);
  const r2={id:'rb2',status:'Pendente',amount:15};ops.refundTransition(s,r2,'cancel',{reason:'Duplicado'});assert.equal(r2.status,'Cancelado');
 });
 test('Fila de vendas usa saldo efetivamente lançado, não total bruto ou aguardando crédito',()=>{
  const s=state();s.finSettings={reconFrom:'2000-01-01'};s.orders=[{id:'a',code:'A',status:'Aprovado',payment:'Pix',total:100},{id:'b',code:'B',status:'Aprovado',payment:'Pix',total:100}];
  members.postTx(s,{date:'2026-12-19',desc:'Liquido',amount:95,kind:'in',accountId:'cash',origin:'shop:a'});
  assert.equal(members.queueSalesRecon(s),1);assert.equal(s.reconciliations[0].amount,95);assert.equal(s.reconciliations[0].accountId,'cash');assert.equal(members.queueSalesRecon(s),0);
 });
 for(const subtab of ['conciliacao','planejamento','reembolsos','relatorios']){const v=finance.renderFinanceiro({state:sample,subtab,persist:()=>{}});assert(v.html.includes('Gestão Financeira'));assert(!v.html.includes('NaN'));assert.equal(typeof v.bind,'function');}
 test('Diretorias: orçamento, despesas, transferências e compromissos sem dupla contagem',()=>{
 const s=state();s.finBudgets={'2026-12':{Produtos:100,Zero:0}};
 s.transactions=[{id:'in',date:'2026-12-10',kind:'in',amount:120,center:'Produtos'},{id:'out',date:'2026-12-10',kind:'out',amount:-70,center:'Produtos'},{id:'tr',date:'2026-12-10',kind:'transfer',amount:-40,center:'Produtos'}];
 s.finObligations=[{kind:'out',center:'Produtos',amount:60,payments:[{amount:20}],due:'2026-12-20',approved:true},{kind:'out',center:'Produtos',amount:30,due:'2026-12-30'},{kind:'out',center:'Produtos',amount:200,due:'2026-12-20',cancelled:true},{kind:'out',center:'Produtos',amount:200,due:'2027-01-01'}];
 const original=structuredClone(s),d=ops.departmentFinance(s,'2026-12'),r=d.rows.find(x=>x.center==='Produtos');assert.deepEqual(s,original);assert.equal(r.income,120);assert.equal(r.expense,70);assert.equal(r.net,50);assert.equal(r.payable,70);assert.equal(r.unapproved,30);assert.equal(r.available,-40);assert.equal(d.rows.find(x=>x.center==='Zero').budget,0);assert.equal(d.rows.find(x=>x.center==='Geral').budget,null);
 });
 test('Prestação: agregado, fechamento preservado e transparência sem telas de operação',()=>{
 const s=state();members.postTx(s,{date:'2026-12-10',desc:'DESCRICAO_PRIVADA_QA',category:'Receita',amount:120,kind:'in',accountId:'acc-1',attachment:'COMPROVANTE_QA'});ops.saveMonthClosing(s,'2026-12');members.postTx(s,{date:'2026-12-12',desc:'Nova receita',amount:30,kind:'in',accountId:'acc-1'});const closed=ops.transparencyReport(s,'2026-12','closed'),current=ops.transparencyReport(s,'2026-12');assert.equal(closed.income,120);assert.equal(current.income,150);assert.equal(closed.changed,true);for(const x of ['DESCRICAO_PRIVADA_QA','COMPROVANTE_QA','accountId','acc-1'])assert(!JSON.stringify(closed).includes(x));
 globalThis.sessionStorage.setItem('metralha_view_as','Produtos');for(const subtab of ['extrato','parcerias','prestacao']){const v=finance.renderFinanceiro({state:sample,subtab});assert(v.html.includes('Prestação de contas mensal'));assert(!v.html.includes('Parcerias e fornecedores'));}globalThis.sessionStorage.removeItem('metralha_view_as');
 });
 test('Parcerias: vínculo único, limite, baixa separada e pedido somente a pagar',()=>{
 const s=state();s.institution={sponsors:[{id:'sp',name:'Pat QA'}],contracts:[{id:'c',name:'Contrato teste',sponsorId:'sp',department:'Marketing',status:'Vigente',end:'2026-12-31',value:100}]};s.suppliers=[{id:'sup',name:'Fornecedor QA'}];s.purchaseOrders=[{id:'p',code:'QA',supplierId:'sup',status:'Solicitado',items:[{qty:4,cost:20}]}];
 const data={kind:'in',amount:60,due:'2026-12-20'};const o=ops.linkPartnershipCommitment(s,'contract','c',data);assert.equal(o.amount,60);assert.equal(s.transactions.length,0);assert.equal(s.accounts[0].balance,100);assert.throws(()=>ops.linkPartnershipCommitment(s,'contract','c',data));assert.throws(()=>ops.linkPartnershipCommitment(s,'contract','c',{...data,amount:50,due:'2026-12-21'}));
 s.finObligations.push({id:'existing',title:'Parcela',party:'Pat QA',kind:'in',amount:40,due:'2026-12-21',payments:[]});assert.throws(()=>ops.linkPartnershipCommitment(s,'contract','c',{...data,amount:40,due:'2026-12-21'}));ops.linkPartnershipCommitment(s,'contract','c',{existingId:'existing'});assert.equal(ops.partnershipSources(s).find(x=>x.id==='c').allocated,100);assert.throws(()=>ops.linkPartnershipCommitment(s,'contract','c',{existingId:'existing'}));assert.throws(()=>ops.linkPartnershipCommitment(s,'purchase','p',data));assert.equal(ops.linkPartnershipCommitment(s,'purchase','p',{kind:'out',amount:80,due:'2026-12-22'}).approved,false);assert.equal(s.transactions.length,0);
 });
 for(const subtab of ['diretorias','prestacao','parcerias']){const v=finance.renderFinanceiro({state:sample,subtab});assert(v.html.includes('Gestão Financeira'));assert(!v.html.includes('NaN'));assert.equal(typeof v.bind,'function');}
 test('Navegação financeira: seleção móvel preserva os 20 destinos e limita transparência',()=>{
  const v=finance.renderFinanceiro({state:sample,subtab:'planejamento'});
  assert(v.html.includes('id="finMobileSection"'));assert(v.html.includes('value="planejamento" selected'));
  const options=v.html.match(/<select class="select" id="finMobileSection">([\s\S]*?)<\/select>/)[1];
  assert.equal((options.match(/<option /g)||[]).length,20);assert.equal((options.match(/<optgroup /g)||[]).length,5);assert(!options.includes('planilha'));assert(v.html.includes('data-label="Disponível"'));
  sessionStorage.setItem('metralha_view_as','Produtos');const limited=finance.renderFinanceiro({state:sample,subtab:'planejamento'});assert(!limited.html.includes('id="finMobileSection"'));assert(limited.html.includes('Prestação de contas mensal'));sessionStorage.removeItem('metralha_view_as');
 });
 test('Orçamento: zero explícito e despesas não orçadas',()=>{
  const s=state();s.finBudgets={'2026-12':{Geral:100,Eventos:0,Produtos:null}};s.transactions=[{date:'2026-12-19',kind:'out',amount:-70,center:'Geral'},{date:'2026-12-19',kind:'out',amount:-40,center:'Produtos'}];s.finObligations=[{kind:'out',amount:20,due:'2026-12-20',center:'Geral'}];const d=ops.budgetOverview(s,'2026-12');assert.equal(d.definedCount,2);assert.equal(d.availableTotal,10);assert.equal(d.unbudgetedExpense,40);
 });
 test('Projeção: cenários, vencidos, duplicidade e reserva de reembolso',()=>{
  const s=state();s.reimbursements=[{id:'r',status:'Aprovado',amount:20},{id:'paid',status:'Pago',amount:30}];const today='2026-12-19',row=(key,kind,amount,due,review=false)=>({key,kind,amount,due,review});const rows=[row('a','in',100,'2026-12-18'),row('b','in',200,'2026-12-20'),row('c','in',30,'2026-12-20',true),row('d','out',250,today),row('e','out',40,'2027-03-01'),row('f','out',50,''),row('b','in',200,'2026-12-20')];const before=structuredClone(s);
  const b=ops.cashProjection(s,rows,{today});assert.equal(b.end,160);assert.equal(b.min,-70);assert.equal(b.undatedExpense,50);assert.equal(b.reimbursements,20);assert.equal(ops.cashProjection(s,rows,{today,scenario:'prudente'}).end,-30);assert.equal(ops.cashProjection(s,rows,{today,scenario:'estresse'}).end,-97);assert.equal(ops.cashProjection(s,rows,{today,days:90}).expense,310);assert.deepEqual(s,before);
 });
 test('Metas: resultados realizados, classificação segura e metas zero',()=>{
  const s=state();s.transactions=[{date:'2026-12-19',kind:'in',amount:120.12,origin:'shop:x'},{date:'2026-12-19',kind:'out',amount:-40.5,category:'Vendas Lojinha'},{date:'2026-12-19',kind:'out',amount:-5,category:'constructor'},{date:'2026-12-19',kind:'transfer',amount:-20}];ops.saveFinancialGoals(s,'2026-12',{income:100,expense:0,net:''});const d=ops.financialPerformance(s,'2026-12');assert.equal(d.actual.net,74.62);assert.equal(d.operations.find(x=>x.name==='Lojinha').net,79.62);assert.equal(d.metrics[1].met,false);assert.equal(d.metrics[2].target,null);assert.throws(()=>ops.saveFinancialGoals(s,'2026-12',{expense:-10}));assert.equal(migrateState(structuredClone(s)).finGoals['2026-12'].expense,0);
 });
 for(const subtab of ['projecao','metas']){const v=finance.renderFinanceiro({state:sample,subtab});assert(v.html.includes('Gestão Financeira'));assert(!v.html.includes('NaN'));sessionStorage.setItem('metralha_view_as','Produtos');assert(finance.renderFinanceiro({state:sample,subtab}).html.includes('Prestação de contas mensal'));sessionStorage.removeItem('metralha_view_as');}
 const costs=await imp('finance-costs');
 test('Rateio: origem, centavos, divisão manual, estorno, transferência e revisão',()=>{
  const s=state();s.products.push({id:'q',name:'Q'});s.events=[{id:'e',name:'Evento',orders:[{id:'ord'}]}];s.trips=[{id:'tr',name:'Viagem'}];s.orders=[{id:'one',lineItems:[{productId:'p'}]},{id:'two',lineItems:[{productId:'p'},{productId:'q'}]}];
  const tx=(id,kind,amount,origin='')=>({id,date:'2026-12-19',kind,amount,origin});
  s.transactions=[tx('a','in',100,'ev:e:ord'),tx('b','out',-10,'ev-refund:ord:a'),tx('c','in',50,'trip:tr'),tx('d','in',30,'shop:one'),tx('e','in',40,'shop:two'),tx('f','out',-60.01),tx('g','transfer',-12)];
  const snapshot=structuredClone(s.transactions),balance=structuredClone(s.accounts);let d=costs.allocatedCash(s,'2026-12');assert.equal(d.unIncome,40);assert.equal(d.unExpense,60.01);assert.equal(d.targets.find(x=>x.key==='event:e').net,90);
  costs.saveCostAllocation(s,'f',[{target:'event:e',amount:30.01},{target:'trip:tr',amount:20}]);d=costs.allocatedCash(s,'2026-12');assert.equal(d.unExpense,10);assert.equal(d.targets.find(x=>x.key==='event:e').expense,40.01);assert.throws(()=>costs.saveCostAllocation(s,'f',[{target:'event:e',amount:61}]));assert.throws(()=>costs.saveCostAllocation(s,'f',[{target:'event:e',amount:1},{target:'event:e',amount:1}]));assert.deepEqual(s.transactions,snapshot);assert.deepEqual(s.accounts,balance);
  costs.saveCostAllocation(s,'a',[]);assert.equal(costs.allocatedCash(s,'2026-12').unIncome,140);costs.saveCostAllocation(s,'a',null);assert.equal(costs.allocatedCash(s,'2026-12').unIncome,40);s.transactions.find(t=>t.id==='f').amount=-70;assert.equal(costs.allocatedCash(s,'2026-12').transactions.find(t=>t.id==='f').mode,'Revisar rateio');
 });
 test('Viabilidade: custos fixos e variáveis, equilíbrio arredondado, margem negativa e ausência de contribuição',()=>{
  const s=state(),v=costs.saveViability(s,'product:p',{price:25,variable:10,fixed:101,units:8});assert.equal(v.breakEven,7);assert.equal(v.result,19);assert.equal(v.margin,9.5);assert.equal(costs.viability({price:10,variable:10,fixed:0,units:5}).breakEven,null);assert.equal(costs.viability({price:10,variable:12,fixed:5,units:3}).result,-11);assert.throws(()=>costs.saveViability(s,'product:p',{price:10,variable:2,fixed:3,units:1.5}));assert.equal(s.finViability['product:p'].units,8);
 });
 test('Consolidado: categorias e rateio reconciliam com extrato, novas telas e acesso restrito',()=>{
  const d=costs.consolidatedFinance(sample,'2026-12');assert.equal(d.cash.totalIncome,d.report.income);assert.equal(d.cash.totalExpense,d.report.expense);assert.equal(Math.round((d.cash.targets.reduce((n,r)=>n+r.expense,0)+d.cash.unExpense)*100),Math.round(d.report.expense*100));for(const subtab of ['custos','viabilidade','consolidado']){const v=finance.renderFinanceiro({state:sample,subtab});assert(v.html.includes('Gestão Financeira'));assert(!v.html.includes('NaN'));sessionStorage.setItem('metralha_view_as','Produtos');assert(finance.renderFinanceiro({state:sample,subtab}).html.includes('Prestação de contas mensal'));sessionStorage.removeItem('metralha_view_as');}
 });
 const proc=await imp('procurement-core');
 test('Planejamento: demanda, mínimo, pedidos em aberto e custo desconhecido',()=>{
  const s=state();s.products[0].minStock=5;s.products[0].supplierId='sup';s.suppliers=[{id:'sup',name:'QA'}];s.purchaseOrders=[{id:'draft',supplierId:'sup',status:'Rascunho',items:[{productId:'p',option:'M',color:'',qty:1,received:0}]},{id:'cancel',supplierId:'sup',status:'Cancelado',items:[{productId:'p',option:'M',qty:10}]}];const r=proc.reorderPlan(s)[0];assert.equal(r.need,1);assert.equal(r.draft,1);assert.equal(r.estimate,null);s.products[0].unitCost=12.34;assert.equal(proc.reorderPlan(s)[0].estimate,12.34);assert.equal(proc.supplierPerformance(s)[0].open,1);
 });
 test('Compras: custos de rascunho, recebimento atômico, idempotência e estoque sem pagamento',()=>{
  const s=state();s.products.push({id:'q',name:'Encomenda',options:['M'],stockControl:false});s.purchaseOrders=[{id:'po',code:'FOR-QA',supplierName:'QA',status:'Rascunho',due:'2026-12-20',items:[{productId:'p',name:'P',option:'M',color:'',qty:4,received:0,cost:null,isMade:false},{productId:'q',name:'Q',option:'M',color:'',qty:2,received:0,cost:null,isMade:true}],history:[]}];
  assert.throws(()=>proc.receivePurchase(s,'po',[1,0],'r'));proc.editPurchaseCosts(s,'po',[12.34,'']);assert.equal(proc.purchaseSummary(s.purchaseOrders[0]).unknownOrder,2);proc.transitionPurchase(s,'po','request');assert.throws(()=>proc.editPurchaseCosts(s,'po',[10,10]));const before=structuredClone(s);assert.throws(()=>proc.receivePurchase(s,'po',[2,3],'r'));assert.deepEqual(s,before);
  const x=proc.receivePurchase(s,'po',[2,1],'r','2026-12-19');assert.deepEqual(s,before);assert.equal(x.purchaseOrders[0].status,'Parcial');assert.equal(shop.stockOf(x.products[0],'M'),5);assert.deepEqual(x.accounts,s.accounts);assert.deepEqual(x.transactions,s.transactions);assert.equal(proc.receivePurchase(x,'po',[2,1],'r'),null);assert.throws(()=>proc.transitionPurchase(x,'po','cancel'));const y=proc.receivePurchase(x,'po',[2,1],'r2','2026-12-19');assert.equal(y.purchaseOrders[0].status,'Recebido');assert.equal(y.purchaseOrders[0].completedDate,'2026-12-19');assert.equal(shop.stockOf(y.products[0],'M'),7);assert.equal(proc.acquisitionHistory(y).length,4);assert.equal(proc.purchaseSummary(y.purchaseOrders[0]).knownReceived,49.36);
 });
 test('Compras: cancelamento bloqueado quando compromisso vinculado, e integração com rateio de caixa',()=>{
  const s=state();s.purchaseOrders=[{id:'p0',status:'Solicitado',items:[{qty:1,received:0,cost:25}]}];s.finObligations=[{id:'o',kind:'out',amount:25,sourceLink:{type:'purchase',id:'p0'}}];assert.throws(()=>proc.transitionPurchase(s,'p0','cancel'));s.finObligations[0].cancelled=true;proc.transitionPurchase(s,'p0','cancel');assert.equal(s.purchaseOrders[0].status,'Cancelado');
  s.purchaseOrders[0].items[0].productId='p';s.finObligations[0].payments=[{id:'p1',amount:25}];s.transactions=[{id:'t',kind:'out',date:'2026-12-19',amount:-25,origin:'obrigacao:o:p1'}];assert.equal(costs.allocatedCash(s,'2026-12').targets.find(r=>r.key==='product:p').expense,25);s.purchaseOrders[0].items.push({productId:'other',qty:1});assert.equal(costs.allocatedCash(s,'2026-12').unExpense,25);
 });
 const fulfill=await imp('fulfillment-core'),oper=await imp('views-pedidos-operacao');
 test('Encomendas: prazo real, unidades por etapa, separação parcial e retirada sem movimentar caixa',()=>{
  const s=state();s.products[0].stockControl=false;
  const o=shop.buildShopOrder(s,{lines:[line(4)],buyer:'QA'});s.orders.push(o);const li=o.lineItems[0],today='2026-12-19';
  const initial=structuredClone(s);assert.throws(()=>fulfill.updateProduction(s,o,li,{produced:2,separated:3,due:today}));assert.throws(()=>fulfill.updateProduction(s,o,li,{produced:2,separated:1,due:'2026-02-30'}));assert.deepEqual(s,initial);
  fulfill.updateProduction(s,o,li,{produced:3,separated:1,due:'2026-12-18',started:true});
  let m=fulfill.fulfillmentSummary(fulfill.fulfillmentRows(s,today));assert.equal(m.toProduce,1);assert.equal(m.toSeparate,2);assert.equal(m.available,1);assert.equal(m.late,3);assert.equal(m.openOrders,1);assert.equal(m.total,m.toProduce+m.toSeparate+m.available+m.blocked+m.picked);assert.equal(proc.reorderPlan(s)[0].need,1);
  assert.throws(()=>shop.deliverOrder(s,o,[2],'QA'));shop.deliverOrder(s,o,[1],'QA');assert.throws(()=>fulfill.updateProduction(s,o,li,{produced:3,separated:0,due:today}));assert.equal(shop.pickupAvailable(s,o,li),0);
  fulfill.updateProduction(s,o,li,{produced:4,separated:4,due:today});assert.equal(shop.pickupAvailable(s,o,li),3);shop.deliverOrder(s,o,[3],'QA');m=fulfill.fulfillmentSummary(fulfill.fulfillmentRows(s,today));assert.equal(m.picked,4);assert.equal(m.openOrders,0);assert.equal(m.late,0);assert.deepEqual(s.accounts,initial.accounts);assert.deepEqual(s.transactions,initial.transactions);
 });
 test('Encomendas: registos legados, prazo próximo, separado mas não quitado e histórico',()=>{
  const s=state();s.products[0].stockControl=false;const o=shop.buildShopOrder(s,{lines:[line(4)],buyer:'QA'});s.orders.push(o);const li=o.lineItems[0];li.readyQty=2;li.productionStarted=true;o.installments=[{amount:o.total,status:'Pendente'}];const before=structuredClone(s);
  let r=fulfill.fulfillmentRows(s,'2026-12-19')[0];assert.equal(r.produced,2);assert.equal(r.blocked,2);assert.equal(r.available,0);assert.equal(r.deadline,'Sem prazo');assert.deepEqual(s,before);
  assert.throws(()=>shop.deliverOrder(s,o,[1],'QA'));fulfill.updateProduction(s,o,li,{produced:3,separated:2,due:'2026-12-26'});r=fulfill.fulfillmentRows(s,'2026-12-19')[0];assert.equal(r.deadline,'Até 7 dias');assert.equal(fulfill.fulfillmentSummary([r]).soon,2);assert.equal(o.orderLog.length,1);assert.equal(fulfill.updateProduction(s,o,li,{produced:3,separated:2,due:'2026-12-26'}),false);
  o.installments[0].status='Pago';assert.equal(shop.pickupAvailable(s,o,li),2);assert(oper.renderProduction({state:s}).html.includes('Prazos e gargalos'));assert(oper.renderPickup({state:s}).html.includes('a separar'));o.status='Estornado';assert.equal(fulfill.fulfillmentRows(s).length,0);assert.throws(()=>fulfill.updateProduction(s,o,li,{produced:4,separated:4}));
 });
 const local=await imp('local-commit'),commerce=await imp('views-commerce');
 test('Gravação local: restauração integral e referências preservadas',()=>{
  const s={orders:[{id:'a',items:[{qty:1}]}],cash:100};const order=s.orders[0],line=order.items[0],old=structuredClone(s);
  assert.throws(()=>local.commitLocal(s,()=>false,()=>{line.qty=2;s.orders.unshift({id:'b'});s.cash=50;s.newKey=1;}));assert.deepEqual(s,old);assert.equal(s.orders[0],order);assert.equal(order.items[0],line);
  assert.throws(()=>local.commitLocal(s,()=>true,()=>{s.cash=0;throw Error('falha');}));assert.deepEqual(s,old);
  local.commitLocal(s,()=>true,()=>{s.cash=80;});assert.equal(s.cash,80);assert.equal(local.demoRole({user:{name:'Gabriel Ferrari',role:'Diretoria • Medicina UFMT'}}),'Diretoria / Tesouraria');
 });
 test('Desempenho: centavos, custo histórico, estorno e comprador sem identidade',()=>{
  const s=state();s.orders=[{id:'a',status:'Aprovado',createdAt:'2026-12-19',buyer:'QA',email:'qa@example.test',total:8.99,lineItems:[{productId:'p',qty:1,unit:5,unitCost:2},{productId:'q',qty:1,unit:5}]},{id:'b',status:'Estornado',createdAt:'2026-12-19',buyer:'QA',total:20}];
  const d=commerce.commerceSummary(s,'2026-12');assert.equal(d.total,899);assert.equal(d.products.reduce((n,p)=>n+p.amount,0),899);assert.equal(d.unknown,1);assert.equal(d.customers.length,1);assert.equal(d.orders,1);
 });
 const pubAccount=await imp('public-account');
 test('Sessão do associado: falha de armazenamento é informada',()=>{
  const s=state();s.members=[{id:'m',name:'QA',email:'qa@example.test',phone:'65999999999',status:'Ativo'}];
  const set=localStorage.setItem;try{localStorage.setItem=()=>{throw Error('QuotaExceededError');};assert(pubAccount.tryLogin(s,'qa@example.test','65999999999').error);assert.equal(pubAccount.getSession(),null);}finally{localStorage.setItem=set;}
  assert.equal(pubAccount.tryLogin(s,'qa@example.test','65999999999').member.id,'m');assert.equal(pubAccount.getSession().memberId,'m');pubAccount.logout();
 });
 const service=await imp('shop-service'),serviceView=await imp('views-shop-service'),aging=await imp('views-aging');
 test('Pós-venda: somente unidades retiradas, não duplica atendimento ou reposição e não altera caixa',()=>{
  const s=state(),o=shop.buildShopOrder(s,{lines:[line(2)],buyer:'QA'});s.orders.push(o);shop.commitShopOrder(s,o);shop.deliverOrder(s,o,[1],'QA');const initial=structuredClone(s.accounts);
  assert.throws(()=>service.createService(s,o,{line:0,qty:2,type:'Troca',reason:'QA'}));
  const c=service.createService(s,o,{line:0,qty:1,type:'Devolução',reason:'QA'});assert.equal(service.serviceAvailable(o,0),0);assert.throws(()=>service.createService(s,o,{line:0,qty:1,type:'Troca',reason:'QA'}));
  assert.throws(()=>service.transitionService(s,o,c,'Concluído',{note:'QA',restock:1}));service.transitionService(s,o,c,'Em atendimento',{note:'QA'});
  assert.throws(()=>local.commitLocal(s,()=>false,()=>service.transitionService(s,o,c,'Concluído',{note:'QA',restock:1})));assert.equal(c.status,'Em atendimento');assert.equal(shop.stockOf(s.products[0],'M'),1);
  service.transitionService(s,o,c,'Concluído',{note:'QA',restock:1});assert.equal(shop.stockOf(s.products[0],'M'),2);assert.throws(()=>service.transitionService(s,o,c,'Concluído',{note:'QA',restock:1}));assert.deepEqual(s.accounts,initial);assert.equal(s.transactions.length,0);assert(serviceView.renderShopService({state:s}).html.includes('Pós-venda'));
 });
 test('Inventário: contagem inclui reservas, recusa falta e snapshot antigo; confirma só com motivo',()=>{
  const s=state(),p=s.products[0],o=shop.buildShopOrder(s,{lines:[line(2)]});s.orders.push(o);shop.commitShopOrder(s,o);
  const snap=service.countSnapshot(s,p);assert.deepEqual(snap,[{option:'M',color:'',available:1,reserved:2}]);assert.throws(()=>service.registerCount(s,p,snap,[1],'QA'));assert.throws(()=>service.registerCount(s,p,snap,[4],''));
  service.registerCount(s,p,snap,[4],'QA');assert.equal(shop.stockOf(p,'M'),2);assert.throws(()=>service.registerCount(s,p,snap,[4],'QA'));assert.equal(s.transactions.length,0);
 });
 test('Portaria: busca ambígua por nome/CPF não seleciona ingresso arbitrariamente',()=>{
  const ev=event(),o=order(ev,[item(2)]);ev.orders.push(o);for(const t of o.tickets){t.holder='João Teste';t.cpf='11111111111';}
  assert.equal(evc.doorSearchMatches(ev,'joao').length,2);assert.equal(evc.doorSearchMatches(ev,'111.111.111-11').length,2);assert.equal(evc.doorSearchMatches(ev,o.tickets[0].code).length,1);assert.equal(evc.doorSearchMatches(ev,o.tickets[0].code+'.AAAAAA')[0].badSig,true);
 });
 test('PDV: divergência exige motivo sem fechar turno prematuramente',()=>{
  const s=state(),{next}=pdv.executePdvSale(s,{items:[{kind:'shop',...line(1),unit:100}],pay:'Dinheiro',cashIn:100,expectedTotal:100,buyer:'QA'});
  assert.throws(()=>pdv.closePdvShift(next,'QA',99,0));assert.equal(pdv.shiftSummary(next,'QA').sales.length,1);assert.equal(pdv.closePdvShift(next,'QA',99,0,'Diferença identificada').cashDiff,-1);
 });
 test('Vencimentos por idade: faixas, análise, centavos e data inválida',()=>{
  const d=aging.agingSummary([{kind:'in',amount:1.23,due:'2026-12-18'},{kind:'out',amount:2.34,due:'2026-11-19'},{kind:'in',amount:5,due:'2026-10-19',review:true},{kind:'in',amount:4,due:'2026-02-30'},{kind:'out',amount:9,due:'2026-12-19'}],'2026-12-19');
  assert.equal(d.buckets['1–7'].in,123);assert.equal(d.buckets['8–30'].out,234);assert.equal(d.buckets['61+'].in,500);assert.equal(d.buckets.undated.in,400);assert.equal(d.buckets.today.out,900);
 });
 const report=await imp('report-export');
 test('Exportação CSV: UTF-8, separador brasileiro, valores negativos, aspas, quebra de linha e proteção de fórmula',()=>{
  const result=ui.serializeCsv(['Nome','Valor','Texto'],[['João',-12.34,'a;"b"\nlinha'],['Ana',0,' =1+1']]);assert(result.startsWith('\ufeff'));assert(result.includes('"-12,34"'));assert(result.includes('"a;""b""\nlinha"'));assert(result.includes("' =1+1"));assert(result.endsWith('\r\n'));assert.throws(()=>ui.serializeCsv(['A'],[[1,2]]));
 });
 test('Exportação PDF: arquivo real, paginação, offsets e acentos, QR vetorial',()=>{
  const pdf=report.makePdf('Relatório', [{type:'table',header:['Nome','Valor'],rows:Array.from({length:140},(_,i)=>['João '+i,'R$ 1,00'])},{type:'qr',size:9,runs:[[3,3,3]]}]);
  assert(pdf.startsWith('%PDF-1.4'));assert(+pdf.match(/\/Count (\d+)/)[1]>1);assert.equal(pdf.slice(+pdf.match(/startxref\n(\d+)/)[1],+pdf.match(/startxref\n(\d+)/)[1]+4),'xref');assert(pdf.includes('4a6fe36f'));assert(pdf.includes(' re f'));assert(pdf.endsWith('%%EOF\n'));
 });
 const receipt=await imp('receipt-review'),costViews=await imp('views-finance-costs');
 test('Consolidado CSV: seções de tamanhos diferentes ficam retangulares sem descartar campos',()=>{
  const d=costViews.consolidatedCsvRows('2026-12',[['Entradas','R$ 100,00']],[{name:'Categoria',heads:['Nome','Entrada','Saída','Resultado'],rows:[['Evento',100,0,100]]},{name:'Operação',heads:['Tipo','Nome','Entrada','Saída','Resultado','Margem'],rows:[['Evento','Teste',100,0,100,'100%']]}]);
  assert(d.rows.every(r=>r.length===d.header.length));assert.equal(d.header.length,8);assert(ui.serializeCsv(d.header,d.rows).includes('100%'));assert.throws(()=>costViews.consolidatedCsvRows('2026-12',[],[{name:'A',heads:['a'],rows:[[1,2]]}]));
 });
 test('Comprovante: vincular receita existente não altera o caixa e bloqueia duplicação',()=>{
  const s=state(),date=ui.todayIso(),t=members.postTx(s,{date,desc:'Pix QA',accountId:'acc-1',amount:50,kind:'in'}),balance=s.accounts[0].balance,info={origin:'link:qa1',payer:'Ana',amount:50,desc:'Cobrança',proof:'imagem-qa',category:'Pix'},data={payer:'Ana',ref:'QA-PIX-01',accountId:'acc-1',date,confirmed:true,txId:t.id};
  assert.equal(receipt.receiptCandidates(s,info.origin,50).length,1);
  receipt.confirmReceipt(s,info,data);assert.equal(s.accounts[0].balance,balance);assert.equal(s.transactions.length,1);assert.equal(t.origin,'link:qa1');assert.throws(()=>receipt.confirmReceipt(s,{...info,origin:'link:qa2'},data));assert.equal(receipt.receiptCandidates(s,'link:qa2',50).length,0);
 });
 test('Comprovante: pagador terceiro, crédito ausente, valor, conta e rollback validados',()=>{
  const s=state(),date=ui.todayIso(),info={origin:'link:qa',payer:'Ana',amount:50,desc:'Cobrança',category:'Pix'},data={payer:'Carlos',ref:'QA-PIX-02',accountId:'acc-1',date,confirmed:true};
  assert.throws(()=>receipt.confirmReceipt(s,info,data));assert.throws(()=>receipt.confirmReceipt(s,info,{...data,reason:'irmão',confirmed:false}));
  assert.throws(()=>local.commitLocal(s,()=>false,()=>receipt.confirmReceipt(s,info,{...data,reason:'irmão'})));assert.equal(s.transactions.length,0);assert.equal(s.accounts[0].balance,100);
  receipt.confirmReceipt(s,info,{...data,reason:'irmão'});assert.equal(s.accounts[0].balance,150);assert.equal(s.transactions[0].receiptReview.expectedPayer,'Ana');
  const t=members.postTx(s,{date,desc:'Teste',accountId:'acc-1',amount:50,kind:'in'});
  assert.throws(()=>receipt.confirmReceipt(s,{...info,origin:'link:new'},{...data,reason:'irmão',ref:'QA-NEW'}));
  assert.throws(()=>receipt.confirmReceipt(s,{...info,origin:'link:new',amount:51},{...data,reason:'irmão',ref:'QA-NEW',txId:t.id}));
 });
 const bank=await imp('bank-sim'),reports=await imp('pdv-reports');
 const pdvBase=()=>{const s=state();s.accounts.push({id:'met',name:'Conta Metralha',balance:0,active:true},{id:'outra',name:'Conta reserva',balance:0,active:true});s.storeConfig.receivingAccountId='met';s.members=[{id:'c1',name:'Cobradora A',role:'Tesouraria'},{id:'c2',name:'Cobrador B',role:'Eventos'}];s.pdvOperatorId='c1';s.pagbankTerminals=[{id:'t1',name:'Moderninha',active:true}];return s;};
 const avulso=(v,extra={})=>({items:[],extra:v,customDesc:'Teste',expectedTotal:v,pay:'Pix',buyer:'Comprador QA',...extra});
 test('Banco simulado: só o retorno conferido aprova; valor, conta, prazo e cobrança encerrada ficam retidos',()=>{
  const s=pdvBase(),now=Date.parse('2026-12-20T20:00:00Z');let a=pdv.createPdvCharge(s,avulso(50),now);
  let sim=bank.simulateBankEvent(a.next,{scenario:'correto',chargeId:a.charge.id},now+1000),done=bank.processBankFeed(sim.next,now+1000);
  let c=done.next.pdvCharges[0];assert.equal(c.status,'Aprovado');assert.equal(c.bankTxId,sim.row.id);assert.equal(c.paymentReference,sim.row.id);assert.equal(done.next.accounts.find(x=>x.id==='met').balance,50);assert.equal(done.results[0].outcome,'aprovou');
  assert.equal(bank.processBankFeed(done.next,now+2000).results.length,0);
  const rec=bank.reconcileFromBank(done.next,c.id,now+3000);assert.equal(pdv.pdvReconciliationStatus(rec.next,rec.charge),'Conciliado');assert.equal(rec.next.transactions.length,1);
  for(const [scenario,code] of [['inferior','valor_inferior'],['superior','valor_superior'],['conta','conta']]){
   a=pdv.createPdvCharge(s,avulso(50),now);sim=bank.simulateBankEvent(a.next,{scenario,chargeId:a.charge.id},now+1000);done=bank.processBankFeed(sim.next,now+1000);
   assert.equal(done.next.pdvCharges[0].status,'Aguardando',scenario);assert.equal(done.next.transactions.length,0,scenario);assert.equal(done.results[0].outcome,'retido');
   assert(bank.analyzeBank(done.next,now+1000).rows[0].issues.some(i=>i.code===code),scenario);
  }
  a=pdv.createPdvCharge(s,avulso(50),now);sim=bank.simulateBankEvent(a.next,{scenario:'atrasado',chargeId:a.charge.id},now+1000);done=bank.processBankFeed(sim.next,now+1000);
  assert.equal(pdv.pdvChargeStatus(done.next.pdvCharges[0],now+1000),'Expirado');assert.equal(done.next.transactions.length,0);assert(bank.analyzeBank(done.next,now+1000).rows[0].issues.some(i=>i.code==='atrasado'));
  a=pdv.createPdvCharge(s,avulso(50),now);const cancelled=pdv.resolvePdvCharge(a.next,a.charge.id,'Cancelado',now+500).next;
  assert.throws(()=>bank.simulateBankEvent(cancelled,{scenario:'correto',chargeId:a.charge.id},now+1000));
  sim=bank.simulateBankEvent(cancelled,{scenario:'atrasado',chargeId:a.charge.id},now+1000);done=bank.processBankFeed(sim.next,now+1000);assert.equal(done.next.transactions.length,0);assert(bank.analyzeBank(done.next).rows[0].blocking);
 });
 test('Banco simulado: duplicado bloqueado, terceiro registrado, taxa divergente e recebimento sem cobrança',()=>{
  const s=pdvBase(),now=Date.parse('2026-12-20T20:00:00Z');
  let a=pdv.createPdvCharge(s,avulso(80),now),sim=bank.simulateBankEvent(a.next,{scenario:'terceiro',chargeId:a.charge.id,payer:'Mãe do comprador'},now+1000),done=bank.processBankFeed(sim.next,now+1000);
  assert.equal(done.next.pdvCharges[0].payerName,'Mãe do comprador');assert.equal(done.next.pdvCharges[0].status,'Aprovado');
  assert(bank.analyzeBank(done.next).rows[0].issues.some(i=>i.code==='terceiro'&&i.severity==='info'));
  const dup=bank.simulateBankEvent(done.next,{scenario:'duplicado',chargeId:a.charge.id},now+2000),after=bank.processBankFeed(dup.next,now+2000);
  assert.equal(after.next.transactions.length,1);assert.equal(after.results[0].outcome,'retido');assert(bank.analyzeBank(after.next).rows[0].issues.some(i=>i.code==='duplicado'));
  assert.throws(()=>bank.ingestBankRows(structuredClone(after.next),[structuredClone(dup.row)]),/repetida/);
  const card=pdv.createPdvCharge(s,avulso(100,{pay:'Crédito 1x',terminalId:'t1',rate:4.98}),now);
  const fee=bank.simulateBankEvent(card.next,{scenario:'taxa',chargeId:card.charge.id},now+1000),feeDone=bank.processBankFeed(fee.next,now+1000);
  assert.equal(feeDone.next.pdvCharges[0].status,'Aprovado');assert.equal(fee.row.fee,5.48);assert(bank.analyzeBank(feeDone.next).rows[0].issues.some(i=>i.code==='taxa'));assert.throws(()=>bank.reconcileFromBank(feeDone.next,card.charge.id),/Diferença de taxa/);
  const unknown=bank.processBankFeed(bank.simulateBankEvent(s,{scenario:'sem_cobranca',amount:33.3,payer:'Fulano'},now).next,now);
  assert.equal(unknown.next.transactions.length,0);assert.equal(bank.analyzeBank(unknown.next).totals.unknown,1);
  assert.throws(()=>bank.simulateBankEvent(s,{scenario:'sem_cobranca',amount:0}));
 });
 test('Banco simulado: aprovação manual sem retorno, estorno bancário vinculado e limite do estorno',()=>{
  const s=pdvBase(),now=Date.parse('2026-12-20T20:00:00Z');
  const a=pdv.createPdvCharge(s,avulso(40),now);assert.throws(()=>pdv.resolvePdvCharge(a.next,a.charge.id,'Aprovado',now+1,{requireReason:true}),/motivo/);
  const manual=pdv.resolvePdvCharge(a.next,a.charge.id,'Aprovado',now+1,{requireReason:true,manualReason:'Comprovante mostrado'}).next;
  let an=bank.analyzeBank(manual);assert.equal(an.totals.withoutReceipt,1);assert.equal(manual.pdvCharges[0].approvalSource,'Manual');
  const sim=bank.simulateBankEvent(manual,{scenario:'atrasado',chargeId:a.charge.id},now+2000);const linked=bank.processBankFeed(sim.next,now+2000);
  assert.equal(linked.results[0].outcome,'vinculou');assert.equal(linked.next.transactions.length,1);assert.equal(bank.analyzeBank(linked.next).totals.withoutReceipt,0);
  const b=pdv.createPdvCharge(s,avulso(60),now),paid=bank.processBankFeed(bank.simulateBankEvent(b.next,{scenario:'correto',chargeId:b.charge.id},now+1000).next,now+1000).next;
  const rowId=paid.bankFeed[0].id;assert.throws(()=>bank.simulateBankEvent(paid,{scenario:'estorno',originalId:rowId,amount:61}),/superior/);
  const refund=bank.processBankFeed(bank.simulateBankEvent(paid,{scenario:'estorno',originalId:rowId,amount:20},now+5000).next,now+5000).next;
  const r=bank.analyzeBank(refund).rows[0];assert.equal(r.kind,'estorno');assert.equal(r.original.id,rowId);assert(r.issues.some(i=>i.code==='estorno_sem_sistema'));
  assert.throws(()=>bank.simulateBankEvent(refund,{scenario:'estorno',originalId:rowId,amount:40.01}),/superior/);
  assert.equal(refund.transactions.length,1);assert.equal(refund.accounts.find(x=>x.id==='met').balance,60);
 });
 test('Painel de cobradores e central: totais por cobrador, filtros, pendências, divergências e diferença de fechamento',()=>{
  const s=pdvBase(),now=Date.now();s.events=[event()];
  pdv.openPdvShift(s,{point:'Bar 01',eventId:'ev',openingCash:50},now);
  let a=pdv.createPdvCharge(s,{...avulso(30),requireShift:true},now);let st=bank.processBankFeed(bank.simulateBankEvent(a.next,{scenario:'correto',chargeId:a.charge.id},now+100).next,now+100).next;
  const b=pdv.createPdvCharge(st,{...avulso(20),requireShift:true},now+200);st=pdv.resolvePdvCharge(b.next,b.charge.id,'Recusado',now+300).next;
  const c=pdv.createPdvCharge(st,{...avulso(25),requireShift:true},now+400);st=c.next;
  st.pdvOperatorId='c2';pdv.openPdvShift(st,{point:'Portaria',openingCash:0},now+500);
  const cash=pdv.executePdvSale(st,{items:[],extra:15,customDesc:'Água',expectedTotal:15,pay:'Dinheiro',cashIn:20,buyer:'X',requireShift:true});st=cash.next;
  st=pdv.resolvePdvCharge(st,c.charge.id,'Cancelado',now+600).next;
  pdv.closePdvShift(st,pdv.pdvActor(st),14,0,'Faltou 1 real',0);
  const rep=reports.collectorReport(st,{},now+1000),A=rep.list.find(p=>p.id==='c1'),B=rep.list.find(p=>p.id==='c2');
  assert.equal(A.charged,75);assert.equal(A.chargeCount,3);assert.equal(A.approved,1);assert.equal(A.refused,1);assert.equal(A.cancelled,1);assert.equal(A.received,30);assert.equal(A.byPay.Pix,30);assert.equal(A.shifts,1);assert.deepEqual(A.points,['Bar 01']);assert.equal(A.unreconciled,30);
  assert.equal(B.charged,15);assert.equal(B.byPay.Dinheiro,15);assert.equal(B.closingDiff,-1);assert.equal(B.closings,1);
  assert.equal(reports.collectorReport(st,{eventId:'ev'},now+1000).list.find(p=>p.id==='c2')?.chargeCount||0,0);
  assert.equal(reports.collectorReport(st,{point:'Portaria'},now+1000).totals.charged,15);
  assert.equal(reports.collectorReport(st,{from:'2000-01-01',to:'2000-01-02'},now+1000).totals.chargeCount,0);
  const rows=reports.chargeRows(st,now+1000);assert.equal(reports.chargeTotals(rows).approved,30);assert.equal(reports.filterChargeRows(rows,{q:'comprador qa',status:'Aprovado'}).length,1);assert.equal(reports.filterChargeRows(rows,{status:'Recusado'}).length,1);
  const manual=pdv.createPdvCharge(st,avulso(10),now+2000);st.pdvOperatorId='c2';const mm=pdv.resolvePdvCharge(manual.next,manual.charge.id,'Aprovado',now+2100,{manualReason:'teste'}).next;
  assert(reports.filterChargeRows(reports.chargeRows(mm,now+3000),{status:'Sem retorno bancário'}).length===1);
  const big=structuredClone(mm);for(let i=0;i<400;i++)big.pdvCharges.push({...structuredClone(big.pdvCharges[0]),id:'x'+i,code:'COB-X'+i,requestId:'x'+i,status:'Aguardando',expiresAt:new Date(now-1).toISOString()});
  const t0=Date.now();const many=reports.chargeRows(big,now);assert.equal(reports.chargeTotals(many).expired>=400,true);assert(Date.now()-t0<3000,'Central lenta com centenas de cobranças');
 });
 test('Pix real: chave só no aparelho, BR Code válido e confirmação exige comprovante',()=>{
  assert.throws(()=>sales.setDevicePixKey('abc'));sales.setDevicePixKey('123.456.789-09');
  const acc=sales.resolveReceivingPixAccount({accounts:[{id:'acc-1',name:'Conta',pixKey:'31736574000156',active:true}],storeConfig:{receivingAccountId:'acc-1'}});
  assert.equal(acc.pixKey,'12345678909');assert.equal(acc.device,true);
  const code=sales.buildPixBrCode({pixKey:acc.pixKey,amount:0.1,txid:'COB-ABC'});
  assert(code.includes('0014br.gov.bcb.pix011112345678909'));assert(code.includes('54040.10'));assert.equal(code.slice(-4),sales.crc16Ccitt(code.slice(0,-4)));
  sales.setDevicePixKey('');assert.equal(sales.devicePixKey(),'');
  const st=JSON.parse(JSON.stringify(state()));st.pdvShifts=[];st.pdvOperatorId='';
  const cobr=pdv.pdvActor(st);pdv.openPdvShift(st,{point:'Bar',openingCash:0});
  const {next,charge}=pdv.createPdvCharge(st,{requireShift:true,items:[],extra:0.1,customDesc:'Teste',expectedTotal:0.1,pay:'Pix',buyer:'QA'});
  assert.throws(()=>pdv.resolvePdvCharge(next,charge.id,'Aprovado',Date.now(),{requireReason:true,manualReason:'ok',requireProof:true}),/comprovante/);
  const ok=pdv.resolvePdvCharge(next,charge.id,'Aprovado',Date.now(),{requireReason:true,manualReason:'Pix conferido',requireProof:true,proof:'data:image/png;base64,AAA'});
  assert.equal(ok.charge.proof,'data:image/png;base64,AAA');assert.equal(ok.charge.approvalSource,'Manual');assert.equal(ok.next.transactions.length,next.transactions.length+1);
  const row=reports.chargeRows(ok.next).find(r=>r.charge.id===charge.id);assert.equal(row.divergent,false);assert(cobr.name);
 });
 test('PDV Lojinha: cupom real, uso individual, reserva sem consumir e baixa única',()=>{
  const s=state();s.coupons=[{id:'c',code:'QA10',type:'pct',value:10,active:true,uses:0,maxUses:2,onePerPerson:true,usedBy:[]}];
  const draft={items:[{kind:'shop',...line(1),unit:100}],pay:'Pix',expectedTotal:90,buyer:'QA',phone:'65999999999',couponCode:'QA10'};
  assert.throws(()=>pdv.createPdvCharge(s,{...draft,phone:''}),/WhatsApp/);
  const {next,charge}=pdv.createPdvCharge(s,draft);assert.equal(charge.total,90);assert.equal(next.coupons[0].uses,0);
  const resolved=pdv.resolvePdvCharge(next,charge.id,'Aprovado');assert.equal(resolved.next.orders[0].coupon,'QA10');assert.equal(resolved.next.orders[0].total,90);assert.equal(resolved.next.orders[0].discount,10);assert.equal(resolved.next.coupons[0].uses,1);assert.throws(()=>pdv.createPdvCharge(resolved.next,draft),/usou este cupom/);
 });
 console.log(checks.length+' cenários integrados aprovados.');
 const rest=await imp('restitution-core'),tc=await imp('trips-core');
 const sportState=()=>({sports:[{id:'fut',name:'Futsal',trainings:[1,2,3,4].map(n=>({id:'f'+n,date:'2026-12-0'+n,presentIds:n<4?['a1','a2']:[]}))},{id:'bat',name:'Bateria',trainings:[1,2,3,4].map(n=>({id:'b'+n,date:'2026-12-0'+n,presentIds:['a1']})).concat({id:'bx',date:'2026-12-05',cancelled:true,presentIds:[]},{id:'by',date:'2026-12-06',attendanceRecorded:false,presentIds:[]})}],athletes:[{id:'a1',name:'João Antônio',cpf:'529.982.247-25',email:'joao@x.test',teamIds:['fut','bat']},{id:'a2',name:'Maria Souza',email:'MARIA@x.test',teamIds:['fut']}],reimbursements:[]});
 const trip=(extra={})=>({id:'tp',name:'Intermed',startDate:'2026-12-18',restitutionConfig:{enabled:true,...extra},packages:[{id:'conv',name:'Convidado',tier:'Convidado/Egresso',lote:'1º lote',price:500},{id:'ar',name:'Atleta',tier:'Atleta/Ritmista',lote:'1º lote',price:400},{id:'poli',name:'Poli',tier:'Poliatleta',lote:'1º lote',price:300},{id:'barato',name:'Poli 2',tier:'Poliatleta',lote:'2º lote',price:100}],registrations:[]});
 const reg=(o={})=>({id:'r1',name:'joao antonio',packageId:'conv',amount:500,status:'Pendente',payments:[],...o});
 test('Restituição: pareamento por vínculo, CPF, e-mail e nome com acento; dúvida não vincula',()=>{
  const s=sportState(),m=o=>rest.matchAthleteToRegistration(s,o);
  assert.equal(m({cpf:'52998224725',name:'Outro'}).matchType,'cpf');assert.equal(m({email:'maria@X.test'}).athlete.id,'a2');
  assert.equal(m({name:'  joao   ANTONIO '}).athlete.id,'a1');assert.equal(m({athleteId:'a2',cpf:'52998224725'}).matchType,'manual');
  assert.equal(m({name:'João Antônio',cpf:'11144477735'}).athlete,null);
  s.athletes.push({id:'a3',name:'Maria Souza',teamIds:['fut']});assert.equal(m({name:'maria souza'}).ambiguous,true);assert.equal(m({name:'Ninguém'}).matchType,'none');
 });
 test('Restituição: um cadastro por modalidade soma como a mesma pessoa; homônimos não',()=>{
  const s=sportState();s.athletes=[{id:'a1',name:'João Antônio',turma:'T79',teamIds:['fut']},{id:'a9',name:'joao antonio',teamIds:['bat']}];s.sports[1].trainings.forEach(t=>{if(t.presentIds.length)t.presentIds=['a9'];});
  const m=rest.matchAthleteToRegistration(s,{name:'João Antônio'});assert.equal(m.ambiguous,false);assert.equal(m.records.length,2);
  assert.equal(rest.calcAthleteEligibility(s,'a1',{...rest.DEFAULT_CONFIG,tripDate:'2026-12-18'},'2026-12-22').earnedTier,'Poliatleta');
  s.athletes[1].turma='T82';assert.equal(rest.matchAthleteToRegistration(s,{name:'João Antônio'}).ambiguous,true);assert.equal(rest.calcAthleteEligibility(s,'a1',{...rest.DEFAULT_CONFIG,tripDate:'2026-12-18'},'2026-12-22').earnedTier,'Atleta/Ritmista');
 });
 test('Restituição: elegibilidade por percentual e por contagem',()=>{
  const s=sportState(),el=(id,c)=>rest.calcAthleteEligibility(s,id,{...rest.DEFAULT_CONFIG,tripDate:'2026-12-18',...c},'2026-12-22');
  assert.equal(el('a1').earnedTier,'Poliatleta');assert.equal(el('a2').earnedTier,'Atleta/Ritmista');assert.equal(el('a2').teamsSummary[0].pct,75);
  assert.equal(el('a2',{minPct:80}).earnedTier,'Nenhum');assert.equal(el('a2',{freqMode:'count',minCount:3}).earnedTier,'Atleta/Ritmista');
  assert.equal(el('a1',{freqMode:'count',minCount:4}).qualifiedTeamsCount,1);assert.equal(el('a1',{teamIds:['fut']}).earnedTier,'Atleta/Ritmista');
  assert.equal(el('a1').teamsSummary.find(t=>t.teamId==='bat').total,4);
 });
 test('Restituição: diferença entre pacotes do mesmo lote, valor fixo e exceção manual',()=>{
  const s=sportState(),c=(t,r)=>rest.calcRegistrationRestitution(s,t,r,'2026-12-22');
  assert.equal(c(trip(),reg()).amount,200);assert.equal(c(trip(),reg({name:'Maria Souza'})).amount,100);
  assert.equal(c(trip({calcMode:'fixed',fixedAmounts:{Poliatleta:150,'Atleta/Ritmista':60}}),reg()).amount,150);
  assert.equal(c(trip(),reg({packageId:'poli',amount:300})).status,'Sem direito');
  assert.equal(c(trip(),reg({name:'Zé'})).status,'Sem vínculo');assert.equal(c(trip({enabled:false}),reg()).amount,200);assert.equal(c(trip({enabled:false}),reg()).status,'Sem direito');
  assert.equal(c(trip(),reg({name:'Zé',restitution:{overrideAmount:80,overrideReason:'lesão'}})).amount,80);
  assert.equal(c(trip(),reg({restitution:{overrideAmount:9999}})).amount,500);
  const dup=trip();dup.registrations=[reg(),reg({id:'r2'})];assert.equal(c(dup,dup.registrations[0]).status,'Pendente');assert.throws(()=>rest.applyRestitution(s,dup,dup.registrations[0],{today:'2026-12-22'}));
 });
 test('Restituição: abatimento reduz o saldo, estorno gera um único reembolso e reversão é segura',()=>{
  const s=sportState(),t=trip(),due=reg({payments:[{amount:400}]});
  const calc=rest.applyRestitution(s,t,due,{by:'QA',today:'2026-12-22'});
  assert.equal(calc.abatimentoAmount,100);assert.equal(calc.estornoAmount,100);assert.equal(tc.regDue(due),0);assert.equal(tc.regStatus(due),'Quitado');assert.equal(due.status,'Confirmada');
  assert.equal(s.reimbursements.length,1);assert.equal(s.reimbursements[0].amount,100);assert.equal(s.reimbursements[0].origin,'trip-restitution:tp:r1');
  assert.throws(()=>rest.applyRestitution(s,t,due));assert.equal(s.reimbursements.length,1);
  delete due.restitution;assert.throws(()=>rest.applyRestitution(s,t,{...due,payments:[{amount:500}]},{today:'2026-12-22'}));assert.equal(s.reimbursements.length,1);
  const s2=sportState(),open=reg();rest.applyRestitution(s2,t,open,{today:'2026-12-22'});assert.equal(tc.regDue(open),300);assert.equal(s2.reimbursements.length,0);rest.revertRestitution(s2,t,open);assert.equal(tc.regDue(open),500);
  const s3=sportState(),full=reg({payments:[{amount:500}],status:'Confirmada'});rest.applyRestitution(s3,t,full,{today:'2026-12-22'});rest.revertRestitution(s3,t,full);assert.equal(s3.reimbursements[0].status,'Cancelado');rest.applyRestitution(s3,t,full,{today:'2026-12-22'});assert.equal(s3.reimbursements.filter(x=>x.status==='Pendente').length,1);
  s3.reimbursements[0].status='Pago';assert.throws(()=>rest.revertRestitution(s3,t,full));
 });
}finally{rmSync(dir,{recursive:true,force:true});}
