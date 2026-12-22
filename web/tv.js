/* Modo TV: navegación con mando (flechas, OK, Atrás), foco inicial y teclas de colores/multimedia.
   Se activa solo en televisores/apps (UA), con ?tv=1 o si localStorage.tv === '1'. */
(() => {
'use strict';
const ua = navigator.userAgent;
// gancho para las apps nativas (botón Atrás): devuelve true si la web lo ha gestionado
window.LuminaBack = () => {
  const pl = document.querySelector('#player'), md = document.querySelector('#modal');
  if ((pl && !pl.hidden) || (md && !md.hidden)) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true })); return true; }
  const h = location.hash;
  if (h && h !== '#/' && h !== '#') { history.length > 1 ? history.back() : (location.hash = '#/'); return true; }
  return false;
};
const qs = new URLSearchParams(location.search);
if (qs.get('tv') === '0') localStorage.removeItem('tv');
if (qs.get('tv') === '1') localStorage.setItem('tv', '1');
const isTV = localStorage.getItem('tv') === '1' || /Web0S|webOS|SMART-TV|SmartTV|AFT[A-Z]|Android TV|GoogleTV|LumTV/i.test(ua);
if (!isTV) return;
const root = document.documentElement;
root.classList.add('tv');

/* ---------- escala: el mismo lienzo de 1280×720 en todas las teles ----------
   Cada aparato da un ancho distinto (LG 1920, Fire TV 960…): se amplía o reduce para que todo se vea igual de grande. */
const CANVAS = 1280;
function fit() {
  const w = innerWidth || screen.width;
  if (w > 0) root.style.zoom = String(Math.round(w / CANVAS * 1000) / 1000);
}
fit();
addEventListener('resize', fit);
addEventListener('load', fit);

/* Coordenadas: con zoom, los Chromium antiguos (webOS) dan getBoundingClientRect() sin ampliar y los nuevos ampliado,
   mientras que innerHeight, scrollBy y clientX van siempre en píxeles de ventana. Un elemento fijo que ocupa la ventana
   da la equivalencia en ambos casos: w/h en unidades de rect y k para pasar de rect a píxeles de ventana. */
const probe = document.createElement('div');
probe.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;visibility:hidden;pointer-events:none;z-index:-1';
root.appendChild(probe);
const viewport = () => { const r = probe.getBoundingClientRect(); return { w: r.width, h: r.height, k: r.width ? innerWidth / r.width : 1 }; };
window.LuminaClientX = x => x / viewport().k; // clientX → unidades de getBoundingClientRect

const SEL = 'a[href],button:not([disabled]),input:not([type=hidden]):not([disabled]),select,textarea,[tabindex="0"]';
const $ = s => document.querySelector(s);
const nav = $('#nav'), view = $('#view');
const visible = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
const playerOpen = () => { const p = $('#player'); return p && !p.hidden; };
const modalOpen = () => { const m = $('#modal'); return m && !m.hidden; };
const scope = () => modalOpen() ? $('#modal') : playerOpen() ? $('#player') : $('#who') || document;
const inNav = e => !!(e && nav && nav.contains(e));

// lo que no debe recibir el foco del mando: flechas de las filas, puntos y portadas ocultas del carrusel, títulos de fila
function skip(e) {
  const c = e.classList;
  if (c.contains('nv')) return true;
  const p = e.parentNode;
  if (p && (p.className === 'dots' || p.nodeName === 'H2')) return true;
  const sl = e.closest('.slide');
  return !!sl && !sl.classList.contains('on');
}

// candidatos en vertical; las filas de tarjetas que quedan lejos de la pantalla se descartan enteras, sin medir sus tarjetas
function cands(from) {
  const sc = scope(), vp = viewport(), rails = new Map(), out = [];
  const all = (sc === document ? (inNav(from) ? nav : view && document.body.contains(view) ? view : document) : sc).querySelectorAll(SEL);
  for (let i = 0; i < all.length; i++) {
    const e = all[i], p = e.parentNode;
    if (p.className === 'track') {
      let near = rails.get(p);
      if (near === undefined) { const r = p.getBoundingClientRect(); near = r.height > 0 && r.bottom > -vp.h * 1.5 && r.top < vp.h * 2.5; rails.set(p, near); }
      if (!near) continue;
    }
    if (!skip(e) && visible(e)) out.push(e);
  }
  return out;
}

