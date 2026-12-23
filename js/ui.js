import {makePdf,reportBlocks} from './report-export.js';
/* Componentes e utilidades compartilhados do painel e da loja pública. */
import { esc, fmtBRL } from './store.js';
import { isStoredProof, proofIsPdf } from './proofs.js';

export const uid = (p = 'id') => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const nowIso = () => new Date().toISOString();
export const todayIso = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const MONTHS_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const WEEKDAYS_LONG = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export function parseDate(v) {
  if (!v) return null;
  if (v instanceof Date) return isNaN(v.getTime())?null:v;
  const s = String(v).trim();
  const br=s.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:,?\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  const local=s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if(br||local){const y=Number(br?br[3]:local[1]),m=Number((br||local)[2]),day=Number(br?br[1]:local[3]),h=Number((br||local)[4]??12),min=Number((br||local)[5]??0),sec=Number((br||local)[6]??0);const d=new Date(y,m-1,day,h,min,sec);return d.getFullYear()===y&&d.getMonth()===m-1&&d.getDate()===day&&d.getHours()===h&&d.getMinutes()===min&&d.getSeconds()===sec?d:null;}
  const prefix=s.match(/^(\d{4})-(\d{2})-(\d{2})T/);if(prefix){const [,y,m,day]=prefix;const base=new Date(Number(y),Number(m)-1,Number(day),12);if(base.getFullYear()!==Number(y)||base.getMonth()!==Number(m)-1||base.getDate()!==Number(day))return null;}
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

export function fmtDate(v, withTime = false) {
  const d = parseDate(v);
  if (!d) return esc(v || '—');
  const base = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  return withTime ? `${base} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : base;
}
export function fmtDateLong(v, withTime = false) {
  const d = parseDate(v);
  if (!d) return esc(v || '—');
  const s = `${d.getDate()} de ${MONTHS[d.getMonth()]} de ${d.getFullYear()}`;
  return withTime ? `${s} às ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : s;
}
export function toInputDate(v) { const d = parseDate(v); return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : ''; }
export function toInputDateTime(v) { const d = parseDate(v); return d ? `${toInputDate(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : ''; }
export const num = (v) => { const n = parseFloat(String(v ?? '').replace(/\./g, '').replace(',', '.')); return isNaN(n) ? 0 : n; };
export const money = (v) => { const n = parseFloat(String(v ?? '').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return isNaN(n) ? 0 : Math.round(n * 100) / 100; };
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
export const sum = (arr, f = (x) => x) => arr.reduce((s, x) => s + Number(f(x) || 0), 0);
export const initials = (name = '') => String(name).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
export const onlyDigits = (s) => String(s || '').replace(/\D/g, '');
export const waLink = (phone, text = '') => `https://wa.me/55${onlyDigits(phone).replace(/^55/, '')}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
export const shortCode = () => Math.random().toString(16).slice(2, 10).toUpperCase();

/* Desconto (sócio ou promoção): { type: 'pct' | 'brl', value } */
export function applyDiscount(price, disc) {
  if (!disc || !Number(disc.value)) return price;
  const v = Number(disc.value);
  const out = disc.type === 'brl' ? price - v : price * (1 - v / 100);
  return Math.max(0, Math.round(out * 100) / 100);
}
export function discountLabel(disc) {
  if (!disc || !Number(disc.value)) return '';
  return disc.type === 'brl' ? `- ${fmtBRL(disc.value)}` : `- ${Number(disc.value)}%`;
}

/* ---------- HTML helpers ---------- */
export const badge = (text, kind = 'neutral') => `<span class="badge badge-${kind}">${esc(text)}</span>`;
/* Comprovantes que a planilha antiga guardava como link do Drive. Só abre para quem tem acesso à pasta. */
export function proofLinks(links) {
  const safe = (links || []).filter(u => String(u).startsWith('https://drive.google.com/'));
  return safe.map((u, i) => `<a class="btn btn-ghost btn-xs" href="${esc(u)}" target="_blank" rel="noopener">Comprovante${safe.length > 1 ? ' ' + (i + 1) : ''} (planilha)</a>`).join(' ');
}

export function statusBadge(status) {
  const map = { Aprovado: 'success', Pago: 'success', Quitado: 'success', Ativo: 'success', Concluído: 'success', Realizado: 'success', 'Em venda': 'success', 'EM VENDA': 'success', Aberta: 'success', Pendente: 'warning', 'A pagar': 'warning', 'Em análise': 'accent', 'Comprovante enviado': 'accent', Parcial: 'warning', Atrasado: 'danger', Atrasada: 'danger', Rejeitado: 'danger', Recusado: 'danger', Estornado: 'danger', Vencido: 'danger', Revogado: 'danger', Esgotado: 'danger', ESGOTADO: 'danger', Encerrado: 'neutral', Encerrada: 'neutral', 'Não sócio': 'neutral', Cancelado: 'danger' };
  return badge(status, map[status] || 'neutral');
}
export const toggle = (name, checked, attrs = '') => `<label class="switch"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''} ${attrs}/><span class="switch-track"></span></label>`;
export function toggleRow(name, label, hint, checked, attrs = '') {
  return `<div class="toggle-row"><div><strong>${esc(label)}</strong>${hint ? `<div class="text-dim" style="font-size:12px;">${esc(hint)}</div>` : ''}</div>${toggle(name, checked, attrs)}</div>`;
}
export function kpi(label, value, meta = '', kind = '') {
  return `<div class="kpi-card"><div class="kpi-label">${esc(label)}</div><div class="kpi-value tabular ${kind ? 'text-' + kind : ''}">${value}</div>${meta ? `<div class="kpi-meta">${meta}</div>` : ''}</div>`;
}
export function emptyState(icon, title, text, action = '') {
  return `<div class="empty-state"><div class="empty-icon">${icon}</div><strong>${esc(title)}</strong><p class="text-dim">${esc(text)}</p>${action}</div>`;
}
export function filterChips(items, active, attr = 'data-filter') {
  return `<div class="chip-row">${items.map(i => `<button class="chip ${active === i.id ? 'active' : ''}" ${attr}="${esc(i.id)}">${esc(i.label)}${i.count !== undefined ? ` <span class="chip-count">${i.count}</span>` : ''}</button>`).join('')}</div>`;
}
export function sideNav(title, items, active, attr = 'data-sub') {
  return `<div class="module-nav"><div class="module-nav-title">${esc(title)}</div>${items.map(i => `<button class="module-nav-item ${active === i.id ? 'active' : ''}" ${attr}="${i.id}">${i.icon || ''}<span>${esc(i.label)}</span>${i.badge ? `<span class="nav-badge">${i.badge}</span>` : ''}</button>`).join('')}</div>`;
}
export function moduleLayout(navHtml, title, subtitle, body, actions = '') {
  return `<div class="module-shell">${navHtml}<div class="module-body"><div class="module-hero"><div><h1>${esc(title)}</h1>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>${actions ? `<div class="hero-actions">${actions}</div>` : ''}</div>${body}</div></div>`;
}
export function progress(p, kind = '') { return `<div class="progress-bar"><div class="progress-fill ${kind}" style="width:${Math.max(0, Math.min(100, p))}%"></div></div>`; }
export function avatar(name, img) { return img ? `<img class="avatar-img" src="${esc(img)}" alt=""/>` : `<div class="avatar">${esc(initials(name))}</div>`; }

/* ---------- Drawer lateral ---------- */
export function openDrawer(html, onBind, width = 440) {
  closeDrawer();
  const root = document.createElement('div');
  root.id = 'drawerRoot';
  root.className = 'drawer-backdrop';
  root.innerHTML = `<aside class="drawer" style="max-width:${width}px">${html}</aside>`;
  document.body.appendChild(root);
  requestAnimationFrame(() => root.classList.add('open'));
  root.addEventListener('click', (e) => { if (e.target === root) closeDrawer(); });
  root.querySelectorAll('[data-close-drawer]').forEach(b => b.addEventListener('click', closeDrawer));
  if (onBind) onBind(root);
  return root;
}
export function closeDrawer() { document.getElementById('drawerRoot')?.remove(); }

export function confirmDialog(openModal, closeModal, title, text, onYes, yesLabel = 'Confirmar', danger = true) {
  openModal(title, `<p class="text-muted" style="margin-bottom:18px;">${esc(text)}</p><div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="dlgYes">${esc(yesLabel)}</button></div>`, (r) => {
    r.querySelector('#dlgYes').addEventListener('click', () => { closeModal(); onYes(); });
  });
}

/* ---------- Arquivos ---------- */
export function readFileAsDataUrl(file) {
  return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
}
/* Reduz imagens para caber no armazenamento local (máx. 1000 px, JPEG). */
export async function compressImage(file, max = 1000, quality = 0.8) {
  const dataUrl = await readFileAsDataUrl(file);
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') return dataUrl;
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = dataUrl; });
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}
export function fileSizeLabel(bytes) { if (bytes > 1048576) return (bytes / 1048576).toFixed(1) + ' MB'; return Math.max(1, Math.round(bytes / 1024)) + ' KB'; }
export function dataUrlBytes(d) { return d ? Math.round((String(d).length - String(d).indexOf(',') - 1) * 0.75) : 0; }

