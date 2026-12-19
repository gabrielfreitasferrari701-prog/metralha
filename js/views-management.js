import {esc,fmtBRL} from './store.js';
import {todayIso,fmtDate,downloadCsvRows,printDocument} from './ui.js';
import {memberStatus} from './members-core.js';
import {scopeFor,monthlyMetrics,currentAlerts,makeAlertTask,integrityChecks,RULES} from './management-core.js';

const tabs=[['indicadores','Indicadores'],['alertas','Alertas e tarefas'],['revisao','Conferência de dados']];
const labels={lojinha:'Lojinha',eventos:'Eventos',viagens:'Viagens',membros:'Membros',financeiro:'Financeiro',institucional:'Institucional',agenda:'Agenda',esportes:'Esportes'};
const monthLabel=m=>{const [y,n]=m.split('-');return n+'/'+y;};
const backMonth=(m,n)=>{const [y,v]=m.split('-').map(Number);return todayIso(new Date(y,v-1-n,15)).slice(0,7);};
const card=(title,body,actions='')=>`<section class="card" style="margin-bottom:16px"><div class="card-header"><div class="card-title">${esc(title)}</div>${actions}</div>${body}</section>`;
const button=(label,attrs='',primary=false)=>`<button class="btn btn-${primary?'primary':'secondary'} btn-sm" ${attrs}>${esc(label)}</button>`;
const chip=(v,tone='neutral')=>`<span class="badge badge-${tone}">${esc(v)}</span>`;
const kpi=(label,v,sub='')=>`<div class="card"><div class="text-dim">${esc(label)}</div><strong style="display:block;font-size:25px;margin:8px 0;font-variant-numeric:tabular-nums">${esc(v)}</strong><div class="text-dim">${esc(sub)}</div></div>`;
const row=(title,sub,actions)=>`<div class="ops-row"><div><strong>${esc(title)}</strong><div class="text-dim" style="margin-top:4px">${esc(sub)}</div></div><div class="pill-btns">${actions}</div></div>`;
let month=todayIso().slice(0,7),moduleFilter='',priority='',showRules=false;

