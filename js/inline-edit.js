/* Edição rápida do "Meu Site": ao clicar em algo na prévia, aparece aqui o que dá para mudar (texto, foto, enquadramento, lista).
   Marcadores da prévia:  chave simples (texto do site) · L:lista:posição (item de lista) · E:tipo:id (produto, plano, modalidade, viagem, evento). */
import { esc } from './store.js';
import { compressImage } from './ui.js';
import { SITE_FIELD, SITE_LISTS, sc, scIsSet, slist, slistIsSet, siteWhere } from './site-content.js';
import { BLOCK_TYPES, findPage, navItems, isBuiltinTab, blockSummary, delNav, uid } from './site-pages.js';

const F = (k, l, t = 'text', x = {}) => ({ k, l, t, ...x });
export const KINDS = {
  prod: { coll: 'products', label: 'Produto', route: '#/lojinha', fields: [F('name', 'Nome'), F('price', 'Preço (R$)', 'num'), F('description', 'Descrição', 'area'), F('images', 'Fotos do produto', 'photos')] },
  plan: { coll: 'plans', label: 'Plano de sócio', route: '#/membros', fields: [F('name', 'Nome'), F('price', 'Preço (R$)', 'num'), F('img', 'Foto do plano', 'image', { pos: 'imagePos', fit: 'imageFit' })] },
  sport: { coll: 'sports', label: 'Modalidade', route: '#/esportes', fields: [F('name', 'Nome'), F('description', 'Descrição', 'area'), F('image', 'Foto de capa', 'image', { pos: 'imagePos', fit: 'imageFit' }), F('photos', 'Galeria de fotos', 'photos')] },
  trip: { coll: 'trips', label: 'Viagem', route: '#/viagens', fields: [F('name', 'Nome'), F('description', 'Descrição', 'area'), F('image', 'Foto de capa', 'image', { pos: 'imagePos', fit: 'imageFit' }), F('photos', 'Fotos da viagem', 'photos')] },
  event: { coll: 'events', label: 'Evento', route: '#/eventos', fields: [F('name', 'Nome'), F('description', 'Descrição', 'area'), F('image', 'Cartaz do evento', 'image', { pos: 'imagePos', fit: 'imageFit' })] }
};

/* ---- Acesso uniforme aos dados de cada tipo de marcador ---- */
export function parseRef(key) {
  const p = String(key).split(':');
  if (p[0] === 'L' && SITE_LISTS[p[1]]) return { type: 'L', id: p[1], i: Math.max(0, Number(p[2]) || 0) };
  if (p[0] === 'E' && KINDS[p[1]]) return { type: 'E', kind: p[1], id: p.slice(2).join(':') };
  if (p[0] === 'B' && p.length === 4) return { type: 'B', page: p[1], where: p[2], i: Math.max(0, Number(p[3]) || 0) };
  if (p[0] === 'N' && p[1]) return { type: 'N', id: p.slice(1).join(':') };
  if (SITE_FIELD[key]) return { type: 'K', k: key };
  return null;
}
function access(state, ref) {
  if (ref.type === 'K') {
    const f = SITE_FIELD[ref.k]; state.siteContent = state.siteContent || {};
    return { get: (p) => (p === 'v' ? sc(state, ref.k) : state.siteContent[ref.k + '@' + p]), set: (p, v) => { const kk = p === 'v' ? ref.k : ref.k + '@' + p; if (v === '' || v == null || (p === 'v' && v === f.def)) delete state.siteContent[kk]; else state.siteContent[kk] = v; } };
  }
  if (ref.type === 'L') {
    const mat = () => { state.siteLists = state.siteLists || {}; if (!Array.isArray(state.siteLists[ref.id])) state.siteLists[ref.id] = slist(state, ref.id); return state.siteLists[ref.id]; };
    return { arr: mat, get: (p) => slist(state, ref.id)[ref.i]?.[p], set: (p, v) => { const a = mat(); if (!a[ref.i]) return; if (v === '' || v == null) delete a[ref.i][p]; else a[ref.i][p] = v; } };
  }
  if (ref.type === 'B') {
    const arr = ref.where === 'blocks' ? findPage(state, ref.page)?.blocks : state.siteExtra?.[ref.page]?.[ref.where]; const b = arr?.[ref.i]; if (!b) return null;
    return { arr: () => arr, block: b, get: (p) => b[p], set: (p, v) => { if (v === '' || v == null) delete b[p]; else b[p] = v; } };
  }
  if (ref.type === 'N') {
    const nav = (state.siteNav = Array.isArray(state.siteNav) ? state.siteNav : navItems(state).map(n => ({ id: n.id, label: n.label, hidden: n.hidden || undefined, kind: n.kind, url: n.url })));
    const it = navItems(state).find(n => n.id === ref.id); if (!it) return null;
    let o = nav.find(n => n.id === ref.id); if (!o) { o = { id: it.id, label: it.label, kind: it.kind, url: it.url }; nav.push(o); }
    return { nav, item: it, get: (p) => (p === 'label' ? it.label : p === 'url' ? it.url : p === 'hidden' ? it.hidden : undefined), set: (p, v) => { if (v === '' || v == null || v === false) delete o[p]; else o[p] = v; if (p === 'label') { const pg = findPage(state, ref.id); if (pg) pg.title = v || pg.title; } } };
  }
  const e = (state[KINDS[ref.kind].coll] || []).find(x => String(x.id) === String(ref.id));
  if (!e) return null;
  return { get: (p) => e[p], set: (p, v) => { if (v === '' || v == null) delete e[p]; else e[p] = v; } };
}

