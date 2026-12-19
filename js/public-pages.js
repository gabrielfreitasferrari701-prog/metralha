import {formOpen} from './shop-core.js';
/* Páginas institucionais do site público: Modalidades, Bateria, Atlética, políticas. */
import { esc, fmtBRL } from './store.js';
import { scheduleLabel } from './migrate.js';
import { BATERIA, DIRETORIA_IMAGES, ABOUT, POLICIES } from './content.js';
import { scParas, stext, mk, slist, lmk, emk, fxImg, fxBg } from './site-content.js';

const WDL = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const fmtSlot = (s) => `${WDL[s.weekday]} • ${s.start}${s.end ? ' às ' + s.end : ''}`;

const S = (state, k) => stext(state, k);
export function modalidadesHtml(state, openSlug) {
  const teams = (state.sports || []).filter(s => s.published !== false);
  const open = openSlug ? teams.find(t => t.id === openSlug) : null;
  if (open) return modalidadeDetailHtml(open, state);
  const bat = teams.find(t => t.id === 'sp-bateria');
  const others = teams.filter(t => t.id !== 'sp-bateria');
  return `<section class="sf-section"><div class="sf-container">
    <div class="sf-heading"><div class="sf-eyebrow">${S(state, 'mods.eyebrow')}</div><h2>${S(state, 'mods.title')}</h2><p>${S(state, 'mods.sub')}</p></div>
    ${bat ? `<div class="sf-card sf-bateria-hero" data-open-mod="${bat.id}"${emk('sport', bat.id)} ${bat.image ? `style="background:linear-gradient(90deg,rgba(21,12,61,.95),rgba(192,26,26,.55)),url('${esc(bat.image)}') center/cover;"` : ''}><div><span class="sf-tag">DESDE 2005 • ~80 RITMISTAS</span><h3>🥁 Bateria Metralha</h3><p>${esc(scheduleLabel(bat.schedule))} • ensaios abertos ao público</p></div><div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="sf-btn" style="background:#fff;color:var(--navy);" data-open-mod="${bat.id}">Conhecer a Bateria</button>${bat.publicSignup ? `<button class="sf-btn sf-btn-outline-light" data-req-sport="${bat.id}">Quero entrar</button>` : ''}</div></div>` : ''}
    <div class="sf-grid-3">${others.map(s => `<div class="sf-card sf-mod-card"${emk('sport', s.id)}>
      ${s.image ? `<div class="sf-mod-photo" style="background-image:url('${esc(s.image)}');${fxBg({ pos: s.imagePos, fit: s.imageFit })}" data-open-mod="${s.id}"></div>` : ''}
      <div class="sf-mod-top"><span class="sf-mod-icon">${s.icon || '🏅'}</span><div><h3>${esc(s.name)}</h3><span class="sf-mod-kind">${esc(s.kind || '')}</span></div></div>
      <ul class="sf-mod-sched">${(s.schedule || []).length ? s.schedule.map(x => `<li>🕒 ${esc(fmtSlot(x))}</li>`).join('') : '<li>🕒 Horário a definir — fale com a diretoria</li>'}</ul>
      ${s.description ? `<p class="sf-mod-desc">${esc(s.description.slice(0, 150))}${s.description.length > 150 ? '…' : ''}</p>` : ''}
      <div class="sf-mod-actions"><button class="sf-btn sf-btn-outline sf-btn-sm" data-open-mod="${s.id}">Saiba mais</button>${s.publicSignup ? `<button class="sf-btn sf-btn-primary sf-btn-sm" data-req-sport="${s.id}">Quero entrar</button>` : ''}</div>
    </div>`).join('')}</div>
  </div></section>`;
}

