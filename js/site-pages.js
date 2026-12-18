/* Construtor do site: menu (abas), páginas novas e blocos. Usado pelo site público (desenha) e pelo painel (edita).
   state.siteNav    = [{ id, label?, hidden?, kind?: 'page'|'link', url? }]  (ordem do menu; ausente = padrão)
   state.sitePages  = [{ id, title, blocks: [bloco] }]                       (páginas criadas na mão)
   state.siteExtra  = { [abaId]: { top: [bloco], bottom: [bloco] } }          (blocos extras em páginas que já existem)
   state.siteHome   = { order: [ids], hidden: { id: true } }                  (seções da página inicial) */
import { esc } from './store.js';
import { IS_PREVIEW, fxImg, fxBg } from './site-content.js';

export const NAV_DEFAULT = [
  { id: 'inicio', label: 'Início' }, { id: 'loja', label: 'Loja' }, { id: 'associado', label: 'Seja Associado' }, { id: 'eventos', label: 'Eventos' },
  { id: 'viagens', label: 'Minhas Viagens' }, { id: 'modalidades', label: 'Modalidades' }, { id: 'atletica', label: 'Atlética' }
];
export const HOME_SECTIONS = [{ id: 'hero', label: 'Três cartões grandes' }, { id: 'trust', label: 'Faixa de 4 destaques' }, { id: 'shelf', label: 'Vitrine de produtos' }, { id: 'agenda', label: 'Agenda (próximos rolês)' }, { id: 'cats', label: 'Cartões de categorias' }];
const isBuiltin = (id) => NAV_DEFAULT.some(n => n.id === id);
export const isBuiltinTab = isBuiltin;
export const uid = (p = 'x') => p + Math.random().toString(36).slice(2, 8);

/* Itens do menu na ordem escolhida: os originais + páginas e links criados. */
export function navItems(state) {
  const saved = Array.isArray(state?.siteNav) ? state.siteNav : null;
  const pages = state?.sitePages || [];
  const out = []; const seen = new Set();
  const make = (s) => {
    if (isBuiltin(s.id)) { const d = NAV_DEFAULT.find(n => n.id === s.id); return { id: s.id, label: s.label || d.label, hidden: !!s.hidden, builtin: true, orig: d.label }; }
    if (s.kind === 'link') return { id: s.id, label: s.label || 'Link', hidden: !!s.hidden, kind: 'link', url: s.url || '' };
    const pg = pages.find(p => p.id === s.id); if (!pg) return null;
    return { id: s.id, label: s.label || pg.title, hidden: !!s.hidden, kind: 'page' };
  };
  (saved || []).forEach(s => { const m = s && make(s); if (m && !seen.has(m.id)) { seen.add(m.id); out.push(m); } });
  NAV_DEFAULT.forEach(d => { if (!seen.has(d.id)) { seen.add(d.id); out.push(make({ id: d.id })); } });
  pages.forEach(p => { if (!seen.has(p.id)) { seen.add(p.id); out.push(make({ id: p.id })); } });
  return out;
}
export const findPage = (state, id) => (state?.sitePages || []).find(p => p.id === id) || null;
export const homeOrder = (state) => {
  const o = (state?.siteHome?.order || []).filter(id => HOME_SECTIONS.some(h => h.id === id));
  HOME_SECTIONS.forEach(h => { if (!o.includes(h.id)) o.push(h.id); });
  return o;
};
export const extraOf = (state, tab) => state?.siteExtra?.[tab] || { top: [], bottom: [] };

