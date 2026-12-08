'use strict';
// =====================================================================
// Simulador de carteras: arma carteras en cada fecha de rebalanceo con
// los datos disponibles hasta ese día, las opera con costos y mide cómo
// terminaron. Prueba todos los indicadores y osciladores solos y de a
// pares, y después cruza los mejores con universo, cantidad de activos,
// frecuencia, filtros de tendencia, ponderación y stop.
// - mitad del período para elegir (dentro de muestra) y la otra mitad
//   para comprobar (fuera de muestra)
// - walk-forward: cada 6 meses elige la mejor estrategia con lo que se
//   sabía hasta ese día y la usa los 6 meses siguientes
// - Sharpe deflactado: cuánto del mejor resultado puede ser suerte por
//   haber probado miles de combinaciones
// =====================================================================
(async () => {
const $ = id => document.getElementById(id);
const nf = (x, d = 2) => x == null || !isFinite(x) ? '–' : x.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
const pc = (x, d = 1) => x == null || !isFinite(x) ? '–' : (x >= 0 ? '+' : '') + nf(x * 100, d) + '%';
const pp = (x, d = 0) => x == null || !isFinite(x) ? '–' : nf(x * 100, d) + '%';
const cls = x => x == null || !isFinite(x) ? '' : x >= 0 ? 'pos' : 'neg';
const dstr = t => new Date(t * 86400000).toISOString().slice(0, 10);
const fdate = t => { const d = new Date(t * 86400000); return d.getUTCDate() + '/' + (d.getUTCMonth() + 1) + '/' + d.getUTCFullYear(); };
const tick = () => new Promise(r => setTimeout(r, 0));
const prog = (t, f) => { $('prog').textContent = t + (f != null ? ` · ${Math.round(f * 100)}%` : ''); };
const t0 = Date.now();

// ---------- datos alineados al calendario de EE.UU. ----------
prog('Preparando datos');
await tick();
const D = Q.D, A = Q.assets.filter(s => s.s && s.s.c.length > 300), nA = A.length;
const MT = D.series['SPY'].t, T = MT.length;
function align(s) { const c = new Float64Array(T).fill(NaN), own = new Int32Array(T).fill(-1); let j = 0;
  for (let d = 0; d < T; d++) { while (j + 1 < s.t.length && s.t[j + 1] <= MT[d]) j++; if (s.t[j] <= MT[d]) { c[d] = s.c[j]; own[d] = j; } }
  return { c, own }; }
const C = [], OWN = [], FA = [];
for (const a of A) { const r = align(a.s); C.push(r.c); OWN.push(r.own); let f = 0; while (f < T && !(r.c[f] > 0)) f++; FA.push(f); }
const benchC = sym => D.series[sym] ? align(D.series[sym]).c : null;
const SPYc = benchC('SPY'), ARGTc = benchC('ARGT'), IRX = benchC('^IRX');
const rf = new Float64Array(T); { let last = 0.04; for (let d = 0; d < T; d++) { if (IRX && IRX[d] > 0) last = IRX[d] / 100; rf[d] = last; } }
const rfCum = new Float64Array(T + 1); for (let d = 0; d < T; d++) rfCum[d + 1] = rfCum[d] + rf[d] / 252;
function smaFull(c, p) { const o = new Float64Array(T).fill(NaN); let s = 0, n = 0; for (let d = 0; d < T; d++) { const v = c[d]; if (!(v > 0)) { s = 0; n = 0; continue; } s += v; n++; if (n > p) s -= c[d - p]; if (n >= p) o[d] = s / p; } return o; }
const REG = { spy: { c: SPYc, sma: smaFull(SPYc, 200) }, argt: ARGTc ? { c: ARGTc, sma: smaFull(ARGTc, 200) } : null };
if (!REG.argt) REG.argt = REG.spy;

// inicio: cuando al menos el 60% de los activos tiene un año de historia
let S0 = 260; while (S0 < T - 300 && A.filter((_, a) => FA[a] <= S0 - 252).length < 0.6 * nA) S0++;
const E = T - 1, L = E - S0 + 1, MID = S0 + Math.floor(L / 2);
const GD = []; for (let d = S0; d <= E; d += 5) GD.push(d); const KE = GD.length; const GDE = GD.concat([E]);
const U = { all: [...Array(nA).keys()], ARG: A.map((a, i) => a.tipo === 'ARG' ? i : -1).filter(i => i >= 0), CED: A.map((a, i) => a.tipo !== 'ARG' ? i : -1).filter(i => i >= 0) };
const UNAME = { all: 'Todos', ARG: 'Solo argentinas', CED: 'Solo CEDEARs y ETFs' };

// ---------- indicadores y osciladores en cada fecha de rebalanceo ----------
const FACT = [
  { id: 'mom12', name: 'Momentum 12 meses (sin el último)', grp: 'Momentum' },
  { id: 'mom6', name: 'Momentum 6 meses', grp: 'Momentum' },
  { id: 'mom3', name: 'Momentum 3 meses', grp: 'Momentum' },
  { id: 'sharpe6', name: 'Momentum ajustado por riesgo (6 m)', grp: 'Momentum' },
  { id: 'rev1', name: 'Reversión de 1 mes (lo que más cayó)', grp: 'Reversión' },
  { id: 'tr200', name: 'Distancia sobre la SMA 200', grp: 'Tendencia' },
  { id: 'tr50', name: 'Distancia sobre la SMA 50', grp: 'Tendencia' },
  { id: 'cross', name: 'SMA 50 sobre SMA 200', grp: 'Tendencia' },
  { id: 'hi52', name: 'Cerca del máximo de 52 semanas', grp: 'Tendencia', opp: 'dd52' },
  { id: 'dd52', name: 'Lejos del máximo de 52 semanas', grp: 'Reversión', opp: 'hi52' },
  { id: 'brk55', name: 'Ruptura de 55 ruedas (Donchian)', grp: 'Tendencia' },
  { id: 'rsiHi', name: 'RSI 14 alto (fuerza)', grp: 'Osciladores', opp: 'rsiLo' },
  { id: 'rsiLo', name: 'RSI 14 bajo (sobreventa)', grp: 'Osciladores', opp: 'rsiHi' },
  { id: 'macd', name: 'Histograma del MACD', grp: 'Osciladores' },
  { id: 'stoLo', name: 'Estocástico bajo (sobreventa)', grp: 'Osciladores' },
  { id: 'bbLo', name: 'Bollinger %B bajo (reversión)', grp: 'Osciladores' },
  { id: 'lowvol', name: 'Baja volatilidad (60 ruedas)', grp: 'Riesgo' },
  { id: 'ew', name: 'Señal de Elliott', grp: 'Elliott' }
];
const FI = Object.fromEntries(FACT.map((f, i) => [f.id, i])), NF = FACT.length;
const P = FACT.map(() => GDE.map(() => new Float32Array(nA).fill(NaN)));   // percentil 0..1 en cada fecha
const S200 = GDE.map(() => new Float64Array(nA).fill(NaN)), VOL = GDE.map(() => new Float64Array(nA).fill(NaN));
function emaArr(c, f, p) { const o = new Float64Array(T).fill(NaN), m = 2 / (p + 1); for (let d = f; d < T; d++) o[d] = d === f ? c[d] : c[d] * m + o[d - 1] * (1 - m); return o; }
for (let a = 0; a < nA; a++) {
  const c = C[a], f = FA[a];
  // RSI de Wilder y MACD sobre toda la serie
  const rsi = new Float64Array(T).fill(NaN); { let ag = 0, al = 0; for (let d = f + 1; d < T; d++) { const x = c[d] - c[d - 1], g = Math.max(x, 0), l = Math.max(-x, 0);
    if (d - f <= 14) { ag += g / 14; al += l / 14; if (d - f === 14) rsi[d] = 100 - 100 / (1 + ag / Math.max(al, 1e-12)); } else { ag = (ag * 13 + g) / 14; al = (al * 13 + l) / 14; rsi[d] = 100 - 100 / (1 + ag / Math.max(al, 1e-12)); } } }
  const e12 = emaArr(c, f, 12), e26 = emaArr(c, f, 26), macd = new Float64Array(T); for (let d = f; d < T; d++) macd[d] = e12[d] - e26[d];
  const sig = emaArr(macd, f, 9);
  GDE.forEach((d, k) => {
    if (d - 252 < f) return; const x = c[d];
    let s200 = 0, s50 = 0, s20 = 0, q20 = 0, mx252 = 0, mx55 = 0, hi14 = -Infinity, lo14 = Infinity;
    for (let j = d - 199; j <= d; j++) s200 += c[j]; for (let j = d - 49; j <= d; j++) s50 += c[j]; for (let j = d - 19; j <= d; j++) { s20 += c[j]; q20 += c[j] * c[j]; }
    for (let j = d - 251; j <= d; j++) if (c[j] > mx252) mx252 = c[j]; for (let j = d - 55; j < d; j++) if (c[j] > mx55) mx55 = c[j]; for (let j = d - 13; j <= d; j++) { if (c[j] > hi14) hi14 = c[j]; if (c[j] < lo14) lo14 = c[j]; }
    let m60 = 0, v60 = 0, m126 = 0, v126 = 0; for (let j = d - 59; j <= d; j++) m60 += Math.log(c[j] / c[j - 1]); m60 /= 60; for (let j = d - 59; j <= d; j++) v60 += (Math.log(c[j] / c[j - 1]) - m60) ** 2;
    for (let j = d - 125; j <= d; j++) m126 += Math.log(c[j] / c[j - 1]); m126 /= 126; for (let j = d - 125; j <= d; j++) v126 += (Math.log(c[j] / c[j - 1]) - m126) ** 2;
    const sma200 = s200 / 200, sma50 = s50 / 50, m20 = s20 / 20, sd20 = Math.sqrt(Math.max(0, q20 / 20 - m20 * m20)), vol60 = Math.sqrt(v60 / 59 * 252), sd126 = Math.sqrt(v126 / 125);
    S200[k][a] = sma200; VOL[k][a] = vol60;
    const V = { mom12: c[d - 21] / c[d - 252] - 1, mom6: x / c[d - 126] - 1, mom3: x / c[d - 63] - 1, sharpe6: sd126 > 0 ? m126 / sd126 : NaN, rev1: -(x / c[d - 21] - 1),
      tr200: x / sma200 - 1, tr50: x / sma50 - 1, cross: sma50 / sma200 - 1, hi52: x / mx252, dd52: -x / mx252, brk55: x / mx55 - 1,
      rsiHi: rsi[d], rsiLo: -rsi[d], macd: (macd[d] - sig[d]) / x, stoLo: hi14 > lo14 ? -(x - lo14) / (hi14 - lo14) : NaN, bbLo: sd20 > 0 ? -(x - (m20 - 2 * sd20)) / (4 * sd20) : NaN, lowvol: -vol60 };
    for (const id in V) if (isFinite(V[id])) P[FI[id]][k][a] = V[id];   // valores crudos: se pasan a percentil más abajo
  });
}
// Elliott: cada 20 ruedas (es lento) y en el último día con la señal del screener
{ const jobs = []; GD.forEach((d, k) => { if ((d - S0) % 20 === 0) for (let a = 0; a < nA; a++) if (d - 252 >= FA[a] && OWN[a][d] >= 300) jobs.push([k, a, d]); });
  let j = 0, tl = Date.now();
  while (j < jobs.length) { const [k, a, d] = jobs[j++]; try { P[FI.ew][k][a] = EWQ.signalAt(A[a].s, OWN[a][d]); } catch (e) { }
    if (Date.now() - tl > 120) { prog('Calculando ondas de Elliott en fechas pasadas', j / jobs.length); await tick(); tl = Date.now(); } }
  for (let a = 0; a < nA; a++) if (A[a].ew && isFinite(A[a].ew.signal)) P[FI.ew][KE][a] = A[a].ew.signal; }
// percentiles por fecha (0 = peor, 1 = mejor) entre todos los activos con dato
for (let f = 0; f < NF; f++) for (let k = 0; k <= KE; k++) { const v = P[f][k], idx = []; for (let a = 0; a < nA; a++) if (v[a] === v[a]) idx.push(a);
  if (idx.length < 10) { v.fill(NaN); continue; } idx.sort((x, y) => v[x] - v[y]); const n1 = idx.length - 1, out = new Float32Array(nA).fill(NaN); idx.forEach((a, r) => out[a] = r / n1); P[f][k] = out; }

// ---------- simulación ----------
// dir +1 compra, −1 venta en corto. costo por lado sobre el monto operado; el efectivo rinde la tasa de letras de EE.UU. (^IRX);
// en corto se paga además un costo anual por el préstamo de los papeles (borrow).
function sim(cfg, log) {
  const { fs, univ, N, reb, filt = 0, wt = 'eq', stop = 0, cost = 0.006, dir = 1, borrow = 0.04, full = false } = cfg;
  const ret = new Float32Array(L), n = new Float64Array(nA), entry = new Float64Array(nA), reg = univ === 'ARG' ? REG.argt : REG.spy, logs = log ? [] : null;
  let Eq = 1, held = [], trades = 0, turn = 0, costPaid = 0;
  for (let d = S0; d <= E; d++) {
    const e0 = Eq;
    if (d > S0 && held.length) {
      let pnl = 0, gross = 0; for (const a of held) { const r = C[a][d] / C[a][d - 1] - 1, rr = isFinite(r) ? r : 0; pnl += n[a] * rr; gross += n[a]; n[a] *= 1 + rr; }
      Eq += dir * pnl + (dir > 0 ? e0 - gross : e0) * rf[d - 1] / 252 - (dir < 0 ? gross * borrow / 252 : 0);
      if (stop) for (let i = held.length - 1; i >= 0; i--) { const a = held[i], p = C[a][d]; if (dir > 0 ? p < entry[a] * (1 - stop) : p > entry[a] * (1 + stop)) { const c0 = n[a] * cost; costPaid += c0 / Eq; turn += n[a] / Eq; Eq -= c0; n[a] = 0; held.splice(i, 1); trades++; } }
    } else if (d > S0) Eq += e0 * rf[d - 1] / 252;
    if (Eq < 0.02) Eq = 0.02;
    if ((d - S0) % reb === 0) {
      const k = (d - S0) / 5, cand = [];
      const regOff = (filt & 2) && !(dir > 0 ? reg.c[d] > reg.sma[d] : reg.c[d] < reg.sma[d]);
      if (!regOff) for (const a of U[univ]) { let s = 0, ok = true; for (const f of fs) { const v = P[f][k][a]; if (v !== v) { ok = false; break; } s += v; }
        if (!ok || (fs.length === 0 && !(d - 252 >= FA[a]))) continue;
        if ((filt & 1) && !(dir > 0 ? C[a][d] > S200[k][a] : C[a][d] < S200[k][a])) continue;
        cand.push([a, dir > 0 ? s : -s]); }
      cand.sort((x, y) => y[1] - x[1]); const pick = cand.slice(0, N), w = new Map(), den = full ? pick.length : N;
      if (pick.length) { if (wt === 'iv') { let sw = 0; for (const [a] of pick) sw += 1 / Math.max(0.05, VOL[k][a]); for (const [a] of pick) w.set(a, 1 / Math.max(0.05, VOL[k][a]) / sw * pick.length / den); } else for (const [a] of pick) w.set(a, 1 / den); }
      let tc = 0; const nh = [];
      for (const a of held) if (!w.has(a)) { tc += n[a]; trades++; n[a] = 0; }
      for (const [a, wa] of w) { const tg = wa * Eq; tc += Math.abs(tg - n[a]); if (n[a] === 0) { entry[a] = C[a][d]; trades++; } n[a] = tg; nh.push(a); }
      held = nh; const c0 = tc * cost; costPaid += c0 / Eq; turn += tc / Eq; Eq -= c0;
      if (log) logs.push({ d, pos: pick.map(([a]) => [a, w.get(a)]), eq: Eq });
    }
    ret[d - S0] = Eq / e0 - 1;
  }
  return { ret, trades, turn, costPaid, logs };
}
// métricas entre los días d0 y d1 (incluidos)
function met(r, d0 = S0, d1 = E) { let n = 0, s = 0, s2 = 0, eq = 1, pk = 1, mdd = 0;
  for (let d = d0; d <= d1; d++) { const x = r[d - S0]; n++; s += x; s2 += x * x; eq *= 1 + x; if (eq > pk) pk = eq; const dd = eq / pk - 1; if (dd < mdd) mdd = dd; }
  const m = s / n, sd = Math.sqrt(Math.max(1e-16, s2 / n - m * m)), rfm = (rfCum[d1 + 1] - rfCum[d0]) / n, cagr = eq ** (252 / n) - 1;
  return { cagr, vol: sd * Math.sqrt(252), sharpe: (m - rfm) / sd * Math.sqrt(252), mdd, tot: eq - 1, n }; }
function retOfPrice(c) { const r = new Float32Array(L); for (let d = S0 + 1; d <= E; d++) { const x = c[d] / c[d - 1] - 1; r[d - S0] = isFinite(x) ? x : 0; } return r; }
const years = (d0, d1) => (d1 - d0 + 1) / 252;

// ---------- referencias ----------
const BM = { spy: retOfPrice(SPYc), argt: ARGTc ? retOfPrice(ARGTc) : null, ew: sim({ fs: [], univ: 'all', N: 999, reb: 20, full: true }).ret };
const BMN = { spy: 'S&P 500 (SPY)', argt: 'Argentina (ARGT)', ew: 'Todo el universo, mismo peso' };

// ---------- etapa 1: cada indicador solo y de a pares, con parámetros fijos de antemano ----------
const SPECS = []; for (let i = 0; i < NF; i++) SPECS.push([i]);
for (let i = 0; i < NF; i++) for (let j = i + 1; j < NF; j++) if (FACT[i].opp !== FACT[j].id) SPECS.push([i, j]);
const specName = s => s.map(i => FACT[i].name).join(' + ');
const BASE = { univ: 'all', N: 10, reb: 20, filt: 0, wt: 'eq', stop: 0 };
const st1 = [], st1s = [];
for (let i = 0; i < SPECS.length; i++) {
  const fs = SPECS[i], r = sim({ ...BASE, fs }), rs = sim({ ...BASE, fs, dir: -1 });
  st1.push({ fs, ret: r.ret, full: met(r.ret), is: met(r.ret, S0, MID - 1), oos: met(r.ret, MID, E), trades: r.trades, cost: r.costPaid });
  st1s.push({ fs, full: met(rs.ret), is: met(rs.ret, S0, MID - 1), oos: met(rs.ret, MID, E) });
  if (i % 8 === 0) { prog('Etapa 1: indicadores solos y de a pares', i / SPECS.length); await tick(); }
}

// ---------- etapa 2: los 12 mejores (dentro de muestra) contra todos los parámetros ----------
const top1 = st1.slice().sort((a, b) => b.is.sharpe - a.is.sharpe).slice(0, 12);
const GRID = []; for (const t of top1) for (const univ of ['all', 'ARG', 'CED']) for (const N of [5, 10, 20]) for (const reb of [5, 20, 60]) for (const filt of [0, 1, 2, 3]) for (const wt of ['eq', 'iv']) for (const stop of [0, 0.15]) {
  if (reb === 5 && t.fs.includes(FI.ew)) continue; GRID.push({ fs: t.fs, univ, N, reb, filt, wt, stop }); }
const st2 = [];
for (let i = 0; i < GRID.length; i++) { const g = GRID[i], r = sim(g); st2.push({ ...g, full: met(r.ret), is: met(r.ret, S0, MID - 1), oos: met(r.ret, MID, E), trades: r.trades, turnY: r.turn / years(S0, E) });
  if (i % 40 === 0) { prog(`Etapa 2: ${GRID.length.toLocaleString('es-AR')} combinaciones de parámetros`, i / GRID.length); await tick(); } }
// cortos: los 5 mejores para vender en corto
const top1s = st1s.slice().sort((a, b) => b.is.sharpe - a.is.sharpe).slice(0, 5), st2s = [];
for (const t of top1s) for (const univ of ['all', 'ARG', 'CED']) for (const N of [5, 10]) for (const reb of [20, 60]) for (const filt of [0, 1, 2, 3]) for (const stop of [0, 0.15]) {
  const g = { fs: t.fs, univ, N, reb, filt, wt: 'eq', stop, dir: -1 }, r = sim(g); st2s.push({ ...g, full: met(r.ret), is: met(r.ret, S0, MID - 1), oos: met(r.ret, MID, E) }); }
prog('Validando'); await tick();

// ---------- validaciones ----------
function spearman(x, y) { const rk = a => { const o = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]), r = Array(a.length); o.forEach(([, i], k) => r[i] = k); return r; };
  const a = rk(x), b = rk(y), m = (a.length - 1) / 2; let n = 0, da = 0, db = 0; a.forEach((v, i) => { n += (v - m) * (b[i] - m); da += (v - m) ** 2; db += (b[i] - m) ** 2; }); return n / Math.sqrt(da * db); }
