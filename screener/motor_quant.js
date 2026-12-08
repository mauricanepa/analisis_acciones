'use strict';
// =====================================================================
// Motor cuantitativo: riesgo, estadística, relativo, backtest, Monte Carlo,
// volumen, fundamentales y screener de oportunidades.
// Trabaja sobre window.QDATA (generado por actualizar.ps1).
// Todo se calcula en dólares: subyacente en EE.UU. o, si no hay ADR,
// precio local convertido con el CCL implícito de GGAL.
// =====================================================================
const Q = (() => {
const D = window.QDATA;
const SYMS = Object.keys(D.series);

// ---------- utilidades ----------
const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const variance = a => { const m = mean(a); return a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1); };
const std = a => Math.sqrt(variance(a));
const quantile = (a, q) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); const p = (s.length - 1) * q, i = Math.floor(p); return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (p - i); };
const pctRank = (arr, v) => { const a = arr.filter(x => x != null && isFinite(x)); if (!a.length || v == null || !isFinite(v)) return null; return a.filter(x => x < v).length / a.length * 100 + 50 / a.length; };
const logret = c => { const r = []; for (let i = 1; i < c.length; i++) r.push(Math.log(c[i] / c[i - 1])); return r; };
const dayStr = d => new Date(d * 86400000).toISOString().slice(0, 10);
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function smaArr(c, p) { const o = Array(c.length).fill(null); let s = 0; for (let i = 0; i < c.length; i++) { s += c[i]; if (i >= p) s -= c[i - p]; if (i >= p - 1) o[i] = s / p; } return o; }
function emaArr(c, p) { const m = 2 / (p + 1), e = [c[0]]; for (let i = 1; i < c.length; i++) e.push(c[i] * m + e[i - 1] * (1 - m)); return e; }
function rsiArr(c, p = 14) { const r = Array(c.length).fill(null); if (c.length <= p) return r; let g = 0, l = 0; for (let i = 1; i <= p; i++) { const d = c[i] - c[i - 1]; d > 0 ? g += d : l -= d; } let ag = g / p, al = l / p; r[p] = 100 - 100 / (1 + ag / Math.max(al, 1e-12));
  for (let i = p + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; ag = (ag * (p - 1) + Math.max(d, 0)) / p; al = (al * (p - 1) + Math.max(-d, 0)) / p; r[i] = 100 - 100 / (1 + ag / Math.max(al, 1e-12)); } return r; }
function ols(X, y) { // X: filas de regresores; devuelve coeficientes y errores estándar
  const k = X[0].length, n = X.length, XtX = Array.from({ length: k }, () => Array(k).fill(0)), Xty = Array(k).fill(0);
  for (let i = 0; i < n; i++) for (let a = 0; a < k; a++) { Xty[a] += X[i][a] * y[i]; for (let b = 0; b < k; b++) XtX[a][b] += X[i][a] * X[i][b]; }
  const inv = invert(XtX); if (!inv) return null; const beta = inv.map(row => row.reduce((s, v, j) => s + v * Xty[j], 0));
  let sse = 0; for (let i = 0; i < n; i++) { const f = X[i].reduce((s, v, j) => s + v * beta[j], 0); sse += (y[i] - f) ** 2; }
  const s2 = sse / Math.max(1, n - k); return { beta, se: inv.map((r, j) => Math.sqrt(Math.max(0, r[j] * s2))), resid: y.map((v, i) => v - X[i].reduce((s, x, j) => s + x * beta[j], 0)) };
}
function invert(M) { const n = M.length, A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => i === j ? 1 : 0)]);
  for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; if (Math.abs(A[p][i]) < 1e-14) return null; [A[i], A[p]] = [A[p], A[i]];
    const d = A[i][i]; for (let j = 0; j < 2 * n; j++) A[i][j] /= d; for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i]; for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[i][j]; } }
  return A.map(r => r.slice(n)); }

// ---------- series ----------
function raw(sym) { const s = D.series[sym]; return s ? { t: s.t, o: s.o, c: s.c, h: s.h, l: s.l, v: s.v, cur: s.cur } : null; }
function alignIdx(a, b) { const m = new Map(); a.t.forEach((d, i) => m.set(d, i)); const ia = [], ib = []; b.t.forEach((d, j) => { const i = m.get(d); if (i != null) { ia.push(i); ib.push(j); } }); return [ia, ib]; }
function sub(s, idx) { return { t: idx.map(i => s.t[i]), c: idx.map(i => s.c[i]), h: idx.map(i => s.h[i]), l: idx.map(i => s.l[i]), v: idx.map(i => s.v[i]), cur: s.cur }; }
// CCL de referencia: GGAL local × 10 / ADR
const CCL = new Map();
{ const g = raw('GGAL'), gl = raw('GGAL.BA'); if (g && gl) { const [ia, ib] = alignIdx(g, gl); ia.forEach((i, k) => CCL.set(g.t[i], gl.c[ib[k]] * 10 / g.c[i])); } }
const cclDays = [...CCL.keys()].sort((a, b) => a - b);
const cclLast = CCL.get(cclDays.at(-1));
function toUSD(loc) { const idx = [], o = { t: [], o: loc.o ? [] : null, c: [], h: [], l: [], v: [], cur: 'USD*' }; loc.t.forEach((d, i) => { const k = CCL.get(d); if (k) { o.t.push(d); if (o.o) o.o.push(loc.o[i] != null ? loc.o[i] / k : null); o.c.push(loc.c[i] / k); o.h.push(loc.h[i] / k); o.l.push(loc.l[i] / k); o.v.push(loc.v[i]); } }); return o; }