/* ---- Tipos de bloco ---- */
const F = (k, l, t = 'text', x = {}) => ({ k, l, t, ...x });
const LINK = F('link', 'Para onde leva', 'link');
export const BLOCK_TYPES = {
  titulo: { label: 'Título de seção', icon: '🔤', def: { eyebrow: 'NOVA SEÇÃO', title: 'Título da seção', sub: '' }, fields: [F('eyebrow', 'Etiqueta pequena'), F('title', 'Título'), F('sub', 'Texto de apoio', 'area')] },
  texto: { label: 'Texto', icon: '📝', def: { title: '', text: 'Escreva aqui o seu texto. Separe os parágrafos com uma linha em branco.' }, fields: [F('title', 'Título (opcional)'), F('text', 'Texto', 'area')] },
  imagem: { label: 'Foto grande', icon: '🖼️', def: { img: '', caption: '' }, fields: [F('img', 'Foto', 'image'), F('caption', 'Legenda (opcional)'), LINK] },
  fototexto: { label: 'Foto ao lado de texto', icon: '🧩', def: { img: '', title: 'Título', text: 'Texto ao lado da foto.', btn: '', side: 'left' }, fields: [F('img', 'Foto', 'image'), F('title', 'Título'), F('text', 'Texto', 'area'), F('btn', 'Texto do botão (opcional)'), LINK, F('side', 'Foto fica', 'select', { opts: [['left', 'à esquerda'], ['right', 'à direita']] })] },
  galeria: { label: 'Galeria de fotos', icon: '🗂️', def: { title: '', photos: [] }, fields: [F('title', 'Título (opcional)'), F('photos', 'Fotos da galeria', 'photos')] },
  card: { label: 'Cartão (3 por linha)', icon: '🃏', def: { img: '', title: 'Título do cartão', text: 'Texto do cartão.' }, fields: [F('img', 'Foto', 'image'), F('title', 'Título'), F('text', 'Texto', 'area'), LINK] },
  banner: { label: 'Faixa com foto de fundo', icon: '🎯', def: { img: '', title: 'Título da faixa', sub: '', btn: '' }, fields: [F('img', 'Foto de fundo', 'image'), F('title', 'Título'), F('sub', 'Texto', 'area'), F('btn', 'Texto do botão (opcional)'), LINK] },
  botao: { label: 'Botão', icon: '🔘', def: { btn: 'Clique aqui', align: 'center' }, fields: [F('btn', 'Texto do botão'), LINK, F('align', 'Posição', 'select', { opts: [['left', 'esquerda'], ['center', 'centro'], ['right', 'direita']] })] },
  video: { label: 'Vídeo (YouTube)', icon: '▶️', def: { title: '', url: '' }, fields: [F('title', 'Título (opcional)'), F('url', 'Link do vídeo no YouTube', 'url')] },
  produtos: { label: 'Vitrine de produtos', icon: '🛍️', def: { title: 'Produtos', cat: '', n: 4 }, fields: [F('title', 'Título'), F('cat', 'Categoria (vazio = destaques)'), F('n', 'Quantos mostrar', 'num')] },
  eventos: { label: 'Próximos eventos', icon: '🎟️', def: { title: 'Próximos eventos', n: 3 }, fields: [F('title', 'Título'), F('n', 'Quantos mostrar', 'num')] },
  viagens: { label: 'Próximas viagens', icon: '🚌', def: { title: 'Próximas viagens', n: 3 }, fields: [F('title', 'Título'), F('n', 'Quantos mostrar', 'num')] },
  planos: { label: 'Planos de sócio', icon: '🦁', def: { title: 'Seja associado' }, fields: [F('title', 'Título')] },
  espaco: { label: 'Espaço em branco', icon: '↕️', def: { h: 40 }, fields: [F('h', 'Altura (px)', 'num')] }
};
export const newBlock = (type) => ({ id: uid('b'), type, ...JSON.parse(JSON.stringify(BLOCK_TYPES[type].def)) });
export function blockSummary(b) {
  const T = BLOCK_TYPES[b.type]; if (!T) return 'Bloco';
  const t = b.title || b.eyebrow || b.btn || b.caption || (b.type === 'texto' ? String(b.text || '').slice(0, 40) : '') || (b.type === 'galeria' ? `${(b.photos || []).length} foto(s)` : '');
  return `${T.icon} ${T.label}${t ? ' · ' + String(t).slice(0, 40) : ''}`;
}