const rho1 = spearman(st1.map(s => s.is.sharpe), st1.map(s => s.oos.sharpe)), rho2 = spearman(st2.map(s => s.is.sharpe), st2.map(s => s.oos.sharpe));
// Sharpe deflactado (Bailey y López de Prado) del mejor dentro de muestra
const ndtri = p => { // inversa de la normal (Acklam)
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924], b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857],
    c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878], d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
  if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - 0.02425) return -ndtri(1 - p);
  const q = p - 0.5, r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); };
const ncdf = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), y = 1 - 0.3989422804 * Math.exp(-x * x / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x >= 0 ? y : 1 - y; };
const allIS = st1.concat(st2), bestIS = st2.slice().sort((a, b) => b.is.sharpe - a.is.sharpe)[0];
const dsr = (() => { const NT = allIS.length, srs = allIS.map(s => s.is.sharpe / Math.sqrt(252)), mu = srs.reduce((s, x) => s + x, 0) / NT, V = srs.reduce((s, x) => s + (x - mu) ** 2, 0) / NT, g = 0.5772156649;
  const sr0 = Math.sqrt(V) * ((1 - g) * ndtri(1 - 1 / NT) + g * ndtri(1 - 1 / (NT * Math.E)));
  const r = sim(bestIS).ret.slice(0, MID - S0), n = r.length, m = r.reduce((s, x) => s + x, 0) / n, sd = Math.sqrt(r.reduce((s, x) => s + (x - m) ** 2, 0) / n);
  const sk = r.reduce((s, x) => s + ((x - m) / sd) ** 3, 0) / n, ku = r.reduce((s, x) => s + ((x - m) / sd) ** 4, 0) / n, sr = bestIS.is.sharpe / Math.sqrt(252);
  return { NT, sr0: sr0 * Math.sqrt(252), p: ncdf((sr - sr0) * Math.sqrt(n - 1) / Math.sqrt(Math.max(1e-9, 1 - sk * sr + (ku - 1) / 4 * sr * sr))) }; })();
