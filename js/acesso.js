// Quem entra no painel e o que vê. A mesma definição roda na tela e no servidor
// (cópia em supabase/functions/painel/acesso.js; o teste confere que são iguais).

// [id, nome, resumo, abas [id, nome]]
export const AREAS = [
  ['lojinha', 'Lojinha', 'Produtos, pedidos, retirada e ponto de venda', [['produtos', 'Produtos'], ['pedidos', 'Pedidos'], ['retirada', 'Retirada'], ['pdv', 'Ponto de Venda'], ['pagina', 'Prévia'], ['config', 'Configurações']]],
  ['eventos', 'Eventos', 'Ingressos, pedidos e portaria', [['ingressos', 'Ingressos'], ['pedidos', 'Pedidos'], ['porta', 'Portaria'], ['pdv', 'Ponto de venda'], ['promoters', 'Promoters'], ['financeiro', 'Financeiro & Config']]],
  ['viagens', 'Viagens', 'Inscrições, ônibus e programação', [['geral', 'Visão geral'], ['inscricoes', 'Inscrições'], ['documentos', 'Documentos'], ['onibus', 'Ônibus'], ['programacao', 'Operação'], ['financeiro', 'Financeiro & Config']]],
  ['maquininha', 'Maquininha', 'Vender, turno e conferência', [['cobrar', 'Vender'], ['turnos', 'Turno'], ['cobrancas', 'Conferência']]],
  ['membros', 'Membros', 'Sócios, pedidos e planos', [['lista', 'Membros'], ['pedidos', 'Pedidos de associação'], ['planos', 'Planos'], ['parceiros', 'Parceiros'], ['carteirinha', 'Carteirinha'], ['operacao', 'Segmentos e importação']]],
  ['financeiro', 'Financeiro', 'Contas, extrato e conciliação', []],
  ['esportes', 'Esportes', 'Times e treinos', []],
  ['site', 'Meu Site', 'Textos, fotos e páginas do site', []]
];

export const CHAVES = [
  ['contato', 'Ver telefone e CPF'],
  ['confirmar', 'Confirmar pagamento e estornar'],
  ['saldo', 'Ver saldo em caixa'],
  ['exportar', 'Baixar planilha e PDF'],
  ['apagar', 'Apagar registros']
];

const f = (nome, resumo, areas, chaves = '') => ({ nome, resumo, areas, chaves: chaves ? chaves.split(' ') : [] });
const tudo = { lojinha: 2, eventos: 2, viagens: 2, maquininha: 2, membros: 2, financeiro: 1, esportes: 2, site: 2 };
export const FUNCOES = {
  presidencia: f('Presidência', 'Vê tudo e libera pessoas', tudo, 'contato saldo exportar apagar'),
  vice: f('Vice-presidência', 'Cuida de tudo, sem liberar pessoas', tudo, 'contato exportar'),
  tesouraria: f('Tesouraria', 'Dinheiro, conciliação e saldo', { financeiro: 2, lojinha: 1, eventos: 1, viagens: 1, membros: 1, maquininha: 1 }, 'contato confirmar saldo exportar'),
  secretaria: f('Secretaria', 'Sócios, planos e agenda', { membros: 2, eventos: 1, viagens: 1 }, 'contato'),
  lojinha: f('Lojinha e produtos', 'Vende, entrega e controla estoque', { lojinha: 2, maquininha: 2, eventos: 1 }, 'contato'),
  eventos: f('Eventos', 'Ingressos, portaria e viagens', { eventos: 2, viagens: 2, maquininha: 2, lojinha: 1 }, 'contato'),
  esportes: f('Esportes', 'Times, treinos e jogos', { esportes: 2, viagens: 1 }),
  bateria: f('Bateria', 'Ensaios, agenda e viagens', { eventos: 1, viagens: 1, esportes: 1 }),
  marketing: f('Marketing', 'Site e divulgação', { site: 2, lojinha: 1, eventos: 1 }),
  filantropia: f('Filantropia', 'Só os eventos de filantropia', { eventos: 2 })
};

/* Junta as funções marcadas: vale o maior nível de cada área e a soma das chaves. */
export function modeloDe(funcoes = []) {
  const out = { areas: Object.fromEntries(AREAS.map(a => [a[0], 0])), abas: {}, chaves: Object.fromEntries(CHAVES.map(c => [c[0], false])) };
  for (const id of funcoes) {
    const fx = FUNCOES[id];
    if (!fx) continue;
    for (const [a, n] of Object.entries(fx.areas)) out.areas[a] = Math.max(out.areas[a], n);
    for (const c of fx.chaves) out.chaves[c] = true;
  }
  return out;
}

/* Só aceita o que existe: nada que venha de fora cria área, chave ou nível novo. */
export function limpar(perms) {
  const out = { areas: {}, abas: {}, chaves: {} };
  for (const [a, , , abas] of AREAS) {
    const n = Number(perms?.areas?.[a]);
    out.areas[a] = n === 1 || n === 2 ? n : 0;
    const fora = (Array.isArray(perms?.abas?.[a]) ? perms.abas[a] : []).filter(x => abas.some(t => t[0] === x));
    if (fora.length) out.abas[a] = fora;
  }
  for (const [c] of CHAVES) out.chaves[c] = perms?.chaves?.[c] === true;
  // Quem edita o Financeiro mexe no saldo: sem vê-lo, os lançamentos não bateriam.
  if (out.areas.financeiro === 2) out.chaves.saldo = true;
  return out;
}

export const soFilantropia = funcoes => funcoes.length === 1 && funcoes[0] === 'filantropia';

export function rotasDe(perms, gerir) {
  const a = perms.areas, r = ['dashboard', 'agenda', 'perfil'];
  for (const id of ['lojinha', 'eventos', 'viagens', 'membros', 'financeiro', 'esportes', 'site']) if (a[id]) r.push(id);
  if (a.maquininha) r.push('maquininha', 'pdv');
  if (a.viagens || a.financeiro || a.esportes) r.push('restituicoes');
  if (gerir) r.push('acessos', 'historico');
  return r;
}

export function frase(perms) {
  const nomes = n => AREAS.filter(x => perms.areas[x[0]] === n).map(x => x[1]);
  const lista = v => v.length > 1 ? `${v.slice(0, -1).join(', ')} e ${v.at(-1)}` : v[0];
  const p = [];
  if (nomes(2).length) p.push(`cuida de ${lista(nomes(2))}`);
  if (nomes(1).length) p.push(`consulta ${lista(nomes(1))}`);
  if (nomes(0).length) p.push(`não vê ${lista(nomes(0))}`);
  return p.join('; ') + '.';
}

/* Administrador (papel no banco) vê tudo. Os demais entram pela função do convite. */
const TODAS = [...rotasDe({ areas: Object.fromEntries(AREAS.map(a => [a[0], 2])) }, true), 'turmas'];
export function accessFor(roles) {
  const admin = roles.includes('admin');
  return { admin, gerir: admin, finance: admin, routes: admin ? TODAS : ['dashboard', 'agenda', 'perfil'] };
}
export function accessFromPerms(perms, funcoes = []) {
  const gerir = funcoes.includes('presidencia');
  return { admin: false, gerir, finance: perms.chaves.saldo, routes: rotasDe(perms, gerir), perms, funcoes };
}
