import assert from 'node:assert/strict';
import {readFileSync,cpSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const dir=mkdtempSync(join(tmpdir(),'metralha-qa-'));
try{
 cpSync(new URL('./js/',import.meta.url),join(dir,'js'),{recursive:true});
 writeFileSync(join(dir,'package.json'),'{"type":"module"}');
 const imp=n=>import(pathToFileURL(join(dir,'js',n)).href);
 const {migrateState}=await imp('store.js');
 const {DEFAULT_STATE}=await import('./test-demo-state.mjs');
 const {scopeFor,monthlyMetrics,currentAlerts,makeAlertTask,integrityChecks,alertInbox,triageAlert,approvalQueue,automationPreview,runTaskAutomation,automationSelection}=await imp('management-core.js');
 const {renderManagement}=await imp('views-management.js');
 let role='';globalThis.sessionStorage={getItem:()=>role};
 const state=migrateState(structuredClone(DEFAULT_STATE));
 const scope=scopeFor(state);
 const dec=monthlyMetrics(scope,'2026-12');
 assert.equal(dec.shopOrders,3);assert.equal(dec.shopSales,430);
 assert.equal(dec.income,4525);assert.equal(dec.expense,2095);
 const sample={...scope,transactions:[{date:'2026-12-12',kind:'transfer',amount:123},{date:'2026-12-31',kind:'in',amount:10},{date:'31/12/2026',kind:'out',amount:-5},{date:'31/02/2026',kind:'in',amount:999}]};
 assert.equal(monthlyMetrics(sample,'2026-12').income,10);assert.equal(monthlyMetrics(sample,'2026-12').expense,5);assert.equal(monthlyMetrics(sample,'2026-03').income,0);
 const alerts=currentAlerts(scope,{},'2026-12-19');const pay=alerts.find(a=>a.rule==='shop-pay');assert.equal(pay.count,1);
 assert(!currentAlerts(scope,{'shop-pay':false},'2026-12-19').some(a=>a.rule==='shop-pay'));
 const task=makeAlertTask(state,pay,'2026-12-19');assert(task);assert.equal(task.status,'A fazer');assert.equal(makeAlertTask(state,pay),null);assert(!makeAlertTask(state,{rule:'task-late',count:1}));
 task.status='Concluída';assert(makeAlertTask(state,pay,'2026-12-19'));
 const duplicate={...scope,orders:[{id:'x'},{id:'x'}]};assert.equal(integrityChecks(duplicate)[0].count,1);
 role='Produtos';const restricted=scopeFor(state);assert(!restricted.allowed.has('financeiro'));assert(!restricted.allowed.has('eventos'));assert.equal(restricted.transactions.length,0);assert.equal(restricted.events.length,0);
 role='Tesouraria';assert(scopeFor(state).allowed.has('gerencia'));assert(!scopeFor(state).allowed.has('institucional'));
 role='';const fresh=migrateState(structuredClone(DEFAULT_STATE)),today='2026-12-19',a=currentAlerts(scopeFor(fresh),{},today).find(x=>x.rule==='shop-pay');assert(a);assert(triageAlert(fresh,a.key,'snooze',today));assert.equal(alertInbox(fresh,[a],today)[0].triage,'Adiado');assert(!automationPreview(fresh,'all',today).some(x=>x.key===a.key));assert.equal(alertInbox(fresh,[a],'2026-12-20')[0].triage,'Novo');assert.equal(alertInbox(fresh,[{...a,count:a.count+1}],today)[0].triage,'Novo');assert(triageAlert(fresh,a.key,'reset',today));assert(approvalQueue(fresh).some(q=>q.route==='lojinha'));role='Produtos';assert(!approvalQueue(fresh).some(q=>q.route==='financeiro'));assert(!triageAlert(fresh,'unknown','read',today));role='';const candidates=automationPreview(fresh,'all',today),selection=automationSelection(candidates),tx=structuredClone(fresh.transactions),accounts=structuredClone(fresh.accounts);assert(selection.length);const run=runTaskAutomation(fresh,selection,'all',today);assert.equal(run.count,selection.length);assert.equal(runTaskAutomation(fresh,selection,'all',today),null);assert.deepEqual(fresh.transactions,tx);assert.deepEqual(fresh.accounts,accounts);assert.equal(fresh.managementRuns.length,1);
 role='';for(const subtab of ['indicadores','alertas','aprovacoes','automacoes','revisao']){const view=renderManagement({state,subtab});assert(view.html.includes('Central de gestão'));assert(!view.html.includes('NaN'));assert.equal(typeof view.bind,'function');}
 console.log('OK: cálculos, transferências, datas, escopo por cargo, alertas, deduplicação, verificações triagem, aprovações, execução deduplicada e cinco telas.');
}finally{rmSync(dir,{recursive:true,force:true});}