// ---------- 1. riesgo ----------
function annVol(r, n) { const x = r.slice(-n); return std(x) * Math.sqrt(252); }
function drawdowns(c, t) { let peak = c[0], pi = 0, maxDD = 0, maxDur = 0, curStart = 0; const dd = [];
  for (let i = 0; i < c.length; i++) { if (c[i] >= peak) { peak = c[i]; pi = i; curStart = i; } const d = c[i] / peak - 1; dd.push(d); if (d < maxDD) maxDD = d; maxDur = Math.max(maxDur, i - curStart); }
  return { dd, maxDD, cur: dd.at(-1), daysSincePeak: c.length - 1 - pi, maxDur, peakDate: dayStr(t[pi]) }; }
function varCvar(r, h, q = 0.05) { let x = r; if (h > 1) { x = []; for (let i = h; i <= r.length; i++) { let s = 0; for (let k = i - h; k < i; k++) s += r[k]; x.push(s); } } const v = quantile(x, q); const tail = x.filter(z => z <= v); return { VaR: Math.exp(v) - 1, CVaR: Math.exp(mean(tail)) - 1 }; }
function garch(rr) { const m = mean(rr), r = rr.map(x => x - m), n = r.length, v0 = variance(r); let best = null;
  for (let a = 0.02; a <= 0.201; a += 0.02) for (let b = 0.70; b <= 0.975; b += 0.01) { if (a + b >= 0.995) continue; const w = v0 * (1 - a - b); let s = v0, ll = 0; for (let i = 0; i < n; i++) { ll += -0.5 * (Math.log(s) + r[i] * r[i] / s); s = w + a * r[i] * r[i] + b * s; } if (!best || ll > best.ll) best = { a, b, w, ll, s }; }
  let s = best.s, sum = 0; for (let h = 0; h < 20; h++) { sum += s; s = best.w + (best.a + best.b) * s; }
  return { alpha: best.a, beta: best.b, persist: best.a + best.b, volNow: Math.sqrt(best.s * 252), vol20: Math.sqrt(sum / 20 * 252), volLR: Math.sqrt(v0 * 252) }; }

// ---------- 2. estadística ----------
function moments(r) { const m = mean(r), s = std(r), n = r.length; let s3 = 0, s4 = 0; r.forEach(x => { s3 += ((x - m) / s) ** 3; s4 += ((x - m) / s) ** 4; }); return { skew: s3 / n, kurt: s4 / n - 3, tail3: r.filter(x => Math.abs(x - m) > 3 * s).length / n }; }
function seasonality(t, c) { const byM = Array.from({ length: 12 }, () => []); let lastM = null, lastC = null;
  for (let i = 0; i < c.length; i++) { const dt = new Date(t[i] * 86400000), key = dt.getUTCFullYear() * 12 + dt.getUTCMonth(); if (lastM !== null && key !== lastM) { /* cierre de mes anterior */ } if (i + 1 === c.length || new Date(t[i + 1] * 86400000).getUTCMonth() !== dt.getUTCMonth()) { if (lastC != null) byM[dt.getUTCMonth()].push(c[i] / lastC - 1); lastC = c[i]; } lastM = key; }
  return byM.map(a => ({ avg: a.length ? mean(a) : null, hit: a.length ? a.filter(x => x > 0).length / a.length : null, n: a.length })); }
function hurst(r) { const x = r.slice(-512), pts = [];
  for (const n of [8, 16, 32, 64, 128]) { const rs = []; for (let s = 0; s + n <= x.length; s += n) { const seg = x.slice(s, s + n), m = mean(seg); let cum = 0, mx = -Infinity, mn = Infinity; seg.forEach(v => { cum += v - m; mx = Math.max(mx, cum); mn = Math.min(mn, cum); }); const sd = std(seg); if (sd > 0) rs.push((mx - mn) / sd); } if (rs.length) pts.push([Math.log(n), Math.log(mean(rs))]); }
  const mx = mean(pts.map(p => p[0])), my = mean(pts.map(p => p[1])); let num = 0, den = 0; pts.forEach(([a, b]) => { num += (a - mx) * (b - my); den += (a - mx) ** 2; }); return num / den; }
function autocorr(r, lag = 1) { const m = mean(r); let num = 0, den = 0; for (let i = 0; i < r.length; i++) { den += (r[i] - m) ** 2; if (i >= lag) num += (r[i] - m) * (r[i - lag] - m); } return num / den; }
function hmm2(x) { // HMM gaussiano de 2 estados (Baum-Welch)
  const n = x.length; let mu = [quantile(x, 0.25), quantile(x, 0.75)], sd = [std(x), std(x)], A = [[0.9, 0.1], [0.1, 0.9]], pi = [0.5, 0.5];
  const pdf = (v, m, s) => Math.exp(-0.5 * ((v - m) / s) ** 2) / (s * 2.5066282746) + 1e-300; let gam;
  for (let it = 0; it < 80; it++) {
    const al = [], sc = [];
    for (let t = 0; t < n; t++) { const a = [0, 1].map(j => (t === 0 ? pi[j] : al[t - 1][0] * A[0][j] + al[t - 1][1] * A[1][j]) * pdf(x[t], mu[j], sd[j])); const s = a[0] + a[1]; sc.push(s); al.push([a[0] / s, a[1] / s]); }
    const be = Array(n); be[n - 1] = [1, 1];
    for (let t = n - 2; t >= 0; t--) { const b = [0, 1].map(i => A[i][0] * pdf(x[t + 1], mu[0], sd[0]) * be[t + 1][0] + A[i][1] * pdf(x[t + 1], mu[1], sd[1]) * be[t + 1][1]); be[t] = [b[0] / sc[t + 1], b[1] / sc[t + 1]]; }
    gam = al.map((a, t) => { const g0 = a[0] * be[t][0], g1 = a[1] * be[t][1], s = g0 + g1; return [g0 / s, g1 / s]; });
    const xi = [[0, 0], [0, 0]];
    for (let t = 0; t < n - 1; t++) { let z = 0; const m = [[0, 0], [0, 0]]; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { m[i][j] = al[t][i] * A[i][j] * pdf(x[t + 1], mu[j], sd[j]) * be[t + 1][j]; z += m[i][j]; } for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) xi[i][j] += m[i][j] / z; }
    for (let i = 0; i < 2; i++) { const r = xi[i][0] + xi[i][1]; A[i] = [xi[i][0] / r, xi[i][1] / r]; const g = gam.reduce((s, v) => s + v[i], 0); mu[i] = gam.reduce((s, v, t) => s + v[i] * x[t], 0) / g; sd[i] = Math.max(1e-4, Math.sqrt(gam.reduce((s, v, t) => s + v[i] * (x[t] - mu[i]) ** 2, 0) / g)); }
    pi = gam[0];
  }
  const bull = mu[0] > mu[1] ? 0 : 1, bear = 1 - bull;
  return { pBull: gam[n - 1][bull], muBull: mu[bull], muBear: mu[bear], sdBull: sd[bull], sdBear: sd[bear], stayBull: A[bull][bull], stayBear: A[bear][bear], path: gam.map(g => g[bull]) };
}

