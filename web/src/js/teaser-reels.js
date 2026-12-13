// Teaser reels: when the homepage teaser link is a YouTube playlist, every video in it is shown
// as a swipeable 9:16 reel. The centre reel plays (muted until the visitor turns sound on), the rest pause.
// Reads the cached playlist-feed server function (YouTube Atom feed, no API key in browser),
// falling back to YouTube's IFrame Player API or a direct playlist embed.
(() => {
  const HOST = "https://www.youtube-nocookie.com";
  const DEFAULT_PLAYLIST = "https://youtube.com/playlist?list=PLAwq-0tI4Axs";
  const CACHE_MS = 5 * 60 * 1000;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let apiPromise = null;

  const h = (tag, props = {}, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    kids.flat().forEach(k => k != null && n.append(k));
    return n;
  };
  const svg = d => { const s = h("span", { className: "reels-ic" }); s.setAttribute("aria-hidden", "true"); s.innerHTML = `<svg viewBox="0 0 24 24">${d}</svg>`; return s; };
  const ICON = {
    prev: '<path d="M15 5l-7 7 7 7"/>',
    next: '<path d="M9 5l7 7-7 7"/>',
    muted: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l4 6M21 9l-4 6"/>',
    sound: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 8.5a5 5 0 0 1 0 7M19.5 6a8.5 8.5 0 0 1 0 12"/>',
    play: '<path d="M8 5.5v13l11-6.5z"/>'
  };

  function loadApi() {
    if (window.YT?.Player) return Promise.resolve(window.YT);
    if (apiPromise) return apiPromise;
    apiPromise = new Promise((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { try { prev?.(); } catch {} resolve(window.YT); };
      const s = h("script", { src: "https://www.youtube.com/iframe_api", async: true });
      s.onerror = () => { apiPromise = null; reject(new Error("YouTube player could not load")); };
      document.head.append(s);
      setTimeout(() => reject(new Error("YouTube player timed out")), 15000);
    });
    return apiPromise;
  }

  const playlistId = url => {
    try { const u = new URL(url, location.href); return /(^|\.)youtu(\.be|be\.com|be-nocookie\.com)$/.test(u.hostname) ? u.searchParams.get("list") : null; }
    catch { return null; }
  };

  function readCache(list) {
    try { const c = JSON.parse(localStorage.getItem("ntc_reels_v2_" + list)); if (c && Date.now() - c.t < CACHE_MS && c.ids?.length) return { ids: c.ids, portraits: Array.isArray(c.portraits) ? c.portraits : [] }; } catch {}
    return null;
  }
  function writeCache(list, feed) { try { localStorage.setItem("ntc_reels_v2_" + list, JSON.stringify({ t: Date.now(), ids: feed.ids, portraits: feed.portraits || [] })); } catch {} }

  async function fetchFeedIds(list) {
    const base = window.CFG?.url;
    if (!base || String(base).includes("YOUR-")) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    try {
      const headers = window.CFG?.key ? { apikey: window.CFG.key } : {};
      const res = await fetch(`${base}/functions/v1/playlist-feed?list=${encodeURIComponent(list)}`, { headers, signal: ctrl.signal });
      if (!res.ok) return null;
      const data = await res.json();
      return Array.isArray(data?.ids) && data.ids.length ? { ids: data.ids, portraits: Array.isArray(data.portraits) ? data.portraits : [] } : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // A hidden, muted player cues the playlist and reports its video ids.
  function fetchIds(YT, list) {
    return new Promise((resolve, reject) => {
      const box = h("div", { className: "reels-probe" }), slot = h("div");
      box.setAttribute("aria-hidden", "true");
      box.append(slot); document.body.append(box);
      let done = false, player;
      const finish = ids => {
        if (done) return; done = true;
        try { player?.destroy(); } catch {}
        box.remove();
        ids?.length ? resolve(ids) : reject(new Error("Playlist is empty or private"));
      };
      player = new YT.Player(slot, {
        host: HOST, width: 2, height: 2,
        playerVars: { listType: "playlist", list, autoplay: 0, mute: 1, controls: 0 },
        events: {
          onReady: e => { let n = 0; const t = setInterval(() => { const ids = e.target.getPlaylist?.(); if (ids?.length || ++n > 50) { clearInterval(t); finish(ids); } }, 150); },
          onError: () => finish(null)
        }
      });
      setTimeout(() => finish(null), 12000);
    });
  }

  // Shorts have a tall "oar" thumbnail; other videos use hqdefault directly without triggering 404 console errors.
  function poster(card, id, isPortrait) {
    const img = h("img", { className: "reel-poster", alt: "", loading: "lazy", decoding: "async", draggable: false });
    if (isPortrait) card.classList.add("is-short");
    else card.classList.add("is-wide");
    img.onload = () => img.classList.add("ready");
    img.onerror = () => {
      if (!img.dataset.fb) { img.dataset.fb = "1"; img.src = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`; }
    };
    img.src = `https://i.ytimg.com/vi/${id}/${isPortrait ? "oardefault" : "hqdefault"}.jpg`;
    return img;
  }

  function fallback(root, list) {
    const frame = h("iframe", {
      src: `${HOST}/embed/videoseries?list=${encodeURIComponent(list)}&playsinline=1&rel=0&modestbranding=1`,
      title: "SCPSC National Tech Carnival 1.0 reels", loading: "lazy", allow: "autoplay; encrypted-media; picture-in-picture", referrerPolicy: "strict-origin-when-cross-origin"
    });
    root.classList.add("reels-fallback");
    root.replaceChildren(h("div", { className: "reels-stage" }, h("article", { className: "reel is-active is-wide" }, h("div", { className: "reel-media" }, frame))));
  }

  // Endless ring: one card per video, positioned around a centre. Always a video left, centre and right.
  function build(root, ids, portraits = []) {
    const portraitSet = new Set(portraits);
    const n = ids.length;
    const stage = h("div", { className: "reels-stage", tabIndex: 0 });
    stage.setAttribute("role", "region"); stage.setAttribute("aria-roledescription", "carousel"); stage.setAttribute("aria-label", "Event reels. Use the left and right arrow keys to change reel.");
    const dots = h("div", { className: "reels-dots" });
    const prev = h("button", { type: "button", className: "reels-nav", ariaLabel: "Previous reel" }, svg(ICON.prev));
    const next = h("button", { type: "button", className: "reels-nav", ariaLabel: "Next reel" }, svg(ICON.next));
    const soundLabel = h("span", { textContent: "Sound on" });
    const sound = h("button", { type: "button", className: "reels-sound on" }, svg(ICON.sound), soundLabel);
    sound.setAttribute("aria-pressed", "true");
    const live = h("p", { className: "reels-live" }); live.setAttribute("aria-live", "polite");

    const cards = ids.map((id, i) => {
      const media = h("div", { className: "reel-media" }, h("div", { className: "reel-player" }));
      const state = h("span", { className: "reel-state" }, svg(ICON.play));
      const card = h("article", { className: "reel" }, media, h("span", { className: "reel-index", textContent: String(i + 1).padStart(2, "0") }), state);
      card.setAttribute("aria-roledescription", "slide");
      card.setAttribute("aria-label", `${i + 1} of ${n}`);
      media.prepend(poster(card, id, portraitSet.has(id)));
      const dot = h("button", { type: "button", className: "reels-dot", ariaLabel: `Go to reel ${i + 1}` });
      dot.onclick = () => goTo(i);
      dots.append(dot);
      card.addEventListener("click", () => { if (moved) return; if (i === active) toggleSound(); else goTo(i); });
      return card;
    });
    stage.append(...cards);
    root.replaceChildren(stage, h("div", { className: "reels-bar" }, prev, dots, next, sound), live);
    if (n < 2) { prev.hidden = next.hidden = dots.hidden = true; }

    const mod = (a, m) => ((a % m) + m) % m;
    const wrap = d => { const r = mod(d + n / 2, n) - n / 2; return r === -n / 2 && n % 2 === 0 ? n / 2 : r; };
    const reach = Math.min(2, (n - 1) / 2);
    let pos = Math.floor(n / 2), active = -1, visible = false, userPaused = false, moved = false;
    let soundOn = true, unlocked = !!navigator.userActivation?.hasBeenActive, anim = 0, wheelT = 0, drag = null;
    const players = new Map();

    const step = () => (cards[0].offsetWidth || 300) * 0.74;
    function render() {
      const s = step();
      cards.forEach((c, i) => {
        const d = n > 1 ? wrap(i - pos) : 0, a = Math.abs(d);
        const scale = 1 - Math.min(a, 2) * 0.13;
        const op = a <= reach ? 1 : Math.max(0, (reach + 0.5 - a) / 0.5);
        c.style.transform = `translate3d(${(d * s).toFixed(2)}px,0,0) scale(${scale.toFixed(4)})`;
        c.style.opacity = op.toFixed(3);
        c.style.zIndex = String(100 - Math.round(a * 10));
        c.style.visibility = op <= 0.01 ? "hidden" : "visible";
        c.style.setProperty("--d", Math.min(a, 1.6).toFixed(3));
      });
      const now = mod(Math.round(pos), n);
      if (now !== active) select(now);
    }

    function select(i) {
      active = i;
      cards.forEach((c, k) => { c.classList.toggle("is-active", k === i); if (k !== i) c.classList.remove("is-live"); });
      [...dots.children].forEach((d, k) => { d.classList.toggle("on", k === i); d.setAttribute("aria-current", k === i ? "true" : "false"); });
      live.textContent = `Reel ${i + 1} of ${n}`;
      userPaused = false;
    }

    const ease = t => 1 - Math.pow(1 - t, 3);
    function animateTo(target, ms = 460) {
      cancelAnimationFrame(anim);
      const from = pos, dist = target - from;
      if (Math.abs(dist) < 0.001) { pos = target; render(); settle(); return; }
      const dur = reduce.matches ? 160 : Math.min(720, ms + Math.abs(dist) * 90), t0 = performance.now();
      const tick = now => {
        const t = Math.min(1, (now - t0) / dur);
        pos = from + dist * ease(t); render();
        if (t < 1) anim = requestAnimationFrame(tick);
        else { pos = mod(Math.round(target), n); render(); settle(); }
      };
      anim = requestAnimationFrame(tick);
    }
    const goTo = i => animateTo(pos + wrap(i - pos));
    const nudge = k => animateTo(Math.round(pos) + k);

    // Players -------------------------------------------------------------
    function cmd(i, fn, ...args) { const p = players.get(i); try { if (p?.ready) return p.player[fn](...args); } catch {} }
    function applySound(i) {
      const p = players.get(i); if (!p?.ready) return;
      try { if (soundOn && unlocked) { p.player.unMute(); p.player.setVolume(100); } else p.player.mute(); } catch {}
    }
    function showSoundState() {
      const waiting = soundOn && !unlocked;
      sound.classList.toggle("on", soundOn);
      sound.classList.toggle("needs-tap", waiting);
      sound.setAttribute("aria-pressed", String(soundOn));
      sound.querySelector(".reels-ic").replaceWith(svg(soundOn && !waiting ? ICON.sound : ICON.muted));
      soundLabel.textContent = !soundOn ? "Sound off" : waiting ? "Tap for sound" : "Sound on";
    }
    function play(i) {
      applySound(i); cmd(i, "playVideo");
      if (soundOn && !unlocked) return;
      // If the browser refuses sound before the visitor has interacted, keep playing muted and wait for a tap.
      setTimeout(() => {
        if (i !== active || !players.get(i)?.ready) return;
        const st = cmd(i, "getPlayerState");
        if (soundOn && st !== 1 && st !== 3) { unlocked = false; showSoundState(); applySound(i); cmd(i, "playVideo"); }
      }, 900);
    }

    function create(i) {
      const YT = window.YT; if (!YT?.Player || players.has(i)) return;
      const card = cards[i], slot = card.querySelector(".reel-player"), holder = h("div");
      slot.replaceChildren(holder);
      const entry = { ready: false, player: null, shown: false, t: 0 };
      players.set(i, entry);
      entry.player = new YT.Player(holder, {
        host: HOST, videoId: ids[i],
        playerVars: { autoplay: 0, mute: soundOn && unlocked ? 0 : 1, controls: 0, rel: 0, playsinline: 1, modestbranding: 1, iv_load_policy: 3, disablekb: 1, fs: 0, cc_load_policy: 0, origin: location.origin },
        events: {
          onReady: () => {
            entry.ready = true;
            const f = entry.player.getIframe?.(); if (f) { f.title = `Reel ${i + 1}`; f.tabIndex = -1; }
            if (i === active && visible && !userPaused) play(i); else applySound(i);
          },
          onAutoplayBlocked: () => { unlocked = false; showSoundState(); applySound(i); cmd(i, "playVideo"); },
          onStateChange: e => {
            if (e.data === 0) { try { entry.player.seekTo(0, true); if (i === active && visible && !userPaused) entry.player.playVideo(); } catch {} return; }
            if (e.data === 1 && i === active && visible) { clearTimeout(entry.t); entry.t = setTimeout(() => { if (i === active && visible) card.classList.add("is-live"); }, 150); }
            if (e.data === 1) { card.classList.add("is-playing"); card.classList.remove("is-paused"); if (i !== active || !visible) cmd(i, "pauseVideo"); }
            else if (e.data === 2) { card.classList.remove("is-playing"); if (i === active && userPaused) card.classList.add("is-paused"); }
          }
        }
      });
    }

    function prune() {
      for (const [i, p] of players) if (Math.abs(wrap(i - active)) > 1) {
        clearTimeout(p.t);
        try { p.player.destroy(); } catch {}
        players.delete(i);
        cards[i].classList.remove("is-playing", "is-paused", "is-live");
        cards[i].querySelector(".reel-player").replaceChildren();
      }
    }

    function settle() {
      players.forEach((p, i) => { if (i !== active) cmd(i, "pauseVideo"); });
      if (!visible) { cmd(active, "pauseVideo"); return; }
      if (!players.has(active)) create(active);
      else if (!userPaused) play(active);
      prune();
    }

    // Sound on/off only; the video keeps playing.
    function toggleSound() {
      if (!unlocked) { unlocked = true; soundOn = true; }
      else soundOn = !soundOn;
      showSoundState(); applySound(active);
      const card = cards[active], st = card.querySelector(".reel-state");
      st.replaceChildren(svg(soundOn ? ICON.sound : ICON.muted)); st.classList.add("snd");
      card.classList.remove("flash"); void card.offsetWidth; card.classList.add("flash");
      clearTimeout(card._f); card._f = setTimeout(() => card.classList.remove("flash"), 750);
      if (visible && !card.classList.contains("is-playing")) settle();
    }

    // First real interaction anywhere on the page lets the browser play sound.
    const unlock = e => {
      if (unlocked || sound.contains(e.target) || cards[active].contains(e.target)) return;
      unlocked = true; showSoundState();
      if (soundOn) { applySound(active); if (visible && !userPaused) cmd(active, "playVideo"); }
    };
    const UNLOCK = ["pointerdown", "keydown", "touchend"];
    UNLOCK.forEach(t => document.addEventListener(t, unlock, { capture: true, passive: true }));

    // Controls ------------------------------------------------------------
    prev.onclick = () => nudge(-1);
    next.onclick = () => nudge(1);
    sound.onclick = toggleSound;
    stage.addEventListener("keydown", e => {
      if (e.key === "ArrowRight") { e.preventDefault(); nudge(1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); nudge(-1); }
      else if ((e.key === " " || e.key === "Enter" || e.key === "m") && e.target === stage) { e.preventDefault(); toggleSound(); }
    });

    // Swipe / drag (touch and mouse). Vertical page scrolling stays native.
    stage.addEventListener("pointerdown", e => {
      if (n < 2 || (e.pointerType === "mouse" && e.button !== 0)) return;
      cancelAnimationFrame(anim);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, pos0: pos, claimed: false, hist: [[performance.now(), pos]] };
      moved = false;
      if (e.pointerType === "mouse") e.preventDefault();
    });
    stage.addEventListener("pointermove", e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.claimed) {
        if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) { drag.claimed = true; moved = true; try { stage.setPointerCapture(e.pointerId); } catch {} stage.classList.add("dragging"); }
        else if (Math.abs(dy) > 10) { drag = null; animateTo(Math.round(pos)); return; }
        else return;
      }
      pos = drag.pos0 - dx / step();
      drag.hist.push([performance.now(), pos]); if (drag.hist.length > 6) drag.hist.shift();
      render();
    });
    const endDrag = e => {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      const d = drag; drag = null; stage.classList.remove("dragging");
      if (!d.claimed) return;
      const [t0, p0] = d.hist[0], [t1, p1] = d.hist[d.hist.length - 1];
      const v = t1 > t0 ? (p1 - p0) / (t1 - t0) : 0;
      // Land where the finger left it; a quick flick that didn't reach halfway still moves one reel.
      const start = Math.round(d.pos0);
      let target = Math.round(pos);
      if (target === start && Math.abs(v) > 0.0015) target = start + Math.sign(v);
      animateTo(target, 380);
      setTimeout(() => { moved = false; }, 0);
    };
    stage.addEventListener("pointerup", endDrag);
    stage.addEventListener("pointercancel", endDrag);
    stage.addEventListener("wheel", e => {
      if (n < 2 || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault(); cancelAnimationFrame(anim);
      pos += e.deltaX / step() / 1.6; render();
      clearTimeout(wheelT); wheelT = setTimeout(() => animateTo(Math.round(pos), 300), 120);
    }, { passive: false });

    function hideAll() {
      players.forEach((p, i) => { clearTimeout(p.t); cmd(i, "pauseVideo"); });
      cards.forEach(c => c.classList.remove("is-live", "is-playing"));
    }
    // Plays only while the reels are properly on screen; the moment they leave, video and sound stop.
    const io = new IntersectionObserver(([e]) => {
      const now = e.isIntersecting && e.intersectionRatio >= 0.55 && !document.hidden;
      if (now === visible) return;
      visible = now;
      if (visible) loadApi().then(() => { if (visible) settle(); }).catch(() => {});
      else hideAll();
    }, { threshold: [0, 0.25, 0.55, 0.8, 1] });
    io.observe(stage);
    // Get the middle player ready just before the visitor reaches the teaser, so it starts instantly.
    const near = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      near.disconnect();
      loadApi().then(() => { if (!players.has(active)) create(active); }).catch(() => {});
    }, { rootMargin: "900px 0px" });
    near.observe(stage);
    const onVis = () => { if (document.hidden) hideAll(); else if (visible) settle(); };
    document.addEventListener("visibilitychange", onVis);
    addEventListener("resize", render);
    // The page can be re-rendered (new settings, sign-in): when this carousel leaves the page, release everything.
    const gone = new MutationObserver(() => {
      if (root.isConnected) return;
      gone.disconnect(); io.disconnect(); near.disconnect(); cancelAnimationFrame(anim);
      UNLOCK.forEach(t => document.removeEventListener(t, unlock, { capture: true }));
      document.removeEventListener("visibilitychange", onVis); removeEventListener("resize", render);
      players.forEach(p => { clearTimeout(p.t); try { p.player.destroy(); } catch {} }); players.clear();
    });
    gone.observe(document.body, { childList: true, subtree: true });

    showSoundState();
    render();
  }

  async function mount(stage, list) {
    const root = h("div", { className: "reels" });
    root.dataset.reels = list;
    root.append(h("div", { className: "reels-stage loading" }, [-1, 0, 1].map(k => { const c = h("div", { className: "reel reel-skel" }); c.style.setProperty("--k", k); return c; })));
    stage.replaceWith(root);
    let feed = readCache(list);
    try {
      if (!feed) {
        feed = await fetchFeedIds(list);
        if (feed) writeCache(list, feed);
      }
      if (!feed) {
        const YT = await loadApi();
        const rawIds = await fetchIds(YT, list);
        if (rawIds?.length) { feed = { ids: rawIds, portraits: [] }; writeCache(list, feed); }
      }
      if (feed?.ids?.length && root.isConnected) {
        build(root, feed.ids, feed.portraits);
        loadApi().catch(() => {});
        return;
      }
      if (root.isConnected) fallback(root, list);
    } catch {
      if (feed?.ids?.length && root.isConnected) build(root, feed.ids, feed.portraits);
      else if (root.isConnected) fallback(root, list);
    }
  }

  function check() {
    const stage = document.querySelector("[data-teaser-stage]:not([data-reels-checked])");
    if (!stage || window.SITE_CONFIG_READY !== true) return;
    stage.dataset.reelsChecked = "1";
    const list = playlistId(window.SITE_CONFIG?.teaser_video_url || DEFAULT_PLAYLIST);
    if (list) mount(stage, list);
  }
  let queued = false;
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; check(); }); } }).observe(document.documentElement, { childList: true, subtree: true });
  const poll = setInterval(() => { check(); if (window.SITE_CONFIG_READY === true) clearInterval(poll); }, 400);
  setTimeout(() => clearInterval(poll), 20000);
})();
