/* BeMe 就活原石診断 — app */
(() => {
  'use strict';
  const AXES = window.BEME_AXES;
  const QS = window.BEME_QUESTIONS;
  const TB = window.BEME_TIEBREAKERS;
  const META = window.BEME_TYPE_META;
  const TYPES = window.BEME_TYPES || {};
  const AXIS_COPY = window.BEME_AXIS_COPY;
  const BOTH_COPY = window.BEME_BOTH_COPY;
  const CODES = Object.keys(META);
  const STORE = 'beme-gem-v1';
  const $app = document.getElementById('app');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 出題順：4軸を順番に回す。各軸の中は 左右・右左 の組を交互に並べ（ABBA型）、リズムで答えを読まれないようにする
  const ORDER = (() => {
    const per = AXES.map(a => {
      const L = QS.filter(q => q.axis === a.key && q.pole === 'L');
      const R = QS.filter(q => q.axis === a.key && q.pole === 'R');
      const out = [];
      for (let i = 0; i < 5; i++) out.push(...(i % 2 === 0 ? [L[i], R[i]] : [R[i], L[i]]));
      return out;
    });
    const res = [];
    for (let i = 0; i < 10; i++) per.forEach((list, k) => res.push(list[(i + k) % 10]));
    return res;
  })();
  const N = ORDER.length;
  const SCALE = [
    { v: 5, label: 'そう思う' },
    { v: 4, label: 'ややそう思う' },
    { v: 3, label: 'どちらともいえない' },
    { v: 2, label: 'あまりそう思わない' },
    { v: 1, label: 'そう思わない' },
  ];
  const MILESTONES = { 10: '原石に、小さなヒビが入った', 20: 'ヒビの奥が光りはじめた。折り返し', 30: 'もうすぐ割れそう。あと10問' };

  // ---------- state ----------
  let S = sanitize(load());
  function fresh() { return { name: '', answers: {}, times: {}, idx: 0, tb: {}, tbQueue: null, code: null, scores: null, seen: [], todo: {}, done: false }; }
  // 保存データが壊れていても動くように、足りない項目を補い、ありえない値は捨てる
  function sanitize(d) {
    const s = { ...fresh(), ...(d && typeof d === 'object' ? d : {}) };
    ['answers', 'times', 'tb', 'todo'].forEach(k => { if (!s[k] || typeof s[k] !== 'object' || Array.isArray(s[k])) s[k] = {}; });
    if (!Array.isArray(s.seen)) s.seen = [];
    s.seen = s.seen.filter(c => META[c]);
    if (s.code && !META[s.code]) { s.code = null; s.done = false; }
    if (s.done && (!s.code || !Array.isArray(s.scores) || s.scores.length !== 4)) { s.done = false; s.code = null; s.scores = null; s.tbQueue = null; }
    if (typeof s.idx !== 'number' || s.idx < 0) s.idx = 0;
    return s;
  }
  function load() { try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; } }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch {} }

  // ---------- helpers ----------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const charSrc = c => `assets/chars/${c}.webp`;
  const thumbSrc = c => `assets/chars/s/${c}.webp`;
  const vibrate = p => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
  }
  function setTypeColors(code) {
    const m = META[code];
    document.documentElement.style.setProperty('--type', m.color);
    document.documentElement.style.setProperty('--type-2', m.color2);
  }
  function scrollTop() { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); }

  // ---------- scoring ----------
  function axisRaw(axisKey, answers) {
    const items = QS.filter(q => q.axis === axisKey);
    let sum = 0, Ls = [], Rs = [];
    items.forEach(q => {
      const v = answers[q.id] ?? 3;
      sum += q.pole === 'L' ? v : 6 - v;
      (q.pole === 'L' ? Ls : Rs).push(v);
    });
    const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
    // 同点のときの決め手：その側の質問に「そう思う」(5)と答えた数、反対側に「そう思わない」(1)と答えた数
    const strongL = Ls.filter(v => v === 5).length + Rs.filter(v => v === 1).length;
    const strongR = Rs.filter(v => v === 5).length + Ls.filter(v => v === 1).length;
    const sumAbsL = Ls.reduce((s, v) => s + Math.abs(v - 3), 0), sumAbsR = Rs.reduce((s, v) => s + Math.abs(v - 3), 0);
    return { lean: sum - items.length * 3, avgL: avg(Ls), avgR: avg(Rs), max: items.length * 2, strongL, strongR, sumAbsL, sumAbsR };
  }
  const CLOSE = 3; // ±3以内（左右の割合が約43〜57%）なら二択で確かめる
  function closeAxes(answers) { return AXES.filter(a => Math.abs(axisRaw(a.key, answers).lean) <= CLOSE).map(a => a.key); }
  function computeResult(answers, tb) {
    const scores = AXES.map(a => {
      const raw = axisRaw(a.key, answers);
      const picks = tb[a.key] || [];
      const tbSum = picks.reduce((s, p) => s + (p === 'a' ? 1 : -1), 0);
      // 二択1問＝リッカート2点ぶん。分母も同じだけ広げて、二択で確かめた人が「はっきり」に化けないようにする
      const TBW = 2;
      const adj = raw.lean + tbSum * TBW;
      const denom = raw.max + picks.length * TBW;
      let left;
      if (adj !== 0) left = adj > 0;
      else if (raw.strongL !== raw.strongR) left = raw.strongL > raw.strongR; // 「そう思う」を強く選んだ数で決める
      else if (picks.length) left = picks[picks.length - 1] === 'a';
      else left = raw.sumAbsL >= raw.sumAbsR;
      const pct = Math.max(3, Math.min(97, 50 + (adj / denom) * 50));
      const leanPct = left ? Math.max(pct, 50.5) : Math.min(pct, 49.5);
      const clarity = Math.abs(leanPct - 50) * 2; // 0..100
      const highBoth = raw.avgL >= 3.8 && raw.avgR >= 3.8; // 両側の質問に強く同意
      const closeEngaged = Math.abs(raw.lean) <= CLOSE && (raw.avgL + raw.avgR) / 2 >= 2.8;
      const both = clarity < 40 && (highBoth || (closeEngaged && clarity < 20));
      return { key: a.key, letter: left ? a.left.letter : a.right.letter, left, pct: leanPct, clarity, both, asked: picks.length > 0 };
    });
    return { code: scores.map(s => s.letter).join(''), scores };
  }
  function reliability() {
    const vals = Object.values(S.answers);
    const counts = [1, 2, 3, 4, 5].map(v => vals.filter(x => x === v).length);
    const neutral = counts[2] / vals.length;
    const maxNonNeutral = Math.max(counts[0], counts[1], counts[3], counts[4]) / vals.length;
    const times = Object.values(S.times).filter(t => t > 0 && t < 60000);
    const med = times.length ? times.sort((a, b) => a - b)[Math.floor(times.length / 2)] : 3000;
    const contradict = AXES.filter(a => { const r = axisRaw(a.key, S.answers); return r.avgL >= 4 && r.avgR >= 4; }).length;
    const notes = [];
    if (neutral >= 0.45) notes.push('「どちらともいえない」が多めでした');
    else if (maxNonNeutral >= 0.7) notes.push('同じ選択肢が多めでした');
    if (contradict >= 3) notes.push('反対の内容の質問にも「そう思う」が多めでした');
    if (med < 1700) notes.push('かなり速いペースで回答していました');
    return notes;
  }

  // ---------- geode ----------
  // ひび：10本の線を順番に描いていく（回答数に連動）。pathLength=1 で長さをそろえる。
  // 主要な点を結び、その間に小さなギザギザを足して自然なヒビにする（毎回同じ形になるよう固定の乱数）
  const CRACKS = (() => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const jag = pts => {
      let d = `M${pts[0][0]} ${pts[0][1]}`;
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
        const steps = 3;
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          const jx = s === steps ? 0 : (rnd() - 0.5) * 3.2, jy = s === steps ? 0 : (rnd() - 0.5) * 1.6;
          d += ` L${(x0 + (x1 - x0) * t + jx).toFixed(1)} ${(y0 + (y1 - y0) * t + jy).toFixed(1)}`;
        }
      }
      return d;
    };
    return [
      [[50, 24], [47, 32], [52, 39]],
      [[52, 39], [46, 47], [51, 55]],
      [[51, 55], [45, 63], [49, 72]],
      [[47, 32], [41, 34], [37, 31]],
      [[46, 47], [39, 49], [34, 47]],
      [[52, 39], [59, 42], [64, 39]],
      [[51, 55], [58, 58], [65, 56], [68, 60]],
      [[45, 63], [39, 67], [36, 73]],
      [[49, 72], [55, 76], [57, 82]],
      [[50, 24], [55, 19], [57, 15]],
    ].map(jag);
  })();
  function geodeSVG(id) {
    return `<svg class="crack" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="iri-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF8FB1"/><stop offset=".35" stop-color="#B48CFF"/><stop offset=".65" stop-color="#62C8F0"/><stop offset="1" stop-color="#FFD66B"/></linearGradient>
        <filter id="bloom-${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><feGaussianBlur stdDeviation="2.2"/></filter>
      </defs>
      ${CRACKS.map(d => `<path class="glow" d="${d}" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" stroke="url(#iri-${id})" filter="url(#bloom-${id})"/>`).join('')}
      ${CRACKS.map(d => `<path class="groove" d="${d}" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/>`).join('')}
      ${CRACKS.map(d => `<path class="core" d="${d}" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/>`).join('')}
    </svg>`;
  }
  function geodeHTML(id, cls = '') {
    return `<div class="geode ${cls}" id="geode-${id}"><div class="halo"></div><img src="assets/ui/geode.webp" alt="" draggable="false">${geodeSVG(id)}<div class="leak"></div></div>`;
  }
  function setCrack(el, p) {
    if (!el) return;
    const glows = el.querySelectorAll('path.glow'), cores = el.querySelectorAll('path.core'), grooves = el.querySelectorAll('path.groove');
    const k = CRACKS.length;
    for (let i = 0; i < k; i++) {
      const local = Math.max(0, Math.min(1, p * k - i));
      const off = String(1 - local);
      [glows[i], cores[i], grooves[i]].forEach(p => { p.style.strokeDashoffset = off; p.style.transition = 'stroke-dashoffset .5s ease-out'; });
    }
    el.style.setProperty('--glow', (0.18 + p * 0.6).toFixed(2));
  }
  function bump(el, cls = 'bump') { if (!el || reduceMotion) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

  // ---------- screens ----------
  function renderStart() {
    document.body.classList.remove('is-result');
    const hasProgress = !S.done && Object.keys(S.answers).length > 0;
    const parade = [...CODES, ...CODES].map(c => `<img src="${thumbSrc(c)}" alt="" width="92" height="92">`).join('');
    const n = Object.keys(S.answers).length;
    $app.innerHTML = `
      <section class="start">
        <div class="brand"><b>BeMe</b> 就活診断</div>
        ${geodeHTML('start', 'geode-float')}
        <h1 class="title"><small>40問で割り出す</small>就活原石診断</h1>
        <p class="lede">あなたの中に眠っている「働き方の原石」を見つけます。<br>強み・自己PR・面接・企業選びのヒントまで、結果はすべて見られます。</p>
        <ul class="facts"><li><b>約5分</b>所要時間</li><li><b>40問</b>直感で回答</li><li><b>16</b>タイプ</li></ul>
        <form class="name-field" id="start-form">
          <label for="nick">ニックネーム（結果に表示されます・任意）</label>
          <input id="nick" maxlength="12" autocomplete="nickname" placeholder="例：ぽんた" value="${esc(S.name)}">
        </form>
        ${hasProgress ? `<button class="btn btn-iri btn-wide" id="resume">続きから回答する（${n} / ${N}問）</button><button class="resume" id="go">最初からやり直す</button>`
          : S.done && S.code ? `<button class="btn btn-iri btn-wide" id="mine">前回の結果を見る（${esc(META[S.code].name)}）</button><button class="resume" id="go">もう一度診断する</button>`
          : '<button class="btn btn-iri btn-wide" id="go">診断をはじめる</button>'}
        <div class="parade" aria-hidden="true"><div class="parade-track">${parade}</div></div>
        <p class="parade-cap">16タイプの原石キャラが待っています</p>
        <p class="credit">BeMe のエンジニア・AIチームが開発しました。<br>回答はこの端末の中だけで使われ、どこにも送信されません。</p>
      </section>`;
    setCrack(document.getElementById('geode-start'), 0);
    const begin = () => {
      const name = document.getElementById('nick').value.trim().slice(0, 12);
      restart(name);
      go('#q');
    };
    const start = () => {
      if (!hasProgress && !S.done) return begin();
      openSheet(`<h3>最初から診断しますか？</h3><p>${hasProgress ? `ここまでの回答（${n}問）は消えます。` : '前回の結果は上書きされます。'}図鑑で見つけたタイプと、今週やることのチェックは残ります。</p><div class="sheet-actions"><button class="btn" id="restart-yes">最初から診断する</button><button class="btn btn-ghost" data-close>やめる</button></div>`, el => {
        el.querySelector('#restart-yes').onclick = () => { closeSheet(); begin(); };
      });
    };
    document.getElementById('go').onclick = start;
    document.getElementById('start-form').onsubmit = e => { e.preventDefault(); hasProgress ? go('#q') : start(); };
    // 質問の文字をフォントごと先に読み込んでおく（回答中に字形が切りかわらないように）
    try { document.fonts.load('700 21px "Zen Maru Gothic"', QS.map(q => q.text).join('')); } catch {}
    const r = document.getElementById('resume'); if (r) r.onclick = () => go('#q');
    const m = document.getElementById('mine'); if (m) m.onclick = () => go('#r');
  }

  function restart(name) {
    const keep = { seen: S.seen, todo: S.todo };
    S = fresh(); S.name = name ?? S.name; S.seen = keep.seen; S.todo = keep.todo; S.startedAt = Date.now(); save();
  }
  let qShownAt = 0;
  function renderQuiz(dir = 'in') {
    document.body.classList.remove('is-result');
    if (S.idx >= N) return afterQuestions();
    const q = ORDER[S.idx];
    const answered = Object.keys(S.answers).length;
    const cur = S.answers[q.id];
    $app.innerHTML = `
      <section class="quiz">
        <div class="quiz-top">
          <button class="pill-btn" id="back" ${S.idx === 0 ? 'disabled' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>前の質問</button>
          <button class="pill-btn" id="home"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.5"/><rect x="14" y="5" width="4" height="14" rx="1.5"/></svg>中断する</button>
          <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${N}" aria-valuenow="${answered}" aria-label="回答の進み具合"><i style="width:${(answered / N) * 100}%"></i></div>
        </div>
        <div class="quiz-stage">
          ${geodeHTML('quiz')}
          <div class="stage-text"><b>${S.idx + 1}<span> / ${N}</span></b>${stageLine(answered)}</div>
        </div>
        <div class="qcard ${dir === 'back' ? 'q-back' : 'q-in'}">
          <p id="qtext" tabindex="-1">${esc(q.text)}</p>
        </div>
        <div class="scale" role="radiogroup" aria-labelledby="qtext">
          ${SCALE.map((o, i) => `<button class="opt ${cur === o.v ? 'selected' : ''}" data-v="${o.v}" role="radio" aria-checked="${cur === o.v}"><span class="dot"></span><span>${o.label}</span><kbd>${i + 1}</kbd></button>`).join('')}
        </div>
        <p class="quiz-foot">考えこまず、ふだんの自分に近いほうを選んでください</p>
      </section>`;
    const g = document.getElementById('geode-quiz');
    setCrack(g, answered / N);
    qShownAt = performance.now();
    document.getElementById('qtext').focus({ preventScroll: true });
    $app.querySelectorAll('.opt').forEach(b => b.onclick = () => answer(+b.dataset.v, b));
    document.getElementById('back').onclick = () => { if (S.idx > 0) { S.idx--; save(); renderQuiz('back'); } };
    document.getElementById('home').onclick = () => {
      const n = Object.keys(S.answers).length;
      openSheet(`<h3>回答を中断しますか？</h3><p>${n ? `ここまでの回答（${n}問）は、この端末に保存されます。` : ''}トップの「続きから回答する」から、いつでも再開できます。</p><div class="sheet-actions"><button class="btn btn-iri" data-close>回答を続ける</button><button class="btn btn-ghost" id="pause-yes">中断してトップへ</button></div>`, el => {
        el.querySelector('#pause-yes').onclick = () => { closeSheet(); go(''); };
      });
    };
  }
  function stageLine(n) {
    if (n >= 30) return 'もうすぐ割れそう';
    if (n >= 20) return 'ヒビの奥が光っている';
    if (n >= 10) return '小さなヒビが入った';
    return '答えるほど、原石にヒビが入る';
  }
  let locking = false;
  function answer(v, btn) {
    if (locking) return;
    locking = true;
    const q = ORDER[S.idx];
    const before = Object.keys(S.answers).length;
    S.answers[q.id] = v;
    S.times[q.id] = Math.round(performance.now() - qShownAt);
    const after = Object.keys(S.answers).length;
    $app.querySelectorAll('.opt').forEach(b => { b.classList.toggle('selected', b === btn); b.setAttribute('aria-checked', b === btn); });
    const g = document.getElementById('geode-quiz');
    setCrack(g, after / N);
    bump(g);
    vibrate(8);
    const bar = $app.querySelector('.progress i'); if (bar) bar.style.width = (after / N) * 100 + '%';
    if (after > before && MILESTONES[after]) { setTimeout(() => { bump(g, 'shake'); vibrate([12, 40, 12]); toast(MILESTONES[after]); }, 120); }
    S.idx++;
    save();
    setTimeout(() => { locking = false; if (location.hash === '#q') renderQuiz('in'); }, reduceMotion ? 60 : 260);
  }

  function afterQuestions() {
    // 未回答があれば戻す
    const miss = ORDER.findIndex(q => S.answers[q.id] === undefined);
    if (miss !== -1) { S.idx = miss; save(); return renderQuiz(); }
    if (!S.tbQueue) {
      S.tbQueue = [];
      const close = closeAxes(S.answers).map(k => ({ k, d: Math.abs(axisRaw(k, S.answers).lean) })).sort((x, y) => x.d - y.d);
      close.forEach(({ k }) => S.tbQueue.push([k, 0]));
      close.filter(x => x.d <= 1).forEach(({ k }) => { if (S.tbQueue.length < 5) S.tbQueue.push([k, 1]); });
      S.tb = {};
      save();
    }
    const next = S.tbQueue.find(([k, i]) => !(S.tb[k] && S.tb[k][i]));
    if (next) {
      return renderTiebreak(next);
    }
    const res = computeResult(S.answers, S.tb);
    S.code = res.code; S.scores = res.scores; S.done = true; S.finishedAt = Date.now();
    if (!S.seen.includes(S.code)) S.seen.push(S.code);
    save();
    go('#hatch', true);
  }

  function renderTiebreak([k, i]) {
    const axis = AXES.find(a => a.key === k);
    const item = TB[k][i];
    const total = S.tbQueue.length, pos = S.tbQueue.findIndex(([a, b]) => a === k && b === i) + 1;
    // 二択の上下は、回答から決まる疑似ランダムで入れかえる（いつも左側が上、を防ぐ）
    const seed = ORDER.reduce((h, q, n) => (h * 31 + (S.answers[q.id] || 0) * (n + 7)) % 9973, pos * 17);
    const flip = seed % 2 === 1;
    const opts = flip ? [['b', item.b], ['a', item.a]] : [['a', item.a], ['b', item.b]];
    const desc = (window.BEME_AXIS_DESC || {})[k] || '';
    const pole = p => (p === 'a' ? axis.left : axis.right);
    $app.innerHTML = `
      <section class="quiz tb">
        <div class="tb-head">
          ${geodeHTML('tb')}
          <span class="tb-count">40問おつかれさまでした｜追加の確認 ${pos} / ${total}</span>
        </div>
        <div class="tb-topic">
          <span class="tb-topic-label">追加で確認させてください</span>
          <b>${esc(axis.name)}：${esc(desc)}</b>
          <div class="tb-poles"><span>${axis.left.letter} ${esc(axis.left.label)}</span><i aria-hidden="true"></i><span>${esc(axis.right.label)} ${axis.right.letter}</span></div>
          <p>この項目だけ、答えがちょうど半々に分かれました。より正確にタイプを判定するために、あと少しだけ教えてください。直感で選べば大丈夫です。</p>
        </div>
        <h2 class="tb-q" id="tbq">${esc(item.q || 'より近いのはどっち？')}</h2>
        <div class="tb-cards" role="group" aria-labelledby="tbq">
          ${opts.map(([p, text], n) => `${n === 1 ? '<div class="tb-or">または</div>' : ''}<button class="tb-card" data-p="${p}"><span class="tb-tag">${esc(pole(p).label)}寄り</span>${esc(text)}</button>`).join('')}
        </div>
      </section>`;
    const g = document.getElementById('geode-tb');
    g.style.width = '72px'; g.style.margin = '0 auto 4px';
    setCrack(g, 0.96);
    let picked = false;
    $app.querySelectorAll('.tb-card').forEach(b => b.onclick = () => {
      if (picked) return; picked = true;
      (S.tb[k] = S.tb[k] || [])[i] = b.dataset.p; save(); bump(g, 'shake'); vibrate(10);
      setTimeout(() => { if (location.hash === '#q') afterQuestions(); }, reduceMotion ? 50 : 220);
    });
  }

  function renderHatch() {
    if (!S.done || !S.code) return go('', true);
    if (S.hatched) return go('#r', true);
    const code = S.code, m = META[code];
    setTypeColors(code);
    $app.innerHTML = `
      <section class="hatch">
        <h2 id="hatch-title">原石が割れそう</h2>
        <p id="hatch-sub">原石を3回タップして、割ってください</p>
        <div class="hatch-stage" id="stage">
          <div class="rays"></div><div class="burst"></div>
          <img class="reveal-char" src="${charSrc(code)}" alt="${esc(m.animal)}のキャラクター">
          <div class="geode half half-l" style="clip-path:polygon(0 0,50% 0,47% 31%,52% 38%,46% 47%,51% 55%,45% 63%,49% 72%,47% 100%,0 100%)"><div class="halo"></div><img src="assets/ui/geode.webp" alt=""></div>
          <div class="geode half half-r" style="clip-path:polygon(50% 0,100% 0,100% 100%,47% 100%,49% 72%,45% 63%,51% 55%,46% 47%,52% 38%,47% 31%)"><div class="halo"></div><img src="assets/ui/geode.webp" alt=""></div>
          <div id="hatch-tap">${geodeHTML('hatch')}</div>
        </div>
        <p class="tap-hint" id="tap-hint">タップ！</p>
        <div class="reveal-name" id="reveal-name" hidden>
          <div class="code">${code}</div>
          <h2>${esc(m.name)}</h2>
          <p>${esc(m.animal)} ／ 原石：${esc(m.gem)}</p>
          <div class="reveal-actions"><button class="btn btn-iri" id="see">結果をくわしく見る</button><button class="btn btn-ghost" id="hatch-share">画像で保存</button></div>
        </div>
      </section>`;
    const stage = document.getElementById('stage');
    const tapWrap = document.getElementById('hatch-tap');
    const g = document.getElementById('geode-hatch');
    setCrack(g, 0.85);
    let taps = 0;
    const hit = () => {
      if (taps >= 3) return;
      taps++;
      bump(g, 'shake'); vibrate(taps < 3 ? 15 : [20, 30, 60]);
      setCrack(g, 0.85 + taps * 0.05);
      g.classList.add('leaking'); g.style.setProperty('--leak', (0.25 + taps * 0.25).toFixed(2));
      document.getElementById('tap-hint').textContent = taps === 1 ? 'もう一回！' : taps === 2 ? 'あと一回！' : '';
      if (taps === 3) { g.classList.add('flood'); setTimeout(split, reduceMotion ? 0 : 420); }
    };
    const split = () => {
      if (!document.body.contains(stage)) return; // 途中で別の画面に移った
      tapWrap.style.display = 'none';
      stage.classList.add('split');
      document.getElementById('tap-hint')?.remove();
      document.getElementById('hatch-title').textContent = S.name ? `${S.name}さんの原石は…` : 'あなたの原石は…';
      document.getElementById('hatch-sub').textContent = '';
      S.hatched = true; save();
      confetti(META[code].color, META[code].color2);
      const rn = document.getElementById('reveal-name'); rn.hidden = false; requestAnimationFrame(() => rn.classList.add('show'));
      document.getElementById('see').onclick = () => go('#r', true);
      document.getElementById('hatch-share').onclick = () => shareImage(code);
    };
    // 画像の読み込みが終わってからタップを受けつける
    const ready = () => { g.onclick = hit; document.getElementById('tap-hint').classList.add('ready'); };
    Promise.all([...stage.querySelectorAll('img')].map(i => i.decode ? i.decode().catch(() => {}) : null)).then(ready);
    g.setAttribute('role', 'button'); g.setAttribute('tabindex', '0'); g.setAttribute('aria-label', '原石をタップして割る');
    g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hit(); } };
    g.focus({ preventScroll: true });
  }

  function confetti(c1, c2) {
    if (reduceMotion) return;
    const cv = document.createElement('canvas'); cv.className = 'confetti';
    document.body.appendChild(cv);
    const dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr);
    const cols = [c1, c2, '#FFFFFF', '#FFD66B', '#B48CFF', '#62C8F0'];
    const P = Array.from({ length: 110 }, () => ({
      x: innerWidth / 2, y: innerHeight * 0.42, vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 15 - 4,
      s: 5 + Math.random() * 8, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, c: cols[(Math.random() * cols.length) | 0], gem: Math.random() < 0.55,
    }));
    let t = 0;
    (function frame() {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      P.forEach(p => {
        p.vy += 0.34; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c;
        if (p.gem) { ctx.beginPath(); ctx.moveTo(0, -p.s); ctx.lineTo(p.s * 0.6, 0); ctx.lineTo(0, p.s); ctx.lineTo(-p.s * 0.6, 0); ctx.closePath(); ctx.fill(); }
        else ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        ctx.restore();
      });
      if (++t < 170) requestAnimationFrame(frame); else cv.remove();
    })();
  }

  // ---------- result ----------
  function renderResult(code, viewing = false) {
    const m = META[code];
    const c = TYPES[code];
    if (!m) return go('');
    setTypeColors(code);
    document.body.classList.add('is-result');
    if (!S.seen.includes(code)) { S.seen.push(code); save(); }
    const mine = !viewing && S.done && S.code === code;
    const who = mine && S.name ? `${esc(S.name)}さんの原石は` : mine ? 'あなたの原石は' : `${esc(m.animal)}タイプ`;
    const p = c && META[c.partner?.code] ? c.partner : null;
    const notes = mine ? reliability() : [];
    const todoKey = code;
    const nav = [['about', 'どんな人'], mine ? ['axes', '4つの軸'] : null, ['strength', '強み'], ['caution', '注意点'], ['pr', '自己PR'], ['interview', '面接'], ['work', '働き方'], ['action', '今週やること'], ['dex', '図鑑']].filter(Boolean);
    $app.innerHTML = `
      <section class="result">
        ${viewing ? `<div class="viewer-banner"><span>${esc(m.name)}の結果をのぞいています</span>${S.done ? '<button id="back-mine">自分の結果へ</button>' : '<button id="to-start">診断する</button>'}</div>` : ''}
        <div class="r-hero">
          <p class="r-who">${who}</p>
          <div class="stage"><img src="${charSrc(code)}" alt="${esc(m.name)}（${esc(m.animal)}）のキャラクター"></div>
          <div class="r-code" aria-label="タイプコード ${code}">${code.split('').map(ch => `<span>${ch}</span>`).join('')}</div>
          <h1 class="r-name">${esc(m.name)}</h1>
          <p class="r-sub">${esc(m.animal)} ／ 原石：${esc(m.gem)}</p>
          ${c ? `<p class="r-catch">${esc(c.catch)}</p><ul class="r-tags">${c.tags.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
          ${mine ? `<div class="r-actions"><button class="btn" id="share">画像で保存・シェア</button><button class="btn btn-ghost" id="copy-link">結果のテキストをコピー</button></div>` : ''}
        </div>
        <nav class="jump" aria-label="結果の目次">${nav.map(([id, l]) => `<a href="#sec-${id}" data-jump="${id}">${l}</a>`).join('')}</nav>
        ${c ? `
        <section class="sec" id="sec-about"><h3>${viewing ? 'このタイプはこんな人' : 'あなたはこんな人'}</h3><div class="panel intro"><p>${esc(c.intro)}</p></div></section>
        ${mine ? axesSection() : ''}
        <section class="sec" id="sec-strength"><h3>${viewing ? 'このタイプの強み' : 'あなたの強み'}</h3><p class="lead-in">自己PRでそのまま使える言い換えつき</p>
          <div class="cards">${c.strengths.map(s => `<article class="s-card"><h4>${esc(s.title)}</h4><p>${esc(s.body)}</p><p class="pr"><b>自己PRでの言い換え</b>${esc(s.pr)}</p></article>`).join('')}</div></section>
        <section class="sec" id="sec-caution"><h3>つまずきやすいところ</h3><p class="lead-in">強みの裏返しです。対処法とセットで知っておきましょう</p>
          <div class="cards">${c.cautions.map(s => `<article class="s-card caution"><h4>${esc(s.title)}</h4><p>${esc(s.body)}</p><p class="tip">${esc(s.tip)}</p></article>`).join('')}</div></section>
        <section class="sec" id="sec-pr"><h3>ガクチカ・自己PRの切り口</h3><div class="panel"><p>${esc(c.gakuchika.angle)}</p>
          <div class="example-head"><span>書き出しの例</span><button class="copy-btn" data-copy="example">コピー</button></div>
          <div class="example" id="example">${esc(c.gakuchika.example)}</div></div></section>
        <section class="sec" id="sec-interview"><h3>面接での見せ方</h3><div class="panel"><p>${esc(c.interview.appeal)}</p>
          <span class="label">よく深掘りされる質問</span><ul class="qlist">${c.interview.deepDive.map(q => `<li>${esc(q)}</li>`).join('')}</ul>
          <p class="tip">${esc(c.interview.tip)}</p></div>
          <div class="panel"><span class="label">グループディスカッションでの役割</span><p class="gd-role">${esc(c.gd.role)}</p><p>${esc(c.gd.behavior)}</p><p class="tip">${esc(c.gd.watchout)}</p></div></section>
        <section class="sec" id="sec-work"><h3>力を発揮しやすい働き方</h3><div class="panel">
          <span class="label">合いやすい環境</span><ul class="bullets">${c.workstyle.fit.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
          <span class="label">業界の例</span><ul class="chips type">${c.workstyle.industries.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
          <span class="label">職種の例</span><ul class="chips type">${c.workstyle.jobs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
          <span class="label">しんどくなりやすい環境</span><ul class="bullets ng">${c.workstyle.mismatch.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
          </div>
          <div class="panel"><span class="label">説明会・面接で使える逆質問</span><ul class="qlist">${c.companyQuestions.map(q => `<li>${esc(q)}</li>`).join('')}</ul></div>
          <p class="lead-in" style="margin-top:10px">業界・職種は「向いている」と決めるものではなく、力を出しやすい場の例です。</p></section>
        <section class="sec" id="sec-action"><h3>今週やること</h3>${viewing ? `<p class="lead-in">このタイプの人におすすめの行動です</p><ul class="bullets panel">${c.actions.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : `<p class="lead-in">終わったらチェック。この端末に保存されます</p>
          <ul class="todo">${c.actions.map((a, i) => `<li><label><input type="checkbox" data-todo="${i}" ${S.todo?.[todoKey]?.[i] ? 'checked' : ''}><span>${esc(a)}</span></label></li>`).join('')}</ul>`}</section>
        ${p ? `<section class="sec" id="sec-partner"><h3>相性のいい相棒</h3><div class="panel partner">
          <img src="${thumbSrc(p.code)}" alt="${esc(META[p.code].name)}のキャラクター" width="110" height="110">
          <div><small>${p.code}</small><h4>${esc(META[p.code].name)}</h4><p>${esc(p.why)}</p><button class="link-btn" data-view="${p.code}">このタイプを見る</button></div></div></section>` : ''}
        <section class="motto"><p>${esc(c.motto)}</p><small>${esc(m.name)}${viewing ? 'へのひとこと' : 'のあなたへ'}</small></section>
        ${mine ? `<section class="closing panel"><h3>結果を、次の一歩に</h3><p>この画面を面談担当者に見せると、強みの言語化やES・面接の準備を一緒に深められます。友だちにもシェアして、タイプを比べてみましょう。</p><div class="sheet-actions"><button class="btn btn-iri" id="share2">画像で保存・シェア</button><button class="btn btn-ghost" id="copy2">結果のテキストをコピー</button></div></section>` : ''}
        ` : `<div class="panel" style="margin-top:20px"><p>このタイプの詳しい結果は準備中です。</p></div>`}
        <section class="sec" id="sec-dex"><h3>原石図鑑</h3><p class="lead-in">16タイプのキャラ。タップすると、そのタイプの結果をのぞけます</p>
          <div class="dex">${CODES.map(k => `<button data-view="${k}" class="${k === (S.code || '') && S.done ? 'mine' : ''} ${S.seen.includes(k) ? 'seen' : ''}"><img src="${thumbSrc(k)}" alt="" width="120" height="120"><span>${esc(META[k].name)}</span></button>`).join('')}</div>
          <p class="dex-note">のぞいたタイプ ${S.seen.length} / 16。友だちや面談担当者のタイプも聞いてみましょう</p></section>
        <section class="method">
          <details><summary>この診断のしくみ</summary><div class="body">
            <p>40問の回答から、「動き方」「舞台」「つながり」「判断軸」の4つの軸で、あなたがどちら側に寄っているかを計算しています。</p>
            <p>各軸10問のうち半分は反対側の傾向を聞く質問です。何にでも「そう思う」と答えると結果が偏る、という性格検査の弱点を打ち消すための作りです。</p>
            <p>回答がほぼ半々だった軸だけ、二択の追加質問で確かめています。4つの軸は、心理学で広く使われる性格の特性（慎重さ、新しい経験への開かれ方、外向性、判断のよりどころ）を、就活の場面に置きかえたものです。</p>
            <p>タイプはあなたを決めつけるラベルではなく、自分を言葉にするための手がかりです。気分や状況で変わることもあるので、迷ったら面談で一緒に深めましょう。</p>
          </div></details>
          ${mine ? `<div class="reliab ${notes.length ? 'warn' : ''}">${notes.length ? `<div><b>回答メモ</b><br>${notes.join('、')}。時間をおいてもう一度やると、より正確になります。</div>` : `<div><b>回答の安定度：良好</b><br>回答のばらつきに問題はありませんでした。</div>`}</div>` : ''}
        </section>
        <div class="end">
          ${mine ? '<button class="btn btn-ghost btn-wide" id="retry">もう一度診断する</button>' : `<button class="btn btn-iri btn-wide" id="${S.done ? 'back-mine2' : 'to-start2'}">${S.done ? '自分の結果に戻る' : '自分も診断してみる'}</button>`}
        </div>
        <p class="foot"><b>BeMe 就活原石診断</b><br>BeMe のエンジニア・AIチームが開発しました。<br>回答と結果は、この端末の中だけに保存されます。</p>
      </section>`;
    scrollTop();
    // meters
    requestAnimationFrame(() => setTimeout(() => $app.querySelectorAll('.meter i').forEach(i => i.style.width = i.dataset.w + '%'), 60));
    // events
    $app.querySelectorAll('[data-view]').forEach(b => b.onclick = () => go('#type-' + b.dataset.view));
    $app.querySelectorAll('[data-jump]').forEach(a => a.onclick = e => { e.preventDefault(); document.getElementById('sec-' + a.dataset.jump)?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' }); });
    $app.querySelectorAll('[data-todo]').forEach(cb => cb.onchange = () => {
      S.todo = S.todo || {}; (S.todo[todoKey] = S.todo[todoKey] || {})[cb.dataset.todo] = cb.checked; save();
      if (cb.checked) { vibrate(10); const all = $app.querySelectorAll('[data-todo]'); if ([...all].every(x => x.checked)) toast('今週の3つ、全部クリア！'); }
    });
    $app.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => copyText(document.getElementById(b.dataset.copy).textContent, '例文をコピーしました'));
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
    on('share', () => shareImage(code));
    on('copy-link', () => copyText(summaryText(code), '結果をコピーしました'));
    on('share2', () => shareImage(code));
    on('copy2', () => copyText(summaryText(code), '結果をコピーしました'));
    on('retry', () => openSheet(`<h3>もう一度診断しますか？</h3><p>前回の結果は上書きされます。図鑑で見つけたタイプは残ります。</p><div class="sheet-actions"><button class="btn btn-ghost" data-close>やめる</button><button class="btn" id="retry-yes">もう一度診断する</button></div>`, el => {
      el.querySelector('#retry-yes').onclick = () => { closeSheet(); restart(); go(''); };
    }));
    on('back-mine', () => go('#r')); on('back-mine2', () => go('#r'));
    on('to-start', () => go('')); on('to-start2', () => go(''));
  }

  function axesSection() {
    return `<section class="sec" id="sec-axes"><h3>4つの軸で見たあなた</h3><div class="panel axes">
      ${AXES.map((a, i) => {
        const s = S.scores[i];
        const side = s.left ? a.left : a.right;
        const w = Math.abs(s.pct - 50);
        const pctSide = Math.round(s.left ? s.pct : 100 - s.pct);
        const badge = s.clarity >= 40 ? '<span class="badge strong">はっきり</span>' : s.clarity >= 15 ? '<span class="badge">やや</span>' : '<span class="badge">両面タイプ</span>';
        return `<div class="axis-row">
          <header><span>${esc(a.name)}</span><b>${side.letter}：${esc(side.label)} ${pctSide}%${badge}</b></header>
          <div class="meter" role="img" aria-label="${esc(a.left.label)}と${esc(a.right.label)}のうち、${esc(side.label)}寄り ${pctSide}%"><i class="${s.left ? 'left' : 'right'}" data-w="${w}"></i></div>
          <div class="poles"><span class="${s.left ? 'on' : ''}">${a.left.letter} ${esc(a.left.label)}</span><span class="${!s.left ? 'on' : ''}">${esc(a.right.label)} ${a.right.letter}</span></div>
          <p>${esc(AXIS_COPY[side.letter])}</p>
          ${(s.both || s.clarity < 15) ? `<p class="both">${esc(BOTH_COPY[a.key])}</p>` : ''}
        </div>`;
      }).join('')}
    </div></section>`;
  }

  function summaryText(code) {
    const m = META[code], c = TYPES[code];
    const url = /^https?:/.test(location.protocol) ? location.href.split('#')[0] : '';
    return `【就活原石診断】${S.name ? S.name + 'さんの' : '私の'}タイプは「${m.name}」（${code}）でした。\n${c ? c.catch : ''}\n${url ? url + '\n' : ''}#BeMe就活原石診断`;
  }
  async function copyText(t, msg) {
    try { await navigator.clipboard.writeText(t); toast(msg); }
    catch { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast(msg); }
  }

  // シェア画像（1080x1350）をその場で描いて保存・共有する
  async function shareImage(code) {
    const m = META[code], c = TYPES[code];
    toast('画像をつくっています…');
    try { await document.fonts.load('900 60px "Zen Maru Gothic"'); await document.fonts.load('700 30px "Zen Maru Gothic"'); } catch {}
    const W = 1080, H = 1350;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    const g = x.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#F7F4FF'); g.addColorStop(0.55, mix(m.color2, '#FFFFFF', 0.55)); g.addColorStop(1, mix(m.color, '#FFFFFF', 0.35));
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // glow
    const rg = x.createRadialGradient(W / 2, 520, 40, W / 2, 520, 420);
    rg.addColorStop(0, 'rgba(255,255,255,.95)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = rg; x.fillRect(0, 0, W, H);
    const img = await loadImg(charSrc(code));
    x.save(); x.shadowColor = 'rgba(34,30,69,.25)'; x.shadowBlur = 40; x.shadowOffsetY = 24;
    x.drawImage(img, W / 2 - 330, 150, 660, 660); x.restore();
    x.textAlign = 'center'; x.fillStyle = '#221E45';
    x.font = '700 34px "Zen Maru Gothic", sans-serif';
    x.fillText(S.name ? `${S.name}さんの原石は` : 'わたしの原石は', W / 2, 110);
    x.font = '900 40px "Zen Maru Gothic", sans-serif'; x.fillStyle = m.color;
    x.fillText(code.split('').join('  '), W / 2, 880);
    x.font = '900 92px "Zen Maru Gothic", sans-serif'; x.fillStyle = '#221E45';
    fitText(x, m.name, W / 2, 990, W - 120, 92);
    x.font = '700 32px "Zen Maru Gothic", sans-serif'; x.fillStyle = '#5B5680';
    x.fillText(`${m.animal} ／ 原石：${m.gem}`, W / 2, 1050);
    if (c) {
      x.font = '700 36px "Zen Maru Gothic", sans-serif'; x.fillStyle = '#221E45';
      const lines = wrap(x, c.catch, W / 2, 1120, W - 180, 52);
      // タグをピル型で並べる
      x.font = '700 30px "Zen Maru Gothic", sans-serif';
      const pads = 28, gap = 16, ws = c.tags.map(t => x.measureText(t).width + pads * 2);
      let tx = W / 2 - (ws.reduce((s, w) => s + w, 0) + gap * (ws.length - 1)) / 2;
      const ty = 1120 + lines * 52 + 18;
      c.tags.forEach((t, i) => {
        x.fillStyle = 'rgba(255,255,255,.85)'; roundRect(x, tx, ty, ws[i], 58, 29); x.fill();
        x.fillStyle = m.color; x.textAlign = 'center'; x.fillText(t, tx + ws[i] / 2, ty + 40); tx += ws[i] + gap;
      });
    }
    x.font = '700 28px "Zen Maru Gothic", sans-serif'; x.fillStyle = '#8D88AE';
    x.fillText('BeMe 就活原石診断', W / 2, H - 56);
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    const url = URL.createObjectURL(blob);
    const file = new File([blob], `genseki-${code}.png`, { type: 'image/png' });
    const canShare = !!(navigator.canShare && (() => { try { return navigator.canShare({ files: [file] }); } catch { return false; } })());
    openSheet(`<h3>シェア画像ができました</h3><p>画像を長押し（パソコンは右クリック）で保存できます。</p><img class="share-img" src="${url}" alt="${esc(m.name)}の診断結果カード"><div class="sheet-actions">${canShare ? '<button class="btn" id="do-share">シェアする</button>' : ''}<button class="btn btn-ghost" data-close>閉じる</button></div>`, el => {
      const b = el.querySelector('#do-share');
      if (b) b.onclick = async () => { try { await navigator.share({ files: [file], text: summaryText(code) }); } catch {} };
    }, () => URL.revokeObjectURL(url));
  }
  // 画面内のシート（confirm や download が使えない環境でも動く）
  function openSheet(html, bind, onClose) {
    closeSheet();
    const wrap = document.createElement('div');
    wrap.className = 'sheet-wrap'; wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
    wrap._onClose = onClose;
    wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-close]')) closeSheet(); });
    document.body.appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add('open'));
    bind && bind(wrap);
    (wrap.querySelector('.btn') || wrap.querySelector('.sheet')).focus?.();
  }
  function closeSheet() { document.querySelectorAll('.sheet-wrap').forEach(w => { w._onClose && w._onClose(); w.remove(); }); }
  addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
  function loadImg(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }
  function fitText(x, t, cx, y, maxW, size) { let s = size; while (x.measureText(t).width > maxW && s > 40) { s -= 4; x.font = x.font.replace(/\d+px/, s + 'px'); } x.fillText(t, cx, y); }
  function wrap(x, t, cx, y, maxW, lh) { let line = '', yy = y, n = 0; for (const ch of t) { if (x.measureText(line + ch).width > maxW) { x.fillText(line, cx, yy); line = ch; yy += lh; n++; } else line += ch; } if (line) { x.fillText(line, cx, yy); n++; } return n; }
  function roundRect(x, l, t, w, h, r) { x.beginPath(); x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r); x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath(); }
  function mix(a, b, t) { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const A = p(a), B = p(b); return `rgb(${A.map((v, i) => Math.round(v * (1 - t) + B[i] * t)).join(',')})`; }

  // ---------- router ----------
  function go(hash, replace = false) {
    if (location.hash === hash || (hash === '' && !location.hash)) return route();
    if (replace) { history.replaceState(null, '', hash || location.pathname + location.search); route(); }
    else location.hash = hash;
  }
  function route() {
    const h = location.hash;
    document.querySelectorAll('canvas.confetti').forEach(c => c.remove());
    closeSheet();
    document.getElementById('toast').classList.remove('show');
    try {
    if (h === '#q') { if (S.done) return go('#r', true); renderQuiz(); }
    else if (h === '#hatch') renderHatch();
    else if (h === '#r') { if (S.done && S.code) renderResult(S.code); else go('', true); }
    else if (h.startsWith('#type-')) { const code = h.slice(6).toUpperCase(); if (META[code]) renderResult(code, !(S.done && S.code === code)); else go('', true); }
    else renderStart();
    } catch (err) {
      // 想定外のエラーで真っ白にならないよう、保存データを初期化してトップを出す
      console.error(err); S = sanitize(null); save(); renderStart();
    }
    scrollTop();
  }
  addEventListener('hashchange', route);
  addEventListener('keydown', e => {
    if (location.hash !== '#q' || e.metaKey || e.ctrlKey || e.altKey) return;
    const i = '12345'.indexOf(e.key);
    if (i >= 0) { const b = $app.querySelectorAll('.opt')[i]; if (b) b.click(); }
    if (e.key === 'Backspace' || e.key === 'ArrowLeft') document.getElementById('back')?.click();
  });
  // テスト用（ブラウザのコンソールから採点ロジックを検証できるように公開）
  window.__BEME = { computeResult, closeAxes, ORDER };
  route();
})();
