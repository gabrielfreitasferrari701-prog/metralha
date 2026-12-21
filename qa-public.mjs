// Only for the isolated QA fixture; no real network, data or payments.
const out=document.querySelector('#result'),frame=document.querySelector('#app'),pause=ms=>new Promise(r=>setTimeout(r,ms));
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
document.querySelector('#run').onclick=async()=>{
 const width=+document.querySelector('#width').value;frame.style.width=width+'px';
 localStorage.clear();sessionStorage.clear();frame.src='/index.html';
 for(let i=0;i<100&&!frame.contentWindow?.qaPublic;i++)await pause(50);
 const w=frame.contentWindow,d=w.document,api=w.qaPublic;
 if(!api){out.textContent='Falha ao iniciar site público';return;}
 const base=structuredClone(api.state),report={public:true,width,screens:0,controls:0,actions:0,nested:0,errors:[],scenarios:[]};
 const visible=e=>!!(e.getClientRects().length&&!e.closest('[hidden],.hidden'));
 const desc=e=>[e.id,[...e.attributes].filter(a=>a.name.startsWith('data-')).map(a=>a.name+'='+a.value).join('|'),e.textContent.trim().replace(/\s+/g,' ').slice(0,80)].join(':');
 const buttons=(root=d)=>[...root.querySelectorAll('button')].filter(e=>visible(e)&&!e.disabled&&(!e.closest('form')||e.type==='button'));
 const reset=tab=>{api.resetFixture(base);api.setTab(tab)};
 const modal=()=>d.querySelector('#sfModalRoot:not(.hidden),#sfCartBackdrop:not(.hidden)');
 const click=async e=>{check(e,'Controle ausente');e.click();await pause(10)};
 const scenario=async(name,fn)=>{try{await fn();report.scenarios.push({name,ok:true})}catch(e){report.scenarios.push({name,ok:false,error:e.message})}finally{w.qaFailSave=false}};
 for(const tab of ['inicio','loja','associado','eventos','viagens','modalidades','links','atletica']){
   reset(tab);await pause(10);report.screens++;
   const all=buttons().filter(e=>!modal()?.contains(e)),keys=all.map(desc);report.controls+=all.length;
   for(const key of keys){
     reset(tab);const b=buttons().find(e=>desc(e)===key);if(!b)continue;
     try{let n=w.qaErrors.length;await click(b);report.actions++;
     if(w.qaErrors.length>n)report.errors.push(tab+' '+key+' '+w.qaErrors.slice(n).join('; '));
     const area=modal();if(!area)continue;
     for(const subkey of buttons(area).map(desc)){reset(tab);const b2=buttons().find(e=>desc(e)===key);if(!b2)continue;await click(b2);const sub=buttons(modal()||d).find(e=>desc(e)===subkey);if(!sub)continue;n=w.qaErrors.length;await click(sub);report.nested++;if(w.qaErrors.length>n)report.errors.push(tab+' '+subkey+' '+w.qaErrors.slice(n).join('; '))}
     }catch(e){report.errors.push(tab+' '+key+' '+e.message)}
   }
   out.textContent=JSON.stringify(report,null,2);
 }
 for(const fail of [false,true])await scenario('Loja: checkout cartão simulado '+(fail?'com falha de gravação':'com sucesso'),async()=>{
   reset('loja');api.state.storeConfig.acceptCard=true;api.state.storeConfig.isOnline=true;
   const before=api.state.orders.length;
   const prod=d.querySelector('[data-open-prod]:not([disabled])');check(prod,'Produto disponível ausente');await click(prod);
   const f=d.querySelector('#addProdCartForm');check(f,'Produto não abriu');f.requestSubmit();await pause(30);check(api.cart().length===1,'Carrinho não recebeu produto');
   await click(d.querySelector('#openCheckoutBtn'));const form=d.querySelector('#sfCheckoutForm');check(form,'checkout não abriu');
   await click(d.querySelector('#sfNextPay'));check(d.querySelector('#sfCheckoutPayment').hidden,'Aceitou dados vazios');
   form.elements.buyer.value='Pessoa QA';form.elements.whatsapp.value='65999999999';form.elements.email.value='qa@example.test';
   await click(d.querySelector('#sfNextPay'));check(!d.querySelector('#sfCheckoutPayment').hidden,'Não avançou');
   const card=form.querySelector('[name=payment][value="Cartão de crédito"]');check(card,'Cartão indisponível');card.click();w.qaFailSave=fail;form.requestSubmit();await pause(60);
   check(api.state.orders.length===before+(fail?0:1),'Quantidade de pedidos incorreta');
   check(api.cart().length===(fail?1:0),'Carrinho em estado incorreto');
   if(!fail)check(JSON.parse(localStorage.getItem('metralha_gestao_v4')).orders.length===before+1,'Pedido não persistiu');
   else check(!!d.querySelector('#sfCheckoutError')?.textContent,'Não avisou erro');
 });
 await scenario('Consulta de formulário inexistente',async()=>{reset('inicio');api.openPublicForm('qa-inexistente');check(d.querySelector('#sfToastRoot').textContent.includes('não encontrado'),'Sem aviso')});
 out.textContent='CONCLUÍDO\n'+JSON.stringify(report,null,2);
 await fetch('/qa-result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report)});
};
