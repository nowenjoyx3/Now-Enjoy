/* NOW ENJOY - short video page script (guests allowed)
   short.html?id=<title-link>  -> vertical feed of all short videos, starting at that one.
   Scroll / swipe up = next short. Side buttons: like, dislike, audio language, speed, settings. */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const ready = fn => document.readyState === 'loading'
    ? document.addEventListener('DOMContentLoaded', fn)
    : fn();

  const { esc } = window.NowEnjoyUI;
  const Data = window.NowEnjoyData;

  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  const DUB_KEY = 'ne_dub_lang'; // same remembered language as the normal video page
  const ORIGINAL = '__original__';
  const getSaved = () => { try { return localStorage.getItem(DUB_KEY); } catch (_) { return null; } };
  const setSaved = v => { try { localStorage.setItem(DUB_KEY, v); } catch (_) {} };

  let feed = null;
  let shorts = [];            // newest first (same order as the home page row)
  let isLoggedIn = false;
  let cur = null;             // the short that is on screen: { slide, v, video, audios, active }
  let speed = 1;
  let loopOn = true;
  let mutedByBrowser = false; // the browser blocked sound until the first tap
  let reacting = false;
  const counted = new Set();  // views already counted in this visit

  // The dub audio plays in a separate element; the video itself is muted while a dub is chosen.
  const audioEl = new Audio();
  audioEl.preload = 'auto';

  const setHint = () => $('soundHint').classList.toggle('hidden', !mutedByBrowser);

  function slideHtml(v, i) {
    return `<section class="short-slide" data-i="${i}" aria-label="${esc(v.title)}">
      <div class="short-frame">
        <video class="short-video" playsinline loop preload="none"></video>
        <div class="short-pause"><i class="fa-solid fa-play"></i></div>
        <div class="short-info">${esc(v.title)}</div>
        <div class="short-side">
          <button type="button" class="s-btn" data-act="like" aria-label="Like video" aria-pressed="false">
            <span class="ic"><i class="fa-solid fa-thumbs-up"></i></span><span class="cnt">0</span>
          </button>
          <button type="button" class="s-btn" data-act="dislike" aria-label="Dislike video" aria-pressed="false">
            <span class="ic"><i class="fa-solid fa-thumbs-down"></i></span><span class="cnt">0</span>
          </button>
          <button type="button" class="s-btn hidden" data-act="audio" aria-haspopup="true" aria-label="Audio language">
            <span class="ic"><i class="fa-solid fa-language"></i></span><span>Audio</span>
          </button>
          <button type="button" class="s-btn" data-act="share" aria-haspopup="true" aria-label="Share video">
            <span class="ic"><i class="fa-solid fa-share-nodes"></i></span><span>Share</span>
          </button>
          <button type="button" class="s-btn" data-act="settings" aria-haspopup="true" aria-label="Settings">
            <span class="ic"><i class="fa-solid fa-gear"></i></span><span>Settings</span>
          </button>
        </div>
        <div class="short-menu hidden" role="menu"></div>
      </div>
    </section>`;
  }

  /* ------------------------------------------------------------ reactions */

  function renderReaction(slide, v) {
    const like = slide.querySelector('[data-act="like"]');
    const dis = slide.querySelector('[data-act="dislike"]');
    like.querySelector('.cnt').textContent = Number(v.likes) || 0;
    dis.querySelector('.cnt').textContent = Number(v.dislikes) || 0;
    like.classList.toggle('reaction-active', v.my === 'like');
    dis.classList.toggle('reaction-active', v.my === 'dislike');
    like.setAttribute('aria-pressed', String(v.my === 'like'));
    dis.setAttribute('aria-pressed', String(v.my === 'dislike'));
  }

  async function react(me, type) {
    if (reacting) return;
    if (!isLoggedIn) { location.href = 'index.html'; return; }
    reacting = true;
    try {
      const res = await Data.react(me.v.id, me.v.my === type ? 'none' : type);
      me.v.likes = res.likes;
      me.v.dislikes = res.dislikes;
      me.v.my = res.my || null;
      renderReaction(me.slide, me.v);
    } catch (err) {
      console.error(err);
      alert('Could not save your reaction. Please try again.');
    } finally {
      reacting = false;
    }
  }

  /* ---------------------------------------------------- playback / audio */

  function syncAudioStart(me) {
    if (!me.active) return;
    audioEl.currentTime = me.video.currentTime;
    audioEl.playbackRate = me.video.playbackRate;
    audioEl.play().catch(() => {
      // the browser wants one tap first
      if (cur === me && !me.video.paused) { mutedByBrowser = true; setHint(); }
    });
  }

  async function startPlayback(me) {
    const video = me.video;
    mutedByBrowser = false;
    video.defaultPlaybackRate = speed;
    video.playbackRate = speed;
    video.muted = !!me.active;
    try {
      await video.play();
    } catch (_) {
      if (cur !== me) return;
      if (!video.muted) {
        video.muted = true; // the browser blocks sound until the first tap: play without sound
        try { await video.play(); mutedByBrowser = (cur === me); } catch (_) {}
      }
    }
    if (cur !== me) return;
    syncAudioStart(me);
    setHint();
  }

  function setSpeed(s) {
    speed = s;
    if (!cur) return;
    cur.video.playbackRate = s;
  }

  function chooseAudio(me, a) {
    me.active = a;
    if (a) {
      me.video.muted = true;
      if (audioEl.getAttribute('src') !== a.url) audioEl.src = a.url;
      mutedByBrowser = false;
      setHint();
      if (!me.video.paused) syncAudioStart(me);
    } else {
      audioEl.pause();
      me.video.muted = false;
      mutedByBrowser = false;
      setHint();
    }
    setSaved(a ? a.name.toLowerCase() : ORIGINAL);
  }

  function wireVideoEvents() {
    // media events do not bubble, so they are caught on the way down
    const on = (type, fn) => feed.addEventListener(type, e => {
      if (!cur || e.target !== cur.video) return;
      fn(cur, e.target);
    }, true);

    on('play', me => { me.slide.classList.remove('paused'); if (me.active) syncAudioStart(me); });
    on('playing', me => { if (me.active && audioEl.paused) syncAudioStart(me); });
    on('pause', me => { me.slide.classList.add('paused'); audioEl.pause(); });
    on('waiting', () => audioEl.pause());
    on('seeking', (me, v) => { if (me.active) audioEl.currentTime = v.currentTime; });
    on('ratechange', (me, v) => { audioEl.playbackRate = v.playbackRate; });
    on('timeupdate', (me, v) => {
      if (!me.active || v.paused) return;
      if (Math.abs(audioEl.currentTime - v.currentTime) > 0.3) audioEl.currentTime = v.currentTime;
      if (audioEl.paused) audioEl.play().catch(() => {});
    });
    // only happens when Loop is switched off: go on to the next short
    on('ended', () => { audioEl.pause(); if (!loopOn) goStep(1); });
  }

  /* ------------------------------------------------------ active short */

  // The next short is loaded in advance; shorts far away are unloaded to save data and memory.
  function warm(i) {
    const slides = feed.children;
    for (let k = 0; k < slides.length; k++) {
      if (k === i) continue;
      const el = slides[k].querySelector('video');
      const has = !!el.getAttribute('src');
      if (k === i + 1) {
        if (!has) { el.preload = 'auto'; el.src = shorts[k].videoUrl; }
      } else if (Math.abs(k - i) > 2 && has) {
        el.removeAttribute('src');
        el.load();
      }
    }
  }

  function deactivate() {
    if (!cur) return;
    cur.video.pause();
    cur.slide.classList.remove('paused');
    audioEl.pause();
    cur = null;
  }

  async function activate(slide) {
    if (cur && cur.slide === slide) return;
    deactivate();
    closeMenus();
    const i = Number(slide.dataset.i);
    const v = shorts[i];
    const video = slide.querySelector('video');
    const me = cur = { slide, v, video, audios: [], active: null };

    try { history.replaceState(null, '', location.pathname + '?id=' + encodeURIComponent(v.slug) + location.hash); } catch (_) {}

    if (!video.getAttribute('src')) { video.preload = 'auto'; video.src = v.videoUrl; }
    video.loop = loopOn;
    video.defaultPlaybackRate = speed;
    video.playbackRate = speed;
    warm(i);
    renderReaction(slide, v);

    if (!counted.has(v.id)) {
      counted.add(v.id);
      Data.addView(v.id).catch(err => console.error(err));
    }
    if (isLoggedIn && v.my === undefined) {
      Data.myReaction(v.id).then(r => { v.my = r || null; renderReaction(slide, v); }).catch(() => {});
    }

    if (!v.audiosList) {
      try { v.audiosList = await Data.listAudios(v.id); }
      catch (err) { console.error(err); v.audiosList = []; }
    }
    if (cur !== me) return;
    me.audios = v.audiosList;
    slide.querySelector('[data-act="audio"]').classList.toggle('hidden', !me.audios.length);

    // remembered language: used automatically if this short has it
    const saved = getSaved();
    const want = saved && saved !== ORIGINAL ? me.audios.find(a => a.name.toLowerCase() === saved) : null;
    if (want) { me.active = want; audioEl.src = want.url; }

    await startPlayback(me);
  }

  function goStep(d) {
    if (!cur) return;
    const t = d > 0 ? cur.slide.nextElementSibling : cur.slide.previousElementSibling;
    if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------------------------------------------------------------- menus */

  const closeMenus = () => {
    if (!feed) return false;
    let was = false;
    feed.querySelectorAll('.short-menu:not(.hidden)').forEach(m => { m.classList.add('hidden'); m.dataset.kind = ''; was = true; });
    return was;
  };

  const tick = on => (on ? '<i class="fa-solid fa-check"></i>' : '');

  function audioMenuHtml(me) {
    const items = [{ name: 'Original', a: null }].concat(me.audios.map(a => ({ name: a.name, a })));
    return '<h4>AUDIO</h4>' + items.map((it, i) =>
      `<button type="button" role="menuitemradio" data-audio="${i}" aria-checked="${it.a === me.active}" class="${it.a === me.active ? 'active' : ''}">` +
      `<span>${esc(it.name)}</span>${tick(it.a === me.active)}</button>`).join('');
  }

  function settingsMenuHtml() {
    return '<h4>SPEED</h4>' + SPEEDS.map(s =>
      `<button type="button" data-speed="${s}" class="${s === speed ? 'active' : ''}"><span>${s === 1 ? 'Normal' : s + 'x'}</span>${tick(s === speed)}</button>`).join('') +
      '<h4>LOOP</h4>' +
      `<button type="button" data-loop="1" class="${loopOn ? 'active' : ''}"><span>Loop video</span><span>${loopOn ? 'On' : 'Off'}</span></button>`;
  }

  // ---- Share: apps list + Copy URL ----
  function shareLinks(url, title) {
    const u = encodeURIComponent(url), t = encodeURIComponent(title || 'NOW ENJOY');
    return [
      { name: 'WhatsApp', icon: 'fa-brands fa-whatsapp', href: 'https://wa.me/?text=' + t + '%20' + u },
      { name: 'Telegram', icon: 'fa-brands fa-telegram', href: 'https://t.me/share/url?url=' + u + '&text=' + t },
      { name: 'X (Twitter)', icon: 'fa-brands fa-twitter', href: 'https://twitter.com/intent/tweet?url=' + u + '&text=' + t },
      { name: 'Facebook', icon: 'fa-brands fa-facebook', href: 'https://www.facebook.com/sharer/sharer.php?u=' + u }
    ];
  }

  function shareMenuHtml(url, title) {
    const native = navigator.share
      ? '<button type="button" class="sh" data-share="native"><span><i class="fa-solid fa-arrow-up-from-bracket"></i>More apps...</span></button>'
      : '';
    const links = shareLinks(url, title).map(l =>
      `<a class="sh" href="${esc(l.href)}" target="_blank" rel="noopener noreferrer"><span><i class="${l.icon}"></i>${l.name}</span></a>`).join('');
    return native + links +
      '<button type="button" class="sh" data-share="copy"><span><i class="fa-solid fa-link"></i>Copy URL</span></button>';
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) { return false; }
  }

  const shortUrl = v => new URL('short.html?id=' + encodeURIComponent(v.slug), location.href).href;

  async function shareAction(me, btn) {
    const url = shortUrl(me.v), title = me.v.title;
    if (btn.dataset.share === 'native') {
      try { await navigator.share({ title, url }); } catch (_) {}
      closeMenus();
      return;
    }
    const ok = await copyText(url);
    btn.querySelector('span').innerHTML = ok ? '<i class="fa-solid fa-check"></i>Copied!' : '<i class="fa-solid fa-link"></i>Copy failed';
    setTimeout(closeMenus, 1200);
  }

  function toggleMenu(me, kind) {
    const menu = me.slide.querySelector('.short-menu');
    const same = !menu.classList.contains('hidden') && menu.dataset.kind === kind;
    closeMenus();
    if (same) return;
    menu.innerHTML = kind === 'audio' ? audioMenuHtml(me)
      : kind === 'share' ? shareMenuHtml(shortUrl(me.v), me.v.title)
      : settingsMenuHtml();
    menu.dataset.kind = kind;
    menu.classList.remove('hidden');
  }

  function onMenuItem(me, btn) {
    if (btn.dataset.share != null) {
      shareAction(me, btn);
    } else if (btn.dataset.audio != null) {
      const i = Number(btn.dataset.audio);
      chooseAudio(me, i === 0 ? null : me.audios[i - 1]);
      closeMenus();
    } else if (btn.dataset.speed != null) {
      setSpeed(Number(btn.dataset.speed));
      closeMenus();
    } else if (btn.dataset.loop != null) {
      loopOn = !loopOn;
      me.video.loop = loopOn;
      const menu = me.slide.querySelector('.short-menu');
      menu.innerHTML = settingsMenuHtml();
    }
  }

  /* --------------------------------------------------------------- events */

  function tapVideo(me) {
    if (mutedByBrowser) {          // first tap: turn the sound on
      mutedByBrowser = false;
      if (me.active) syncAudioStart(me); else me.video.muted = false;
      setHint();
      return;
    }
    if (me.video.paused) me.video.play().catch(() => {}); else me.video.pause();
  }

  function setupEvents() {
    feed.addEventListener('click', e => {
      const slide = e.target.closest('.short-slide');
      if (!slide) return;
      const me = cur && cur.slide === slide ? cur : null;

      const item = e.target.closest('.short-menu button');
      if (item) { if (me) onMenuItem(me, item); return; }

      const act = e.target.closest('[data-act]');
      if (act) {
        if (!me) return;
        const kind = act.dataset.act;
        if (kind === 'like' || kind === 'dislike') { closeMenus(); react(me, kind); }
        else toggleMenu(me, kind);
        return;
      }

      if (e.target.closest('.short-frame')) {
        if (closeMenus()) return;  // a tap outside an open menu only closes it
        if (me) tapVideo(me);
      }
    });

    document.addEventListener('keydown', e => {
      if (!cur) return;
      if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); goStep(1); }
      else if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); goStep(-1); }
      else if (e.key === 'Escape') closeMenus();
      else if (e.key === ' ' && (e.target === document.body || e.target === feed)) { e.preventDefault(); tapVideo(cur); }
    });
  }

  function showMessage(text) {
    const m = $('shortMessage');
    m.textContent = text;
    m.classList.remove('hidden');
  }

  async function init() {
    feed = $('shortsFeed');
    const user = await NowEnjoyAuth.optionalUser();
    isLoggedIn = !!user;

    const vids = await Data.listVideos();
    shorts = vids.filter(v => v.isShort); // newest first
    const param = (new URLSearchParams(location.search).get('id') || '').toLowerCase();
    const start = shorts.findIndex(v => v.slug === param || String(v.id).toLowerCase() === param);

    if (start < 0) {
      const other = vids.find(v => v.slug === param || String(v.id).toLowerCase() === param);
      if (other) { location.replace('video.html?id=' + encodeURIComponent(other.slug)); return; }
      showMessage('Short video not found.');
      return;
    }

    feed.innerHTML = shorts.map(slideHtml).join('');
    $('shortMessage').classList.add('hidden');
    wireVideoEvents();
    setupEvents();

    feed.children[start].scrollIntoView({ block: 'start' });

    const io = new IntersectionObserver(entries => {
      entries.forEach(en => { if (en.isIntersecting && en.intersectionRatio >= 0.6) activate(en.target); });
    }, { root: feed, threshold: [0.6] });
    Array.from(feed.children).forEach(s => io.observe(s));
  }

  ready(() => init().catch(err => {
    console.error(err);
    alert('Could not load your data. Please refresh the page and try again.');
  }));

})();
