var __async = (__this, __arguments, generator) => {
  return new Promise((resolve, reject) => {
    var fulfilled = (value) => {
      try {
        step(generator.next(value));
      } catch (e) {
        reject(e);
      }
    };
    var rejected = (value) => {
      try {
        step(generator.throw(value));
      } catch (e) {
        reject(e);
      }
    };
    var step = (x) => x.done ? resolve(x.value) : Promise.resolve(x.value).then(fulfilled, rejected);
    step((generator = generator.apply(__this, __arguments)).next());
  });
};
(() => {
  "use strict";
  const { el, icon, api, post, toast, modal, fmtT, clock, initials, sleep, $ } = window.L;
  const root = $("#player");
  let st = null;
  let lastLiveId = 0;
  let mpegtsP = null;
  const btn = (ic, label, fn, cls = "") => el("button", { class: "pbtn " + cls, "aria-label": label, title: label, onclick: fn }, icon(ic));
  const btnT = (txt, label, fn) => el("button", { class: "pbtn t", "aria-label": label, title: label, onclick: fn, text: txt });
  function loadMpegts() {
    if (window.mpegts) return Promise.resolve(window.mpegts);
    return mpegtsP || (mpegtsP = new Promise((res, rej) => {
      const s = el("script", { src: "/vendor/mpegts.min.js" });
      s.onload = () => res(window.mpegts);
      s.onerror = () => {
        mpegtsP = null;
        rej(new Error("No se pudo cargar el reproductor de TV en directo"));
      };
      document.head.append(s);
    }));
  }
  function openUI(kind) {
    var _a;
    teardown(false);
    const v = el("video", { playsinline: "", preload: "auto", poster: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" });
    const ui = { v };
    ui.title = el("div", { class: "ptit" });
    ui.sub = el("div", { class: "psub" });
    ui.spin = el("div", { class: "spin" });
    ui.msg = el("div", { class: "pmsg", hidden: true });
    ui.top = el(
      "div",
      { class: "ptop" },
      btn("back", "Cerrar", close),
      el("div", { style: "min-width:0" }, ui.title, ui.sub),
      kind === "live" ? el("span", { class: "liveb", style: "margin-left:auto", text: "EN DIRECTO" }) : null
    );
    ui.wrap = el("div", { class: "pw" }, v, ui.top, ui.spin, ui.msg);
    st = { kind, ui, tok: 0, retries: 0 };
    try {
      if (!(history.state && history.state.lp)) history.pushState({ lp: 1 }, "");
    } catch (e) {
    }
    try {
      if (window.LuminaApp && LuminaApp.immersive) LuminaApp.immersive(true);
    } catch (e) {
    }
    const vol = parseFloat((_a = localStorage.getItem("lvol")) != null ? _a : "1");
    v.volume = isNaN(vol) ? 1 : vol;
    v.addEventListener("waiting", () => {
      ui.spin.hidden = false;
      if (st && v.currentTime > 1) st.waitAt = Date.now();
    });
    v.addEventListener("playing", () => {
      ui.spin.hidden = true;
      if (st) st.retries = 0;
      syncPP();
      if (st && st.waitAt) {
        const d = (Date.now() - st.waitAt) / 1e3;
        st.waitAt = 0;
        if (d > 2.5) {
          let ahead2 = 0;
          try {
            const b = v.buffered;
            if (b.length) ahead2 = b.end(b.length - 1) - v.currentTime;
          } catch (e) {
          }
          report("".concat(st.kind === "live" ? "directo \xAB".concat(st.chan.n, "\xBB (modo ").concat(st.clean || 0, ")") : "".concat(what(), " (modo ").concat(st.mode, ")"), " parado ").concat(d.toFixed(1), " s esperando datos; b\xFAfer ").concat(ahead2.toFixed(1), " s"));
        }
      }
    });
    v.addEventListener("canplay", () => ui.spin.hidden = true);
    v.addEventListener("pause", () => {
      syncPP();
      if (st && st.kind === "vod") saveProgress();
    });
    v.addEventListener("play", syncPP);
    v.addEventListener("volumechange", () => {
      if (!st || !st.ui.vol) return;
      st.ui.vol.value = v.muted ? 0 : v.volume;
      st.ui.mute.replaceChildren(icon(v.muted || v.volume === 0 ? "mute" : "vol"));
    });
    ui.wrap.addEventListener("mousemove", wake);
    ui.wrap.addEventListener("pointerdown", wake);
    ui.wrap.addEventListener("click", (e) => {
      if ((e.target === v || e.target === ui.wrap) && st && st.kind === "vod") toggle();
    });
    ui.wrap.addEventListener("dblclick", (e) => {
      if (e.target === v) toggleFS();
    });
    document.addEventListener("keydown", onKey, true);
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    root.replaceChildren(ui.wrap);
    root.hidden = false;
    document.body.classList.add("noscroll");
    wake();
    return ui;
  }
  function wake() {
    if (!st) return;
    const w = st.ui.wrap;
    w.classList.remove("idle");
    clearTimeout(st.idleT);
    st.idleT = setTimeout(() => {
      if (st && (st.kind === "live" || !st.ui.v.paused) && st.ui.msg.hidden && (!st.ui.tm || st.ui.tm.hidden)) st.ui.wrap.classList.add("idle");
    }, 3200);
  }
  function syncPP() {
    if (st && st.ui.pp) st.ui.pp.replaceChildren(icon(st.ui.v.paused ? "play" : "pause"));
  }
  function toggle() {
    const v = st.ui.v;
    v.paused ? v.play().catch(() => {
    }) : v.pause();
  }
  function toggleFS() {
    if (document.fullscreenElement) document.exitFullscreen();
    else (root.requestFullscreen || root.webkitRequestFullscreen || (() => {
    })).call(root);
  }
  function showMsg(text, actions) {
    var _a;
    const m = st.ui.msg;
    m.replaceChildren(el("p", { text }), el("div", { class: "acts" }, (actions || []).map((a) => el("button", { class: "btn" + (a.pri ? " pri" : ""), text: a.label, onclick: () => {
      hideMsg();
      a.fn && a.fn();
    } }))));
    m.hidden = false;
    st.ui.spin.hidden = true;
    st.ui.wrap.classList.remove("idle");
    (_a = m.querySelector(".btn.pri") || m.querySelector(".btn")) == null ? void 0 : _a.focus();
  }
  function hideMsg() {
    if (st) st.ui.msg.hidden = true;
  }
  function volumeControls(ui) {
    ui.mute = btn("vol", "Silenciar", () => {
      ui.v.muted = !ui.v.muted;
    });
    ui.vol = el("input", {
      class: "vol",
      type: "range",
      min: "0",
      max: "1",
      step: "0.05",
      "aria-label": "Volumen",
      value: ui.v.volume,
      oninput: (e) => {
        ui.v.muted = false;
        ui.v.volume = +e.target.value;
        localStorage.setItem("lvol", e.target.value);
      }
    });
    return [ui.mute, ui.vol];
  }
  const isTvUI = () => document.documentElement.classList.contains("tv");
  function onKey(e) {
    if (!st || !$("#modal").hidden) return;
    if (e.target.tagName === "INPUT" && e.target.type !== "range") return;
    const v = st.ui.v, live2 = st.kind === "live";
    if (isWebOS && e.keyCode === 461 && history.state && history.state.lp) return;
    if (st.ui.tm && !st.ui.tm.hidden) {
      if (e.key === "Escape" || e.key === "c" || e.keyCode === 461 || e.keyCode === 10009) {
        e.preventDefault();
        e.stopPropagation();
        toggleMenu(false);
        return;
      }
      if (e.target.closest && e.target.closest(".tmenu")) return;
    }
    let h = true;
    const kc = { 461: "Escape", 10009: "Escape", 179: "MediaPlayPause", 415: "MediaPlay", 19: "MediaPause", 417: "MediaFastForward", 412: "MediaRewind", 413: "Escape", 405: "i" }[e.keyCode];
    switch (kc || e.key) {
      case "Escape":
      case "GoBack":
      case "BrowserBack":
        close();
        break;
      case "Enter":
        if (e.target === document.body || e.target === v || e.target === st.ui.wrap) {
          if (live2) toggleGuide();
          else toggle();
        } else h = false;
        break;
      case "MediaPlayPause":
      case "MediaPlay":
      case "MediaPause":
        if (!live2) toggle();
        break;
      case "MediaTrackNext":
        if (live2) zap(1);
        else if (st.it && st.it.next) next();
        break;
      case "MediaTrackPrevious":
        if (live2) zap(-1);
        break;
      case "MediaFastForward":
        if (!live2) skip(30);
        break;
      case "MediaRewind":
        if (!live2) skip(-30);
        break;
      case " ":
      case "k":
        if (!live2) toggle();
        break;
      case "ArrowLeft":
        if (!live2) skip(e.shiftKey ? -30 : -10);
        break;
      case "ArrowRight":
        if (!live2) skip(e.shiftKey ? 30 : 10);
        break;
      case "ArrowUp":
        if (live2) zap(1);
        else if (isTvUI()) toggleMenu();
        else {
          v.muted = false;
          v.volume = Math.min(1, v.volume + 0.05);
        }
        break;
      case "ArrowDown":
        if (live2) zap(-1);
        else if (isTvUI()) toggleMenu();
        else v.volume = Math.max(0, v.volume - 0.05);
        break;
      case "PageUp":
        if (live2) zap(1);
        break;
      case "PageDown":
        if (live2) zap(-1);
        break;
      case "f":
        toggleFS();
        break;
      case "m":
        v.muted = !v.muted;
        break;
      case "c":
        if (!live2) toggleMenu();
        break;
      case "i":
        if (live2) toggleGuide();
        break;
      case "n":
        if (!live2 && st.it && st.it.next) next();
        break;
      default:
        h = false;
    }
    if (h) {
      e.preventDefault();
      e.stopPropagation();
      wake();
    }
  }
  addEventListener("popstate", () => {
    if (!st || history.state && history.state.lp) return;
    if (st.ui.tm && !st.ui.tm.hidden) {
      toggleMenu(false);
      try {
        history.pushState({ lp: 1 }, "");
      } catch (e) {
      }
      return;
    }
    close(true);
  });
  const isWebOS = /Web0S|webOS/i.test(navigator.userAgent);
  function close(fromHistory) {
    const had = !!st;
    if (fromHistory !== true && history.state && history.state.lp) {
      try {
        history.back();
      } catch (e) {
      }
    }
    teardown(true);
    if (had && window.L.refresh) {
      window.L.refresh();
      setTimeout(() => {
        if (!st && window.L.refresh) window.L.refresh();
      }, 1500);
    }
  }
  function teardown(save) {
    if (!st) return;
    if (st.kind === "vod") saveProgress();
    const s = st;
    st = null;
    clearTimeout(s.idleT);
    clearTimeout(s.pendT);
    clearInterval(s.timer);
    clearInterval(s.wd);
    if (s.mp) {
      try {
        s.mp.pause();
        s.mp.unload();
        s.mp.detachMediaElement();
        s.mp.destroy();
      } catch (e) {
      }
    }
    try {
      s.ui.v.pause();
      s.ui.v.removeAttribute("src");
      s.ui.v.load();
    } catch (e) {
    }
    root.replaceChildren();
    root.hidden = true;
    try {
      if (window.LuminaApp && LuminaApp.immersive && !st) LuminaApp.immersive(false);
    } catch (e) {
    }
    document.body.classList.remove("noscroll");
    document.removeEventListener("keydown", onKey, true);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {
    });
  }
  const dur = () => st.dur || (isFinite(st.ui.v.duration) ? st.ui.v.duration : 0);
  const cur = () => st.wait != null ? st.wait : st.base + (st.ui.v.currentTime || 0);
  function saveProgress() {
    if (!st || st.kind !== "vod" || !st.ui.v.src) return;
    const c = cur(), d = dur();
    if (c < 1) return;
    st.lastSave = Date.now();
    api("/api/progress", { method: "POST", body: { id: st.id, pos: c, dur: d }, keepalive: true }).catch(() => {
    });
  }
  addEventListener("pagehide", () => {
    if (st) saveProgress();
  });
  function cloudSlot(id, it, force = false) {
    return __async(this, null, function* () {
      try {
        yield post("/api/vodtune", { id, force });
        return true;
      } catch (e) {
        if (e.status !== 409 || !e.data) {
          toast(e.message, true);
          return false;
        }
        const who = e.data.playing.map((p) => "\xAB".concat(p.n, "\xBB").concat(p.v > 1 ? " (".concat(p.v, " personas)") : "")).join(", ");
        const n = e.data.max;
        return new Promise((res) => {
          let done = false;
          const fin = (v) => {
            if (!done) {
              done = true;
              res(v);
            }
          };
          modal("Conexi\xF3n ocupada", "Tu proveedor permite ".concat(n, " ").concat(n === 1 ? "conexi\xF3n" : "conexiones", " a la vez y ahora se est\xE1 viendo ").concat(who, ". Si reproduces \xAB").concat(it.series || it.title, "\xBB, esa emisi\xF3n se cortar\xE1."), [
            { label: "Cancelar", fn: () => fin(false) },
            { label: "Cambiar", pri: true, fn: () => __async(null, null, function* () {
              fin(yield cloudSlot(id, it, true));
            }) }
          ]);
        });
      }
    });
  }
  function vod(_0) {
    return __async(this, arguments, function* (id, opts = {}) {
      let it;
      try {
        it = yield api("/api/item/" + id);
      } catch (e) {
        toast(e.message, true);
        return;
      }
      if (it.cloud && !(yield cloudSlot(id, it))) return;
      const fin = it.dur > 0 && it.pos >= it.dur * 0.95;
      let start = opts.start;
      if (start == null || start < 0) start = it.pos > 10 && !fin ? it.pos : 0;
      const ui = openUI("vod");
      Object.assign(st, { id, it, mode: it.plan, dur: it.dur, base: 0, startAt: 0, lastSave: 0 });
      if (tvX264(it) && (st.mode === "remux" || st.mode === "direct" && it.ext === ".mkv")) st.mode = "x264";
      const isEp = it.kind === "episode";
      ui.title.textContent = isEp ? it.series : it.title;
      ui.sub.textContent = isEp ? "".concat(it.season ? "T" + it.season + " \xB7 " : "", "E").concat(it.ep || "", " \u2014 ").concat(it.title) : [it.year || "", it.dur ? Math.max(1, Math.round(it.dur / 60)) + " min" : ""].filter(Boolean).join(" \xB7 ");
      ui.bf = el("div", { class: "bf" });
      ui.cu = el("div", { class: "cu" });
      ui.kn = el("div", { class: "kn" });
      ui.tip = el("div", { class: "tip" });
      ui.skb = el("div", { class: "skb", role: "slider", "aria-label": "Posici\xF3n" }, el("div", { class: "tr" }, ui.bf, ui.cu), ui.kn, ui.tip);
      let drag = false;
      const ratio = (e) => {
        const r = ui.skb.getBoundingClientRect();
        return Math.min(1, Math.max(0, ((window.LuminaClientX ? LuminaClientX(e.clientX) : e.clientX) - r.left) / r.width));
      };
      const paint = (r) => {
        ui.cu.style.width = r * 100 + "%";
        ui.kn.style.left = r * 100 + "%";
      };
      ui.skb.addEventListener("pointerdown", (e) => {
        ui.skb.setPointerCapture(e.pointerId);
        drag = true;
        ui.skb.classList.add("drag");
        paint(ratio(e));
      });
      ui.skb.addEventListener("pointermove", (e) => {
        const r = ratio(e);
        ui.tip.style.left = r * 100 + "%";
        ui.tip.textContent = fmtT(r * dur());
        if (drag) paint(r);
      });
      ui.skb.addEventListener("pointerup", (e) => {
        if (!drag) return;
        drag = false;
        ui.skb.classList.remove("drag");
        seek(ratio(e) * dur());
      });
      st.paint = (r) => {
        if (!drag) paint(r);
      };
      ui.pp = btn("play", "Reproducir / pausa", toggle);
      ui.time = el("span", { class: "tm", text: "0:00" });
      ui.cc = btn("cc", "Audio y subt\xEDtulos (C)", () => toggleMenu());
      ui.cc.hidden = true;
      ui.fsb = btn("fs", "Pantalla completa (F)", toggleFS);
      ui.nextb = el("button", { class: "btn pri nextb", hidden: true, onclick: next }, icon("next"), "Siguiente episodio");
      ui.bot = el(
        "div",
        { class: "pbot" },
        ui.skb,
        el(
          "div",
          { class: "ctl" },
          ui.pp,
          btnT("\u221210", "Retroceder 10 s", () => skip(-10)),
          btnT("+10", "Avanzar 10 s", () => skip(10)),
          ...volumeControls(ui),
          ui.time,
          el("span", { class: "grow" }),
          ui.cc,
          ui.fsb
        )
      );
      ui.wrap.append(ui.bot, ui.nextb);
      const v = ui.v;
      it.audio = it.audio || [];
      it.esubs = it.esubs || [];
      it.subs = it.subs || [];
      st.audio = 0;
      st.sub = "off";
      const pa = localStorage.getItem("alang"), ps = localStorage.getItem("slang");
      if (it.audio.length > 1) {
        const sc = (t) => {
          const l = lc(t.l), ti = (t.n || "").toLowerCase();
          if (/latin|lat\b|m[eé]x|hispano|am[eé]rica/.test(ti)) return 1;
          if (["spa", "es", "esp", "spanish", "cas"].includes(l) || /castellano|espa[ñn]ol|spanish/.test(ti)) return /castellano|espa[ñn]a|spain|\bcast\b|es-es/.test(ti) ? 4 : 3;
          return pa && l === pa ? 2 : 0;
        };
        let k = 0;
        it.audio.forEach((t, i) => {
          if (sc(t) > sc(it.audio[k])) k = i;
        });
        if (k > 0 && sc(it.audio[k]) >= 2) {
          st.audio = k;
          st.mode = it.plan === "x264" || tvX264(it) ? "x264" : "remux";
        }
      }
      if (ps && ps !== "off") {
        const e = it.esubs.find((t) => lc(t.l) === ps);
        const f = it.subs.findIndex((t) => lc(t.l) === ps);
        if (e) st.sub = "e" + e.i;
        else if (f >= 0) st.sub = "f" + it.subs[f].n;
      }
      ui.cc.hidden = !(it.subs.length || it.esubs.length || it.audio.length > 1);
      buildMenu();
      v.addEventListener("loadedmetadata", () => {
        if (!st) return;
        if (st.mode === "direct" && st.startAt > 0) {
          v.currentTime = st.startAt;
          st.startAt = 0;
        }
        if (!st.dur && isFinite(v.duration)) st.dur = v.duration;
      });
      v.addEventListener("timeupdate", tick);
      v.addEventListener("ended", onEnded);
      v.addEventListener("error", () => onVideoErr("error del v\xEDdeo: " + verr(v)));
      let bt = 0, at = 0, lastT = -1, stuck = 0, lastFix = 0;
      const blk = setInterval(() => {
        if (!st || st.kind !== "vod" || st.ui.v !== v) {
          clearInterval(blk);
          return;
        }
        if (!v.paused && !v.ended && !st.ended && st.wait == null && st.pend == null && v.src) {
          const now = v.currentTime;
          if (now > 1 && Math.abs(now - lastT) < 0.05) stuck++;
          else stuck = 0;
          lastT = now;
          if (stuck >= 10 && Date.now() - lastFix > 2e4) {
            stuck = 0;
            lastFix = Date.now();
            const t = cur();
            report("".concat(what(), " atascado en ").concat(Math.round(t), " s (modo ").concat(st.mode).concat(st.tsDone ? ", conversi\xF3n terminada" : "", ", estado ").concat(v.readyState, "); se retoma"));
            load(Math.max(0, t - 1));
            return;
          }
        } else {
          stuck = 0;
          lastT = -1;
        }
        if (v.paused || v.ended || v.readyState < 2 || v.currentTime < 0.5) {
          bt = 0;
          return;
        }
        if (st.mode === "direct" && st.it.ffmpeg && v.currentTime > 2.5 && noAudio(v)) {
          if (++at >= 2) {
            at = 0;
            onVideoErr("sin audio");
            return;
          }
        } else at = 0;
        if (v.videoWidth > 0) {
          bt = 0;
          return;
        }
        if (++bt >= 3) {
          bt = 0;
          onVideoErr("imagen negra");
        }
      }, 1e3);
      report("".concat(what(), " reproducci\xF3n (modo ").concat(st.mode).concat(start > 1 ? ", desde " + Math.round(start) + " s" : "", ")"));
      load(start);
      if (start > 10 && it.dur) {
        ui.rs = el("button", { class: "btn rsb", onclick: () => {
          ui.rs.remove();
          seek(0);
        } }, icon("refresh"), "Empezar desde el principio");
        ui.wrap.append(ui.rs);
        setTimeout(() => ui.rs && ui.rs.remove(), 9e3);
      }
    });
  }
  function tvX264(it) {
    return !!it.ffmpeg && document.documentElement.classList.contains("tv");
  }
  function killMp() {
    if (st && st.mp) {
      try {
        st.mp.pause();
        st.mp.unload();
        st.mp.detachMediaElement();
        st.mp.destroy();
      } catch (e) {
      }
      st.mp = null;
    }
  }
  function loadTS(t) {
    const v = st.ui.v, tok = st.tsTok = (st.tsTok || 0) + 1;
    killMp();
    st.base = t;
    st.wait = null;
    st.pend = null;
    st.tsDone = false;
    st.ui.spin.hidden = false;
    hideMsg();
    const fallback = () => {
      if (!st || tok !== st.tsTok) return;
      killMp();
      st.noTS = true;
      load(cur());
    };
    loadMpegts().then((mp) => {
      if (!st || tok !== st.tsTok) return;
      if (!mp.isSupported()) return fallback();
      const p = mp.createPlayer(
        { type: "mpegts", isLive: true, url: "".concat(location.origin, "/remux/").concat(st.id, "?ss=").concat(t.toFixed(1), "&a=").concat(st.audio, "&m=x264&f=ts") },
        { enableWorker: true, liveBufferLatencyChasing: false, lazyLoad: false, autoCleanupSourceBuffer: true, autoCleanupMaxBackwardDuration: 30, autoCleanupMinBackwardDuration: 15 }
      );
      st.mp = p;
      p.on(mp.Events.ERROR, (a, b, c) => {
        console.warn("[Lumina] error MSE:", a, b, c && (c.msg || c.code));
        report("".concat(what(), " error del reproductor MSE: ").concat(a, " ").concat(b, " ").concat(c && (c.msg || c.code) || ""));
        fallback();
      });
      p.on(mp.Events.LOADING_COMPLETE, () => {
        if (st && tok === st.tsTok) st.tsDone = true;
      });
      p.attachMediaElement(v);
      p.load();
      const pr = v.play();
      if (pr) pr.catch((e) => {
        if (e.name === "NotAllowedError") showMsg("Pulsa para reproducir", [{ label: "Reproducir", pri: true, fn: () => v.play() }]);
      });
    }, fallback);
  }
  function report(msg) {
    try {
      fetch("/api/clientlog", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ msg }), keepalive: true }).catch(() => {
      });
    } catch (e) {
    }
  }
  const what = () => st && st.it ? st.it.series ? "\xAB".concat(st.it.series, "\xBB ").concat(st.it.season, "x").concat(st.it.ep) : "\xAB".concat(st.it.title, "\xBB") : "?";
  const verr = (v) => {
    const e = v && v.error;
    return e ? "c\xF3digo ".concat(e.code).concat(e.message ? " " + e.message : "") : "sin detalle";
  };
  function noAudio(v) {
    if (typeof v.webkitAudioDecodedByteCount === "number") return v.webkitAudioDecodedByteCount === 0 && v.webkitVideoDecodedByteCount > 0;
    if (typeof v.mozHasAudio === "boolean") return !v.mozHasAudio;
    return false;
  }
  function load(t) {
    const v = st.ui.v;
    if (st.mode !== "direct" && !st.noTS && tvX264(st.it)) return loadTS(t);
    killMp();
    st.base = 0;
    st.pend = null;
    st.ui.spin.hidden = false;
    hideMsg();
    v.preload = "auto";
    const lt = st.loadTok = (st.loadTok || 0) + 1;
    const go = (k) => {
      if (!st || lt !== st.loadTok) return;
      st.wait = null;
      st.base = k;
      v.src = "/remux/".concat(st.id, "?ss=").concat(k.toFixed(3), "&a=").concat(st.audio) + (st.mode === "x264" ? "&m=x264" : "");
      applySub();
      playV(v);
    };
    st.wait = null;
    if (st.mode === "direct") {
      const tv = document.documentElement.classList.contains("tv");
      v.src = "/stream/" + st.id + (t > 1 && !tv ? "#t=" + t.toFixed(1) : "");
      st.startAt = tv && t > 1 ? t : 0;
    } else if (st.mode === "remux" && t > 1) {
      st.wait = t;
      v.pause();
      v.removeAttribute("src");
      api("/api/keyframe/".concat(st.id, "?t=").concat(t.toFixed(3))).then((r) => go(typeof r.k === "number" ? r.k : t), () => go(t));
      return;
    } else return go(t);
    applySub();
    playV(v);
  }
  function playV(v) {
    const p = v.play();
    if (p) p.catch((e) => {
      if (e.name === "NotAllowedError") showMsg("Pulsa para reproducir", [{ label: "Reproducir", pri: true, fn: () => v.play() }]);
    });
  }
  function seek(t) {
    const d = dur();
    t = Math.max(0, d ? Math.min(t, d - 1) : t);
    if (st.mode === "direct") st.ui.v.currentTime = t;
    else load(t);
  }
  function skip(s) {
    if (!st) return;
    if (st.mode === "direct") return seek(cur() + s);
    st.pend = (st.pend != null ? st.pend : cur()) + s;
    if (st.ui.time) st.ui.time.textContent = fmtT(Math.max(0, st.pend)) + (dur() ? " / " + fmtT(dur()) : "");
    clearTimeout(st.pendT);
    st.pendT = setTimeout(() => {
      if (!st || st.pend == null) return;
      const t = st.pend;
      st.pend = null;
      seek(t);
    }, 450);
  }
  function tick() {
    if (!st || st.kind !== "vod") return;
    const d = dur(), c = cur(), v = st.ui.v;
    st.paint(d ? Math.min(1, c / d) : 0);
    st.ui.time.textContent = d ? "".concat(fmtT(c), " / ").concat(fmtT(d)) : fmtT(c);
    if (v.buffered.length && d) st.ui.bf.style.width = Math.min(100, (st.base + v.buffered.end(v.buffered.length - 1)) / d * 100) + "%";
    if (Date.now() - st.lastSave > 1e4) saveProgress();
    if (st.it.next) st.ui.nextb.hidden = !(d && d - c < 30);
    if (st.tsDone && !st.ended && d && c > d - 4 && v.buffered.length && v.buffered.end(v.buffered.length - 1) - v.currentTime < 0.6) {
      st.ended = true;
      onEnded();
    } else if (st.tsDone && !st.ended && d && c < d - 20 && st.wait == null && v.buffered.length && v.buffered.end(v.buffered.length - 1) - v.currentTime < 3 && Date.now() - (st.tsFix || 0) > 15e3) {
      st.tsFix = Date.now();
      report("".concat(what(), " la conversi\xF3n se cort\xF3 en ").concat(Math.round(c), " s (modo ").concat(st.mode, "); se retoma sin parar"));
      load(c);
    }
  }
  function onVideoErr(why) {
    if (!st || st.kind !== "vod") return;
    const order = ["direct", "remux", "x264"], i = order.indexOf(st.mode), t = cur();
    why = typeof why === "string" ? why : "error";
    if (st.it.ffmpeg && i < 2) {
      report("".concat(what(), " ").concat(st.mode, " \u2192 ").concat(order[i + 1], ": ").concat(why));
      st.mode = order[i + 1];
      st.ui.v.querySelectorAll("track").forEach((x) => x.remove());
      st.ui.cc.hidden = true;
      toast(st.mode === "remux" ? "Adaptando el audio para tu navegador\u2026" : "Recodificando el v\xEDdeo para tu navegador\u2026");
      load(t);
      return;
    }
    report("".concat(what(), " no se puede reproducir (modo ").concat(st.mode, "): ").concat(why));
    showMsg("Este v\xEDdeo no se puede reproducir en este navegador" + (st.it.ffmpeg ? "." : " (instala ffmpeg en el servidor para convertirlo al vuelo)."), [{ label: "Cerrar", pri: true, fn: close }]);
  }
  function onEnded() {
    if (!st || st.kind !== "vod") return;
    const it = st.it;
    api("/api/progress", { method: "POST", body: { id: st.id, pos: dur() || cur(), dur: dur() || cur() }, keepalive: true }).catch(() => {
    });
    if (it.next) {
      const n = it.next;
      vod(n, { start: 0 });
    } else close();
  }
  function next() {
    if (!st || !st.it.next) return;
    const n = st.it.next;
    saveProgress();
    vod(n, { start: 0 });
  }
  const LN = { es: "Espa\xF1ol", en: "Ingl\xE9s", fr: "Franc\xE9s", de: "Alem\xE1n", it: "Italiano", pt: "Portugu\xE9s", ja: "Japon\xE9s", ko: "Coreano", zh: "Chino", ru: "Ruso", ca: "Catal\xE1n", eu: "Euskera", gl: "Gallego", ar: "\xC1rabe", nl: "Neerland\xE9s", pl: "Polaco", tr: "Turco", sv: "Sueco", hi: "Hindi" };
  const L3 = { spa: "es", esl: "es", eng: "en", fre: "fr", fra: "fr", ger: "de", deu: "de", ita: "it", por: "pt", jpn: "ja", kor: "ko", chi: "zh", zho: "zh", rus: "ru", cat: "ca", eus: "eu", baq: "eu", glg: "gl", ara: "ar", dut: "nl", nld: "nl", pol: "pl", tur: "tr", swe: "sv", hin: "hi" };
  function lc(l) {
    l = (l || "").toLowerCase().trim();
    if (!l || l === "und") return "";
    if (L3[l]) return L3[l];
    const m = l.match(/^[a-z]{2,3}/);
    return m ? L3[m[0]] || m[0].slice(0, 2) : "";
  }
  const lname = (l) => {
    const c = lc(l);
    return c ? LN[c] || c.toUpperCase() : "";
  };
  const CH = { 1: "1.0", 2: "2.0", 6: "5.1", 8: "7.1" };
  const audLabel = (t, i) => [lname(t.l) || "Pista " + (i + 1), t.n && !/^\s*$/.test(t.n) && t.n.toLowerCase() !== (lname(t.l) || "").toLowerCase() ? t.n : "", (t.c || "").toUpperCase().replace("EAC3", "E-AC3") + (t.ch ? " " + (CH[t.ch] || t.ch + "ch") : "")].filter(Boolean).join(" \xB7 ");
  const subLabel = (t) => [lname(t.l) || "Subt\xEDtulos", t.n && t.n.toLowerCase() !== (lname(t.l) || "").toLowerCase() ? t.n : ""].filter(Boolean).join(" \xB7 ");
  function buildMenu() {
    const ui = st.ui, it = st.it;
    const opt = (label, on, fn) => el("button", { class: "tmo" + (on ? " on" : ""), role: "menuitemradio", "aria-checked": on ? "true" : "false", onclick: fn }, el("span", { class: "ck", text: on ? "\u2713" : "" }), label);
    const cols = [];
    if (it.audio.length > 1) cols.push(el(
      "div",
      { class: "tcol" },
      el("h4", { text: "Audio" }),
      it.audio.map((t, i) => opt(audLabel(t, i), st.audio === i, () => setAudio(i)))
    ));
    if (it.subs.length || it.esubs.length) cols.push(el(
      "div",
      { class: "tcol" },
      el("h4", { text: "Subt\xEDtulos" }),
      opt("Desactivados", st.sub === "off", () => setSub("off")),
      it.subs.map((t) => opt(t.l, st.sub === "f" + t.n, () => setSub("f" + t.n, lc(t.l)))),
      it.esubs.map((t) => opt(subLabel(t), st.sub === "e" + t.i, () => setSub("e" + t.i, lc(t.l))))
    ));
    const tm = el("div", { class: "tmenu", role: "menu", hidden: true }, cols);
    tm.addEventListener("keydown", (e) => {
      if (document.documentElement.classList.contains("tv")) return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const b = [...tm.querySelectorAll("button")], i = b.indexOf(document.activeElement);
      b[(i + (e.key === "ArrowDown" ? 1 : -1) + b.length) % b.length].focus();
      e.preventDefault();
    });
    if (ui.tm) ui.tm.replaceWith(tm);
    else ui.wrap.append(tm);
    ui.tm = tm;
  }
  function toggleMenu(open) {
    var _a;
    const tm = st && st.ui.tm;
    if (!tm) return;
    const show = open === void 0 ? tm.hidden : open;
    tm.hidden = !show;
    if (show) {
      st.ui.wrap.classList.remove("idle");
      (_a = tm.querySelector(".on") || tm.querySelector("button")) == null ? void 0 : _a.focus();
    } else st.ui.pp && st.ui.pp.focus();
  }
  function setAudio(i) {
    if (!st || i === st.audio) return toggleMenu(false);
    st.audio = i;
    const lang = lc(st.it.audio[i] && st.it.audio[i].l);
    if (lang) localStorage.setItem("alang", lang);
    st.mode = i === 0 ? st.it.plan : st.it.plan === "x264" || tvX264(st.it) ? "x264" : "remux";
    const t = cur();
    buildMenu();
    toggleMenu(false);
    load(t);
    toast("Audio: " + audLabel(st.it.audio[i], i));
  }
  function setSub(k, lang) {
    if (!st) return;
    st.sub = k;
    localStorage.setItem("slang", k === "off" ? "off" : lang || "off");
    applySub();
    buildMenu();
    toggleMenu(false);
    toast(k === "off" ? "Subt\xEDtulos desactivados" : "Subt\xEDtulos activados");
  }
  function applySub() {
    if (!st || st.kind !== "vod") return;
    const v = st.ui.v;
    [...v.querySelectorAll("track")].forEach((t) => t.remove());
    if (!st.sub || st.sub === "off") return;
    const off = st.mode === "direct" ? 0 : st.base;
    const tr = el("track", { kind: "subtitles", label: "Lumina", src: "/sub/".concat(st.id, "/").concat(st.sub[0] === "e" ? st.sub : st.sub.slice(1), ".vtt") + (off > 0.5 ? "?off=".concat(off.toFixed(1)) : "") });
    v.append(tr);
    tr.track.mode = "showing";
  }
  const isTV = () => document.documentElement.classList.contains("tv");
  const liveModes = () => {
    try {
      return JSON.parse(localStorage.getItem("lumina.lmodes")) || {};
    } catch (e) {
      return {};
    }
  };
  const liveMode = (id) => {
    const m = liveModes()[id] || 0;
    return m === 2 && isTV() ? 3 : m;
  };
  let counts = false;
  try {
    counts = !!localStorage.getItem("lumina.frames");
  } catch (e) {
  }
  function frames(v) {
    let n = v.webkitDecodedFrameCount || 0;
    if (!n && v.getVideoPlaybackQuality) n = v.getVideoPlaybackQuality().totalVideoFrames || 0;
    if (n && !counts) {
      counts = true;
      try {
        localStorage.setItem("lumina.frames", "1");
      } catch (e) {
      }
    }
    return counts ? n : -1;
  }
  function saveLiveMode(id, m) {
    const all = liveModes();
    if ((all[id] || 0) === m) return;
    if (m) all[id] = m;
    else delete all[id];
    try {
      localStorage.setItem("lumina.lmodes", JSON.stringify(all));
    } catch (e) {
    }
  }
  let canCache = null;
  function liveCan() {
    if (canCache === null) {
      const ok = (t) => {
        try {
          return !!window.MediaSource && MediaSource.isTypeSupported(t);
        } catch (e) {
          return false;
        }
      };
      canCache = [ok('audio/mp4; codecs="ac-3"') && "ac3", ok('audio/mp4; codecs="ec-3"') && "eac3", ok('video/mp4; codecs="hvc1.1.6.L120.90"') && "hevc", "latm"].filter(Boolean).join(",");
    }
    return canCache;
  }
  const liveURL = (c, m) => "".concat(location.origin, "/live/").concat(c.id, ".ts?s=").concat(st.sid, "&can=").concat(liveCan()) + (m ? "&clean=" + m : "");
  const ahead = (v) => {
    const b = v.buffered, t = v.currentTime;
    for (let i = b.length - 1; i >= 0; i--) if (b.start(i) <= t + 0.3) return b.end(i) - t;
    return 0;
  };
  function fill(tok, want, maxMs, then) {
    clearInterval(st.fl);
    const t0 = Date.now(), v = st.ui.v;
    st.ui.spin.hidden = false;
    const id = setInterval(() => {
      if (!st || tok !== st.tok) return clearInterval(id);
      if (ahead(v) >= want || Date.now() - t0 > maxMs) {
        clearInterval(id);
        st.ui.spin.hidden = true;
        then();
      }
    }, 200);
    st.fl = id;
  }
  function onLiveWaiting(tok) {
    if (!st || tok !== st.tok || st.kind !== "live") return;
    const v = st.ui.v, b = v.buffered, t = v.currentTime;
    if (v.paused || t < 0.5) return;
    for (let i = 0; i < b.length; i++) if (b.start(i) > t && b.start(i) - t < 15) {
      v.currentTime = b.start(i) + 0.05;
      return;
    }
    if (ahead(v) > 0.4) return;
    st.want = Math.min(10, (st.want || 1) + 2);
    v.pause();
    fill(tok, st.want, 9e3, () => {
      const p = v.play();
      if (p) p.catch(() => {
      });
    });
  }
  function live(chan, list) {
    return __async(this, null, function* () {
      const ui = openUI("live");
      st.chan = chan;
      st.list = list && list.length ? list : [chan];
      try {
        localStorage.setItem("lumina.lastlive", String(chan.id));
      } catch (e) {
      }
      ui.lg = el("div", { class: "lg" });
      ui.name = el("b");
      ui.nowT = el("div");
      ui.bar = el("div", { class: "bar" }, el("i"));
      ui.nextT = el("div", { class: "nx" });
      ui.guide = el("div", { class: "guide", hidden: true });
      const zp = el("div", { class: "zp" }, btn("up", "Canal siguiente (\u2191)", () => zap(1)), btn("down", "Canal anterior (\u2193)", () => zap(-1)));
      ui.lvi = el(
        "div",
        { class: "lvi" },
        ui.lg,
        el("div", { class: "tx" }, ui.name, ui.nowT, ui.bar, ui.nextT),
        el("div", { style: "display:flex;align-items:center;gap:2px" }, ...volumeControls(ui), btn("info", "Gu\xEDa (I)", toggleGuide), btn("fs", "Pantalla completa (F)", toggleFS), zp)
      );
      ui.wrap.append(ui.lvi, ui.guide);
      const v = ui.v;
      v.addEventListener("ended", () => onLiveErr(st && st.tok));
      st.timer = setInterval(refreshInfo, 15e3);
      st.sid = Math.random().toString(36).slice(2, 12);
      st.clean = liveMode(chan.id);
      yield tune(false);
    });
  }
  function updateInfo() {
    const c = st.chan, ui = st.ui;
    ui.title.textContent = c.n;
    ui.sub.textContent = c.cn || "";
    ui.name.textContent = c.n;
    ui.lg.replaceChildren();
    if (c.ic) {
      const im = el("img", { src: "/api/logo/" + c.id, alt: "" });
      im.onerror = () => {
        im.remove();
        ui.lg.textContent = initials(c.n);
      };
      ui.lg.append(im);
    } else ui.lg.textContent = initials(c.n);
    paintNow(c.now, c.next);
    refreshInfo();
  }
  function paintNow(now, nx) {
    const ui = st.ui;
    ui.nowT.textContent = now ? "".concat(now.t || "\u2014", "  \xB7  ").concat(clock(now.s), " \u2013 ").concat(clock(now.e)) : "Sin informaci\xF3n de programaci\xF3n";
    ui.bar.hidden = !now;
    if (now) ui.bar.firstChild.style.width = Math.min(100, Math.max(0, (Date.now() / 1e3 - now.s) / Math.max(1, now.e - now.s) * 100)) + "%";
    ui.nextT.textContent = nx ? "A continuaci\xF3n \xB7 " + (nx.t || "\u2014") : "";
  }
  function refreshInfo() {
    return __async(this, null, function* () {
      if (!st || st.kind !== "live") return;
      const id = st.chan.id;
      try {
        const d = yield api("/api/live/epg/" + id);
        if (!st || st.chan.id !== id) return;
        const now = Date.now() / 1e3, p = d.progs;
        const cur2 = p.find((x) => x.s <= now && x.e > now), nx = p.find((x) => x.s >= (cur2 ? cur2.e : now));
        paintNow(cur2, nx);
        st.ui.guide.replaceChildren(el("h4", { text: "Programaci\xF3n \xB7 " + st.chan.n }), ...p.map((x) => el("div", { class: "g" }, el("b", { text: x.t || "\u2014" }), el("small", { text: "".concat(clock(x.s), " \u2013 ").concat(clock(x.e)) }), x.d ? el("div", { class: "mut", style: "font-size:.85rem", text: x.d }) : null)));
        if (!p.length) st.ui.guide.append(el("p", { class: "mut", text: "Este canal no tiene gu\xEDa." }));
      } catch (e) {
      }
    });
  }
  function toggleGuide() {
    if (st && st.ui.guide) st.ui.guide.hidden = !st.ui.guide.hidden;
  }
  function zap(d) {
    if (!st || st.kind !== "live" || st.list.length < 2) return;
    const i = st.list.findIndex((c) => c.id === st.chan.id);
    st.chan = st.list[(i + d + st.list.length) % st.list.length];
    st.retries = 0;
    st.want = 0;
    st.okAt = 0;
    st.clean = liveMode(st.chan.id);
    try {
      localStorage.setItem("lumina.lastlive", String(st.chan.id));
    } catch (e) {
    }
    const quick = Date.now() - (st.zapAt || 0) < 700;
    st.zapAt = Date.now();
    clearTimeout(st.zapT);
    if (!quick) {
      tune(false);
      return;
    }
    st.tok++;
    destroyMp();
    hideMsg();
    st.ui.spin.hidden = false;
    updateInfo();
    st.zapT = setTimeout(() => {
      if (st && st.kind === "live") tune(false);
    }, 450);
  }
  function destroyMp() {
    if (st) {
      clearInterval(st.fl);
      clearTimeout(st.preT);
      if (st.ui && st.ui.v) st.ui.v.onwaiting = null;
    }
    if (st && st.ui && st.ui.v && st.ui.v.getAttribute("src")) {
      const v = st.ui.v;
      v.onerror = null;
      v.removeAttribute("src");
      try {
        v.load();
      } catch (e) {
      }
    }
    if (st && st.mp) {
      try {
        st.mp.pause();
        st.mp.unload();
        st.mp.detachMediaElement();
        st.mp.destroy();
      } catch (e) {
      }
      st.mp = null;
    }
  }
  function liveWatchdog(tok) {
    clearInterval(st.wd);
    let lt = -1, lm = Date.now(), dark = 0;
    const f0 = frames(st.ui.v);
    const g0 = Date.now(), gap = setInterval(() => {
      if (!st || tok !== st.tok || st.ui.v.currentTime > 1 || Date.now() - g0 > 15e3) {
        clearInterval(gap);
        return;
      }
      const v = st.ui.v, b = v.buffered;
      if (b.length && b.start(0) > v.currentTime + 0.05) v.currentTime = b.start(0) + 0.02;
    }, 100);
    st.wd = setInterval(() => {
      if (!st || st.kind !== "live" || tok !== st.tok) return;
      const v = st.ui.v, t = v.currentTime, n = frames(v), began = t > 0.5 && t !== lt;
      const radio = st.mp && st.mp.mediaInfo && st.mp.mediaInfo.hasVideo === false;
      if (began && !radio && !v.paused && !st.seen && (v.videoWidth === 0 || n === 0 || n > 0 && n === f0)) {
        if (++dark >= 4) {
          dark = 0;
          st.lastErr = "hay sonido pero no imagen";
          st.okAt = 0;
          onLiveErr(tok);
          return;
        }
      } else if (began) {
        dark = 0;
        st.seen = true;
      }
      if (t !== lt || v.paused || !st.ui.msg.hidden) {
        if (t !== lt && lt >= 0) {
          if (!st.okAt && st.seen) st.okAt = Date.now();
          if (st.okAt && Date.now() - st.okAt > 2e4) st.retries = 0;
          if (t > 3 && st.seen) saveLiveMode(st.chan.id, st.clean || 0);
        }
        lt = t;
        lm = Date.now();
        return;
      }
      if (Date.now() - lm > (t < 0.5 && ahead(v) > 2 ? 5e3 : 1e4)) {
        lm = Date.now();
        st.waitAt = 0;
        onLiveErr(tok);
      }
    }, 1e3);
  }
  function tune(force, attempt = 0) {
    return __async(this, null, function* () {
      if (!st) return;
      const c = st.chan, tok = ++st.tok;
      if (!st.retries && !attempt) report("directo \xAB".concat(c.n, "\xBB (modo ").concat(st.clean || 0, ")"));
      destroyMp();
      hideMsg();
      st.ui.spin.hidden = false;
      st.seen = false;
      updateInfo();
      if (st.clean !== 2) loadMpegts().catch(() => {
      });
      try {
        yield post("/api/live/tune", { id: c.id, force, s: st.sid });
      } catch (e) {
        if (!st || tok !== st.tok) return;
        if (e.status === 409 && e.data) {
          if (!force && attempt < 3 && e.data.playing.every((p2) => p2.id === lastLiveId)) {
            yield sleep(500);
            return tune(false, attempt + 1);
          }
          return busy(e.data);
        }
        return showMsg(e.message, [{ label: "Reintentar", pri: true, fn: () => tune(false) }, { label: "Cerrar", fn: close }]);
      }
      if (!st || tok !== st.tok) return;
      if (st.clean === 2) {
        const v = st.ui.v;
        v.onerror = () => onLiveErr(tok);
        lastLiveId = c.id;
        v.src = liveURL(c, 2);
        v.load();
        const go = () => {
          const pr2 = v.play();
          if (pr2) pr2.catch((e) => {
            if (e.name === "NotAllowedError") showMsg("Pulsa para reproducir", [{ label: "Reproducir", pri: true, fn: () => v.play() }]);
          });
        };
        v.onwaiting = () => onLiveWaiting(tok);
        liveWatchdog(tok);
        fill(tok, 2.5, 11e3, go);
        return;
      }
      let mp;
      try {
        mp = yield loadMpegts();
      } catch (e) {
        return showMsg(e.message, [{ label: "Cerrar", fn: close }]);
      }
      if (!st || tok !== st.tok) return;
      if (!mp.isSupported()) return showMsg("Este navegador no puede reproducir TV en directo (necesita Media Source Extensions).", [{ label: "Cerrar", pri: true, fn: close }]);
      const p = mp.createPlayer(
        { type: "mpegts", isLive: true, url: liveURL(c, st.clean) },
        // se conserva todo el colchón que mande el servidor (hasta unos 15 s): ir pegado al directo provocaba parones al menor tirón.
        // Solo se salta hacia delante si se acumula muchísimo (p. ej. tras una pausa larga)
        {
          enableWorker: true,
          stashInitialSize: 128 * 1024,
          liveBufferLatencyChasing: true,
          liveBufferLatencyMaxLatency: 45,
          liveBufferLatencyMinRemain: 12,
          liveBufferLatencyChasingOnPaused: false,
          lazyLoad: false,
          autoCleanupSourceBuffer: true,
          autoCleanupMaxBackwardDuration: 20,
          autoCleanupMinBackwardDuration: 10
        }
      );
      st.mp = p;
      lastLiveId = c.id;
      p.on(mp.Events.ERROR, (t, d, i) => {
        const m = [t, d, i && (i.msg || i.code)].filter(Boolean).join(" / ");
        console.warn("[Lumina] error de reproducci\xF3n:", m);
        if (st && tok === st.tok) st.lastErr = m;
        onLiveErr(tok);
      });
      p.on(mp.Events.MEDIA_INFO, (mi) => {
        const ac = mi && mi.audioCodec || "";
        if (st && tok === st.tok && !st.clean && ac && window.MediaSource && !MediaSource.isTypeSupported('audio/mp4; codecs="'.concat(ac, '"'))) {
          st.lastErr = "audio " + ac + " no compatible con este navegador";
          onLiveErr(tok);
        }
      });
      st.ui.v.onwaiting = () => onLiveWaiting(tok);
      p.attachMediaElement(st.ui.v);
      p.load();
      liveWatchdog(tok);
      const pr = st.ui.v.play();
      if (pr) pr.catch((e) => {
        if (e.name === "NotAllowedError") showMsg("Pulsa para reproducir", [{ label: "Reproducir", pri: true, fn: () => st.ui.v.play() }]);
      });
    });
  }
  function busy(d) {
    const who = d.playing.map((p) => "\xAB".concat(p.n, "\xBB").concat(p.v > 1 ? " (".concat(p.v, " personas)") : "")).join(", ");
    const n = d.max;
    showMsg("Tu proveedor permite ".concat(n, " ").concat(n === 1 ? "canal distinto" : "canales distintos", " a la vez y ahora se est\xE1 viendo ").concat(who, ". Si cambias a \xAB").concat(st.chan.n, "\xBB, esa emisi\xF3n se cortar\xE1."), [
      { label: "Cambiar de canal", pri: true, fn: () => tune(true) },
      { label: "Cancelar", fn: close }
    ]);
  }
  function onLiveErr(tok) {
    if (!st || st.kind !== "live" || tok !== st.tok || st.errTok === tok) return;
    st.errTok = tok;
    const v = st.ui.v;
    report("directo \xAB".concat(st.chan.n, "\xBB (modo ").concat(st.clean || 0, ", intento ").concat(st.retries + 1, "): ").concat(st.lastErr || (v.error ? "error del v\xEDdeo " + verr(v) : "no llega imagen"), "; estado ").concat(v.readyState, ", t=").concat((v.currentTime || 0).toFixed(1)));
    const tv = isTV(), played = !!st.okAt;
    st.okAt = 0;
    if (!st.retries || !st.tried) st.tried = /* @__PURE__ */ new Set([st.clean || 0]);
    if (st.retries < 4) {
      st.retries++;
      const next2 = played ? void 0 : (tv ? [0, 3, 1] : [0, 2, 3, 1]).find((m) => !st.tried.has(m));
      if (next2 !== void 0) {
        st.tried.add(next2);
        st.clean = next2;
      }
      const t = tok;
      setTimeout(() => {
        if (st && st.tok === t) tune(false);
      }, st.retries === 1 ? 250 : 1200);
      return;
    }
    destroyMp();
    showMsg(
      "No se puede reproducir este canal ahora. Puede que el proveedor no responda, que el canal est\xE9 ca\xEDdo o que otra persona haya cambiado de canal." + (st.lastErr ? " (" + st.lastErr + ")" : ""),
      [{ label: "Reintentar", pri: true, fn: () => {
        st.retries = 0;
        tune(false);
      } }, { label: "Cerrar", fn: close }]
    );
  }
  window.Player = { vod, live, close, preload: () => loadMpegts().catch(() => {
  }), closeSilent: () => teardown(false), isOpen: () => !!st };
})();
