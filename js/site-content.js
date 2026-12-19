import {activeCampaign} from './site-revision.js';
/* Textos editáveis do site público ("Meu Site"). Cada campo tem um padrão (o texto que já estava no código);
   o que a diretoria escrever no painel fica em state.siteContent[chave] e vence o padrão. Vazio = volta ao padrão. */
import { ABOUT, POLICIES, BATERIA, DIRETORIA_IMAGES } from './content.js';
import { BRAND } from './store.js';

const para = (arr) => arr.join('\n\n');
const HERO = (n, tag, title, btn) => [
  { k: `hero${n}.tag`, label: `Cartão ${n} · etiqueta`, type: 'text', def: tag },
  { k: `hero${n}.title`, label: `Cartão ${n} · título`, type: 'text', def: title },
  { k: `hero${n}.btn`, label: `Cartão ${n} · botão`, type: 'text', def: btn },
  { k: `hero${n}.img`, label: `Cartão ${n} · foto de fundo`, type: 'image', def: '', hint: 'Vazio = foto original.' }
];
const TRUST = (n, t, x) => [
  { k: `trust${n}.title`, label: `Destaque ${n} · título`, type: 'text', def: t },
  { k: `trust${n}.text`, label: `Destaque ${n} · texto`, type: 'area', def: x, rows: 2 }
];
const HEAD = (p, label, eb, title, sub) => [
  { k: `${p}.eyebrow`, label: `${label} · etiqueta pequena`, type: 'text', def: eb },
  { k: `${p}.title`, label: `${label} · título`, type: 'text', def: title },
  ...(sub === null ? [] : [{ k: `${p}.sub`, label: `${label} · texto de apoio`, type: 'area', def: sub, rows: 2 }])
];

