/* Gráficos do painel: um só sistema para linha, colunas, rosca e barras.
   As funções devolvem um espaço reservado em texto; o desenho é feito na largura real
   assim que o espaço entra na tela, com detalhe ao passar o mouse, tocar ou usar as setas. */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const MAX_SLICES = 5;

const pending = new Map();
let seq = 0;
const empty = (text = 'Sem dados no período.') => `<div class="text-dim">${text}</div>`;
function place(cls, cfg, table) {
  const id = 'mc' + (++seq);
  pending.set(id, cfg);
  return `<div class="mc ${cls}" data-mc="${id}"><div class="mc-stage"></div>${table}</div>`;
}
const srTable = (head, rows) => `<table class="mc-sr"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

/* Escala com marcas redondas (0, 500, 1 mil...), sempre incluindo o zero. */
export function niceScale(min, max, count = 4, integer = false) {
  let lo = Math.min(0, min), hi = Math.max(0, max);
  if (hi === lo) hi = lo + 1;
  const raw = (hi - lo) / count, mag = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw * 0.999);
  if (integer) step = Math.max(1, Math.ceil(step));
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const ticks = [];
  for (let t = lo; t <= hi + step / 2; t += step) ticks.push(Math.round(t * 100) / 100);
  return { lo, hi, ticks };
}
export function compact(v, money = true) {
  const a = Math.abs(v), sign = v < 0 ? '-' : '';
  const short = a >= 1e6 ? num(a / 1e6) + ' mi' : a >= 1e3 ? num(a / 1e3) + ' mil' : num(a);
  return sign + (money ? 'R$ ' : '') + short;
}

/* ---------- Chamadas usadas pelas telas ---------- */
export function lineChart(points, { height = 240, tone = 'good', name = 'Valor', fmt = brl } = {}) {
  if (!points.length) return empty();
  return place('mc-line', { type: 'line', points, height, tone, name, fmt }, srTable(['Período', name], points.map(p => [p.label, fmt(p.value)])));
}
export function barChart(groups, { height = 240, names = ['Valor'], tones = ['good', 'bad'], fmt = brl, diff = '' } = {}) {
  if (!groups.length) return empty();
  const legend = names.length > 1 ? `<div class="mc-keys">${names.map((n, i) => `<span><i class="mc-key mc-f-${tones[i]}"></i>${esc(n)}</span>`).join('')}</div>` : '';
  const html = place('mc-bars', { type: 'bars', groups, height, names, tones, fmt, diff }, srTable(['Período', ...names], groups.map(g => [g.label, ...g.values.map(v => fmt(v))])));
  return legend + html;
}
export function donutChart(items, { fmt = brl, totalLabel = 'Total', tone = '' } = {}) {
  const list = items.filter(i => i.value > 0).sort((a, b) => b.value - a.value);
  if (!list.length) return empty();
  /* Muitas fatias ficam ilegíveis numa rosca: vira um ranking de barras. */
  if (list.length > MAX_SLICES) return hbars(list, { fmt, tone: tone || 'c1' });
  const total = list.reduce((s, i) => s + i.value, 0);
  const share = (v) => num(v / total * 100) + '%';
  const legend = `<ul class="mc-legend">${list.map((it, i) => `<li data-i="${i}" tabindex="0"><i class="mc-key mc-f-c${i + 1}"></i><span class="mc-name">${esc(it.label)}</span><strong>${esc(fmt(it.value))}</strong><span class="mc-share">${share(it.value)}</span></li>`).join('')}</ul>`;
  return place('mc-donut', { type: 'donut', items: list, total, fmt, totalLabel, share }, legend);
}
export function hbars(items, { tone = 'good', fmt = brl } = {}) {
  if (!items.length) return empty('Sem dados.');
  const max = Math.max(1, ...items.map(i => Math.abs(i.value)));
  const total = items.reduce((s, i) => s + Math.abs(i.value), 0) || 1;
  return `<div class="mc mc-hbars">${items.map(i => {
    const w = Math.max(i.value ? 1.5 : 0, Math.abs(i.value) / max * 100);
    const share = num(Math.abs(i.value) / total * 100) + '% do total';
    return `<div class="mc-row" tabindex="0" data-tip-title="${esc(i.label)}" data-tip-value="${esc(fmt(i.value))}" data-tip-note="${share}"><span class="mc-name">${esc(i.label)}</span><strong>${esc(fmt(i.value))}</strong><svg class="mc-track" width="100%" height="10" aria-hidden="true"><rect class="mc-rail" width="100%" height="10" rx="4"/><rect class="mc-f-${tone}" width="${w.toFixed(2)}%" height="10" rx="4"/></svg></div>`;
  }).join('')}</div>`;
}

/* ---------- Balão de detalhe (um só para a página) ---------- */
let tip;
function showTip(x, y, title, rows, note = '') {
  if (!tip) { tip = document.createElement('div'); tip.className = 'mc-tip'; tip.setAttribute('role', 'status'); }
  if (!tip.isConnected) document.body.appendChild(tip);
  tip.innerHTML = `<div class="mc-tip-title">${esc(title)}</div>${rows.map(r => `<div class="mc-tip-row">${r.tone ? `<i class="mc-key mc-f-${r.tone}"></i>` : ''}<span>${esc(r.name)}</span><strong>${esc(r.value)}</strong></div>`).join('')}${note ? `<div class="mc-tip-note">${esc(note)}</div>` : ''}`;
  tip.classList.add('on');
  const w = tip.offsetWidth, h = tip.offsetHeight, vw = document.documentElement.clientWidth;
  const left = x + 14 + w > vw - 8 ? Math.max(8, x - w - 14) : x + 14;
  const top = y - h - 12 < 8 ? y + 16 : y - h - 12;
  tip.style.left = left + 'px'; tip.style.top = top + 'px';
}
const hideTip = () => tip?.classList.remove('on');

/* Liga mouse, toque e teclado a uma área com n posições. */
function interact(target, n, indexAt, activate, clear) {
  let cur = -1;
  const at = (e) => { cur = indexAt(e); if (cur < 0) { clear(); return; } activate(cur, e.clientX, e.clientY); };
  const atKey = () => { const b = target.getBoundingClientRect(); activate(cur, b.left + b.width * (cur + 0.5) / n, b.top + b.height / 3); };
  target.addEventListener('pointermove', at);
  target.addEventListener('pointerdown', at);
  target.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') clear(); });
  target.addEventListener('focus', () => { if (cur < 0) { cur = n - 1; atKey(); } });
  target.addEventListener('blur', () => { cur = -1; clear(); });
  target.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { clear(); return; }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    cur = Math.min(n - 1, Math.max(0, (cur < 0 ? n - 1 : cur) + (e.key === 'ArrowRight' ? 1 : -1)));
    atKey();
  });
}

/* ---------- Desenho ---------- */
function frame(cfg, width, values) {
  const money = cfg.fmt(1).includes('R$');
  const scale = niceScale(Math.min(...values), Math.max(...values), 4, !money);
  const labels = scale.ticks.map(t => compact(t, money));
  const left = Math.max(...labels.map(l => l.length)) * 6.4 + 10, right = 8, top = 12, bottom = 28;
  const W = Math.max(width, 220), H = cfg.height;
  const y = (v) => top + (scale.hi - v) / (scale.hi - scale.lo) * (H - top - bottom);
  const grid = scale.ticks.map((t, i) => `<line class="${t === 0 ? 'mc-axis' : 'mc-grid'}" x1="${left}" x2="${W - right}" y1="${y(t)}" y2="${y(t)}"/><text class="mc-tick" x="${left - 8}" y="${y(t) + 4}" text-anchor="end">${esc(labels[i])}</text>`).join('');
  return { W, H, left, right, top, bottom, y, grid, plot: W - left - right };
}
/* Mostra só os rótulos do eixo que cabem, sempre incluindo o último. */
function axisLabels(f, labels, x) {
  const room = Math.max(...labels.map(l => String(l).length)) * 6.4 + 10;
  const every = Math.max(1, Math.ceil(room / (f.plot / labels.length)));
  return labels.map((l, i) => (labels.length - 1 - i) % every ? '' : `<text class="mc-tick" x="${x(i)}" y="${f.H - 8}" text-anchor="middle">${esc(l)}</text>`).join('');
}
const svgOpen = (f, label) => `<svg class="mc-svg" width="${f.W}" height="${f.H}" viewBox="0 0 ${f.W} ${f.H}" tabindex="0" role="img" aria-label="${esc(label)}">`;

function drawLine(stage, cfg, width) {
  const pts = cfg.points, f = frame(cfg, width, pts.map(p => p.value));
  const inset = 18, x = (i) => pts.length === 1 ? f.left + f.plot / 2 : f.left + inset + i * (f.plot - inset * 2) / (pts.length - 1);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${f.y(p.value).toFixed(1)}`).join(' ');
  stage.innerHTML = `${svgOpen(f, cfg.name + ' por período. Use as setas para ver cada valor.')}${f.grid}
    <path class="mc-area mc-f-${cfg.tone}" d="${d} L${x(pts.length - 1)},${f.y(0)} L${x(0)},${f.y(0)} Z"/><path class="mc-path mc-s-${cfg.tone}" d="${d}"/>
    <line class="mc-cross" x1="0" x2="0" y1="${f.top}" y2="${f.H - f.bottom}"/>
    ${pts.map((p, i) => `<circle class="mc-dot mc-f-${cfg.tone}" cx="${x(i)}" cy="${f.y(p.value)}" r="4"/>`).join('')}${axisLabels(f, pts.map(p => p.label), x)}</svg>`;
  const svg = stage.firstElementChild, cross = svg.querySelector('.mc-cross'), dots = [...svg.querySelectorAll('.mc-dot')];
  const clear = () => { cross.classList.remove('on'); dots.forEach(c => c.setAttribute('r', 4)); hideTip(); };
  interact(svg, pts.length, (e) => {
    const px = e.clientX - svg.getBoundingClientRect().left;
    return pts.reduce((best, _, i) => Math.abs(x(i) - px) < Math.abs(x(best) - px) ? i : best, 0);
  }, (i, cx, cy) => {
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.classList.add('on');
    dots.forEach((c, k) => c.setAttribute('r', k === i ? 6 : 4));
    const change = i ? pts[i].value - pts[i - 1].value : null;
    showTip(cx, cy, pts[i].label, [{ tone: cfg.tone, name: cfg.name, value: cfg.fmt(pts[i].value) }],
      change === null ? '' : `${change >= 0 ? '+' : '-'}${cfg.fmt(Math.abs(change))} em relação a ${pts[i - 1].label}`);
  }, clear);
}