const gapH = (a, b) => Math.max(0, b.left - a.right, a.left - b.right);

function pickVertical(cur, down) {
  const a = cur.getBoundingClientRect(), ay = a.top + a.height / 2, ax = a.left + a.width / 2;
  let best = null, bs = Infinity;
  for (const e of cands(cur)) {
    if (e === cur) continue;
    const b = e.getBoundingClientRect(), by = b.top + b.height / 2, d = down ? by - ay : ay - by;
    if (d < Math.min(a.height, b.height) * .5 + 1) continue;            // misma línea
    const gap = Math.max(0, down ? b.top - a.bottom : a.top - b.bottom);
    // manda la línea más cercana; dentro de ella, lo que esté justo encima o debajo
    const sc = gap * 6 + gapH(a, b) + Math.abs(b.left + b.width / 2 - ax) * .1;
    if (sc < bs) { bs = sc; best = e; }
  }
  return best;
}

function pickHorizontal(cur, right) {
  const p = cur.parentNode;
  if (p && p.className === 'track') return right ? cur.nextElementSibling : cur.previousElementSibling; // fila: el vecino, sin medir nada
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, bs = Infinity;
  for (const e of cands(cur)) {
    if (e === cur) continue;
    const b = e.getBoundingClientRect(), bx = b.left + b.width / 2;
    if (right ? bx <= ax + 2 : bx >= ax - 2) continue;
    const over = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (over < Math.min(a.height, b.height) * .4) continue;             // solo en la misma línea
    const sc = gapH(a, b) + Math.abs(b.top + b.height / 2 - ay) * 2;
    if (sc < bs) { bs = sc; best = e; }
  }
  return best;
}

function focusEl(e) { e.focus({ preventScroll: true }); reveal(e); }

function move(key) {
  const sc = scope(); let cur = document.activeElement;
  const lost = !cur || cur === document.body || cur === root || (sc !== document && !sc.contains(cur)) || !visible(cur);
  if (lost) {
    const m = sc === document && recall();
    if (m && visible(m) && !skip(m)) cur = m;                            // se sigue desde lo último seleccionado
    else { const f = firstFocus(); if (f) focusEl(f); return true; }
  }
  const vert = key === 'ArrowUp' || key === 'ArrowDown';
  let best = vert ? pickVertical(cur, key === 'ArrowDown') : pickHorizontal(cur, key === 'ArrowRight');
  if (best && (skip(best) || !visible(best))) best = null;
  if (best) { focusEl(best); return true; }
  if (lost) { focusEl(cur); return true; }
  if (sc !== document) return !vert;
  if (inNav(cur)) { if (key === 'ArrowRight') { const f = target(); if (f) focusEl(f); } return true; }
  if (key === 'ArrowLeft' && nav) { const n = nav.querySelector('.ni.on') || nav.querySelector('.ni'); if (n) focusEl(n); return true; }
  if (key === 'ArrowRight' && cur.closest('.hero')) { const d = $('.hero .dots .on'), n = d && (d.nextElementSibling || d.parentNode.firstElementChild); if (n) n.click(); return true; }
  // al borde de lo ya pintado: se desplaza (se añaden más filas) o se vuelve arriba del todo
  const k = viewport();
  if (key === 'ArrowDown') scrollBy(0, k.h * k.k * .5); else if (key === 'ArrowUp') scrollTo(0, 0);
  return true;
}