export const SITE_GROUPS = [
  { id: 'aviso', label: 'Aviso e identidade', icon: '📣', desc: 'A faixa do topo, o logo e o nome que aparece na aba do navegador.', fields: [
    { k: 'strip.on', label: 'Mostrar a faixa de aviso no topo', type: 'toggle', def: true },
    { k: 'strip.text', label: 'Texto da faixa', type: 'text', def: '🦁 **A.A.A. Paulo Henrique Kohatsu** — Medicina UFMT Cuiabá • Associados têm desconto exclusivo em toda a loja!', hint: 'Use **assim** para deixar em negrito.' },
    { k: 'strip.btn', label: 'Botão da faixa', type: 'text', def: 'Sou Associado (Ativar Desconto)' },
    { k: 'brand.logo', label: 'Logo do site', type: 'image', def: '', hint: 'Vazio = logo original. Funciona melhor com fundo transparente.' },
    { k: 'brand.tab', label: 'Título na aba do navegador', type: 'text', def: 'Atlética Metralha — Loja Oficial & Associação | Medicina UFMT' },
    { k: 'brand.desc', label: 'Descrição para o Google e para links compartilhados', type: 'area', def: 'Loja virtual oficial da Atlética Metralha (A.A.A. Paulo Henrique Kohatsu — Medicina UFMT Cuiabá). Moda Metralha 2026, planos de associação, eventos, bateria e modalidades esportivas.', rows: 3 }
  ] },
  { id: 'inicio', label: 'Página inicial', icon: '🏠', desc: 'Os três cartões grandes, os quatro destaques e os títulos das vitrines.', fields: [
    ...HERO(1, '2026', 'Planos de Associação', 'Seja Associado →'),
    ...HERO(2, 'LOJA OFICIAL', 'Moda Metralha 2026', 'Compre Online →'),
    ...HERO(3, '@BATERIAMETRALHA', 'Bateria Metralha', 'Vem Conhecer →'),
    ...TRUST(1, 'ENTREGA', 'Combine a retirada dos produtos conosco pelo WhatsApp ({retirada})'),
    ...TRUST(2, 'PARCELAMENTO', 'Consulte as parcelas disponíveis no checkout ou pague via Pix'),
    ...TRUST(3, 'MODA METRALHA', '{n} produtos oficiais: coleção Summer, Oversized, Moletons e Intermed'),
    ...TRUST(4, 'COMPRA SEGURA', 'Site com certificado SSL e desconto automático para associados'),
    ...HEAD('shelf', 'Vitrine de produtos', 'NOVA COLEÇÃO', 'Moda Metralha 2026', null),
    ...HEAD('agenda', 'Agenda na página inicial', 'AGENDA DA METRALHA', 'Próximos rolês', 'Garanta o ingresso antes de virar o lote. Associado paga menos.')
  ] },
  { id: 'paginas', label: 'Títulos das páginas', icon: '📄', desc: 'Cabeçalho de cada página do site. Em "{n}" entra o número de produtos.', fields: [
    ...HEAD('loja', 'Loja', 'LOJA VIRTUAL OFICIAL', 'Produtos Metralha ({n})', 'Todos os produtos oficiais da A.A.A.P.H.K.'),
    ...HEAD('socio', 'Seja Associado', 'SEJA ASSOCIADO 2026', 'Planos de Associação Metralha', 'Grupo exclusivo no WhatsApp • Desconto na loja e nos eventos • Parceiros do Leão • Produtos exclusivos • Pacote Intermed'),
    ...HEAD('mods', 'Modalidades', 'ESPORTES & BATERIA', 'Modalidades da Metralha', 'Treinos oficiais rumo ao Intermed Pantanal, Intermed CO, Interclasse e InterUFMT. Escolha a sua e peça para entrar no time.')
  ] },
  { id: 'atletica', label: 'Quem somos', icon: '🦁', desc: 'A página "Atlética": história, títulos das seções e contato.', fields: [
    ...HEAD('about', 'Quem somos', 'QUEM SOMOS', 'Associação Atlética Acadêmica Paulo Henrique Kohatsu', 'A.A.A.P.H.K. • Medicina UFMT Cuiabá • desde 2005'),
    { k: 'about.history', label: 'História da atlética', type: 'area', def: para(ABOUT.history), rows: 10, hint: 'Separe os parágrafos com uma linha em branco.' },
    ...HEAD('dir', 'Diretoria', 'DIRETORIA', 'Diretoria 2025/2026', null),
    ...HEAD('comp', 'Competições', 'COMPETIÇÕES', 'Onde a Metralha compete', null),
    ...HEAD('social', 'Ações sociais', 'AÇÕES SOCIAIS', 'Metralha além do esporte', 'Em parceria com o Centro Acadêmico de Medicina e o PET Medicina UFMT.'),
    ...HEAD('contact', 'Contato', 'CONTATO', 'Fale com a gente', null)
  ] },
  { id: 'rodape', label: 'Rodapé e contatos', icon: '📞', desc: 'Contatos, redes sociais e textos do rodapé de todas as páginas.', fields: [
    { k: 'contact.whats', label: 'WhatsApp principal (só números, com 55)', type: 'text', def: '556599646528' },
    { k: 'contact.whatsLabel', label: 'WhatsApp principal (como aparece)', type: 'text', def: BRAND.whatsapp },
    { k: 'contact.atend', label: 'WhatsApp de atendimento (como aparece)', type: 'text', def: BRAND.supportWhatsapp },
    { k: 'contact.email', label: 'E-mail', type: 'text', def: BRAND.email },
    { k: 'contact.retirada', label: 'Quem combina a retirada', type: 'text', def: BRAND.pickupContact },
    { k: 'social.ig', label: 'Instagram da Atlética (link)', type: 'url', def: 'https://www.instagram.com/atleticametralha/' },
    { k: 'social.bat', label: 'Instagram da Bateria (link)', type: 'url', def: 'https://www.instagram.com/bateriametralha/' },
    { k: 'social.tt', label: 'TikTok (link)', type: 'url', def: 'https://www.tiktok.com/@atleticametralha' },
    { k: 'social.yt', label: 'YouTube (link)', type: 'url', def: 'https://www.youtube.com/channel/UC0XohoRCMhGqWdoNMshHK8Q' },
    { k: 'footer.desc', label: 'Texto institucional do rodapé', type: 'area', def: 'Associação Atlética Acadêmica Paulo Henrique Kohatsu (A.A.A.P.H.K.) — Medicina UFMT Cuiabá. Fundada em 2005.', rows: 2 },
    { k: 'footer.addr', label: 'CNPJ e endereço do rodapé', type: 'area', def: 'CNPJ: 31.736.574/0001-56\nRua Singapura, nº 427, Casa 12, Jardim Shangri-La\nCEP 78070-215 • Cuiabá-MT', rows: 3 },
    { k: 'footer.copy', label: 'Linha de direitos', type: 'text', def: '©2026 Atlética Metralha. Todos os direitos reservados.' },
    { k: 'footer.pay', label: 'Imagem das formas de pagamento', type: 'image', def: '', hint: 'Vazio = imagem original (Pix, PagBank, PayPal).' }
  ] },
  { id: 'politicas', label: 'Políticas', icon: '📜', desc: 'Os textos das janelas "Formas de entrega", "Trocas" etc. Separe parágrafos com uma linha em branco.', fields:
    Object.entries(POLICIES).map(([key, p]) => ({ k: `pol.${key}`, label: p.title, type: 'area', def: para(p.body), rows: 6 })) }
];