// ---------- 3. relativo ----------
function betaCorr(s, b, n = 504) { if (!b) return null; const [ia, ib] = alignIdx(s, b); if (ia.length < 120) return null; const x = [], y = [];
  for (let k = Math.max(1, ia.length - n); k < ia.length; k++) { y.push(Math.log(s.c[ia[k]] / s.c[ia[k - 1]])); x.push(Math.log(b.c[ib[k]] / b.c[ib[k - 1]])); }
  const mx = mean(x), my = mean(y); let cov = 0, vx = 0, vy = 0; x.forEach((v, i) => { cov += (v - mx) * (y[i] - my); vx += (v - mx) ** 2; vy += (y[i] - my) ** 2; }); return { beta: cov / vx, corr: cov / Math.sqrt(vx * vy) }; }
function adf(e) { const y = [], X = []; for (let t = 2; t < e.length; t++) { y.push(e[t] - e[t - 1]); X.push([e[t - 1], e[t - 1] - e[t - 2]]); } const r = ols(X, y); return r ? r.beta[0] / r.se[0] : 0; }
function pairTest(A, B, n = 252) { const [ia, ib] = alignIdx(A.s, B.s); if (ia.length < n) return null; const k0 = ia.length - n; const ya = [], xb = [];
  for (let k = k0; k < ia.length; k++) { ya.push(Math.log(A.s.c[ia[k]])); xb.push(Math.log(B.s.c[ib[k]])); }
  const r = ols(xb.map(v => [1, v]), ya); if (!r) return null; const e = r.resid, t = adf(e), sd = std(e), z = e.at(-1) / sd;
  const ar = ols(e.slice(0, -1).map(v => [v]), e.slice(1)); const phi = ar ? ar.beta[0] : 1, hl = phi > 0 && phi < 1 ? -Math.log(2) / Math.log(phi) : null;
  let corr; { const a = logret(ya.map(Math.exp)), b = logret(xb.map(Math.exp)); const ma = mean(a), mb = mean(b); let c = 0, va = 0, vb = 0; a.forEach((v, i) => { c += (v - ma) * (b[i] - mb); va += (v - ma) ** 2; vb += (b[i] - mb) ** 2; }); corr = c / Math.sqrt(va * vb); }
  return { a: A.sim, b: B.sim, hedge: r.beta[1], adf: t, coint: t < -3.37, z, halfLife: hl, corr, resid: e, dates: ia.slice(k0).map(i => A.s.t[i]) }; }

// ---------- 4. backtest de reglas ----------
function indicators(s) { const c = s.c; const sma20 = smaArr(c, 20), sma50 = smaArr(c, 50), sma200 = smaArr(c, 200), rsi = rsiArr(c), e12 = emaArr(c, 12), e26 = emaArr(c, 26); const macd = c.map((_, i) => e12[i] - e26[i]), sig = emaArr(macd, 9);
  const sd20 = c.map((_, i) => i < 19 ? null : std(c.slice(i - 19, i + 1))); return { sma20, sma50, sma200, rsi, macd, sig, sd20 }; }
const RULES = [
  { id: 'golden', name: 'Cruce dorado (SMA 50 cruza arriba de la SMA 200)', f: (s, I, i) => I.sma200[i - 1] != null && I.sma50[i - 1] <= I.sma200[i - 1] && I.sma50[i] > I.sma200[i] },
  { id: 'rsi30', name: 'RSI 14 sale de sobreventa (cruza 30 hacia arriba)', f: (s, I, i) => I.rsi[i - 1] != null && I.rsi[i - 1] < 30 && I.rsi[i] >= 30 },
  { id: 'macd', name: 'MACD cruza la señal hacia arriba por debajo de cero', f: (s, I, i) => I.macd[i - 1] <= I.sig[i - 1] && I.macd[i] > I.sig[i] && I.macd[i] < 0 },
  { id: 'breakout', name: 'Ruptura de máximo de 52 semanas', f: (s, I, i) => i >= 252 && s.c[i] > Math.max(...s.h.slice(i - 252, i)) },
  { id: 'pullback', name: 'Cierre bajo la banda de Bollinger inferior con precio sobre la SMA 200', f: (s, I, i) => I.sma200[i] != null && I.sd20[i] != null && s.c[i] < I.sma20[i] - 2 * I.sd20[i] && s.c[i] > I.sma200[i] }
];
function backtest(s, I) { const c = s.c, n = c.length, out = {}, base20 = [], base60 = [];
  for (let i = 200; i + 20 < n; i++) { base20.push(c[i + 20] / c[i] - 1); if (i + 60 < n) base60.push(c[i + 60] / c[i] - 1); }
  for (const R of RULES) { const ev = []; let last = -999, active = null;
    for (let i = 201; i < n; i++) { if (R.f(s, I, i) && i - last >= 20) { last = i; ev.push({ i, f20: i + 20 < n ? c[i + 20] / c[i] - 1 : null, f60: i + 60 < n ? c[i + 60] / c[i] - 1 : null }); if (i >= n - 5) active = dayStr(s.t[i]); } }
    const e20 = ev.map(e => e.f20).filter(x => x != null), e60 = ev.map(e => e.f60).filter(x => x != null);
    out[R.id] = { name: R.name, n: e20.length, hit: e20.length ? e20.filter(x => x > 0).length / e20.length : null, avg20: e20.length ? mean(e20) : null, avg60: e60.length ? mean(e60) : null, edge20: e20.length ? mean(e20) - mean(base20) : null, active, last: ev.length ? dayStr(s.t[ev.at(-1).i]) : null }; }
  return { rules: out, base20: mean(base20), base60: mean(base60) }; }