function exportNotice(message,error=false){
 if(typeof document==='undefined')return;
 const root=document.getElementById('toastRoot')||document.body;
 const n=document.createElement('div');n.className='toast';n.setAttribute('role',error?'alert':'status');n.textContent=message;
 if(root===document.body)n.style.cssText='position:fixed;bottom:24px;left:16px;right:16px;z-index:99999;background:#19233e;color:#fff;padding:12px;border-radius:8px;';
 root.appendChild(n);setTimeout(()=>n.remove(),4200);
}
export function downloadText(filename,text,mime='text/plain;charset=utf-8'){
 try{
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:mime}));
  a.href=url;a.download=String(filename||'metralha').replace(/[\\/:*?"<>|]/g,'-');a.style.display='none';
  document.body.appendChild(a);try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
  return true;
 }catch(e){exportNotice('Não foi possível baixar o arquivo. Tente novamente em outro navegador.',true);return false;}
}
export function csvLine(arr){
 return arr.map(v=>{
  const numeric=typeof v==='number'&&Number.isFinite(v);
  let str=numeric?String(v).replace('.',','):String(v??'');
  // Preserve real negative numeric values; prevent formulas in textual cells.
  if(!numeric&&/^\s*[=+@-]|^[\t\r\n]/.test(str)&&!/^[-+]?[0-9]+(?:[.,][0-9]+)?$/.test(str))str="'"+str;
  return '"'+str.replace(/"/g,'""')+'"';
 }).join(';');
}
export function serializeCsv(header,rows){
 if(!Array.isArray(header)||!Array.isArray(rows)||rows.some(r=>!Array.isArray(r)||r.length!==header.length))throw Error('O número de colunas do relatório não corresponde ao cabeçalho.');
 return '\ufeff'+[csvLine(header),...rows.map(csvLine)].join('\r\n')+'\r\n';
}
export function downloadCsvRows(filename,header,rows){
 try{const ok=downloadText(filename,serializeCsv(header,rows),'text/csv;charset=utf-8');if(ok)exportNotice('CSV preparado · '+rows.length+' registro(s).');return ok;}
 catch(e){exportNotice('CSV não gerado: '+e.message,true);return false;}
}
/* PDF real, sem depender de janela de impressão ou rede. */
export function printDocument(title,bodyHtml){
 try{
  const blocks=reportBlocks(bodyHtml);const pdf=makePdf(title,blocks,{created:new Date().toLocaleString('pt-BR',{timeZone:'America/Cuiaba'})});
  const file=String(title).normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-|-$/g,'').toLowerCase().slice(0,100)||'metralha';
  const ok=downloadText(file+'.pdf',pdf,'application/pdf');if(ok)exportNotice('PDF preparado para download.');return ok;
 }catch(e){exportNotice('Não foi possível gerar o PDF: '+e.message,true);return false;}
}
export async function copyText(text,toast){
 try{await navigator.clipboard.writeText(text);toast?.('Copiado!');return true;}
 catch{
  const t=document.createElement('textarea');t.value=text;document.body.appendChild(t);t.select();
  let ok=false;try{ok=document.execCommand('copy');}catch{}finally{t.remove();}
  if(ok)toast?.('Copiado!');else toast?.('Não foi possível copiar automaticamente. Confira as permissões do navegador.');return ok;
 }
}

