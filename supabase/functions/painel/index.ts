// Convites, acessos e os dados do painel para quem não é administrador.
// verify_jwt = false: ver e aceitar convite são sem login; todo o resto confere o login aqui.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { FUNCOES, modeloDe, limpar, frase } from './acesso.js';
import { filtrar, mesclar } from './regras.js';

const ORG = 'org-metralha';
const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const DIAS = 7;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
class Erro extends Error { constructor(public status: number, msg: string) { super(msg); } }
const db = () => createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
type Db = ReturnType<typeof db>;
const ok = <T>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Erro(500, r.error.message); return r.data; };
const sha = async (t: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
const texto = (v: unknown, n = 120) => String(v ?? '').trim().slice(0, n);
const funcoesDe = (v: unknown) => (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string' && Object.hasOwn(FUNCOES, x));

async function papeis(s: Db, id: string): Promise<string[]> {
  return (ok(await s.from('org_memberships').select('role').eq('org_id', ORG).eq('user_id', id).eq('active', true)) as { role: string }[]).map(r => r.role);
}
async function quem(s: Db, req: Request) {
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data } = await s.auth.getUser(jwt);
  const user = data?.user;
  if (!user) throw new Erro(401, 'Entre de novo com e-mail e senha.');
  const admin = (await papeis(s, user.id)).includes('admin');
  const linha = ok(await s.from('acessos').select('*').eq('user_id', user.id).maybeSingle()) as any;
  const ativo = linha?.status === 'ativo';
  const funcoes: string[] = ativo ? linha.funcoes : [];
  const nome = linha?.nome || user.user_metadata?.full_name || user.email;
  return { id: user.id, email: user.email!, nome, admin, ativo, funcoes, perms: ativo ? limpar(linha.perms) : limpar(null), gerir: admin || funcoes.includes('presidencia') };
}
type Quem = Awaited<ReturnType<typeof quem>>;
const exigirGestor = (q: Quem) => { if (!q.gerir) throw new Erro(403, 'Só o administrador e a Presidência mexem em acessos.'); };
const registrar = async (s: Db, q: { id: string; nome: string }, alvo: { user_id?: string | null; email: string }, acao: string) =>
  ok(await s.from('acesso_historico').insert({ user_id: alvo.user_id || null, email: alvo.email, autor: q.id, autor_nome: q.nome, acao }));

async function contas(s: Db) {
  const { data, error } = await s.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw new Erro(500, error.message);
  return data.users;
}
// Quem edita o Financeiro precisa do papel tesouraria no banco (lançamentos, parcelamentos e comprovantes).
async function sincronizarPapel(s: Db, id: string, perms: any, status: string) {
  const tem = status === 'ativo' && perms.areas.financeiro === 2;
  if (tem) ok(await s.from('org_memberships').upsert({ org_id: ORG, user_id: id, role: 'tesouraria', active: true }, { onConflict: 'org_id,user_id,role' }));
  else ok(await s.from('org_memberships').update({ active: false }).eq('org_id', ORG).eq('user_id', id).neq('role', 'admin'));
}

async function convitePorToken(s: Db, token: unknown) {
  const t = texto(token, 100);
  const c = t ? ok(await s.from('convites').select('*').eq('token_hash', await sha(t)).maybeSingle()) as any : null;
  if (!c) throw new Erro(404, 'Este convite não existe. Peça um novo link.');
  if (c.usado_em) throw new Erro(410, 'Este convite já foi usado. Entre com seu e-mail e senha ou peça um novo link.');
  if (c.cancelado_em) throw new Erro(410, 'Este convite foi cancelado. Peça um novo link.');
  if (new Date(c.expira_em) < new Date()) throw new Erro(410, 'Este convite venceu. Peça um novo link.');
  return c;
}

const acoes: Record<string, (s: Db, req: Request, b: any) => Promise<unknown>> = {
  async verConvite(s, _req, b) {
    const c = await convitePorToken(s, b.token);
    return { nome: c.nome, email: c.email, de: c.criado_nome, funcoes: c.funcoes.map((f: string) => FUNCOES[f as keyof typeof FUNCOES]?.nome).filter(Boolean), resumo: frase(limpar(c.perms)) };
  },
  async aceitar(s, req, b) {
    const c = await convitePorToken(s, b.token);
    const senha = String(b.senha || '');
    if (senha.length < 8) throw new Erro(400, 'A senha precisa de pelo menos 8 caracteres.');
    // Quem convidou precisa continuar podendo convidar.
    const autorAdmin = (await papeis(s, c.criado_por)).includes('admin');
    const autor = ok(await s.from('acessos').select('status, funcoes').eq('user_id', c.criado_por).maybeSingle()) as any;
    if (!autorAdmin && !(autor?.status === 'ativo' && autor.funcoes.includes('presidencia'))) throw new Erro(410, 'Este convite não vale mais. Peça um novo link.');
    const existente = (await contas(s)).find(u => (u.email || '').toLowerCase() === c.email);
    // Trocar a senha de uma conta que já existe só com link feito por administrador.
    if (existente && !autorAdmin) throw new Erro(403, 'Este e-mail já tem conta. Peça o link a um administrador.');
    if (existente && (await papeis(s, existente.id)).includes('admin')) throw new Erro(403, 'Este e-mail já é de um administrador. Entre com a senha que você já tem.');
    // Marca como usado antes de tudo: o mesmo link não entra duas vezes.
    const marcado = ok(await s.from('convites').update({ usado_em: new Date().toISOString(), aparelho: texto(req.headers.get('user-agent'), 200) }).eq('id', c.id).is('usado_em', null).is('cancelado_em', null).select('id')) as unknown[];
    if (!marcado.length) throw new Erro(410, 'Este convite já foi usado.');
    const meta = { full_name: c.nome };
    const r = existente
      ? await s.auth.admin.updateUserById(existente.id, { password: senha, email_confirm: true, user_metadata: { ...existente.user_metadata, ...meta } })
      : await s.auth.admin.createUser({ email: c.email, password: senha, email_confirm: true, user_metadata: meta });
    if (r.error) {
      await s.from('convites').update({ usado_em: null, aparelho: null }).eq('id', c.id);
      throw new Erro(400, /password/i.test(r.error.message) ? 'Senha fraca. Misture letras e números.' : 'Não foi possível criar o acesso. Tente de novo.');
    }
    const id = r.data.user.id;
    ok(await s.from('convites').update({ usado_por: id }).eq('id', c.id));
    ok(await s.from('acessos').upsert({ user_id: id, email: c.email, nome: c.nome, telefone: c.telefone, funcoes: c.funcoes, perms: c.perms, status: 'ativo', updated_at: new Date().toISOString(), updated_by: c.criado_por }));
    await sincronizarPapel(s, id, limpar(c.perms), 'ativo');
    await registrar(s, { id, nome: c.nome }, { user_id: id, email: c.email }, 'Criou a senha e entrou');
    return { email: c.email };
  },

  async eu(s, req) {
    const q = await quem(s, req);
    if (!q.admin && !q.ativo) throw new Erro(403, 'Seu acesso não está ativo. Fale com quem convidou você.');
    ok(await s.from('acessos').update({ visto_em: new Date().toISOString() }).eq('user_id', q.id));
    return { admin: q.admin, gerir: q.gerir, nome: q.nome, funcoes: q.funcoes, perms: q.perms };
  },
  async ler(s, req) {
    const q = await quem(s, req);
    if (!q.ativo) throw new Erro(403, 'Seu acesso não está ativo.');
    const w = ok(await s.from('metralha_workspaces').select('data, updated_at').eq('id', ORG).single()) as any;
    return { data: filtrar(w.data, q), versao: w.updated_at };
  },
  async gravar(s, req, b) {
    const q = await quem(s, req);
    if (!q.ativo) throw new Erro(403, 'Seu acesso não está ativo.');
    if (!b.data || typeof b.data !== 'object') throw new Erro(400, 'Nada para gravar.');
    const w = ok(await s.from('metralha_workspaces').select('data, updated_at').eq('id', ORG).single()) as any;
    if (w.updated_at !== b.versao) return { conflito: true };
    const { estado, recusado } = mesclar(w.data, q, b.data);
    if (JSON.stringify(estado) === JSON.stringify(w.data)) return { versao: w.updated_at, recusado, data: recusado.length ? filtrar(w.data, q) : undefined };
    const versao = new Date().toISOString();
    const grav = ok(await s.from('metralha_workspaces').update({ data: estado, updated_at: versao, updated_by: q.id }).eq('id', ORG).eq('updated_at', w.updated_at).select('updated_at')) as any[];
    if (!grav.length) return { conflito: true };
    return { versao: grav[0].updated_at, recusado, data: recusado.length ? filtrar(estado, q) : undefined };
  },

  async listar(s, req) {
    const q = await quem(s, req);
    exigirGestor(q);
    const users = await contas(s);
    const membros = ok(await s.from('org_memberships').select('user_id, role').eq('org_id', ORG).eq('active', true)) as any[];
    const linhas = ok(await s.from('acessos').select('*')) as any[];
    const convites = ok(await s.from('convites').select('id, email, nome, telefone, funcoes, perms, expira_em, criado_em').is('usado_em', null).is('cancelado_em', null).order('criado_em', { ascending: false })) as any[];
    const historico = ok(await s.from('acesso_historico').select('user_id, email, autor_nome, acao, em').order('em', { ascending: false }).limit(300));
    const admins = new Set(membros.filter(m => m.role === 'admin').map(m => m.user_id));
    const pessoas = users.filter(u => admins.has(u.id) || linhas.some(l => l.user_id === u.id)).map(u => {
      const l = linhas.find(x => x.user_id === u.id);
      return { id: u.id, email: u.email, nome: l?.nome || u.user_metadata?.full_name || (u.email || '').split('@')[0], telefone: l?.telefone || '', admin: admins.has(u.id), eu: u.id === q.id,
        funcoes: l?.funcoes || [], perms: l ? limpar(l.perms) : null, status: admins.has(u.id) ? 'ativo' : l.status, visto: l?.visto_em || u.last_sign_in_at, desde: l?.created_at || u.created_at };
    });
    return { admin: q.admin, pessoas, convites, historico };
  },
  async convidar(s, req, b) {
    const q = await quem(s, req);
    exigirGestor(q);
    const email = texto(b.email).toLowerCase(), nome = texto(b.nome, 80), funcoes = funcoesDe(b.funcoes);
    if (!nome || !/^\S+@\S+\.\S+$/.test(email)) throw new Erro(400, 'Preencha o nome e um e-mail válido.');
    if (!funcoes.length) throw new Error('Escolha a função.');
    const u = (await contas(s)).find(x => (x.email || '').toLowerCase() === email);
    if (u && (await papeis(s, u.id)).includes('admin')) throw new Erro(400, 'Este e-mail já é de um administrador.');
    if (u && u.id === q.id) throw new Erro(400, 'Você não pode convidar a si mesmo.');
    if (u && !q.admin) throw new Erro(403, 'Este e-mail já tem conta. Só um administrador pode mandar um novo link de senha.');
    const token = [...crypto.getRandomValues(new Uint8Array(24))].map(x => x.toString(16).padStart(2, '0')).join('');
    const perms = limpar(b.perms || modeloDe(funcoes));
    ok(await s.from('convites').update({ cancelado_em: new Date().toISOString() }).eq('email', email).is('usado_em', null).is('cancelado_em', null));
    ok(await s.from('convites').insert({ token_hash: await sha(token), email, nome, telefone: texto(b.telefone, 30), funcoes, perms, criado_por: q.id, criado_nome: q.nome, expira_em: new Date(Date.now() + DIAS * 864e5).toISOString() }));
    await registrar(s, q, { user_id: u?.id, email }, `Enviou convite (${funcoes.map(f => FUNCOES[f as keyof typeof FUNCOES].nome).join(', ')})`);
    return { token, dias: DIAS };
  },
  async cancelarConvite(s, req, b) {
    const q = await quem(s, req);
    exigirGestor(q);
    const linhas = ok(await s.from('convites').update({ cancelado_em: new Date().toISOString() }).eq('id', texto(b.id, 40)).is('usado_em', null).select('email')) as any[];
    if (linhas.length) await registrar(s, q, { email: linhas[0].email }, 'Cancelou o convite');
    return {};
  },
  async atualizar(s, req, b) {
    const q = await quem(s, req);
    exigirGestor(q);
    const id = texto(b.id, 40);
    if (id === q.id) throw new Erro(400, 'Peça a outra pessoa para mudar o seu acesso.');
    if ((await papeis(s, id)).includes('admin')) throw new Erro(403, 'O acesso de um administrador não muda por aqui.');
    const antes = ok(await s.from('acessos').select('*').eq('user_id', id).maybeSingle()) as any;
    if (!antes) throw new Erro(404, 'Pessoa não encontrada.');
    const status = ['ativo', 'pausado', 'encerrado'].includes(b.status) ? b.status : antes.status;
    const funcoes = b.funcoes ? funcoesDe(b.funcoes) : antes.funcoes;
    if (!funcoes.length) throw new Erro(400, 'Escolha a função.');
    const perms = limpar(b.perms || antes.perms);
    ok(await s.from('acessos').update({ status, funcoes, perms, updated_at: new Date().toISOString(), updated_by: q.id }).eq('user_id', id));
    await sincronizarPapel(s, id, perms, status);
    if (status !== 'ativo') ok(await s.from('convites').update({ cancelado_em: new Date().toISOString() }).eq('email', antes.email).is('usado_em', null).is('cancelado_em', null));
    // Quem deixa de poder convidar leva junto os convites que fez.
    if (status !== 'ativo' || !funcoes.includes('presidencia')) ok(await s.from('convites').update({ cancelado_em: new Date().toISOString() }).eq('criado_por', id).is('usado_em', null).is('cancelado_em', null));
    const acao = status !== antes.status ? { ativo: 'Reativou o acesso', pausado: 'Pausou o acesso', encerrado: 'Encerrou o acesso' }[status as 'ativo'] : `Mudou o acesso: ${frase(perms)}`;
    await registrar(s, q, { user_id: id, email: antes.email }, acao);
    return {};
  }
};

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { erro: 'Use POST.' });
  try {
    const bruto = await req.text();
    if (bruto.length > 8 * 1048576) throw new Erro(413, 'Dados grandes demais.');
    const b = JSON.parse(bruto || '{}');
    if (!Object.hasOwn(acoes, b.acao)) throw new Erro(400, 'Ação desconhecida.');
    return reply(200, await acoes[b.acao](db(), req, b));
  } catch (e) {
    if (e instanceof Erro) return reply(e.status, { erro: e.message });
    console.error(e);
    return reply(500, { erro: 'Algo deu errado no servidor. Tente de novo.' });
  }
});