export function renderManagement(ctx){
 const {state,navigate,persist,rerender,toast,openModal,closeModal}=ctx;
 const scope=scopeFor(state),tab=tabs.some(t=>t[0]===ctx.subtab)?ctx.subtab:'indicadores',settings=state.managementRules||{};
 const alerts=currentAlerts(scope,settings),checks=integrityChecks(scope),cur=monthlyMetrics(scope,month),prev=monthlyMetrics(scope,backMonth(month,1));
 const canTask=scope.allowed.has('agenda');
 const defs=[
 ['lojinha','shopOrders','Pedidos aprovados da loja',false,'Por data do pedido'],
 ['lojinha','shopSales','Valor de pedidos aprovados',true,'Bruto da loja • não é saldo'],
 ['eventos','eventOrders','Pedidos aprovados de evento',false,'Por data do pedido'],
 ['eventos','eventTickets','Ingressos em pedidos aprovados',false,'Inclui cortesias'],
 ['eventos','eventSales','Valor de pedidos de evento',true,'Bruto contratado • não é recebimento'],
 ['viagens','tripRegs','Inscrições de viagem',false,'Sem canceladas e lista de espera, por data de inscrição'],
 ['viagens','tripPayments','Pagamentos de viagens',true,'Por data do pagamento registrado'],
 ['financeiro','income','Receitas lançadas',true,'Extrato, sem transferências internas'],
 ['financeiro','expense','Despesas lançadas',true,'Extrato, sem transferências internas']
 ].filter(d=>scope.allowed.has(d[0]));
 const val=(v,m)=>m?fmtBRL(v):String(v);
 const snapshot=[
 ...(scope.allowed.has('membros')?[['Sócios ativos',scope.members.filter(m=>memberStatus(m)==='Ativo').length,'membros','lista']]:[]),
 ...(scope.allowed.has('agenda')?[['Tarefas abertas',scope.tasks.filter(t=>t.status!=='Concluída').length,'agenda','tarefas']]:[]),
 ...(scope.allowed.has('esportes')?[['Atletas cadastrados',scope.athletes.length,'esportes','atletas']]:[]),
 ...(scope.allowed.has('institucional')?[['Contratos vigentes',(scope.institution.contracts||[]).filter(c=>c.status==='Vigente').length,'institucional','patrocinadores']]:[])
 ];
 const go=(route,sub,ref)=>{if(!scope.allowed.has(route))return;if(ref&&route==='eventos')state.activeEventId=ref;if(ref&&route==='viagens')state.activeTripId=ref;navigate(route,sub);};
 let html='';
 if(tab==='indicadores'){
  const cards=defs.map(([r,k,l,m,h])=>kpi(l,val(cur[k],m),h+' • Mês anterior: '+val(prev[k],m))).join('');
  const series=Array.from({length:6},(_,i)=>{const key=backMonth(month,5-i);return {key,...monthlyMetrics(scope,key)};});
  const chart=(title,key,money)=>{const max=Math.max(1,...series.map(x=>x[key]));return card(title,`<div class="management-chart">${series.map(x=>`<div class="management-bar-row"><span>${monthLabel(x.key)}</span><div class="management-track" aria-hidden="true"><div style="width:${Math.max(0,x[key])/max*100}%"></div></div><strong>${esc(val(x[key],money))}</strong></div>`).join('')}</div>`);};
  html=`<div class="ops-tools"><label for="managementMonth">Mês de referência</label><input type="month" class="input" id="managementMonth" value="${esc(month)}" min="2000-01" max="2100-12"/>${button('Exportar CSV','id="managementExport"')}${button('Imprimir relatório','id="managementPrint"')}</div><div class="grid-3" style="margin-bottom:16px">${cards||'<p class="text-dim">Sem indicadores dos módulos liberados.</p>'}</div><div class="grid-2">${scope.allowed.has('lojinha')?chart('Pedidos aprovados da loja • 6 meses','shopOrders',false):''}${scope.allowed.has('eventos')?chart('Pedidos aprovados de evento • 6 meses','eventOrders',false):''}${scope.allowed.has('financeiro')?chart('Receitas lançadas • 6 meses','income',true)+chart('Despesas lançadas • 6 meses','expense',true):''}</div>${card('Situação atual',`<div class="grid-3">${snapshot.map(([l,v,r,s])=>`<div class="card"><div class="text-dim">${esc(l)}</div><strong style="font-size:24px">${v}</strong><div style="margin-top:10px">${button('Abrir módulo',`data-mgo="${r}" data-msub="${s}"`)}</div></div>`).join('')||'<p class="text-dim">Nenhum módulo com posição atual.</p>'}</div>`)}<p class="text-dim">Os indicadores são recalculados com os registros atuais. Totais de pedidos e pagamentos não devem ser somados ao extrato: são bases diferentes. O mês em curso pode estar incompleto.</p>`;
 }
 if(tab==='alertas'){
  const visible=alerts.filter(a=>(!moduleFilter||a.route===moduleFilter)&&(!priority||a.priority===priority));
  html=`<div class="grid-3" style="margin-bottom:16px">${kpi('Alertas ativos',alerts.length,'Grupos de ocorrências')}${kpi('Prioridade alta',alerts.filter(a=>a.priority==='Alta').length)}${kpi('Tarefas vinculadas',scope.tasks.filter(t=>t.automationKey&&t.status!=='Concluída').length)}</div><div class="ops-tools"><select class="select" id="managementFilter" aria-label="Filtrar módulo"><option value="">Todos os módulos</option>${Object.entries(labels).filter(([r])=>scope.allowed.has(r)).map(([r,l])=>`<option value="${r}" ${r===moduleFilter?'selected':''}>${l}</option>`).join('')}</select><select class="select" id="managementPriority" aria-label="Filtrar prioridade"><option value="">Todas as prioridades</option>${['Alta','Normal'].map(p=>`<option ${p===priority?'selected':''}>${p}</option>`).join('')}</select>${button('Configurar regras','id="managementRules" aria-expanded="'+showRules+'"')}${button('Atualizar','id="managementRefresh"')}</div>${showRules?card('Regras de alertas',RULES.filter(r=>scope.allowed.has(r[1])).map(([id,r,l])=>`<label class="ops-row"><div><strong>${esc(l)}</strong><div class="text-dim">${labels[r]}</div></div><input type="checkbox" data-rule="${id}" ${settings[id]!==false?'checked':''}/></label>`).join('')+'<p class="text-dim">A configuração afeta os alertas deste painel, não altera a origem dos registros.</p>'):''}${card('Caixa de alertas',visible.map(a=>{const linked=scope.tasks.some(t=>t.automationKey===a.key&&t.status!=='Concluída');return row(a.title,`${labels[a.route]} • ${a.count} registro(s) • ${a.priority} • Prazo sugerido: ${fmtDate(a.due)}`,button('Resolver',`data-alert-go="${esc(a.key)}"`)+(canTask&&a.rule!=='task-late'?(linked?button('Ver tarefas','data-mgo="agenda" data-msub="tarefas"'):button('Criar tarefa',`data-alert-task="${esc(a.key)}"`,true)):'')+(linked?chip('Já vinculada','success'):''));}).join('')||'<p class="text-dim">Nenhum alerta nesse filtro.</p>')}<p class="text-dim">Alertas recalculados ao abrir ou atualizar a central. Criar tarefa exige confirmação e não envia mensagens, não aprova operações e não altera cobranças.</p>`;
 }
 if(tab==='revisao'){
  const flags=checks.filter(c=>c.count>0);
  html=`<div class="grid-3" style="margin-bottom:16px">${kpi('Verificações',checks.length,'Base atual')}${kpi('Tipos com apontamentos',flags.length)}${kpi('Sem apontamentos',checks.length-flags.length)}</div>${card('Conferência de consistência',checks.map(c=>row(c.title,c.hint,chip(c.count?c.count+' para conferir':'Sem apontamento',c.count?'warning':'success')+button('Abrir origem',`data-mgo="${esc(c.route)}" data-msub="${esc(c.tab)}"`))).join('')||'<p class="text-dim">Nenhuma verificação disponível para este acesso.</p>',button('Exportar conferência','id="managementChecks"'))}${card('Preparação para produção','<ul class="management-handoff"><li>Autenticação real, autorização no servidor e revisão das políticas do Supabase.</li><li>Separação entre dados fictícios, homologação e produção.</li><li>PagBank em sandbox: checkout, webhooks verificados, idempotência, conciliação e estornos.</li><li>Arquivos privados, backups, auditoria e controle de concorrência.</li><li>Testes ponta a ponta de compra, ingresso, retirada, associação, viagem e permissões.</li><li>Monitoramento de erros, recuperação, desempenho e acessibilidade.</li></ul><p class="text-dim">Essa lista não certifica segurança nem substitui testes do programador. A conferência acima é local e não faz correções automáticas.</p>')}`;
 }
 return {html:`<div class="page-hero"><div><h1>Central de gestão</h1><p>Indicadores integrados, alertas de operação e conferência de dados.</p></div></div><div class="subtabs">${tabs.map(([k,l])=>`<button class="subtab-btn ${k===tab?'active':''}" data-mtab="${k}">${l}</button>`).join('')}</div>${html}`,bind(root){
  root.querySelectorAll('[data-mtab]').forEach(b=>b.onclick=()=>navigate('gerencia',b.dataset.mtab));
  root.querySelectorAll('[data-mgo]').forEach(b=>b.onclick=()=>go(b.dataset.mgo,b.dataset.msub));
  root.querySelector('#managementMonth')?.addEventListener('change',e=>{if(/^\d{4}-\d{2}$/.test(e.target.value)&&e.target.value>='2000-01'&&e.target.value<='2100-12'){month=e.target.value;rerender();}});
  const reportRows=()=>defs.map(([r,k,l,m,h])=>[labels[r],l,val(cur[k],m),val(prev[k],m),h]);
  root.querySelector('#managementExport')?.addEventListener('click',()=>downloadCsvRows('indicadores-'+month+'.csv',['Módulo','Indicador',month,backMonth(month,1),'Critério'],reportRows()));
  root.querySelector('#managementPrint')?.addEventListener('click',()=>printDocument('Indicadores '+monthLabel(month),'<p>Protótipo • Dados dos módulos liberados. Valores de pedidos, pagamentos e extrato não são somáveis.</p><table><thead><tr><th>Módulo</th><th>Indicador</th><th>Mês selecionado</th><th>Mês anterior</th><th>Critério</th></tr></thead><tbody>'+reportRows().map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'));
  root.querySelector('#managementFilter')?.addEventListener('change',e=>{moduleFilter=e.target.value;rerender();});
  root.querySelector('#managementPriority')?.addEventListener('change',e=>{priority=e.target.value;rerender();});
  root.querySelector('#managementRules')?.addEventListener('click',()=>{showRules=!showRules;rerender();});
  root.querySelector('#managementRefresh')?.addEventListener('click',()=>{rerender();toast('Alertas recalculados.');});
  root.querySelectorAll('[data-rule]').forEach(b=>b.onchange=()=>{const before=state.managementRules;state.managementRules={...before,[b.dataset.rule]:b.checked};if(persist()===false){state.managementRules=before;toast('Não foi possível salvar a regra.');}rerender();});
  root.querySelectorAll('[data-alert-go]').forEach(b=>b.onclick=()=>{const a=alerts.find(a=>a.key===b.dataset.alertGo);if(a)go(a.route,a.tab,a.ref);});
  root.querySelectorAll('[data-alert-task]').forEach(b=>b.onclick=()=>{const a=alerts.find(a=>a.key===b.dataset.alertTask);if(!canTask||!a)return;openModal('Criar tarefa na Agenda',`<p><strong>${esc(a.title)}</strong></p><p class="text-dim">${a.count} registro(s) • ${esc(a.department)} • ${esc(a.priority)}. A tarefa ficará sem responsável para a diretoria distribuir.</p><div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary" id="managementConfirmTask">Criar tarefa</button></div>`,m=>m.querySelector('#managementConfirmTask').onclick=()=>{const fresh=currentAlerts(scopeFor(state),state.managementRules||{}).find(x=>x.key===a.key);const t=makeAlertTask(state,fresh);if(!t){toast('Alerta resolvido ou tarefa já existente.');closeModal();rerender();return;}if(persist()===false){state.boardTasks=state.boardTasks.filter(x=>x!==t);toast('Não foi possível salvar.');return;}closeModal();toast('Tarefa criada na Agenda.');rerender();});});
  root.querySelector('#managementChecks')?.addEventListener('click',()=>downloadCsvRows('conferencia-metralha.csv',['Módulo','Verificação','Ocorrências','Orientação'],checks.map(c=>[labels[c.route],c.title,c.count,c.hint])));
 }};
}