/* ---- Desenho público ---- */
const paras = (s) => String(s || '').split(/\n\s*\n/).map(x => x.trim()).filter(Boolean).map(x => `<p>${esc(x).replace(/\n/g, '<br/>')}</p>`).join('');
export function btnHtml(label, link, cls = 'sf-btn sf-btn-primary', waUrl = '') {
  if (!label) return '';
  const l = String(link || '');
  if (l.startsWith('tab:')) return `<button type="button" class="${cls}" data-sf-tab="${esc(l.slice(4))}">${esc(label)}</button>`;
  if (l === 'wa') return `<a class="${cls}" href="${esc(waUrl)}" target="_blank" rel="noopener">${esc(label)}</a>`;
  if (/^https?:\/\//i.test(l)) return `<a class="${cls}" href="${esc(l)}" target="_blank" rel="noopener">${esc(label)}</a>`;
  return `<span class="${cls}">${esc(label)}</span>`;
}
const wrapLink = (inner, link, waUrl) => {
  const l = String(link || '');
  if (l.startsWith('tab:')) return `<div data-sf-tab="${esc(l.slice(4))}" style="cursor:pointer;">${inner}</div>`;
  if (l === 'wa') return `<a href="${esc(waUrl)}" target="_blank" rel="noopener" style="display:block;">${inner}</a>`;
  if (/^https?:\/\//i.test(l)) return `<a href="${esc(l)}" target="_blank" rel="noopener" style="display:block;">${inner}</a>`;
  return inner;
};
const ytId = (u) => { const m = String(u || '').match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/); return m ? m[1] : ''; };
const mkB = (key) => (IS_PREVIEW ? ` data-sck="${key}"` : '');
const head = (eb, t, sub) => `${(eb || t || sub) ? `<div class="sf-heading">${eb ? `<div class="sf-eyebrow">${esc(eb)}</div>` : ''}${t ? `<h2>${esc(t)}</h2>` : ''}${sub ? `<p>${esc(sub)}</p>` : ''}</div>` : ''}`;

/* fn: { wa, products(b), events(b), trips(b), plans(b) } vem do site (precisa dos cartões que já existem lá). */
export function blockHtml(b, key, fn) {
  const m = mkB(key); const T = BLOCK_TYPES[b.type]; if (!T) return '';
  const sec = (inner, cls = '') => `<section class="sf-section blk blk-${b.type} ${cls}"${m}><div class="sf-container">${inner}</div></section>`;
  switch (b.type) {
    case 'titulo': return sec(head(b.eyebrow, b.title, b.sub));
    case 'texto': return sec(`${b.title ? `<div class="sf-heading" style="text-align:left;"><h2>${esc(b.title)}</h2></div>` : ''}<div class="sf-card sf-about">${paras(b.text)}</div>`);
    case 'imagem': return sec(wrapLink(`<figure class="blk-fig">${b.img ? `<img src="${esc(b.img)}" alt="${esc(b.caption || '')}"${fxImg(b)}/>` : '<div class="blk-empty">🖼️ Clique aqui e escolha uma foto</div>'}${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}</figure>`, b.link, fn.wa));
    case 'fototexto': return sec(`<div class="blk-split ${b.side === 'right' ? 'right' : ''}"><div class="blk-split-img">${b.img ? `<img src="${esc(b.img)}" alt=""${fxImg(b)}/>` : '<div class="blk-empty">🖼️ Escolha uma foto</div>'}</div><div class="blk-split-txt">${b.title ? `<h2>${esc(b.title)}</h2>` : ''}${paras(b.text)}${btnHtml(b.btn, b.link, 'sf-btn sf-btn-primary', fn.wa)}</div></div>`);
    case 'galeria': return sec(`${head('', b.title, '')}<div class="sf-gallery sf-gallery-src" data-gallery="${esc(JSON.stringify(b.photos || []))}">${(b.photos || []).map(p => `<img src="${esc(p)}" alt="" loading="lazy"/>`).join('') || '<div class="blk-empty">🗂️ Adicione fotos à galeria</div>'}</div>`);
    case 'card': return sec(wrapLink(`<div class="sf-card sf-social blk-cardbox">${b.img ? `<img src="${esc(b.img)}" alt="" loading="lazy"${fxImg(b)}/>` : ''}<strong>${esc(b.title)}</strong><p>${esc(b.text)}</p></div>`, b.link, fn.wa), 'blk-card');
    case 'banner': return `<section class="blk blk-banner"${m}><div class="blk-banner-in" style="${b.img ? `background-image:linear-gradient(90deg,rgba(21,12,61,.85),rgba(21,12,61,.35)),url('${esc(b.img)}');${fxBg(b)}` : ''}"><div class="sf-container"><h2>${esc(b.title)}</h2>${b.sub ? `<p>${esc(b.sub)}</p>` : ''}${btnHtml(b.btn, b.link, 'sf-btn sf-btn-primary', fn.wa)}</div></div></section>`;
    case 'botao': return sec(`<div style="text-align:${b.align || 'center'}">${btnHtml(b.btn, b.link, 'sf-btn sf-btn-primary', fn.wa) || '<span class="blk-empty">🔘 Escolha o destino do botão</span>'}</div>`);
    case 'video': { const id = ytId(b.url); return sec(`${head('', b.title, '')}${id ? `<div class="blk-video"><iframe src="https://www.youtube.com/embed/${id}" title="Vídeo" allowfullscreen loading="lazy"></iframe></div>` : '<div class="blk-empty">▶️ Cole o link do vídeo do YouTube</div>'}`); }
    case 'produtos': return sec(`${head('', b.title, '')}${fn.products(b)}`);
    case 'eventos': return sec(`${head('', b.title, '')}${fn.events(b)}`);
    case 'viagens': return sec(`${head('', b.title, '')}${fn.trips(b)}`);
    case 'planos': return sec(`${head('', b.title, '')}${fn.plans(b)}`);
    case 'espaco': return `<div class="blk blk-espaco"${m} style="height:${Math.max(0, Math.min(400, Number(b.h) || 40))}px"></div>`;
  }
  return '';
}
/* Vários cartões seguidos viram uma grade de 3 por linha. */
export function blocksHtml(list, keyOf, fn) {
  let out = '', run = [];
  const flush = () => { if (run.length) { out += `<section class="sf-section blk-cards"><div class="sf-container"><div class="sf-grid-3">${run.join('')}</div></div></section>`; run = []; } };
  (list || []).forEach((b, i) => {
    if (b.hidden) return;
    if (b.type === 'card') { const T = blockHtml(b, keyOf(i), fn).replace(/^<section[^>]*>(<div class="sf-container">)?/, '').replace(/(<\/div>)?<\/section>$/, ''); run.push(IS_PREVIEW ? `<div data-sck="${keyOf(i)}">${T}</div>` : T); return; }
    flush(); out += blockHtml(b, keyOf(i), fn);
  });
  flush(); return out;
}

/* ---- Edição do menu, páginas e blocos (usado pelo painel) ---- */
export function ensureNav(state) {
  if (!Array.isArray(state.siteNav)) state.siteNav = navItems(state).map(n => { const o = { id: n.id, label: n.label }; if (n.hidden) o.hidden = true; if (n.kind) o.kind = n.kind; if (n.url) o.url = n.url; return o; });
  const have = new Set(state.siteNav.map(n => n.id));
  navItems(state).forEach(n => { if (!have.has(n.id)) state.siteNav.push({ id: n.id, label: n.label, kind: n.kind, url: n.url }); });
  return state.siteNav;
}
export function moveNav(state, id, dir) {
  const nav = ensureNav(state), vis = navItems(state).map(n => n.id);
  const i = nav.findIndex(n => n.id === id), j = i + dir; if (i < 0 || j < 0 || j >= nav.length) return false;
  [nav[i], nav[j]] = [nav[j], nav[i]]; return true;
}
export function toggleNav(state, id) { const o = ensureNav(state).find(n => n.id === id); if (!o) return; if (o.hidden) delete o.hidden; else o.hidden = true; }
export function addPage(state, title = 'Nova página') {
  const id = uid('p'); state.sitePages = state.sitePages || []; state.sitePages.push({ id, title, blocks: [] });
  ensureNav(state); return id;
}
export function addLink(state, label = 'Novo link', url = 'https://') {
  const id = uid('l'); ensureNav(state).push({ id, label, kind: 'link', url }); return id;
}
export function delNav(state, id) {
  if (isBuiltin(id)) return;
  state.siteNav = ensureNav(state).filter(n => n.id !== id);
  state.sitePages = (state.sitePages || []).filter(p => p.id !== id);
}
export function blockList(state, page, where, create = false) {
  if (where === 'blocks') return findPage(state, page)?.blocks || null;
  if (!create) return state.siteExtra?.[page]?.[where] || null;
  state.siteExtra = state.siteExtra || {}; const e = (state.siteExtra[page] = state.siteExtra[page] || { top: [], bottom: [] });
  e[where] = e[where] || []; return e[where];
}
export function moveHome(state, id, dir) {
  const o = homeOrder(state), i = o.indexOf(id), j = i + dir; if (i < 0 || j < 0 || j >= o.length) return;
  [o[i], o[j]] = [o[j], o[i]]; state.siteHome = state.siteHome || {}; state.siteHome.order = o;
}
export function toggleHome(state, id) { state.siteHome = state.siteHome || {}; const h = (state.siteHome.hidden = state.siteHome.hidden || {}); if (h[id]) delete h[id]; else h[id] = true; }
