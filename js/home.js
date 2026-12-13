/* NOW ENJOY - home page script (guests allowed) */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const ready = fn => document.readyState === 'loading'
    ? document.addEventListener('DOMContentLoaded', fn)
    : fn();
  const { esc, startParticles, markGuestHeader } = window.NowEnjoyUI;
  const Data = window.NowEnjoyData;

  // Selected categories from the Filter menu (empty = show everything).
  const selectedCats = new Set();
  let allVideos = null;   // loaded once, then search/filter work in memory
  let currentTerm = '';
  // search ignores spaces, symbols and upper/lower case (letters and numbers of every language are kept)
  const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, '');

  function cardVideo(v) {
    return `<article class="gothic-frame media-card" tabindex="0" role="link" data-play-video="${esc(v.slug)}" data-preview-src="${esc(v.videoUrl)}"><div class="thumb-box"><img src="${esc(v.thumbnail)}" alt="${esc(v.title)} thumbnail"></div><h3>${esc(v.title)}</h3><p>${Number(v.views) || 0} Views</p></article>`;
  }

  // a short video: vertical (9:16) card showing the first frame of the video
  function cardShort(v) {
    return `<article class="gothic-frame media-card short-card" tabindex="0" role="link" data-play-short="${esc(v.slug)}"><video class="short-media" src="${esc(v.videoUrl)}#t=0.1" preload="metadata" muted playsinline tabindex="-1" aria-label="${esc(v.title)} preview"></video><h3>${esc(v.title)}</h3><p>${Number(v.views) || 0} Views</p></article>`;
  }

  function setupCardClicks() {
    document.addEventListener('click', e => {
      const v = e.target.closest('[data-play-video]');
      if (v) { location.href = 'video.html?id=' + encodeURIComponent(v.dataset.playVideo); return; }
      const s = e.target.closest('[data-play-short]');
      if (s) location.href = 'short.html?id=' + encodeURIComponent(s.dataset.playShort);
    });
    document.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-play-video],[data-play-short]')) {
        e.preventDefault();
        e.target.click();
      }
    });
  }

  /* ---- Preview: the video plays silently on top of its thumbnail (long videos only) ----
     Computer: while the mouse is on the thumbnail.
     Phone / tablet: the thumbnail that is in the middle of the screen (one at a time). */
  const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const PREVIEW_PLAY = 3;   // seconds that play
  const PREVIEW_SKIP = 5;   // seconds that are skipped, then 3 play again
  let preview = null;       // { card, video }
  let hoverTimer = null;
  let io = null;
  const inMiddle = new Set();

  function stopPreview() {
    clearTimeout(hoverTimer);
    if (!preview) return;
    const { video } = preview;
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.remove();
    preview = null;
  }

  function startPreview(card) {
    if (reduceMotion || document.body.classList.contains('age-locked')) return;
    if (preview && preview.card === card) return;
    stopPreview();
    const box = card.querySelector('.thumb-box');
    const src = card.dataset.previewSrc;
    if (!box || !src) return;
    const video = document.createElement('video');
    video.className = 'preview-video';
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.setAttribute('aria-hidden', 'true');
    video.tabIndex = -1;
    video.preload = 'auto';
    video.addEventListener('playing', () => video.classList.add('on'));
    // plays 3 seconds, jumps 5 seconds ahead, plays 3 seconds again ... (starts over near the end)
    let segStart = 0;
    video.addEventListener('timeupdate', () => {
      if (video.currentTime < segStart + PREVIEW_PLAY) return;
      let next = segStart + PREVIEW_PLAY + PREVIEW_SKIP;
      if (!isFinite(video.duration) || next + PREVIEW_PLAY > video.duration) next = 0;
      segStart = next;
      video.currentTime = next;
    });
    video.src = src;
    box.appendChild(video);
    preview = { card, video };
    const p = video.play();
    if (p && p.catch) p.catch(() => { if (preview && preview.video === video) stopPreview(); });
  }

  function pickMiddle() {
    let best = null, bestDist = Infinity;
    const mid = innerHeight / 2;
    inMiddle.forEach(card => {
      const r = card.getBoundingClientRect();
      const d = Math.abs((r.top + r.bottom) / 2 - mid);
      if (d < bestDist) { best = card; bestDist = d; }
    });
    if (best) startPreview(best); else stopPreview();
  }

  function watchCards() {
    stopPreview();
    inMiddle.clear();
    if (io) io.disconnect();
    if (canHover || !('IntersectionObserver' in window)) return;
    io = new IntersectionObserver(entries => {
      entries.forEach(en => { if (en.isIntersecting) inMiddle.add(en.target); else inMiddle.delete(en.target); });
      pickMiddle();
    }, { rootMargin: '-40% 0px -40% 0px' });
    $('videoCardsContainer').querySelectorAll('[data-preview-src]').forEach(c => io.observe(c));
  }

  function setupHoverPreview() {
    if (!canHover) return;
    const box = $('videoCardsContainer');
    box.addEventListener('mouseover', e => {
      const card = e.target.closest('[data-preview-src]');
      if (!card || (e.relatedTarget && card.contains(e.relatedTarget))) return;
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => startPreview(card), 250); // not while the mouse is just passing by
    });
    box.addEventListener('mouseout', e => {
      const card = e.target.closest('[data-preview-src]');
      if (!card || (e.relatedTarget && card.contains(e.relatedTarget))) return;
      clearTimeout(hoverTimer);
      if (preview && preview.card === card) stopPreview();
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) stopPreview(); });
  }

  function renderVideos() {
    const list = (allVideos || []).filter(v =>
      norm(v.title).includes(currentTerm) &&
      (selectedCats.size === 0 || selectedCats.has(v.category))
    );
    // short videos: one row on top (newest first, scroll sideways), long videos below
    const shorts = list.filter(v => v.isShort);
    $('shortCardsContainer').innerHTML = shorts.map(cardShort).join('');
    $('shortStripWrap').classList.toggle('hidden', shorts.length === 0);
    $('videoCardsContainer').innerHTML = list.filter(v => !v.isShort).map(cardVideo).join('');
    $('emptyVideos').classList.toggle('hidden', list.length > 0);
    watchCards();
  }

  function setupCategoryFilter(onChange) {
    const btn = $('filterBtn'), menu = $('filterMenu'), count = $('filterCount');
    if (!btn || !menu) return;
    const boxes = () => menu.querySelectorAll('input[type="checkbox"]');

    const sync = () => {
      count.textContent = selectedCats.size;
      count.classList.toggle('hidden', selectedCats.size === 0);
      btn.classList.toggle('active', selectedCats.size > 0);
    };
    const setOpen = open => {
      menu.classList.toggle('hidden', !open);
      btn.setAttribute('aria-expanded', String(open));
    };

    btn.addEventListener('click', e => { e.stopPropagation(); setOpen(menu.classList.contains('hidden')); });
    menu.addEventListener('click', e => e.stopPropagation());
    document.addEventListener('click', () => setOpen(false));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });

    boxes().forEach(cb => cb.addEventListener('change', () => {
      if (cb.checked) selectedCats.add(cb.value); else selectedCats.delete(cb.value);
      sync();
      onChange();
    }));

    $('filterClear').addEventListener('click', () => {
      selectedCats.clear();
      boxes().forEach(cb => { cb.checked = false; });
      sync();
      onChange();
    });
  }

  async function init() {
    const user = await NowEnjoyAuth.optionalUser();
    if (!user) markGuestHeader();
    startParticles();
    allVideos = await Data.listVideos();
    renderVideos();
    $('searchInput').oninput = e => {
      currentTerm = norm(e.target.value);
      renderVideos();
    };
    setupCategoryFilter(renderVideos);
    setupCardClicks();
    setupHoverPreview();
  }

  ready(() => init().catch(err => {
    console.error(err);
    alert('Could not load your data. Please refresh the page and try again.');
  }));

})();