// walk-forward: cada 120 ruedas elige, entre las estrategias de la etapa 1, la de mejor Sharpe con los datos hasta ese día
const WF0 = S0 + 250, wf = new Float32Array(L), wfLog = [];
for (let w = WF0; w <= E; w += 120) { let best = null, bs = -Infinity; for (const s of st1) { const m = met(s.ret, S0, w - 1).sharpe; if (m > bs) { bs = m; best = s; } }
  for (let d = w; d < Math.min(E + 1, w + 120); d++) wf[d - S0] = best.ret[d - S0]; wfLog.push({ d: w, s: best, sh: bs, out: met(best.ret, w, Math.min(E, w + 119)) }); }

// ---------- estrategia elegida: robusta frente a cambios de parámetros ----------
const key = g => [g.fs.join(','), g.univ, g.filt, g.wt, g.stop].join('|'), fam = new Map();
for (const g of st2) { const k = key(g); if (!fam.has(k)) fam.set(k, []); fam.get(k).push(g); }
const med = a => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
let pick = null, pickSc = -Infinity;
for (const g of st2) { if (!(g.is.sharpe > 0 && g.oos.sharpe > 0) || g.full.mdd < -0.45) continue;
  const nb = fam.get(key(g)).filter(h => Math.abs(Math.log(h.N / g.N)) <= Math.log(2.01) && Math.abs(Math.log(h.reb / g.reb)) <= Math.log(4.01));
  const sc = Math.min(med(nb.map(h => h.full.sharpe)), g.full.sharpe); if (sc > pickSc) { pickSc = sc; pick = g; } }