/* ---------- Gráficos SVG simples ---------- */
export function lineChart(points, { height = 220, color = '#10b981', fmt = (v) => fmtBRL(v) } = {}) {
  if (!points.length) return '<div class="text-dim">Sem dados no período.</div>';
  const W = 640, H = height, pad = 36;
  const max = Math.max(...points.map(p => p.value), 1), min = Math.min(0, ...points.map(p => p.value));
  const x = (i) => pad + (i * (W - pad * 2)) / Math.max(points.length - 1, 1);
  const y = (v) => H - pad - ((v - min) / (max - min || 1)) * (H - pad * 2);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = `${path} L${x(points.length - 1)},${H - pad} L${x(0)},${H - pad} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(t => min + (max - min) * t);
  return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg" preserveAspectRatio="none">
    ${ticks.map(t => `<line x1="${pad}" x2="${W - pad}" y1="${y(t)}" y2="${y(t)}" stroke="rgba(255,255,255,.06)"/><text x="4" y="${y(t) + 4}" class="chart-tick">${fmt(t).replace('R$', 'R$ ').replace(/,00$/, '')}</text>`).join('')}
    <defs><linearGradient id="lg${color.slice(1)}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    <path d="${area}" fill="url(#lg${color.slice(1)})"/><path d="${path}" fill="none" stroke="${color}" stroke-width="2.5"/>
    ${points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.value)}" r="3" fill="${color}"><title>${esc(p.label)}: ${fmt(p.value)}</title></circle><text x="${x(i)}" y="${H - 10}" text-anchor="middle" class="chart-tick">${esc(p.label)}</text>`).join('')}
  </svg>`;
}
export function barChart(groups, { height = 220, colors = ['#10b981', '#ef4444'], fmt = (v) => fmtBRL(v) } = {}) {
  if (!groups.length) return '<div class="text-dim">Sem dados no período.</div>';
  const W = 640, H = height, pad = 30;
  const max = Math.max(1, ...groups.flatMap(g => g.values));
  const gw = (W - pad * 2) / groups.length, bw = Math.min(26, (gw - 10) / groups[0].values.length);
  return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg" preserveAspectRatio="none">
    <line x1="${pad}" x2="${W - pad}" y1="${H - pad}" y2="${H - pad}" stroke="rgba(255,255,255,.12)"/>
    ${groups.map((g, gi) => g.values.map((v, vi) => { const h = (v / max) * (H - pad * 2); const xx = pad + gi * gw + (gw - bw * g.values.length) / 2 + vi * bw; return `<rect x="${xx}" y="${H - pad - h}" width="${bw - 3}" height="${h}" rx="3" fill="${colors[vi % colors.length]}"><title>${esc(g.label)}: ${fmt(v)}</title></rect>`; }).join('') + `<text x="${pad + gi * gw + gw / 2}" y="${H - 10}" text-anchor="middle" class="chart-tick">${esc(g.label)}</text>`).join('')}
  </svg>`;
}
export function donutChart(items, { size = 170, colors = ['#ef4444', '#f97316', '#8b5cf6', '#3b82f6', '#10b981', '#eab308', '#ec4899', '#14b8a6'], fmt = (v) => fmtBRL(v) } = {}) {
  const total = sum(items, i => i.value);
  if (!total) return '<div class="text-dim">Sem dados no período.</div>';
  const r = 60, c = 2 * Math.PI * r; let off = 0;
  const arcs = items.map((it, i) => { const len = (it.value / total) * c; const s = `<circle r="${r}" cx="85" cy="85" fill="none" stroke="${colors[i % colors.length]}" stroke-width="22" stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-off}" transform="rotate(-90 85 85)"><title>${esc(it.label)}: ${fmt(it.value)}</title></circle>`; off += len; return s; }).join('');
  return `<div class="donut-wrap"><svg width="${size}" height="${size}" viewBox="0 0 170 170">${arcs}</svg><div class="legend">${items.map((it, i) => `<div><svg class="fin-dot" viewBox="0 0 8 8" aria-hidden="true"><circle cx="4" cy="4" r="4" fill="${colors[i % colors.length]}"/></svg>${esc(it.label)} <strong class="tabular">${fmt(it.value)}</strong> <span class="text-dim">${pct(it.value, total)}%</span></div>`).join('')}</div></div>`;
}
export function hbars(items, { color = '#10b981', fmt = (v) => fmtBRL(v) } = {}) {
  const max = Math.max(1, ...items.map(i => i.value));
  if (!items.length) return '<div class="text-dim">Sem dados.</div>';
  return `<div class="hbars">${items.map(i => `<div class="hbar-row"><span class="hbar-label">${esc(i.label)}</span><div class="hbar-track"><div class="hbar-fill" style="width:${(i.value / max) * 100}%;background:${i.color || color}"></div></div><strong class="tabular">${fmt(i.value)}</strong></div>`).join('')}</div>`;
}