/* Coluna com cantos de 4px só na ponta, presa na linha do zero. */
function column(x, w, y0, y1) {
  const h = Math.abs(y1 - y0), r = Math.min(4, w / 2, h), up = y1 < y0 ? 1 : -1;
  return `M${x},${y0}V${y1 + up * r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + up * r}V${y0}Z`;
}
function drawBars(stage, cfg, width) {
  const groups = cfg.groups, series = cfg.names.length;
  const f = frame(cfg, width, groups.flatMap(g => g.values));
  const gw = f.plot / groups.length, bw = Math.max(3, Math.min(30, (gw * 0.72 - 2 * (series - 1)) / series));
  const cx = (i) => f.left + gw * i + gw / 2;
  stage.innerHTML = `${svgOpen(f, cfg.names.join(' e ') + ' por período. Use as setas para ver cada valor.')}
    ${groups.map((g, i) => `<rect class="mc-band" x="${f.left + gw * i}" y="${f.top}" width="${gw}" height="${f.H - f.top - f.bottom}" rx="6"/>`).join('')}${f.grid}
    ${groups.map((g, i) => g.values.map((v, k) => v ? `<path class="mc-col mc-f-${cfg.tones[k]}" data-g="${i}" d="${column(cx(i) - (bw * series + 2 * (series - 1)) / 2 + k * (bw + 2), bw, f.y(0), f.y(v))}"/>` : '').join('')).join('')}
    ${axisLabels(f, groups.map(g => g.label), cx)}</svg>`;
  const svg = stage.firstElementChild, bands = [...svg.querySelectorAll('.mc-band')], cols = [...svg.querySelectorAll('.mc-col')];
  const clear = () => { bands.forEach(b => b.classList.remove('on')); cols.forEach(c => c.classList.remove('dim')); hideTip(); };
  interact(svg, groups.length, (e) => {
    const i = Math.floor((e.clientX - svg.getBoundingClientRect().left - f.left) / gw);
    return i >= 0 && i < groups.length ? i : -1;
  }, (i, px, py) => {
    bands.forEach((b, k) => b.classList.toggle('on', k === i));
    cols.forEach(c => c.classList.toggle('dim', Number(c.dataset.g) !== i));
    const v = groups[i].values;
    const rows = cfg.names.map((name, k) => ({ tone: cfg.tones[k], name, value: cfg.fmt(v[k]) }));
    if (cfg.diff && series === 2) rows.push({ name: cfg.diff, value: cfg.fmt(v[0] - v[1]) });
    showTip(px, py, groups[i].label, rows);
  }, clear);
}