const FIELD = {};
SITE_GROUPS.forEach(g => g.fields.forEach(f => { FIELD[f.k] = f; }));
export const SITE_FIELD = FIELD;

/* Valor do campo: o que a diretoria escreveu, ou o padrão. */
export function sc(state, k) {
  const f = FIELD[k];
  const v = state?.siteContent?.[k];
  if (f?.type === 'toggle') return v === undefined ? f.def : !!v;
  return (typeof v === 'string' && v.trim() !== '') ? v : (f ? f.def : '');
}
export const scIsSet = (state, k) => { const v = state?.siteContent?.[k]; return FIELD[k]?.type === 'toggle' ? v !== undefined && v !== FIELD[k].def : (typeof v === 'string' && v.trim() !== ''); };
export const scParas = (state, k) => String(sc(state, k)).split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
/* {n}, {retirada}… trocados por valores do momento. */
export function scFill(text, vars = {}) { return String(text).replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m)); }

const escH = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const richLine = (s) => escH(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

/* Aplica os textos que já existem fixos no index.html (faixa, logo, aba, rodapé). */
export function applySiteContent(state) {
  if (typeof document === 'undefined') return;
  const $ = (s) => document.querySelector(s);
  const strip = $('.top-strip');
  if (strip) {
    const campaign=activeCampaign(state);strip.style.display = campaign||sc(state, 'strip.on') ? '' : 'none';
    const span = strip.querySelector(':scope > span'); if (span) span.innerHTML = richLine(campaign?.text||sc(state, 'strip.text'));
    const b = $('#stripSocioToggle'); if (b) b.textContent = sc(state, 'strip.btn');
  }
  const logo = sc(state, 'brand.logo');
  document.querySelectorAll('.sf-logo img, .sf-footer-logo').forEach(i => { if (!i.dataset.orig) i.dataset.orig = i.getAttribute('src'); i.src = logo || i.dataset.orig; });
  document.title = sc(state, 'brand.tab');
  const md = $('meta[name="description"]'); if (md) md.content = sc(state, 'brand.desc');
  const fd = $('.sf-footer-desc'); if (fd) fd.textContent = sc(state, 'footer.desc');
  const metas = document.querySelectorAll('.sf-footer-meta');
  if (metas[0]) metas[0].innerHTML = String(sc(state, 'footer.addr')).split('\n').map(escH).join('<br/>');
  const num = String(sc(state, 'contact.whats')).replace(/\D/g, '');
  if (metas[1]) metas[1].innerHTML = `WhatsApp: <a href="https://wa.me/${num}" target="_blank" rel="noopener">${escH(sc(state, 'contact.whatsLabel'))}</a><br/>Atendimento: ${escH(sc(state, 'contact.atend'))}<br/>${escH(sc(state, 'contact.email'))}`;
  const soc = document.querySelectorAll('.sf-socials a'); ['social.ig', 'social.bat', 'social.tt', 'social.yt'].forEach((k, i) => { if (soc[i]) soc[i].href = sc(state, k); });
  const copy = $('.sf-footer-bottom-inner > span'); if (copy) copy.textContent = sc(state, 'footer.copy');
  const pay = $('.sf-pay-badges'); if (pay) { if (!pay.dataset.orig) pay.dataset.orig = pay.getAttribute('src'); pay.src = sc(state, 'footer.pay') || pay.dataset.orig; }
  const fl = $('.sf-whatsapp-float'); if (fl) fl.href = `https://wa.me/${num}`;
  if (IS_PREVIEW) {
    const set = (el, k) => { if (el) el.setAttribute('data-sck', k); };
    set(strip?.querySelector(':scope > span'), 'strip.text'); set($('#stripSocioToggle'), 'strip.btn');
    document.querySelectorAll('.sf-logo img, .sf-footer-logo').forEach(i => set(i, 'brand.logo'));
    set(fd, 'footer.desc'); set(metas[0], 'footer.addr'); set(copy, 'footer.copy'); set(pay, 'footer.pay'); set(fl, 'contact.whats');
    ['social.ig', 'social.bat', 'social.tt', 'social.yt'].forEach((k, i) => set(soc[i], k));
    if (metas[1]) metas[1].innerHTML = `WhatsApp: <a href="https://wa.me/${num}" data-sck="contact.whatsLabel">${escH(sc(state, 'contact.whatsLabel'))}</a><br/>Atendimento: <span data-sck="contact.atend">${escH(sc(state, 'contact.atend'))}</span><br/><span data-sck="contact.email">${escH(sc(state, 'contact.email'))}</span>`;
    document.documentElement.dataset.preview = '1';
  }
  BRAND.supportWhatsapp = sc(state, 'contact.atend'); BRAND.email = sc(state, 'contact.email'); BRAND.pickupContact = sc(state, 'contact.retirada');
  BRAND.whatsapp = sc(state, 'contact.whatsLabel'); BRAND.whatsappLink = `https://wa.me/${num}`;
}

/* ---- Prévia ao vivo: o painel abre o site dentro de um quadro (?preview=1) e conversa com ele por mensagens. ---- */
export const IS_PREVIEW = typeof location !== 'undefined' && /[?&]preview=1\b/.test(location.search);
export const mk = (k) => (IS_PREVIEW ? ` data-sck="${k}"` : '');
export function stext(state, k, vars) { const t = escH(scFill(sc(state, k), vars)); return IS_PREVIEW ? `<span data-sck="${k}">${t}</span>` : t; }

const SECTIONS = { strip: 'Faixa de aviso', brand: 'Logo e nome do site', shelf: 'Vitrine de produtos', agenda: 'Agenda na página inicial', loja: 'Cabeçalho da página Loja', socio: 'Cabeçalho da página Seja Associado', mods: 'Cabeçalho da página Modalidades', about: 'Apresentação da atlética', dir: 'Título da diretoria', comp: 'Título das competições', social: 'Título das ações sociais', contactHead: 'Título do contato', redes: 'Redes sociais', contato: 'Contatos', footer: 'Textos do rodapé', pol: 'Textos das janelas' };
export function blockOf(k) {
  const [p, s] = k.split('.');
  if (/^hero\d$/.test(p)) return p;
  if (/^trust\d$/.test(p)) return p;
  if (p === 'social') return ['ig', 'bat', 'tt', 'yt'].includes(s) ? 'redes' : 'social';
  if (p === 'contact') return ['eyebrow', 'title'].includes(s) ? 'contactHead' : 'contato';
  return p;
}
export function blockTitle(b) { const m = b.match(/^hero(\d)$/), t = b.match(/^trust(\d)$/); return m ? `Cartão grande ${m[1]}` : t ? `Destaque ${t[1]}` : (SECTIONS[b] || b); }

/* Onde cada campo aparece: a página do site (tab) e uma frase para o painel. */
export function siteWhere(k) {
  const [p, s] = k.split('.');
  const r = (tab, label, extra = {}) => ({ tab, label, ...extra });
  let m;
  if (p === 'strip') return r('inicio', 'Faixa fixa no topo de todas as páginas');
  if (k === 'brand.logo') return r('inicio', 'Cabeçalho e rodapé, em todas as páginas');
  if (k === 'brand.tab') return r('inicio', 'Nome na aba do navegador (veja a aba desenhada acima da prévia)', { noEl: true });
  if (k === 'brand.desc') return r('inicio', 'Google e prévia de links compartilhados (não aparece na tela do site)', { noEl: true });
  if ((m = p.match(/^hero(\d)$/))) return r('inicio', `Página inicial · cartão grande ${m[1]} (${['esquerda', 'meio', 'direita'][m[1] - 1]})`);
  if ((m = p.match(/^trust(\d)$/))) return r('inicio', `Página inicial · faixa de 4 destaques (item ${m[1]})`);
  if (p === 'shelf') return r('inicio', 'Página inicial · título acima dos produtos');
  if (p === 'agenda') return r('inicio', 'Página inicial · seção de agenda');
  if (p === 'loja') return r('loja', 'Página Loja · topo');
  if (p === 'socio') return r('associado', 'Página Seja Associado · topo');
  if (p === 'mods') return r('modalidades', 'Página Modalidades · topo');
  if (p === 'about') return r('atletica', s === 'history' ? 'Página Atlética · texto da história' : 'Página Atlética · topo');
  if (p === 'dir') return r('atletica', 'Página Atlética · seção da diretoria');
  if (p === 'comp') return r('atletica', 'Página Atlética · seção de competições');
  if (p === 'social' && ['ig', 'bat', 'tt', 'yt'].includes(s)) return r('inicio', 'Rodapé · ícones de redes sociais', { foot: true });
  if (p === 'social') return r('atletica', 'Página Atlética · seção de ações sociais');
  if (p === 'contact' && ['eyebrow', 'title'].includes(s)) return r('atletica', 'Página Atlética · seção de contato');
  if (p === 'contact') return r('inicio', s === 'whats' ? 'Botão flutuante de WhatsApp e rodapé' : 'Rodapé · bloco Contato & Redes', { foot: true });
  if (p === 'footer') return r('inicio', 'Rodapé de todas as páginas', { foot: true });
  if (p === 'pol') return r('inicio', `Janela "${POLICIES[s]?.title || s}" (abre pelos links do rodapé)`, { policy: s });
  return r('inicio', '');
}


/* ---- Listas editáveis (fotos e cartões que a diretoria pode adicionar, remover, reordenar e trocar) ---- */
const F = (k, label, type = 'text', extra = {}) => ({ k, label, type, ...extra });
export const SITE_LISTS = {
  cat: { label: 'Cartões de categoria (página inicial)', one: 'cartão', tab: 'inicio', fields: [F('title', 'Título'), F('sub', 'Texto pequeno'), F('img', 'Foto', 'image'), F('go', 'Categoria da loja que abre', 'text', { hint: 'Ex.: Cropped, Bandana, Camiseta e abadá.' })],
    def: () => [{ title: 'Bandanas Metralha', sub: 'Azul e Vermelho 60x60cm', img: '', go: 'Bandana' }, { title: 'Coleção Summer & Tardezinha', sub: 'Biquínis, Shorts, Leques e mais', img: '', go: 'Kit Tardezinha' }, { title: 'Camisetas Metralha', sub: 'Oversized 2026 & Intermed', img: '', go: 'Camiseta e abadá' }, { title: 'Croppeds Metralha', sub: 'Babytee & Oversized 100% Algodão', img: '', go: 'Cropped' }] },
  dir: { label: 'Fotos da diretoria (carrossel)', one: 'foto', tab: 'atletica', fields: [F('img', 'Foto', 'image')], def: () => DIRETORIA_IMAGES.map(img => ({ img })) },
  comp: { label: 'Competições', one: 'competição', tab: 'atletica', fields: [F('name', 'Nome'), F('when', 'Quando'), F('text', 'Texto', 'area'), F('img', 'Logo ou foto', 'image')], def: () => ABOUT.competitions.map(c => ({ name: c.name, when: c.when, text: c.text, img: c.img || '', ico: c.ico })) },
  soc: { label: 'Ações sociais', one: 'ação', tab: 'atletica', fields: [F('name', 'Nome'), F('text', 'Texto', 'area'), F('img', 'Foto', 'image')], def: () => ABOUT.socialActions.map(a => ({ name: a.name, text: a.text, img: a.img || '' })) },
  inst: { label: 'Instrumentos da Bateria', one: 'instrumento', tab: 'modalidades', fields: [F('name', 'Nome do instrumento', 'text', { hint: 'O nome precisa ser igual ao usado nos naipes para a contagem de ritmistas.' }), F('img', 'Foto', 'image')], def: () => BATERIA.instruments.map(i => ({ ...i })) },
  hinos: { label: 'Hinos da Bateria', one: 'hino', tab: 'modalidades', fields: [F('name', 'Nome'), F('src', 'Link do áudio (mp3)', 'url')], def: () => BATERIA.hinos.map(i => ({ ...i })) },
  gal: { label: 'Galeria de apresentações da Bateria', one: 'foto', tab: 'modalidades', fields: [F('img', 'Foto', 'image')], def: () => BATERIA.gallery.map(img => ({ img })) }
};
export const slist = (state, id) => { const o = state?.siteLists?.[id]; return Array.isArray(o) ? o : SITE_LISTS[id].def().map(x => ({ ...x })); };
export const slistIsSet = (state, id) => Array.isArray(state?.siteLists?.[id]);
export const lmk = (id, i) => (IS_PREVIEW ? ` data-sck="L:${id}:${i}"` : '');
export const emk = (kind, id) => (IS_PREVIEW ? ` data-sck="E:${kind}:${id}"` : '');
/* Enquadramento de uma foto: pos = "x% y%", fit = "contain" para mostrar inteira. */
export const fxImg = (o) => { const f = []; if (o?.fit === 'contain') f.push('object-fit:contain', 'background:#150c3d'); else if (o?.pos) f.push(`object-position:${String(o.pos).replace(/[^0-9% .-]/g, '')}`); return f.length ? ` style="${f.join(';')}"` : ''; };
export const fxBg = (o) => { const f = []; if (o?.fit === 'contain') f.push('background-size:contain', 'background-repeat:no-repeat', 'background-color:#150c3d'); else if (o?.pos) f.push(`background-position:${String(o.pos).replace(/[^0-9% .-]/g, '')}`); return f.join(';'); };
/* Foto de campo do Meu Site com enquadramento guardado ao lado (chave@pos, chave@fit). */
export const fxKey = (state, k) => ({ pos: state?.siteContent?.[k + '@pos'], fit: state?.siteContent?.[k + '@fit'] });
