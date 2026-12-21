// Isolated browser QA server. Run with node qa-local.cjs, then open http://127.0.0.1:8766/qa.html.
// Never deploy this server or fixture. It uses no Supabase credentials, no real transactions.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const project=__dirname;
const source=fs.readFileSync(path.join(project,'js/supabase.js'),'utf8');
const exportedNames=[...source.matchAll(/^export (?:async )?(?:const|function) (\w+)/gm)].map(m=>m[1]);
const stub=exportedNames.map(n=>n==='supabase'?`export const supabase={auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signInWithPassword:async()=>({error:Error('Teste sem rede')}),signOut:async()=>({error:null}),signUp:async()=>({error:Error('Teste sem rede')})}};`: /^[A-Z_]+$/.test(n)?`export const ${n}='';`:n==='hydrateIncomingProofs'?`export const ${n}=()=>0;`:`export const ${n}=async()=>({data:${n==='fetchCloudWorkspace'?'null':'[]'},error:null,ok:false,configured:false});`).join('\n');
const instrument=`<script>
window.qaListeners=new WeakMap();window.qaModuleResets=[];
const originalAdd=EventTarget.prototype.addEventListener;
EventTarget.prototype.addEventListener=function(type,listener,opts){if(listener){let a=qaListeners.get(this)||new Set();a.add(type);qaListeners.set(this,a);}return originalAdd.call(this,type,listener,opts)};
window.qaErrors=[];window.addEventListener('error',e=>{if(e.message)qaErrors.push(e.message)});window.addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));
const originalConsoleError=console.error;console.error=(...args)=>{qaErrors.push(args.map(String).join(' '));originalConsoleError(...args)};
window.open=(...args)=>{window.qaExternal.push(String(args[0]||''));return null;};window.qaExternal=[];window.alert=msg=>window.qaExternal.push('alert:'+msg);window.confirm=()=>false;
window.qaBlobs=new Map();const create=URL.createObjectURL.bind(URL);URL.createObjectURL=blob=>{const url=create(blob);qaBlobs.set(url,blob);return url};
window.qaDownloads=[];window.qaFailSave=false;window.qaWrites=0;const setItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='metralha_gestao_v4'){if(qaFailSave)throw Error('QA: falha de armazenamento');qaWrites++;}return setItem.call(this,k,v)};const oldAnchorClick=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download){qaDownloads.push({name:this.download,url:this.href});return;}if(this.href&&!this.href.startsWith(location.origin)){qaExternal.push(this.href);return;}return oldAnchorClick.call(this)};
sessionStorage.setItem('metralha_director_ok','1');
</script>`;
const pages={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://127.0.0.1:8766');
 if(u.pathname==='/qa-result'&&req.method==='POST'){let raw='';req.on('data',chunk=>{raw+=chunk;if(raw.length>2e6)req.destroy()});req.on('end',()=>{try{const data=JSON.parse(raw);fs.writeFileSync(path.join(project,'qa-results-'+(data.public?'public-'+data.width:data.scope==='lojinha'?'lojinha-'+data.width:data.width<768?'mobile':'desktop')+'.json'),JSON.stringify(data,null,2));res.end('OK');}catch{res.writeHead(400);res.end();}});return;}let file=u.pathname==='/'?'index.html':u.pathname.replace(/^\//,'');if(file==='admin')file='admin.html';
 if(file==='qa-public.html'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><meta charset="utf-8"><title>QA público Metralha</title><button id="run">Testar site público</button><select id="width"><option value="1280">PC</option><option value="375">Celular</option></select><pre id="result">Teste isolado</pre><iframe id="app" style="height:500px;width:100%"></iframe><script type="module" src="/qa-public.mjs"></script>');return;}
 if(file==='qa.html'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><meta charset="utf-8"><title>QA local Metralha</title><button id="run">Executar varredura de controles</button> <select id="width"><option value="360">Celular 360px</option><option value="375">Celular 375px</option><option value="390">Celular 390px</option><option value="1280" selected>PC 1280px</option><option value="1366">PC 1366px</option><option value="1440">PC 1440px</option></select> <label><input type="checkbox" id="all" checked/>Todos os controles de cada tela e ações internas</label> <label><input type="checkbox" id="onlyForms"/>Somente cenários de formulário</label><pre id="result">Teste local sem rede.</pre><iframe id="app" style="width:100%;height:400px;border:1px solid #ddd"></iframe><script type="module" src="/qa-'+(u.searchParams.get('scope')==='lojinha'?'lojinha':'browser')+'.mjs"></script>');return;}
 if(file==='js/supabase.js'){res.setHeader('Content-Type',pages['.js']);res.end(stub);return;}
 if(!/^(?:js\/[a-z0-9-]+\.js|admin\.html|index\.html|[^/]+\.(?:css|webmanifest)|qa-(?:browser|public|lojinha)\.mjs)$/i.test(file)){res.writeHead(404);res.end();return;}
 try{let data=fs.readFileSync(path.join(project,file),'utf8');if(file==='admin.html'||file==='index.html')data=data.replace('<head>','<head>'+instrument);
  // Reset only view-local filter and draft variables, in the isolated fixture.
  const resets={
    'views-aging':'kind,group,query,page','views-commerce':'month,query,mode,page','views-diretoria':'sportTeam,deptFilter',
    'views-esportes':'teamTab,athleteFilter,athleteSearch,reportFrom,reportTo,activeTeamId','views-estoque':'mode,query,filter,supplierFilter,planSupplier,planQuery,purchaseFilter',
    'views-eventos':'listFilter,orderFilter,orderSearch,doorSearch,doorFilter,doorMode,doorAutoConfirm,pdvCart,pdvStep,pdvBuyer,pdvDone,extDone,extDraft,extProof',
    'views-finance-costs':'month,type,query,onlyPending,selected,costPage,showTargets','views-financeiro':'f,chosenTx,repMonths,rbFilter,rcvFilter,rcvQuery,routineDays,routineFilter,reconFilter,reconQuery,obligationFilters,planningMonth,departmentMonth,departmentQuery,departmentFilter,transparencyMonth,transparencySource,partFilter,partQuery,cashDays,cashScenario,goalsMonth',
    'views-gestao':'docFolder,docQuery,docView','views-inicio':'pollChoice,urnaShowResult,dashPriority,dashCategory,dashOwner,dashPeriod,dashShowAll,agDay,agDept,agCursor,agView,agCats,agTrainings',
    'views-institucional':'year,q','views-lojinha':'prodFilter,prodSearch,ordFilter,ordSearch,ordStage,ordChannel',
    'views-management':'month,moduleFilter,priority,showRules,inboxFilter,automationPriority','views-membros':'q,filter,sortBy,reqFilter','views-operacao':'memberSegment,memberClass,memberQuery,tripOpsFilter',
    'views-pdv':'historyDate,historyPay,historySearch,evSelectedId,evChannel,evCart,evDraft,evProof,evDone,shopSearch,shopSocio,shopCart,shopDraft,shopDone,pbChargeDraft,pbChargeResult,pbCatalogTab,pbCart,uPdv',
    'views-pdv-central':'filters,collectorOpen,chargeLimit,historyLimit,bankFilter,bankLimit,bankDraft',
    'views-pedidos-operacao':'query,filter,productionQuery,productionFilter','views-shop-service':'filter,query,page',
    'views-site':'histCat,histWho,histQ,histDays,histN,draftMode,msMode,msBp,msGid,msView,msDevice',
    'views-viagens':'listFilter,regFilter,regSearch,regSel,busSel,busMode,checkDir,checkSearch'
  };
  const key=path.basename(file,'.js'),vars=resets[key]?.split(',');
  if(file.startsWith('js/views-')&&vars)data+='\nif(window.qaModuleResets){const __qaBase=structuredClone(['+vars.join(',')+']);window.qaModuleResets.push(()=>{['+vars.join(',')+']=structuredClone(__qaBase)});}\n';
  if(file==='js/storefront.js')data+='\nwindow.qaPublic={state,setTab,render,openProductModal,openCartDrawer,closeModal,cart:()=>cart,resetFixture(next){closeModal();document.getElementById(\'sfCartBackdrop\').classList.add(\'hidden\');for(const k of Object.keys(state))delete state[k];Object.assign(state,structuredClone(next));cart=[];saveCart();saveState(state);},openPublicForm,openValidation};\n';
  if(file==='js/app.js')data+='\nwindow.qaApi={state,render,navigate,persist,closeModal,checkpointSaved,resetFixture(next){closeModal();for(const r of window.qaModuleResets)r();for(const k of Object.keys(state))delete state[k];Object.assign(state,structuredClone(next));saveState(state);auditBaseline(state);checkpointSaved();}};\n';
  res.setHeader('Content-Type',pages[path.extname(file)]||'text/plain');res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy',"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; form-action 'self'; frame-src 'self' data: blob:; object-src 'none'");
  res.end(data);
 }catch(e){res.writeHead(404);res.end('Arquivo indisponível');}
});
server.listen(Number(process.env.QA_PORT)||8766,'127.0.0.1',()=>console.log('QA isolado: http://127.0.0.1:'+ (process.env.QA_PORT||8766) +'/qa.html'));