function drawDonut(stage, cfg, width, box) {
  const R = 80, C = 2 * Math.PI * R, gap = cfg.items.length > 1 ? 2 : 0;
  let off = 0;
  stage.innerHTML = `<svg class="mc-svg" width="184" height="184" viewBox="0 0 184 184" aria-hidden="true">${cfg.items.map((it, i) => {
    const len = it.value / cfg.total * C;
    const s = `<circle class="mc-slice mc-s-c${i + 1}" data-i="${i}" r="${R}" cx="92" cy="92" stroke-dasharray="${Math.max(0.5, len - gap)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 92 92)"/>`;
    off += len; return s;
  }).join('')}<text class="mc-center-value" x="92" y="90" text-anchor="middle"></text><text class="mc-center-label" x="92" y="110" text-anchor="middle"></text></svg>`;
  const svg = stage.firstElementChild, value = svg.querySelector('.mc-center-value'), label = svg.querySelector('.mc-center-label');
  const slices = [...svg.querySelectorAll('.mc-slice')], rows = [...box.querySelectorAll('.mc-legend li')];
  const set = (i) => {
    const it = cfg.items[i];
    value.textContent = it ? cfg.share(it.value) : cfg.fmt(cfg.total);
    label.textContent = it ? (it.label.length > 18 ? it.label.slice(0, 17) + '…' : it.label) : cfg.totalLabel;
    value.classList.toggle('small', value.textContent.length > 11);
    slices.forEach((s, k) => s.classList.toggle('dim', !!it && k !== i));
    rows.forEach((r, k) => r.classList.toggle('on', k === i));
  };
  const clear = () => { set(-1); hideTip(); };
  const open = (i, x, y) => { set(i); const it = cfg.items[i]; showTip(x, y, it.label, [{ tone: 'c' + (i + 1), name: cfg.share(it.value), value: cfg.fmt(it.value) }]); };
  slices.forEach((s, i) => { for (const ev of ['pointermove', 'pointerdown']) s.addEventListener(ev, (e) => open(i, e.clientX, e.clientY)); s.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') clear(); }); });
  rows.forEach((r, i) => { r.addEventListener('pointerenter', () => set(i)); r.addEventListener('pointerleave', () => set(-1)); r.addEventListener('focus', () => set(i)); r.addEventListener('blur', () => set(-1)); });
  set(-1);
}

const DRAW = { line: drawLine, bars: drawBars, donut: drawDonut };
let resize;
function mount(box) {
  const cfg = pending.get(box.dataset.mc);
  if (!cfg) return;
  pending.delete(box.dataset.mc);
  const stage = box.querySelector('.mc-stage');
  let last = 0;
  const draw = () => { const w = Math.floor(stage.clientWidth); if (w && w !== last) { last = w; hideTip(); DRAW[cfg.type](stage, cfg, w, box); } };
  box.mcDraw = draw;
  draw();
  resize?.observe(stage);
}

if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  if (typeof ResizeObserver !== 'undefined') resize = new ResizeObserver(entries => entries.forEach(e => e.target.parentElement?.mcDraw?.()));
  const scan = () => { if (pending.size) document.querySelectorAll('[data-mc]').forEach(mount); };
  /* O balão só some quando um gráfico sai da tela, não a cada mudança da página. */
  const hasChart = (n) => n.nodeType === 1 && (n.matches('.mc') || !!n.querySelector('.mc'));
  const start = () => {
    new MutationObserver((list) => {
      if (list.some(m => [...m.removedNodes].some(hasChart))) hideTip();
      scan();
    }).observe(document.body, { childList: true, subtree: true });
    scan();
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);

  const row = (e) => e.target.closest?.('.mc-row');
  const openRow = (el, x, y) => showTip(x, y, el.dataset.tipTitle, [{ name: el.dataset.tipNote, value: el.dataset.tipValue }]);
  for (const ev of ['pointermove', 'pointerdown']) document.addEventListener(ev, (e) => {
    const el = row(e);
    if (el) openRow(el, e.clientX, e.clientY);
    else if (ev === 'pointerdown' && !e.target.closest?.('.mc')) hideTip();
  });
  document.addEventListener('pointerout', (e) => { const el = row(e); if (el && e.pointerType !== 'touch' && !el.contains(e.relatedTarget)) hideTip(); });
  document.addEventListener('focusin', (e) => { const el = row(e); if (el) { const b = el.getBoundingClientRect(); openRow(el, b.left + b.width / 2, b.top + 8); } });
  document.addEventListener('focusout', (e) => { if (row(e)) hideTip(); });
  document.addEventListener('scroll', hideTip, { capture: true, passive: true });
}
