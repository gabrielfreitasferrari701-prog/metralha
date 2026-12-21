// Isolated browser QA server. Run with node qa-local.cjs, then open http://127.0.0.1:8766/qa.html.
// Never deploy this server or fixture. It uses no Supabase credentials, no real transactions.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const project=__dirname;
const source=fs.readFileSync(path.join(project,'js/supabase.js'),'utf8');
const exportedNames=[...source.matchAll(/^export (?:async )?(?:const|function) (\w+)/gm)].map(m=>m[1]);
const stub=exportedNames.map(n=>n==='supabase'?`export const supabase={auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signInWithPassword:async()=>({error:Error('Teste sem rede')}),signOut:async()=>({error:null}),signUp:async()=>({error:Error('Teste sem rede')})}};`: /^[A-Z_]+$/.test(n)?`export const ${n}='';`:n==='hydrateIncomingProofs'?`export const ${n}=()=>0;`:`export const ${n}=async()=>({data:${n==='fetchCloudWorkspace'?'null':'[]'},error:null,ok:false,configured:false});`).join('\n');
const instrument=`<script>
window.qaListeners=new WeakMap();
const originalAdd=EventTarget.prototype.addEventListener;
EventTarget.prototype.addEventListener=function(type,listener,opts){if(listener){let a=qaListeners.get(this)||new Set();a.add(type);qaListeners.set(this,a);}return originalAdd.call(this,type,listener,opts)};
window.qaErrors=[];window.addEventListener('error',e=>{if(e.message)qaErrors.push(e.message)});window.addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));
const originalConsoleError=console.error;console.error=(...args)=>{qaErrors.push(args.map(String).join(' '));originalConsoleError(...args)};
window.open=(...args)=>{window.qaExternal.push(String(args[0]||''));return null;};window.qaExternal=[];window.alert=msg=>window.qaExternal.push('alert:'+msg);window.confirm=()=>false;
window.qaBlobs=new Map();const create=URL.createObjectURL.bind(URL);URL.createObjectURL=blob=>{const url=create(blob);qaBlobs.set(url,blob);return url};
window.qaDownloads=[];window.qaFailSave=false;const setItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(qaFailSave&&k==='metralha_gestao_v4')throw Error('QA: falha de armazenamento');return setItem.call(this,k,v)};const oldAnchorClick=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download){qaDownloads.push({name:this.download,url:this.href});return;}if(this.href&&!this.href.startsWith(location.origin)){qaExternal.push(this.href);return;}return oldAnchorClick.call(this)};
sessionStorage.setItem('metralha_director_ok','1');
</script>`;
const pages={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://127.0.0.1:8766');let file=u.pathname==='/'?'index.html':u.pathname.replace(/^\//,'');if(file==='admin')file='admin.html';
 if(file==='qa.html'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><meta charset="utf-8"><title>QA local Metralha</title><button id="run">Executar varredura de controles</button><pre id="result">Teste local sem rede.</pre><iframe id="app" style="width:100%;height:400px;border:1px solid #ddd"></iframe><script type="module" src="/qa-browser.mjs"></script>');return;}
 if(file==='js/supabase.js'){res.setHeader('Content-Type',pages['.js']);res.end(stub);return;}
 if(!/^(?:js\/[a-z0-9-]+\.js|admin\.html|index\.html|[^/]+\.(?:css|webmanifest)|qa-browser\.mjs)$/i.test(file)){res.writeHead(404);res.end();return;}
 try{let data=fs.readFileSync(path.join(project,file),'utf8');if(file==='admin.html'||file==='index.html')data=data.replace('<head>','<head>'+instrument);
  if(file==='js/app.js')data+='\nwindow.qaApi={state,render,navigate,persist,closeModal};\n';
  res.setHeader('Content-Type',pages[path.extname(file)]||'text/plain');res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy',"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; form-action 'self'; frame-src 'self' data: blob:; object-src 'none'");
  res.end(data);
 }catch(e){res.writeHead(404);res.end('Arquivo indisponível');}
});
server.listen(8766,'127.0.0.1',()=>console.log('QA isolado: http://127.0.0.1:8766/qa.html'));