// estado actual discretizado para la búsqueda de análogos
function stateKey(s, I, i) { const r = I.rsi[i], d = I.sma200[i] ? s.c[i] / I.sma200[i] - 1 : null, m = i >= 60 ? s.c[i] / s.c[i - 60] - 1 : null; if (r == null || d == null || m == null) return null;
  const rb = r < 30 ? 0 : r < 45 ? 1 : r < 55 ? 2 : r < 70 ? 3 : 4, db = d < -0.25 ? 0 : d < -0.10 ? 1 : d < 0 ? 2 : d < 0.10 ? 3 : d < 0.25 ? 4 : 5, mb = m < -0.20 ? 0 : m < 0 ? 1 : m < 0.20 ? 2 : 3; return rb + '|' + db + '|' + mb; }
const STATE_TXT = k => { if (!k) return '–'; const [r, d, m] = k.split('|').map(Number); return `RSI ${['<30', '30–45', '45–55', '55–70', '>70'][r]} · vs SMA200 ${['< −25%', '−25 a −10%', '−10 a 0%', '0 a +10%', '+10 a +25%', '> +25%'][d]} · 3 meses ${['< −20%', '−20 a 0%', '0 a +20%', '> +20%'][m]}`; };

// ---------- 5. Monte Carlo (bootstrap por bloques) ----------
function monteCarlo(r, last, lvls, H = 60, N = 2000, seed = 7) { const R = r.slice(-504), rand = rng(seed), B = 5, fin = [], band = Array.from({ length: H }, () => []); const touch = lvls.map(() => 0);
  for (let p = 0; p < N; p++) { let x = Math.log(last), t = 0; const hit = lvls.map(() => false);
    while (t < H) { const st = Math.floor(rand() * (R.length - B)); for (let k = 0; k < B && t < H; k++, t++) { x += R[st + k]; const px = Math.exp(x); band[t].push(px); lvls.forEach((L, j) => { if (!hit[j] && ((L.dir > 0 && px >= L.p) || (L.dir < 0 && px <= L.p))) hit[j] = true; }); } }
    fin.push(Math.exp(x) / last - 1); hit.forEach((h, j) => { if (h) touch[j]++; }); }
  return { pUp: fin.filter(v => v > 0).length / N, p5: quantile(fin, 0.05), p25: quantile(fin, 0.25), p50: quantile(fin, 0.5), p75: quantile(fin, 0.75), p95: quantile(fin, 0.95),
    fan: band.map(a => [quantile(a, 0.05), quantile(a, 0.25), quantile(a, 0.5), quantile(a, 0.75), quantile(a, 0.95)]), touch: lvls.map((L, j) => ({ ...L, prob: touch[j] / N })) }; }

// ---------- 6. volumen ----------
function volumeProfile(s, n = 252, bins = 40) { const k0 = Math.max(0, s.c.length - n); let lo = Infinity, hi = -Infinity; for (let i = k0; i < s.c.length; i++) { lo = Math.min(lo, s.l[i]); hi = Math.max(hi, s.h[i]); }
  const w = (hi - lo) / bins, vol = Array(bins).fill(0); for (let i = k0; i < s.c.length; i++) { const tp = (s.h[i] + s.l[i] + s.c[i]) / 3; const b = Math.min(bins - 1, Math.floor((tp - lo) / w)); vol[b] += s.v[i] * tp; }
  const pocB = vol.indexOf(Math.max(...vol)), tot = vol.reduce((a, b) => a + b, 0); let a = pocB, b = pocB, acc = vol[pocB];
  while (acc < 0.7 * tot && (a > 0 || b < bins - 1)) { const va = a > 0 ? vol[a - 1] : -1, vb = b < bins - 1 ? vol[b + 1] : -1; if (va >= vb) { a--; acc += vol[a]; } else { b++; acc += vol[b]; } }
  return { lo, hi, w, vol, poc: lo + (pocB + 0.5) * w, vaLo: lo + a * w, vaHi: lo + (b + 1) * w }; }
function obvCmf(s) { const n = s.c.length; let obv = 0; const o = [0]; for (let i = 1; i < n; i++) { obv += s.c[i] > s.c[i - 1] ? s.v[i] : s.c[i] < s.c[i - 1] ? -s.v[i] : 0; o.push(obv); }
  let mfv = 0, vv = 0; for (let i = n - 20; i < n; i++) { const rg = s.h[i] - s.l[i]; if (rg > 0) mfv += ((s.c[i] - s.l[i]) - (s.h[i] - s.c[i])) / rg * s.v[i]; vv += s.v[i]; }
  const slope = a => { const y = a.slice(-20), xm = 9.5, ym = mean(y); let num = 0, den = 0; y.forEach((v, i) => { num += (i - xm) * (v - ym); den += (i - xm) ** 2; }); return num / den; };
  const obvUp = slope(o) > 0, pxUp = slope(s.c) > 0; return { cmf: vv ? mfv / vv : 0, obvUp, pxUp, div: obvUp !== pxUp ? (obvUp ? 'alcista' : 'bajista') : null }; }
function avwap(s, from) { let pv = 0, v = 0; for (let i = from; i < s.c.length; i++) { const tp = (s.h[i] + s.l[i] + s.c[i]) / 3; pv += tp * s.v[i]; v += s.v[i]; } return v ? pv / v : null; }

