// 採点ロジックの精度シミュレーション
// 仮想回答者ごとに4軸の「本当の傾向」を決め、ノイズのある回答をさせて、判定されたタイプが本当の傾向と一致するかを測る。
// usage: node tools/simulate.mjs [人数]   （ローカルサーバー http://127.0.0.1:5178 が必要）
import puppeteer from 'puppeteer-core';
const N = +(process.argv[2] || 3000);
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new' });
const page = await browser.newPage();
await page.goto('http://127.0.0.1:5178/', { waitUntil: 'networkidle0' });
const r = await page.evaluate((N) => {
  const { computeResult, closeAxes } = window.__BEME;
  const AX = window.BEME_AXES, QS = window.BEME_QUESTIONS;
  const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const types = {}; let axisHit = [0, 0, 0, 0], typeHit = 0, tbCount = 0, clearHit = [0, 0], clearN = [0, 0];
  for (let n = 0; n < N; n++) {
    const latent = AX.map(() => gauss());          // 本当の傾向（0が真ん中）
    const acq = gauss() * 0.3;                      // 何でも「そう思う」と答えるクセ
    const answers = {};
    QS.forEach(q => {
      const t = latent[AX.findIndex(a => a.key === q.axis)] * (q.pole === 'L' ? 1 : -1);
      const raw = 3 + t * 0.9 + acq + gauss() * 0.9; // 項目ごとのノイズ
      answers[q.id] = Math.max(1, Math.min(5, Math.round(raw)));
    });
    const tb = {};
    closeAxes(answers).forEach(k => {
      const t = latent[AX.findIndex(a => a.key === k)];
      tb[k] = [0, 1].map(() => (t + gauss() * 0.8 > 0 ? 'a' : 'b'));
      tbCount++;
    });
    const res = computeResult(answers, tb);
    types[res.code] = (types[res.code] || 0) + 1;
    let all = true;
    res.scores.forEach((s, i) => {
      const ok = s.left === latent[i] > 0;
      if (ok) axisHit[i]++; else all = false;
      // 傾向がはっきりしている人（|latent|>0.67、上下25%）での一致率
      if (Math.abs(latent[i]) > 0.67) { clearN[0]++; if (ok) clearHit[0]++; }
    });
    if (all) typeHit++;
  }
  return { N, types, axisAcc: axisHit.map(h => +(h / N * 100).toFixed(1)), typeAcc: +(typeHit / N * 100).toFixed(1), clearAxisAcc: +(clearHit[0] / clearN[0] * 100).toFixed(1), tbRate: +(tbCount / (N * 4) * 100).toFixed(1) };
}, N);
console.log(JSON.stringify(r, null, 1));
await browser.close();
