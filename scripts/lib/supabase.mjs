// Acesso ao banco pelos scripts. A chave vem do ambiente e nunca é gravada em arquivo.
export function connect() {
  const url = (process.env.SUPABASE_URL || 'https://vakrcuhpxkscvvqpqbvt.supabase.co').replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  // Só a chave antiga (JWT, começa com "eyJ") vai também no Authorization; as novas "sb_secret_" são recusadas ali.
  const headers = { apikey: key, ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}) };
  const call = async (path, init = {}) => {
    const res = await fetch(url + path, { ...init, headers: { ...headers, ...init.headers } });
    const text = await res.text();
    if (!res.ok) throw new Error(`Supabase ${res.status}: ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  };
  return {
    async workspace() {
      const [row] = await call('/rest/v1/metralha_workspaces?id=eq.org-metralha&select=*');
      if (!row) throw new Error('Workspace não encontrado');
      return row;
    },
    /* Só grava se ninguém salvou nada desde a leitura. */
    async save(data, previous) {
      const rows = await call(`/rest/v1/metralha_workspaces?id=eq.org-metralha&updated_at=eq.${encodeURIComponent(previous)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify({ data, updated_at: new Date().toISOString() })
      });
      if (!rows?.length) throw new Error('Alguém salvou no painel durante a importação. Nada foi gravado; feche o painel e rode de novo.');
    },
    async upload(path, bytes, mime) {
      const res = await fetch(`${url}/storage/v1/object/comprovantes/${path}`, { method: 'POST', headers: { ...headers, 'Content-Type': mime }, body: bytes });
      const text = await res.text();
      if (!res.ok && !/exist|duplicate/i.test(text)) throw new Error(`Envio falhou (${res.status}): ${text.slice(0, 200)}`);
    }
  };
}