// ---------- análisis por activo ----------
const B = {}; for (const b of D.bench) { const s = raw(b); if (s) B[b] = s; }
const ENERGY = /Energ/; const ARGS = new Set(['ARG']);
const assets = [];
for (const u of D.universo) {
  let s = u.usd ? raw(u.usd) : null, conv = false; const loc = u.loc ? raw(u.loc) : null;
  if (!s && loc) { s = toUSD(loc); conv = true; }
  if (!s || s.c.length < 260) continue;
  assets.push({ ...u, s, loc, conv });
}
const pooled = new Map(); // análogos de todo el universo
function addPool(k, f20, f60) { if (!k) return; let p = pooled.get(k); if (!p) { p = { f20: [], f60: [] }; pooled.set(k, p); } if (f20 != null) p.f20.push(f20); if (f60 != null) p.f60.push(f60); }
const allF60 = [];

for (const A of assets) {
  const s = A.s, c = s.c, n = c.length, r = logret(c), I = indicators(s), last = c[n - 1];
  A.I = I; A.last = last; A.date = dayStr(s.t[n - 1]);
  const ret = k => n > k ? last / c[n - 1 - k] - 1 : null;
  A.ret = { m1: ret(21), m3: ret(63), m6: ret(126), y1: ret(252), mom12_1: n > 252 ? c[n - 22] / c[n - 253] - 1 : null };
  // riesgo
  const volHist = []; for (let i = 21; i < r.length; i += 5) volHist.push(std(r.slice(i - 20, i)) * Math.sqrt(252));
  A.risk = { vol20: annVol(r, 20), vol60: annVol(r, 60), vol1y: annVol(r, 252), volPct: pctRank(volHist, annVol(r, 20)), dd: drawdowns(c, s.t), var1: varCvar(r.slice(-504), 1), var5: varCvar(r.slice(-504), 5), garch: garch(r.slice(-1000)) };
  A.sharpe1y = A.ret.y1 != null ? (Math.exp(mean(r.slice(-252)) * 252) - 1) / A.risk.vol1y : null;
  // estadística
  A.stats = { ...moments(r.slice(-504)), hurst: hurst(r), ac1d: autocorr(r.slice(-504), 1) };
  { const w = []; for (let i = n - 1; i >= 5; i -= 5) w.unshift(Math.log(c[i] / c[i - 5])); A.stats.ac1w = autocorr(w, 1); A.hmm = hmm2(w.slice(-260)); }
  A.season = seasonality(s.t, c);
  // relativo
  A.rel = { spy: betaCorr(s, B.SPY), eem: betaCorr(s, B.EEM), argt: betaCorr(s, B.ARGT), oil: ENERGY.test(A.sector) ? betaCorr(s, B['CL=F']) : null };
  // tendencia y técnico
  const i = n - 1; A.tech = { rsi: I.rsi[i], vsSma200: last / I.sma200[i] - 1, vsSma50: last / I.sma50[i] - 1, golden: I.sma50[i] > I.sma200[i], sma200Up: I.sma200[i] > I.sma200[i - 20], hi52: Math.max(...s.h.slice(-252)), lo52: Math.min(...s.l.slice(-252)) };
  A.tech.offHi = last / A.tech.hi52 - 1; A.tech.offLo = last / A.tech.lo52 - 1;
  A.trendScore = (last > I.sma200[i] ? 1 : 0) + (A.tech.golden ? 1 : 0) + (A.tech.sma200Up ? 1 : 0);
  // backtest
  A.bt = backtest(s, I);
  for (let k = 200; k < n - 20; k++) { const f60 = k + 60 < n ? c[k + 60] / c[k] - 1 : null; addPool(stateKey(s, I, k), c[k + 20] / c[k] - 1, f60); if (f60 != null) allF60.push(f60); }
  A.state = stateKey(s, I, i);
  { const own20 = [], own60 = []; for (let k = 200; k < n - 20; k++) if (stateKey(s, I, k) === A.state) { own20.push(c[k + 20] / c[k] - 1); if (k + 60 < n) own60.push(c[k + 60] / c[k] - 1); } A.ownAnalog = { n: own20.length, avg20: own20.length ? mean(own20) : null, avg60: own60.length ? mean(own60) : null, hit20: own20.length ? own20.filter(x => x > 0).length / own20.length : null }; }
  // Monte Carlo
  const hi60 = Math.max(...s.h.slice(-60)), lo60 = Math.min(...s.l.slice(-60));
  A.mc = monteCarlo(r, last, [{ name: 'máx. 60 ruedas', p: hi60, dir: 1 }, { name: 'mín. 60 ruedas', p: lo60, dir: -1 }, { name: '+15%', p: last * 1.15, dir: 1 }, { name: '−15%', p: last * 0.85, dir: -1 }], 60, 2000, A.sim.length * 97 + 13);
  // volumen
  A.vp = volumeProfile(s); A.flow = obvCmf(s);
  const k52h = n - 252 + s.h.slice(-252).indexOf(A.tech.hi52), k52l = n - 252 + s.l.slice(-252).indexOf(A.tech.lo52);
  A.vwapHi = avwap(s, k52h); A.vwapLo = avwap(s, k52l);
  // fundamentales
  A.fund = A.usd && D.fund[A.usd] ? D.fund[A.usd] : null;
  if (A.fund && A.fund.fcf != null && A.fund.mcap) A.fund.fcfY = A.fund.fcf / A.fund.mcap;
  if (A.fund && A.fund.target && !A.conv) A.fund.upside = A.fund.target / last - 1;
  // CEDEAR / CCL implícito
  if (A.loc && A.usd) { const L = A.loc, [il, iu] = alignIdx(L, s), rawR = [];
    for (let k = Math.max(0, il.length - 60); k < il.length; k++) { const d = L.t[il[k]], ccl = CCL.get(d); if (ccl) rawR.push(ccl * s.c[iu[k]] / L.c[il[k]]); }
    if (rawR.length > 10) { const med = quantile(rawR, 0.5); const ratio = A.ratio || snapRatio(med);
      const hist = []; for (let k = Math.max(0, il.length - 60); k < il.length; k++) { const d = L.t[il[k]], ccl = CCL.get(d); if (ccl) hist.push(L.c[il[k]] * ratio / s.c[iu[k]] / ccl - 1); }
      const kL = il.length - 1, fit = med / ratio - 1;
      // el desvío contra su propio promedio no depende del ratio; la brecha absoluta sí (solo es confiable con ratio conocido o bien inferido)
      A.cedear = { ratio, ratioInfer: !A.ratio, fit, reliable: !!A.ratio || Math.abs(fit) < 0.02, cclImp: L.c[il[kL]] * ratio / s.c[iu[kL]], brecha: hist.at(-1), brechaAvg: mean(hist), dev: (1 + hist.at(-1)) / (1 + mean(hist)) - 1, brechaZ: (hist.at(-1) - mean(hist)) / (std(hist) || 1), locLast: L.c.at(-1), locDate: dayStr(L.t.at(-1)) }; } }
}
function snapRatio(x) { const C = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 9, 10, 12, 13, 14, 15, 16, 18, 20, 22, 24, 25, 26, 28, 30, 32, 35, 36, 40, 44, 45, 48, 50, 52, 54, 56, 60, 64, 65, 70, 72, 75, 80, 90, 100, 108, 110, 120, 125, 130, 144, 150, 160, 180, 200, 216, 240, 250, 300, 360, 400, 500, 600, 1000];
  let b = C[0]; for (const v of C) if (Math.abs(Math.log(v / x)) < Math.abs(Math.log(b / x))) b = v; return b; }