/* ---- Pedaços de tela ---- */
const imgBox = (src, pos, fit) => {
  const [x, y] = String(pos || '50% 50%').split(/\s+/).map(v => parseFloat(v)); const px = isNaN(x) ? 50 : x, py = isNaN(y) ? 50 : y;
  return `<div class="ie-box ${fit === 'contain' ? 'is-contain' : ''}" data-ie-focus>${src ? `<img src="${esc(src)}" alt="" style="${fit === 'contain' ? 'object-fit:contain' : `object-position:${px}% ${py}%`}"/>` : '<span class="text-dim">Sem foto própria</span>'}${src && fit !== 'contain' ? `<i class="ie-dot" style="left:${px}%;top:${py}%"></i>` : ''}</div>`;
};
function imageW(a, f, label, orig) {
  const v = a.get(f.pk || 'v'); const pos = f.pos ? a.get(f.pos) : a.get('pos'); const fit = f.fit ? a.get(f.fit) : a.get('fit');
  const P = f.pk || f.k;
  return `<div class="ie-f" data-ie-prop="${P}"><div class="ie-lab">${esc(label)}</div>${imgBox(v || orig, pos, fit)}
    <div class="ie-act"><label class="btn btn-sm btn-primary">📷 Trocar foto<input type="file" accept="image/*" data-ie-file hidden/></label>
    <button class="btn btn-sm btn-outline" data-ie-act="url">🔗 Colar link</button>
    <button class="btn btn-sm btn-outline" data-ie-act="fit">${fit === 'contain' ? '▣ Preencher o quadro' : '◧ Mostrar inteira'}</button>
    ${v ? '<button class="btn btn-sm btn-ghost" data-ie-act="clear">↺ Voltar ao original</button>' : ''}</div>
    ${v || orig ? `<div class="ie-hint">${fit === 'contain' ? 'A foto aparece inteira.' : 'Clique na foto acima para escolher a parte que sempre aparece (enquadramento).'}</div>` : ''}</div>`;
}
function photosW(a, f) {
  const arr = Array.isArray(a.get(f.k)) ? a.get(f.k) : [];
  return `<div class="ie-f" data-ie-prop="${f.k}"><div class="ie-lab">${esc(f.l)} <span class="text-dim">(${arr.length})</span></div>
    <div class="ie-photos">${arr.map((s, i) => `<div class="ie-ph" data-i="${i}"><img src="${esc(s)}" alt=""/><div><button data-ie-act="ph-left" title="Mover para trás">◀</button><button data-ie-act="ph-right" title="Mover para frente">▶</button><button data-ie-act="ph-del" title="Remover">✕</button></div></div>`).join('') || '<span class="text-dim">Nenhuma foto ainda.</span>'}</div>
    <div class="ie-act"><label class="btn btn-sm btn-primary">＋ Adicionar fotos<input type="file" accept="image/*" multiple data-ie-file hidden/></label><button class="btn btn-sm btn-outline" data-ie-act="ph-url">🔗 Adicionar por link</button></div></div>`;
}
function selectW(a, f, state) {
  const v = a.get(f.k) || '';
  if (f.t === 'link') {
    const mode = v.startsWith('tab:') ? v : v === 'wa' ? 'wa' : /^https?:\/\//i.test(v) ? 'url' : '';
    const opts = [['', 'Sem link'], ...navItems(state).filter(n => n.kind !== 'link').map(n => [`tab:${n.id}`, `Abrir a aba “${n.label}”`]), ['wa', 'Abrir o WhatsApp da atlética'], ['url', 'Abrir outro endereço (link)']];
    return `<div class="ie-f" data-ie-prop="${f.k}"><div class="ie-lab">${esc(f.l)}</div><select class="input" data-ie-sel>${opts.map(([o, l]) => `<option value="${esc(o)}" ${o === mode ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${mode === 'url' ? `<input class="input" style="margin-top:6px;" type="url" value="${esc(v)}" placeholder="https://" data-ie-in/>` : ''}</div>`;
  }
  return `<div class="ie-f" data-ie-prop="${f.k}"><div class="ie-lab">${esc(f.l)}</div><select class="input" data-ie-sel>${(f.opts || []).map(([o, l]) => `<option value="${esc(o)}" ${o === (v || f.opts[0][0]) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
}
function fieldW(a, f, orig, state) {
  if (f.t === 'link' || f.t === 'select') return selectW(a, f, state);
  if (f.t === 'image') return imageW(a, f, f.l, orig);
  if (f.t === 'photos') return photosW(a, f);
  const v = a.get(f.k);
  if (f.t === 'area') return `<div class="ie-f" data-ie-prop="${f.k}"><div class="ie-lab">${esc(f.l)}</div><textarea class="input" rows="4" data-ie-in>${esc(v ?? '')}</textarea></div>`;
  return `<div class="ie-f" data-ie-prop="${f.k}"><div class="ie-lab">${esc(f.l)}</div><input class="input" type="${f.t === 'num' ? 'number' : f.t === 'url' ? 'url' : 'text'}" ${f.t === 'num' ? 'step="0.01" min="0"' : ''} value="${esc(v ?? '')}" data-ie-in/>${f.hint ? `<div class="ie-hint">${esc(f.hint)}</div>` : ''}</div>`;
}

/* ---- Painel ---- */
export function quickHtml(state, ref) {
  if (!ref) return '';
  const a = access(state, ref);
  if (!a) return `<div class="ie-card"><div class="ie-top"><strong>Item não encontrado</strong><button class="btn btn-sm btn-ghost" data-ie-act="close">✕</button></div><p class="text-dim">Esse item foi removido ou ainda não existe.</p></div>`;
  let title, body = '', foot = '';
  if (ref.type === 'K') {
    const f = SITE_FIELD[ref.k]; title = f.label;
    if (f.type === 'image') body = imageW(a, { k: ref.k, pk: 'v' }, 'Foto', '');
    else if (f.type === 'toggle') body = `<label class="switch"><input type="checkbox" data-ie-chk ${sc(state, ref.k) ? 'checked' : ''}/><span class="switch-track"></span></label> <span>Mostrar</span>`;
    else body = fieldW({ get: (p) => (p === 'v' ? (scIsSet(state, ref.k) ? sc(state, ref.k) : '') : a.get(p)), set: a.set }, { k: 'v', t: f.type === 'area' ? 'area' : f.type, l: f.type === 'area' ? 'Texto' : 'Texto' });
    if ((f.type === 'text' || f.type === 'area' || f.type === 'url') && f.def) body += `<div class="ie-hint">Em branco, vale o original: “${esc(String(f.def).slice(0, 120))}${String(f.def).length > 120 ? '…' : ''}”</div>`;
    foot = `<span class="text-dim">📍 ${esc(siteWhere(ref.k).label)}</span>${scIsSet(state, ref.k) ? '<button class="btn btn-sm btn-ghost" data-ie-act="reset">↺ Restaurar original</button>' : ''}`;
  } else if (ref.type === 'L') {
    const L = SITE_LISTS[ref.id], arr = slist(state, ref.id), it = arr[ref.i] || {};
    title = `${L.label}`;
    const chips = `<div class="ie-chips">${arr.map((x, i) => `<button class="ie-chip ${i === ref.i ? 'on' : ''}" data-ie-act="goto" data-i="${i}">${i + 1}</button>`).join('')}<button class="ie-chip add" data-ie-act="add" title="Adicionar ${esc(L.one)}">＋</button></div>`;
    body = `${chips}<div class="ie-sub">${esc(L.one[0].toUpperCase() + L.one.slice(1))} ${ref.i + 1} de ${arr.length}</div>${arr.length ? L.fields.map(f => fieldW(a, f.type ? { ...f, k: f.k, l: f.label, t: f.type, pk: f.k } : f, '', state)).join('') : '<p class="text-dim">Lista vazia. Use ＋ para adicionar.</p>'}`;
    foot = `<span><button class="btn btn-sm btn-outline" data-ie-act="up" ${ref.i === 0 ? 'disabled' : ''}>↑ Subir</button> <button class="btn btn-sm btn-outline" data-ie-act="down" ${ref.i >= arr.length - 1 ? 'disabled' : ''}>↓ Descer</button> <button class="btn btn-sm btn-danger" data-ie-act="del">🗑 Remover este</button></span>${slistIsSet(state, ref.id) ? '<button class="btn btn-sm btn-ghost" data-ie-act="reset">↺ Voltar à lista original</button>' : ''}`;
  } else if (ref.type === 'B') {
    const arr = a.arr(), b = a.block, T = BLOCK_TYPES[b.type];
    title = `${T.icon} ${T.label}`;
    body = T.fields.map(f => fieldW(a, { ...f, pk: f.k }, '', state)).join('');
    foot = `<span><button class="btn btn-sm btn-outline" data-ie-act="bup" ${ref.i === 0 ? 'disabled' : ''}>↑ Subir</button> <button class="btn btn-sm btn-outline" data-ie-act="bdown" ${ref.i >= arr.length - 1 ? 'disabled' : ''}>↓ Descer</button> <button class="btn btn-sm btn-outline" data-ie-act="bdup">⧉ Duplicar</button> <button class="btn btn-sm btn-danger" data-ie-act="bdel">🗑 Remover bloco</button></span><label class="ie-vis"><input type="checkbox" data-ie-vis ${b.hidden ? '' : 'checked'}/> Visível no site</label>`;
  } else if (ref.type === 'N') {
    const it = a.item; title = `Aba “${it.label}”`;
    body = fieldW(a, F('label', 'Nome da aba'), '', state) + (it.kind === 'link' ? fieldW(a, F('url', 'Endereço do link (https://…)', 'url'), '', state) : '');
    foot = `<label class="ie-vis"><input type="checkbox" data-ie-vis ${it.hidden ? '' : 'checked'}/> Aparece no menu</label>${it.builtin ? '<span class="text-dim">Aba original: só dá para renomear, ocultar e mudar de lugar.</span>' : '<button class="btn btn-sm btn-danger" data-ie-act="ndel">🗑 Excluir esta aba</button>'}`;
  } else {
    const K = KINDS[ref.kind]; const e = (state[K.coll] || []).find(x => String(x.id) === String(ref.id));
    title = `${K.label}: ${e?.name || ''}`;
    body = K.fields.map(f => fieldW(a, { ...f, pk: f.k }, '', state)).join('');
    foot = `<a class="btn btn-sm btn-outline" href="${K.route}" data-ie-act="open">Abrir tudo deste item no painel →</a>`;
  }
  return `<div class="ie-card"><div class="ie-top"><strong>✏️ ${esc(title)}</strong><button class="btn btn-sm btn-ghost" data-ie-act="close" title="Fechar">✕</button></div><div class="ie-body">${body}</div><div class="ie-foot">${foot}</div></div>`;
}

/* ctx: { state, host (elemento do painel), save(persist:boolean), redraw(), toast, ref() devolve o marcador aberto, setRef(key) } */
export function bindQuick(host, ctx) {
  const cur = () => ctx.ref();
  const A = () => { const r = cur(); return r ? { r, a: access(ctx.state, r) } : null; };
  const propOf = (el) => el.closest('[data-ie-prop]')?.dataset.ieProp;
  const setImg = (x, el, val) => { const p = propOf(el); x.a.set(p === 'v' ? 'v' : p, val); };
  const imgProps = (x, el) => {
    const p = propOf(el); let f = null;
    if (x.r.type === 'E') f = KINDS[x.r.kind].fields.find(q => q.k === p);
    return { p, pos: f?.pos || (x.r.type === 'K' ? 'pos' : 'pos'), fit: f?.fit || (x.r.type === 'K' ? 'fit' : 'fit') };
  };
  host.addEventListener('input', (e) => {
    const el = e.target.closest('[data-ie-in]'); const x = A(); if (!el || !x) return;
    const p = propOf(el); let v = el.value; if (el.type === 'number') v = v === '' ? '' : Number(v);
    x.a.set(p, v); ctx.save(false);
  });
  host.addEventListener('change', async (e) => {
    const x = A(); if (!x) return;
    const sel = e.target.closest('[data-ie-sel]');
    if (sel) { const p = propOf(sel); let v = sel.value; if (v === 'url') v = 'https://'; x.a.set(p, v); return ctx.save(true, true); }
    const vis = e.target.closest('[data-ie-vis]');
    if (vis) { x.a.set('hidden', vis.checked ? '' : true); return ctx.save(true, true); }
    const chk = e.target.closest('[data-ie-chk]'); if (chk) { x.a.set('v', chk.checked); return ctx.save(true, true); }
    const el = e.target.closest('[data-ie-in]'); if (el) return ctx.save(true);
    const fi = e.target.closest('[data-ie-file]');
    if (fi && fi.files.length) {
      const p = propOf(fi); const files = [...fi.files];
      const imgs = []; for (const f of files) imgs.push(await compressImage(f, 1600, 0.82));
      if (fi.multiple) { const arr = [...(Array.isArray(x.a.get(p)) ? x.a.get(p) : []), ...imgs]; x.a.set(p, arr); }
      else { x.a.set(p, imgs[0]); const ip = imgProps(x, fi); x.a.set(ip.pos, ''); }
      ctx.toast(fi.multiple ? `${imgs.length} foto(s) adicionada(s).` : 'Foto trocada no site.'); ctx.save(true, true);
    }
  });
  host.addEventListener('click', async (e) => {
    const x = A(); if (!x) return;
    const fb = e.target.closest('[data-ie-focus]');
    if (fb && !e.target.closest('[data-ie-act]')) {
      const img = fb.querySelector('img'); if (!img || fb.classList.contains('is-contain')) return;
      const r = fb.getBoundingClientRect(); const px = Math.round(Math.min(100, Math.max(0, (e.clientX - r.left) / r.width * 100))), py = Math.round(Math.min(100, Math.max(0, (e.clientY - r.top) / r.height * 100)));
      const ip = imgProps(x, fb); x.a.set(ip.pos, `${px}% ${py}%`); return ctx.save(true, true);
    }
    const b = e.target.closest('[data-ie-act]'); if (!b) return;
    const act = b.dataset.ieAct;
    if (act === 'open') return; // segue o link
    e.preventDefault();
    if (act === 'close') return ctx.setRef(null);
    const ip = b.closest('[data-ie-prop]') ? imgProps(x, b) : null;
    if (act === 'url' || act === 'ph-url') { const pr = b.closest('[data-ie-prop]'); if (pr.querySelector('.ie-urlbox')) return pr.querySelector('.ie-urlbox input').focus(); pr.insertAdjacentHTML('beforeend', `<div class="ie-urlbox" data-mode="${act}"><input class="input" type="url" placeholder="Cole o link da foto (https://…)"/><button class="btn btn-sm btn-primary" data-ie-act="url-ok">OK</button></div>`); pr.querySelector('.ie-urlbox input').focus(); return; }
    if (act === 'url-ok') {
      const box = b.closest('.ie-urlbox'), u = box.querySelector('input').value.trim(), p = propOf(b);
      if (!/^https?:\/\//i.test(u)) { box.querySelector('input').classList.add('ie-bad'); return ctx.toast('O link precisa começar com https://'); }
      if (box.dataset.mode === 'ph-url') x.a.set(p, [...(x.a.get(p) || []), u]);
      else { const q = imgProps(x, b); x.a.set(q.p, u); x.a.set(q.pos, ''); ctx.toast('Foto trocada.'); }
      return ctx.save(true, true);
    }
    if (act === 'fit') { x.a.set(ip.fit, x.a.get(ip.fit) === 'contain' ? '' : 'contain'); return ctx.save(true, true); }
    if (act === 'clear') { x.a.set(ip.p, ''); x.a.set(ip.pos, ''); x.a.set(ip.fit, ''); ctx.toast('Voltou à foto original.'); return ctx.save(true, true); }
    if (act.startsWith('ph-')) {
      const p = propOf(b), i = Number(b.closest('.ie-ph').dataset.i), arr = [...(x.a.get(p) || [])];
      if (act === 'ph-del') arr.splice(i, 1); else { const j = act === 'ph-left' ? i - 1 : i + 1; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; }
      x.a.set(p, arr); return ctx.save(true, true);
    }
    if (act === 'reset') {
      if (x.r.type === 'K') { ['v', 'pos', 'fit'].forEach(p => x.a.set(p, '')); }
      else if (x.r.type === 'L') { if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Clique de novo para confirmar'; return; } delete ctx.state.siteLists[x.r.id]; }
      ctx.toast('Voltou ao original.'); return ctx.save(true, true);
    }
    if (x.r.type === 'B') {
      const arr = x.a.arr(), i = x.r.i, key = (j) => `B:${x.r.page}:${x.r.where}:${j}`;
      if (act === 'bup' || act === 'bdown') { const j = act === 'bup' ? i - 1 : i + 1; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; ctx.save(true, true); return ctx.setRef(key(j)); }
      if (act === 'bdup') { const c = JSON.parse(JSON.stringify(arr[i])); c.id = uid('b'); arr.splice(i + 1, 0, c); ctx.save(true, true); return ctx.setRef(key(i + 1)); }
      if (act === 'bdel') { if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Clique de novo para remover'; return; } arr.splice(i, 1); ctx.save(true, true); return ctx.setRef(null); }
    }
    if (x.r.type === 'N' && act === 'ndel') { if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Clique de novo para excluir'; return; } delNav(ctx.state, x.r.id); ctx.save(true, true); return ctx.setRef(null); }
    if (x.r.type === 'L') {
      const arr = x.a.arr(), i = x.r.i;
      if (act === 'goto') return ctx.setRef(`L:${x.r.id}:${b.dataset.i}`);
      if (act === 'add') { const L = SITE_LISTS[x.r.id]; const blank = {}; L.fields.forEach(f => { blank[f.k] = ''; }); blank[L.fields[0].k] = L.fields[0].type === 'image' ? '' : 'Novo'; arr.splice(arr.length, 0, blank); ctx.save(true, true); return ctx.setRef(`L:${x.r.id}:${arr.length - 1}`); }
      if (act === 'del') { if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Clique de novo para remover'; return; } arr.splice(i, 1); ctx.save(true, true); return ctx.setRef(arr.length ? `L:${x.r.id}:${Math.min(i, arr.length - 1)}` : `L:${x.r.id}:0`); }
      if (act === 'up' || act === 'down') { const j = act === 'up' ? i - 1 : i + 1; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; ctx.save(true, true); return ctx.setRef(`L:${x.r.id}:${j}`); }
    }
  });
}