/* ---------- Imagens: grade com capa e reordenação ---------- */
export function imageGrid(images, max = 6, name = 'images') {
  return `<div class="img-grid" data-img-grid="${name}">${images.map((src, i) => `<div class="img-tile" data-idx="${i}"><img src="${esc(src)}" alt=""/>${i === 0 ? '<span class="img-cover">Capa</span>' : ''}<div class="img-actions">${i > 0 ? `<button type="button" data-img-left="${i}" title="Mover para a esquerda">‹</button><button type="button" data-img-cover="${i}" title="Tornar capa">★</button>` : ''}<button type="button" data-img-del="${i}" title="Remover">✕</button></div></div>`).join('')}${images.length < max ? `<label class="img-add"><input type="file" accept="image/*" multiple hidden data-img-input="${name}"/><span>＋</span><small>Adicionar</small></label>` : ''}</div>`;
}
/* Liga a grade de imagens; images é o array mutável, redraw redesenha. */
export function bindImageGrid(root, images, redraw, max = 6, toast) {
  root.querySelectorAll('[data-img-input]').forEach(inp => inp.addEventListener('change', async () => {
    for (const f of [...inp.files].slice(0, max - images.length)) {
      if (f.size > 8 * 1048576) { toast?.('Imagem acima de 8 MB ignorada.'); continue; }
      images.push(await compressImage(f));
    }
    redraw();
  }));
  root.querySelectorAll('[data-img-del]').forEach(b => b.addEventListener('click', () => { images.splice(+b.dataset.imgDel, 1); redraw(); }));
  root.querySelectorAll('[data-img-left]').forEach(b => b.addEventListener('click', () => { const i = +b.dataset.imgLeft; [images[i - 1], images[i]] = [images[i], images[i - 1]]; redraw(); }));
  root.querySelectorAll('[data-img-cover]').forEach(b => b.addEventListener('click', () => { const i = +b.dataset.imgCover; const [it] = images.splice(i, 1); images.unshift(it); redraw(); }));
}