if (!pick) pick = bestIS;
const PR = sim(pick, true), pm = met(PR.ret);

// ---------- render ----------
prog(`Listo en ${nf((Date.now() - t0) / 1000, 0)} segundos`);
const yrsTxt = `${fdate(MT[S0])} al ${fdate(MT[E])} (${nf(years(S0, E), 1)} años)`;
$('meta').innerHTML = `${nA} activos · período simulado ${yrsTxt} · elección (dentro de muestra) hasta el ${fdate(MT[MID - 1])}, comprobación (fuera de muestra) desde el ${fdate(MT[MID])} · ${(st1.length * 2 + st2.length + st2s.length + 1).toLocaleString('es-AR')} simulaciones`;
const rowM = (m, extra = '') => `<td class="n ${cls(m.cagr)}">${pc(m.cagr)}</td><td class="n">${nf(m.sharpe, 2)}</td><td class="n neg">${pc(m.mdd, 0)}</td>${extra}`;
const benchRow = (k, r) => { const a = met(r), b = met(r, S0, MID - 1), c = met(r, MID, E); return `<tr><td>${BMN[k]}</td>${rowM(a)}<td class="n ${cls(b.cagr)}">${pc(b.cagr)}</td><td class="n ${cls(c.cagr)}">${pc(c.cagr)}</td></tr>`; };
$('bench').innerHTML = `<table><tr><th>Referencia</th><th class="n">Anual</th><th class="n">Sharpe</th><th class="n">Caída máx.</th><th class="n">Anual 1.ª mitad</th><th class="n">Anual 2.ª mitad</th></tr>${Object.entries(BM).filter(([, r]) => r).map(([k, r]) => benchRow(k, r)).join('')}</table>`;