// deja el elemento entero dentro de la pantalla, desplazando su fila, su panel y la página
function reveal(e) {
  const track = e.parentNode && e.parentNode.className === 'track' ? e.parentNode : null;
  if (track) {
    const t = track.getBoundingClientRect(), r = e.getBoundingClientRect(), z = t.width / (track.offsetWidth || t.width) || 1, m = 90 * z;
    if (r.left < t.left + m) track.scrollLeft -= (t.left + m - r.left) / z;
    else if (r.right > t.right - m) track.scrollLeft += (r.right - t.right + m) / z;
  } else {
    for (let p = e.parentElement; p && p !== document.body && p !== root; p = p.parentElement) {
      if (p.scrollHeight <= p.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(p).overflowY)) continue;
      const t = p.getBoundingClientRect(), r = e.getBoundingClientRect(), z = t.height / (p.offsetHeight || t.height) || 1, m = Math.min(24 * z, t.height * .1);
      if (r.top < t.top + m) p.scrollTop -= (t.top + m - r.top) / z;
      else if (r.bottom > t.bottom - m) p.scrollTop += (r.bottom - t.bottom + m) / z;
    }
  }
  if (!view || !view.contains(e)) return;                                // menú, diálogos y reproductor son fijos
  if (e.closest('.hero')) { scrollTo(0, 0); return; }
  const vp = viewport(), r = e.getBoundingClientRect(), sec = track && track.closest('.row');
  const top = sec ? sec.getBoundingClientRect().top : r.top, h = r.bottom - top;
  if (top >= vp.h * .05 && r.bottom <= vp.h * .93) return;
  const dy = h > vp.h * .8 ? r.top - vp.h * .1 : top + h / 2 - vp.h * .5;
  scrollBy(0, dy * vp.k);
}

/* ---------- foco inicial y memoria del foco por pantalla ---------- */
const mem = {};                                                          // hash → qué estaba seleccionado
const here = () => (location.hash || '#/').split('?')[0];
const same = e => { const c = (e.className || '').split(' ')[0]; return c ? view.querySelectorAll(e.tagName + '.' + c) : []; };
function remember(e) {
  const all = same(e);
  mem[here()] = { e, tag: e.tagName, cls: (e.className || '').split(' ')[0], href: e.getAttribute('href'), i: Array.prototype.indexOf.call(all, e) };
}
function recall() {
  const m = mem[here()]; if (!m || !view) return null;
  if (view.contains(m.e)) return m.e;                                    // sigue ahí
  if (!m.cls) return null;
  const all = view.querySelectorAll(m.tag + '.' + m.cls), at = all[m.i];
  if (m.href == null) return at || null;
  if (at && at.getAttribute('href') === m.href) return at;
  for (let i = 0; i < all.length; i++) if (all[i].getAttribute('href') === m.href) return all[i];
  return null;
}
function firstFocus() {
  const sc = scope();
  if (sc !== document) return sc.querySelector('.btn.pri,.pfb') || cands()[0];
  const v = view && document.body.contains(view) ? view : document.body; // la pantalla de acceso sustituye a toda la página
  const f = v.querySelector('.slide.on .btn.pri') || v.querySelector('.tabs a.on') || v.querySelector('.card,.ch,.det .btn.pri,.ep') || v.querySelector('.btn.pri');
  if (f && visible(f)) return f;
  return Array.prototype.find.call(v.querySelectorAll(SEL), e => !skip(e) && visible(e)) || null; // nunca el menú: cargando, se espera
}
const target = () => { const m = scope() === document && recall(); return m && visible(m) && !skip(m) ? m : firstFocus(); };

let t = 0;
function focusFirst(tries) {
  if (playerOpen() || modalOpen() || $('#who')) return;
  const a = document.activeElement;
  if (a && a !== document.body && a !== root && visible(a) && !skip(a)) return;
  const m = mem[here()];
  if (m && !recall() && tries > 0) { t = setTimeout(() => focusFirst(tries - 1), 90); return; } // la fila aún no se ha pintado
  const f = target(); if (f) focusEl(f);
}
const settle = ms => { clearTimeout(t); t = setTimeout(() => focusFirst(6), ms); };
if (view) new MutationObserver(() => settle(60)).observe(view, { childList: true });
// al cerrar el reproductor o un diálogo, el foco vuelve a donde estaba
['#player', '#modal'].forEach(s => { const n = $(s); if (n) new MutationObserver(() => { if (n.hidden) settle(30); }).observe(n, { attributes: true, attributeFilter: ['hidden'] }); });

let acted = 0;                                                           // última vez que se pulsó OK o se hizo clic
addEventListener('click', () => { acted = Date.now(); }, true);
addEventListener('hashchange', () => {
  if (Date.now() - acted < 1000) delete mem[here()];                     // se ha entrado: empieza por arriba. Si se ha vuelto atrás, se recupera
  const a = document.activeElement; if (a && a !== document.body && a.tagName !== 'INPUT') a.blur();
  settle(400);
});