/* Reordenação por arrastar (listas com data-drag-id) */
export function bindDragSort(container, onOrder) {
  if (!container) return;
  let dragEl = null;
  container.querySelectorAll('[data-drag-id]').forEach(el => {
    el.setAttribute('draggable', 'true');
    el.addEventListener('dragstart', () => { dragEl = el; el.classList.add('dragging'); });
    el.addEventListener('dragend', () => { el.classList.remove('dragging'); dragEl = null; onOrder([...container.querySelectorAll('[data-drag-id]')].map(x => x.dataset.dragId)); });
    el.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (!dragEl || dragEl === el) return;
      const r = el.getBoundingClientRect();
      const after = (e.clientY - r.top) > r.height / 2;
      el.parentNode.insertBefore(dragEl, after ? el.nextSibling : el);
    });
  });
}

/* Seletor de desconto (% ou R$) */
export function discountInput(name, disc = { type: 'pct', value: 0 }, label = 'Desconto de sócio', hint = 'Só quem é sócio ativo paga com este desconto. Deixe 0 para não dar desconto.') {
  return `<div class="form-group"><div style="display:flex;justify-content:space-between;align-items:center;"><label class="form-label">${esc(label)}</label><div class="seg" data-seg="${name}_type"><button type="button" class="${disc.type !== 'brl' ? 'active' : ''}" data-v="pct">%</button><button type="button" class="${disc.type === 'brl' ? 'active' : ''}" data-v="brl">R$</button></div></div><input type="hidden" name="${name}_type" value="${disc.type === 'brl' ? 'brl' : 'pct'}"/><input class="input" name="${name}_value" type="number" step="0.01" min="0" value="${Number(disc.value || 0)}"/><div class="text-dim" style="font-size:11.5px;">${esc(hint)}</div></div>`;
}
export function bindSegs(root) {
  root.querySelectorAll('[data-seg]').forEach(seg => seg.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    seg.querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
    const hidden = root.querySelector(`input[name="${seg.dataset.seg}"]`);
    if (hidden) { hidden.value = b.dataset.v; hidden.dispatchEvent(new Event('change', { bubbles: true })); }
  })));
}
export function readDiscount(fd, name) { return { type: fd.get(`${name}_type`) === 'brl' ? 'brl' : 'pct', value: Number(fd.get(`${name}_value`) || 0) }; }

