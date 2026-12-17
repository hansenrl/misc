(() => {
  "use strict";

  // ---------- Config ----------
  const DURATIONS = { focus: 25 * 60, short: 5 * 60, long: 15 * 60 };
  const LABELS = { focus: "Focus", short: "Short break", long: "Long break" };
  const SESSIONS_BEFORE_LONG = 4;
  const CIRCUMFERENCE = 2 * Math.PI * 88;
  const STORE_KEY = "pomodoro-app-v1";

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
  const form = $("#todo-form");
  const input = $("#todo-input");
  const list = $("#todo-list");
  const emptyEl = $("#empty");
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
  };
  if (state.todayDate !== today()) {
    state.todayDate = today();
    state.todayCount = 0;
  }

  const timer = {
    mode: "focus",
    remaining: DURATIONS.focus,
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
    timer.remaining = DURATIONS[mode];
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
      const longBreak = state.completedInCycle >= SESSIONS_BEFORE_LONG;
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
    const frac = timer.remaining / DURATIONS[timer.mode];
    progressEl.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - frac));
    document.title = `${t} · ${LABELS[timer.mode]}`;
    renderStats();
  }

  function renderStats() {
    dotsEl.innerHTML = "";
    for (let i = 0; i < SESSIONS_BEFORE_LONG; i++) {
      const d = document.createElement("span");
      d.className = "dot" + (i < state.completedInCycle ? " filled" : "");
      dotsEl.appendChild(d);
    }
    const n = state.todayCount;
    todayEl.textContent = `${n} pomodoro${n === 1 ? "" : "s"} today`;
  }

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
    list.innerHTML = "";
    for (const t of state.todos) {
      const li = document.createElement("li");
      li.className = "todo" + (t.done ? " done" : "") + (t.id === state.activeId ? " active" : "");
      li.dataset.id = t.id;
      li.title = "Click to focus on this task";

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
    countEl.textContent = state.todos.length ? `${remaining} left` : "";
    clearDoneBtn.hidden = !state.todos.some((t) => t.done);

    const active = state.todos.find((t) => t.id === state.activeId);
    currentTaskEl.textContent = active ? active.text : "Pick a task below";
    currentTaskEl.classList.toggle("has-task", !!active);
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