// etapa 1
const hd = `<tr><th>Indicadores</th><th class="n">Sharpe 1.ª mitad</th><th class="n">Sharpe 2.ª mitad</th><th class="n">Anual total</th><th class="n">Sharpe total</th><th class="n">Caída máx.</th></tr>`;
const r1 = s => `<tr><td>${specName(s.fs)}</td><td class="n">${nf(s.is.sharpe, 2)}</td><td class="n ${cls(s.oos.sharpe)}">${nf(s.oos.sharpe, 2)}</td><td class="n ${cls(s.full.cagr)}">${pc(s.full.cagr)}</td><td class="n">${nf(s.full.sharpe, 2)}</td><td class="n neg">${pc(s.full.mdd, 0)}</td></tr>`;
const singles = st1.filter(s => s.fs.length === 1).sort((a, b) => b.full.sharpe - a.full.sharpe);
$('single').innerHTML = `<table>${hd}${singles.map(r1).join('')}</table>`;
const pairs = st1.filter(s => s.fs.length === 2).sort((a, b) => b.is.sharpe - a.is.sharpe);
$('pairs').innerHTML = `<table>${hd}${pairs.slice(0, 15).map(r1).join('')}<tr><td colspan="6" class="note">… ${pairs.length - 20} combinaciones más …</td></tr>${pairs.slice(-5).map(r1).join('')}</table>`;
const ewS = st1.find(s => s.fs.length === 1 && s.fs[0] === FI.ew), bestSingle = singles[0], worstSingle = singles[singles.length - 1];
const grpAvg = {}; for (const s of singles) { const g = FACT[s.fs[0]].grp; (grpAvg[g] = grpAvg[g] || []).push(s.full.sharpe); }
$('st1txt').innerHTML = `<ul><li>Con parámetros fijos (10 activos, rebalanceo cada 20 ruedas, mismo peso, sin filtros), el mejor indicador solo fue <b>${FACT[bestSingle.fs[0]].name}</b> (Sharpe ${nf(bestSingle.full.sharpe, 2)}) y el peor <b>${FACT[worstSingle.fs[0]].name}</b> (${nf(worstSingle.full.sharpe, 2)}). El universo completo con mismo peso hizo ${nf(met(BM.ew).sharpe, 2)}.</li>
  <li>Promedio por familia: ${Object.entries(grpAvg).map(([g, v]) => `${g} ${nf(v.reduce((s, x) => s + x, 0) / v.length, 2)}`).join(' · ')}.</li>
  <li>${ewS ? `Ondas de Elliott sola: Sharpe ${nf(ewS.full.sharpe, 2)} (${nf(ewS.is.sharpe, 2)} en la 1.ª mitad y ${nf(ewS.oos.sharpe, 2)} en la 2.ª).` : ''}</li>
  <li><b>¿Lo que funcionó en la primera mitad siguió funcionando en la segunda?</b> La correlación de rangos entre ambas mitades es <b>${nf(rho1, 2)}</b> para los indicadores y <b>${nf(rho2, 2)}</b> para las combinaciones de parámetros. ${rho1 > 0.3 ? 'Es positiva: los indicadores que anduvieron bien tendieron a seguir andando bien.' : rho1 < -0.1 ? 'Es negativa: lo que mejor anduvo en la primera mitad tendió a andar peor después. Es la señal más clara de que elegir por el pasado no alcanza.' : 'Es baja: el desempeño pasado predice poco el futuro.'}</li></ul>`;

// etapa 2: efecto de cada parámetro (promedio fuera de muestra)
const eff = (k, vals, lab) => `<tr><td><b>${lab}</b></td>${vals.map(([v, t]) => { const g = st2.filter(s => s[k] === v); const a = g.reduce((s, x) => s + x.oos.sharpe, 0) / g.length, b = g.reduce((s, x) => s + x.is.sharpe, 0) / g.length; return `<td>${t}<div class="note">${nf(b, 2)} → <b class="${cls(a)}">${nf(a, 2)}</b></div></td>`; }).join('')}</tr>`;
$('params').innerHTML = `<table><tr><th>Parámetro</th><th colspan="4">Sharpe promedio: 1.ª mitad → <b>2.ª mitad</b></th></tr>
  ${eff('univ', [['all', 'Todos'], ['ARG', 'Argentinas'], ['CED', 'CEDEARs y ETFs']], 'Universo')}
  ${eff('N', [[5, '5 activos'], [10, '10 activos'], [20, '20 activos']], 'Cantidad')}
  ${eff('reb', [[5, 'Semanal'], [20, 'Mensual'], [60, 'Trimestral']], 'Rebalanceo')}
  ${eff('filt', [[0, 'Sin filtro'], [1, 'Activo sobre SMA 200'], [2, 'Mercado sobre SMA 200'], [3, 'Los dos']], 'Filtro de tendencia')}
  ${eff('wt', [['eq', 'Mismo peso'], ['iv', 'Inversa a la volatilidad']], 'Ponderación')}
  ${eff('stop', [[0, 'Sin stop'], [0.15, 'Stop −15%']], 'Stop')}</table>`;