/* ---------- Galeria de fotos (Fotos do rolê, viagens, times) ---------- */
export const PHOTO_LIMIT = 12;
export function photoManagerHtml(photos = [], { title = '📸 Fotos do rolê', hint = 'Aparecem na página pública.', limit = PHOTO_LIMIT, cover = '' } = {}) {
  return `<div class="card" data-photo-mgr><div class="card-header"><div><div class="card-title">${title} <span class="text-dim" style="font-weight:500;">${photos.length}/${limit}</span></div><div class="card-subtitle">${hint}</div></div></div>
    <div class="photo-grid">${photos.map((p, i) => `<div class="ph" style="background-image:url('${esc(p)}')" title="Foto ${i + 1}"><button type="button" class="btn btn-secondary btn-xs" data-ph-del="${i}" aria-label="Remover foto">✕</button>${i ? `<button type="button" class="btn btn-secondary btn-xs" style="right:auto;left:6px;" data-ph-first="${i}" title="Mover para o começo">⇤</button>` : ''}${cover !== false && cover !== '' ? `<button type="button" class="btn btn-xs ${cover === p ? 'btn-primary' : 'btn-secondary'}" style="top:auto;bottom:6px;right:6px;" data-ph-cover="${i}" title="Usar como capa">★${cover === p ? ' capa' : ''}</button>` : ''}</div>`).join('')}
    ${photos.length < limit ? `<label class="ph-add"><input type="file" accept="image/*" multiple class="hidden" data-ph-input/>＋<br/>Adicionar fotos</label>` : ''}</div>
    <div style="display:flex;gap:8px;margin-top:10px;"><input class="input" data-ph-url placeholder="…ou cole o link de uma imagem (https://)" style="max-width:420px;"/><button type="button" class="btn btn-secondary btn-sm" data-ph-addurl>Adicionar link</button></div></div>`;
}
export function bindPhotoManager(root, photos, onChange, { limit = PHOTO_LIMIT, toast, onCover } = {}) {
  const box = root.querySelector('[data-photo-mgr]'); if (!box) return;
  box.querySelectorAll('[data-ph-cover]').forEach(b => b.addEventListener('click', () => { onCover?.(photos[+b.dataset.phCover]); onChange(); }));
  box.querySelectorAll('[data-ph-del]').forEach(b => b.addEventListener('click', () => { photos.splice(+b.dataset.phDel, 1); onChange(); }));
  box.querySelectorAll('[data-ph-first]').forEach(b => b.addEventListener('click', () => { const [p] = photos.splice(+b.dataset.phFirst, 1); photos.unshift(p); onChange(); }));
  box.querySelector('[data-ph-input]')?.addEventListener('change', async (e) => {
    const files = [...e.target.files].slice(0, limit - photos.length);
    for (const f of files) photos.push(await compressImage(f, 1400, 0.8));
    if (e.target.files.length > files.length) toast?.(`Limite de ${limit} fotos: ${e.target.files.length - files.length} ficaram de fora.`);
    onChange();
  });
  box.querySelector('[data-ph-addurl]')?.addEventListener('click', () => {
    const v = box.querySelector('[data-ph-url]').value.trim();
    if (!/^https:\/\/\S+$/i.test(v)) { toast?.('Cole um link que comece com https://'); return; }
    if (photos.length >= limit) { toast?.(`Limite de ${limit} fotos.`); return; }
    photos.push(v); onChange();
  });
}

