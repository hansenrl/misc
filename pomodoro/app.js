(() => {
  "use strict";

  // ---------- Config ----------
  const DEFAULTS = { focus: 25, short: 5, long: 15, cycle: 4 }; // minutes / sessions
  const LIMITS = { focus: [1, 180], short: [1, 60], long: [1, 120], cycle: [1, 12] };
  const LABELS = { focus: "Focus", short: "Short break", long: "Long break" };
  const CIRCUMFERENCE = 2 * Math.PI * 88;
  const STORE_KEY = "pomodoro-app-v1";
  const LONG_PRESS_MS = 350;

  // ---------- Elements ----------
  const $ = (sel) => document.querySelector(sel);
  const timeEl = $("#time");
  const startBtn = $("#start");
  const resetBtn = $("#reset");
  const skipBtn = $("#skip");
  const progressEl = $(".dial .progress");
  const currentTaskEl = $("#current-task");
  const dotsEl = $("#session-dots");
  const todayEl = $("#today-count");
  const modeBtns = document.querySelectorAll(".mode");
  const settingsToggle = $("#settings-toggle");
  const settingsForm = $("#settings");
  const settingsDefaults = $("#settings-defaults");
  const form = $("#todo-form");
  const input = $("#todo-input");
  const list = $("#todo-list");
  const emptyEl = $("#empty");
  const hintEl = $("#reorder-hint");
  const countEl = $("#todo-count");
  const clearDoneBtn = $("#clear-done");

  // ---------- State ----------
  const today = () => new Date().toDateString();
  const saved = load();
  const state = {
    todos: saved.todos || [],
    activeId: saved.activeId || null,
    completedInCycle: saved.completedInCycle || 0,
    todayDate: saved.todayDate || today(),
    todayCount: saved.todayCount || 0,
    settings: { ...DEFAULTS, ...(saved.settings || {}) },
  };
  if (state.todayDate !== today()) {
    state.todayDate = today();
    state.todayCount = 0;
  }

  const durationOf = (mode) => state.settings[mode] * 60;

  const timer = {
    mode: "focus",
    total: durationOf("focus"), // length of the current session, in seconds
    remaining: durationOf("focus"),
    endsAt: null, // timestamp when running
    interval: null,
  };

  function load() {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY)) || {};
    } catch {
      return {};
    }
  }

  function save() {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  }

  // ---------- Timer ----------
  const fmt = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  function isRunning() {
    return timer.endsAt !== null;
  }

  function setMode(mode) {
    stop();
    timer.mode = mode;
    timer.total = timer.remaining = durationOf(mode);
    document.body.dataset.mode = mode;
    modeBtns.forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
    renderTimer();
  }

  function start() {
    if (isRunning()) return;
    unlockAudio();
    timer.endsAt = Date.now() + timer.remaining * 1000;
    timer.interval = setInterval(tick, 250);
    startBtn.textContent = "Pause";
  }

  function stop() {
    if (timer.interval) clearInterval(timer.interval);
    timer.interval = null;
    timer.endsAt = null;
    startBtn.textContent = "Start";
  }

  function tick() {
    const left = Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
    if (left !== timer.remaining) {
      timer.remaining = left;
      renderTimer();
    }
    if (left <= 0) finish(true);
  }

  function finish(natural) {
    stop();
    if (timer.mode === "focus") {
      if (natural) {
        if (state.todayDate !== today()) {
          state.todayDate = today();
          state.todayCount = 0;
        }
        state.todayCount++;
        state.completedInCycle++;
        const task = state.todos.find((t) => t.id === state.activeId);
        if (task) task.poms = (task.poms || 0) + 1;
        save();
        renderTodos();
        chime();
        notify("Focus session done! Time for a break 🎉");
      }
      const longBreak = state.completedInCycle >= state.settings.cycle;
      if (longBreak) {
        state.completedInCycle = 0;
        save();
      }
      setMode(longBreak ? "long" : "short");
    } else {
      if (natural) {
        chime();
        notify("Break's over — back to it! 🍅");
      }
      setMode("focus");
    }
  }

  function renderTimer() {
    const t = fmt(timer.remaining);
    timeEl.textContent = t;
    const frac = timer.total ? timer.remaining / timer.total : 0;
    progressEl.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - frac));
    document.title = `${t} · ${LABELS[timer.mode]}`;
    renderStats();
  }

  function renderStats() {
    dotsEl.innerHTML = "";
    for (let i = 0; i < state.settings.cycle; i++) {
      const d = document.createElement("span");
      d.className = "dot" + (i < state.completedInCycle ? " filled" : "");
      dotsEl.appendChild(d);
    }
    const n = state.todayCount;
    todayEl.textContent = `${n} pomodoro${n === 1 ? "" : "s"} today`;
  }

  // ---------- Settings ----------
  function fillSettings() {
    for (const key of Object.keys(DEFAULTS)) settingsForm.elements[key].value = state.settings[key];
  }

  function readSettings() {
    let changed = false;
    for (const key of Object.keys(DEFAULTS)) {
      const [min, max] = LIMITS[key];
      const v = Math.round(Number(settingsForm.elements[key].value));
      if (!Number.isFinite(v) || v < min || v > max) continue; // ignore half-typed / invalid values
      if (state.settings[key] !== v) {
        state.settings[key] = v;
        changed = true;
      }
    }
    if (!changed) return;
    if (state.completedInCycle >= state.settings.cycle) state.completedInCycle = 0;
    save();
    // A running session keeps its length; otherwise show the new length right away.
    if (isRunning()) renderStats();
    else setMode(timer.mode);
  }

  function toggleSettings(open = settingsForm.hidden) {
    fillSettings(); // also snaps any invalid inputs back to the saved values
    settingsForm.hidden = !open;
    settingsToggle.setAttribute("aria-expanded", String(open));
  }

  settingsToggle.addEventListener("click", () => toggleSettings());
  settingsForm.addEventListener("input", readSettings);
  settingsForm.addEventListener("submit", (e) => {
    e.preventDefault();
    readSettings();
    toggleSettings(false);
  });
  settingsDefaults.addEventListener("click", () => {
    for (const key of Object.keys(DEFAULTS)) settingsForm.elements[key].value = DEFAULTS[key];
    readSettings();
  });

  // ---------- Sound & notifications ----------
  let audioCtx = null;
  function unlockAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
  }

  function chime() {
    if (!audioCtx) return;
    const notes = [659.25, 783.99, 1046.5]; // E5, G5, C6
    notes.forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const t0 = audioCtx.currentTime + i * 0.18;
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.3, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.6);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.65);
    });
  }

  function notify(msg) {
    if ("Notification" in window && Notification.permission === "granted" && document.hidden) {
      try { new Notification("Pomodoro", { body: msg }); } catch {}
    }
  }

  // ---------- To-dos ----------
  function addTodo(text) {
    const todo = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, done: false, poms: 0 };
    state.todos.push(todo);
    if (!state.activeId) state.activeId = todo.id;
    save();
    renderTodos();
  }

  function renderTodos() {
    if (drag.active) endDrag();
    list.innerHTML = "";
    for (const t of state.todos) {
      const li = document.createElement("li");
      li.className = "todo" + (t.done ? " done" : "") + (t.id === state.activeId ? " active" : "");
      li.dataset.id = t.id;

      const check = document.createElement("button");
      check.className = "check";
      check.dataset.action = "toggle";
      check.setAttribute("aria-label", t.done ? "Mark as not done" : "Mark as done");
      check.textContent = t.done ? "✓" : "";

      const text = document.createElement("span");
      text.className = "todo-text";
      text.textContent = t.text;

      const poms = document.createElement("span");
      poms.className = "todo-poms";
      poms.textContent = t.poms ? `🍅 ${t.poms}` : "";

      const del = document.createElement("button");
      del.className = "delete";
      del.dataset.action = "delete";
      del.setAttribute("aria-label", "Delete task");
      del.textContent = "✕";

      li.append(check, text, poms, del);
      list.appendChild(li);
    }

    const remaining = state.todos.filter((t) => !t.done).length;
    emptyEl.hidden = state.todos.length > 0;
    hintEl.hidden = state.todos.length < 2;
    countEl.textContent = state.todos.length ? `${remaining} left` : "";
    clearDoneBtn.hidden = !state.todos.some((t) => t.done);

    const active = state.todos.find((t) => t.id === state.activeId);
    currentTaskEl.textContent = active ? active.text : "Pick a task below";
    currentTaskEl.classList.toggle("has-task", !!active);
  }

  hintEl.textContent = matchMedia("(pointer: coarse)").matches
    ? "Long-press a task and drag to reorder"
    : "Drag tasks to reorder";

  // ---------- Drag to reorder ----------
  // Mouse: press and move to drag. Touch/pen: long-press, then drag (a quick swipe still scrolls).
  const drag = { pending: null, active: null, endedAt: 0 };

  list.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || drag.active) return;
    const li = e.target.closest(".todo");
    if (!li || e.target.closest("button")) return;
    cancelPending();
    const p = { li, id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType !== "mouse", timer: null };
    if (p.touch) p.timer = setTimeout(() => startDrag(p, p.y), LONG_PRESS_MS);
    drag.pending = p;
  });

  window.addEventListener("pointermove", (e) => {
    const p = drag.pending;
    if (p && e.pointerId === p.id) {
      const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y);
      if (p.touch && moved > 10) cancelPending(); // the user is scrolling, not long-pressing
      else if (!p.touch && moved > 4) startDrag(p, e.clientY);
    }
    if (drag.active && e.pointerId === drag.active.id) {
      drag.active.y = e.clientY;
      updateDrag();
    }
  });

  const onPointerEnd = (e) => {
    if (drag.pending && e.pointerId === drag.pending.id) cancelPending();
    if (drag.active && e.pointerId === drag.active.id) endDrag();
  };
  window.addEventListener("pointerup", onPointerEnd);
  window.addEventListener("pointercancel", onPointerEnd);

  // Once dragging on a touch screen, stop the page from scrolling under the finger.
  document.addEventListener("touchmove", (e) => { if (drag.active) e.preventDefault(); }, { passive: false });
  list.addEventListener("contextmenu", (e) => { if (drag.active || drag.pending) e.preventDefault(); });

  function cancelPending() {
    if (drag.pending) clearTimeout(drag.pending.timer);
    drag.pending = null;
  }

  function startDrag(p, y) {
    cancelPending();
    const li = p.li;
    if (!li.isConnected) return;
    const rect = li.getBoundingClientRect();
    drag.active = { li, id: p.id, y, grabOffset: y - rect.top, raf: 0 };
    li.classList.add("dragging");
    list.classList.add("is-dragging");
    document.body.classList.add("no-select");
    if (p.touch && navigator.vibrate) navigator.vibrate(15);
    updateDrag();
    autoScroll();
  }

  // Top of an element in viewport coordinates, ignoring any transform on it.
  function layoutTop(el) {
    return list.getBoundingClientRect().top + (el.offsetTop - list.offsetTop);
  }

  function updateDrag() {
    const d = drag.active;
    if (!d) return;
    const { li, y } = d;

    // Find the item the pointer is above; the dragged item goes just before it.
    const others = [...list.children].filter((el) => el !== li);
    const target = others.find((el) => y < layoutTop(el) + el.offsetHeight / 2) || null;
    if (target !== li.nextElementSibling) {
      // Move it, then animate the items that shifted (FLIP).
      const before = new Map(others.map((el) => [el, el.offsetTop]));
      list.insertBefore(li, target);
      for (const el of others) {
        const dy = before.get(el) - el.offsetTop;
        if (dy) el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 160, easing: "ease-out" });
      }
    }

    // Keep the dragged item under the pointer.
    li.style.transform = `translateY(${y - d.grabOffset - layoutTop(li)}px)`;
  }

  function autoScroll() {
    const d = drag.active;
    if (!d) return;
    const edge = 70;
    let speed = 0;
    if (d.y < edge) speed = -Math.ceil((edge - d.y) / 6);
    else if (d.y > innerHeight - edge) speed = Math.ceil((d.y - (innerHeight - edge)) / 6);
    if (speed) {
      window.scrollBy(0, speed);
      updateDrag();
    }
    d.raf = requestAnimationFrame(autoScroll);
  }

  function endDrag() {
    const d = drag.active;
    if (!d) return;
    drag.active = null;
    cancelAnimationFrame(d.raf);
    const { li } = d;
    const from = li.style.transform;
    li.style.transform = "";
    if (from) li.animate([{ transform: from }, { transform: "none" }], { duration: 160, easing: "ease-out" });
    li.classList.remove("dragging");
    list.classList.remove("is-dragging");
    document.body.classList.remove("no-select");
    drag.endedAt = performance.now();

    const order = [...list.children].map((el) => el.dataset.id);
    state.todos.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    save();
  }

  // ---------- Events ----------
  startBtn.addEventListener("click", () => (isRunning() ? stop() : start()));
  resetBtn.addEventListener("click", () => setMode(timer.mode));
  skipBtn.addEventListener("click", () => finish(false));
  modeBtns.forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    addTodo(text);
    input.value = "";
  });

  list.addEventListener("click", (e) => {
    if (performance.now() - drag.endedAt < 300) return; // the click that ends a drag
    const li = e.target.closest(".todo");
    if (!li) return;
    const id = li.dataset.id;
    const todo = state.todos.find((t) => t.id === id);
    const action = e.target.closest("[data-action]")?.dataset.action;

    if (action === "delete") {
      state.todos = state.todos.filter((t) => t.id !== id);
      if (state.activeId === id) state.activeId = null;
    } else if (action === "toggle") {
      todo.done = !todo.done;
      if (todo.done && state.activeId === id) {
        const next = state.todos.find((t) => !t.done);
        state.activeId = next ? next.id : null;
      }
    } else {
      state.activeId = state.activeId === id ? null : id;
    }
    save();
    renderTodos();
  });

  clearDoneBtn.addEventListener("click", () => {
    state.todos = state.todos.filter((t) => !t.done);
    if (!state.todos.some((t) => t.id === state.activeId)) state.activeId = null;
    save();
    renderTodos();
  });

  // Space toggles the timer when not typing
  document.addEventListener("keydown", (e) => {
    if (e.code === "Space" && !["INPUT", "TEXTAREA", "BUTTON"].includes(document.activeElement.tagName)) {
      e.preventDefault();
      startBtn.click();
    }
  });

  // ---------- Init ----------
  setMode("focus");
  renderTodos();
})();