/* ---------- menú lateral: abierto solo mientras el foco está dentro ---------- */
addEventListener('focusin', e => {
  if (nav) nav.classList.toggle('open', inNav(e.target));
  if (view && view.contains(e.target)) remember(e.target);
});
addEventListener('focusout', () => setTimeout(() => { if (nav && !inNav(document.activeElement)) nav.classList.remove('open'); }, 0));
if (nav) nav.addEventListener('click', e => {                            // elegida una opción, el foco pasa al contenido (aunque ya se estuviera en ella)
  if (!e.target.closest('.ni[data-h]')) return;
  if (document.activeElement) document.activeElement.blur();
  settle(400);
});

/* ---------- puntero del Magic Remote: mover el puntero selecciona, para que nunca haya dos cosas marcadas ---------- */
let mx = -1, my = -1, mt = 0;
addEventListener('mousemove', e => {
  if (e.clientX === mx && e.clientY === my) return;                      // webOS repite el evento sin que se mueva
  const first = mx < 0; mx = e.clientX; my = e.clientY;
  const now = Date.now(); if (first || now - mt < 60 || playerOpen()) return; mt = now;
  const el = e.target.closest && e.target.closest(SEL), a = document.activeElement;
  if (el && !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) { if (el !== a && !skip(el)) el.focus({ preventScroll: true }); }
  else if (inNav(a) && !nav.contains(e.target)) a.blur();                // el puntero ha salido del menú: se cierra
});

const KEYS = { 461: 'back', 10009: 'back', 8: 'back', 27: 'back', 405: 'yellow', 406: 'blue', 403: 'red', 404: 'green', 179: 'pp', 415: 'play', 19: 'pause', 413: 'stop', 412: 'rew', 417: 'ff', 85: 'pp' };

let lastKey = 0;
addEventListener('keydown', e => {
  if (e.key === 'Enter') acted = Date.now();
  const typing = e.target.tagName === 'INPUT' && e.target.type !== 'range' || e.target.tagName === 'TEXTAREA';
  const k = KEYS[e.keyCode] || (e.key === 'GoBack' || e.key === 'BrowserBack' ? 'back' : '');
  if (k === 'yellow') {
    e.preventDefault();
    try { const q = new URLSearchParams(location.search).get('app'); if (q) sessionStorage.setItem('lumina.app', q); } catch {}
    let app = ''; try { app = sessionStorage.getItem('lumina.app') || ''; } catch {}
    if (parent !== window) { try { parent.postMessage({ lumina: 'setup' }, '*'); } catch {} }
    else if (app) location.href = app + '#setup';
    return;
  }
  if (k === 'back') {
    if (typing && e.keyCode === 8) return;          // retroceso en un campo de texto
    if (modalOpen() || playerOpen()) return;         // los gestiona su propio Escape/cerrar
    if (e.keyCode === 27 || e.key === 'Escape') return;
    const h = location.hash;
    if (h && h !== '#/' && h !== '#') { e.preventDefault(); acted = 0; history.length > 1 ? history.back() : (location.hash = '#/'); }
    return;                                          // en inicio: la plataforma sale de la app
  }
  if (typing && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  if (playerOpen() && !modalOpen()) {
    if (!(e.target.closest && e.target.closest('.pmsg,.tmenu'))) return; // reproductor: sus propias teclas
  }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    if (e.target.type === 'range' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
    // tecla mantenida: si la tele no da abasto, se descartan repeticiones en vez de acumularlas
    if (e.repeat && Date.now() - lastKey < 80) { e.preventDefault(); return; }
    if (move(e.key)) e.preventDefault();
    lastKey = Date.now();
  } else if (e.key === 'Enter' && e.target.getAttribute && e.target.getAttribute('role') === 'button') {
    e.preventDefault(); e.target.click();
  }
}, true);

// un cursor visible no tiene sentido en TV
const st = document.createElement('style');
st.textContent = '.tv,.tv *{cursor:none!important}';
document.head.appendChild(st);
})();