/* Visualizador seguro de comprovantes (imagens e PDFs): converte data: URL em Blob URL para nunca abrir aba em branco. */
export function dataUrlToBlobUrl(src) {
  const raw = String(src || '').trim();
  if (!raw) return { url: '', mime: '', ext: 'bin', isBlob: false };
  if (!raw.startsWith('data:')) {
    const isPdf = /\.pdf(\?|$)/i.test(raw);
    return { url: raw, mime: isPdf ? 'application/pdf' : 'image/jpeg', ext: isPdf ? 'pdf' : 'jpg', isBlob: false };
  }
  try {
    const [head, b64] = raw.split(',');
    const mime = (head.match(/^data:([^;]+)/i)?.[1] || 'application/octet-stream').toLowerCase();
    const bin = atob(b64 || '');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: mime });
    const ext = mime.includes('pdf') ? 'pdf' : mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
    return { url: URL.createObjectURL(blob), mime, ext, isBlob: true };
  } catch {
    return { url: raw, mime: '', ext: 'bin', isBlob: false };
  }
}

export function openProofModal(openModal, src, { title = 'Comprovante de pagamento', subtitle = '', fileName = '' } = {}) {
  if (!src) return;
  const stored = isStoredProof(src);
  const base = (stored && src.fileName ? src.fileName.replace(/\.[a-z0-9]+$/i, '') : fileName || title || 'comprovante').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'comprovante';
  openModal(title, `
    ${subtitle ? `<p class="text-muted proof-subtitle">${esc(subtitle)}</p>` : ''}
    <div class="proof-view" data-proof-view><p class="text-muted">Abrindo arquivo...</p></div>
    <div class="modal-footer proof-footer"><div class="proof-links" data-proof-links></div><button type="button" class="btn btn-primary btn-sm" data-close-modal>Fechar</button></div>
  `, async (root) => {
    const view = root.querySelector('[data-proof-view]'), links = root.querySelector('[data-proof-links]');
    if (!view) return;
    try {
      let url, downloadUrl, ext, pdf;
      if (stored) {
        const { getProofSignedUrl } = await import('./supabase.js');
        pdf = proofIsPdf(src);
        ext = src.storagePath.split('.').pop();
        url = await getProofSignedUrl(src.storagePath);
        downloadUrl = await getProofSignedUrl(src.storagePath, 300, { download: base + '.' + ext });
      } else {
        const info = dataUrlToBlobUrl(src);
        pdf = info.mime.includes('pdf');
        ext = info.ext;
        url = downloadUrl = info.url;
      }
      if (!view.isConnected) return;
      view.innerHTML = pdf ? `<iframe class="proof-frame" src="${esc(url)}" title="Comprovante em PDF"></iframe>` : `<img class="proof-image" src="${esc(url)}" alt="Comprovante" title="Clique para ampliar"/>`;
      view.querySelector('.proof-image')?.addEventListener('click', () => view.classList.toggle('zoomed'));
      links.innerHTML = `<a class="btn btn-secondary btn-sm" href="${esc(downloadUrl)}" download="${esc(base + '.' + ext)}">Baixar</a><a class="btn btn-ghost btn-sm" href="${esc(url)}" target="_blank" rel="noopener">${pdf ? 'Abrir PDF' : 'Abrir em nova aba'}</a>`;
    } catch (err) {
      view.innerHTML = `<p class="text-danger">${esc(err.message || 'Não foi possível abrir o arquivo.')}</p>`;
    }
  }, true);
}

