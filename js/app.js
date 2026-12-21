/* =========================================================
   Vender como loco — HR 세일즈 마스터 프로그램 : 앱 로직
   순수 HTML/CSS/JS (빌드 없음) · 데이터는 브라우저(localStorage)에 저장
   ========================================================= */
(() => {
  "use strict";

  /* ---------------- 상태 ---------------- */
  const KEY = "vcl_state_v1";
  const TEAM_COLORS = ["#ef4444", "#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#14b8a6", "#64748b"];
  const defaultState = () => ({
    mode: "learner",
    learner: null, // {name, team, code}
    progress: {},  // {c0:{quiz:80, acts:{0:true}}}
    xp: 0,
    teams: [
      { name: "1팀", color: TEAM_COLORS[0], score: 0 },
      { name: "2팀", color: TEAM_COLORS[1], score: 0 },
      { name: "3팀", color: TEAM_COLORS[2], score: 0 },
      { name: "4팀", color: TEAM_COLORS[3], score: 0 },
    ],
    code: makeCode(),
    names: "",
    builders: {},
    checks: {},
    notes: {},
  });
  function makeCode() {
    const c = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    return Array.from({ length: 4 }, () => c[Math.floor(Math.random() * c.length)]).join("");
  }
  let S;
  try { S = Object.assign(defaultState(), JSON.parse(localStorage.getItem(KEY) || "{}")); }
  catch (e) { S = defaultState(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
  const isInst = () => S.mode === "instructor";

  /* ---------------- 유틸 ---------------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const chapter = (id) => CHAPTERS.find((c) => c.id === id);
  const prog = (id) => (S.progress[id] = S.progress[id] || { quiz: null, acts: {} });
  const fmt = (n) => (isFinite(n) ? Math.round(n).toLocaleString("ko-KR") : "—");

  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2200);
  }
  function addXP(n, why) {
    if (isInst()) return;
    S.xp += n; save(); toast(`+${n} XP ${why ? "· " + why : ""}`);
    updateTools();
  }

  /* ---------------- 사운드 ---------------- */
  let actx;
  function beep(freq = 880, dur = 0.15, times = 1) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      for (let i = 0; i < times; i++) {
        const o = actx.createOscillator(), g = actx.createGain();
        o.frequency.value = freq; o.type = "triangle";
        o.connect(g); g.connect(actx.destination);
        const t0 = actx.currentTime + i * (dur + 0.08);
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.3, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.start(t0); o.stop(t0 + dur + 0.02);
      }
    } catch (e) {}
  }
  const good = () => beep(1046, 0.12, 2);
  const bad = () => beep(220, 0.25, 1);

  /* ---------------- 상단 도구 / 모드 ---------------- */
  function updateTools() {
    const tools = $("#tools");
    if (isInst()) {
      tools.innerHTML = `
        <button class="tbtn" data-tool="qr" title="학습자 참여 QR">📱 참여 QR</button>
        <button class="tbtn" data-tool="timer" title="타이머">⏱️ 타이머</button>
        <button class="tbtn" data-tool="picker" title="랜덤 뽑기">🎲 뽑기</button>
        <a class="tbtn" href="#/teams">👥 팀·점수</a>
        <button class="tbtn" data-tool="fs" title="전체화면">⛶</button>`;
    } else {
      const L = S.learner;
      tools.innerHTML = `
        ${L ? `<span class="who">🙋 ${esc(L.name)} · ${esc(L.team)}</span>` : `<a class="tbtn" href="#/join">🙋 참여하기</a>`}
        <span class="xp">⭐ ${S.xp} XP</span>
        <a class="tbtn" href="#/me">🏅 내 배지</a>`;
    }
    $("#modeSwitch").innerHTML = `
      <button class="${!isInst() ? "on" : ""}" data-mode="learner">학습자</button>
      <button class="${isInst() ? "on" : ""}" data-mode="instructor">강사</button>`;
    renderScorebar();
  }
  document.addEventListener("click", (e) => {
    const m = e.target.closest("[data-mode]");
    if (m) {
      S.mode = m.dataset.mode; save(); updateTools(); render();
      toast(isInst() ? "강사 모드: 발표·퀴즈쇼·팀 점수 도구가 켜졌습니다" : "학습자 모드");
      return;
    }
    const t = e.target.closest("[data-tool]");
    if (t) {
      const k = t.dataset.tool;
      if (k === "qr") openQR();
      else if (k === "timer") openTimer();
      else if (k === "picker") openPicker();
      else if (k === "fs") toggleFS();
    }
  });
  function toggleFS() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  }

  /* ---------------- 팀 점수판 ---------------- */
  function renderScorebar() {
    const bar = $("#scorebar");
    if (!isInst()) { bar.classList.add("hidden"); document.body.classList.remove("has-scorebar"); return; }
    bar.classList.remove("hidden"); document.body.classList.add("has-scorebar");
    const max = Math.max(1, ...S.teams.map((t) => t.score));
    bar.innerHTML = S.teams.map((t, i) => `
      <div class="team-chip" style="--c:${t.color}">
        <span class="tname">${t.score === max && t.score > 0 ? "👑 " : ""}${esc(t.name)}</span>
        <span class="tscore">${t.score}</span>
        <span class="tbtns">
          <button data-score="${i}" data-d="-1">−1</button>
          <button data-score="${i}" data-d="1">+1</button>
          <button data-score="${i}" data-d="5">+5</button>
        </span>
      </div>`).join("");
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-score]");
    if (!b) return;
    const i = +b.dataset.score, d = +b.dataset.d;
    S.teams[i].score += d; save(); renderScorebar();
    if (d > 0) beep(660 + d * 40, 0.1);
    if (location.hash.startsWith("#/teams")) render();
  });

  /* ---------------- 오버레이 ---------------- */
  function openOverlay(html, cls = "") {
    const o = $("#overlay");
    o.className = "overlay " + cls;
    o.innerHTML = `<div class="ov-box"><button class="ov-close" data-close aria-label="닫기">✕</button>${html}</div>`;
    document.body.classList.add("noscroll");
    return o;
  }
  function closeOverlay() {
    const o = $("#overlay");
    o.classList.add("hidden"); o.innerHTML = "";
    document.body.classList.remove("noscroll");
    clearInterval(timerState.iv); clearInterval(showState.iv);
    document.onkeydown = null;
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]") || e.target.id === "overlay") closeOverlay();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#overlay").classList.contains("hidden")) closeOverlay(); });

  /* ---------------- QR / 참여 ---------------- */
  function joinURL() {
    const base = location.href.split("#")[0];
    return `${base}#/join?code=${S.code}`;
  }
  function openQR() {
    const url = joinURL();
    let qr = "";
    try {
      if (window.qrcode) { const q = window.qrcode(0, "M"); q.addData(url); q.make(); qr = q.createSvgTag({ cellSize: 8, margin: 2, scalable: true }); }
    } catch (e) {}
    openOverlay(`
      <div class="qrbox">
        <h2>📱 휴대폰으로 참여하세요</h2>
        <div class="qr">${qr || `<div class="qr-fallback">QR을 불러오지 못했습니다.<br>아래 주소로 접속하세요.</div>`}</div>
        <div class="code">참여 코드 <b>${esc(S.code)}</b></div>
        <div class="url">${esc(url)}</div>
        <div class="row center">
          <button class="btn ghost" id="newCode">🔄 새 코드</button>
          <button class="btn ghost" id="copyUrl">📋 주소 복사</button>
        </div>
        <p class="muted small">학습자는 이름과 팀을 입력하고 각자 기기에서 퀴즈·활동을 합니다. 팀 점수는 강사 화면의 점수판에서 관리합니다.</p>
      </div>`, "big");
    $("#newCode").onclick = () => { S.code = makeCode(); save(); openQR(); };
    $("#copyUrl").onclick = () => { navigator.clipboard?.writeText(url); toast("주소를 복사했습니다"); };
  }

  /* ---------------- 타이머 ---------------- */
  const timerState = { total: 60, left: 60, run: false, iv: null };
  function openTimer(sec) {
    if (sec) { timerState.total = timerState.left = sec; timerState.run = false; }
    openOverlay(`
      <div class="timer">
        <div class="tdisplay" id="tdisp"></div>
        <div class="tprog"><i id="tbar"></i></div>
        <div class="row center wrap">
          ${[30, 60, 120, 180, 300, 600].map((s) => `<button class="btn ghost" data-tset="${s}">${s < 60 ? s + "초" : s / 60 + "분"}</button>`).join("")}
        </div>
        <div class="row center">
          <button class="btn big" id="tgo">▶ 시작</button>
          <button class="btn ghost big" id="treset">↺ 리셋</button>
        </div>
      </div>`, "big");
    const draw = () => {
      const m = Math.floor(timerState.left / 60), s = timerState.left % 60;
      $("#tdisp").textContent = `${m}:${String(s).padStart(2, "0")}`;
      $("#tdisp").classList.toggle("warn", timerState.left <= 10 && timerState.left > 0);
      $("#tdisp").classList.toggle("done", timerState.left === 0);
      $("#tbar").style.width = (timerState.left / timerState.total) * 100 + "%";
      $("#tgo").textContent = timerState.run ? "⏸ 일시정지" : "▶ 시작";
    };
    const tick = () => {
      if (!timerState.run) return;
      timerState.left = Math.max(0, timerState.left - 1);
      if (timerState.left <= 5 && timerState.left > 0) beep(880, 0.08);
      if (timerState.left === 0) { timerState.run = false; beep(523, 0.4, 3); }
      draw();
    };
    clearInterval(timerState.iv); timerState.iv = setInterval(tick, 1000);
    $$("[data-tset]").forEach((b) => (b.onclick = () => { timerState.total = timerState.left = +b.dataset.tset; timerState.run = false; draw(); }));
    $("#tgo").onclick = () => { if (timerState.left === 0) timerState.left = timerState.total; timerState.run = !timerState.run; draw(); };
    $("#treset").onclick = () => { timerState.left = timerState.total; timerState.run = false; draw(); };
    draw();
  }

  /* ---------------- 랜덤 뽑기 ---------------- */
  function openPicker() {
    openOverlay(`
      <div class="picker">
        <h2>🎲 랜덤 뽑기</h2>
        <div class="row center"><button class="btn" id="pickTeam">팀 뽑기</button><button class="btn" id="pickName">이름 뽑기</button></div>
        <div class="pick-result" id="pickRes">?</div>
        <label class="small muted">이름 목록 (줄바꿈 또는 쉼표로 구분, 자동 저장)</label>
        <textarea id="names" rows="4" placeholder="김민지, 이서준, 박하은 …">${esc(S.names)}</textarea>
      </div>`, "big");
    $("#names").oninput = (e) => { S.names = e.target.value; save(); };
    const spin = (list) => {
      if (!list.length) { $("#pickRes").textContent = "목록이 비었어요"; return; }
      let n = 0; const total = 18 + Math.floor(Math.random() * 8);
      const iv = setInterval(() => {
        $("#pickRes").textContent = list[n % list.length]; beep(400 + (n % 5) * 80, 0.04);
        if (++n > total) { clearInterval(iv); const w = list[Math.floor(Math.random() * list.length)]; $("#pickRes").textContent = "🎉 " + w; good(); }
      }, 70);
    };
    $("#pickTeam").onclick = () => spin(S.teams.map((t) => t.name));
    $("#pickName").onclick = () => spin(S.names.split(/[\n,]/).map((s) => s.trim()).filter(Boolean));
  }

  /* ---------------- 라우터 ---------------- */
  function parseHash() {
    const h = location.hash.replace(/^#\/?/, "");
    const [path, qs] = h.split("?");
    const parts = path.split("/").filter(Boolean);
    const q = Object.fromEntries(new URLSearchParams(qs || ""));
    return { parts, q };
  }
  function render() {
    const { parts, q } = parseHash();
    const app = $("#app");
    window.scrollTo(0, 0);
    if (parts[0] === "ch" && chapter(parts[1])) renderChapter(app, chapter(parts[1]), parts[2] || "points");
    else if (parts[0] === "join") renderJoin(app, q);
    else if (parts[0] === "teams") renderTeams(app);
    else if (parts[0] === "me") renderMe(app);
    else renderHome(app);
  }
  window.addEventListener("hashchange", render);

  /* ---------------- 홈 ---------------- */
  function chapterPct(c) {
    const p = S.progress[c.id]; if (!p) return 0;
    const parts = (c.quiz.length ? 1 : 0) + c.acts.length;
    const done = (p.quiz != null && c.quiz.length ? 1 : 0) + Object.keys(p.acts || {}).length;
    return Math.min(100, Math.round((done / Math.max(1, parts)) * 100));
  }
  function renderHome(app) {
    const L = S.learner;
    app.innerHTML = `
      <section class="hero">
        <div class="hero-text">
          <span class="pill">📘 교재 기반 · 8단계 판매 시스템</span>
          <h1>미친 듯이 팔아라 <span class="grad">Vender como loco</span></h1>
          <p>낯선 사람을 충성 고객으로 바꾸는 8단계 판매 시스템을, 강사와 학습자가 함께 <b>퀴즈 · 게임 · 롤플레이</b>로 익히는 인터랙티브 교육 사이트입니다.</p>
          <div class="row wrap">
            ${isInst()
              ? `<button class="btn big" data-tool="qr">📱 학습자 참여 QR 띄우기</button><a class="btn ghost big" href="#/teams">👥 팀 설정</a>`
              : L ? `<a class="btn big" href="#/ch/c0">▶ 학습 시작하기</a><a class="btn ghost big" href="#/me">🏅 내 배지 보기</a>`
                  : `<a class="btn big" href="#/join">🙋 이름 입력하고 참여하기</a><a class="btn ghost big" href="#/ch/c0">둘러보기</a>`}
          </div>
        </div>
        <div class="hero-funnel" aria-hidden="true">
          ${["드림 바이어", "HVCO 미끼", "리드 확보", "대부 오퍼", "트래픽", "매직 랜턴", "판매 전환", "자동화"].map((t, i) => `<div style="--i:${i}"><b>${i + 1}</b>${t}</div>`).join("")}
        </div>
      </section>

      <section class="howto">
        <div class="how ${isInst() ? "" : "dim"}"><h3>👩‍🏫 강사는</h3><ul>
          <li>상단에서 <b>강사 모드</b>로 전환</li><li><b>📱 참여 QR</b>로 학습자 입장</li>
          <li>챕터마다 <b>발표 모드</b>로 핵심 정리 설명</li><li><b>퀴즈쇼</b>·타이머·랜덤 뽑기로 진행, 하단 <b>팀 점수판</b>에 점수 부여</li></ul></div>
        <div class="how ${isInst() ? "dim" : ""}"><h3>🙋 학습자는</h3><ul>
          <li>QR로 접속해 <b>이름·팀</b> 입력</li><li>챕터별 <b>퀴즈·게임·캔버스</b> 참여</li>
          <li>퀴즈 80점 이상이면 <b>챕터 배지</b> 획득</li><li>작성한 캔버스는 자동 저장되고 <b>인쇄</b> 가능</li></ul></div>
      </section>

      <h2 class="sec-title">📚 챕터</h2>
      <section class="chapters">
        ${CHAPTERS.map((c) => {
          const pct = chapterPct(c);
          return `<a class="ch-card" href="#/ch/${c.id}" style="--c:${c.color}">
            <div class="ch-top"><span class="ch-emoji">${c.emoji}</span><span class="ch-phase">${esc(c.phase)}</span></div>
            <h3>${esc(c.title)}</h3><p>${esc(c.subtitle)}</p>
            <div class="ch-foot"><span class="muted small">${esc(c.pages)}</span>
              ${isInst() ? "" : `<span class="ring" style="--p:${pct}"><span>${pct}%</span></span>`}</div>
          </a>`;
        }).join("")}
      </section>`;
  }

  /* ---------------- 참여 ---------------- */
  function renderJoin(app, q) {
    const L = S.learner || {};
    app.innerHTML = `
      <section class="card narrow">
        <h1>🙋 수업 참여하기</h1>
        <p class="muted">강사가 보여주는 참여 코드와 내 팀을 입력하세요. 기록은 이 기기에만 저장됩니다.</p>
        <form id="joinForm" class="form">
          <label>참여 코드<input name="code" maxlength="8" value="${esc(q.code || L.code || "")}" placeholder="예) K7QX" required></label>
          <label>이름(닉네임)<input name="name" maxlength="20" value="${esc(L.name || "")}" placeholder="예) 김민지" required></label>
          <label>팀<select name="team">${S.teams.map((t) => `<option ${L.team === t.name ? "selected" : ""}>${esc(t.name)}</option>`).join("")}
            ${Array.from({ length: 8 }, (_, i) => `${i + 1}팀`).filter((n) => !S.teams.some((t) => t.name === n)).map((n) => `<option ${L.team === n ? "selected" : ""}>${n}</option>`).join("")}</select></label>
          <button class="btn big" type="submit">입장하기 →</button>
        </form>
      </section>`;
    $("#joinForm").onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      S.learner = { code: String(f.get("code")).trim().toUpperCase(), name: String(f.get("name")).trim(), team: String(f.get("team")) };
      S.mode = "learner"; save(); updateTools();
      toast(`${S.learner.name}님, 환영합니다! 🎉`);
      location.hash = "#/";
    };
  }

  /* ---------------- 팀 관리 ---------------- */
  function renderTeams(app) {
    app.innerHTML = `
      <section class="card">
        <h1>👥 팀 설정 · 점수 관리</h1>
        <p class="muted">팀 이름을 바꾸거나 팀을 추가하세요. 점수는 화면 하단 점수판에서도 조정할 수 있습니다.</p>
        <div class="team-list">
          ${S.teams.map((t, i) => `
            <div class="team-row" style="--c:${t.color}">
              <span class="dot"></span>
              <input data-tname="${i}" value="${esc(t.name)}" maxlength="16">
              <span class="tscore big">${t.score}</span>
              <button class="btn ghost" data-score="${i}" data-d="-1">−1</button>
              <button class="btn ghost" data-score="${i}" data-d="1">+1</button>
              <button class="btn ghost" data-score="${i}" data-d="10">+10</button>
              <button class="btn ghost danger" data-del="${i}" title="팀 삭제">🗑</button>
            </div>`).join("")}
        </div>
        <div class="row wrap">
          <button class="btn" id="addTeam" ${S.teams.length >= 8 ? "disabled" : ""}>＋ 팀 추가</button>
          <button class="btn ghost" id="resetScore">점수 초기화</button>
          <button class="btn ghost" id="podium">🏆 시상식 보기</button>
        </div>
      </section>`;
    $$("[data-tname]").forEach((inp) => (inp.onchange = () => { S.teams[+inp.dataset.tname].name = inp.value.trim() || `${+inp.dataset.tname + 1}팀`; save(); renderScorebar(); }));
    $$("[data-del]").forEach((b) => (b.onclick = () => { if (S.teams.length <= 2) return toast("팀은 최소 2개가 필요합니다"); if (confirm(`${S.teams[+b.dataset.del].name}을(를) 삭제할까요?`)) { S.teams.splice(+b.dataset.del, 1); save(); renderScorebar(); render(); } }));
    $("#addTeam").onclick = () => { const i = S.teams.length; S.teams.push({ name: `${i + 1}팀`, color: TEAM_COLORS[i % 8], score: 0 }); save(); renderScorebar(); render(); };
    $("#resetScore").onclick = () => { if (confirm("모든 팀 점수를 0으로 초기화할까요?")) { S.teams.forEach((t) => (t.score = 0)); save(); renderScorebar(); render(); } };
    $("#podium").onclick = openPodium;
  }
  function openPodium() {
    const r = S.teams.slice().sort((a, b) => b.score - a.score);
    openOverlay(`
      <div class="podium-wrap"><h2>🏆 시상식</h2>
        <div class="podium">
          ${[1, 0, 2].map((i) => r[i] ? `<div class="pod p${i + 1}" style="--c:${r[i].color}"><div class="medal">${["🥇", "🥈", "🥉"][i]}</div><b>${esc(r[i].name)}</b><span>${r[i].score}점</span><div class="block">${i + 1}</div></div>` : "").join("")}
        </div>
        ${r.slice(3).map((t, i) => `<p>${i + 4}위 ${esc(t.name)} — ${t.score}점</p>`).join("")}
      </div>`, "big");
    beep(523, 0.15); setTimeout(() => beep(659, 0.15), 180); setTimeout(() => beep(784, 0.3), 360);
    confetti();
  }
  function confetti() {
    const box = document.createElement("div"); box.className = "confetti";
    for (let i = 0; i < 80; i++) {
      const s = document.createElement("i");
      s.style.left = Math.random() * 100 + "vw"; s.style.background = TEAM_COLORS[i % 8];
      s.style.animationDelay = Math.random() * 0.8 + "s"; s.style.transform = `rotate(${Math.random() * 360}deg)`;
      box.appendChild(s);
    }
    document.body.appendChild(box); setTimeout(() => box.remove(), 3500);
  }

  /* ---------------- 내 배지 ---------------- */
  function renderMe(app) {
    const L = S.learner;
    app.innerHTML = `
      <section class="card">
        <h1>🏅 ${L ? esc(L.name) + "님의" : "나의"} 학습 현황</h1>
        <p class="muted">${L ? `${esc(L.team)} · 참여 코드 ${esc(L.code)}` : `<a href="#/join">이름을 입력하고 참여</a>하면 기록이 표시됩니다.`} · 총 <b>⭐ ${S.xp} XP</b></p>
        <div class="badges">
          ${CHAPTERS.map((c) => {
            const p = S.progress[c.id]; const pct = chapterPct(c);
            const earned = c.quiz.length ? p && p.quiz >= 80 : pct === 100;
            return `<a href="#/ch/${c.id}" class="badge ${earned ? "earned" : ""}" style="--c:${c.color}">
              <span class="bemoji">${c.emoji}</span><b>${esc(c.phase)}</b><small>${esc(c.title)}</small>
              <span class="small">${c.quiz.length ? `퀴즈 ${p && p.quiz != null ? p.quiz + "점" : "—"} · ` : ""}진행 ${pct}%</span></a>`;
          }).join("")}
        </div>
        <div class="row"><button class="btn ghost danger" id="resetMe">내 기록 초기화</button></div>
      </section>`;
    $("#resetMe").onclick = () => { if (confirm("이 기기의 내 학습 기록(진행·XP·작성 내용)을 모두 지울까요?")) { S.progress = {}; S.xp = 0; S.builders = {}; S.checks = {}; S.notes = {}; save(); updateTools(); render(); } };
  }

  /* ---------------- 챕터 ---------------- */
  const TABS = [["points", "📌 핵심 정리"], ["quiz", "❓ 퀴즈"], ["acts", "🎮 활동"], ["discuss", "💬 토론"]];
  function renderChapter(app, c, tab) {
    const idx = CHAPTERS.indexOf(c);
    const prev = CHAPTERS[idx - 1], next = CHAPTERS[idx + 1];
    const tabs = TABS.filter(([k]) => k !== "quiz" || c.quiz.length);
    if (!tabs.some(([k]) => k === tab)) tab = "points";
    app.innerHTML = `
      <section class="ch-head" style="--c:${c.color}">
        <div class="crumbs"><a href="#/">홈</a> › ${esc(c.phase)}</div>
        <div class="ch-title"><span class="ch-emoji big">${c.emoji}</span>
          <div><span class="ch-phase">${esc(c.phase)} · ${esc(c.pages)}</span><h1>${esc(c.title)}</h1><p>${esc(c.subtitle)}</p></div></div>
        <div class="goal">🎯 학습 목표: ${esc(c.goal)}</div>
        <nav class="tabs">${tabs.map(([k, l]) => `<a href="#/ch/${c.id}/${k}" class="${k === tab ? "on" : ""}">${l}</a>`).join("")}</nav>
      </section>
      <section id="tabBody" class="tab-body"></section>
      <nav class="pager">
        ${prev ? `<a class="btn ghost" href="#/ch/${prev.id}">← ${esc(prev.phase)} ${esc(prev.title)}</a>` : "<span></span>"}
        ${next ? `<a class="btn" href="#/ch/${next.id}">${esc(next.phase)} ${esc(next.title)} →</a>` : `<a class="btn" href="#/me">🏅 학습 현황 보기</a>`}
      </nav>`;
    const body = $("#tabBody");
    if (tab === "points") renderPoints(body, c);
    else if (tab === "quiz") renderQuizTab(body, c);
    else if (tab === "acts") renderActs(body, c);
    else renderDiscuss(body, c);
  }

  /* --- 핵심 정리 --- */
  function renderPoints(body, c) {
    body.innerHTML = `
      ${isInst() ? `<div class="inst-bar"><button class="btn" id="present">🖥️ 발표 모드로 보기</button><span class="muted small">← → 키로 넘기기, Esc 닫기</span></div>` : `<p class="muted small">카드를 눌러 뒤집으며 읽어 보세요. 모두 열면 XP를 받아요!</p>`}
      <div class="points">
        ${c.points.map((p, i) => `
          <button class="point ${isInst() ? "open" : ""}" data-pt="${i}" style="--c:${c.color}">
            <span class="pnum">${String(i + 1).padStart(2, "0")}</span>
            <b>${esc(p.t)}</b>
            <span class="pd">${esc(p.d)}</span>
            <span class="tap">${isInst() ? "" : "눌러서 펼치기 ▾"}</span>
          </button>`).join("")}
      </div>`;
    const opened = new Set();
    $$(".point", body).forEach((el) => (el.onclick = () => {
      if (isInst()) return openPresent(c, +el.dataset.pt);
      el.classList.toggle("open"); opened.add(el.dataset.pt);
      if (opened.size === c.points.length && !prog(c.id).pointsRead) { prog(c.id).pointsRead = true; addXP(10, "핵심 정리 완독"); }
    }));
    const pb = $("#present"); if (pb) pb.onclick = () => openPresent(c, 0);
  }
  function openPresent(c, i) {
    const draw = () => {
      const p = c.points[i];
      openOverlay(`
        <div class="present" style="--c:${c.color}">
          <div class="pmeta">${c.emoji} ${esc(c.phase)} · ${esc(c.title)} <span>${i + 1} / ${c.points.length}</span></div>
          <h2>${esc(p.t)}</h2><p>${esc(p.d)}</p>
          <div class="pnav"><button class="btn ghost big" id="pp" ${i === 0 ? "disabled" : ""}>←</button>
            <div class="dots">${c.points.map((_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("")}</div>
            <button class="btn big" id="pn">${i === c.points.length - 1 ? "끝 ✓" : "→"}</button></div>
        </div>`, "full");
      $("#pp").onclick = () => { if (i > 0) { i--; draw(); } };
      $("#pn").onclick = () => { if (i < c.points.length - 1) { i++; draw(); } else closeOverlay(); };
      document.onkeydown = (e) => {
        if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); $("#pn")?.click(); }
        if (e.key === "ArrowLeft") $("#pp")?.click();
      };
    };
    draw();
  }

  /* --- 퀴즈 --- */
  function renderQuizTab(body, c) {
    body.innerHTML = `
      ${isInst() ? `<div class="inst-bar"><button class="btn" id="qshow">🎤 퀴즈쇼 시작 (팀 대항)</button><span class="muted small">대형 화면에 문제를 띄우고, 맞힌 팀에 점수를 줍니다.</span></div>` : ""}
      <div id="quizBox"></div>`;
    runQuiz($("#quizBox"), c.quiz, (score) => {
      const p = prog(c.id); const first = p.quiz == null;
      p.quiz = Math.max(p.quiz || 0, score); save();
      if (first) addXP(Math.round(score / 2), "퀴즈 완료");
      if (score >= 80) { toast(`🏅 ${c.phase} 배지 획득!`); confetti(); }
    });
    const qs = $("#qshow"); if (qs) qs.onclick = () => openQuizShow(c.quiz, `${c.emoji} ${c.phase} 퀴즈쇼`);
  }
  function runQuiz(box, qs, onDone) {
    let i = 0, right = 0;
    const order = qs.map((q) => ({ ...q, map: shuffle(q.o.map((_, k) => k)) }));
    const draw = () => {
      if (i >= order.length) {
        const score = Math.round((right / order.length) * 100);
        box.innerHTML = `<div class="card quiz-end"><div class="bigscore">${score}점</div>
          <p>${order.length}문제 중 ${right}문제 정답 ${score >= 80 ? "🏅 훌륭해요!" : score >= 60 ? "👍 조금만 더!" : "📖 핵심 정리를 다시 보고 도전!"}</p>
          <button class="btn" id="again">다시 풀기</button></div>`;
        $("#again", box).onclick = () => runQuiz(box, qs, onDone);
        onDone && onDone(score); return;
      }
      const q = order[i];
      box.innerHTML = `<div class="card quiz">
        <div class="qhead"><span>문제 ${i + 1} / ${order.length}</span><span class="qbar"><i style="width:${(i / order.length) * 100}%"></i></span></div>
        <h2>${esc(q.q)}</h2>
        <div class="opts">${q.map.map((k, n) => `<button class="opt" data-k="${k}"><span class="ol">${"ABCD"[n]}</span>${esc(q.o[k])}</button>`).join("")}</div>
        <div class="feedback" id="fb"></div></div>`;
      $$(".opt", box).forEach((b) => (b.onclick = () => {
        if (box.dataset.locked === "1") return; box.dataset.locked = "1";
        const ok = +b.dataset.k === q.a;
        if (ok) { right++; good(); } else bad();
        $$(".opt", box).forEach((x) => { x.disabled = true; if (+x.dataset.k === q.a) x.classList.add("right"); });
        if (!ok) b.classList.add("wrong");
        $("#fb", box).innerHTML = `<div class="${ok ? "ok" : "no"}">${ok ? "⭕ 정답!" : "❌ 아쉬워요"} <span>${esc(q.e)}</span></div>
          <button class="btn" id="nextQ">${i === order.length - 1 ? "결과 보기" : "다음 문제 →"}</button>`;
        $("#nextQ", box).onclick = () => { i++; box.dataset.locked = "0"; draw(); };
      }));
    };
    box.dataset.locked = "0"; draw();
  }

  const showState = { iv: null };
  function openQuizShow(qs, title) {
    let i = 0;
    const order = qs.map((q) => ({ ...q, map: shuffle(q.o.map((_, k) => k)) }));
    const draw = () => {
      clearInterval(showState.iv);
      if (i >= order.length) { closeOverlay(); openPodium(); return; }
      const q = order[i]; let left = 20;
      openOverlay(`
        <div class="qshow">
          <div class="pmeta">${esc(title)} <span>${i + 1} / ${order.length}</span></div>
          <div class="qtimer"><i id="qtb"></i><b id="qtn">20</b></div>
          <h2>${esc(q.q)}</h2>
          <div class="tiles">${q.map.map((k, n) => `<div class="tile t${n}" data-k="${k}"><span>${"ABCD"[n]}</span>${esc(q.o[k])}</div>`).join("")}</div>
          <div class="reveal" id="rev"><button class="btn big" id="showAns">👀 정답 공개</button></div>
        </div>`, "full");
      showState.iv = setInterval(() => {
        left--; const n = $("#qtn"); if (!n) return clearInterval(showState.iv);
        n.textContent = Math.max(0, left); $("#qtb").style.width = (Math.max(0, left) / 20) * 100 + "%";
        if (left <= 5 && left > 0) beep(880, 0.06);
        if (left === 0) { clearInterval(showState.iv); beep(330, 0.4); }
      }, 1000);
      $("#showAns").onclick = () => {
        clearInterval(showState.iv); good();
        $$(".tile").forEach((t) => t.classList.add(+t.dataset.k === q.a ? "right" : "fade"));
        $("#rev").innerHTML = `<p class="exp">💡 ${esc(q.e)}</p>
          <div class="award"><span>맞힌 팀에 +10점:</span>${S.teams.map((t, k) => `<button class="tbtn2" style="--c:${t.color}" data-aw="${k}">${esc(t.name)}</button>`).join("")}</div>
          <button class="btn big" id="nq">${i === order.length - 1 ? "🏆 시상식" : "다음 문제 →"}</button>`;
        $$("[data-aw]").forEach((b) => (b.onclick = () => {
          const k = +b.dataset.aw; S.teams[k].score += 10; save(); renderScorebar();
          b.classList.add("given"); b.textContent = `${S.teams[k].name} ✓ (${S.teams[k].score})`; beep(784, 0.1, 2);
        }));
        $("#nq").onclick = () => { i++; draw(); };
      };
    };
    draw();
  }

  /* --- 토론 --- */
  function renderDiscuss(body, c) {
    body.innerHTML = `
      ${isInst() ? `<div class="inst-bar"><button class="btn" data-quick="300">⏱️ 토론 5분</button><button class="btn ghost" data-tool="picker">🎲 발표 팀 뽑기</button></div>` : ""}
      <div class="discuss">
        ${c.discuss.map((d, i) => {
          const k = `${c.id}_${i}`;
          return `<div class="card dq" style="--c:${c.color}"><span class="dnum">Q${i + 1}</span><h3>${esc(d)}</h3>
            ${isInst() ? "" : `<textarea data-note="${k}" rows="3" placeholder="우리 팀의 생각을 메모하세요 (자동 저장)">${esc(S.notes[k] || "")}</textarea>`}</div>`;
        }).join("")}
      </div>`;
    $$("[data-note]", body).forEach((t) => (t.oninput = () => { S.notes[t.dataset.note] = t.value; save(); }));
    $$("[data-quick]", body).forEach((b) => (b.onclick = () => openTimer(+b.dataset.quick)));
  }

  /* --- 활동 --- */
  function renderActs(body, c) {
    body.innerHTML = c.acts.map((a, i) => `
      <article class="card act" id="act${i}" style="--c:${c.color}">
        <div class="act-head"><h2>${esc(a.title)}</h2>${prog(c.id).acts[i] ? `<span class="done-tag">✓ 완료</span>` : ""}</div>
        <p class="muted">${esc(a.desc || "")}</p>
        <div class="act-body"></div>
      </article>`).join("");
    c.acts.forEach((a, i) => {
      const el = $(`#act${i} .act-body`, body);
      const done = (xp = 15) => {
        const p = prog(c.id);
        if (!p.acts[i]) { p.acts[i] = true; save(); addXP(xp, "활동 완료"); const h = $(`#act${i} .act-head`, body); if (h && !$(".done-tag", h)) h.insertAdjacentHTML("beforeend", `<span class="done-tag">✓ 완료</span>`); }
      };
      const fn = ACT[a.type]; if (fn) fn(el, a, done, c);
    });
  }

  const ACT = {
    /* 분류 게임 */
    sort(el, a, done) {
      const items = shuffle(a.items.map((it, k) => ({ ...it, k })));
      const place = {}; let sel = null;
      const draw = (checked) => {
        el.innerHTML = `
          <div class="pool">${items.filter((it) => place[it.k] == null).map((it) => `<button class="chip ${sel === it.k ? "sel" : ""}" data-it="${it.k}">${esc(it.t)}</button>`).join("") || `<span class="muted small">모든 카드를 배치했어요. 채점해 보세요!</span>`}</div>
          <div class="buckets" style="--n:${a.buckets.length}">
            ${a.buckets.map((b, bi) => `<div class="bucket ${sel != null ? "ready" : ""}" data-b="${bi}"><h4>${esc(b)}</h4>
              ${items.filter((it) => place[it.k] === bi).map((it) => `<button class="chip placed ${checked ? (it.b === bi ? "right" : "wrong") : ""}" data-back="${it.k}">${esc(it.t)}</button>`).join("")}</div>`).join("")}
          </div>
          <div class="row"><button class="btn" id="chk" ${Object.keys(place).length < items.length ? "disabled" : ""}>채점하기</button><button class="btn ghost" id="rst">다시</button><span class="result" id="res"></span></div>`;
        $$("[data-it]", el).forEach((b) => (b.onclick = () => { sel = sel === +b.dataset.it ? null : +b.dataset.it; draw(); }));
        $$("[data-b]", el).forEach((b) => (b.onclick = (e) => { if (e.target.closest("[data-back]")) return; if (sel == null) return; place[sel] = +b.dataset.b; sel = null; beep(600, 0.04); draw(); }));
        $$("[data-back]", el).forEach((b) => (b.onclick = () => { delete place[+b.dataset.back]; draw(); }));
        $("#rst", el).onclick = () => { Object.keys(place).forEach((k) => delete place[k]); sel = null; draw(); };
        $("#chk", el).onclick = () => {
          const right = items.filter((it) => place[it.k] === it.b).length;
          draw(true);
          $("#res", el).innerHTML = `${right} / ${items.length} 정답 ${right === items.length ? "🎉 완벽!" : "— 빨간 카드를 눌러 다시 옮겨 보세요"}`;
          if (right === items.length) { good(); done(); } else bad();
        };
      };
      draw();
    },

    /* 순서 맞추기 */
    order(el, a, done) {
      let list = shuffle(a.items.map((t, k) => ({ t, k })));
      if (list.every((x, i) => x.k === i)) list.reverse();
      let dragK = null;
      const draw = (checked) => {
        el.innerHTML = `<ol class="olist">${list.map((x, i) => `
          <li draggable="true" data-i="${i}" class="${checked ? (x.k === i ? "right" : "wrong") : ""}">
            <span class="handle">⋮⋮</span><span class="otext">${esc(x.t)}</span>
            <span class="obtns"><button data-up="${i}" ${i === 0 ? "disabled" : ""} aria-label="위로">▲</button><button data-dn="${i}" ${i === list.length - 1 ? "disabled" : ""} aria-label="아래로">▼</button></span>
          </li>`).join("")}</ol>
          <div class="row"><button class="btn" id="chk">정답 확인</button><button class="btn ghost" id="shf">섞기</button><span class="result" id="res"></span></div>`;
        const mv = (i, j) => { const [x] = list.splice(i, 1); list.splice(j, 0, x); beep(500, 0.03); draw(); };
        $$("[data-up]", el).forEach((b) => (b.onclick = () => mv(+b.dataset.up, +b.dataset.up - 1)));
        $$("[data-dn]", el).forEach((b) => (b.onclick = () => mv(+b.dataset.dn, +b.dataset.dn + 1)));
        $$("li", el).forEach((li) => {
          li.ondragstart = () => { dragK = +li.dataset.i; li.classList.add("drag"); };
          li.ondragover = (e) => e.preventDefault();
          li.ondrop = (e) => { e.preventDefault(); if (dragK != null) mv(dragK, +li.dataset.i); dragK = null; };
        });
        $("#shf", el).onclick = () => { list = shuffle(list); draw(); };
        $("#chk", el).onclick = () => {
          const right = list.filter((x, i) => x.k === i).length;
          draw(true);
          $("#res", el).textContent = `${right} / ${list.length} 자리 정답 ${right === list.length ? "🎉 완벽!" : ""}`;
          if (right === list.length) { good(); done(); } else bad();
        };
      };
      draw();
    },

    /* A/B 고르기 */
    pick(el, a, done) {
      let i = 0, right = 0;
      const rounds = shuffle(a.rounds);
      const draw = () => {
        if (i >= rounds.length) {
          el.innerHTML = `<div class="pick-end"><b>${right} / ${rounds.length}</b> 정답! ${right === rounds.length ? "🔥 카피 감각 최고!" : ""}<button class="btn ghost" id="again">다시 하기</button></div>`;
          $("#again", el).onclick = () => { i = 0; right = 0; draw(); };
          if (right >= rounds.length - 1) done(); return;
        }
        const r = rounds[i];
        el.innerHTML = `<div class="vs-head">라운드 ${i + 1} / ${rounds.length}</div>
          <div class="vs">${[r.a, r.b].map((t, k) => `<button class="vs-card" data-v="${k}"><span>${"AB"[k]}</span>${esc(t)}</button>`).join(`<div class="vs-mid">VS</div>`)}</div>
          <div class="feedback" id="fb"></div>`;
        $$("[data-v]", el).forEach((b) => (b.onclick = () => {
          if ($("#fb", el).innerHTML) return;
          const ok = +b.dataset.v === r.ans; if (ok) { right++; good(); } else bad();
          $$("[data-v]", el).forEach((x) => x.classList.add(+x.dataset.v === r.ans ? "right" : "fade"));
          $("#fb", el).innerHTML = `<div class="${ok ? "ok" : "no"}">${ok ? "⭕ 정답!" : "❌ 반대예요"} <span>${esc(r.why)}</span></div><button class="btn" id="nx">다음 →</button>`;
          $("#nx", el).onclick = () => { i++; draw(); };
        }));
      };
      draw();
    },

    /* 캔버스(빌더) */
    builder(el, a, done) {
      const data = (S.builders[a.id] = S.builders[a.id] || {});
      el.innerHTML = `
        <div class="builder ${a.templates ? "with-out" : ""}">
          <div class="bfields">${a.fields.map((f) => `<label><span>${esc(f.label)}</span>
            ${f.long ? `<textarea data-f="${f.k}" rows="4" placeholder="${esc(f.ph)}">${esc(data[f.k] || "")}</textarea>` : `<input data-f="${f.k}" placeholder="${esc(f.ph)}" value="${esc(data[f.k] || "")}">`}</label>`).join("")}</div>
          ${a.templates ? `<div class="bout"><h4>✨ 완성된 헤드라인</h4><ol id="outs"></ol></div>` : ""}
        </div>
        <div class="row"><button class="btn" id="bprint">🖨️ 인쇄</button><button class="btn ghost" id="bcopy">📋 텍스트 복사</button><button class="btn ghost danger" id="bclear">지우기</button><span class="muted small">입력 내용은 이 기기에 자동 저장됩니다.</span></div>`;
      const outs = () => {
        if (!a.templates) return;
        $("#outs", el).innerHTML = a.templates.map((t) => `<li>${esc(t.replace(/\{(\w+)\}/g, (_, k) => data[k] || `[${(a.fields.find((f) => f.k === k) || {}).label || k}]`))}</li>`).join("");
      };
      const check = () => { const filled = a.fields.filter((f) => (data[f.k] || "").trim()).length; if (filled >= Math.ceil(a.fields.length * 0.7)) done(20); };
      $$("[data-f]", el).forEach((inp) => (inp.oninput = () => { data[inp.dataset.f] = inp.value; save(); outs(); }));
      $$("[data-f]", el).forEach((inp) => (inp.onchange = check));
      const asText = () => a.fields.map((f) => `${f.label}\n  ${data[f.k] || ""}`).join("\n") + (a.templates ? "\n\n" + $$("#outs li", el).map((l) => "• " + l.textContent).join("\n") : "");
      $("#bcopy", el).onclick = () => { navigator.clipboard?.writeText(`${a.title}\n\n${asText()}`); toast("복사했습니다"); };
      $("#bclear", el).onclick = () => { if (confirm("입력한 내용을 지울까요?")) { S.builders[a.id] = {}; save(); ACT.builder(el, a, done); } };
      $("#bprint", el).onclick = () => printSheet(a.title, a.fields.map((f) => [f.label, data[f.k] || ""]), a.templates ? $$("#outs li", el).map((l) => l.textContent) : null);
      outs();
    },

    /* 체크리스트 */
    checklist(el, a, done) {
      const key = a.title; const st = (S.checks[key] = S.checks[key] || {});
      const draw = () => {
        const n = a.items.filter((_, i) => st[i]).length;
        el.innerHTML = `<div class="cprog"><i style="width:${(n / a.items.length) * 100}%"></i><span>${n} / ${a.items.length}</span></div>
          <ul class="clist">${a.items.map((t, i) => `<li><label><input type="checkbox" data-c="${i}" ${st[i] ? "checked" : ""}> <span>${esc(t)}</span></label></li>`).join("")}</ul>`;
        $$("[data-c]", el).forEach((cb) => (cb.onchange = () => { st[cb.dataset.c] = cb.checked; save(); if (cb.checked) beep(700, 0.04); draw(); }));
        if (n === a.items.length) done();
      };
      draw();
    },

    /* 계산기 */
    calc(el, a, done) {
      if (a.id === "timevalue") {
        el.innerHTML = `<div class="calc">
          <label>주간 수입 (원)<input type="number" id="inc" value="1500000" min="0" step="10000"></label>
          <label>주간 근무시간<input type="number" id="hrs" value="45" min="1"></label>
          <label>위임할 일의 시급 (원)<input type="number" id="del" value="15000" min="0" step="1000"></label>
          <div class="calc-out" id="out"></div></div>`;
        const f = () => {
          const inc = +$("#inc", el).value, hrs = +$("#hrs", el).value, d = +$("#del", el).value;
          const rate = inc / hrs, save1 = rate - d;
          $("#out", el).innerHTML = `
            <div class="stat"><small>내 시간의 가치</small><b>${fmt(rate)}원/시간</b></div>
            <div class="stat ${save1 > 0 ? "pos" : "neg"}"><small>그 일을 직접 할 때 잃는 가치</small><b>${save1 > 0 ? fmt(save1) + "원/시간" : "없음"}</b></div>
            <p>${save1 > 0 ? `👉 시급 ${fmt(d)}원짜리 일은 <b>위임</b>하고, 그 시간을 4% 고수익 활동에 쓰세요. 주 5시간만 위임해도 <b>주 ${fmt(save1 * 5)}원</b>의 가치를 되찾습니다.` : "👉 이 일은 직접 하는 것이 합리적일 수 있습니다."}</p>`;
        };
        $$("input", el).forEach((i) => (i.oninput = () => { f(); done(10); })); f();
      } else if (a.id === "unit") {
        el.innerHTML = `<div class="calc">
          <label>평균 판매가 (원)<input type="number" id="price" value="300000" step="10000"></label>
          <label>판매 1건당 원가 (원)<input type="number" id="cogs" value="120000" step="10000"></label>
          <label>고객 1명당 평균 구매 횟수<input type="number" id="freq" value="3" step="0.5" min="1"></label>
          <label>월 광고비 (원)<input type="number" id="ad" value="2000000" step="100000"></label>
          <label>광고로 얻은 월 신규 고객 수<input type="number" id="cust" value="20" min="0"></label>
          <div class="calc-out" id="out"></div></div>`;
        const f = () => {
          const price = +$("#price", el).value, cogs = +$("#cogs", el).value, freq = +$("#freq", el).value, ad = +$("#ad", el).value, cust = +$("#cust", el).value;
          const ltv = (price - cogs) * freq, cpa = cust > 0 ? ad / cust : Infinity, ratio = ltv / cpa;
          const verdict = !isFinite(cpa) ? "고객 수를 입력하세요." : ratio >= 3 ? "🚀 매우 건강합니다! 광고를 공격적으로 확장할 근거가 있어요." : ratio >= 1 ? "🙂 이익은 나지만 여유가 적어요. 오퍼·전환율을 개선하세요." : "🚨 고객을 얻을수록 손해입니다. 오퍼·타깃·메시지를 점검하세요.";
          $("#out", el).innerHTML = `
            <div class="stat"><small>LTV (고객 생애 이익)</small><b>${fmt(ltv)}원</b></div>
            <div class="stat"><small>CPA (고객 획득 비용)</small><b>${isFinite(cpa) ? fmt(cpa) + "원" : "—"}</b></div>
            <div class="stat ${ratio >= 1 ? "pos" : "neg"}"><small>LTV ÷ CPA</small><b>${isFinite(ratio) ? ratio.toFixed(1) + "배" : "—"}</b></div>
            <div class="stat"><small>손익분기 최대 CPA</small><b>${fmt(ltv)}원</b></div>
            <p>${verdict}</p>`;
        };
        $$("input", el).forEach((i) => (i.oninput = () => { f(); done(10); })); f();
      }
    },

    /* 매직 랜턴 설계 */
    lantern(el, a, done) {
      const d = (S.builders.lantern = S.builders.lantern || {});
      const keys = ["s1", "s2", "s3", "s4"];
      el.innerHTML = `<div class="lantern">
          <label class="lend">😟 현재 상태 (Before)<input data-l="before" placeholder="예) 언론 노출이 전혀 없는 무명 스타트업" value="${esc(d.before || "")}"></label>
          <div class="lsteps">${keys.map((k, i) => `<label class="lstep"><span>단계 ${i + 1} 무료 가치</span><input data-l="${k}" placeholder="${["예) 무료 보고서(HVCO)", "예) 채널 점검 체크리스트", "예) 하지 말아야 할 11가지 영상", "예) 아웃리치 템플릿"][i]}" value="${esc(d[k] || "")}"></label>`).join("")}</div>
          <label class="lend">🤩 원하는 상태 (After)<input data-l="after" placeholder="예) 주요 매체에 소개되고 신뢰 로고를 확보" value="${esc(d.after || "")}"></label>
          <div class="meters">
            <div><small>고객의 회의감</small><div class="meter"><i id="mSk"></i></div></div>
            <div><small>신뢰 · 구매 욕구</small><div class="meter trust"><i id="mTr"></i></div></div>
          </div>
          <p class="muted small" id="lmsg"></p>
          <div class="row"><button class="btn" id="lprint">🖨️ 인쇄</button></div></div>`;
      const upd = () => {
        const n = keys.filter((k) => (d[k] || "").trim()).length;
        $("#mSk", el).style.width = 90 - n * 20 + "%"; $("#mTr", el).style.width = 10 + n * 22 + "%";
        $("#lmsg", el).textContent = n === 4 ? "🔥 ‘닥치고 내 돈 가져가!’ 상태 — 이제 세일즈 콜이 따뜻해집니다." : `단계를 ${4 - n}개 더 채우면 고객이 준비됩니다.`;
        if (n === 4 && (d.before || "").trim() && (d.after || "").trim()) done(20);
      };
      $$("[data-l]", el).forEach((i) => (i.oninput = () => { d[i.dataset.l] = i.value; save(); upd(); }));
      $("#lprint", el).onclick = () => printSheet(a.title, [["현재 상태", d.before || ""], ...keys.map((k, i) => [`단계 ${i + 1}`, d[k] || ""]), ["원하는 상태", d.after || ""]]);
      upd();
    },

    /* 롤플레이 시나리오 */
    scenario(el, a, done) {
      let node = SCENARIO.start, pts = 0, max = 0; const log = [];
      const draw = () => {
        if (node === "end") {
          const pct = Math.round((pts / max) * 100);
          el.innerHTML = `<div class="chat">${log.join("")}</div>
            <div class="sc-end"><div class="bigscore">${pct}점</div>
            <p>${pct >= 90 ? "🩺 명의(名醫) 세일즈! 진단 → 처방 → 침묵까지 완벽해요." : pct >= 60 ? "👍 좋아요. 처방을 서두른 순간을 되짚어 보세요." : "📖 ‘의사처럼 판매하기’ 7단계를 다시 보고 도전!"}</p>
            <button class="btn" id="again">다시 하기</button></div>`;
          $("#again", el).onclick = () => ACT.scenario(el, a, done);
          if (pct >= 60) done(25); return;
        }
        const n = SCENARIO.nodes[node]; max += 2;
        el.innerHTML = `${log.length ? "" : `<p class="sc-intro">📋 ${esc(SCENARIO.intro)}</p>`}
          <div class="chat">${log.join("")}<div class="bubble cust"><b>김 대표</b>${esc(n.c)}</div></div>
          <div class="sc-opts">${shuffle(n.opts.map((o, k) => ({ ...o, k }))).map((o) => `<button class="sc-opt" data-o="${o.k}">💬 ${esc(o.t)}</button>`).join("")}</div>`;
        $$("[data-o]", el).forEach((b) => (b.onclick = () => {
          const o = n.opts[+b.dataset.o]; pts += o.p;
          o.p === 2 ? good() : bad();
          log.push(`<div class="bubble cust"><b>김 대표</b>${esc(n.c)}</div><div class="bubble me"><b>나</b>${esc(o.t)}</div><div class="coach ${o.p === 2 ? "ok" : o.p === 1 ? "meh" : "no"}">🧑‍🏫 코치: ${esc(o.f)} <em>(+${o.p})</em></div>`);
          node = o.n; draw();
        }));
      };
      draw();
    },

    /* 롤플레이 카드 */
    roleplay(el, a, done) {
      let showHidden = false, p = null;
      const draw = () => {
        el.innerHTML = `<div class="row"><button class="btn" id="draw">🃏 고객 카드 뽑기</button><button class="btn ghost" id="t5">⏱️ 5분 타이머</button></div>
          ${p ? `<div class="rp-card">
            <div class="rp-who">👤 ${esc(p.who)}</div>
            <div class="rp-grid"><div><small>고민(공개)</small>${esc(p.pain)}</div><div><small>원하는 것(공개)</small>${esc(p.goal)}</div></div>
            <button class="btn ghost" id="hid">${showHidden ? "🙈 숨은 정보 가리기" : "🔒 고객 역만 보기: 숨은 정보"}</button>
            ${showHidden ? `<div class="rp-hidden"><div><small>숨은 사정</small>${esc(p.hidden)}</div><div><small>예상 반론</small>${esc(p.objection)}</div></div>` : ""}
            <p class="muted small">영업 역은 7단계(왜 → 목표 → 시인 → 가치 → 약속 → 처방 → 클로징)로 대화하세요. 관찰자는 ‘진단 전에 처방했는지’ 체크!</p></div>` : ""}`;
        $("#draw", el).onclick = () => { p = PERSONAS[Math.floor(Math.random() * PERSONAS.length)]; showHidden = false; beep(600, 0.08, 2); draw(); done(10); };
        $("#t5", el).onclick = () => openTimer(300);
        const h = $("#hid", el); if (h) h.onclick = () => { showHidden = !showHidden; draw(); };
      };
      draw();
    },

    /* 골든벨 */
    goldenbell(el, a, done) {
      const pool = CHAPTERS.flatMap((c) => c.quiz.map((q) => ({ ...q, q: `[${c.phase}] ${q.q}` })));
      el.innerHTML = `<div class="row">${isInst() ? `<button class="btn" id="gbShow">🔔 골든벨 퀴즈쇼 (대형 화면)</button>` : ""}<button class="btn ${isInst() ? "ghost" : ""}" id="gbSelf">✏️ 혼자 풀기</button></div><div id="gbBox"></div>`;
      const gs = $("#gbShow", el); if (gs) gs.onclick = () => openQuizShow(shuffle(pool).slice(0, 10), "🔔 도전! 골든벨");
      $("#gbSelf", el).onclick = () => runQuiz($("#gbBox", el), shuffle(pool).slice(0, 10), (s) => { if (s >= 70) done(30); if (s >= 90) confetti(); });
    },
  };

  /* ---------------- 인쇄 ---------------- */
  function printSheet(title, rows, extra) {
    const L = S.learner;
    const w = window.open("", "_blank");
    if (!w) return toast("팝업이 차단되었습니다. 팝업을 허용해 주세요.");
    w.document.write(`<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)}</title>
      <style>body{font-family:'Pretendard',system-ui,sans-serif;padding:32px;color:#111}h1{font-size:22px;margin:0 0 4px}
      .m{color:#666;margin-bottom:20px}table{width:100%;border-collapse:collapse}td{border:1px solid #ccc;padding:10px;vertical-align:top}
      td:first-child{width:32%;background:#f6f6f6;font-weight:600}ol{margin-top:16px}</style></head><body>
      <h1>${esc(title)}</h1><div class="m">Vender como loco · 세일즈 마스터 HR 프로그램 ${L ? "· " + esc(L.name) + " (" + esc(L.team) + ")" : ""} · ${new Date().toLocaleDateString("ko-KR")}</div>
      <table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v).replace(/\n/g, "<br>")}</td></tr>`).join("")}</table>
      ${extra ? `<ol>${extra.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : ""}
      <script>window.onload=()=>window.print()<\/script></body></html>`);
    w.document.close();
  }

  /* ---------------- 시작 ---------------- */
  updateTools();
  render();
})();
