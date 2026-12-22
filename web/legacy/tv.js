(() => {
  "use strict";
  const ua = navigator.userAgent;
  window.LuminaBack = () => {
    const pl = document.querySelector("#player"), md = document.querySelector("#modal");
    if (pl && !pl.hidden || md && !md.hidden) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true }));
      return true;
    }
    const h = location.hash;
    if (h && h !== "#/" && h !== "#") {
      history.length > 1 ? history.back() : location.hash = "#/";
      return true;
    }
    return false;
  };
  const qs = new URLSearchParams(location.search);
  if (qs.get("tv") === "0") localStorage.removeItem("tv");
  if (qs.get("tv") === "1") localStorage.setItem("tv", "1");
  const isTV = localStorage.getItem("tv") === "1" || /Web0S|webOS|SMART-TV|SmartTV|AFT[A-Z]|Android TV|GoogleTV|LumTV/i.test(ua);
  if (!isTV) return;
  const root = document.documentElement;
  root.classList.add("tv");
  const CANVAS = 1280;
  function fit() {
    const w = innerWidth || screen.width;
    if (w > 0) root.style.zoom = String(Math.round(w / CANVAS * 1e3) / 1e3);
  }
  fit();
  addEventListener("resize", fit);
  addEventListener("load", fit);
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;left:0;top:0;right:0;bottom:0;visibility:hidden;pointer-events:none;z-index:-1";
  root.appendChild(probe);
  const viewport = () => {
    const r = probe.getBoundingClientRect();
    return { w: r.width, h: r.height, k: r.width ? innerWidth / r.width : 1 };
  };
  window.LuminaClientX = (x) => x / viewport().k;
  const SEL = 'a[href],button:not([disabled]),input:not([type=hidden]):not([disabled]),select,textarea,[tabindex="0"]';
  const $ = (s) => document.querySelector(s);
  const nav = $("#nav"), view = $("#view");
  const visible = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const playerOpen = () => {
    const p = $("#player");
    return p && !p.hidden;
  };
  const modalOpen = () => {
    const m = $("#modal");
    return m && !m.hidden;
  };
  const scope = () => modalOpen() ? $("#modal") : playerOpen() ? $("#player") : $("#who") || document;
  const inNav = (e) => !!(e && nav && nav.contains(e));
  function skip(e) {
    const c = e.classList;
    if (c.contains("nv")) return true;
    const p = e.parentNode;
    if (p && (p.className === "dots" || p.nodeName === "H2")) return true;
    const sl = e.closest(".slide");
    return !!sl && !sl.classList.contains("on");
  }
  function cands(from) {
    const sc = scope(), vp = viewport(), rails = /* @__PURE__ */ new Map(), out = [];
    const all = (sc === document ? inNav(from) ? nav : view && document.body.contains(view) ? view : document : sc).querySelectorAll(SEL);
    for (let i = 0; i < all.length; i++) {
      const e = all[i], p = e.parentNode;
      if (p.className === "track") {
        let near = rails.get(p);
        if (near === void 0) {
          const r = p.getBoundingClientRect();
          near = r.height > 0 && r.bottom > -vp.h * 1.5 && r.top < vp.h * 2.5;
          rails.set(p, near);
        }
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
      if (d < Math.min(a.height, b.height) * 0.5 + 1) continue;
      const gap = Math.max(0, down ? b.top - a.bottom : a.top - b.bottom);
      const sc = gap * 6 + gapH(a, b) + Math.abs(b.left + b.width / 2 - ax) * 0.1;
      if (sc < bs) {
        bs = sc;
        best = e;
      }
    }
    return best;
  }
  function pickHorizontal(cur, right) {
    const p = cur.parentNode;
    if (p && p.className === "track") return right ? cur.nextElementSibling : cur.previousElementSibling;
    const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bs = Infinity;
    for (const e of cands(cur)) {
      if (e === cur) continue;
      const b = e.getBoundingClientRect(), bx = b.left + b.width / 2;
      if (right ? bx <= ax + 2 : bx >= ax - 2) continue;
      const over = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (over < Math.min(a.height, b.height) * 0.4) continue;
      const sc = gapH(a, b) + Math.abs(b.top + b.height / 2 - ay) * 2;
      if (sc < bs) {
        bs = sc;
        best = e;
      }
    }
    return best;
  }
  function focusEl(e) {
    e.focus({ preventScroll: true });
    reveal(e);
  }
  function move(key) {
    const sc = scope();
    let cur = document.activeElement;
    const lost = !cur || cur === document.body || cur === root || sc !== document && !sc.contains(cur) || !visible(cur);
    if (lost) {
      const m = sc === document && recall();
      if (m && visible(m) && !skip(m)) cur = m;
      else {
        const f = firstFocus();
        if (f) focusEl(f);
        return true;
      }
    }
    const vert = key === "ArrowUp" || key === "ArrowDown";
    let best = vert ? pickVertical(cur, key === "ArrowDown") : pickHorizontal(cur, key === "ArrowRight");
    if (best && (skip(best) || !visible(best))) best = null;
    if (best) {
      focusEl(best);
      return true;
    }
    if (lost) {
      focusEl(cur);
      return true;
    }
    if (sc !== document) return !vert;
    if (inNav(cur)) {
      if (key === "ArrowRight") {
        const f = target();
        if (f) focusEl(f);
      }
      return true;
    }
    if (key === "ArrowLeft" && nav) {
      const n = nav.querySelector(".ni.on") || nav.querySelector(".ni");
      if (n) focusEl(n);
      return true;
    }
    if (key === "ArrowRight" && cur.closest(".hero")) {
      const d = $(".hero .dots .on"), n = d && (d.nextElementSibling || d.parentNode.firstElementChild);
      if (n) n.click();
      return true;
    }
    const k = viewport();
    if (key === "ArrowDown") scrollBy(0, k.h * k.k * 0.5);
    else if (key === "ArrowUp") scrollTo(0, 0);
    return true;
  }
  function reveal(e) {
    const track = e.parentNode && e.parentNode.className === "track" ? e.parentNode : null;
    if (track) {
      const t2 = track.getBoundingClientRect(), r2 = e.getBoundingClientRect(), z = t2.width / (track.offsetWidth || t2.width) || 1, m = 90 * z;
      if (r2.left < t2.left + m) track.scrollLeft -= (t2.left + m - r2.left) / z;
      else if (r2.right > t2.right - m) track.scrollLeft += (r2.right - t2.right + m) / z;
    } else {
      for (let p = e.parentElement; p && p !== document.body && p !== root; p = p.parentElement) {
        if (p.scrollHeight <= p.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(p).overflowY)) continue;
        const t2 = p.getBoundingClientRect(), r2 = e.getBoundingClientRect(), z = t2.height / (p.offsetHeight || t2.height) || 1, m = Math.min(24 * z, t2.height * 0.1);
        if (r2.top < t2.top + m) p.scrollTop -= (t2.top + m - r2.top) / z;
        else if (r2.bottom > t2.bottom - m) p.scrollTop += (r2.bottom - t2.bottom + m) / z;
      }
    }
    if (!view || !view.contains(e)) return;
    if (e.closest(".hero")) {
      scrollTo(0, 0);
      return;
    }
    const vp = viewport(), r = e.getBoundingClientRect(), sec = track && track.closest(".row");
    const top = sec ? sec.getBoundingClientRect().top : r.top, h = r.bottom - top;
    if (top >= vp.h * 0.05 && r.bottom <= vp.h * 0.93) return;
    const dy = h > vp.h * 0.8 ? r.top - vp.h * 0.1 : top + h / 2 - vp.h * 0.5;
    scrollBy(0, dy * vp.k);
  }
  const mem = {};
  const here = () => (location.hash || "#/").split("?")[0];
  const same = (e) => {
    const c = (e.className || "").split(" ")[0];
    return c ? view.querySelectorAll(e.tagName + "." + c) : [];
  };
  function remember(e) {
    const all = same(e);
    mem[here()] = { e, tag: e.tagName, cls: (e.className || "").split(" ")[0], href: e.getAttribute("href"), i: Array.prototype.indexOf.call(all, e) };
  }
  function recall() {
    const m = mem[here()];
    if (!m || !view) return null;
    if (view.contains(m.e)) return m.e;
    if (!m.cls) return null;
    const all = view.querySelectorAll(m.tag + "." + m.cls), at = all[m.i];
    if (m.href == null) return at || null;
    if (at && at.getAttribute("href") === m.href) return at;
    for (let i = 0; i < all.length; i++) if (all[i].getAttribute("href") === m.href) return all[i];
    return null;
  }
  function firstFocus() {
    const sc = scope();
    if (sc !== document) return sc.querySelector(".btn.pri,.pfb") || cands()[0];
    const v = view && document.body.contains(view) ? view : document.body;
    const f = v.querySelector(".slide.on .btn.pri") || v.querySelector(".tabs a.on") || v.querySelector(".card,.ch,.det .btn.pri,.ep") || v.querySelector(".btn.pri");
    if (f && visible(f)) return f;
    return Array.prototype.find.call(v.querySelectorAll(SEL), (e) => !skip(e) && visible(e)) || null;
  }
  const target = () => {
    const m = scope() === document && recall();
    return m && visible(m) && !skip(m) ? m : firstFocus();
  };
  let t = 0;
  function focusFirst(tries) {
    if (playerOpen() || modalOpen() || $("#who")) return;
    const a = document.activeElement;
    if (a && a !== document.body && a !== root && visible(a) && !skip(a)) return;
    const m = mem[here()];
    if (m && !recall() && tries > 0) {
      t = setTimeout(() => focusFirst(tries - 1), 90);
      return;
    }
    const f = target();
    if (f) focusEl(f);
  }
  const settle = (ms) => {
    clearTimeout(t);
    t = setTimeout(() => focusFirst(6), ms);
  };
  if (view) new MutationObserver(() => settle(60)).observe(view, { childList: true });
  ["#player", "#modal"].forEach((s) => {
    const n = $(s);
    if (n) new MutationObserver(() => {
      if (n.hidden) settle(30);
    }).observe(n, { attributes: true, attributeFilter: ["hidden"] });
  });
  let acted = 0;
  addEventListener("click", () => {
    acted = Date.now();
  }, true);
  addEventListener("hashchange", () => {
    if (Date.now() - acted < 1e3) delete mem[here()];
    const a = document.activeElement;
    if (a && a !== document.body && a.tagName !== "INPUT") a.blur();
    settle(400);
  });
  addEventListener("focusin", (e) => {
    if (nav) nav.classList.toggle("open", inNav(e.target));
    if (view && view.contains(e.target)) remember(e.target);
  });
  addEventListener("focusout", () => setTimeout(() => {
    if (nav && !inNav(document.activeElement)) nav.classList.remove("open");
  }, 0));
  if (nav) nav.addEventListener("click", (e) => {
    if (!e.target.closest(".ni[data-h]")) return;
    if (document.activeElement) document.activeElement.blur();
    settle(400);
  });
  let mx = -1, my = -1, mt = 0;
  addEventListener("mousemove", (e) => {
    if (e.clientX === mx && e.clientY === my) return;
    const first = mx < 0;
    mx = e.clientX;
    my = e.clientY;
    const now = Date.now();
    if (first || now - mt < 60 || playerOpen()) return;
    mt = now;
    const el = e.target.closest && e.target.closest(SEL), a = document.activeElement;
    if (el && !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) {
      if (el !== a && !skip(el)) el.focus({ preventScroll: true });
    } else if (inNav(a) && !nav.contains(e.target)) a.blur();
  });
  const KEYS = { 461: "back", 10009: "back", 8: "back", 27: "back", 405: "yellow", 406: "blue", 403: "red", 404: "green", 179: "pp", 415: "play", 19: "pause", 413: "stop", 412: "rew", 417: "ff", 85: "pp" };
  let lastKey = 0;
  addEventListener("keydown", (e) => {
    if (e.key === "Enter") acted = Date.now();
    const typing = e.target.tagName === "INPUT" && e.target.type !== "range" || e.target.tagName === "TEXTAREA";
    const k = KEYS[e.keyCode] || (e.key === "GoBack" || e.key === "BrowserBack" ? "back" : "");
    if (k === "yellow") {
      e.preventDefault();
      try {
        const q = new URLSearchParams(location.search).get("app");
        if (q) sessionStorage.setItem("lumina.app", q);
      } catch (e2) {
      }
      let app = "";
      try {
        app = sessionStorage.getItem("lumina.app") || "";
      } catch (e2) {
      }
      if (parent !== window) {
        try {
          parent.postMessage({ lumina: "setup" }, "*");
        } catch (e2) {
        }
      } else if (app) location.href = app + "#setup";
      return;
    }
    if (k === "back") {
      if (typing && e.keyCode === 8) return;
      if (modalOpen() || playerOpen()) return;
      if (e.keyCode === 27 || e.key === "Escape") return;
      const h = location.hash;
      if (h && h !== "#/" && h !== "#") {
        e.preventDefault();
        acted = 0;
        history.length > 1 ? history.back() : location.hash = "#/";
      }
      return;
    }
    if (typing && e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    if (playerOpen() && !modalOpen()) {
      if (!(e.target.closest && e.target.closest(".pmsg,.tmenu"))) return;
    }
    if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight") {
      if (e.target.type === "range" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) return;
      if (e.repeat && Date.now() - lastKey < 80) {
        e.preventDefault();
        return;
      }
      if (move(e.key)) e.preventDefault();
      lastKey = Date.now();
    } else if (e.key === "Enter" && e.target.getAttribute && e.target.getAttribute("role") === "button") {
      e.preventDefault();
      e.target.click();
    }
  }, true);
  const st = document.createElement("style");
  st.textContent = ".tv,.tv *{cursor:none!important}";
  document.head.appendChild(st);
})();
