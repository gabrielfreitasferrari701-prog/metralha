// Local prototype transaction: preserves object references and restores the graph on failure.
export function stateCheckpoint(state) {
 const seen=new Map();
 const visit=o=>{
  if(!o||typeof o!=='object'||seen.has(o))return;
  const entries=Object.entries(o);seen.set(o,{entries,length:Array.isArray(o)?o.length:null});
  for(const [,v] of entries)visit(v);
 };
 visit(state);
 return ()=>{
  for(const [o,{entries,length}] of seen){
   const keys=new Set(entries.map(([k])=>k));
   for(const k of Object.keys(o))if(!keys.has(k))delete o[k];
   for(const [k,v] of entries)o[k]=v;
   if(length!==null)o.length=length;
  }
 };
}
export function commitLocal(state, persist, mutate) {
 const restore=stateCheckpoint(state);
 try {
  const result=mutate();
  if(result&&typeof result.then==='function')throw Error('Operação precisa ser síncrona.');
  if(persist()!==true)throw Error('Não foi possível salvar. Confira o armazenamento e tente novamente.');
  return result;
 } catch(error) {
  restore();
  throw error;
 }
}
export function demoRole(state){
 const role=String(state.user?.role||'');
 if(String(state.user?.name||'').trim().toLowerCase()==='gabriel ferrari'&&/^(diretoria|tesouraria)(\s*•\s*medicina ufmt)?$/i.test(role.trim()))return 'Diretoria / Tesouraria';
 return role;
}