/* Diálogos: focus inicial, Tab contido no diálogo e retorno ao acionador. */
export function modalA11y(root,box,close){
 if(!root||!box)return;
 root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');
 const heading=box.querySelector('h3,.modal-header strong');if(heading){heading.id=root.id+'-title';root.setAttribute('aria-labelledby',heading.id);}
 const previous=root.__modalFocus||document.activeElement;root.__modalFocus=previous;
 const visible=()=>[...box.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled):not([type=hidden]),select:not(:disabled),textarea:not(:disabled),summary,[tabindex="0"]')].filter(el=>el.getClientRects().length>0&&!el.closest('[hidden]'));
 box.tabIndex=-1;if(!box.contains(document.activeElement))box.focus({preventScroll:true});
 root.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();e.preventDefault();close();return;}if(e.key==='Tab'){const els=visible();if(!els.length){e.preventDefault();return;}const first=els[0],last=els[els.length-1],active=document.activeElement;if(e.shiftKey&&(active===first||!box.contains(active)||active===box)){e.preventDefault();last.focus();}else if(!e.shiftKey&&(active===last||active===box||!box.contains(active))){e.preventDefault();first.focus();}}};
}
export function releaseModalFocus(root){
 const prev=root?.__modalFocus;if(root){delete root.__modalFocus;root.onkeydown=null;}if(prev?.isConnected)prev.focus({preventScroll:true});
}

// Debounced live filtering, without stealing focus on rerender or after navigation.
export function bindLiveSearch(input, update, rerender, delay=180) {
  if(!input)return;
  let timer, composing=false;
  const apply=()=>{
    clearTimeout(timer);
    if(!input.isConnected||composing)return;
    const focused=document.activeElement===input, a=input.selectionStart, b=input.selectionEnd, direction=input.selectionDirection;
    update(input.value); rerender();
    const next=document.getElementById(input.id);
    if(focused&&next){next.focus({preventScroll:true});try{if(a!==null)next.setSelectionRange(a,b,direction);}catch{}}
  };
  const schedule=()=>{clearTimeout(timer);timer=setTimeout(apply,delay);};
  input.addEventListener('compositionstart',()=>{composing=true;clearTimeout(timer);});
  input.addEventListener('compositionend',()=>{composing=false;schedule();});
  input.addEventListener('input',()=>{if(!composing)schedule();});
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!composing){e.preventDefault();apply();}});
}
