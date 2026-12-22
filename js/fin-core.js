// Regras puras do Financeiro novo (sem DOM nem rede).
export const ORG = 'org-metralha';

// "1.234,56" -> 123456. Devolve null para qualquer texto ambíguo.
export function parseCents(text) {
  const t = String(text ?? '').replace(/R\$|\s/g, '');
  let m = t.match(/^(-?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/);
  if (!m) m = t.match(/^(-?)(\d+)\.(\d{1,2})$/);
  if (!m) return null;
  const cents = Number(m[2].replace(/\./g, '')) * 100 + Number((m[3] || '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? (m[1] ? -cents : cents) : null;
}

export const money = cents => (Number(cents || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Cuiaba' }).format(new Date());
export const brDate = iso => String(iso || '').slice(0, 10).split('-').reverse().join('/');

export function friendlyError(error) {
  const msg = String(error?.message || error || '');
  if (/failed to fetch|networkerror|load failed/i.test(msg)) return 'Sem conexão. Tente de novo: o mesmo envio não é lançado duas vezes.';
  if (/invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.';
  if (/mês (financeiro )?fechado/i.test(msg)) return 'Esse mês já está fechado.';
  if (/accounts_org_id_name_key/.test(msg)) return 'Já existe uma conta com esse nome.';
  if (/row-level security|permission denied/i.test(msg)) return 'Seu usuário não tem permissão para isso.';
  return msg || 'Não foi possível concluir.';
}

// Uma pasta por pessoa: ignora acentos, maiúsculas e espaços sobrando.
export const personKey = name => String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export function groupByPerson(items) {
  const folders = new Map();
  for (const item of [...items].sort((a, b) => String(b.date).localeCompare(String(a.date)))) {
    const key = personKey(item.person) || 'sem nome';
    if (!folders.has(key)) folders.set(key, { key, name: String(item.person || 'Sem nome').trim(), items: [] });
    const folder = folders.get(key);
    folder.items.push(item);
    // Prefere a grafia com maiúsculas ("João Silva" em vez de "joao silva").
    if (folder.name === folder.name.toLowerCase()) folder.name = String(item.person || folder.name).trim();
  }
  return [...folders.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}
