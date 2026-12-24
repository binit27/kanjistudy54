/* Kanji 320 — MLC study companion
   Vanilla JS, no external dependencies. */
(function () {
  'use strict';

  const DATA = window.KANJI_DATA;
  const STROKES = window.KANJI_STROKES;
  const card = document.getElementById('card');
  if (!DATA || !STROKES || !Array.isArray(DATA.entries)) {
    card.innerHTML = '<div class="empty-vocab"><strong>Study data did not load</strong>Please make sure the data folder is next to index.html.</div>';
    return;
  }

  const entries = DATA.entries;
  const byN = new Map(entries.map(e => [e.n, e]));
  const byKanji = new Map(entries.map(e => [e.kanji, e.n]));
  const LEVELS = { N5: { start: 1, end: 120, label: 'N5' }, N4: { start: 121, end: 320, label: 'N4' } };
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const escapeHtml = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const hira = value => String(value).replace(/[\u30a1-\u30f6]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60));
  const norm = value => hira(String(value).normalize('NFKC').toLowerCase()).replace(/\s+/g, '');
  const reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ------------------------------------------------------------------ *
   *  Preferences (localStorage, safely ignored if unavailable)
   * ------------------------------------------------------------------ */

  const store = {
    get(key) { try { return window.localStorage.getItem(key); } catch (err) { return null; } },
    set(key, value) { try { window.localStorage.setItem(key, value); } catch (err) { /* ignore */ } }
  };

  function loadStudied() {
    try {
      const arr = JSON.parse(store.get('kanji320.studied') || '[]');
      return new Set(Array.isArray(arr) ? arr.filter(n => byN.has(n)) : []);
    } catch (err) { return new Set(); }
  }
  function loadLast() {
    const n = Number(store.get('kanji320.last'));
    return byN.has(n) ? n : null;
  }
  function saveStudied() { store.set('kanji320.studied', JSON.stringify(Array.from(studied).sort((a, b) => a - b))); }

  const studied = loadStudied();
  const levelLast = { N5: null, N4: null };
  let current = null;
  let last = loadLast();
  if (last) levelLast[byN.get(last).level] = last;
  let pendingHighlight = null;

  /* ------------------------------------------------------------------ *
   *  Announcements
   * ------------------------------------------------------------------ */

  const live = document.getElementById('live');
  let liveTimer = 0;
  function announce(message) {
    if (!live) return;
    window.clearTimeout(liveTimer);
    live.textContent = '';
    liveTimer = window.setTimeout(() => { live.textContent = message; }, 40);
  }

  /* ------------------------------------------------------------------ *
   *  Routing
   * ------------------------------------------------------------------ */

  function hashFor(n) {
    const e = byN.get(n);
    return '#/' + e.level.toLowerCase() + '/' + n;
  }
  function parseHash() {
    const m = window.location.hash.match(/^#\/(n5|n4)\/(\d+)$/);
    if (!m) return null;
    const n = Number(m[2]);
    const e = byN.get(n);
    if (!e || e.level.toLowerCase() !== m[1]) return null;
    return n;
  }
  function navigate(n, options) {
    options = options || {};
    if (!byN.has(n)) return;
    closePopover();
    if (isDrawerOpen()) closeDrawer(true);
    pendingHighlight = options.vi !== undefined ? { n: n, vi: options.vi } : null;
    const target = hashFor(n);
    if (window.location.hash === target) {
      renderEntry(n);
    } else {
      window.location.hash = target;
    }
  }
  window.addEventListener('hashchange', () => {
    closePopover();
    if (isDrawerOpen()) closeDrawer(false);
    const n = parseHash();
    if (n) {
      renderEntry(n);
    } else {
      const fallback = last || 1;
      try { window.history.replaceState(null, '', hashFor(fallback)); } catch (err) { /* ignore */ }
      renderEntry(fallback);
    }
  });

  /* ------------------------------------------------------------------ *
   *  Utility: turn other in-list kanji into previewable links
   * ------------------------------------------------------------------ */

  function linkifyText(text, curN) {
    let out = '';
    for (const ch of String(text)) {
      const n = byKanji.get(ch);
      if (n !== undefined && n !== curN) {
        out += '<span class="kanji-link" role="button" tabindex="0" data-n="' + n + '">' + ch + '</span>';
      } else {
        out += escapeHtml(ch);
      }
    }
    return out;
  }

  function linkifyRuby(html, curN) {
    let out = '';
    let inRt = false;
    const re = /<rt>|<\/rt>|<[^>]+>|[^<]+/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const tok = m[0];
      if (tok === '<rt>') { inRt = true; out += tok; }
      else if (tok === '</rt>') { inRt = false; out += tok; }
      else if (tok.charAt(0) === '<') { out += tok; }
      else { out += inRt ? escapeHtml(tok) : linkifyText(tok, curN); }
    }
    return out;
  }

  function readingsHtml(list) {
    if (!list || !list.length) return '<span class="none">—</span>';
    return list.map(r => (
      '<span class="reading" lang="ja">' + escapeHtml(r.t) +
      (r.s ? '<span class="star" title="Not required for JLPT N5" aria-label="optional for N5">★</span>' : '') +
      '</span>'
    )).join('');
  }

  /* ------------------------------------------------------------------ *
   *  Stroke animation
   * ------------------------------------------------------------------ */

  const STROKE_MS = 420;
  const GAP_MS = 130;
  const SPEEDS = [0.5, 1, 1.5, 2];
  const ICONS = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="icon-fill" d="M8 5.2v13.6L19 12z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5v14M15.5 5v14" stroke-width="3.2"/></svg>',
    replay: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.2 6.4"/><path d="M20 4.5V11h-6.3"/></svg>'
  };
  let anim = null;

  function setupStroke(e) {
    if (anim) { window.cancelAnimationFrame(anim.raf); anim = null; }
    const stage = $('#strokeStage', card);
    const countEl = $('#strokeCount', card);
    const toggleBtn = $('#strokeToggle', card);
    const speedBtn = $('#strokeSpeed', card);
    const data = STROKES[String(e.n)];
    if (!stage || !countEl || !toggleBtn || !speedBtn) return;

    if (!data || !Array.isArray(data.paths) || !data.paths.length) {
      stage.innerHTML = '<div class="stroke-unavailable">No stroke data for this kanji.</div>';
      countEl.textContent = '—';
      [toggleBtn, speedBtn].forEach(b => { b.disabled = true; b.setAttribute('aria-disabled', 'true'); });
      return;
    }

    stage.innerHTML = '<svg viewBox="0 0 109 109" role="img" aria-label="Stroke order for ' + escapeHtml(e.kanji) + ': ' + data.paths.length + ' strokes">' +
      data.paths.map(d => '<path class="stroke-ghost" d="' + d + '"/>').join('') +
      data.paths.map((d, i) => '<path class="stroke-ink" data-i="' + i + '" d="' + d + '"/>').join('') +
      '</svg>';

    const paths = $$('.stroke-ink', stage);
    const lens = paths.map(p => {
      let len = 0;
      try { len = p.getTotalLength(); } catch (err) { len = 0; }
      return len || 1;
    });
    paths.forEach((p, i) => {
      p.style.strokeDasharray = lens[i] + ' ' + lens[i];
      p.style.strokeDashoffset = String(lens[i]);
    });

    anim = {
      n: e.n,
      paths: paths,
      lens: lens,
      count: paths.length,
      elapsed: 0,
      total: paths.length * STROKE_MS + (paths.length - 1) * GAP_MS,
      speed: 1,
      playing: false,
      done: false,
      raf: 0,
      last: 0
    };
    speedBtn.textContent = '1×';
    toggleBtn.disabled = false; toggleBtn.removeAttribute('aria-disabled');
    speedBtn.disabled = false; speedBtn.removeAttribute('aria-disabled');
    renderStroke();
    updateStrokeControls();

    if (reducedMotion()) {
      anim.elapsed = anim.total;
      anim.done = true;
      renderStroke();
      updateStrokeControls();
    } else {
      playStroke();
    }
  }

  function renderStroke() {
    if (!anim) return;
    for (let i = 0; i < anim.count; i++) {
      const start = i * (STROKE_MS + GAP_MS);
      const local = Math.min(1, Math.max(0, (anim.elapsed - start) / STROKE_MS));
      anim.paths[i].style.strokeDashoffset = String(anim.lens[i] * (1 - local));
    }
    let cur = anim.count;
    for (let i = 0; i < anim.count; i++) {
      if (anim.elapsed < i * (STROKE_MS + GAP_MS) + STROKE_MS) { cur = i + 1; break; }
    }
    const countEl = $('#strokeCount', card);
    if (countEl) countEl.textContent = cur + ' / ' + anim.count;
  }

  function tick(now) {
    if (!anim || !anim.playing) return;
    const dt = Math.min(64, Math.max(0, now - anim.last));
    anim.last = now;
    anim.elapsed += dt * anim.speed;
    if (anim.elapsed >= anim.total) {
      anim.elapsed = anim.total;
      anim.playing = false;
      anim.done = true;
      renderStroke();
      updateStrokeControls();
      return;
    }
    renderStroke();
    anim.raf = window.requestAnimationFrame(tick);
  }

  function playStroke() {
    if (!anim) return;
    if (anim.done) { anim.elapsed = 0; anim.done = false; }
    anim.playing = true;
    anim.last = window.performance.now();
    window.cancelAnimationFrame(anim.raf);
    anim.raf = window.requestAnimationFrame(tick);
    updateStrokeControls();
  }

  function pauseStroke() {
    if (!anim) return;
    anim.playing = false;
    window.cancelAnimationFrame(anim.raf);
    updateStrokeControls();
  }

  function replayStroke() {
    if (!anim) return;
    anim.elapsed = 0;
    anim.done = false;
    anim.playing = false;
    playStroke();
  }

  function updateStrokeControls() {
    if (!anim) return;
    const btn = $('#strokeToggle', card);
    if (!btn) return;
    const icon = $('.s-icon', btn);
    let label;
    if (anim.playing) { icon.innerHTML = ICONS.pause; label = 'Pause stroke animation'; }
    else if (anim.done) { icon.innerHTML = ICONS.replay; label = 'Replay stroke animation'; }
    else if (anim.elapsed > 0) { icon.innerHTML = ICONS.play; label = 'Resume stroke animation'; }
    else { icon.innerHTML = ICONS.play; label = 'Play stroke animation'; }
    btn.setAttribute('aria-label', label);
    btn.title = label + ' (R)';
  }

  function cycleSpeed() {
    if (!anim) return;
    const idx = SPEEDS.indexOf(anim.speed);
    anim.speed = SPEEDS[(idx + 1) % SPEEDS.length];
    const btn = $('#strokeSpeed', card);
    if (btn) {
      btn.textContent = anim.speed + '×';
      btn.setAttribute('aria-label', 'Animation speed ' + anim.speed + ' times. Change speed');
    }
  }

  /* ------------------------------------------------------------------ *
   *  Floating preview for other kanji
   * ------------------------------------------------------------------ */

  const pop = document.getElementById('kanjiPopover');
  pop.setAttribute('role', 'button');
  pop.setAttribute('tabindex', '-1');
  const popState = { n: null, anchor: null, openTimer: 0, closeTimer: 0 };
  let lastPointerType = 'mouse';

  function clearPopTimers() {
    window.clearTimeout(popState.openTimer);
    window.clearTimeout(popState.closeTimer);
    popState.openTimer = 0;
    popState.closeTimer = 0;
  }

  function openPopover(link) {
    if (!link) return;
    const n = Number(link.dataset.n);
    const e = byN.get(n);
    if (!e) return;
    clearPopTimers();
    popState.n = n;
    popState.anchor = link;
    const reading = (e.kun[0] && e.kun[0].t) || (e.on[0] ? hira(e.on[0].t) : '');
    pop.innerHTML = '<span class="pop-kanji" lang="ja">' + escapeHtml(e.kanji) + '</span>' +
      '<span class="pop-info"><span class="pop-meaning">' + escapeHtml(e.meaning) + '</span>' +
      '<span class="pop-reading" lang="ja">' + escapeHtml(reading) + '</span></span>';
    pop.setAttribute('aria-label', e.kanji + ': ' + e.meaning + '. Open kanji ' + e.n + ' card');
    pop.hidden = false;

    const r = link.getBoundingClientRect();
    const pr = pop.getBoundingClientRect();
    const margin = 10;
    const gap = 8;
    let left = r.left + (r.width / 2) - (pr.width / 2);
    left = Math.max(margin, Math.min(left, window.innerWidth - pr.width - margin));
    let top = r.top - pr.height - gap;
    if (top < margin) top = r.bottom + gap;
    top = Math.max(margin, Math.min(top, window.innerHeight - pr.height - margin));
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
  }

  function closePopover() {
    clearPopTimers();
    if (!pop.hidden) pop.hidden = true;
    popState.n = null;
    popState.anchor = null;
  }

  function schedulePopClose(delay) {
    window.clearTimeout(popState.closeTimer);
    popState.closeTimer = window.setTimeout(closePopover, delay);
  }

  card.addEventListener('pointerover', ev => {
    if (ev.pointerType === 'touch') return;
    const link = ev.target.closest ? ev.target.closest('.kanji-link') : null;
    if (!link) return;
    if (ev.relatedTarget && link.contains(ev.relatedTarget)) return;
    window.clearTimeout(popState.closeTimer);
    if (popState.anchor === link && !pop.hidden) return;
    window.clearTimeout(popState.openTimer);
    popState.openTimer = window.setTimeout(() => {
      if (document.body.contains(link)) openPopover(link);
    }, 220);
  });

  card.addEventListener('pointerout', ev => {
    if (ev.pointerType === 'touch') return;
    const link = ev.target.closest ? ev.target.closest('.kanji-link') : null;
    if (!link) return;
    if (ev.relatedTarget && (link.contains(ev.relatedTarget) || pop.contains(ev.relatedTarget))) return;
    window.clearTimeout(popState.openTimer);
    if (!pop.hidden) schedulePopClose(240);
  });

  card.addEventListener('focusin', ev => {
    const link = ev.target.closest ? ev.target.closest('.kanji-link') : null;
    if (link) {
      window.clearTimeout(popState.closeTimer);
      openPopover(link);
    }
  });

  card.addEventListener('focusout', ev => {
    const link = ev.target.closest ? ev.target.closest('.kanji-link') : null;
    if (!link) return;
    if (ev.relatedTarget && (pop.contains(ev.relatedTarget) || link.contains(ev.relatedTarget))) return;
    if (!pop.hidden) schedulePopClose(140);
  });

  pop.addEventListener('pointerenter', ev => {
    if (ev.pointerType === 'touch') return;
    window.clearTimeout(popState.closeTimer);
  });
  pop.addEventListener('pointerleave', ev => {
    if (ev.pointerType === 'touch') return;
    schedulePopClose(180);
  });
  pop.addEventListener('click', () => {
    const n = popState.n;
    closePopover();
    if (n) navigate(n);
  });

  document.addEventListener('pointerdown', ev => {
    lastPointerType = ev.pointerType || 'mouse';
    const t = ev.target;
    const insideLink = t.closest && t.closest('.kanji-link');
    const insidePop = t.closest && t.closest('.kanji-popover');
    if (!insideLink && !insidePop) closePopover();
    if (!(t.closest && t.closest('.search-wrap'))) hideSearch();
    if (isDrawerOpen() && !(t.closest && (t.closest('#navPanel') || t.closest('#menuBtn')))) closeDrawer(false);
  }, true);

  window.addEventListener('resize', () => {
    closePopover();
    if (window.innerWidth >= 1200 && isDrawerOpen()) closeDrawer(false);
  });
  window.addEventListener('scroll', () => { if (!pop.hidden) closePopover(); }, { passive: true });

  /* ------------------------------------------------------------------ *
   *  Study progress + navigation drawer
   * ------------------------------------------------------------------ */

  const navPanel = document.getElementById('navPanel');
  const navOverlay = document.getElementById('navOverlay');
  const navGrid = document.getElementById('navGrid');
  const navTitle = document.getElementById('navTitle');
  const navRange = document.getElementById('navRange');
  const navProgressText = document.getElementById('navProgressText');
  const navProgressBar = document.getElementById('navProgressBar');
  const menuBtn = document.getElementById('menuBtn');
  const navClose = document.getElementById('navClose');
  const topProgress = document.getElementById('topProgress');
  let navLevel = null;

  function isDrawerOpen() { return navPanel.classList.contains('is-open'); }
  function openDrawer() {
    navPanel.classList.add('is-open');
    navOverlay.classList.add('is-open');
    menuBtn.setAttribute('aria-expanded', 'true');
    document.body.classList.add('nav-open');
    ensureActiveVisible();
    window.requestAnimationFrame(() => {
      if (!isDrawerOpen()) return;
      ensureActiveVisible();
      navClose.focus({ preventScroll: true });
    });
  }
  function closeDrawer(returnFocus) {
    if (!isDrawerOpen()) return;
    navPanel.classList.remove('is-open');
    navOverlay.classList.remove('is-open');
    menuBtn.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('nav-open');
    if (returnFocus) menuBtn.focus({ preventScroll: true });
  }
  function ensureActiveVisible() {
    const active = $('.nav-item.is-active', navGrid);
    if (!active) return;
    const gr = navGrid.getBoundingClientRect();
    const ar = active.getBoundingClientRect();
    if (ar.height === 0 || gr.height === 0) return;
    if (ar.top < gr.top + 4) navGrid.scrollTop -= (gr.top + 4 - ar.top);
    else if (ar.bottom > gr.bottom - 4) navGrid.scrollTop += (ar.bottom - gr.bottom + 4);
  }

  menuBtn.addEventListener('click', () => { if (isDrawerOpen()) closeDrawer(true); else openDrawer(); });
  navOverlay.addEventListener('click', () => closeDrawer(true));
  navClose.addEventListener('click', () => closeDrawer(true));
  navGrid.addEventListener('click', ev => {
    const btn = ev.target.closest('.nav-item');
    if (!btn) return;
    navigate(Number(btn.dataset.n));
  });

  function buildNav(level) {
    const L = LEVELS[level];
    navTitle.textContent = level;
    navRange.textContent = L.start + '–' + L.end;
    navGrid.innerHTML = entries.filter(e => e.level === level).map(e => (
      '<button class="nav-item" type="button" data-n="' + e.n + '" aria-label="' + e.n + ' ' + escapeHtml(e.kanji) + '">' +
        '<span class="ni-num">' + e.n + '</span><span class="ni-k" lang="ja">' + escapeHtml(e.kanji) + '</span>' +
      '</button>'
    )).join('');
    navGrid.scrollTop = 0;
    navLevel = level;
  }

  function updateProgress() {
    topProgress.textContent = studied.size + ' / ' + entries.length + ' studied';
    if (!current) return;
    const L = LEVELS[current.level];
    let count = 0;
    studied.forEach(n => { if (n >= L.start && n <= L.end) count++; });
    navProgressText.textContent = count + ' of ' + (L.end - L.start + 1) + ' studied';
    navProgressBar.style.width = ((count / (L.end - L.start + 1)) * 100) + '%';
  }

  function updateNav() {
    if (!current) return;
    if (navLevel !== current.level) buildNav(current.level);
    $$('.nav-item', navGrid).forEach(btn => {
      const n = Number(btn.dataset.n);
      btn.classList.toggle('is-active', n === current.n);
      btn.classList.toggle('is-studied', studied.has(n));
      if (n === current.n) btn.setAttribute('aria-current', 'true'); else btn.removeAttribute('aria-current');
      const e = byN.get(n);
      btn.setAttribute('aria-label', n + ' ' + e.kanji + (studied.has(n) ? ', studied' : '') + (n === current.n ? ', current' : ''));
    });
    updateProgress();
    if (isDrawerOpen()) window.requestAnimationFrame(ensureActiveVisible);
    else ensureActiveVisible();
  }

  function updateStudyButton() {
    if (!current) return;
    const btn = $('#studyBtn', card);
    if (!btn) return;
    const on = studied.has(current.n);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.innerHTML = '<span class="check" aria-hidden="true">✓</span><span>' + (on ? 'Studied' : 'Mark as studied') + '</span>';
    btn.setAttribute('aria-label', (on ? 'Studied. Remove mark for kanji ' : 'Mark kanji ') + current.n + ' as studied');
  }

  function toggleStudied() {
    if (!current) return;
    const n = current.n;
    if (studied.has(n)) studied.delete(n); else studied.add(n);
    saveStudied();
    updateStudyButton();
    updateNav();
    announce(studied.has(n) ? 'Marked as studied' : 'Removed from studied');
  }

  /* ------------------------------------------------------------------ *
   *  Card rendering
   * ------------------------------------------------------------------ */

  function getEarlierUses(e) {
    const k = e.kanji;
    const out = [];
    for (const x of entries) {
      if (x.n >= e.n) break;
      let ctx = '';
      for (const v of x.vocab) {
        if (v.w.indexOf(k) !== -1) { ctx = v.w; break; }
      }
      if (!ctx) {
        for (const v of x.vocab) {
          for (const s of v.sentences) {
            const idx = s.jp.indexOf(k);
            if (idx !== -1) {
              const from = Math.max(0, idx - 3);
              const to = Math.min(s.jp.length, idx + 4);
              ctx = (from > 0 ? '…' : '') + s.jp.slice(from, to) + (to < s.jp.length ? '…' : '');
              break;
            }
          }
          if (ctx) break;
        }
      }
      if (ctx) out.push({ n: x.n, k: x.kanji, ctx: ctx });
    }
    return out;
  }

  function cardHtml(e) {
    const isN5 = e.level === 'N5';
    const hasStar = e.kun.some(r => r.s) || e.on.some(r => r.s) || e.vocab.some(v => v.star);
    const legend = isN5 && hasStar
      ? '<span class="section-legend"><span class="star" aria-hidden="true">★</span>Not required for JLPT N5 (MLC optional item)</span>'
      : '';

    const rows = e.vocab.map((v, vi) => {
      const blocks = v.sentences.map(s => (
        '<div class="sentence-block">' +
          '<p class="example" lang="ja">' + linkifyRuby(s.ruby, e.n) + '</p>' +
          '<p class="translation" lang="en">' + escapeHtml(s.en) + '</p>' +
        '</div>'
      )).join('');
      return '<div class="vocab-row" data-v="' + vi + '">' +
        '<div class="v-word" lang="ja">' + linkifyText(v.w, e.n) +
          (v.star ? '<span class="v-star" title="Not required for JLPT N5" aria-label="optional for N5">★</span>' : '') +
        '</div>' +
        '<div class="v-reading" lang="ja">' + escapeHtml(v.r) + '</div>' +
        '<div class="v-gloss">' + escapeHtml(v.g) + '</div>' +
        '<div class="v-example">' +
          '<div class="sentences">' + blocks + '</div>' +
          '<div class="v-actions">' +
            '<button class="toggle-btn" type="button" data-act="furi" aria-pressed="false" aria-label="Show furigana for ' + escapeHtml(v.w) + '" title="Furigana (H)"><span class="jp" lang="ja" aria-hidden="true">あ</span></button>' +
            '<button class="toggle-btn" type="button" data-act="en" aria-pressed="false" aria-label="Show English translation for ' + escapeHtml(v.w) + '" title="English (E)"><span aria-hidden="true">EN</span></button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    const vocabHtml = e.vocab.length
      ? '<div class="vocab-head" aria-hidden="true"><span>Word</span><span>Reading</span><span>Meaning</span><span>Example sentence</span></div>' +
        '<div class="vocab-list">' + rows + '</div>'
      : '<div class="empty-vocab"><strong>No vocabulary examples for this kanji</strong>Use the readings above as your reference; the source book lists no example words for this entry.</div>';

    const uses = getEarlierUses(e);
    const usesHtml = uses.length
      ? '<details class="backlinks" id="backlinks">' +
          '<summary>Appears in earlier cards <span class="bl-count">' + uses.length + '</span></summary>' +
          '<div class="backlink-list">' +
            uses.map(u => '<button class="backlink-btn" type="button" data-n="' + u.n + '"><span class="bl-n">#' + u.n + '</span><span class="bl-k" lang="ja">' + escapeHtml(u.k) + '</span><span class="bl-ctx" lang="ja">' + escapeHtml(u.ctx) + '</span></button>').join('') +
          '</div>' +
        '</details>'
      : '';

    return '<header class="card-head">' +
        '<div class="kanji-id">' +
          '<div class="kanji-tile"><span class="kanji-big" lang="ja">' + escapeHtml(e.kanji) + '</span></div>' +
          '<div class="kanji-meta"><span class="entry-tag">#' + e.n + ' · ' + e.level + '</span><span class="kanji-meaning">' + escapeHtml(e.meaning) + '</span></div>' +
        '</div>' +
        '<div class="readings" aria-label="Readings">' +
          '<h2 class="readings-title">Readings</h2>' +
          '<div class="reading-row"><span class="reading-label">Kun</span><div class="reading-values" lang="ja">' + readingsHtml(e.kun) + '</div></div>' +
          '<div class="reading-row"><span class="reading-label">On</span><div class="reading-values" lang="ja">' + readingsHtml(e.on) + '</div></div>' +
        '</div>' +
        '<div class="stroke-panel" aria-label="Stroke order animation">' +
          '<div class="stroke-head"><strong>Stroke order</strong><span class="stroke-count" id="strokeCount">—</span></div>' +
          '<div class="stroke-stage" id="strokeStage"></div>' +
          '<div class="stroke-controls">' +
            '<button class="stroke-btn is-primary" id="strokeToggle" type="button" aria-label="Play stroke animation" title="Play stroke animation (R)"><span class="s-icon" aria-hidden="true">' + ICONS.play + '</span></button>' +
            '<button class="stroke-btn stroke-speed" id="strokeSpeed" type="button" aria-label="Animation speed 1 times. Change speed" title="Animation speed">1×</button>' +
          '</div>' +
        '</div>' +
      '</header>' +
      '<section class="vocab-section" aria-label="Vocabulary and example sentences">' +
        '<div class="section-head"><h2>Vocabulary &amp; examples</h2>' + legend + '</div>' +
        vocabHtml +
      '</section>' +
      '<div class="card-footer">' +
        usesHtml +
        '<div class="card-nav">' +
          '<button class="nav-btn" id="prevBtn" type="button"' + (e.n <= 1 ? ' disabled' : '') + '><span class="arrow" aria-hidden="true">←</span> Previous</button>' +
          '<button class="study-btn" id="studyBtn" type="button" aria-pressed="false"><span class="check" aria-hidden="true">✓</span><span>Mark as studied</span></button>' +
          '<button class="nav-btn" id="nextBtn" type="button"' + (e.n >= entries.length ? ' disabled' : '') + '>Next <span class="arrow" aria-hidden="true">→</span></button>' +
        '</div>' +
      '</div>';
  }

  function renderEntry(n) {
    const e = byN.get(n);
    if (!e) return;
    current = e;
    last = n;
    levelLast[e.level] = n;
    store.set('kanji320.last', String(n));
    window.clearTimeout(popState.openTimer);
    closePopover();

    card.innerHTML = cardHtml(e);
    document.title = '#' + e.n + ' ' + e.kanji + ' · Kanji 320';
    updateTabs(e.level);
    updateNav();
    updateStudyButton();
    setupStroke(e);

    window.scrollTo(0, 0);
    announce('Kanji ' + e.n + ', ' + e.kanji + ', ' + e.meaning);

    const hit = pendingHighlight;
    pendingHighlight = null;
    if (hit && hit.n === e.n && hit.vi >= 0) {
      window.requestAnimationFrame(() => {
        const row = card.querySelector('.vocab-row[data-v="' + hit.vi + '"]');
        if (!row) return;
        row.classList.add('is-hit');
        row.scrollIntoView({ block: 'center' });
        window.setTimeout(() => row.classList.remove('is-hit'), 3200);
      });
    }
  }

  /* ------------------------------------------------------------------ *
   *  Tabs, level switching, general card controls
   * ------------------------------------------------------------------ */

  const tabN5 = document.getElementById('tabN5');
  const tabN4 = document.getElementById('tabN4');
  const tabs = [tabN5, tabN4];
  function updateTabs(level) {
    tabs.forEach(tab => {
      const on = tab.dataset.level === level;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
    });
  }
  function goToLevel(level) {
    const L = LEVELS[level];
    let n = levelLast[level];
    if (!n || !byN.has(n) || byN.get(n).level !== level) n = L.start;
    navigate(n);
  }
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      if (!current || current.level !== tab.dataset.level) goToLevel(tab.dataset.level);
    });
    tab.addEventListener('keydown', ev => {
      if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
        ev.preventDefault();
        ev.stopPropagation();
        const target = tab.dataset.level === 'N5' ? tabN4 : tabN5;
        goToLevel(target.dataset.level);
        target.focus({ preventScroll: true });
      }
    });
  });
  document.getElementById('brandBtn').addEventListener('click', () => {
    navigate(last && byN.has(last) ? last : 1);
  });

  function setRowFlag(row, kind, on) {
    const cls = kind === 'furi' ? 'show-furi' : 'show-en';
    row.classList.toggle(cls, on);
    const btn = row.querySelector('.toggle-btn[data-act="' + kind + '"]');
    if (btn) btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  function toggleAll(kind) {
    if (!current || !current.vocab.length) return;
    const rows = $$('.vocab-row', card);
    if (!rows.length) return;
    const cls = kind === 'furi' ? 'show-furi' : 'show-en';
    const allOn = rows.every(r => r.classList.contains(cls));
    rows.forEach(r => setRowFlag(r, kind, !allOn));
    announce((kind === 'furi' ? 'Furigana ' : 'English translations ') + (allOn ? 'hidden' : 'shown'));
  }
  function handleLinkClick(link, ev) {
    ev.preventDefault();
    ev.stopPropagation();
    const n = Number(link.dataset.n);
    if (!byN.has(n)) return;
    if (lastPointerType === 'mouse') {
      closePopover();
      navigate(n);
    } else {
      openPopover(link);
    }
  }

  card.addEventListener('click', ev => {
    const toggle = ev.target.closest('.toggle-btn');
    if (toggle) {
      const row = toggle.closest('.vocab-row');
      const kind = toggle.dataset.act;
      setRowFlag(row, kind, toggle.getAttribute('aria-pressed') !== 'true');
      return;
    }
    const primary = ev.target.closest('#strokeToggle');
    if (primary) {
      if (!anim) return;
      if (anim.playing) pauseStroke(); else playStroke();
      return;
    }
    if (ev.target.closest('#strokeSpeed')) { cycleSpeed(); return; }
    if (ev.target.closest('#prevBtn')) { if (current && current.n > 1) navigate(current.n - 1); return; }
    if (ev.target.closest('#nextBtn')) { if (current && current.n < entries.length) navigate(current.n + 1); return; }
    if (ev.target.closest('#studyBtn')) { toggleStudied(); return; }
    const back = ev.target.closest('.backlink-btn');
    if (back) { navigate(Number(back.dataset.n)); return; }
    const link = ev.target.closest('.kanji-link');
    if (link) handleLinkClick(link, ev);
  });

  card.addEventListener('keydown', ev => {
    const link = ev.target.closest ? ev.target.closest('.kanji-link') : null;
    if (!link) return;
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      ev.stopPropagation();
      const n = Number(link.dataset.n);
      closePopover();
      navigate(n);
    } else if (ev.key === 'Escape') {
      closePopover();
    }
  });

  /* ------------------------------------------------------------------ *
   *  Search
   * ------------------------------------------------------------------ */

  const ROMAJI = (function () {
    const d = {};
    const triples = {
      kya: 'きゃ', kyu: 'きゅ', kyo: 'きょ', gya: 'ぎゃ', gyu: 'ぎゅ', gyo: 'ぎょ',
      sha: 'しゃ', shu: 'しゅ', sho: 'しょ', shi: 'し', cha: 'ちゃ', chu: 'ちゅ', cho: 'ちょ', chi: 'ち',
      tsu: 'つ', ja: 'じゃ', ju: 'じゅ', jo: 'じょ', nya: 'にゃ', nyu: 'にゅ', nyo: 'にょ',
      hya: 'ひゃ', hyu: 'ひゅ', hyo: 'ひょ', bya: 'びゃ', byu: 'びゅ', byo: 'びょ',
      pya: 'ぴゃ', pyu: 'ぴゅ', pyo: 'ぴょ', mya: 'みゃ', myu: 'みゅ', myo: 'みょ',
      rya: 'りゃ', ryu: 'りゅ', ryo: 'りょ', fa: 'ふぁ', fi: 'ふぃ', fe: 'ふぇ', fo: 'ふぉ'
    };
    Object.keys(triples).forEach(k => { d[k] = triples[k]; });
    const pairs = {
      fu: 'ふ', ji: 'じ', zu: 'ず', di: 'ぢ', du: 'づ', wi: 'うぃ', we: 'うぇ', wo: 'を', vu: 'ゔ'
    };
    const singles = {
      a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お',
      ka: 'か', ki: 'き', ku: 'く', ke: 'け', ko: 'こ',
      sa: 'さ', shi: 'し', su: 'す', se: 'せ', so: 'そ',
      ta: 'た', chi: 'ち', tsu: 'つ', te: 'て', to: 'と',
      na: 'な', ni: 'に', nu: 'ぬ', ne: 'ね', no: 'の',
      ha: 'は', hi: 'ひ', fu: 'ふ', he: 'へ', ho: 'ほ',
      ma: 'ま', mi: 'み', mu: 'む', me: 'め', mo: 'も',
      ya: 'や', yu: 'ゆ', yo: 'よ',
      ra: 'ら', ri: 'り', ru: 'る', re: 'れ', ro: 'ろ',
      wa: 'わ', wo: 'を', n: 'ん', m: 'ん',
      ga: 'が', gi: 'ぎ', gu: 'ぐ', ge: 'げ', go: 'ご',
      za: 'ざ', ji: 'じ', zu: 'ず', ze: 'ぜ', zo: 'ぞ',
      da: 'だ', di: 'ぢ', du: 'づ', de: 'で', do: 'ど',
      ba: 'ば', bi: 'び', bu: 'ぶ', be: 'べ', bo: 'ぼ',
      pa: 'ぱ', pi: 'ぴ', pu: 'ぷ', pe: 'ぺ', po: 'ぽ'
    };
    return Object.assign(d, { all: singles });
  })();

  function romajiToHira(input) {
    const s = String(input).toLowerCase().replace(/[^a-z]/g, '');
    if (!s) return '';
    let out = '';
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      const next = s[i + 1];
      if (next && next === ch && 'aiueon'.indexOf(ch) === -1) { out += 'っ'; i += 1; continue; }
      if (ch === 'n' && next === 'n') { out += 'ん'; i += 1; continue; }
      if (ch === 'n' && (!next || ('aiueoyn'.indexOf(next) === -1))) { out += 'ん'; i += 1; continue; }
      const three = s.slice(i, i + 3);
      if (ROMAJI.all[three] || ROMAJI[three]) { out += (ROMAJI.all[three] || ROMAJI[three]); i += 3; continue; }
      const two = s.slice(i, i + 2);
      if (ROMAJI.all[two] || ROMAJI[two]) { out += (ROMAJI.all[two] || ROMAJI[two]); i += 2; continue; }
      if (ROMAJI.all[ch]) { out += ROMAJI.all[ch]; i += 1; continue; }
      return '';
    }
    return out;
  }

  const searchDocs = [];
  (function buildSearch() {
    const add = (e, kind, text, weight, vi, detail, ja, exact) => {
      const matchText = exact ? String(text) : norm(text);
      if (!matchText) return;
      searchDocs.push({ n: e.n, vi: vi, kind: kind, weight: weight, matchText: matchText, detail: detail, ja: !!ja, exact: !!exact });
    };
    for (const e of entries) {
      const primary = (e.kun[0] && e.kun[0].t) || '';
      add(e, 'Kanji', e.kanji, 120, -1, e.kanji, true);
      add(e, 'Number', String(e.n), 108, -1, '#' + e.n, false, true);
      e.kun.forEach(r => add(e, 'Reading', r.t, 90, -1, r.t + (r.s ? ' ★' : '') + (primary && r.t === primary ? ' · main reading' : ''), true));
      e.on.forEach(r => add(e, 'Reading', r.t, 88, -1, r.t + (r.s ? ' ★' : ''), true));
      e.vocab.forEach((v, vi) => {
        add(e, 'Word', v.w, 96, vi, v.w + (v.star ? ' ★' : ''), true);
        add(e, 'Word reading', v.r, 86, vi, v.w + ' — ' + v.r, true);
        add(e, 'Meaning', v.g, 66, vi, v.g, false);
        v.sentences.forEach(s => {
          const kana = s.ruby.replace(/<ruby>(.*?)<rt>(.*?)<\/rt><\/ruby>/g, '$2').replace(/<[^>]+>/g, '');
          add(e, 'Example', s.jp, 58, vi, s.jp, true);
          add(e, 'Example', kana, 50, vi, s.jp, true);
          add(e, 'Translation', s.en, 54, vi, s.en, false);
        });
      });
    }
  })();

  function runSearch(rawQuery) {
    const q = String(rawQuery).normalize('NFKC').toLowerCase().trim();
    if (!q) return { results: [], total: 0 };
    const qn = norm(q);
    const variants = new Set([qn]);
    if (/[a-z]/.test(q)) {
      // Do not pollute ordinary English searches with kana matches.
      let englishHit = false;
      for (const d of searchDocs) {
        if (!d.ja && !d.exact && d.matchText.indexOf(qn) !== -1) { englishHit = true; break; }
      }
      if (!englishHit) {
        const kana = romajiToHira(q);
        if (kana) variants.add(norm(kana));
      }
    }
    const best = new Map();
    for (const d of searchDocs) {
      let quality = -1;
      if (d.exact) {
        if (variants.has(d.matchText)) quality = 40;
      } else {
        for (const v of variants) {
          if (!v) continue;
          let qy;
          if (d.matchText === v) qy = 40;
          else if (d.matchText.indexOf(v) === 0) qy = 25;
          else if (d.matchText.indexOf(v) !== -1) qy = 0;
          else qy = -1;
          if (qy > quality) quality = qy;
        }
      }
      if (quality < 0) continue;
      const score = d.weight + quality;
      const prev = best.get(d.n);
      if (!prev || score > prev.score || (score === prev.score && d.weight > prev.doc.weight)) {
        best.set(d.n, { score: score, doc: d, vi: d.vi });
      }
    }
    const results = Array.from(best.values())
      .sort((a, b) => b.score - a.score || a.doc.n - b.doc.n || b.doc.weight - a.doc.weight)
      .map(r => ({ e: byN.get(r.doc.n), doc: r.doc, vi: r.vi }));
    return { results: results, total: results.length };
  }

  const searchWrap = document.getElementById('searchWrap');
  const searchBox = document.getElementById('searchBox');
  const searchInput = document.getElementById('searchInput');
  const searchClear = document.getElementById('searchClear');
  const searchResults = document.getElementById('searchResults');
  const searchState = { results: [], active: 0, open: false };

  function searchIsOpen() { return searchState.open; }

  function hideSearch() {
    if (!searchState.open && searchResults.hidden) return;
    searchState.open = false;
    searchResults.hidden = true;
    searchResults.innerHTML = '';
    searchInput.setAttribute('aria-expanded', 'false');
    searchInput.removeAttribute('aria-activedescendant');
  }

  function primaryReading(e) {
    if (e.kun.length) return e.kun[0].t;
    if (e.on.length) return e.on[0].t;
    return '';
  }

  function resultHtml(r, idx) {
    const e = r.e;
    const d = r.doc;
    return '<button class="search-result' + (idx === searchState.active ? ' is-active' : '') + '" type="button" role="option" id="sr-' + idx + '" data-i="' + idx + '" data-level="' + e.level + '" aria-selected="' + (idx === searchState.active ? 'true' : 'false') + '">' +
      '<span class="result-badge">' + e.level + '</span>' +
      '<span class="result-num">#' + e.n + '</span>' +
      '<span class="result-kanji" lang="ja">' + escapeHtml(e.kanji) + '</span>' +
      '<span class="result-main">' +
        '<span class="result-reading" lang="ja">' + escapeHtml(primaryReading(e)) + '</span>' +
        '<span class="result-detail"' + (d.ja ? ' lang="ja"' : '') + '><span class="result-kind">' + escapeHtml(d.kind) + '</span>' + escapeHtml(d.detail) + '</span>' +
      '</span>' +
    '</button>';
  }

  function renderSearchResults() {
    const q = searchInput.value.trim();
    const hasValue = !!searchInput.value;
    searchClear.hidden = !hasValue;
    searchBox.classList.toggle('has-value', hasValue);
    if (!q) {
      searchState.results = [];
      searchState.open = false;
      searchResults.hidden = true;
      searchResults.innerHTML = '';
      searchInput.setAttribute('aria-expanded', 'false');
      searchInput.removeAttribute('aria-activedescendant');
      return;
    }
    const res = runSearch(q);
    searchState.results = res.results.slice(0, 50);
    searchState.active = 0;
    searchState.open = true;
    if (!res.total) {
      searchResults.innerHTML = '<div class="search-empty">No matches for “' + escapeHtml(q) + '”.<br>Try a kanji, kana, romaji reading or an English word.</div>';
    } else {
      searchResults.innerHTML = searchState.results.map((r, i) => resultHtml(r, i)).join('') +
        '<div class="search-summary">' + (res.total > 50 ? 'Showing 50 of ' + res.total + ' matches' : res.total + (res.total === 1 ? ' match' : ' matches')) + ' · use ↑ ↓ and Enter</div>';
    }
    searchResults.hidden = false;
    searchResults.scrollTop = 0;
    searchInput.setAttribute('aria-expanded', 'true');
    if (res.total) searchInput.setAttribute('aria-activedescendant', 'sr-0');
    else searchInput.removeAttribute('aria-activedescendant');
  }

  function setSearchActive(index) {
    const items = $$('.search-result', searchResults);
    if (!items.length) return;
    const len = items.length;
    searchState.active = ((index % len) + len) % len;
    items.forEach((el, i) => {
      const on = i === searchState.active;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    searchInput.setAttribute('aria-activedescendant', 'sr-' + searchState.active);
    const activeEl = items[searchState.active];
    const ar = activeEl.getBoundingClientRect();
    const rr = searchResults.getBoundingClientRect();
    if (ar.top < rr.top + 6) searchResults.scrollTop -= (rr.top + 6 - ar.top);
    else if (ar.bottom > rr.bottom - 6) searchResults.scrollTop += (ar.bottom - rr.bottom + 6);
  }

  function chooseResult(index) {
    const r = searchState.results[index];
    if (!r) return;
    hideSearch();
    searchInput.blur();
    navigate(r.e.n, { vi: r.vi });
  }

  function openSearch() {
    closePopover();
    searchInput.focus();
    searchInput.select();
    if (searchInput.value.trim()) renderSearchResults();
  }

  searchInput.addEventListener('input', renderSearchResults);
  searchInput.addEventListener('focus', () => {
    if (searchInput.value.trim()) renderSearchResults();
  });
  searchInput.addEventListener('keydown', ev => {
    if (ev.key === 'ArrowDown') {
      if (!searchState.open) return;
      ev.preventDefault();
      if (searchState.results.length) setSearchActive(searchState.active + 1);
    } else if (ev.key === 'ArrowUp') {
      if (!searchState.open) return;
      ev.preventDefault();
      if (searchState.results.length) setSearchActive(searchState.active - 1);
    } else if (ev.key === 'Enter') {
      if (searchState.open && searchState.results.length) {
        ev.preventDefault();
        chooseResult(searchState.active);
      }
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      hideSearch();
      searchInput.blur();
    }
  });
  searchResults.addEventListener('click', ev => {
    const btn = ev.target.closest('.search-result');
    if (btn) chooseResult(Number(btn.dataset.i));
  });
  searchClear.addEventListener('click', () => {
    searchInput.value = '';
    renderSearchResults();
    searchInput.focus();
  });

  /* ------------------------------------------------------------------ *
   *  Global keyboard shortcuts
   * ------------------------------------------------------------------ */

  document.addEventListener('keydown', ev => {
    const t = ev.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if (ev.key === 'Escape') {
      if (!pop.hidden) { closePopover(); ev.preventDefault(); return; }
      if (isDrawerOpen()) { closeDrawer(true); ev.preventDefault(); return; }
      if (searchIsOpen()) { hideSearch(); ev.preventDefault(); return; }
      return;
    }
    if ((ev.key === '/' || ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k')) && !typing) {
      ev.preventDefault();
      openSearch();
      return;
    }
    if (typing) return;
    if (!pop.hidden) return;
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (ev.key === 'ArrowLeft') {
      if (current && current.n > 1) { ev.preventDefault(); navigate(current.n - 1); }
    } else if (ev.key === 'ArrowRight') {
      if (current && current.n < entries.length) { ev.preventDefault(); navigate(current.n + 1); }
    } else if (ev.key === 'h' || ev.key === 'H') {
      toggleAll('furi');
    } else if (ev.key === 'e' || ev.key === 'E') {
      toggleAll('en');
    } else if (ev.key === 'r' || ev.key === 'R') {
      if (anim) replayStroke();
    }
  });

  /* ------------------------------------------------------------------ *
   *  Boot
   * ------------------------------------------------------------------ */

  (function boot() {
    const fromHash = parseHash();
    const start = fromHash || (last && byN.has(last) ? last : 1);
    if (!fromHash) {
      try { window.history.replaceState(null, '', hashFor(start)); } catch (err) { /* ignore */ }
    }
    updateProgress();
    renderEntry(start);
  })();
})();