// ondas de Elliott (elliott.js): conteos diario y semanal, sesgo combinado, objetivo e invalidación
const tEW = performance.now();
for (const A of assets) { try { A.ew = EWQ.analyze(A.s); } catch (e) { A.ew = null; } }
const ewMs = performance.now() - tEW;
// opciones (opciones.js): cadena de EE.UU. y cadena local de BYMA
for (const A of assets) { try {
  const u = D.universo.find(x => x.sim === A.sim) || {}, locSym = u.loc;
  let rvLoc = null; if (A.loc && A.loc.c.length > 21) { const r = logret(A.loc.c.slice(-21)); rvLoc = std(r) * Math.sqrt(252); }
  A.opt = { us: A.usd ? OPQ.us(A.usd, A.risk.vol20) : null, ba: A.loc && locSym ? OPQ.byma(locSym, A.loc.c.at(-1), rvLoc) : null };
} catch (e) { A.opt = null; } }
// macro (macro.js): sensibilidad al dólar (DXY) y a la tasa a 10 años, y viento macro esperado
for (const A of assets) { try { const se = MQ.sens(A.s); A.macro = se ? { ...se, viento: MQ.viento(se) } : null; } catch (e) { A.macro = null; } }
// validación walk-forward: la señal solo pesa en el puntaje si mostró ventaja histórica
let ewBT = null; try { ewBT = EWQ.backtestSync(assets.map(A => A.s)); } catch (e) { ewBT = null; }
const EW_W = ewBT && ewBT.edge ? 10 : 0;

// análogos agrupados de todo el universo
const base60all = mean(allF60);
for (const A of assets) { const p = pooled.get(A.state); A.analog = p ? { n: p.f20.length, avg20: mean(p.f20), med20: quantile(p.f20, 0.5), hit20: p.f20.filter(x => x > 0).length / p.f20.length, avg60: p.f60.length ? mean(p.f60) : null, hit60: p.f60.length ? p.f60.filter(x => x > 0).length / p.f60.length : null, edge60: p.f60.length ? mean(p.f60) - base60all : null } : null; }

// ---------- pares cointegrados ----------
const pairs = [];
{ const groups = {}; assets.forEach(A => { if (A.conv) return; const g = A.tipo === 'ETF' ? 'ETF' : A.sector; (groups[g] = groups[g] || []).push(A); });
  for (const g in groups) { const L = groups[g]; for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) { const p = pairTest(L[a], L[b]); if (p && p.corr > 0.5) { p.sector = g; pairs.push(p); } } }
  pairs.sort((x, y) => (y.coint - x.coint) || (Math.abs(y.z) - Math.abs(x.z))); }

