(function () {
  const db = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
  const QS = window.EXAM_QUESTIONS;
  const LETTERS = ["A", "B", "C", "D"];
  const STORE = "sdg-exam-v1";
  const DURATION_MS = 2 * 60 * 60 * 1000; // 2 hours
  const WARNINGS = [30, 10, 5, 1];        // minutes left at which to show a warning

  const $ = (id) => document.getElementById(id);
  const show = (id) => {
    ["start-view", "exam-view", "result-view"].forEach((v) => $(v).classList.toggle("hidden", v !== id));
    $("exam-bar").classList.toggle("hidden", id !== "exam-view");
  };

  // Each browser tab holds its own exam (sessionStorage is per tab), so several
  // students can take the exam in separate tabs of the same browser/computer.
  // A reload keeps the tab's exam; a brand-new tab starts fresh.
  const tabStore = window.sessionStorage;
  localStorage.removeItem(STORE); // clear data from the earlier shared-storage version

  // state = { attemptId, name, section, startedAt, answers: {"1":"B",...}, warned: [] }
  let state = JSON.parse(tabStore.getItem(STORE) || "null");
  const save = () => tabStore.setItem(STORE, JSON.stringify(state));

  // Warn before the tab is closed while an exam is in progress (closing the tab loses it).
  window.addEventListener("beforeunload", (e) => {
    if (state && state.attemptId && !state.done && !submitting) { e.preventDefault(); e.returnValue = ""; }
  });
  let tickHandle = null, submitting = false;

  const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function toast(msg, kind = "", ms = 4500) {
    const t = $("toast");
    t.textContent = msg;
    t.className = "toast show " + kind;
    clearTimeout(t._h);
    t._h = setTimeout(() => (t.className = "toast " + kind), ms);
  }

  const ICON_RESEARCH = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6M11 8v6"/></svg>`;
  const ICON_GLOBE = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/></svg>`;

  // ---------- Exam ----------
  function renderExam() {
    $("who").textContent = `${state.name} · ${state.section}`;
    let html = "";
    QS.forEach((q) => {
      const part = q.n <= 30 ? "p1" : "p2";
      if (q.n === 1) html += `<div class="part-banner p1"><div class="icon">${ICON_RESEARCH}</div><div><small>Part I · Items 1–30</small><strong>Research</strong></div></div>`;
      if (q.n === 31) html += `<div class="part-banner p2"><div class="icon">${ICON_GLOBE}</div><div><small>Part II · Items 31–60</small><strong>Sustainable Development and Goals</strong></div></div>`;
      const ans = state.answers[q.n];
      html += `<div class="card q ${part}${ans ? " answered" : ""}" id="q${q.n}">
        <div class="q-head"><div class="q-badge">${q.n}</div><p class="q-text">${escapeHtml(q.q)}</p></div>
        <div class="choices">`;
      q.c.forEach((choice, i) => {
        const L = LETTERS[i], checked = ans === L;
        html += `<label class="choice${checked ? " selected" : ""}">
          <input type="radio" name="q${q.n}" value="${L}"${checked ? " checked" : ""}>
          <span class="letter">${L}</span><span>${escapeHtml(choice)}</span></label>`;
      });
      html += `</div></div>`;
    });
    $("exam-fields").innerHTML = html;

    $("nav-grid").innerHTML = QS.map((q) =>
      `<button type="button" data-n="${q.n}" class="${q.n <= 30 ? "p1" : "p2"}">${q.n}</button>`).join("");
    updateProgress();
    show("exam-view");
    startTimer();
  }

  function updateProgress() {
    const n = Object.keys(state.answers).length;
    $("progress-fill").style.width = (n / 60) * 100 + "%";
    $("progress-text").textContent = `${n} of 60 answered`;
    document.querySelectorAll("#nav-grid button").forEach((b) => b.classList.toggle("done", !!state.answers[b.dataset.n]));
  }

  $("exam-form").addEventListener("change", (e) => {
    if (e.target.type !== "radio") return;
    const item = e.target.name.slice(1);
    state.answers[item] = e.target.value;
    save();
    const card = e.target.closest(".q");
    card.classList.add("answered");
    card.querySelectorAll(".choice").forEach((c) => c.classList.toggle("selected", c.querySelector("input").checked));
    updateProgress();
  });

  $("nav-toggle").addEventListener("click", () => {
    const open = $("nav-panel").classList.toggle("hidden") === false;
    $("nav-toggle").setAttribute("aria-expanded", open);
  });
  $("nav-grid").addEventListener("click", (e) => {
    const n = e.target.dataset && e.target.dataset.n;
    if (!n) return;
    $("nav-panel").classList.add("hidden");
    $("nav-toggle").setAttribute("aria-expanded", false);
    $("q" + n).scrollIntoView({ behavior: "smooth", block: "start" });
  });

  // ---------- Timer ----------
  function fmt(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  }

  function startTimer() {
    clearInterval(tickHandle);
    tick();
    tickHandle = setInterval(tick, 1000);
  }

  function tick() {
    const left = state.startedAt + DURATION_MS - Date.now();
    $("timer-text").textContent = fmt(left);
    const t = $("timer");
    t.classList.toggle("warn", left <= 10 * 60000 && left > 5 * 60000);
    t.classList.toggle("danger", left <= 5 * 60000);

    state.warned = state.warned || [];
    for (const m of WARNINGS) {
      if (left <= m * 60000 && left > 0 && !state.warned.includes(m)) {
        state.warned.push(m); save();
        toast(`${m} minute${m > 1 ? "s" : ""} left`, m <= 5 ? "danger" : "warn");
      }
    }
    if (left <= 0) {
      clearInterval(tickHandle);
      timeUp();
    }
  }

  function timeUp() {
    $("exam-fields").disabled = true;
    $("submit-btn").disabled = true;
    $("submit-note").textContent = "Time is up. Your answers are being submitted.";
    toast("Time is up! Submitting your answers…", "danger", 6000);
    submit(true);
  }

  // ---------- Start ----------
  let roster = null; // { BPE251: [names], ABC252: [...] } or null if unavailable

  async function loadRoster() {
    const { data, error } = await db.rpc("get_roster");
    if (error || !data || !data.length) {
      // Class lists not available: fall back to typed name and section
      $("roster-fields").classList.add("hidden");
      $("text-fields").classList.remove("hidden");
      return;
    }
    roster = {};
    data.forEach((r) => (roster[r.section] = roster[r.section] || []).push(r.student_name));
    $("section-select").innerHTML = `<option value="">Choose your section</option>` +
      Object.keys(roster).sort().map((s) => `<option>${escapeHtml(s)}</option>`).join("");
  }

  $("section-select").addEventListener("change", () => {
    const s = $("section-select").value, sel = $("name-select");
    sel.disabled = !s;
    sel.innerHTML = s
      ? `<option value="">Choose your name (${roster[s].length} students)</option>` +
        roster[s].map((n) => `<option>${escapeHtml(n)}</option>`).join("")
      : `<option value="">Choose your section first</option>`;
  });

  $("start-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = (roster ? $("name-select").value : $("name").value).trim().replace(/\s+/g, " ");
    const section = (roster ? $("section-select").value : $("section").value).trim().replace(/\s+/g, " ");
    if (name.length < 2 || !section) { $("start-error").textContent = roster ? "Please choose your section and your name." : "Please enter your full name and section."; return; }
    if (!confirm(`Start the exam as:\n\n${name}\n${section}\n\nThe 2-hour timer starts now.`)) return;
    $("start-btn").disabled = true;
    $("start-error").textContent = "";
    const { data, error } = await db.rpc("start_exam", { p_name: name, p_section: section });
    $("start-btn").disabled = false;
    if (error) { $("start-error").textContent = "Could not start the exam: " + error.message; return; }
    state = { attemptId: data, name, section, startedAt: Date.now(), answers: {}, warned: [] };
    save();
    renderExam();
    window.scrollTo(0, 0);
  });

  // ---------- Submit ----------
  $("submit-btn").addEventListener("click", () => {
    const blank = QS.filter((q) => !state.answers[q.n]).map((q) => q.n);
    const msg = blank.length
      ? `You left ${blank.length} item(s) blank: ${blank.slice(0, 15).join(", ")}${blank.length > 15 ? "…" : ""}.\nBlank items are marked wrong. Submit anyway?`
      : "Submit your exam? You cannot change your answers after this.";
    if (!confirm(msg)) {
      if (blank.length) $("q" + blank[0]).scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    submit(false);
  });

  async function submit(auto) {
    if (submitting) return;
    submitting = true;
    $("submit-btn").disabled = true;
    $("submit-error").textContent = "";
    const { data, error } = await db.rpc("submit_exam", { p_attempt: state.attemptId, p_answers: state.answers });
    submitting = false;
    if (error) {
      const msg = "Could not submit: " + error.message + ".";
      if (auto) {
        // Time is up: keep retrying until the connection comes back
        $("submit-error").textContent = msg + " Retrying in 10 seconds… keep this page open.";
        setTimeout(() => submit(true), 10000);
      } else {
        $("submit-btn").disabled = false;
        $("submit-error").textContent = msg + " Check your connection and try again.";
      }
      return;
    }
    clearInterval(tickHandle);
    const result = { ...data, name: state.name, section: state.section, auto };
    state = { done: result };
    save();
    renderResult(result);
  }

  // ---------- Results ----------
  function renderResult(r) {
    show("result-view");
    $("result-who").textContent = `${r.name} · ${r.section}`;
    $("score").textContent = r.score;
    const pct = r.score / r.total;
    const title = pct >= .9 ? "Outstanding work!" : pct >= .75 ? "Great job!" : pct >= .5 ? "Good effort!" : "Keep studying!";
    $("result-title").textContent = title;
    $("result-note").textContent = (r.auto ? "Submitted automatically when time ran out. " : "") + "Your score has been recorded.";
    $("p1").textContent = `${r.part1} / 30`;
    $("p2").textContent = `${r.part2} / 30`;
    const arc = $("ring-arc");
    arc.style.stroke = pct >= .75 ? "var(--accent)" : pct >= .5 ? "var(--warn)" : "var(--bad)";
    requestAnimationFrame(() => requestAnimationFrame(() => {
      arc.style.strokeDashoffset = String(402.1 * (1 - pct));
      $("p1-bar").style.width = (r.part1 / 30) * 100 + "%";
      $("p2-bar").style.width = (r.part2 / 30) * 100 + "%";
    }));
    let g = "";
    for (let i = 1; i <= 60; i++) g += `<div class="cell ${r.correct[i] ? "ok" : "no"}">${i}</div>`;
    $("item-grid").innerHTML = g;
    window.scrollTo(0, 0);
  }

  // ---------- Resume where the student left off on this device ----------
  if (state && state.done) renderResult(state.done);
  else if (state && state.attemptId) {
    if (!state.startedAt) { state.startedAt = Date.now(); save(); } // attempts begun before the timer existed
    renderExam();
  } else { show("start-view"); loadRoster(); }
})();