const cfgTxt = g => `${specName(g.fs)} · ${UNAME[g.univ]} · ${g.N} activos · cada ${g.reb} ruedas · ${['sin filtro', 'activo > SMA 200', 'mercado > SMA 200', 'activo y mercado > SMA 200'][g.filt]} · ${g.wt === 'iv' ? 'peso inverso a volatilidad' : 'mismo peso'}${g.stop ? ' · stop −15%' : ''}`;
const r2 = g => `<tr${g === pick ? ' style="background:var(--wash)"' : ''}><td>${g === pick ? '▶ ' : ''}${cfgTxt(g)}</td><td class="n">${nf(g.is.sharpe, 2)}</td><td class="n ${cls(g.oos.sharpe)}">${nf(g.oos.sharpe, 2)}</td><td class="n ${cls(g.oos.cagr)}">${pc(g.oos.cagr)}</td><td class="n ${cls(g.full.cagr)}">${pc(g.full.cagr)}</td><td class="n neg">${pc(g.full.mdd, 0)}</td></tr>`;
const top2 = st2.slice().sort((a, b) => b.is.sharpe - a.is.sharpe);
const hd2 = `<tr><th>Configuración</th><th class="n">Sharpe 1.ª mitad</th><th class="n">Sharpe 2.ª mitad</th><th class="n">Anual 2.ª mitad</th><th class="n">Anual total</th><th class="n">Caída máx.</th></tr>`;
$('top2').innerHTML = `<table>${hd2}${top2.slice(0, 15).map(r2).join('')}</table>`;
const oosOfTop = top2.slice(0, 20).map(g => g.oos.sharpe), ewO = met(BM.ew, MID, E);
$('st2txt').innerHTML = `<ul><li>Las 20 mejores configuraciones de la primera mitad tuvieron en la segunda un Sharpe promedio de <b>${nf(oosOfTop.reduce((s, x) => s + x, 0) / 20, 2)}</b> (el universo con mismo peso: ${nf(ewO.sharpe, 2)}). ${oosOfTop.filter(x => x > ewO.sharpe).length} de 20 le ganaron.</li>
  <li><b>¿Cuánto es suerte?</b> Se probaron ${dsr.NT.toLocaleString('es-AR')} combinaciones. Solo por azar, la mejor de tantas pruebas debería mostrar un Sharpe de alrededor de <b>${nf(dsr.sr0, 2)}</b> dentro de muestra; la mejor mostró ${nf(bestIS.is.sharpe, 2)}. Probabilidad de que su ventaja sea real (Sharpe deflactado): <b>${pp(dsr.p)}</b>. ${dsr.p >= 0.95 ? 'Pasa la prueba.' : 'No pasa la prueba del 95%: con tantas pruebas, el mejor resultado puede ser en buena parte suerte.'}</li></ul>`;
const sS = st1s.slice().sort((a, b) => b.full.sharpe - a.full.sharpe).slice(0, 8), s2s = st2s.slice().sort((a, b) => b.is.sharpe - a.is.sharpe).slice(0, 8);
$('shorts').innerHTML = `<p class="note">Venta en corto de los ${BASE.N} peor rankeados, con costo del préstamo de papeles de 4% anual además de los costos de operación. Un Sharpe positivo significa que la cartera en corto ganó plata.</p><table>${hd}${sS.map(r1).join('')}</table>
  <h4 style="margin-top:12px">Mejores configuraciones en corto (elegidas con la 1.ª mitad)</h4><table>${hd2}${s2s.map(r2).join('')}</table>
  <p class="note">Las configuraciones que rinden cerca de la tasa de las letras (~4% anual) casi no operaron: el filtro de tendencia las dejó en liquidez la mayor parte del tiempo. ${sS[0].full.sharpe < 0 ? '<b>Ningún indicador ganó plata vendiendo en corto de forma sistemática</b> en este período alcista: el corto sirve como cobertura o para casos puntuales, no como estrategia permanente.' : ''}</p>`;

// walk-forward
const wfm = met(wf, WF0, E), ewW = met(BM.ew, WF0, E), spW = met(BM.spy, WF0, E);
$('wf').innerHTML = `<table><tr><th>Desde</th><th>Estrategia elegida con lo que se sabía</th><th class="n">Sharpe hasta ese día</th><th class="n">Resultado 6 meses</th></tr>${wfLog.map(x => `<tr><td>${fdate(MT[x.d])}</td><td>${specName(x.s.fs)}</td><td class="n">${nf(x.sh, 2)}</td><td class="n ${cls(x.out.tot)}">${pc(x.out.tot)}</td></tr>`).join('')}</table>
  <p>Resultado desde el ${fdate(MT[WF0])}: <b class="${cls(wfm.cagr)}">${pc(wfm.cagr)} anual</b>, Sharpe ${nf(wfm.sharpe, 2)}, caída máxima ${pc(wfm.mdd, 0)}. En el mismo lapso, el universo con mismo peso hizo ${pc(ewW.cagr)} anual (Sharpe ${nf(ewW.sharpe, 2)}) y el S&amp;P 500 ${pc(spW.cagr)} (Sharpe ${nf(spW.sharpe, 2)}). Es la estimación más honesta de lo que se podía esperar eligiendo con los datos de cada momento.</p>`;

// curvas
function curve(svg, list, d0, W = 1000, H = 300) {
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = ''; const NS = 'http://www.w3.org/2000/svg', el = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); svg.appendChild(e); return e; };
  const mL = 6, mR = 70, mT = 10, mB = 22, pw = W - mL - mR, ph = H - mT - mB, n = E - d0 + 1, eqs = list.map(o => { const a = [1]; for (let d = d0 + 1; d <= E; d++) a.push(a[a.length - 1] * (1 + o.r[d - S0])); return a; });
  let lo = Infinity, hi = -Infinity; for (const a of eqs) for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; } const tl = Math.log(lo) - 0.05, th = Math.log(hi) + 0.05;
  const x = i => mL + i / (n - 1) * pw, y = v => mT + ph - (Math.log(v) - tl) / (th - tl) * ph;
  for (const v of [0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8]) if (v > lo * 0.95 && v < hi * 1.05) { el('line', { x1: mL, x2: mL + pw, y1: y(v), y2: y(v), stroke: v === 1 ? 'var(--axis)' : 'var(--grid)' }); el('text', { x: mL + pw + 4, y: y(v) + 4 }).textContent = pc(v - 1, 0); }
  let py = -1; for (let i = 0; i < n; i++) { const yy = new Date(MT[d0 + i] * 86400000).getUTCFullYear(); if (yy !== py && i > 0) { el('line', { x1: x(i), x2: x(i), y1: mT, y2: mT + ph, stroke: 'var(--grid)' }); el('text', { x: x(i) + 3, y: H - 6 }).textContent = yy; } py = yy; }
  eqs.forEach((a, j) => el('path', { d: a.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(''), fill: 'none', stroke: list[j].col, 'stroke-width': list[j].w || 1.6 }));
}
function ddCurve(svg, r, W = 1000, H = 130) { svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = ''; const NS = 'http://www.w3.org/2000/svg';
  let eq = 1, pk = 1; const dd = []; for (let d = S0; d <= E; d++) { eq *= 1 + r[d - S0]; pk = Math.max(pk, eq); dd.push(eq / pk - 1); } const mn = Math.min(...dd) * 1.1 || -0.01, n = dd.length;
  const x = i => 6 + i / (n - 1) * (W - 76), y = v => 8 + v / mn * (H - 28); const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', `M${x(0)},${y(0)}` + dd.map((v, i) => `L${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('') + `L${x(n - 1)},${y(0)}Z`); p.setAttribute('fill', 'var(--down)'); p.setAttribute('opacity', '.45'); svg.appendChild(p);
  for (const v of [0, mn / 2.2, mn / 1.1]) { const t = document.createElementNS(NS, 'text'); t.setAttribute('x', W - 66); t.setAttribute('y', y(v) + 4); t.textContent = pc(v, 0); svg.appendChild(t); } }