// ---------- puntajes por factores ----------
const vals = f => assets.map(f);
const P = {
  mom: vals(A => A.ret.mom12_1), m6: vals(A => A.ret.m6), sharpe: vals(A => A.sharpe1y), edge: vals(A => A.analog ? A.analog.edge60 : null), mc: vals(A => A.mc.pUp),
  pe: vals(A => A.fund && A.fund.fpe > 0 ? -A.fund.fpe : null), ev: vals(A => A.fund && A.fund.evEbitda > 0 ? -A.fund.evEbitda : null), pb: vals(A => A.fund && A.fund.pb > 0 ? -A.fund.pb : null), fcfY: vals(A => A.fund ? A.fund.fcfY : null),
  ew: vals(A => A.ew ? A.ew.signal : null), mac: vals(A => A.macro && A.macro.viento ? A.macro.viento.total : null), bear: vals(A => 1 - A.hmm.pBull),
  roe: vals(A => A.fund ? A.fund.roe : null), mg: vals(A => A.fund ? A.fund.margin : null), de: vals(A => A.fund && A.fund.de != null ? -A.fund.de : null), revG: vals(A => A.fund ? A.fund.revG : null), epsG: vals(A => A.fund ? A.fund.epsG : null), up: vals(A => A.fund ? A.fund.upside : null)
};
const avgNN = a => { const x = a.filter(v => v != null); return x.length ? mean(x) : null; };
for (const A of assets) { const f = A.fund;
  A.sc = { mom: avgNN([pctRank(P.mom, A.ret.mom12_1), pctRank(P.m6, A.ret.m6)]), trend: A.trendScore / 3 * 100, risk: pctRank(P.sharpe, A.sharpe1y), edge: A.analog ? pctRank(P.edge, A.analog.edge60) : null, mc: pctRank(P.mc, A.mc.pUp),
    value: f ? avgNN([pctRank(P.pe, f.fpe > 0 ? -f.fpe : null), pctRank(P.ev, f.evEbitda > 0 ? -f.evEbitda : null), pctRank(P.pb, f.pb > 0 ? -f.pb : null), pctRank(P.fcfY, f.fcfY)]) : null,
    quality: f ? avgNN([pctRank(P.roe, f.roe), pctRank(P.mg, f.margin), pctRank(P.de, f.de != null ? -f.de : null)]) : null,
    growth: f ? avgNN([pctRank(P.revG, f.revG), pctRank(P.epsG, f.epsG)]) : null, analysts: f ? pctRank(P.up, f.upside) : null,
    elliott: A.ew ? pctRank(P.ew, A.ew.signal) : null };
  const W = { mom: 20, trend: 15, value: 15, quality: 15, growth: 10, edge: 10, risk: 10, mc: 5, elliott: EW_W }; let s = 0, w = 0; for (const k in W) if (A.sc[k] != null) { s += A.sc[k] * W[k]; w += W[k]; } A.score = s / w;
  // puntaje short (0–100): cuanto más alto, más argumentos para que siga bajando
  A.sc.macro = A.macro && A.macro.viento ? pctRank(P.mac, A.macro.viento.total) : null;
  { const inv = v => v == null ? null : 100 - v, SW = { mom: 25, trend: 20, edge: 15, bear: 10, mc: 10, value: 10, macro: 5, quality: 5, elliott: EW_W };
    const SV = { mom: inv(A.sc.mom), trend: inv(A.sc.trend), edge: inv(A.sc.edge), bear: pctRank(P.bear, 1 - A.hmm.pBull), mc: inv(A.sc.mc), value: inv(A.sc.value), macro: inv(A.sc.macro), quality: inv(A.sc.quality), elliott: inv(A.sc.elliott) };
    let s2 = 0, w2 = 0; for (const k in SW) if (SV[k] != null && SW[k]) { s2 += SV[k] * SW[k]; w2 += SW[k]; } A.shortScore = s2 / w2; }
  // banderas de riesgo
  A.flags = []; { const r = logret(A.s.c); if (r.some(x => Math.abs(x) > Math.log(1.6))) A.flags.push('revisar datos: salto de más de 60% en un día'); } if (A.risk.vol20 > 0.6) A.flags.push('volatilidad muy alta'); if (A.risk.dd.cur < -0.4) A.flags.push(`${Math.round(A.risk.dd.cur * 100)}% desde el máximo`); if (A.hmm.pBull < 0.3) A.flags.push('régimen bajista'); if (A.tech.rsi > 75) A.flags.push('sobrecompra'); if (A.flow.div === 'bajista') A.flags.push('OBV diverge a la baja');
  if (A.ew && A.ew.signal <= -0.3 && A.ew.ref) A.flags.push(`Elliott bajista: ${A.ew.ref.why}`);
  { const o = A.opt && (A.opt.us || A.opt.ba); if (o) { if (o.ivrv > 1.6) A.flags.push('opciones esperan un movimiento grande (volatilidad implícita alta)'); if (o.pcrVol > 1.5 && (o.cv + o.pv) > 200) A.flags.push('fuerte demanda de puts');
    if (o.main && o.main.unusual && o.main.unusual.length) A.flags.push(`actividad inusual en ${o.main.unusual[0].t}s`); } }
}

