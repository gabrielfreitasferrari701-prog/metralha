// Quem entra no painel e o que vê. Os papéis vêm do banco (org_memberships), não do aparelho.
export const AREAS = [
  ['admin', 'Administrador', 'Vê tudo e libera outras pessoas'],
  ['diretoria', 'Diretoria geral', 'Lojinha, Eventos, Viagens, Membros, Esportes e Histórico'],
  ['tesouraria', 'Tesouraria', 'Gestão Financeira, Histórico e Restituições'],
  ['lojinha', 'Lojinha', 'Lojinha e Maquininha'],
  ['eventos', 'Eventos', 'Eventos, Viagens e Maquininha'],
  ['esportes', 'Esportes', 'Esportes e Restituições de viagens'],
  ['bateria', 'Bateria', 'Início, Agenda e Restituições de viagens']
];
const BASE = ['dashboard', 'agenda', 'turmas', 'perfil'];
const BY_ROLE = {
  diretoria: ['lojinha', 'eventos', 'maquininha', 'pdv', 'viagens', 'membros', 'esportes', 'historico'],
  tesouraria: ['financeiro', 'historico', 'restituicoes'],
  lojinha: ['lojinha', 'maquininha', 'pdv'],
  eventos: ['eventos', 'viagens', 'maquininha', 'pdv'],
  esportes: ['esportes', 'restituicoes'],
  bateria: ['restituicoes']
};
BY_ROLE.admin = [...new Set([...Object.values(BY_ROLE).flat(), 'site', 'acessos'])];

export function accessFor(roles) {
  return {
    admin: roles.includes('admin'),
    finance: roles.includes('admin') || roles.includes('tesouraria'),
    routes: [...new Set([...BASE, ...roles.flatMap(role => BY_ROLE[role] || [])])]
  };
}