const COLS = { pick: 'var(--s1)', wf: 'var(--s2)', ew: 'var(--ink2)', spy: 'var(--s7)', argt: 'var(--upText)' };
curve($('cEq'), [{ r: BM.ew, col: COLS.ew }, { r: BM.spy, col: COLS.spy }, ...(BM.argt ? [{ r: BM.argt, col: COLS.argt }] : []), { r: wf.map((v, i) => i + S0 < WF0 ? 0 : v), col: COLS.wf }, { r: PR.ret, col: COLS.pick, w: 2.4 }], S0);
ddCurve($('cDD'), PR.ret);

// estrategia elegida
const pIS = met(PR.ret, S0, MID - 1), pOOS = met(PR.ret, MID, E);
const costS = [0.003, 0.006, 0.01, 0.015].map(c => [c, met(sim({ ...pick, cost: c }).ret)]);
const yrs = []; { let y0 = null, eq = 1; for (let d = S0; d <= E; d++) { const y = new Date(MT[d] * 86400000).getUTCFullYear(); if (y !== y0) { if (y0 != null) yrs.push(y0); y0 = y; } } yrs.push(y0); }
const yRet = (r, y) => { let eq = 1; for (let d = S0; d <= E; d++) if (new Date(MT[d] * 86400000).getUTCFullYear() === y) eq *= 1 + r[d - S0]; return eq - 1; };
$('pick').innerHTML = `<p style="font-size:15px"><b>${cfgTxt(pick)}</b></p>
  <p class="note">Elegida entre las ${st2.length.toLocaleString('es-AR')} combinaciones con este criterio: ganó en las dos mitades, su caída máxima no pasó de 45% y, sobre todo, sus vecinas (la mitad o el doble de activos, rebalanceo más o menos frecuente) también anduvieron bien. Se prefiere una zona estable antes que un pico aislado, que suele ser suerte.</p>
  <p class="flag" style="font-size:13px">⚠ Para elegirla se usó todo el período, así que sus números son optimistas. La estimación honesta es la del walk-forward (elegir con lo que se sabía en cada momento): ${pc(wfm.cagr)} anual contra ${pc(ewW.cagr)} del universo con mismo peso.${wfm.sharpe < ewW.sharpe ? ' Elegir así <b>no le ganó</b> a comprar todo el universo en partes iguales.' : ''}</p>
  <table><tr><th></th><th class="n">Anual</th><th class="n">Sharpe</th><th class="n">Caída máx.</th><th class="n">Volatilidad</th></tr>
  <tr><td>Período completo</td>${rowM(pm, `<td class="n">${pp(pm.vol)}</td>`)}</tr><tr><td>1.ª mitad</td>${rowM(pIS, `<td class="n">${pp(pIS.vol)}</td>`)}</tr><tr><td>2.ª mitad</td>${rowM(pOOS, `<td class="n">${pp(pOOS.vol)}</td>`)}</tr>
  <tr><td class="note">Universo con mismo peso</td>${rowM(met(BM.ew), `<td class="n">${pp(met(BM.ew).vol)}</td>`)}</tr></table>
  <div class="grid2" style="margin-top:10px"><div><h4>Por año</h4><table><tr><th>Año</th><th class="n">Estrategia</th><th class="n">Universo</th><th class="n">S&amp;P 500</th></tr>${yrs.map(y => `<tr><td>${y}</td><td class="n ${cls(yRet(PR.ret, y))}">${pc(yRet(PR.ret, y))}</td><td class="n">${pc(yRet(BM.ew, y))}</td><td class="n">${pc(yRet(BM.spy, y))}</td></tr>`).join('')}</table></div>
  <div><h4>Sensibilidad a los costos (por lado)</h4><table><tr><th>Costo</th><th class="n">Anual</th><th class="n">Sharpe</th></tr>${costS.map(([c, m]) => `<tr><td>${nf(c * 100, 1)}%</td><td class="n ${cls(m.cagr)}">${pc(m.cagr)}</td><td class="n">${nf(m.sharpe, 2)}</td></tr>`).join('')}</table>
  <p class="note">Operaciones: ${PR.trades} en ${nf(years(S0, E), 1)} años · rotación ${nf(PR.turn / years(S0, E) * 100, 0)}% del capital por año · costos: ${pp(PR.costPaid / years(S0, E), 1)} del capital por año.</p></div></div>`;

// carteras en distintos momentos
const lg = PR.logs, every = Math.max(1, Math.ceil(lg.length / 24));
const rowsH = []; for (let i = 0; i < lg.length; i += every) { const x = lg[i], nx = lg[Math.min(lg.length - 1, i + every)], d1 = i + every < lg.length ? nx.d : E;
  const pr = met(PR.ret, x.d + 1 <= d1 ? x.d + 1 : x.d, d1).tot, be = met(BM.ew, x.d + 1 <= d1 ? x.d + 1 : x.d, d1).tot;
  const pos = x.pos.map(([a, w]) => { const r0 = C[a][x.d], r1 = C[a][Math.min(d1, E)], rr = r1 / r0 - 1; return `<span class="chip" title="${A[a].sector} · ${pc(rr)} hasta ${fdate(MT[d1])}">${A[a].sim} <span class="${cls(rr)}">${pc(rr, 0)}</span></span>`; }).join('');
  rowsH.push(`<tr><td>${fdate(MT[x.d])}</td><td>${pos || '<span class="note">todo en liquidez (filtro de tendencia)</span>'}</td><td class="n ${cls(pr)}">${pc(pr)}</td><td class="n">${pc(be)}</td></tr>`); }
