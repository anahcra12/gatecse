

(function () {
  "use strict";

  const DEFAULT_STATE = {
    xp: 0,
    level: 1,
    proficiency: 0.45,
    solvedCount: 0,
    correctCount: 0,
    totalTimeRatioSum: 0.0,
    predictedAIR: 2500,
    revisionQueue: [],
    activeChallenge: null
  };

  let state = loadState();
  let questionStartTime = null;

  document.addEventListener("DOMContentLoaded", () => {
    initNavigation();
    initMobileMenu();
    updateHeaderAndSidebarStats();
    renderPage("dashboard");
  });

  function loadState() {
    try {
      const saved = localStorage.getItem("gatequest_ai_v3_state");
      return saved ? { ...DEFAULT_STATE, ...JSON.parse(saved) } : { ...DEFAULT_STATE };
    } catch (e) {
      return { ...DEFAULT_STATE };
    }
  }

  function saveState() {
    try {
      localStorage.setItem("gatequest_ai_v3_state", JSON.stringify(state));
    } catch (e) {
      console.error("Failed to save state", e);
    }
  }

  function initNavigation() {
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const page = e.currentTarget.getAttribute("data-page");
        
        document.querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));
        e.currentTarget.classList.add("active");

        const sidebar = document.getElementById("sidebar");
        if (sidebar) sidebar.classList.remove("open");

        renderPage(page);
      });
    });
  }

  function initMobileMenu() {
    const mobileBtn = document.getElementById("mobileMenu");
    const sidebar = document.getElementById("sidebar");
    if (!mobileBtn || !sidebar) return;

    mobileBtn.addEventListener("click", () => {
      sidebar.classList.toggle("open");
    });
  }

  async function renderPage(pageKey) {
    const app = document.getElementById("app");
    const titleEl = document.getElementById("pageTitle");

    switch (pageKey) {
      case "dashboard":
        if (titleEl) titleEl.textContent = "Dashboard & Challenges";
        app.innerHTML = renderDashboardHTML();
        initDashboardEvents();
        fetchAIRPrediction();
        break;

      case "adaptive-practice":
        if (titleEl) titleEl.textContent = "AI Practice Arena";
        app.innerHTML = `<div class="card"><p>AI calculating optimal question difficulty...</p></div>`;
        await loadAdaptiveQuestion();
        break;

      case "revision":
        if (titleEl) titleEl.textContent = "Spaced Revision Queue";
        await loadRevisionQueueView();
        break;

      default:
        renderPage("dashboard");
    }
  }

  function renderDashboardHTML() {
    const hasChallenge = state.activeChallenge !== null;
    let challengeSectionHTML = "";

    if (!hasChallenge) {
      challengeSectionHTML = `
        <div class="card" style="margin-top:20px;">
          <h3>🎯 Create a Goal Challenge</h3>
          <p style="font-size:12px; color:var(--muted); margin-bottom:15px;">
            Set a 10-day or 20-day sprint, define your reward, and maintain daily progress to unlock it.
          </p>
          <div style="display:grid; gap:12px; max-width:400px;">
            <div>
              <label style="font-size:11px; font-weight:700;">CHALLENGE DURATION</label>
              <select id="challengeDays" class="option" style="margin-top:4px;">
                <option value="10">10-Day AIR Boost Sprint</option>
                <option value="20">20-Day Mastery Sprint</option>
              </select>
            </div>
            <div>
              <label style="font-size:11px; font-weight:700;">YOUR CUSTOM REWARD</label>
              <input type="text" id="challengeReward" class="option" placeholder="e.g., Buy mechanical keyboard" style="margin-top:4px;" />
            </div>
            <button class="btn btn-blue" id="createChallengeBtn">Lock In Challenge & Reward</button>
          </div>
        </div>
      `;
    } else {
      const ch = state.activeChallenge;
      const isCompleted = ch.completedDays >= ch.totalDays;

      if (isCompleted) {
        challengeSectionHTML = `
          <div class="unlocked-reward-card">
            <h2>🎉 CHALLENGE COMPLETED!</h2>
            <p>You maintained consistency for <strong>${ch.totalDays} Days</strong>!</p>
            <div class="reward-badge" style="background:#fff; font-size:15px; margin:10px 0;">
              🎁 UNLOCKED REWARD: ${ch.reward}
            </div>
            <div><button class="btn btn-primary" id="resetChallengeBtn" style="margin-top:10px;">Start New Sprint</button></div>
          </div>
        `;
      } else {
        const pct = Math.round((ch.completedDays / ch.totalDays) * 100);
        challengeSectionHTML = `
          <div class="challenge-card">
            <div style="display:flex; justify-content:space-between; align-items:flex-start;">
              <div>
                <h2>${ch.totalDays}-Day Sprint Challenge</h2>
                <p>Day ${ch.completedDays} of ${ch.totalDays} Completed</p>
              </div>
              <div class="reward-badge">🔒 REWARD: ${ch.reward}</div>
            </div>
            <div class="progress-line" style="height:8px; margin:15px 0;"><i style="width:${pct}%;"></i></div>
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <small style="color:#a0aec0;">Solve questions daily to record progress.</small>
              <button class="btn btn-blue" id="logDayBtn" ${ch.loggedToday ? "disabled" : ""}>
                ${ch.loggedToday ? "Today's Quest Completed ✓" : "Log Today's Quest"}
              </button>
            </div>
          </div>
        `;
      }
    }

    return `
      <div class="page-head">
        <div>
          <div class="eyebrow">AIR Optimization Center</div>
          <h1>GATE CSE Target Dashboard</h1>
        </div>
      </div>

      <div class="grid g4">
        <div class="card stat-card">
          <div class="stat-label">Predicted AIR</div>
          <div class="stat-value" id="airValue">#${state.predictedAIR}</div>
          <div class="stat-note">${state.predictedAIR <= 100 ? "🔥 Top 100 AIR Ready" : "⚡ Target AIR < 100"}</div>
        </div>
        <div class="card stat-card">
          <div class="stat-label">AI Competence</div>
          <div class="stat-value">${(state.proficiency * 100).toFixed(1)}%</div>
        </div>
        <div class="card stat-card">
          <div class="stat-label">Revision Queue</div>
          <div class="stat-value">${state.revisionQueue.length} Items</div>
          <div class="stat-note">↻ Weak topics</div>
        </div>
        <div class="card stat-card">
          <div class="stat-label">Total XP</div>
          <div class="stat-value">${state.xp}</div>
        </div>
      </div>

      ${challengeSectionHTML}

      <div style="margin-top:24px; display:flex; gap:12px;">
        <button class="btn btn-blue" id="startAiBtn">Start AI Practice Session</button>
        <button class="btn btn-primary" id="openRevBtn">Open Revision Queue (${state.revisionQueue.length})</button>
      </div>
    `;
  }

  function initDashboardEvents() {
    const createBtn = document.getElementById("createChallengeBtn");
    if (createBtn) {
      createBtn.addEventListener("click", () => {
        const days = parseInt(document.getElementById("challengeDays").value, 10);
        const rewardText = document.getElementById("challengeReward").value.trim();

        if (!rewardText) {
          showToast("Please write a custom reward!", "warn");
          return;
        }

        state.activeChallenge = {
          totalDays: days,
          completedDays: 0,
          reward: rewardText,
          loggedToday: false
        };

        saveState();
        renderPage("dashboard");
      });
    }

    const logDayBtn = document.getElementById("logDayBtn");
    if (logDayBtn) {
      logDayBtn.addEventListener("click", () => {
        if (!state.activeChallenge || state.activeChallenge.loggedToday) return;

        state.activeChallenge.completedDays += 1;
        state.activeChallenge.loggedToday = true;
        addXP(50);

        saveState();
        renderPage("dashboard");
      });
    }

    const resetBtn = document.getElementById("resetChallengeBtn");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        state.activeChallenge = null;
        saveState();
        renderPage("dashboard");
      });
    }

    const startAiBtn = document.getElementById("startAiBtn");
    if (startAiBtn) startAiBtn.addEventListener("click", () => renderPage("adaptive-practice"));

    const openRevBtn = document.getElementById("openRevBtn");
    if (openRevBtn) openRevBtn.addEventListener("click", () => renderPage("revision"));
  }

  async function loadAdaptiveQuestion() {
    const app = document.getElementById("app");
    try {
      const res = await fetch(`/api/adaptive-question?user_proficiency=${state.proficiency}`);
      const data = await res.json();
      const q = data.question;

      questionStartTime = Date.now();

      const optionsHTML = q.options.map((opt, idx) => `
        <button class="option" data-idx="${idx}">${opt}</button>
      `).join("");

      app.innerHTML = `
        <div class="page-head">
          <div>
            <div class="eyebrow">${q.subject} • Difficulty Target: ${(data.target_difficulty * 100).toFixed(0)}%</div>
            <h1>${q.topic}</h1>
          </div>
        </div>
        <div class="question-card">
          <h3>${q.question}</h3>
          <div class="options">${optionsHTML}</div>
          <div id="evalResult" style="margin-top:15px;"></div>
        </div>
      `;

      document.querySelectorAll(".option").forEach((btn) => {
        btn.addEventListener("click", (e) => submitAnswer(q, parseInt(e.currentTarget.getAttribute("data-idx"), 10)));
      });

    } catch (e) {
      app.innerHTML = `<div class="card"><p>Error connecting to AI backend engine.</p></div>`;
    }
  }

  async function submitAnswer(question, selectedIndex) {
    const timeSpentSec = Math.max(1, Math.round((Date.now() - questionStartTime) / 1000));
    document.querySelectorAll(".option").forEach(b => b.classList.add("disabled"));

    try {
      const res = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question_id: question.id,
          selected_index: selectedIndex,
          time_taken_sec: timeSpentSec,
          user_proficiency: state.proficiency
        })
      });

      const evalData = await res.json();

      state.proficiency = evalData.updated_proficiency;
      state.solvedCount += 1;
      if (evalData.correct) state.correctCount += 1;
      state.totalTimeRatioSum += (timeSpentSec / question.ideal_time_sec);

      if (evalData.needs_revision && !state.revisionQueue.includes(question.id)) {
        state.revisionQueue.push(question.id);
      } else if (evalData.correct && !evalData.needs_revision) {
        state.revisionQueue = state.revisionQueue.filter(id => id !== question.id);
      }

      addXP(evalData.xp_earned);
      saveState();

      const resBox = document.getElementById("evalResult");
      resBox.innerHTML = `
        <div class="card" style="background:${evalData.correct ? 'var(--green2)' : 'var(--red2)'}">
          <strong>${evalData.correct ? 'Correct Answer!' : 'Incorrect'}</strong>
          <p style="font-size:12px; margin:5px 0;">${evalData.explanation}</p>
          <small>Time: ${timeSpentSec}s (${evalData.time_analysis})</small>
          <div style="margin-top:12px;">
            <button class="btn btn-primary" id="nextAiBtn">Next Question</button>
          </div>
        </div>
      `;

      document.getElementById("nextAiBtn").addEventListener("click", () => renderPage("adaptive-practice"));

    } catch (e) {
      showToast("Evaluation failed", "warn");
    }
  }

  async function loadRevisionQueueView() {
    const app = document.getElementById("app");

    if (state.revisionQueue.length === 0) {
      app.innerHTML = `
        <div class="page-head">
          <div>
            <div class="eyebrow">Spaced Repetition</div>
            <h1>Revision Queue</h1>
          </div>
        </div>
        <div class="card">
          <h3>🎉 Revision Queue Empty!</h3>
          <p style="font-size:12px; color:var(--muted);">No weak topics currently flagged for review.</p>
        </div>
      `;
      return;
    }

    try {
      const res = await fetch("/api/revision-items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision_ids: state.revisionQueue })
      });
      const items = await res.json();

      const cardsHTML = items.map(q => `
        <div class="card" style="margin-bottom:12px; border-left:4px solid var(--orange);">
          <div style="display:flex; justify-content:space-between;">
            <strong>${q.subject}</strong>
            <small style="color:var(--muted);">Target Time: ${q.ideal_time_sec}s</small>
          </div>
          <p style="font-size:13px; margin:8px 0;">${q.question}</p>
        </div>
      `).join("");

      app.innerHTML = `
        <div class="page-head">
          <div>
            <div class="eyebrow">Targeted Review</div>
            <h1>Spaced Revision Queue (${items.length})</h1>
          </div>
        </div>
        <div>${cardsHTML}</div>
      `;

    } catch (e) {
      app.innerHTML = `<div class="card"><p>Failed to load revision items.</p></div>`;
    }
  }

  async function fetchAIRPrediction() {
    if (state.solvedCount === 0) return;

    const accuracy = state.correctCount / state.solvedCount;
    const avgTimeRatio = state.totalTimeRatioSum / state.solvedCount;
    const coverageRatio = Math.min(1.0, state.solvedCount / 10.0);

    try {
      const res = await fetch("/api/predict-air", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accuracy: accuracy,
          avg_time_ratio: avgTimeRatio,
          coverage_ratio: coverageRatio
        })
      });

      const result = await res.json();
      state.predictedAIR = result.predicted_air;
      saveState();

      const airEl = document.getElementById("airValue");
      if (airEl) airEl.textContent = `#${result.predicted_air}`;
    } catch (e) {
      console.warn("Predictor unaccessible");
    }
  }

  function updateHeaderAndSidebarStats() {
    document.getElementById("topXP").textContent = state.xp;
    document.getElementById("sidebarProficiency").textContent = `${(state.proficiency * 100).toFixed(0)}%`;
    document.getElementById("sidebarProgress").style.width = `${(state.proficiency * 100).toFixed(0)}%`;
    document.getElementById("sideLevel").textContent = `Level ${state.level} • ${state.xp} XP`;
  }

  function addXP(amount) {
    state.xp += amount;
    state.level = Math.floor(state.xp / 100) + 1;
    saveState();
    updateHeaderAndSidebarStats();
    showToast(`+${amount} XP Gained!`, "success");
  }

  function showToast(msg, type = "info") {
    const container = document.getElementById("toastContainer");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = msg;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
  }
})();