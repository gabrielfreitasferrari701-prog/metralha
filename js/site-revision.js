/* Somente conteúdo editorial. Não copia pedidos, membros, financeiro ou cadastros operacionais. */
export const SITE_KEYS=['siteContent','siteLists','siteNav','sitePages','siteExtra','siteHome','siteCampaigns'];
const clone=v=>JSON.parse(JSON.stringify(v));
export function siteSnapshot(state){return Object.fromEntries(SITE_KEYS.map(k=>[k,clone(state[k]??null)]));}
export function applySiteSnapshot(state,snapshot){for(const k of SITE_KEYS){if(snapshot[k]==null)delete state[k];else state[k]=clone(snapshot[k]);}return state;}
export function siteEqual(a,b){return JSON.stringify(a)===JSON.stringify(b);}
export function activeCampaign(state,now=new Date()){const t=now.getTime();return (state.siteCampaigns||[]).filter(c=>c.active&&(!c.start||new Date(c.start).getTime()<=t)&&(!c.end||new Date(c.end).getTime()>t)).sort((a,b)=>String(b.start||'').localeCompare(String(a.start||'')))[0]||null;}
export function saveVersion(state,label){const versions=state.siteVersions||=[];versions.unshift({id:'sv-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6),label,at:new Date().toISOString(),by:state.user?.name||'Diretoria',snapshot:siteSnapshot(state)});while(versions.length>5||versions.length>1&&JSON.stringify(versions).length>1800000)versions.pop();}