// ---------- perfiles de oportunidad ----------
const fmtP = x => (x >= 0 ? '+' : '') + (x * 100).toFixed(1).replace('.', ',') + '%';
const PROFILES = [
  { id: 'momentum', name: 'Momentum con tendencia', desc: 'Tendencia alcista completa (precio > SMA 200, SMA 50 > SMA 200 y SMA 200 subiendo), fuerte retorno 12–1 meses y sin sobrecompra extrema. Ordenado por momentum y retorno ajustado por riesgo.',
    pick: A => A.trendScore === 3 && A.tech.rsi < 75 && A.sc.mom >= 60, rank: A => A.sc.mom * 0.6 + (A.sc.risk || 0) * 0.4,
    why: A => [`12–1m ${fmtP(A.ret.mom12_1)}`, `Sharpe 1a ${A.sharpe1y.toFixed(2).replace('.', ',')}`, `RSI ${A.tech.rsi.toFixed(0)}`] },
  { id: 'pullback', name: 'Pullback en tendencia alcista', desc: 'Activos en tendencia alcista de largo plazo (sobre una SMA 200 que sube) que corrigieron: RSI bajo 45 o un 7–25% por debajo del máximo de 52 semanas. Ordenado por ventaja histórica de los análogos y calidad de tendencia.',
    pick: A => A.last > A.I.sma200.at(-1) && A.tech.sma200Up && (A.tech.rsi < 45 || (A.tech.offHi < -0.07 && A.tech.offHi > -0.25)), rank: A => (A.sc.edge || 50) * 0.5 + (A.sc.quality || 50) * 0.2 + (A.sc.mc || 50) * 0.3,
    why: A => [`RSI ${A.tech.rsi.toFixed(0)}`, `${fmtP(A.tech.offHi)} vs máx. 52s`, A.analog ? `análogos 60d ${fmtP(A.analog.avg60)}` : ''] },
  { id: 'value', name: 'Valor + calidad', desc: 'Múltiplos bajos (P/E forward, EV/EBITDA, P/VL, rendimiento del flujo libre) combinados con rentabilidad alta (ROE, margen) y deuda baja, respecto del resto del universo.',
    pick: A => A.sc.value != null && A.sc.quality != null && A.sc.value >= 55 && A.sc.quality >= 55, rank: A => A.sc.value * 0.5 + A.sc.quality * 0.35 + (A.sc.trend) * 0.15,
    why: A => [A.fund.fpe ? `P/E fwd ${A.fund.fpe.toFixed(1).replace('.', ',')}` : '', A.fund.roe != null ? `ROE ${(A.fund.roe * 100).toFixed(0)}%` : '', A.fund.upside != null ? `analistas ${fmtP(A.fund.upside)}` : ''] },
  { id: 'contrarian', name: 'Contrarian: sobreventa extrema', desc: 'Caídas fuertes (más de 30% desde el máximo, RSI bajo 40) donde los análogos históricos del universo muestran retornos posteriores mejores que el promedio. Alto riesgo: son cuchillos que caen hasta que dejan de caer.',
    pick: A => A.risk.dd.cur < -0.30 && A.tech.rsi < 40 && A.analog && A.analog.edge60 > 0, rank: A => (A.sc.edge || 0) * 0.5 + (A.sc.value || 50) * 0.3 + (A.flow.div === 'alcista' ? 20 : 0),
    why: A => [`${fmtP(A.risk.dd.cur)} desde máx.`, `RSI ${A.tech.rsi.toFixed(0)}`, `análogos 60d ${fmtP(A.analog.avg60)} (${A.analog.n} casos)`] },
  { id: 'elliott', name: 'Ondas de Elliott: setup alcista', desc: 'Los conteos de Elliott válidos (diario y semanal, ponderados por su ajuste a Fibonacci) coinciden en que viene una suba: onda 3 con recorrido, fin de una corrección 2 o 4, o fin de una A-B-C. Ordenado por señal y relación objetivo / invalidación. La invalidación es el nivel donde el conteo deja de valer.',
    pick: A => A.ew && A.ew.signal >= 0.25 && A.ew.ref && A.ew.ref.bias > 0, rank: A => A.ew.signal * 100 + (A.ew.rr ? Math.min(A.ew.rr, 4) * 5 : 0),
    why: A => [`${A.ew.ref === A.ew.D.best ? 'diario' : 'semanal'}: ${A.ew.ref.why}`, A.ew.toTarget != null ? `objetivo ${fmtP(A.ew.toTarget)}` : '', A.ew.toInval != null ? `invalida ${fmtP(A.ew.toInval)}` : ''] },
  { id: 'short_trend', short: true, name: 'Short: tendencia bajista que sigue', desc: 'Para vender en corto: tendencia bajista completa (precio bajo una SMA 200 que baja y SMA 50 bajo la SMA 200), momentum entre los más débiles del universo y régimen de Markov bajista, sin sobreventa extrema (RSI 35–65, así no se vende en el piso). Ordenado por puntaje short.',
    pick: A => A.trendScore === 0 && A.sc.mom != null && A.sc.mom <= 35 && A.tech.rsi >= 35 && A.tech.rsi <= 65 && A.hmm.pBull < 0.5, rank: A => A.shortScore,
    why: A => [`12–1m ${fmtP(A.ret.mom12_1)}`, `${fmtP(A.tech.vsSma200)} vs SMA 200`, `régimen bajista ${Math.round((1 - A.hmm.pBull) * 100)}%`, A.macro && A.macro.viento && A.macro.viento.total < -0.01 ? `viento macro ${fmtP(A.macro.viento.total)}` : ''] },
  { id: 'short_top', short: true, name: 'Short: agotamiento en techo', desc: 'Para vender en corto: activos estirados (RSI sobre 68 o a menos de 4% del máximo de 52 semanas) con señales de que la suba pierde fuerza: OBV que diverge a la baja, Elliott bajista o análogos históricos que rinden menos que el promedio. Mayor riesgo: los techos se confirman tarde.',
    pick: A => (A.tech.rsi > 68 || A.tech.offHi > -0.04) && ((A.flow.div === 'bajista') + (A.ew && A.ew.signal <= -0.15 ? 1 : 0) + (A.analog && A.analog.edge60 < 0 ? 1 : 0)) >= 2, rank: A => A.shortScore * 0.5 + A.tech.rsi * 0.5,
    why: A => [`RSI ${A.tech.rsi.toFixed(0)}`, A.flow.div === 'bajista' ? 'OBV diverge a la baja' : '', A.ew && A.ew.signal <= -0.15 ? `Elliott ${A.ew.ref ? A.ew.ref.why : 'bajista'}` : '', A.analog ? `análogos 60d ${fmtP(A.analog.avg60)}` : ''] },
  { id: 'season', name: 'Estacionalidad favorable', desc: 'Activos cuyo mes calendario actual fue positivo en al menos 4 de los últimos 5 años, con retorno promedio del mes mayor a 2%.',
    pick: A => { const m = new Date(A.s.t.at(-1) * 86400000).getUTCMonth(), x = A.season[m]; return x.n >= 4 && x.hit >= 0.8 && x.avg > 0.02; }, rank: A => { const m = new Date(A.s.t.at(-1) * 86400000).getUTCMonth(); return A.season[m].avg * 100 + A.season[m].hit * 10; },
    why: A => { const m = new Date(A.s.t.at(-1) * 86400000).getUTCMonth(), x = A.season[m]; return [`mes actual: prom. ${fmtP(x.avg)}`, `positivo ${Math.round(x.hit * x.n)}/${x.n} años`]; } }
];
for (const Pf of PROFILES) Pf.list = assets.filter(A => { try { return Pf.pick(A); } catch (e) { return false; } }).sort((a, b) => Pf.rank(b) - Pf.rank(a));
const cedears = assets.filter(A => A.cedear && A.tipo !== 'ARG').sort((a, b) => a.cedear.dev - b.cedear.dev);
for (const A of assets) A.partial = A.sc.value == null;

return { D, assets, pairs, PROFILES, cedears, RULES, ewMs, ewBT, EW_W, cclLast, cclDate: dayStr(cclDays.at(-1)), STATE_TXT, dayStr, smaArr, base60all, pooledN: [...pooled.values()].reduce((s, p) => s + p.f20.length, 0) };
})();
