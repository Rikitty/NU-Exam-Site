(function () {
  const db = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
  const QS = window.EXAM_QUESTIONS;
  const LETTERS = ["A", "B", "C", "D"];
  const STORE = "sdg-exam-v1";

  const $ = (id) => document.getElementById(id);
  const show = (id) => ["start-view", "exam-view", "result-view"].forEach((v) => $(v).classList.toggle("hidden", v !== id));

  // state = { attemptId, name, section, answers: {"1":"B",...} }
  let state = JSON.parse(localStorage.getItem(STORE) || "null");
  const save = () => localStorage.setItem(STORE, JSON.stringify(state));

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function renderExam() {
    $("who").textContent = `${state.name} · ${state.section}`;
    let html = "";
    QS.forEach((q) => {
      if (q.n === 1) html += `<h2>Part I. Research (items 1–30)</h2>`;
      if (q.n === 31) html += `<h2>Part II. Sustainable Development and Goals (items 31–60)</h2>`;
      html += `<div class="card" id="q${q.n}"><p class="q-text"><span class="q-num">${q.n}.</span>${escapeHtml(q.q)}</p>`;
      q.c.forEach((choice, i) => {
        const L = LETTERS[i];
        const checked = state.answers[q.n] === L;
        html += `<label class="choice${checked ? " selected" : ""}">
          <input type="radio" name="q${q.n}" value="${L}"${checked ? " checked" : ""}>
          <span><strong>${L}.</strong> ${escapeHtml(choice)}</span></label>`;
      });
      html += `</div>`;
    });
    $("exam-form").innerHTML = html;
    updateProgress();
    show("exam-view");
  }

  function updateProgress() {
    const n = Object.keys(state.answers).length;
    $("progress-fill").style.width = (n / 60) * 100 + "%";
    $("progress-text").textContent = `${n} / 60 answered`;
  }

  $("exam-form").addEventListener("change", (e) => {
    if (e.target.type !== "radio") return;
    const item = e.target.name.slice(1);
    state.answers[item] = e.target.value;
    save();
    e.target.closest(".card").querySelectorAll(".choice").forEach((c) =>
      c.classList.toggle("selected", c.querySelector("input").checked));
    updateProgress();
  });

  $("start-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("name").value.trim().replace(/\s+/g, " ");
    const section = $("section").value.trim().replace(/\s+/g, " ");
    if (name.length < 2 || !section) { $("start-error").textContent = "Please enter your full name and section."; return; }
    $("start-btn").disabled = true;
    $("start-error").textContent = "";
    const { data, error } = await db.rpc("start_exam", { p_name: name, p_section: section });
    $("start-btn").disabled = false;
    if (error) { $("start-error").textContent = "Could not start the exam: " + error.message; return; }
    state = { attemptId: data, name, section, answers: {} };
    save();
    renderExam();
    window.scrollTo(0, 0);
  });

  $("submit-btn").addEventListener("click", async () => {
    const answered = Object.keys(state.answers).length;
    const blank = QS.filter((q) => !state.answers[q.n]).map((q) => q.n);
    const msg = blank.length
      ? `You left ${blank.length} item(s) blank: ${blank.slice(0, 15).join(", ")}${blank.length > 15 ? "…" : ""}.\nBlank items are marked wrong. Submit anyway?`
      : "Submit your exam? You cannot change your answers after this.";
    if (!confirm(msg)) {
      if (blank.length) document.getElementById("q" + blank[0]).scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    $("submit-btn").disabled = true;
    $("submit-error").textContent = "";
    const { data, error } = await db.rpc("submit_exam", { p_attempt: state.attemptId, p_answers: state.answers });
    if (error) {
      $("submit-btn").disabled = false;
      $("submit-error").textContent = "Could not submit: " + error.message + ". Check your connection and try again.";
      return;
    }
    const result = { ...data, name: state.name, section: state.section, answered };
    localStorage.setItem(STORE, JSON.stringify({ done: result }));
    renderResult(result);
  });

  function renderResult(r) {
    $("result-who").textContent = `${r.name} · ${r.section}`;
    $("score").textContent = `${r.score} / ${r.total}`;
    $("p1").textContent = `${r.part1} / 30`;
    $("p2").textContent = `${r.part2} / 30`;
    let g = "";
    for (let i = 1; i <= 60; i++) g += `<div class="cell ${r.correct[i] ? "ok" : "no"}">${i}</div>`;
    $("item-grid").innerHTML = g;
    show("result-view");
    window.scrollTo(0, 0);
  }

  // Resume where the student left off on this device
  if (state && state.done) renderResult(state.done);
  else if (state && state.attemptId) renderExam();
  else show("start-view");
})();
