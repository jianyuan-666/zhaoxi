/* =========================================================
   朝夕 · 每日习惯 / 备忘 / 待办
   纯前端、离线可用，数据保存在本机 localStorage
   ========================================================= */
(function () {
  'use strict';

  const STORAGE_KEY = 'zhaoxi.data.v1';
  const APP_VERSION = '1.0.0';
  const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const RING_LEN = 2 * Math.PI * 50;
  const nativeBridge = window.ZhaoxiAndroid || null;

  const EMOJIS = [
    ['🌅', '早起'], ['💧', '喝水'], ['📖', '阅读'], ['🏃', '运动'],
    ['🧘', '冥想'], ['🥗', '饮食'], ['💪', '健身'], ['✍️', '写作'],
    ['🌙', '早睡'], ['🎹', '练琴'], ['🪥', '护理'], ['🧹', '整理']
  ];

  const ICONS = {
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6.5 7l.9 12a2 2 0 0 0 2 1.9h5.2a2 2 0 0 0 2-1.9l.9-12M9.2 7V5.2a2 2 0 0 1 2-2h1.6a2 2 0 0 1 2 2V7"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.3 4.3L19 7"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m0 0l4-4m-4 4l-4-4M5 18.5h14"/></svg>',
    upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V5m0 0L8 9m4-4l4 4M5 18.5h14"/></svg>'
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

  /* ---------- 状态 ---------- */
  let state = loadState();
  let activeView = 'habits';
  let todoFilter = 'all';
  let lastDateKey = dateKey();
  let flashId = null;
  let selectedEmoji = '🌅';
  let sheetOpen = false;
  let toastTimer = null;
  let dataEpoch = 0;
  let lastFocused = null;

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
    const empty = { v: 1, habits: [], memos: [], todos: [] };
    if (!raw || typeof raw !== 'object') return empty;

    const out = { v: 1, habits: [], memos: [], todos: [] };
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
      out.memos = raw.memos.filter(function (m) { return m && (m.title || m.body); }).map(function (m) {
        return {
          id: normalizeId(m.id),
          title: String(m.title || '未命名记录').slice(0, 60),
          body: String(m.body || '').slice(0, 5000),
          secret: !!m.secret,
          createdAt: Number(m.createdAt) || Date.now()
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
          doneAt: t.done ? (Number(t.doneAt) || Date.now()) : null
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
      toast('保存失败：本机存储空间可能已满');
    }
  }

  function saveState() {
    persistState(JSON.stringify(state));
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

  function renderMemos() {
    const memos = state.memos.slice().sort(function (a, b) { return b.createdAt - a.createdAt; });

    memoCount.textContent = memos.length ? `${memos.length} 条` : '';
    memoEmpty.hidden = memos.length !== 0;
    memoList.hidden = memos.length === 0;

    if (!memos.length) {
      memoEmpty.innerHTML =
        '<div class="empty-art">🔐</div>' +
        '<p class="empty-title">重要的事，记在这里</p>' +
        '<p class="empty-desc">支付密码、登录账号、证件信息……收进朝夕，随时可查，也能一键复制。</p>' +
        '<button class="empty-btn" type="button" data-act="add-memo">添加第一条备忘</button>';
      return;
    }

    memoList.innerHTML = memos.map(function (m) {
      const masked = m.secret && !revealedMemos.has(m.id);
      const expanded = expandedMemos.has(m.id);
      return `<article class="memo-card${m.secret ? ' is-secret' : ''}" data-id="${escapeHTML(m.id)}">
        <div class="memo-top">
          <h4 class="memo-title">${escapeHTML(m.title)}${m.secret ? '<span class="lock" aria-label="已隐藏">🔒</span>' : ''}</h4>
          <time class="memo-date">${formatMemoDate(m.createdAt)}</time>
        </div>
        <p class="memo-body${masked ? ' is-masked' : ''}${expanded ? ' is-expanded' : ''}">${escapeHTML(m.body)}</p>
        <div class="memo-foot">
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
        <span class="todo-text">${escapeHTML(t.text)}</span>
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
      doneAt: null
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
    else if (activeView === 'todos') focusTodoInput();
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

  function openHabitSheet() {
    selectedEmoji = '🌅';
    openSheet(
      `<form class="sheet-form" id="habitForm" novalidate>
        <h3 class="sheet-title" id="sheetTitle">添加习惯</h3>
        <p class="sheet-sub">挑一件每天想做的小事</p>
        <label class="field">
          <span class="field-label">习惯名称</span>
          <input class="input" id="habitName" type="text" maxlength="20"
            placeholder="例如：早起、读 20 页书" autocomplete="off" enterkeyhint="done">
        </label>
        <div class="field">
          <span class="field-label">选个图标</span>
          <div class="emoji-grid" id="emojiGrid">
            ${EMOJIS.map(function (item, i) {
              return `<button type="button" class="emoji-opt${i === 0 ? ' is-active' : ''}"
                data-emoji="${item[0]}" aria-label="${item[1]}" aria-pressed="${i === 0}">${item[0]}</button>`;
            }).join('')}
          </div>
        </div>
        <p class="form-error" id="habitError" hidden></p>
        <button class="btn-primary" type="submit">添加习惯</button>
      </form>`,
      function (root) {
        const input = root.querySelector('#habitName');
        const error = root.querySelector('#habitError');
        const form = root.querySelector('#habitForm');
        const grid = root.querySelector('#emojiGrid');

        input.focus();

        grid.addEventListener('click', function (e) {
          const btn = e.target.closest('.emoji-opt');
          if (!btn) return;
          $$('.emoji-opt', grid).forEach(function (b) {
            const on = b === btn;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-pressed', String(on));
          });
          selectedEmoji = btn.dataset.emoji;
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
          const habit = {
            id: uid(),
            name: name.slice(0, 20),
            emoji: selectedEmoji,
            createdAt: Date.now(),
            history: {}
          };
          state.habits.push(habit);
          saveState();
          flashId = habit.id;
          renderHabits();
          renderHeroStats();
          closeSheet();
          buzz(10);
        });
      }
    );
  }

  function openMemoSheet() {
    openSheet(
      `<form class="sheet-form" id="memoForm" novalidate>
        <h3 class="sheet-title" id="sheetTitle">添加备忘</h3>
        <p class="sheet-sub">密码、账号等重要信息，收进这里</p>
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
        <label class="switch-row">
          <input type="checkbox" id="memoSecret">
          <span class="switch" aria-hidden="true"></span>
          <span class="switch-text">
            <strong>隐藏内容</strong>
            <small>默认打码显示，点「显示」才看得见</small>
          </span>
        </label>
        <p class="form-error" id="memoError" hidden></p>
        <button class="btn-primary" type="submit">保存备忘</button>
      </form>`,
      function (root) {
        const titleInput = root.querySelector('#memoTitle');
        const bodyInput = root.querySelector('#memoBody');
        const secretInput = root.querySelector('#memoSecret');
        const error = root.querySelector('#memoError');
        const form = root.querySelector('#memoForm');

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
          if (!body) {
            error.textContent = '写点内容再保存吧';
            error.hidden = false;
            bodyInput.focus();
            return;
          }
          const memo = {
            id: uid(),
            title: title.slice(0, 30),
            body: body.slice(0, 3000),
            secret: secretInput.checked,
            createdAt: Date.now()
          };
          state.memos.push(memo);
          saveState();
          flashId = memo.id;
          renderMemos();
          closeSheet();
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
      <p class="about">朝夕 v${APP_VERSION} · 晨昏定省，日日自新<br>数据保存在本机浏览器（未加密），建议定期导出备份<br>手机浏览器菜单里可「添加到主屏幕」，像 App 一样打开</p>`,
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
      version: 1,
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
      if (file.size > 2 * 1024 * 1024) {
        toast('导入失败：备份文件超过 2MB');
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
    persistState(JSON.stringify(data));
    dataEpoch += 1;
    state = normalizeState(data);
    revealedMemos.clear();
    expandedMemos.clear();
    renderAll();
    closeSheet();
    toast('备份已导入');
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
    state = { v: 1, habits: [], memos: [], todos: [] };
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
      case 'del-habit': deleteHabit(id); break;
      case 'toggle-todo': toggleTodo(id); break;
      case 'del-todo': deleteTodo(id); break;
      case 'copy-memo': copyMemo(id); break;
      case 'reveal-memo': revealMemo(id); break;
      case 'del-memo': deleteMemo(id); break;
      case 'expand-memo': expandMemo(trigger); break;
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

    document.addEventListener('keydown', function (e) {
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
