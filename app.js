/* =========================================================
   朝夕 · 每日习惯 / 备忘 / 待办
   纯前端、离线可用，数据保存在本机 localStorage
   ========================================================= */
(function () {
  'use strict';

  const STORAGE_KEY = 'zhaoxi.data.v1';
  const APP_VERSION = '1.1.0';
  const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const RING_LEN = 2 * Math.PI * 50;
  const nativeBridge = window.ZhaoxiAndroid || null;

  /* 图片：压缩后以 dataURL 存进 state，随 localStorage / 备份一起保存 */
  const IMAGE_LIMIT_PER_ITEM = 4;
  const IMAGE_FULL_EDGE = 1440;
  const IMAGE_FULL_MAX_CHARS = 220000;
  const IMAGE_THUMB_EDGE = 320;
  const IMAGE_THUMB_MAX_CHARS = 32000;
  const IMAGE_FILE_MAX_BYTES = 30 * 1024 * 1024;
  const STATE_SOFT_LIMIT = 3600000;
  const BACKUP_MAX_BYTES = 64 * 1024 * 1024;

  const EMOJIS = [
    ['🌅', '早起'], ['💧', '喝水'], ['📖', '阅读'], ['🏃', '运动'],
    ['🧘', '冥想'], ['🥗', '饮食'], ['💪', '健身'], ['✍️', '写作'],
    ['🌙', '早睡'], ['🎹', '练琴'], ['🪥', '护理'], ['🧹', '整理']
  ];

  const ICONS = {
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6.5 7l.9 12a2 2 0 0 0 2 1.9h5.2a2 2 0 0 0 2-1.9l.9-12M9.2 7V5.2a2 2 0 0 1 2-2h1.6a2 2 0 0 1 2 2V7"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.3 4.3L19 7"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m0 0l4-4m-4 4l-4-4M5 18.5h14"/></svg>',
    upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V5m0 0L8 9m4-4l4 4M5 18.5h14"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 19.5h3.6L18.9 8.7a2 2 0 0 0 0-2.8l-.8-.8a2 2 0 0 0-2.8 0L4.5 15.9v3.6z"/><path d="M13.8 6.9l3.3 3.3"/></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="3.2"/><circle cx="8.8" cy="9.8" r="1.5"/><path d="M4.8 16.8l4.2-4.1 3.1 2.9 2.7-2.6 4.4 4.2"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 5.5L16 12l-6.5 6.5"/></svg>'
  };

  /* ---------- DOM ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.prototype.slice.call(root.querySelectorAll(sel));

  const app = $('#app');
  const views = $('#views');
  const greetEl = $('#greet');
  const dateLine = $('#dateLine');
  const heroStats = $('#heroStats');
  const ringFg = $('#ringFg');
  const ringLabel = $('#ringLabel');
  const progressMsg = $('#progressMsg');
  const habitList = $('#habitList');
  const habitEmpty = $('#habitEmpty');
  const habitCount = $('#habitCount');
  const memoList = $('#memoList');
  const memoEmpty = $('#memoEmpty');
  const memoCount = $('#memoCount');
  const todoList = $('#todoList');
  const todoEmpty = $('#todoEmpty');
  const todoCount = $('#todoCount');
  const todoForm = $('#todoForm');
  const todoInput = $('#todoInput');
  const todoFilters = $('#todoFilters');
  const fab = $('#fab');
  const menuBtn = $('#menuBtn');
  const toastRoot = $('#toastRoot');
  const sheetRoot = $('#sheetRoot');
  const sheet = $('#sheet');
  const sheetBody = $('#sheetBody');
  const sheetBackdrop = $('#sheetBackdrop');
  const lightbox = $('#lightbox');
  const lightboxImg = $('#lightboxImg');
  const lightboxCount = $('#lightboxCount');
  const lightboxPrev = $('#lightboxPrev');
  const lightboxNext = $('#lightboxNext');
  const lightboxClose = $('#lightboxClose');

  /* ---------- 状态 ---------- */
  let state = loadState();
  let activeView = 'habits';
  let todoFilter = 'all';
  let lastDateKey = dateKey();
  let flashId = null;
  let sheetOpen = false;
  let toastTimer = null;
  let dataEpoch = 0;
  let lastFocused = null;
  let lightboxImages = [];
  let lightboxIndex = 0;

  const revealedMemos = new Set();
  const expandedMemos = new Set();

  /* ---------- 工具 ---------- */
  function pad(n) { return String(n).padStart(2, '0'); }

  function dateKey(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function escapeHTML(str) {
    return String(str).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function buzz(ms) {
    if (navigator.vibrate) {
      try { navigator.vibrate(ms || 10); } catch (e) { /* ignore */ }
    }
  }

  /* ---------- 存储 ---------- */
  function nativeStateText() {
    if (nativeBridge && typeof nativeBridge.loadState === 'function') {
      try {
        const value = nativeBridge.loadState();
        if (value) return String(value);
      } catch (e) { /* ignore */ }
    }
    return '';
  }

  function loadState() {
    let text = nativeStateText();
    if (!text) {
      try { text = localStorage.getItem(STORAGE_KEY) || ''; } catch (e) { text = ''; }
    }
    let raw = null;
    try { raw = JSON.parse(text || 'null'); } catch (e) { raw = null; }
    return normalizeState(raw);
  }

  function normalizeState(raw) {
    const empty = { v: 2, habits: [], memos: [], todos: [] };
    if (!raw || typeof raw !== 'object') return empty;

    const out = { v: 2, habits: [], memos: [], todos: [] };
    const usedIds = new Set();

    function normalizeId(value) {
      let base = String(value == null ? '' : value).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
      if (!base) base = uid();
      let candidate = base;
      let n = 2;
      while (usedIds.has(candidate)) {
        candidate = base.slice(0, 36) + '-' + n;
        n += 1;
      }
      usedIds.add(candidate);
      return candidate;
    }

    function normalizeImages(list) {
      if (!Array.isArray(list)) return [];
      const images = [];
      for (let i = 0; i < list.length; i++) {
        if (images.length >= IMAGE_LIMIT_PER_ITEM) break;
        const item = list[i];
        if (!item) continue;
        const src = typeof item === 'string' ? item : (typeof item.src === 'string' ? item.src : '');
        if (src.indexOf('data:image/') !== 0) continue;
        if (src.length > IMAGE_FULL_MAX_CHARS * 4) continue;
        let thumb = item && typeof item.thumb === 'string' ? item.thumb : '';
        if (thumb.indexOf('data:image/') !== 0 || thumb.length > IMAGE_THUMB_MAX_CHARS * 4) thumb = '';
        images.push({
          id: normalizeId(item && item.id),
          src: src,
          thumb: thumb || src,
          w: Number(item && item.w) || 0,
          h: Number(item && item.h) || 0
        });
      }
      return images;
    }

    if (Array.isArray(raw.habits)) {
      out.habits = raw.habits.filter(function (h) { return h && h.name; }).map(function (h) {
        return {
          id: normalizeId(h.id),
          name: String(h.name).slice(0, 40),
          emoji: typeof h.emoji === 'string' && h.emoji ? h.emoji : '🌿',
          createdAt: Number(h.createdAt) || Date.now(),
          history: (h.history && typeof h.history === 'object') ? h.history : {}
        };
      });
    }

    if (Array.isArray(raw.memos)) {
      out.memos = raw.memos.filter(function (m) {
        return m && (m.title || m.body || (Array.isArray(m.images) && m.images.length));
      }).map(function (m) {
        const created = Number(m.createdAt) || Date.now();
        return {
          id: normalizeId(m.id),
          title: String(m.title || '未命名记录').slice(0, 60),
          body: String(m.body || '').slice(0, 5000),
          secret: !!m.secret,
          createdAt: created,
          updatedAt: Number(m.updatedAt) || created,
          images: normalizeImages(m.images)
        };
      });
    }

    if (Array.isArray(raw.todos)) {
      out.todos = raw.todos.filter(function (t) { return t && t.text; }).map(function (t) {
        return {
          id: normalizeId(t.id),
          text: String(t.text).slice(0, 200),
          done: !!t.done,
          createdAt: Number(t.createdAt) || Date.now(),
          doneAt: t.done ? (Number(t.doneAt) || Date.now()) : null,
          images: normalizeImages(t.images)
        };
      });
    }

    return out;
  }

  function persistState(raw) {
    let localOk = true;
    try {
      localStorage.setItem(STORAGE_KEY, raw);
    } catch (e) {
      localOk = false;
    }
    let nativeOk = false;
    if (nativeBridge && typeof nativeBridge.saveState === 'function') {
      try {
        nativeBridge.saveState(String(raw));
        nativeOk = true;
      } catch (e) { /* ignore */ }
    }
    if (!localOk && !nativeOk) {
      toast('保存失败：本机存储空间可能已满，请删除一些图片或先导出备份');
    }
    return localOk || nativeOk;
  }

  function saveState() {
    return persistState(JSON.stringify(state));
  }

  function stateChars() {
    try { return JSON.stringify(state).length; } catch (e) { return 0; }
  }

  /* ---------- 图片：选择、压缩、预览 ---------- */
  function sourceSize(source) {
    return {
      w: source.naturalWidth || source.width || 0,
      h: source.naturalHeight || source.height || 0
    };
  }

  function loadImageSource(file) {
    return new Promise(function (resolve, reject) {
      let settled = false;
      function ok(source) {
        if (settled) return;
        settled = true;
        resolve(source);
      }
      function fail() {
        if (settled) return;
        settled = true;
        reject(new Error('decode-failed'));
      }
      function viaImage() {
        if (settled) return;
        let url;
        try { url = URL.createObjectURL(file); } catch (e) { fail(); return; }
        const img = new Image();
        img.onload = function () {
          URL.revokeObjectURL(url);
          ok(img);
        };
        img.onerror = function () {
          URL.revokeObjectURL(url);
          fail();
        };
        img.src = url;
      }
      if (window.createImageBitmap) {
        try {
          createImageBitmap(file, { imageOrientation: 'from-image' }).then(ok, viaImage);
          return;
        } catch (e) { /* 落到 <img> 解码 */ }
      }
      viaImage();
    });
  }

  function scaledSize(w, h, maxEdge) {
    const edge = Math.max(w, h);
    if (edge <= maxEdge) return { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
    const scale = maxEdge / edge;
    return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
  }

  function canvasFromSource(source, w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, w);
    canvas.height = Math.max(1, h);
    const ctx = canvas.getContext('2d');
    // JPEG 不支持透明，先铺白底，避免透明 PNG 变黑
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (ctx.imageSmoothingEnabled !== undefined) ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  function encodeJpeg(canvas, maxChars) {
    const qualities = [0.82, 0.72, 0.62, 0.52, 0.42, 0.34];
    let data = '';
    for (let i = 0; i < qualities.length; i++) {
      try { data = canvas.toDataURL('image/jpeg', qualities[i]); } catch (e) { data = ''; }
      if (data && data.length <= maxChars) return data;
    }
    return data;
  }

  function compressImage(source, maxEdge, maxChars) {
    const size = sourceSize(source);
    let target = scaledSize(size.w, size.h, maxEdge);
    let canvas = canvasFromSource(source, target.w, target.h);
    let data = encodeJpeg(canvas, maxChars);
    let guard = 0;
    while (data && data.length > maxChars * 1.6 && Math.max(target.w, target.h) > 480 && guard < 4) {
      const nextEdge = Math.round(Math.max(target.w, target.h) * 0.78);
      target = scaledSize(target.w, target.h, nextEdge);
      canvas = canvasFromSource(source, target.w, target.h);
      data = encodeJpeg(canvas, maxChars);
      guard += 1;
    }
    return { src: data, w: target.w, h: target.h };
  }

  function processImageFile(file) {
    return loadImageSource(file).then(function (source) {
      const size = sourceSize(source);
      if (!size.w || !size.h) {
        if (source.close) source.close();
        throw new Error('empty-image');
      }
      const full = compressImage(source, IMAGE_FULL_EDGE, IMAGE_FULL_MAX_CHARS);
      const thumb = compressImage(source, IMAGE_THUMB_EDGE, IMAGE_THUMB_MAX_CHARS);
      if (source.close) source.close();
      if (!full.src) throw new Error('encode-failed');
      return {
        id: uid(),
        src: full.src,
        thumb: thumb.src || full.src,
        w: full.w,
        h: full.h
      };
    });
  }

  function imageFieldHTML() {
    return `<div class="field">
      <span class="field-label">图片<span class="field-hint" id="imgHint"></span></span>
      <div class="img-grid" id="imgGrid"></div>
      <input class="sr-only" id="imgInput" type="file" accept="image/*" multiple>
    </div>`;
  }

  function mountImageField(root, initialImages, options) {
    const opts = options || {};
    const grid = root.querySelector('#imgGrid');
    const input = root.querySelector('#imgInput');
    const hint = root.querySelector('#imgHint');
    let list = (initialImages || []).slice(0, IMAGE_LIMIT_PER_ITEM);
    let busy = false;

    function listChars() {
      let total = 0;
      list.forEach(function (img) {
        total += (img.src || '').length + (img.thumb || '').length;
      });
      return total;
    }

    function baseChars() {
      const existing = typeof opts.existingChars === 'number' ? opts.existingChars : 0;
      return Math.max(0, stateChars() - existing);
    }

    function render() {
      const items = list.map(function (img, i) {
        return `<div class="img-slot">
          <img src="${escapeHTML(img.thumb || img.src)}" alt="已选图片 ${i + 1}">
          <button class="img-slot-del" type="button" data-img-del="${i}" aria-label="移除第 ${i + 1} 张图片">${ICONS.close}</button>
        </div>`;
      }).join('');
      const add = list.length < IMAGE_LIMIT_PER_ITEM
        ? `<button class="img-add" type="button" data-img-add aria-label="添加图片">${ICONS.image}<span>添加图片</span></button>`
        : '';
      grid.innerHTML = items + add;
      grid.classList.toggle('is-empty', list.length === 0);
      hint.textContent = `可选，最多 ${IMAGE_LIMIT_PER_ITEM} 张，当前 ${list.length} 张；图片会压缩后保存在本机`;
    }

    grid.addEventListener('click', function (e) {
      const del = e.target.closest('[data-img-del]');
      if (del) {
        const index = Number(del.getAttribute('data-img-del'));
        if (index >= 0 && index < list.length) {
          list.splice(index, 1);
          render();
          buzz(6);
        }
        return;
      }
      if (e.target.closest('[data-img-add]')) {
        if (busy) return;
        input.click();
      }
    });

    input.addEventListener('change', function () {
      const files = Array.prototype.slice.call(input.files || []);
      input.value = '';
      if (!files.length || busy) return;
      const room = IMAGE_LIMIT_PER_ITEM - list.length;
      if (room <= 0) {
        toast('每个事项最多 ' + IMAGE_LIMIT_PER_ITEM + ' 张图片');
        return;
      }
      if (files.length > room) {
        toast('每个事项最多 ' + IMAGE_LIMIT_PER_ITEM + ' 张图片，已忽略多余的 ' + (files.length - room) + ' 张');
      }
      addFiles(files.slice(0, room));
    });

    function addFiles(files) {
      busy = true;
      const base = baseChars();
      hint.textContent = '正在压缩图片…';
      grid.classList.add('is-busy');
      let failed = 0;
      let skipped = 0;
      let added = 0;
      let chain = Promise.resolve();

      files.forEach(function (file) {
        chain = chain.then(function () {
          if (file.size > IMAGE_FILE_MAX_BYTES) {
            failed += 1;
            return null;
          }
          return processImageFile(file).then(function (img) {
            const extra = (img.src || '').length + (img.thumb || '').length;
            if (base + listChars() + extra > STATE_SOFT_LIMIT) {
              skipped += 1;
              return;
            }
            list.push(img);
            added += 1;
            render();
          }).catch(function () {
            failed += 1;
          });
        });
      });

      chain.then(function () {
        busy = false;
        grid.classList.remove('is-busy');
        render();
        if (added) buzz(8);
        if (failed) toast(failed + ' 张图片无法读取，请换一张试试');
        if (skipped) toast('存储空间接近上限，' + skipped + ' 张图片未添加；可先导出备份并删除旧图片');
      });
    }

    render();
    return {
      getImages: function () { return list.slice(); }
    };
  }

  /* ---------- 图片：全屏查看 ---------- */
  function openLightbox(images, index) {
    if (!images || !images.length || !lightbox) return;
    lightboxImages = images.slice();
    lightboxIndex = Math.max(0, Math.min(index || 0, lightboxImages.length - 1));
    lightbox.hidden = false;
    document.body.classList.add('lightbox-open');
    void lightbox.offsetHeight;
    lightbox.classList.add('is-open');
    renderLightbox();
    if (lightboxClose) {
      try { lightboxClose.focus(); } catch (e) { /* ignore */ }
    }
  }

  function renderLightbox() {
    const img = lightboxImages[lightboxIndex];
    if (!img || !lightboxImg) return;
    lightboxImg.src = img.src || img.thumb;
    lightboxImg.alt = '图片 ' + (lightboxIndex + 1);
    const many = lightboxImages.length > 1;
    if (lightboxPrev) lightboxPrev.hidden = !many;
    if (lightboxNext) lightboxNext.hidden = !many;
    if (lightboxCount) {
      lightboxCount.hidden = !many;
      lightboxCount.textContent = many ? (lightboxIndex + 1) + ' / ' + lightboxImages.length : '';
    }
  }

  function stepLightbox(delta) {
    if (!lightboxImages.length) return;
    lightboxIndex = (lightboxIndex + delta + lightboxImages.length) % lightboxImages.length;
    renderLightbox();
  }

  function closeLightbox() {
    if (!lightbox || lightbox.hidden) return;
    lightbox.classList.remove('is-open');
    document.body.classList.remove('lightbox-open');
    setTimeout(function () {
      if (!lightbox.classList.contains('is-open')) {
        lightbox.hidden = true;
        if (lightboxImg) lightboxImg.removeAttribute('src');
      }
    }, 240);
  }

  function viewImage(trigger) {
    const row = trigger.closest('[data-id]');
    if (!row) return;
    const id = row.getAttribute('data-id');
    const kindNode = trigger.closest('[data-kind]');
    const kind = kindNode ? kindNode.getAttribute('data-kind') : '';
    const index = Number(trigger.getAttribute('data-idx')) || 0;
    let item = null;
    if (kind === 'todo') {
      item = state.todos.find(function (t) { return t.id === id; });
    } else {
      item = state.memos.find(function (m) { return m.id === id; });
      if (item && item.secret && !revealedMemos.has(item.id)) return;
    }
    if (!item || !item.images || !item.images.length) return;
    openLightbox(item.images, index);
  }

  /* ---------- 习惯统计 ---------- */
  function checkCount(habit) {
    return Object.keys(habit.history).filter(function (k) { return habit.history[k]; }).length;
  }

  function streakOf(habit) {
    const d = new Date();
    if (!habit.history[dateKey(d)]) d.setDate(d.getDate() - 1);
    let n = 0;
    while (habit.history[dateKey(d)]) {
      n += 1;
      d.setDate(d.getDate() - 1);
    }
    return n;
  }

  function habitMeta(habit) {
    const today = dateKey();
    const streak = streakOf(habit);
    const total = checkCount(habit);
    const streakText = streak > 0 ? `连续 ${streak} 天` : '';
    if (habit.history[today]) {
      return '今日已完成' + (streakText ? ' · ' + streakText : '') + ' · 累计 ' + total + ' 次';
    }
    return (streakText ? streakText + ' · ' : '') + '累计 ' + total + ' 次';
  }

  /* ---------- 时间与问候 ---------- */
  function clockTick() {
    const now = new Date();
    const h = now.getHours();
    const phase = h < 5 ? 'night' : h < 9 ? 'morning' : h < 17 ? 'day' : h < 20 ? 'evening' : 'night';
    if (document.body.dataset.phase !== phase) document.body.dataset.phase = phase;

    greetEl.textContent = h < 5 ? '夜深了' : h < 9 ? '早上好' : h < 11 ? '上午好'
      : h < 13 ? '中午好' : h < 18 ? '下午好' : h < 23 ? '晚上好' : '夜深了';
    dateLine.textContent = `${now.getMonth() + 1}月${now.getDate()}日 · ${WEEK[now.getDay()]}`;

    const key = dateKey(now);
    if (key !== lastDateKey) {
      lastDateKey = key;
      renderAll();
    }
  }

  /* ---------- 渲染：总览 ---------- */
  function renderHeroStats() {
    const key = dateKey();
    const done = state.habits.filter(function (h) { return h.history[key]; }).length;
    const active = state.todos.filter(function (t) { return !t.done; }).length;
    heroStats.textContent = `今日打卡 ${done}/${state.habits.length} · 待办 ${active} 项`;
  }

  function renderAll() {
    renderHabits();
    renderMemos();
    renderTodos();
    renderHeroStats();
  }

  /* ---------- 渲染：习惯 ---------- */
  function updateHabitProgress() {
    const key = dateKey();
    const total = state.habits.length;
    const done = state.habits.filter(function (h) { return h.history[key]; }).length;
    const ratio = total ? done / total : 0;

    ringFg.style.strokeDashoffset = String(RING_LEN * (1 - ratio));
    ringFg.style.opacity = ratio > 0 ? '1' : '0';
    ringLabel.textContent = `${done}/${total}`;

    let msg;
    if (!total) msg = '还没有习惯，添加一个开始吧';
    else if (ratio === 1) msg = '全部完成，今天也很棒 ✨';
    else if (done === 0) msg = '新的一天，从第一个勾开始';
    else msg = `再完成 ${total - done} 个就满勤啦`;

    progressMsg.textContent = msg;
  }

  function renderHabits() {
    const key = dateKey();
    const total = state.habits.length;

    updateHabitProgress();
    habitCount.textContent = total ? `${total} 个习惯` : '';

    habitEmpty.hidden = total !== 0;
    habitList.hidden = total === 0;

    if (!total) {
      habitEmpty.innerHTML =
        '<div class="empty-art">🌱</div>' +
        '<p class="empty-title">从第一个习惯开始</p>' +
        '<p class="empty-desc">早起、喝水、读几页书——挑一件每天想做的小事，每天打一个勾。</p>' +
        '<button class="empty-btn" type="button" data-act="add-habit">添加第一个习惯</button>';
      return;
    }

    habitList.innerHTML = state.habits.map(function (h) {
      const checked = !!h.history[key];
      return `<li class="habit-item${checked ? ' done' : ''}" data-id="${escapeHTML(h.id)}">
        <button class="check habit-check" type="button" data-act="toggle-habit"
          aria-pressed="${checked}" aria-label="${checked ? '取消完成' : '完成'}${escapeHTML(h.name)}">
          ${ICONS.check}
        </button>
        <span class="habit-emoji" aria-hidden="true">${escapeHTML(h.emoji)}</span>
        <div class="habit-body">
          <p class="habit-name">${escapeHTML(h.name)}</p>
          <p class="habit-meta">${habitMeta(h)}</p>
        </div>
        <button class="row-edit" type="button" data-act="edit-habit" aria-label="编辑习惯 ${escapeHTML(h.name)}">
          ${ICONS.edit}
        </button>
        <button class="row-del" type="button" data-act="del-habit" aria-label="删除习惯 ${escapeHTML(h.name)}">
          ${ICONS.trash}
        </button>
      </li>`;
    }).join('');

    if (flashId) {
      const el = habitList.querySelector(`[data-id="${flashId}"]`);
      if (el) el.classList.add('is-new');
      flashId = null;
    }
  }

  function toggleHabit(id, btn) {
    const habit = state.habits.find(function (h) { return h.id === id; });
    if (!habit) return;

    const key = dateKey();
    const nowDone = !habit.history[key];
    if (nowDone) habit.history[key] = true;
    else delete habit.history[key];
    saveState();

    const item = btn.closest('.habit-item');
    if (item) {
      item.classList.toggle('done', nowDone);
      const meta = item.querySelector('.habit-meta');
      if (meta) meta.textContent = habitMeta(habit);
    }
    btn.setAttribute('aria-pressed', String(nowDone));
    btn.setAttribute('aria-label', `${nowDone ? '取消完成' : '完成'}${habit.name}`);

    updateHabitProgress();
    renderHeroStats();
    if (nowDone) buzz(12);
  }

  function deleteHabit(id) {
    const index = state.habits.findIndex(function (h) { return h.id === id; });
    if (index < 0) return;
    const removed = state.habits.splice(index, 1)[0];
    saveState();
    renderHabits();
    renderHeroStats();
    const epoch = dataEpoch;
    toast(`已删除习惯「${removed.name}」`, '撤销', function () {
      if (epoch !== dataEpoch) return;
      state.habits.splice(Math.min(index, state.habits.length), 0, removed);
      saveState();
      renderHabits();
      renderHeroStats();
    });
  }

  /* ---------- 渲染：备忘 ---------- */
  function formatMemoDate(ts) {
    const d = new Date(ts);
    const now = new Date();
    const startOf = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
    const days = Math.round((startOf(now) - startOf(d)) / 86400000);
    if (days <= 0) return `今天 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    if (days === 1) return '昨天';
    if (days < 7) return `${days} 天前`;
    if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}/${d.getDate()}`;
    return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
  }

  function thumbRowHTML(item, kind, masked) {
    if (!item.images || !item.images.length) return '';
    const buttons = item.images.map(function (img, i) {
      return `<button class="thumb${masked ? ' is-masked' : ''}" type="button" data-act="view-image" data-idx="${i}"
        aria-label="${masked ? '内容已隐藏' : '查看第 ' + (i + 1) + ' 张图片'}">
        <img src="${escapeHTML(img.thumb || img.src)}" alt="" loading="lazy" decoding="async">
      </button>`;
    }).join('');
    return `<div class="thumb-row" data-kind="${kind}"${masked ? ' aria-hidden="true"' : ''}>${buttons}</div>`;
  }

  function renderMemos() {
    const memos = state.memos.slice().sort(function (a, b) { return b.createdAt - a.createdAt; });

    memoCount.textContent = memos.length ? `${memos.length} 条` : '';
    memoEmpty.hidden = memos.length !== 0;
    memoList.hidden = memos.length === 0;

    if (!memos.length) {
      memoEmpty.innerHTML =
        '<div class="empty-art">🔐</div>' +
        '<p class="empty-title">重要的事，记在这里</p>' +
        '<p class="empty-desc">支付密码、登录账号、证件信息……收进朝夕，随时可查，也能一键复制。密码改了也可以随时回来编辑。</p>' +
        '<button class="empty-btn" type="button" data-act="add-memo">添加第一条备忘</button>';
      return;
    }

    memoList.innerHTML = memos.map(function (m) {
      const masked = m.secret && !revealedMemos.has(m.id);
      const expanded = expandedMemos.has(m.id);
      const bodyHTML = m.body
        ? `<p class="memo-body${masked ? ' is-masked' : ''}${expanded ? ' is-expanded' : ''}">${escapeHTML(m.body)}</p>`
        : '';
      return `<article class="memo-card${m.secret ? ' is-secret' : ''}" data-id="${escapeHTML(m.id)}">
        <div class="memo-top">
          <h4 class="memo-title">${escapeHTML(m.title)}${m.secret ? '<span class="lock" aria-label="已隐藏">🔒</span>' : ''}</h4>
          <time class="memo-date">${formatMemoDate(m.updatedAt || m.createdAt)}</time>
        </div>
        ${bodyHTML}
        ${thumbRowHTML(m, 'memo', masked)}
        <div class="memo-foot">
          <button class="chip" type="button" data-act="edit-memo">编辑</button>
          <button class="chip" type="button" data-act="copy-memo">复制</button>
          ${m.secret ? `<button class="chip" type="button" data-act="reveal-memo">${masked ? '显示' : '隐藏'}</button>` : ''}
          <button class="chip memo-more" type="button" data-act="expand-memo" ${expanded ? '' : 'hidden'}>${expanded ? '收起' : '展开'}</button>
          <button class="icon-del" type="button" data-act="del-memo" aria-label="删除备忘 ${escapeHTML(m.title)}">
            ${ICONS.trash}
          </button>
        </div>
      </article>`;
    }).join('');

    if (flashId) {
      const el = memoList.querySelector(`[data-id="${flashId}"]`);
      if (el) el.classList.add('is-new');
      flashId = null;
    }

    measureMemoOverflow();
  }

  function measureMemoOverflow() {
    $$('.memo-card', memoList).forEach(function (card) {
      const body = card.querySelector('.memo-body');
      const more = card.querySelector('.memo-more');
      if (!body || !more) return;
      if (body.classList.contains('is-expanded')) {
        more.hidden = false;
        return;
      }
      more.hidden = body.scrollHeight <= body.clientHeight + 2;
    });
  }

  function deleteMemo(id) {
    const index = state.memos.findIndex(function (m) { return m.id === id; });
    if (index < 0) return;
    const removed = state.memos.splice(index, 1)[0];
    revealedMemos.delete(id);
    expandedMemos.delete(id);
    saveState();
    renderMemos();
    const epoch = dataEpoch;
    toast(`已删除备忘「${removed.title}」`, '撤销', function () {
      if (epoch !== dataEpoch) return;
      state.memos.splice(Math.min(index, state.memos.length), 0, removed);
      saveState();
      renderMemos();
    });
  }

  function copyMemo(id) {
    const memo = state.memos.find(function (m) { return m.id === id; });
    if (!memo) return;
    copyText(memo.body || memo.title).then(function (ok) {
      toast(ok ? '已复制到剪贴板' : '复制失败，请长按内容手动复制');
    });
  }

  function copyText(text) {
    if (nativeBridge && typeof nativeBridge.copyText === 'function') {
      nativeBridge.copyText(String(text));
      return Promise.resolve(true);
    }
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; })
        .catch(function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  function revealMemo(id) {
    if (revealedMemos.has(id)) revealedMemos.delete(id);
    else revealedMemos.add(id);
    renderMemos();
  }

  function expandMemo(btn) {
    const card = btn.closest('.memo-card');
    const body = card.querySelector('.memo-body');
    const expand = !body.classList.contains('is-expanded');
    body.classList.toggle('is-expanded', expand);
    btn.textContent = expand ? '收起' : '展开';
    if (expand) {
      expandedMemos.add(card.dataset.id);
      btn.hidden = false;
    } else {
      expandedMemos.delete(card.dataset.id);
      measureMemoOverflow();
    }
  }

  /* ---------- 渲染：待办 ---------- */
  function renderTodos() {
    const all = state.todos;
    const activeTotal = all.filter(function (t) { return !t.done; }).length;

    todoCount.textContent = !all.length ? '' : (activeTotal ? `${activeTotal} 项未完成` : '已全部完成');

    let list = all.slice();
    if (todoFilter === 'active') list = list.filter(function (t) { return !t.done; });
    if (todoFilter === 'done') list = list.filter(function (t) { return t.done; });

    list.sort(function (a, b) {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (a.done) return (b.doneAt || 0) - (a.doneAt || 0);
      return a.createdAt - b.createdAt;
    });

    todoList.innerHTML = list.map(function (t) {
      return `<li class="todo-item${t.done ? ' done' : ''}" data-id="${escapeHTML(t.id)}">
        <button class="check todo-check" type="button" data-act="toggle-todo"
          aria-pressed="${t.done}" aria-label="${t.done ? '标记为未完成' : '完成'}${escapeHTML(t.text)}">
          ${ICONS.check}
        </button>
        <div class="todo-main">
          <span class="todo-text">${escapeHTML(t.text)}</span>
          ${thumbRowHTML(t, 'todo', false)}
        </div>
        <button class="row-edit" type="button" data-act="edit-todo" aria-label="编辑待办 ${escapeHTML(t.text)}">
          ${ICONS.edit}
        </button>
        <button class="row-del" type="button" data-act="del-todo" aria-label="删除待办 ${escapeHTML(t.text)}">
          ${ICONS.trash}
        </button>
      </li>`;
    }).join('');

    if (flashId) {
      const el = todoList.querySelector(`[data-id="${flashId}"]`);
      if (el) el.classList.add('is-new');
      flashId = null;
    }

    todoEmpty.hidden = list.length !== 0;
    todoList.hidden = list.length === 0;

    if (!list.length) {
      if (!all.length) {
        todoEmpty.innerHTML =
          '<div class="empty-art">📝</div>' +
          '<p class="empty-title">待办空空如也</p>' +
          '<p class="empty-desc">把要做的事写下来，一件一件划掉，心里会轻一点。</p>' +
          '<button class="empty-btn" type="button" data-act="focus-todo">写下第一件事</button>';
      } else if (todoFilter === 'active') {
        todoEmpty.innerHTML =
          '<div class="empty-art">✨</div>' +
          '<p class="empty-title">全部做完了</p>' +
          '<p class="empty-desc">没有未完成的事项，去晒晒太阳吧。</p>';
      } else {
        todoEmpty.innerHTML =
          '<div class="empty-art">🕊️</div>' +
          '<p class="empty-title">还没有完成的事项</p>' +
          '<p class="empty-desc">完成后的待办会出现在这里。</p>';
      }
    }
  }

  function toggleTodo(id) {
    const todo = state.todos.find(function (t) { return t.id === id; });
    if (!todo) return;
    todo.done = !todo.done;
    todo.doneAt = todo.done ? Date.now() : null;
    saveState();
    renderTodos();
    renderHeroStats();
    if (todo.done) buzz(12);
  }

  function deleteTodo(id) {
    const index = state.todos.findIndex(function (t) { return t.id === id; });
    if (index < 0) return;
    const removed = state.todos.splice(index, 1)[0];
    saveState();
    renderTodos();
    renderHeroStats();
    const epoch = dataEpoch;
    toast(`已删除待办「${removed.text}」`, '撤销', function () {
      if (epoch !== dataEpoch) return;
      state.todos.splice(Math.min(index, state.todos.length), 0, removed);
      saveState();
      renderTodos();
      renderHeroStats();
    });
  }

  function addTodo(text) {
    const todo = {
      id: uid(),
      text: text,
      done: false,
      createdAt: Date.now(),
      doneAt: null,
      images: []
    };
    state.todos.push(todo);
    saveState();
    flashId = todo.id;
    renderTodos();
    renderHeroStats();
  }

  /* ---------- 视图切换 ---------- */
  const FAB_LABELS = { habits: '添加习惯', memos: '添加备忘', todos: '添加待办' };

  function switchView(view) {
    if (view === activeView) {
      views.scrollTop = 0;
      return;
    }
    activeView = view;
    document.body.dataset.view = view;

    $$('.view').forEach(function (el) {
      el.classList.toggle('is-active', el.dataset.view === view);
    });
    $$('.tab').forEach(function (tab) {
      const on = tab.dataset.view === view;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', String(on));
    });

    views.scrollTop = 0;
    fab.setAttribute('aria-label', FAB_LABELS[view] || '添加');
    if (view === 'memos') measureMemoOverflow();
    if (view === 'habits') updateHabitProgress();
  }

  function focusTodoInput() {
    if (activeView !== 'todos') {
      activeView = 'todos';
      document.body.dataset.view = 'todos';
      $$('.view').forEach(function (el) {
        el.classList.toggle('is-active', el.dataset.view === 'todos');
      });
      $$('.tab').forEach(function (tab) {
        const on = tab.dataset.view === 'todos';
        tab.classList.toggle('is-active', on);
        tab.setAttribute('aria-selected', String(on));
      });
      views.scrollTop = 0;
      fab.setAttribute('aria-label', FAB_LABELS.todos);
    }
    views.scrollTop = 0;
    todoInput.focus();
  }

  function onFab() {
    if (activeView === 'memos') openMemoSheet();
    else if (activeView === 'todos') openTodoSheet();
    else openHabitSheet();
  }

  /* ---------- 底部弹层 ---------- */
  function openSheet(html, onMount) {
    lastFocused = document.activeElement;
    sheetBody.innerHTML = html;
    sheet.scrollTop = 0;
    sheetRoot.hidden = false;
    document.body.classList.add('sheet-open');
    void sheet.offsetHeight;
    sheetRoot.classList.add('is-open');
    sheetOpen = true;
    if (typeof onMount === 'function') onMount(sheetBody);
  }

  function closeSheet() {
    if (!sheetOpen) return;
    sheetOpen = false;
    sheetRoot.classList.remove('is-open');
    document.body.classList.remove('sheet-open');
    setTimeout(function () {
      if (!sheetOpen) {
        sheetRoot.hidden = true;
        sheetBody.innerHTML = '';
        if (lastFocused && typeof lastFocused.focus === 'function' && document.contains(lastFocused)) {
          try { lastFocused.focus(); } catch (e) { /* ignore */ }
        }
        lastFocused = null;
      }
    }, 360);
  }

  function openHabitSheet(habit) {
    const editing = !!habit;
    const initialEmoji = editing ? habit.emoji : '🌅';
    let pickedEmoji = initialEmoji;
    const options = EMOJIS.slice();
    const known = options.some(function (item) { return item[0] === initialEmoji; });
    if (!known) options.unshift([initialEmoji, '当前图标']);

    openSheet(
      `<form class="sheet-form" id="habitForm" novalidate>
        <h3 class="sheet-title" id="sheetTitle">${editing ? '编辑习惯' : '添加习惯'}</h3>
        <p class="sheet-sub">${editing ? '改名或换图标，之前的打卡记录都会保留' : '挑一件每天想做的小事'}</p>
        <label class="field">
          <span class="field-label">习惯名称</span>
          <input class="input" id="habitName" type="text" maxlength="20"
            placeholder="例如：早起、读 20 页书" autocomplete="off" enterkeyhint="done">
        </label>
        <div class="field">
          <span class="field-label">选个图标</span>
          <div class="emoji-grid" id="emojiGrid">
            ${options.map(function (item) {
              const on = item[0] === pickedEmoji;
              return `<button type="button" class="emoji-opt${on ? ' is-active' : ''}"
                data-emoji="${item[0]}" aria-label="${item[1]}" aria-pressed="${on}">${item[0]}</button>`;
            }).join('')}
          </div>
        </div>
        <p class="form-error" id="habitError" hidden></p>
        <button class="btn-primary" type="submit">${editing ? '保存修改' : '添加习惯'}</button>
      </form>`,
      function (root) {
        const input = root.querySelector('#habitName');
        const error = root.querySelector('#habitError');
        const form = root.querySelector('#habitForm');
        const grid = root.querySelector('#emojiGrid');

        input.value = editing ? habit.name : '';
        input.focus();
        if (editing) {
          try { input.select(); } catch (e) { /* ignore */ }
        }

        grid.addEventListener('click', function (e) {
          const btn = e.target.closest('.emoji-opt');
          if (!btn) return;
          $$('.emoji-opt', grid).forEach(function (b) {
            const on = b === btn;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-pressed', String(on));
          });
          pickedEmoji = btn.dataset.emoji;
        });

        form.addEventListener('submit', function (e) {
          e.preventDefault();
          const name = input.value.trim().replace(/\s+/g, ' ');
          if (!name) {
            error.textContent = '给习惯起个名字吧';
            error.hidden = false;
            input.focus();
            return;
          }
          if (editing) {
            habit.name = name.slice(0, 20);
            habit.emoji = pickedEmoji;
            saveState();
            renderHabits();
            renderHeroStats();
            closeSheet();
            toast('习惯已更新');
            buzz(10);
            return;
          }
          const created = {
            id: uid(),
            name: name.slice(0, 20),
            emoji: pickedEmoji,
            createdAt: Date.now(),
            history: {}
          };
          state.habits.push(created);
          saveState();
          flashId = created.id;
          renderHabits();
          renderHeroStats();
          closeSheet();
          toast('已添加习惯');
          buzz(10);
        });
      }
    );
  }

  function openMemoSheet(memo) {
    const editing = !!memo;
    const images = editing ? (memo.images || []).slice() : [];
    const existingChars = images.reduce(function (total, img) {
      return total + (img.src || '').length + (img.thumb || '').length;
    }, 0);

    openSheet(
      `<form class="sheet-form" id="memoForm" novalidate>
        <h3 class="sheet-title" id="sheetTitle">${editing ? '编辑备忘' : '添加备忘'}</h3>
        <p class="sheet-sub">${editing ? '密码改了？在这里更新后保存即可' : '密码、账号等重要信息，收进这里，也可以附上图片'}</p>
        <label class="field">
          <span class="field-label">标题</span>
          <input class="input" id="memoTitle" type="text" maxlength="30"
            placeholder="例如：支付密码、邮箱账号" autocomplete="off" enterkeyhint="next">
        </label>
        <label class="field">
          <span class="field-label">内容</span>
          <textarea class="textarea" id="memoBody" maxlength="3000"
            placeholder="把重要信息写在下面…"></textarea>
        </label>
        ${imageFieldHTML()}
        <label class="switch-row">
          <input type="checkbox" id="memoSecret">
          <span class="switch" aria-hidden="true"></span>
          <span class="switch-text">
            <strong>隐藏内容</strong>
            <small>默认打码显示，点「显示」才看得见（图片也会一起打码）</small>
          </span>
        </label>
        <p class="form-error" id="memoError" hidden></p>
        <button class="btn-primary" type="submit">${editing ? '保存修改' : '保存备忘'}</button>
      </form>`,
      function (root) {
        const titleInput = root.querySelector('#memoTitle');
        const bodyInput = root.querySelector('#memoBody');
        const secretInput = root.querySelector('#memoSecret');
        const error = root.querySelector('#memoError');
        const form = root.querySelector('#memoForm');
        const picker = mountImageField(root, images, { existingChars: existingChars });

        titleInput.value = editing ? memo.title : '';
        bodyInput.value = editing ? memo.body : '';
        secretInput.checked = editing ? !!memo.secret : false;

        titleInput.focus();

        titleInput.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            bodyInput.focus();
          }
        });

        form.addEventListener('submit', function (e) {
          e.preventDefault();
          const title = titleInput.value.trim() || '未命名记录';
          const body = bodyInput.value.trim();
          const picked = picker.getImages();
          if (!body && !picked.length) {
            error.textContent = '写点内容或加张图片再保存吧';
            error.hidden = false;
            bodyInput.focus();
            return;
          }
          if (editing) {
            const updated = {
              id: memo.id,
              title: title.slice(0, 30),
              body: body.slice(0, 3000),
              secret: secretInput.checked,
              createdAt: memo.createdAt,
              updatedAt: Date.now(),
              images: picked
            };
            const delta = JSON.stringify(updated).length - JSON.stringify(memo).length;
            if (stateChars() + delta > STATE_SOFT_LIMIT) {
              error.textContent = '存储空间不足，请减少图片后再保存';
              error.hidden = false;
              return;
            }
            const index = state.memos.findIndex(function (m) { return m.id === memo.id; });
            if (index < 0) return;
            state.memos[index] = updated;
            revealedMemos.delete(memo.id);
            saveState();
            renderMemos();
            closeSheet();
            toast('备忘已更新');
            buzz(10);
            return;
          }
          const created = {
            id: uid(),
            title: title.slice(0, 30),
            body: body.slice(0, 3000),
            secret: secretInput.checked,
            createdAt: Date.now(),
            updatedAt: Date.now(),
            images: picked
          };
          if (stateChars() + JSON.stringify(created).length + 2 > STATE_SOFT_LIMIT) {
            error.textContent = '存储空间不足，请减少图片后再保存';
            error.hidden = false;
            return;
          }
          state.memos.push(created);
          saveState();
          flashId = created.id;
          renderMemos();
          closeSheet();
          toast('已保存备忘');
          buzz(10);
        });
      }
    );
  }

  function openTodoSheet(todo) {
    const editing = !!todo;
    const images = editing ? (todo.images || []).slice() : [];
    const existingChars = images.reduce(function (total, img) {
      return total + (img.src || '').length + (img.thumb || '').length;
    }, 0);

    openSheet(
      `<form class="sheet-form" id="todoForm" novalidate>
        <h3 class="sheet-title" id="sheetTitle">${editing ? '编辑待办' : '新建待办'}</h3>
        <p class="sheet-sub">${editing ? '改改文字，或者补一张图片' : '写下来，也可以附一张图片'}</p>
        <label class="field">
          <span class="field-label">待办内容</span>
          <textarea class="textarea textarea--short" id="todoText" maxlength="80"
            placeholder="例如：周五前交水电费"></textarea>
        </label>
        ${imageFieldHTML()}
        <p class="form-error" id="todoError" hidden></p>
        <button class="btn-primary" type="submit">${editing ? '保存修改' : '添加待办'}</button>
      </form>`,
      function (root) {
        const textInput = root.querySelector('#todoText');
        const error = root.querySelector('#todoError');
        const form = root.querySelector('#todoForm');
        const picker = mountImageField(root, images, { existingChars: existingChars });

        textInput.value = editing ? todo.text : '';
        textInput.focus();
        if (editing) {
          try { textInput.select(); } catch (e) { /* ignore */ }
        }

        form.addEventListener('submit', function (e) {
          e.preventDefault();
          const text = textInput.value.trim().replace(/\s+/g, ' ');
          if (!text) {
            error.textContent = '写点内容再保存吧';
            error.hidden = false;
            textInput.focus();
            return;
          }
          const picked = picker.getImages();
          if (editing) {
            const updated = {
              id: todo.id,
              text: text.slice(0, 80),
              done: !!todo.done,
              createdAt: todo.createdAt,
              doneAt: todo.doneAt || null,
              images: picked
            };
            const delta = JSON.stringify(updated).length - JSON.stringify(todo).length;
            if (stateChars() + delta > STATE_SOFT_LIMIT) {
              error.textContent = '存储空间不足，请减少图片后再保存';
              error.hidden = false;
              return;
            }
            const index = state.todos.findIndex(function (t) { return t.id === todo.id; });
            if (index < 0) return;
            state.todos[index] = updated;
            saveState();
            renderTodos();
            renderHeroStats();
            closeSheet();
            toast('待办已更新');
            buzz(10);
            return;
          }
          const created = {
            id: uid(),
            text: text.slice(0, 80),
            done: false,
            createdAt: Date.now(),
            doneAt: null,
            images: picked
          };
          if (stateChars() + JSON.stringify(created).length + 2 > STATE_SOFT_LIMIT) {
            error.textContent = '存储空间不足，请减少图片后再保存';
            error.hidden = false;
            return;
          }
          state.todos.push(created);
          saveState();
          flashId = created.id;
          if (todoFilter === 'done') {
            todoFilter = 'all';
            syncFilterChips();
          }
          renderTodos();
          renderHeroStats();
          closeSheet();
          toast('已添加待办');
          buzz(10);
        });
      }
    );
  }

  function openMenuSheet() {
    const subline = window.isSecureContext
      ? '数据只保存在这台设备的浏览器里，不会上传'
      : '数据只保存在本机浏览器；当前是局域网 http 地址，离线缓存/安装入口可能受浏览器限制';
    openSheet(
      `<h3 class="sheet-title" id="sheetTitle">更多</h3>
      <p class="sheet-sub">${subline}</p>
      <div class="menu-list">
        <button class="menu-item" type="button" data-menu="export">
          <span class="menu-icon">${ICONS.download}</span>
          <span class="menu-text"><strong>导出备份</strong><small>保存为 JSON 文件，换设备时用得上</small></span>
        </button>
        <button class="menu-item" type="button" data-menu="import">
          <span class="menu-icon">${ICONS.upload}</span>
          <span class="menu-text"><strong>导入备份</strong><small>从 JSON 文件恢复习惯、备忘和待办</small></span>
        </button>
        <button class="menu-item menu-danger" type="button" data-menu="clear">
          <span class="menu-icon">${ICONS.trash}</span>
          <span class="menu-text"><strong>清空所有数据</strong><small>删除全部习惯、备忘和待办</small></span>
        </button>
      </div>
      <p class="about">朝夕 v${APP_VERSION} · 晨昏定省，日日自新<br>数据保存在本机浏览器（未加密），图片压缩后一并保存，建议定期导出备份<br>手机浏览器菜单里可「添加到主屏幕」，像 App 一样打开</p>`,
      function (root) {
        const list = root.querySelector('.menu-list');
        if (!list) return;
        list.addEventListener('click', function (e) {
          const btn = e.target.closest('[data-menu]');
          if (!btn) return;
          const action = btn.dataset.menu;
          if (action === 'export') exportData();
          else if (action === 'import') importData();
          else if (action === 'clear') clearAllData();
        });
      }
    );
  }

  /* ---------- 备份 ---------- */
  function exportData() {
    if (!sheetOpen) return;
    const payload = {
      app: '朝夕',
      version: 2,
      exportedAt: new Date().toISOString(),
      data: state
    };
    const filename = `朝夕备份_${dateKey()}.json`;
    if (nativeBridge && typeof nativeBridge.saveBackup === 'function') {
      nativeBridge.saveBackup(JSON.stringify(payload, null, 2), filename);
      closeSheet();
      return;
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    closeSheet();
    toast('备份文件已导出');
  }

  function importData() {
    if (!sheetOpen) return;
    if (nativeBridge && typeof nativeBridge.pickBackup === 'function') {
      nativeBridge.pickBackup();
      return;
    }
    const previous = document.querySelector('.import-file-input');
    if (previous) previous.remove();

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.className = 'import-file-input';
    input.style.display = 'none';
    document.body.appendChild(input);

    input.addEventListener('change', function () {
      const file = input.files && input.files[0];
      if (!file) {
        input.remove();
        return;
      }
      if (file.size > BACKUP_MAX_BYTES) {
        toast('导入失败：备份文件超过 ' + Math.round(BACKUP_MAX_BYTES / 1024 / 1024) + 'MB');
        input.remove();
        return;
      }
      const reader = new FileReader();
      reader.onerror = function () {
        toast('导入失败：文件读取失败');
        input.remove();
      };
      reader.onload = function () {
        importBackupText(String(reader.result));
        input.remove();
      };
      reader.readAsText(file);
    });

    input.click();
  }

  function importBackupText(text) {
    let parsed;
    try {
      parsed = JSON.parse(String(text));
    } catch (err) {
      toast('导入失败：文件不是有效的 JSON');
      return;
    }
    const data = parsed && parsed.data ? parsed.data : parsed;
    if (!data || !Array.isArray(data.habits) || !Array.isArray(data.memos) || !Array.isArray(data.todos)) {
      toast('导入失败：不是朝夕的备份文件');
      return;
    }
    const ok = window.confirm(
      `确认导入这份备份吗？\n将覆盖当前 ${state.habits.length} 个习惯、${state.memos.length} 条备忘、${state.todos.length} 项待办。`
    );
    if (!ok) return;
    dataEpoch += 1;
    state = normalizeState(data);
    const saved = persistState(JSON.stringify(state));
    revealedMemos.clear();
    expandedMemos.clear();
    renderAll();
    closeSheet();
    toast(saved ? '备份已导入' : '备份已读取，但本机存储空间不足，可能无法长期保存');
  }

  // Android WebView 通过 evaluateJavascript 把备份内容回传到这里
  window.__zhaoxiReceiveBackup = function (text) {
    importBackupText(text);
  };

  function clearAllData() {
    if (!sheetOpen) return;
    const ok = window.confirm('确定清空所有数据吗？\n习惯、备忘、待办都会被删除，且无法撤销。');
    if (!ok) return;
    dataEpoch += 1;
    state = { v: 2, habits: [], memos: [], todos: [] };
    saveState();
    revealedMemos.clear();
    expandedMemos.clear();
    renderAll();
    closeSheet();
    toast('已清空所有数据');
  }

  /* ---------- 提示条 ---------- */
  function toast(message, actionLabel, onAction) {
    if (!toastRoot) return;
    toastRoot.innerHTML =
      `<div class="toast" role="status">
        <span>${escapeHTML(message)}</span>
        ${actionLabel ? `<button class="toast-action" type="button">${escapeHTML(actionLabel)}</button>` : ''}
      </div>`;
    const el = toastRoot.firstElementChild;
    requestAnimationFrame(function () { el.classList.add('is-in'); });

    let hidden = false;
    const hide = function () {
      if (hidden) return;
      hidden = true;
      el.classList.remove('is-in');
      setTimeout(function () {
        if (toastRoot.firstElementChild === el) toastRoot.innerHTML = '';
      }, 260);
    };

    const actionBtn = el.querySelector('.toast-action');
    if (actionBtn) {
      actionBtn.addEventListener('click', function () {
        hide();
        if (typeof onAction === 'function') onAction();
      });
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hide, 4500);
  }

  /* ---------- 事件 ---------- */
  function handleAppClick(e) {
    const trigger = e.target.closest('[data-act]');
    if (!trigger) return;
    const action = trigger.dataset.act;
    const row = trigger.closest('[data-id]');
    const id = row ? row.dataset.id : null;

    switch (action) {
      case 'toggle-habit': toggleHabit(id, trigger); break;
      case 'edit-habit':
        const habitToEdit = state.habits.find(function (h) { return h.id === id; });
        if (habitToEdit) openHabitSheet(habitToEdit);
        break;
      case 'del-habit': deleteHabit(id); break;
      case 'edit-todo':
        const todoToEdit = state.todos.find(function (t) { return t.id === id; });
        if (todoToEdit) openTodoSheet(todoToEdit);
        break;
      case 'toggle-todo': toggleTodo(id); break;
      case 'del-todo': deleteTodo(id); break;
      case 'edit-memo':
        const memoToEdit = state.memos.find(function (m) { return m.id === id; });
        if (memoToEdit) openMemoSheet(memoToEdit);
        break;
      case 'copy-memo': copyMemo(id); break;
      case 'reveal-memo': revealMemo(id); break;
      case 'del-memo': deleteMemo(id); break;
      case 'expand-memo': expandMemo(trigger); break;
      case 'view-image': viewImage(trigger); break;
      case 'add-habit': openHabitSheet(); break;
      case 'add-memo': openMemoSheet(); break;
      case 'focus-todo': focusTodoInput(); break;
      default: break;
    }
  }

  function bindEvents() {
    app.addEventListener('click', handleAppClick);

    $$('.tab').forEach(function (tab) {
      tab.addEventListener('click', function () { switchView(tab.dataset.view); });
    });

    fab.addEventListener('click', onFab);
    menuBtn.addEventListener('click', openMenuSheet);

    todoForm.addEventListener('submit', function (e) {
      e.preventDefault();
      const text = todoInput.value.trim().replace(/\s+/g, ' ');
      if (!text) {
        todoInput.focus();
        return;
      }
      addTodo(text.slice(0, 80));
      todoInput.value = '';
      if (todoFilter === 'done') {
        todoFilter = 'all';
        syncFilterChips();
      }
      todoInput.focus();
    });

    todoFilters.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-filter]');
      if (!btn) return;
      todoFilter = btn.dataset.filter;
      syncFilterChips();
      renderTodos();
    });

    sheetBackdrop.addEventListener('click', closeSheet);

    if (lightbox) {
      lightbox.addEventListener('click', function (e) {
        if (e.target === lightbox) {
          closeLightbox();
          return;
        }
        if (lightboxClose && e.target.closest('#lightboxClose')) closeLightbox();
      });
      if (lightboxPrev) {
        lightboxPrev.addEventListener('click', function (e) {
          e.stopPropagation();
          stepLightbox(-1);
        });
      }
      if (lightboxNext) {
        lightboxNext.addEventListener('click', function (e) {
          e.stopPropagation();
          stepLightbox(1);
        });
      }
    }

    document.addEventListener('keydown', function (e) {
      if (lightbox && !lightbox.hidden) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeLightbox();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          stepLightbox(-1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          stepLightbox(1);
        }
        return;
      }
      if (e.key === 'Escape' && sheetOpen) {
        e.preventDefault();
        closeSheet();
      }
    });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) clockTick();
    });

    window.addEventListener('storage', function (e) {
      if (e.key !== STORAGE_KEY) return;
      dataEpoch += 1;
      state = loadState();
      renderAll();
    });

    window.setInterval(clockTick, 30000);
  }

  function syncFilterChips() {
    $$('[data-filter]', todoFilters).forEach(function (chip) {
      const on = chip.dataset.filter === todoFilter;
      chip.classList.toggle('is-active', on);
      chip.setAttribute('aria-selected', String(on));
    });
  }

  /* ---------- 启动 ---------- */
  function init() {
    clockTick();
    renderAll();
    bindEvents();
    lastDateKey = dateKey();

    if ('serviceWorker' in navigator && window.isSecureContext && !window.__ZHAOXI_APK__) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(function () { /* 离线缓存不可用不影响使用 */ });
      });
    }
  }

  init();
})();