function modalidadeDetailHtml(s, state = {}) {
  const isBat = s.id === 'sp-bateria';
  const naipeCount = {}; if (isBat) for (const a of state.athletes || []) if ((a.teamIds || []).includes(s.id) && a.naipe) naipeCount[a.naipe] = (naipeCount[a.naipe] || 0) + 1;
  return `<section class="sf-section"><div class="sf-container">
    <button class="sf-back" data-open-mod="">← Todas as modalidades</button>
    <div class="sf-mod-detail"${emk('sport', s.id)}>
      <div>
        <div class="sf-eyebrow">${esc(s.kind || 'Modalidade')}</div>
        <h2 class="sf-mod-title">${s.icon || ''} ${esc(s.name)}</h2>
        ${s.image ? `<img class="sf-mod-cover" src="${esc(s.image)}" alt="${esc(s.name)}"${fxImg({ pos: s.imagePos, fit: s.imageFit })}/>` : ''}
        ${(s.photos || []).length > 1 ? `<div class="sf-mod-thumbs sf-gallery-src" data-gallery="${esc(JSON.stringify(s.photos))}">${s.photos.map((p, i) => `<button style="background-image:url('${esc(p)}')" data-lb="${i}" aria-label="Foto ${i + 1}"></button>`).join('')}</div>` : ''}
        ${s.description ? s.description.split(/\n+/).map(p => `<p class="sf-mod-p">${esc(p)}</p>`).join('') : '<p class="sf-mod-p">Fale com a diretoria de esportes para saber mais sobre esta modalidade.</p>'}
      </div>
      <aside class="sf-card sf-mod-side">
        <h4>${isBat ? 'Horários dos ensaios' : 'Horários dos treinos'}</h4>
        <ul class="sf-mod-sched">${(s.schedule || []).length ? s.schedule.map(x => `<li>${esc(fmtSlot(x))}</li>`).join('') : '<li>A definir</li>'}</ul>
        ${s.location ? `<p class="sf-small">📍 ${esc(s.location)}</p>` : ''}
        ${(s.directors || []).length ? `<h4>Diretores da modalidade</h4><ul class="sf-mod-dirs">${s.directors.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
        ${s.coach ? `<p class="sf-small">Técnico(a): <strong>${esc(s.coach)}</strong></p>` : ''}
        <h4>Rede social</h4><a class="sf-small" href="https://www.instagram.com/${esc(s.instagram || 'atleticametralha')}/" target="_blank" rel="noopener">Instagram @${esc(s.instagram || 'atleticametralha')}</a>
        ${s.publicSignup ? `<button class="sf-btn sf-btn-primary" style="width:100%;margin-top:16px;" data-req-sport="${s.id}">Quero entrar ${isBat ? 'na Bateria' : 'no time'}</button>` : ''}
      </aside>
    </div>
    ${isBat ? `
      <div class="sf-heading" style="margin-top:36px;"><div class="sf-eyebrow">REGENTE E INSTRUMENTOS</div><h2>Escolha seu instrumento</h2></div>
      <div class="sf-inst-grid">${slist(state, 'inst').map((i, ix) => `<figure class="sf-inst"${lmk('inst', ix)}><img${fxImg(i)} src="${esc(i.img)}" alt="${esc(i.name)}" loading="lazy"/><figcaption>${esc(i.name)}${naipeCount[i.name] ? `<span class="sf-inst-n">${naipeCount[i.name]} ritmista${naipeCount[i.name] === 1 ? '' : 's'}</span>` : ''}</figcaption></figure>`).join('')}</div>
      <div class="sf-heading" style="margin-top:36px;"><div class="sf-eyebrow">HINOS METRALHA</div><h2>Ouça os hinos</h2></div>
      <div class="sf-grid-3">${slist(state, 'hinos').map((h, hi) => `<div class="sf-card"${lmk('hinos', hi)}><strong>${esc(h.name)}</strong><audio controls preload="none" src="${esc(h.src)}" style="width:100%;margin-top:10px;"></audio></div>`).join('')}</div>
      <div class="sf-heading" style="margin-top:36px;"><div class="sf-eyebrow">GALERIA</div><h2>Apresentações</h2></div>
      <div class="sf-gallery">${slist(state, 'gal').map((g, gi) => `<img src="${esc(g.img)}" alt="Bateria Metralha" loading="lazy"${lmk('gal', gi)}${fxImg(g)}/>`).join('')}</div>` : ''}
  </div></section>`;
}

function transparencyHtml(state) {
  const org = (state.orgs || []).find(o => o.id === 'org-metralha') || (state.orgs || [])[0];
  if (!org?.transparency?.enabled) return '';
  const y = String(new Date().getFullYear());
  const tx = (state.transactions || []).filter(t => t.kind !== 'transfer' && t.type !== 'Transferência' && String(t.date || '').includes(y));
  const ins = tx.filter(t => Number(t.amount) > 0), outs = tx.filter(t => Number(t.amount) < 0);
  const tot = (a) => a.reduce((s, t) => s + Math.abs(Number(t.amount || 0)), 0);
  const byCat = (a) => Object.entries(a.reduce((m, t) => { m[t.category || 'Outros'] = (m[t.category || 'Outros'] || 0) + Math.abs(Number(t.amount || 0)); return m; }, {})).sort((x, z) => z[1] - x[1]).slice(0, 5);
  const bal = (state.accounts || []).filter(a => a.active !== false).reduce((s, a) => s + Number(a.balance || 0), 0);
  const bars = (rows, total, color) => rows.map(([c, v]) => `<div class="sf-tr-row"><span>${esc(c)}</span><div class="sf-tr-bar"><i style="width:${total ? Math.round(v / total * 100) : 0}%;background:${color}"></i></div><b>${fmtBRL(v)}</b></div>`).join('') || '<div class="sf-small">Sem lançamentos.</div>';
  return `<div class="sf-heading" style="margin-top:40px;"><div class="sf-eyebrow">TRANSPARÊNCIA</div><h2>Para onde vai o dinheiro da Metralha</h2><p>Resumo de ${y}, atualizado automaticamente pelo financeiro da diretoria.</p></div>
    <div class="sf-grid-3"><div class="sf-card sf-tr-kpi"><span>Saldo em caixa</span><strong>${fmtBRL(bal)}</strong></div><div class="sf-card sf-tr-kpi"><span>Entradas no ano</span><strong style="color:#15803d">${fmtBRL(tot(ins))}</strong></div><div class="sf-card sf-tr-kpi"><span>Saídas no ano</span><strong style="color:#b91c1c">${fmtBRL(tot(outs))}</strong></div></div>
    <div class="sf-grid-2" style="margin-top:14px;"><div class="sf-card"><strong>De onde vem</strong><div style="margin-top:10px;">${bars(byCat(ins), tot(ins), '#16a34a')}</div></div><div class="sf-card"><strong>Para onde vai</strong><div style="margin-top:10px;">${bars(byCat(outs), tot(outs), '#C01A1A')}</div></div></div>`;
}

export function atleticaHtml(state, BRAND) {
  return `<section class="sf-section"><div class="sf-container">
    <div class="sf-heading"><div class="sf-eyebrow">${S(state, 'about.eyebrow')}</div><h2>${S(state, 'about.title')}</h2><p>${S(state, 'about.sub')}</p></div>
    <div class="sf-card sf-about"${mk('about.history')}>${scParas(state, 'about.history').map(p => `<p>${esc(p)}</p>`).join('')}</div>

    <div class="sf-heading" style="margin-top:40px;"><div class="sf-eyebrow">${S(state, 'dir.eyebrow')}</div><h2>${S(state, 'dir.title')}</h2></div>
    <div class="sf-carousel" id="sfDirCarousel">${slist(state, 'dir').map((d, i) => `<img src="${esc(d.img)}" alt="Diretoria Metralha" loading="lazy"${lmk('dir', i)}${fxImg(d)}/>`).join('')}</div>

    <div class="sf-heading" style="margin-top:40px;"><div class="sf-eyebrow">${S(state, 'comp.eyebrow')}</div><h2>${S(state, 'comp.title')}</h2></div>
    <div class="sf-grid-2">${slist(state, 'comp').map((c, i) => `<div class="sf-card sf-comp"${lmk('comp', i)}>${c.img ? `<img src="${esc(c.img)}" alt=""/>` : `<span class="sf-comp-ico">${c.ico || '🏆'}</span>`}<div><strong>${esc(c.name)}</strong> <span class="sf-mod-kind">${esc(c.when)}</span><p>${esc(c.text)}</p></div></div>`).join('')}</div>

    <div class="sf-heading" style="margin-top:40px;"><div class="sf-eyebrow">${S(state, 'social.eyebrow')}</div><h2>${S(state, 'social.title')}</h2><p>${S(state, 'social.sub')}</p></div>
    <div class="sf-grid-3">${slist(state, 'soc').map((a, i) => `<div class="sf-card sf-social"${lmk('soc', i)}>${a.img ? `<img src="${esc(a.img)}" alt="" loading="lazy"/>` : ''}<strong>${esc(a.name)}</strong><p>${esc(a.text)}</p></div>`).join('')}</div>

    ${transparencyHtml(state)}
    <div class="sf-heading" style="margin-top:40px;"><div class="sf-eyebrow">${S(state, 'contact.eyebrow')}</div><h2>${S(state, 'contact.title')}</h2></div>
    <div class="sf-grid-3">
      <div class="sf-card"><strong>WhatsApp de atendimento</strong><p class="sf-small"><a href="https://wa.me/55${BRAND.supportWhatsapp.replace(/\D/g, '')}" target="_blank" rel="noopener">${esc(BRAND.supportWhatsapp)}</a></p></div>
      <div class="sf-card"><strong>E-mail</strong><p class="sf-small"><a href="mailto:${esc(BRAND.email)}">${esc(BRAND.email)}</a></p></div>
      <div class="sf-card"><strong>Endereço</strong><p class="sf-small">${esc(BRAND.address)}</p></div>
    </div>
    ${(state.forms || []).filter(form=>formOpen(form)).length ? `<div class="sf-card" style="margin-top:18px;"><strong>Formulários abertos</strong><div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px;">${state.forms.filter(form=>formOpen(form)).map(f => `<button class="sf-btn sf-btn-navy sf-btn-sm" data-open-form="${f.id}">📝 ${esc(f.title)}</button>`).join('')}</div></div>` : ''}
  </div></section>`;
}

export function policyHtml(kind, BRAND, state) {
  const p = POLICIES[kind];
  if (!p) return '';
  const body = state ? scParas(state, 'pol.' + kind) : p.body;
  return `<div class="sf-policy"${mk('pol.' + kind)}>${body.map(t => `<p>${esc(t).replace('WhatsApp de atendimento', `WhatsApp de atendimento <strong>${esc(BRAND.supportWhatsapp)}</strong>`)}</p>`).join('')}</div>`;
}
export const POLICY_TITLES = Object.fromEntries(Object.entries(POLICIES).map(([k, v]) => [k, v.title]));