$('hist').innerHTML = `<p class="note">${every > 1 ? `Se muestra una de cada ${every} carteras. ` : ''}Cada fila es la cartera armada ese día con los datos disponibles hasta ese día. Al lado de cada activo, cuánto se movió hasta la fila siguiente (el peso puede cambiar en el medio por los rebalanceos).</p>
  <table><tr><th>Fecha</th><th>Cartera</th><th class="n">Resultado del tramo</th><th class="n">Universo</th></tr>${rowsH.join('')}</table>`;

// horizonte: con qué plazo la estrategia le ganó al universo
const HZ = [[63, '3 meses'], [126, '6 meses'], [252, '1 año'], [504, '2 años']].filter(([h]) => h < L - 20).map(([h, t]) => { let win = 0, pos = 0, n = 0, ex = []; for (let d = S0; d + h <= E; d += 5) { const a = met(PR.ret, d, d + h - 1).tot, b = met(BM.ew, d, d + h - 1).tot; n++; if (a > b) win++; if (a > 0) pos++; ex.push(a - b); } return { h, t, win: win / n, pos: pos / n, ex: med(ex), n }; });
const hzMin = Math.max(126, 2 * pick.reb), hz = HZ.find(x => x.h >= hzMin && x.win >= 0.65 && x.pos >= 0.7) || HZ.find(x => x.h >= hzMin) || HZ[HZ.length - 1];
$('horiz').innerHTML = `<table><tr><th>Plazo</th><th class="n">Veces que le ganó al universo</th><th class="n">Veces con resultado positivo</th><th class="n">Diferencia mediana</th></tr>${HZ.map(x => `<tr${x === hz ? ' style="background:var(--wash)"' : ''}><td>${x.t}</td><td class="n">${pp(x.win)}</td><td class="n">${pp(x.pos)}</td><td class="n ${cls(x.ex)}">${pc(x.ex)}</td></tr>`).join('')}</table>
  <p class="note">Ventanas móviles que empiezan cada 5 ruedas a lo largo del período.</p>`;

// cartera propuesta (hoy)
const cand = []; { const reg = pick.univ === 'ARG' ? REG.argt : REG.spy, off = (pick.filt & 2) && !(reg.c[E] > reg.sma[E]);
  if (!off) for (const a of U[pick.univ]) { let s = 0, ok = true; for (const f of pick.fs) { const v = P[f][KE][a]; if (v !== v) { ok = false; break; } s += v; } if (!ok) continue; if ((pick.filt & 1) && !(C[a][E] > S200[KE][a])) continue; cand.push([a, s]); }
  cand.sort((x, y) => y[1] - x[1]); }
const now = cand.slice(0, pick.N); let wts = now.map(([a]) => pick.wt === 'iv' ? 1 / Math.max(0.05, VOL[KE][a]) : 1); { const sw = wts.reduce((s, x) => s + x, 0); wts = wts.map(w => w / sw * now.length / pick.N); }
const cash = 1 - wts.reduce((s, x) => s + x, 0), nextD = new Date((MT[E] + Math.round(pick.reb * 7 / 5)) * 86400000);
$('prop').innerHTML = `<p>Con los datos al <b>${fdate(MT[E])}</b>, la estrategia elegida arma esta cartera${pick.filt & 2 && !now.length ? '. <b>El filtro de mercado está apagado: el mercado está debajo de su SMA 200, así que queda todo en liquidez</b>' : ''}:</p>
  <table><tr><th>Activo</th><th>Tipo · sector</th><th class="n">Peso</th><th class="n">Precio (US$)</th>${pick.stop ? '<th class="n">Stop −15%</th>' : ''}${pick.fs.map(f => `<th class="n">${FACT[f].name}</th>`).join('')}</tr>
  ${now.map(([a], i) => `<tr><td><b>${A[a].sim}</b></td><td class="note">${A[a].tipo} · ${A[a].sector}</td><td class="n">${pp(wts[i], 1)}</td><td class="n">${nf(C[a][E], C[a][E] < 10 ? 2 : 1)}</td>${pick.stop ? `<td class="n">${nf(C[a][E] * 0.85, 2)}</td>` : ''}${pick.fs.map(f => `<td class="n">percentil ${nf(P[f][KE][a] * 100, 0)}</td>`).join('')}</tr>`).join('')}
  ${cash > 0.005 ? `<tr><td>Liquidez</td><td></td><td class="n">${pp(cash, 1)}</td><td></td>${pick.stop ? '<td></td>' : ''}${pick.fs.map(() => '<td></td>').join('')}</tr>` : ''}</table>
  <h4 style="margin-top:14px">Duración propuesta</h4>
  <ul><li><b>Rebalanceo:</b> cada ${pick.reb} ruedas (${pick.reb === 5 ? 'semanal' : pick.reb === 20 ? 'mensual' : 'trimestral'}). Próximo: alrededor del ${fdate(nextD.getTime() / 86400000)}. En cada rebalanceo se vuelve a correr este reporte con datos nuevos y se ajusta la cartera.${pick.stop ? ' Entre rebalanceos, el activo que cae 15% desde la compra se vende y queda en liquidez hasta el siguiente.' : ''}</li>
  <li><b>Horizonte para evaluarla:</b> al menos <b>${hz.t}</b>. En la simulación, con ese plazo le ganó al universo el ${pp(hz.win)} de las veces y dio positivo el ${pp(hz.pos)}. Se pide como mínimo 6 meses y dos rebalanceos: con plazos más cortos el resultado depende mucho del momento de entrada. Estas cifras salen de la misma simulación con la que se eligió la estrategia, así que son optimistas.</li>
  <li><b>Cuándo abandonarla:</b> si la caída desde el máximo supera ${pc(Math.min(-0.15, pm.mdd * 1.3), 0)} (1,3 veces la peor caída de la simulación, ${pc(pm.mdd, 0)}), la estrategia se está comportando fuera de lo visto y conviene revisarla.</li></ul>`;
$('report').style.display = '';
})().catch(e => { document.getElementById('prog').textContent = 'Error: ' + e.message; console.error(e); });
