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
// pausa para que la página se redibuje; MessageChannel no se frena cuando la pestaña queda en segundo plano (setTimeout sí)
const tick = () => new Promise(r => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });
const prog = (t, f) => { $('prog').textContent = t + (f != null ? ` · ${Math.round(f * 100)}%` : ''); };
const t0 = Date.now();

// ---------- datos alineados al calendario de EE.UU. ----------
prog('Preparando datos');
await tick();
const D = Q.D, A = Q.assets.filter(s => s.s && s.s.c.length > 300), nA = A.length;
const MT = D.series['SPY'].t, T = MT.length;
function align(s) { const c = new Float64Array(T).fill(NaN), v = new Float64Array(T), own = new Int32Array(T).fill(-1); let j = 0;
  for (let d = 0; d < T; d++) { while (j + 1 < s.t.length && s.t[j + 1] <= MT[d]) j++; if (s.t[j] <= MT[d]) { c[d] = s.c[j]; own[d] = j; if (s.t[j] === MT[d] && s.v) v[d] = s.v[j] || 0; } }
  return { c, v, own }; }
const C = [], VV = [], OWN = [], FA = [];
for (const a of A) { const r = align(a.s); C.push(r.c); VV.push(r.v); OWN.push(r.own); let f = 0; while (f < T && !(r.c[f] > 0)) f++; FA.push(f); }
const benchC = sym => D.series[sym] ? align(D.series[sym]).c : null;
const SPYc = benchC('SPY'), ARGTc = benchC('ARGT'), IRX = benchC('^IRX');
const rf = new Float64Array(T); { let last = 0.04; for (let d = 0; d < T; d++) { if (IRX && IRX[d] > 0) last = IRX[d] / 100; rf[d] = last; } }
const rfCum = new Float64Array(T + 1); for (let d = 0; d < T; d++) rfCum[d + 1] = rfCum[d] + rf[d] / 252;
function smaFull(c, p) { const o = new Float64Array(T).fill(NaN); let s = 0, n = 0; for (let d = 0; d < T; d++) { const v = c[d]; if (!(v > 0)) { s = 0; n = 0; continue; } s += v; n++; if (n > p) s -= c[d - p]; if (n >= p) o[d] = s / p; } return o; }
const REG = { spy: { c: SPYc, sma: smaFull(SPYc, 200) }, argt: ARGTc ? { c: ARGTc, sma: smaFull(ARGTc, 200) } : null };
if (!REG.argt) REG.argt = REG.spy;

// ---------- macro, liquidez y flujos (cada dato entra recién cuando se publica) ----------
const TNX = benchC('^TNX'), DXY = benchC('DX-Y.NYB'), OIL = benchC('CL=F'), GOLD = benchC('GC=F'), TLT = benchC('TLT'), IEF = benchC('IEF'), HYG = benchC('HYG'), VIX = benchC('^VIX'), BTC = benchC('BTC-USD'), EEMc = benchC('EEM');
const dayOf = s => Math.floor(Date.parse(s + 'T00:00:00Z') / 86400000);
function stepSeries(pts, lag) { const a = pts.map(([s, v]) => [dayOf(s) + lag, v]).sort((x, y) => x[0] - y[0]), o = new Float64Array(T).fill(NaN); let j = -1;
  for (let d = 0; d < T; d++) { while (j + 1 < a.length && a[j + 1][0] <= MT[d]) j++; if (j >= 0) o[d] = a[j][1]; } return o; }
const LQ = D.macro && D.macro.liq; let NL = null, SOMA = null, TGA = null, RRPs = null;
if (LQ && LQ.soma && LQ.tga && LQ.rrp) { const rr = new Map(); for (const [s, v] of LQ.rrp) rr.set(s, (rr.get(s) || 0) + v);
  SOMA = stepSeries(LQ.soma, 1); TGA = stepSeries(LQ.tga, 1); RRPs = stepSeries([...rr.entries()], 1);   // se publican al día siguiente
  NL = new Float64Array(T); for (let d = 0; d < T; d++) NL[d] = SOMA[d] - TGA[d] - (RRPs[d] || 0); }
let CPIY = null; { const cs = D.macro && D.macro.bls && D.macro.bls.series && D.macro.bls.series.CUSR0000SA0;
  if (cs) { const pts = []; for (let i = 12; i < cs.d.length; i++) { const [y, mo] = cs.d[i][0].split('-').map(Number); pts.push([new Date(Date.UTC(y, mo, 15)).toISOString().slice(0, 10), cs.d[i][1] / cs.d[i - 12][1] - 1]); }
    CPIY = stepSeries(pts, 0); } }   // el IPC de un mes se publica a mediados del mes siguiente
const ratioC = (a, b) => { if (!a || !b) return null; const o = new Float64Array(T); for (let d = 0; d < T; d++) o[d] = a[d] / b[d]; return o; };
const HYIEF = ratioC(HYG, IEF), SPYTLT = ratioC(SPYc, TLT), EEMSPY = ratioC(EEMc, SPYc);
const s200 = c => c ? smaFull(c, 200) : null, SM = { dxy: s200(DXY), oil: s200(OIL), gold: s200(GOLD), hy: s200(HYIEF), btc: s200(BTC) };
const ok = x => x != null && isFinite(x), gt = (a, b) => ok(a) && ok(b) ? a > b : null, at = (c, d) => c ? c[d] : NaN;
const REGS = [
  { id: 'liq', grp: 'Liquidez', on: 'Liquidez neta en dólares sube (3 meses)', off: 'Liquidez neta en dólares baja', f: d => NL ? gt(NL[d], NL[d - 63]) : null },
  { id: 'rate', grp: 'Tasas', on: 'Tasa a 10 años baja (3 meses)', off: 'Tasa a 10 años sube', f: d => gt(at(TNX, d - 63), at(TNX, d)) },
  { id: 'curve', grp: 'Tasas', on: 'Curva positiva (10 años sobre letras)', off: 'Curva invertida', f: d => gt(at(TNX, d), at(IRX, d)) },
  { id: 'infl', grp: 'Inflación', on: 'Inflación desacelera (IPC interanual vs 3 meses antes)', off: 'Inflación acelera', f: d => CPIY ? gt(CPIY[d - 63], CPIY[d]) : null },
  { id: 'dxy', grp: 'Dólar', on: 'Dólar (DXY) debajo de su SMA 200', off: 'Dólar sobre su SMA 200', f: d => gt(at(SM.dxy, d), at(DXY, d)) },
  { id: 'oil', grp: 'Materias primas', on: 'Petróleo sobre su SMA 200', off: 'Petróleo debajo de su SMA 200', f: d => gt(at(OIL, d), at(SM.oil, d)) },
  { id: 'gold', grp: 'Materias primas', on: 'Oro sobre su SMA 200', off: 'Oro debajo de su SMA 200', f: d => gt(at(GOLD, d), at(SM.gold, d)) },
  { id: 'credit', grp: 'Flujos', on: 'El crédito de riesgo le gana al Tesoro (HYG/IEF sobre su SMA 200)', off: 'El dinero huye del crédito de riesgo', f: d => gt(at(HYIEF, d), at(SM.hy, d)) },
  { id: 'risk', grp: 'Flujos', on: 'El dinero va a acciones antes que a bonos largos (SPY/TLT sube 3 m)', off: 'El dinero va a bonos largos antes que a acciones', f: d => gt(at(SPYTLT, d), at(SPYTLT, d - 63)) },
  { id: 'em', grp: 'Flujos', on: 'El dinero va a emergentes (EEM le gana a SPY, 3 m)', off: 'El dinero prefiere EE.UU. a emergentes', f: d => gt(at(EEMSPY, d), at(EEMSPY, d - 63)) },
  { id: 'btc', grp: 'Liquidez', on: 'Bitcoin sobre su SMA 200 (liquidez especulativa)', off: 'Bitcoin debajo de su SMA 200', f: d => gt(at(BTC, d), at(SM.btc, d)) },
  { id: 'vix', grp: 'Riesgo', on: 'Volatilidad baja (VIX menor a 20)', off: 'Volatilidad alta (VIX 20 o más)', f: d => VIX && ok(VIX[d]) ? VIX[d] < 20 : null },
  { id: 'spy', grp: 'Riesgo', on: 'S&P 500 sobre su SMA 200', off: 'S&P 500 debajo de su SMA 200', f: d => gt(at(SPYc, d), at(REG.spy.sma, d)) }
];
const REGV = REGS.map(R => { const o = new Int8Array(T).fill(-1); for (let d = 64; d < T; d++) { const v = R.f(d); o[d] = v == null ? -1 : v ? 1 : 0; } return o; });
// conductores diarios para la sensibilidad macro de cada activo
const drv = [TNX, DXY, OIL, GOLD].map((c, k) => { const o = new Float64Array(T); if (c) for (let d = 1; d < T; d++) { const x = k === 0 ? c[d] - c[d - 1] : Math.log(c[d] / c[d - 1]); o[d] = isFinite(x) ? x : 0; } return o; });
const drvChg = (k, d) => { const c = [TNX, DXY, OIL, GOLD][k]; if (!c) return 0; const x = k === 0 ? c[d] - c[d - 63] : Math.log(c[d] / c[d - 63]); return isFinite(x) ? x : 0; };
const SECETF = { 'Bancos': 'XLF', 'Financiero': 'XLF', 'Energía': 'XLE', 'Utilities': 'XLU', 'Materiales': 'XLB', 'Agro/Inmobiliario': 'XLRE', 'Inmobiliario': 'XLRE', 'Telecom': 'XLC', 'Comunicación': 'XLC', 'Industria': 'XLI',
  'Tecnología': 'XLK', 'Consumo/Tecnología': 'XLK', 'Semiconductores': 'XLK', 'Consumo': 'XLY', 'Autos': 'XLY', 'Consumo básico': 'XLP', 'Salud': 'XLV', 'China': 'FXI', 'ETF Emergentes': 'EEM', 'ETF Commodities': 'GC=F', 'ETF Temático': 'XLK', 'ETF EE.UU.': 'SPY', 'Holding': 'ARGT' };
const ETFC = {}; const etfOf = a => { const s = A[a].tipo === 'ARG' ? 'ARGT' : A[a].sector === 'ETF Sectorial' ? A[a].usd : SECETF[A[a].sector]; if (!s) return null; if (!(s in ETFC)) ETFC[s] = benchC(s) || (A.find(x => x.usd === s) ? C[A.findIndex(x => x.usd === s)] : null); return ETFC[s]; };
function solve(M, b) { const n = b.length; for (let i = 0; i < n; i++) M[i][i] += 1e-10; for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]]; [b[i], b[p]] = [b[p], b[i]];
  for (let r = i + 1; r < n; r++) { const f = M[r][i] / M[i][i]; for (let c = i; c < n; c++) M[r][c] -= f * M[i][c]; b[r] -= f * b[i]; } }
  const x = Array(n).fill(0); for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < n; c++) s -= M[i][c] * x[c]; x[i] = s / M[i][i]; } return x; }

// inicio: cuando al menos el 60% de los activos tiene un año de historia
let S0 = 260; while (S0 < T - 300 && A.filter((_, a) => FA[a] <= S0 - 252).length < 0.6 * nA) S0++;
const E = T - 1, L = E - S0 + 1, MID = S0 + Math.floor(L / 2);
const GD = []; for (let d = S0; d <= E; d += 5) GD.push(d); const KE = GD.length; const GDE = GD.concat([E]);
const U = { all: [...Array(nA).keys()], ARG: A.map((a, i) => a.tipo === 'ARG' ? i : -1).filter(i => i >= 0), CED: A.map((a, i) => a.tipo !== 'ARG' ? i : -1).filter(i => i >= 0) };
// sector normalizado para el tope por sector (bancos y financieras juntos)
const SECN = { 'Bancos': 'Financiero', 'Consumo/Tecnología': 'Tecnología', 'Agro/Inmobiliario': 'Inmobiliario', 'Telecom': 'Comunicación' };
const SEC = A.map(a => SECN[a.sector] || a.sector || '—'), ISARG = A.map(a => a.tipo === 'ARG');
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
  { id: 'wind', name: 'Viento macro (tasas, dólar, petróleo y oro, 3 m)', grp: 'Macro' },
  { id: 'liqW', name: 'Sensibilidad a la liquidez × su tendencia', grp: 'Liquidez' },
  { id: 'secFlow', name: 'El dinero entra a su sector o país (3 m vs S&P)', grp: 'Flujos' },
  { id: 'volFlow', name: 'Flujo de dinero al activo (volumen en días de suba)', grp: 'Flujos' },
  { id: 'ew', name: 'Señal de Elliott', grp: 'Elliott' }
];
const FI = Object.fromEntries(FACT.map((f, i) => [f.id, i])), NF = FACT.length;
const P = FACT.map(() => GDE.map(() => new Float32Array(nA).fill(NaN)));   // percentil 0..1 en cada fecha
const S200 = GDE.map(() => new Float64Array(nA).fill(NaN)), VOL = GDE.map(() => new Float64Array(nA).fill(NaN));
const M1 = GDE.map(() => new Float64Array(nA).fill(NaN)), S50v = GDE.map(() => new Float64Array(nA).fill(NaN));   // retorno del último mes y SMA 50 (reglas de riesgo)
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
    S200[k][a] = sma200; VOL[k][a] = vol60; M1[k][a] = x / c[d - 21] - 1; S50v[k][a] = sma50;
    const V = { mom12: c[d - 21] / c[d - 252] - 1, mom6: x / c[d - 126] - 1, mom3: x / c[d - 63] - 1, sharpe6: sd126 > 0 ? m126 / sd126 : NaN, rev1: -(x / c[d - 21] - 1),
      tr200: x / sma200 - 1, tr50: x / sma50 - 1, cross: sma50 / sma200 - 1, hi52: x / mx252, dd52: -x / mx252, brk55: x / mx55 - 1,
      rsiHi: rsi[d], rsiLo: -rsi[d], macd: (macd[d] - sig[d]) / x, stoLo: hi14 > lo14 ? -(x - lo14) / (hi14 - lo14) : NaN, bbLo: sd20 > 0 ? -(x - (m20 - 2 * sd20)) / (4 * sd20) : NaN, lowvol: -vol60 };
    // viento macro: regresión de los retornos diarios del último año contra tasa a 10 años, dólar, petróleo y oro,
    // aplicada al movimiento de esos conductores en los últimos 3 meses (cuánto le sumó o restó el contexto)
    { const M = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0]], b = [0, 0, 0, 0, 0];
      for (let j = d - 251; j <= d; j++) { const y = Math.log(c[j] / c[j - 1]); if (!isFinite(y)) continue; const xs = [1, drv[0][j], drv[1][j], drv[2][j], drv[3][j]];
        for (let p = 0; p < 5; p++) { b[p] += xs[p] * y; for (let q = 0; q < 5; q++) M[p][q] += xs[p] * xs[q]; } }
      const be = solve(M, b); let w = 0; for (let k = 0; k < 4; k++) w += be[k + 1] * drvChg(k, d); V.wind = w; }
    if (NL && NL[d - 260] > 0) { let sx = 0, sy = 0, sxx = 0, sxy = 0, n = 0; for (let j = d; j > d - 260; j -= 5) { const y = Math.log(c[j] / c[j - 5]), xx = NL[j] / NL[j - 5] - 1; if (!isFinite(y) || !isFinite(xx)) continue; sx += xx; sy += y; sxx += xx * xx; sxy += xx * y; n++; }
      const vx = sxx / n - (sx / n) ** 2; if (n > 30 && vx > 0) V.liqW = (sxy / n - sx / n * sy / n) / vx * (NL[d] / NL[d - 63] - 1); }
    { const e = etfOf(a); if (e && e[d] > 0 && e[d - 63] > 0) V.secFlow = e[d] / e[d - 63] - SPYc[d] / SPYc[d - 63]; }
    { let up = 0, tot = 0; for (let j = d - 19; j <= d; j++) { const dv = c[j] * VV[a][j]; tot += dv; if (c[j] > c[j - 1]) up += dv; else if (c[j] < c[j - 1]) up -= dv; } if (tot > 0) V.volFlow = up / tot; }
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

// ---------- reglas de riesgo ----------
// knife 1: no comprar lo que cayó más de 10% en el último mes; knife 2: no comprar lo que está debajo de su SMA 50
const knifeOut = (knife, k, a, d) => (knife === 1 && M1[k][a] < -0.10) || (knife === 2 && !(C[a][d] >= S50v[k][a]));
// tope: como máximo cap activos del mismo sector y cap argentinos (salvo que el universo sea solo argentinas)
function selTop(cand, N, cap, univ) { if (!cap) return cand.slice(0, N); const out = [], ns = new Map(); let na = 0;
  for (const x of cand) { if (out.length >= N) break; const a = x[0], sc = SEC[a], c0 = ns.get(sc) || 0; if (c0 >= cap) continue; if (univ !== 'ARG' && ISARG[a] && na >= cap) continue;
    out.push(x); ns.set(sc, c0 + 1); if (ISARG[a]) na++; } return out; }

// ---------- simulación ----------
// dir +1 compra, −1 venta en corto. costo por lado sobre el monto operado; el efectivo rinde la tasa de letras de EE.UU. (^IRX);
// en corto se paga además un costo anual por el préstamo de los papeles (borrow).
function sim(cfg, log) {
  const { fs, univ, N, reb, filt = 0, wt = 'eq', stop = 0, cost = 0.006, dir = 1, borrow = 0.04, full = false, gate = null, cap = 0, knife = 0 } = cfg;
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
      const regOff = ((filt & 2) && !(dir > 0 ? reg.c[d] > reg.sma[d] : reg.c[d] < reg.sma[d])) || (gate && gate.some(([r, pol]) => REGV[r][d] >= 0 && (REGV[r][d] === 1) !== pol));
      if (!regOff) for (const a of U[univ]) { let s = 0, ok = true; for (const f of fs) { const v = P[f][k][a]; if (v !== v) { ok = false; break; } s += v; }
        if (!ok || (fs.length === 0 && !(d - 252 >= FA[a]))) continue;
        if ((filt & 1) && !(dir > 0 ? C[a][d] > S200[k][a] : C[a][d] < S200[k][a])) continue;
        if (dir > 0 && knifeOut(knife, k, a, d)) continue;
        cand.push([a, dir > 0 ? s : -s]); }
      cand.sort((x, y) => y[1] - x[1]); const pick = selTop(cand, N, cap, univ), w = new Map(), den = full ? pick.length : N;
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

// ---------- etapa 3: contexto macro, liquidez y flujos ----------
prog('Etapa 3: contexto macro, liquidez y flujos'); await tick();
const EWEQ = new Float64Array(L + 1); EWEQ[0] = 1; for (let i = 0; i < L; i++) EWEQ[i + 1] = EWEQ[i] * (1 + BM.ew[i]);
const f60 = d => d + 60 <= E ? EWEQ[d + 60 - S0 + 1] / EWEQ[d - S0 + 1] - 1 : null;   // retorno del universo en las 60 ruedas siguientes al cierre del día d
function stat(r, days) { if (days.length < 40) return null; let s = 0, s2 = 0, rs = 0; for (const d of days) { const x = r[d - S0]; s += x; s2 += x * x; rs += rf[d - 1] / 252; }
  const n = days.length, m = s / n, sd = Math.sqrt(Math.max(1e-16, s2 / n - m * m)); return { n, ann: Math.exp(Math.log1p(m) * 252) - 1, sharpe: (m - rs / n) / sd * Math.sqrt(252) }; }
const singles1 = st1.filter(s => s.fs.length === 1);
const INC = REGS.map((R, r) => { const on = [], off = []; let runs = 0, prev = -1;
  for (let d = S0 + 1; d <= E; d++) { const v = REGV[r][d - 1]; if (v === 1) on.push(d); else if (v === 0) off.push(d); if (v === 1 && prev !== 1) runs++; if (v >= 0) prev = v; }
  const fw = days => { const x = days.map(d => f60(d - 1)).filter(v => v != null); return x.length > 20 ? x.reduce((s, v) => s + v, 0) / x.length : null; };
  const best = days => { let b = null; for (const s of singles1) { const st = stat(s.ret, days); if (st && (!b || st.sharpe > b.st.sharpe)) b = { s, st }; } return b; };
  return { R, r, n: on.length + off.length, share: on.length / Math.max(1, on.length + off.length), runs, ewOn: stat(BM.ew, on), ewOff: stat(BM.ew, off), f60On: fw(on), f60Off: fw(off), bestOn: best(on), bestOff: best(off), now: REGV[r][E] };
});
// filtros de régimen: invertir solo cuando el régimen está (o no está) presente; si no, liquidez
const EWCFG = { fs: [], univ: 'all', N: 999, reb: 20, full: true }, top2b = st2.slice().sort((a, b) => b.is.sharpe - a.is.sharpe);
const GB = [{ name: 'Universo con mismo peso', cfg: EWCFG }, { name: 'Estrategia elegida en la etapa 2', cfg: pick }, ...top2b.slice(0, 4).map((g, i) => ({ name: `${i + 1}.ª mejor de la 1.ª mitad`, cfg: g }))];
const st3 = [], m3 = r => ({ is: met(r, S0, MID - 1), oos: met(r, MID, E), full: met(r) });
for (const b of GB) { b.base = m3(sim(b.cfg).ret);
  for (let r = 0; r < REGS.length; r++) for (const pol of [true, false]) st3.push({ b, gate: [[r, pol]], ...m3(sim({ ...b.cfg, gate: [[r, pol]] }).ret) });
  prog('Etapa 3: filtros de régimen', GB.indexOf(b) / (GB.length + 2)); await tick(); }
for (let r1 = 0; r1 < REGS.length; r1++) { for (let r2 = r1 + 1; r2 < REGS.length; r2++) for (const p1 of [true, false]) for (const p2 of [true, false]) st3.push({ b: GB[0], gate: [[r1, p1], [r2, p2]], ...m3(sim({ ...EWCFG, gate: [[r1, p1], [r2, p2]] }).ret) });
  if (r1 % 3 === 0) { prog('Etapa 3: regímenes de a dos', (GB.length + r1 / REGS.length) / (GB.length + 2)); await tick(); } }
for (const g of st3) { g.dIS = g.is.sharpe - g.b.base.is.sharpe; g.dOOS = g.oos.sharpe - g.b.base.oos.sharpe; g.rob = Math.min(g.dIS, g.dOOS); }
// la estrategia final adopta un filtro solo si mejora en las dos mitades
let gatePick = null; for (const g of st3) if (g.b === GB[1] && g.gate.length === 1 && g.rob > 0.15 && g.full.mdd > -0.45 && (!gatePick || g.rob > gatePick.rob)) gatePick = g;
const pickBase = gatePick ? { ...pick, gate: gatePick.gate } : pick;

// ---------- etapa 4: reglas de riesgo (tope por sector y país, no comprar caídas fuertes, filtro de tasa) ----------
const rateR = REGS.findIndex(R => R.id === 'rate');
const RV = []; for (const cap of [0, 2]) for (const knife of [0, 1, 2]) for (const rg of [false, true]) if (cap || knife || rg) RV.push({ cap, knife, rg });
const rvName = v => [v.cap ? `máx. ${v.cap} por sector y ${v.cap} argentinas` : '', v.knife === 1 ? 'no comprar si cayó más de 10% en el mes' : v.knife === 2 ? 'no comprar debajo de su SMA 50' : '', v.rg ? 'invertir solo con la tasa a 10 años en baja' : ''].filter(Boolean).join(' + ');
const withRV = (cfg, v) => ({ ...cfg, cap: v.cap, knife: v.knife, gate: v.rg ? [...(cfg.gate || []).filter(g => g[0] !== rateR), [rateR, true]] : cfg.gate });
const st4 = RV.map(v => ({ v, d: [] }));
for (let i = 0; i < st1.length; i++) { const s = st1[i];
  for (const R of st4) { const r = sim(withRV({ ...BASE, fs: s.fs }, R.v)).ret; R.d.push({ ret: r, is: met(r, S0, MID - 1), oos: met(r, MID, E), full: met(r) }); }
  if (i % 4 === 0) { prog('Etapa 4: reglas de riesgo en todas las estrategias', i / st1.length); await tick(); } }
const pbBase = m3(sim(pickBase).ret);
for (const R of st4) { let both = 0, sIS = 0, sOOS = 0, sDD = 0; R.d.forEach((x, j) => { const b = st1[j], dI = x.is.sharpe - b.is.sharpe, dO = x.oos.sharpe - b.oos.sharpe; if (dI > 0 && dO > 0) both++; sIS += dI; sOOS += dO; sDD += x.full.mdd - b.full.mdd; });
  const n = R.d.length; Object.assign(R, { both: both / n, dIS: sIS / n, dOOS: sOOS / n, dDD: sDD / n }); R.general = R.both > 0.5 && R.dIS > 0 && R.dOOS > 0;
  R.pb = m3(sim(withRV(pickBase, R.v)).ret); R.pdIS = R.pb.is.sharpe - pbBase.is.sharpe; R.pdOOS = R.pb.oos.sharpe - pbBase.oos.sharpe; R.prob = Math.min(R.pdIS, R.pdOOS);
  R.wf = new Float32Array(L); for (let w = WF0; w <= E; w += 120) { let best = null, bs = -Infinity; for (const x of R.d) { const m = met(x.ret, S0, w - 1).sharpe; if (m > bs) { bs = m; best = x; } } for (let d = w; d < Math.min(E + 1, w + 120); d++) R.wf[d - S0] = best.ret[d - S0]; }
  R.wfm = met(R.wf, WF0, E); }
// se adopta solo si mejora a la mayoría de las estrategias en las dos mitades y también a la elegida (más de 0,10 de Sharpe en cada mitad)
let rvPick = null; for (const R of st4) if (R.general && R.prob > 0.10 && R.pb.full.mdd > -0.45 && (!rvPick || R.prob > rvPick.prob)) rvPick = R;
const rvBestG = st4.slice().sort((x, y) => (y.both - x.both) || (y.dOOS - x.dOOS))[0];
const FINAL = rvPick ? withRV(pickBase, rvPick.v) : pickBase;
const PR = sim(FINAL, true), pm = met(PR.ret);
// tramos negativos de la estrategia sin reglas, comparados con la misma estrategia con la regla adoptada (o la más general)
// (también el tope por sector y país solo, que es el que apunta a las carteras concentradas)
const rvCmp = rvPick || rvBestG, rvCap = st4.find(R => R.v.cap && !R.v.knife && !R.v.rg);
const CMP = [rvCmp, ...(rvCap && rvCap !== rvCmp ? [rvCap] : [])].map(R => { const s = sim(withRV(pickBase, R.v), true); return { R, logs: s.logs, ret: s.ret }; });
const PB0 = sim(pickBase, true), LB = PB0.logs, rB = PB0.ret;
const tramos = LB.map((x, i) => { const d1 = i + 1 < LB.length ? LB[i + 1].d : E, d0 = Math.min(x.d + 1, d1); return { d: x.d, d1, b: x, tb: met(rB, d0, d1).tot, te: met(BM.ew, d0, d1).tot, alt: CMP.map(c => ({ lg: c.logs[i], tot: met(c.ret, d0, d1).tot })) }; }).filter(t => t.d1 > t.d);

// ---------- render ----------
prog(`Listo en ${nf((Date.now() - t0) / 1000, 0)} segundos`);
const yrsTxt = `${fdate(MT[S0])} al ${fdate(MT[E])} (${nf(years(S0, E), 1)} años)`;
$('meta').innerHTML = `${nA} activos · período simulado ${yrsTxt} · elección (dentro de muestra) hasta el ${fdate(MT[MID - 1])}, comprobación (fuera de muestra) desde el ${fdate(MT[MID])} · ${(st1.length * (2 + RV.length) + st2.length + st2s.length + st3.length + 1).toLocaleString('es-AR')} simulaciones`;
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
const cfgTxt = g => `${specName(g.fs)} · ${UNAME[g.univ]} · ${g.N} activos · cada ${g.reb} ruedas · ${['sin filtro', 'activo > SMA 200', 'mercado > SMA 200', 'activo y mercado > SMA 200'][g.filt]} · ${g.wt === 'iv' ? 'peso inverso a volatilidad' : 'mismo peso'}${g.stop ? ' · stop −15%' : ''}${g.cap || g.knife ? ' · ' + rvName({ cap: g.cap, knife: g.knife }) : ''}${g.gate ? ' · ' + gateTxt(g.gate) : ''}`;
const gateTxt = gt0 => 'invertida solo si ' + gt0.map(([r, pol]) => (pol ? REGS[r].on : REGS[r].off).replace(/^[A-ZÁÉÍÓÚ](?=[a-záéíóúñ])/, ch => ch.toLowerCase())).join(' y ');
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

// macro, liquidez y flujos: incidencia
const stTxt = s => s ? `<span class="${cls(s.ann)}">${pc(s.ann, 0)}</span> <span class="note">(${nf(s.sharpe, 2)})</span>` : '–';
const nowTxt = v => v === 1 ? '<b class="pos">sí</b>' : v === 0 ? '<b class="neg">no</b>' : '–';
const bestTxt = b => b ? `${FACT[b.s.fs[0]].name} <span class="note">(${nf(b.st.sharpe, 2)})</span>` : '–';
$('inc').innerHTML = `<table><tr><th>Régimen</th><th class="n">Tiempo</th><th class="n">Episodios</th><th class="n">Universo cuando sí</th><th class="n">Universo cuando no</th><th class="n">60 ruedas después (sí / no)</th><th>Mejor indicador cuando sí</th><th>Mejor indicador cuando no</th><th class="n">¿Hoy?</th></tr>
  ${INC.filter(x => x.n > 100).map(x => `<tr><td>${x.R.on}<div class="note">${x.R.grp}</div></td><td class="n">${pp(x.share)}</td><td class="n">${x.runs}</td><td class="n">${stTxt(x.ewOn)}</td><td class="n">${stTxt(x.ewOff)}</td><td class="n"><span class="${cls(x.f60On)}">${pc(x.f60On)}</span> / <span class="${cls(x.f60Off)}">${pc(x.f60Off)}</span></td><td>${bestTxt(x.bestOn)}</td><td>${bestTxt(x.bestOff)}</td><td class="n">${nowTxt(x.now)}</td></tr>`).join('')}</table>
  <p class="note">"Universo": rendimiento anualizado (y Sharpe) del universo con mismo peso en los días en que el régimen estaba presente al cierre anterior, y en los que no. "60 ruedas después": retorno promedio del universo en los 3 meses siguientes a cada día de cada grupo. "Episodios": cuántas veces empezó el régimen; con pocos episodios la diferencia puede ser casualidad.</p>`;
const incS = INC.filter(x => x.f60On != null && x.f60Off != null && x.n > 100).sort((a, b) => Math.abs(b.f60On - b.f60Off) - Math.abs(a.f60On - a.f60Off));
const favNow = incS.filter(x => x.now >= 0 && Math.abs(x.f60On - x.f60Off) > 0.02).map(x => { const g = x.now === 1 ? x.f60On - x.f60Off : x.f60Off - x.f60On; return { x, g }; });
$('incTxt').innerHTML = `<ul><li>Los regímenes que más cambiaron el resultado de los 3 meses siguientes: ${incS.slice(0, 4).map(x => `<b>${x.R.on.replace(/^[A-ZÁÉÍÓÚ](?=[a-záéíóúñ])/, ch => ch.toLowerCase())}</b> (${pc(x.f60On)} contra ${pc(x.f60Off)} cuando no)`).join('; ')}.</li>
  <li><b>Lectura de hoy:</b> ${favNow.length ? `a favor: ${favNow.filter(o => o.g > 0).map(o => (o.x.now === 1 ? o.x.R.on : o.x.R.off).replace(/^[A-ZÁÉÍÓÚ](?=[a-záéíóúñ])/, ch => ch.toLowerCase())).join(', ') || 'ninguno'}. En contra: ${favNow.filter(o => o.g < 0).map(o => (o.x.now === 1 ? o.x.R.on : o.x.R.off).replace(/^[A-ZÁÉÍÓÚ](?=[a-záéíóúñ])/, ch => ch.toLowerCase())).join(', ') || 'ninguno'}.` : 'ningún régimen con diferencia relevante.'} Varios de los contextos "a favor" son momentos de miedo (crédito en baja, S&amp;P bajo su SMA 200, VIX alto): en estos 4 años, después de esos momentos el universo rebotó más que el promedio.</li>
  <li>En 4 años hay pocos ciclos completos de tasas, dólar o liquidez: estas diferencias describen lo que pasó, pero con tan pocos episodios no alcanzan para afirmar que se repetirán.</li></ul>`;
const gRow = g => `<tr><td>${g.gate.map(([r, pol]) => pol ? REGS[r].on : REGS[r].off).join(' <b>y</b> ')}</td><td class="n">${nf(g.is.sharpe, 2)} <span class="note ${cls(g.dIS)}">(${g.dIS >= 0 ? '+' : ''}${nf(g.dIS, 2)})</span></td><td class="n">${nf(g.oos.sharpe, 2)} <span class="note ${cls(g.dOOS)}">(${g.dOOS >= 0 ? '+' : ''}${nf(g.dOOS, 2)})</span></td><td class="n ${cls(g.full.cagr)}">${pc(g.full.cagr)}</td><td class="n neg">${pc(g.full.mdd, 0)}</td></tr>`;
$('gates').innerHTML = GB.map(b => { const gs = st3.filter(g => g.b === b && g.gate.length === 1), good = gs.filter(g => g.rob > 0), top = gs.slice().sort((x, y) => y.rob - x.rob).slice(0, 4);
  return `<h4 style="margin-top:12px">${b.name}${b.cfg !== EWCFG ? `: <span style="text-transform:none;font-weight:400">${cfgTxt(b.cfg)}</span>` : ''}</h4>
    <p class="note" style="margin:0 0 4px">Sin filtro: Sharpe ${nf(b.base.is.sharpe, 2)} en la 1.ª mitad y ${nf(b.base.oos.sharpe, 2)} en la 2.ª · <b>${good.length} de ${gs.length}</b> filtros mejoraron en las dos mitades.</p>
    <table><tr><th>Invertida solo si…</th><th class="n">Sharpe 1.ª mitad</th><th class="n">Sharpe 2.ª mitad</th><th class="n">Anual total</th><th class="n">Caída máx.</th></tr>${top.map(gRow).join('')}</table>`; }).join('')
  + `<h4 style="margin-top:12px">Universo con mismo peso, con dos regímenes a la vez: los 6 más estables</h4><table><tr><th>Invertida solo si…</th><th class="n">Sharpe 1.ª mitad</th><th class="n">Sharpe 2.ª mitad</th><th class="n">Anual total</th><th class="n">Caída máx.</th></tr>${st3.filter(g => g.gate.length === 2).sort((x, y) => y.rob - x.rob).slice(0, 6).map(gRow).join('')}</table>
  <p class="note">Cada filtro deja la cartera en liquidez (rindiendo la tasa de las letras) mientras el régimen está en contra; se revisa en cada rebalanceo. Entre paréntesis, la diferencia contra la misma estrategia sin filtro.</p>`;
const newF = ['wind', 'liqW', 'secFlow', 'volFlow'].map(id => singles.find(s => s.fs[0] === FI[id])).filter(Boolean);
// etapa 4: reglas de riesgo
{ const ds = x => `<span class="${cls(x)}">${x >= 0 ? '+' : ''}${nf(x, 2)}</span>`, rows = st4.slice().sort((x, y) => (y.both - x.both) || (y.dOOS - x.dOOS));
  const negB = tramos.filter(t => t.tb < 0), avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN;
  const worst = tramos.slice().sort((x, y) => x.tb - y.tb).slice(0, 12).sort((x, y) => x.d - y.d);
  const chips = (lg, d1) => lg && lg.pos.length ? lg.pos.map(([a]) => { const rr = C[a][d1] / C[a][lg.d] - 1; return `<span class="chip" title="${A[a].sector}">${A[a].sim} <span class="${cls(rr)}">${pc(rr, 0)}</span></span>`; }).join('') : '<span class="note">liquidez</span>';
  $('rules').innerHTML = `<p>Cada regla se aplicó a las ${st1.length} estrategias de la etapa 1 (10 activos, rebalanceo mensual) y a la estrategia elegida en la etapa 2${gatePick ? ' con su filtro de régimen' : ''}. Se cuenta en cuántas mejoró el Sharpe <b>en las dos mitades a la vez</b>.</p>
  <div class="scroll"><table><tr><th>Regla</th><th class="n">Mejora en las dos mitades</th><th class="n">Δ Sharpe 1.ª mitad</th><th class="n">Δ Sharpe 2.ª mitad</th><th class="n">Δ caída máx.</th><th class="n">Walk-forward anual</th><th class="n">Elegida: Sharpe 1.ª → 2.ª mitad</th></tr>
  <tr class="note"><td>Sin reglas</td><td></td><td></td><td></td><td></td><td class="n">${pc(wfm.cagr)}</td><td class="n">${nf(pbBase.is.sharpe, 2)} · ${nf(pbBase.oos.sharpe, 2)}</td></tr>
  ${rows.map(R => `<tr${R === rvPick ? ' style="background:var(--wash)"' : ''}><td>${rvName(R.v)}${R.general ? ' <span class="pos">✓</span>' : ''}</td><td class="n">${pp(R.both)}</td><td class="n">${ds(R.dIS)}</td><td class="n">${ds(R.dOOS)}</td><td class="n ${cls(R.dDD)}">${R.dDD >= 0 ? '+' : ''}${nf(R.dDD * 100, 1)} pp</td><td class="n ${cls(R.wfm.cagr - wfm.cagr)}">${pc(R.wfm.cagr)}</td><td class="n">${nf(R.pb.is.sharpe, 2)} · ${nf(R.pb.oos.sharpe, 2)}</td></tr>`).join('')}</table></div>
  <p class="note">✓ = mejora a más de la mitad de las estrategias en las dos mitades y en promedio en cada una. Δ caída máx. positiva = la caída máxima se achica. Walk-forward: elegir cada 6 meses la mejor estrategia con lo que se sabía, todas con esa regla (sin reglas: ${pc(wfm.cagr)} anual).</p>
  <p class="hl">${rvPick ? `Regla adoptada: <b>${rvName(rvPick.v)}</b>. Mejoró al ${pp(rvPick.both)} de las estrategias en las dos mitades y a la elegida en ${ds(rvPick.pdIS)} y ${ds(rvPick.pdOOS)} de Sharpe.` : `Ninguna regla pasó las dos pruebas a la vez (mejorar a la mayoría de las estrategias en las dos mitades y a la elegida en más de 0,10 de Sharpe en cada mitad), así que la estrategia elegida queda sin reglas. La más general fue <b>${rvName(rvBestG.v)}</b> (mejoró al ${pp(rvBestG.both)} de las estrategias en las dos mitades; en la elegida: ${ds(rvBestG.pdIS)} y ${ds(rvBestG.pdOOS)}).`}</p>
  ${(() => { const bw = st4.slice().sort((x, y) => y.wfm.cagr - x.wfm.cagr)[0], nb = st4.filter(R => R.wfm.cagr > wfm.cagr).length; return `<p class="note">Walk-forward: ${nb} de ${st4.length} reglas mejoraron el resultado de elegir con lo que se sabía en cada momento (sin reglas, ${pc(wfm.cagr)} anual). La que más: <b>${rvName(bw.v)}</b>, ${pc(bw.wfm.cagr)} anual, Sharpe ${nf(bw.wfm.sharpe, 2)} (universo con mismo peso en el mismo período: ${pc(ewW.cagr)}). Son pocos cambios de estrategia (cada 6 meses), así que este número es ruidoso.</p>`; })()}
  <h4 style="margin-top:14px">Los peores tramos de la estrategia elegida, sin reglas y con ${CMP.map(c => `<i>${rvName(c.R.v)}</i>`).join(' o con ')}</h4>
  <p class="note">Sin reglas: ${negB.length} tramos negativos de ${tramos.length} (promedio ${pc(avg(negB.map(t => t.tb)))}). ${CMP.map((c, j) => { const ng = tramos.filter(t => t.alt[j].tot < 0); return `Con ${rvName(c.R.v)}: ${ng.length} ${ng.length === 1 ? "negativo" : "negativos"} (promedio ${pc(avg(ng.map(t => t.alt[j].tot)))}); mejor en ${tramos.filter(t => t.alt[j].tot > t.tb + 1e-9).length} tramos y peor en ${tramos.filter(t => t.alt[j].tot < t.tb - 1e-9).length}.`; }).join(' ')}</p>
  <div class="scroll"><table><tr><th>Fecha</th><th>Sin reglas</th><th class="n">Tramo</th>${CMP.map(c => `<th>Con ${rvName(c.R.v)}</th><th class="n">Tramo</th>`).join('')}<th class="n">Universo</th></tr>
  ${worst.map(t => `<tr><td>${fdate(MT[t.d])}</td><td>${chips(t.b, t.d1)}</td><td class="n ${cls(t.tb)}">${pc(t.tb)}</td>${t.alt.map(x => `<td>${chips(x.lg, t.d1)}</td><td class="n ${cls(x.tot)}">${pc(x.tot)}</td>`).join('')}<td class="n">${pc(t.te)}</td></tr>`).join('')}</table></div>`; }
$('newF').innerHTML = `<table>${hd}${newF.map(r1).join('')}</table><p class="note">Factores por activo, calculados en cada fecha con datos hasta ese día. Viento macro: cuánto le sumó o restó al activo, según su sensibilidad del último año, el movimiento de la tasa a 10 años, el dólar, el petróleo y el oro en los últimos 3 meses. Liquidez: sensibilidad semanal del activo a la liquidez neta en dólares por la tendencia de esa liquidez. Sector o país: cuánto le ganó al S&amp;P 500 el ETF de su sector (o ARGT para las argentinas) en 3 meses. Flujo al activo: volumen operado en días de suba menos en días de baja, sobre el total, en 20 ruedas.</p>`;

// hacia dónde va el dinero hoy
const NMF = { XLK: 'Tecnología', XLF: 'Financiero', XLE: 'Energía', XLV: 'Salud', XLI: 'Industria', XLB: 'Materiales', XLU: 'Utilities', XLP: 'Consumo básico', XLY: 'Consumo discrecional', XLC: 'Comunicación', XLRE: 'Inmobiliario',
  SPY: 'EE.UU. (S&P 500)', EFA: 'Desarrollados ex EE.UU.', EEM: 'Emergentes', FXI: 'China', ARGT: 'Argentina', EWZ: 'Brasil', TLT: 'Bonos del Tesoro 20+ años', IEF: 'Bonos del Tesoro 7-10 años', HYG: 'Bonos corporativos high yield', LQD: 'Bonos corporativos grado inversión',
  'GC=F': 'Oro', 'CL=F': 'Petróleo WTI', 'BTC-USD': 'Bitcoin', 'DX-Y.NYB': 'Dólar (DXY)' };
const flowRow = sym => { const s = D.series[sym]; if (!s || s.c.length < 260) return null; const c = s.c, n = c.length - 1, r = k => c[n] / c[n - k] - 1, sp = D.series.SPY.c, spn = sp.length - 1, rs = k => sp[spn] / sp[spn - k] - 1;
  let s200 = 0; for (let j = n - 199; j <= n; j++) s200 += c[j]; s200 /= 200;
  let v20 = 0, v120 = 0; if (s.v) { for (let j = n - 19; j <= n; j++) v20 += c[j] * (s.v[j] || 0); for (let j = n - 119; j <= n; j++) v120 += c[j] * (s.v[j] || 0); }
  return { sym, r1: r(21), r3: r(63), rel: r(63) - rs(63), tr: c[n] / s200 - 1, vol: v120 > 0 ? (v20 / 20) / (v120 / 120) - 1 : null }; };
const flowTbl = (tit, syms) => { const rows = syms.map(flowRow).filter(Boolean).sort((a, b) => b.rel - a.rel);
  return `<div><h4>${tit}</h4><table><tr><th></th><th class="n">1 mes</th><th class="n">3 meses</th><th class="n">vs S&amp;P (3 m)</th><th class="n">vs SMA 200</th><th class="n">Volumen operado</th></tr>${rows.map(x => `<tr><td>${NMF[x.sym] || x.sym} <span class="note">${x.sym}</span></td><td class="n ${cls(x.r1)}">${pc(x.r1)}</td><td class="n ${cls(x.r3)}">${pc(x.r3)}</td><td class="n ${cls(x.rel)}"><b>${pc(x.rel)}</b></td><td class="n ${cls(x.tr)}">${pc(x.tr, 0)}</td><td class="n">${x.vol == null ? '–' : pc(x.vol, 0)}</td></tr>`).join('')}</table></div>`; };
const liqNow = NL ? (() => { const d = E, k = (c, j) => c[d] - c[d - j]; return `<table><tr><th>Componente (miles de millones de US$)</th><th class="n">Hoy</th><th class="n">3 meses</th><th class="n">1 año</th></tr>
  <tr><td>Bonos en poder de la Fed (SOMA)</td><td class="n">${nf(SOMA[d], 0)}</td><td class="n ${cls(k(SOMA, 63))}">${nf(k(SOMA, 63), 0)}</td><td class="n ${cls(k(SOMA, 252))}">${nf(k(SOMA, 252), 0)}</td></tr>
  <tr><td>− Cuenta del Tesoro en la Fed (TGA)</td><td class="n">${nf(TGA[d], 0)}</td><td class="n ${cls(-k(TGA, 63))}">${nf(k(TGA, 63), 0)}</td><td class="n ${cls(-k(TGA, 252))}">${nf(k(TGA, 252), 0)}</td></tr>
  <tr><td>− Repos inversos (RRP)</td><td class="n">${nf(RRPs[d] || 0, 0)}</td><td class="n ${cls(-k(RRPs, 63))}">${nf(k(RRPs, 63), 0)}</td><td class="n ${cls(-k(RRPs, 252))}">${nf(k(RRPs, 252), 0)}</td></tr>
  <tr><td><b>= Liquidez neta</b></td><td class="n"><b>${nf(NL[d], 0)}</b></td><td class="n ${cls(k(NL, 63))}"><b>${nf(k(NL, 63), 0)}</b> (${pc(NL[d] / NL[d - 63] - 1)})</td><td class="n ${cls(k(NL, 252))}"><b>${nf(k(NL, 252), 0)}</b> (${pc(NL[d] / NL[d - 252] - 1)})</td></tr></table>`; })() : '<p class="note">Sin datos de liquidez (la Fed de Nueva York o el Tesoro no respondieron en la última actualización).</p>';
$('flows').innerHTML = `<div class="grid2"><div><h4>Liquidez en dólares</h4>${liqNow}<svg id="cLiq" style="margin-top:8px"></svg><p class="note">Liquidez neta = bonos de la Fed − cuenta del Tesoro − repos inversos. Cuando sube, entra dinero al sistema financiero; cuando baja, se retira. Fuentes: Fed de Nueva York y Tesoro de EE.UU.</p></div>
  ${flowTbl('Clases de activo', ['TLT', 'IEF', 'HYG', 'LQD', 'GC=F', 'CL=F', 'BTC-USD', 'DX-Y.NYB'])}${flowTbl('Regiones', ['SPY', 'EFA', 'EEM', 'FXI', 'ARGT', 'EWZ'])}${flowTbl('Sectores de EE.UU.', ['XLK', 'XLF', 'XLE', 'XLV', 'XLI', 'XLB', 'XLU', 'XLP', 'XLY', 'XLC', 'XLRE'])}</div>
  <p class="note">Ordenados por cuánto le ganaron al S&amp;P 500 en 3 meses: arriba, hacia donde fue el dinero. "Volumen operado": monto promedio de las últimas 20 ruedas contra el de 6 meses (más de 0% = más dinero moviéndose que lo habitual).</p>`;
if (NL) { const svg = $('cLiq'), W = 600, H = 150, d0 = Math.max(S0, E - 504), xs = []; for (let d = d0; d <= E; d++) xs.push(NL[d]); const lo = Math.min(...xs), hi = Math.max(...xs), NS = 'http://www.w3.org/2000/svg';
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); const x = i => 4 + i / (xs.length - 1) * (W - 64), y = v => 8 + (hi - v) / Math.max(1, hi - lo) * (H - 26);
  const p = document.createElementNS(NS, 'path'); p.setAttribute('d', xs.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1)).join('')); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'var(--s1)'); p.setAttribute('stroke-width', '1.8'); svg.appendChild(p);
  for (const v of [lo, (lo + hi) / 2, hi]) { const t = document.createElementNS(NS, 'text'); t.setAttribute('x', W - 56); t.setAttribute('y', y(v) + 4); t.textContent = nf(v, 0); svg.appendChild(t); }
  let py = -1; xs.forEach((_, i) => { const yy = new Date(MT[d0 + i] * 86400000).getUTCFullYear(); if (yy !== py && i > 0) { const t = document.createElementNS(NS, 'text'); t.setAttribute('x', x(i) + 2); t.setAttribute('y', H - 4); t.textContent = yy; svg.appendChild(t); } py = yy; }); }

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
const costS = [0.003, 0.006, 0.01, 0.015].map(c => [c, met(sim({ ...FINAL, cost: c }).ret)]);
const yrs = []; { let y0 = null, eq = 1; for (let d = S0; d <= E; d++) { const y = new Date(MT[d] * 86400000).getUTCFullYear(); if (y !== y0) { if (y0 != null) yrs.push(y0); y0 = y; } } yrs.push(y0); }
const yRet = (r, y) => { let eq = 1; for (let d = S0; d <= E; d++) if (new Date(MT[d] * 86400000).getUTCFullYear() === y) eq *= 1 + r[d - S0]; return eq - 1; };
$('pick').innerHTML = `<p style="font-size:15px"><b>${cfgTxt(FINAL)}</b></p>
  <p class="note">Elegida entre las ${st2.length.toLocaleString('es-AR')} combinaciones con este criterio: ganó en las dos mitades, su caída máxima no pasó de 45% y, sobre todo, sus vecinas (la mitad o el doble de activos, rebalanceo más o menos frecuente) también anduvieron bien. Se prefiere una zona estable antes que un pico aislado, que suele ser suerte.</p>
  <p class="note">${gatePick ? `Filtro de régimen agregado en la etapa 3: <b>${gateTxt(gatePick.gate)}</b>. Mejoró el Sharpe en las dos mitades (${nf(GB[1].base.is.sharpe, 2)} → ${nf(gatePick.is.sharpe, 2)} y ${nf(GB[1].base.oos.sharpe, 2)} → ${nf(gatePick.oos.sharpe, 2)}).` : 'Ningún filtro de macro, liquidez o flujos mejoró esta estrategia en más de 0,15 de Sharpe en las dos mitades a la vez, así que queda sin filtro. Con 26 filtros probados, mejoras más chicas pueden aparecer por casualidad.'}</p>
  ${rvPick ? `<p class="note">Regla de riesgo agregada en la etapa 4: <b>${rvName(rvPick.v)}</b>.</p>` : ""}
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
const hzMin = Math.max(126, 2 * FINAL.reb), hz = HZ.find(x => x.h >= hzMin && x.win >= 0.65 && x.pos >= 0.7) || HZ.find(x => x.h >= hzMin) || HZ[HZ.length - 1];
$('horiz').innerHTML = `<table><tr><th>Plazo</th><th class="n">Veces que le ganó al universo</th><th class="n">Veces con resultado positivo</th><th class="n">Diferencia mediana</th></tr>${HZ.map(x => `<tr${x === hz ? ' style="background:var(--wash)"' : ''}><td>${x.t}</td><td class="n">${pp(x.win)}</td><td class="n">${pp(x.pos)}</td><td class="n ${cls(x.ex)}">${pc(x.ex)}</td></tr>`).join('')}</table>
  <p class="note">Ventanas móviles que empiezan cada 5 ruedas a lo largo del período.</p>`;

// cartera propuesta (hoy)
const gateOffNow = FINAL.gate ? FINAL.gate.filter(([r, pol]) => REGV[r][E] >= 0 && (REGV[r][E] === 1) !== pol) : [];
const cand = []; { const reg = FINAL.univ === 'ARG' ? REG.argt : REG.spy, off = ((FINAL.filt & 2) && !(reg.c[E] > reg.sma[E])) || gateOffNow.length > 0;
  if (!off) for (const a of U[FINAL.univ]) { let s = 0, ok = true; for (const f of FINAL.fs) { const v = P[f][KE][a]; if (v !== v) { ok = false; break; } s += v; } if (!ok) continue; if ((FINAL.filt & 1) && !(C[a][E] > S200[KE][a])) continue; if (FINAL.knife && knifeOut(FINAL.knife, KE, a, E)) continue; cand.push([a, s]); }
  cand.sort((x, y) => y[1] - x[1]); }
const now = selTop(cand, FINAL.N, FINAL.cap || 0, FINAL.univ); let wts = now.map(([a]) => FINAL.wt === 'iv' ? 1 / Math.max(0.05, VOL[KE][a]) : 1); { const sw = wts.reduce((s, x) => s + x, 0); wts = wts.map(w => w / sw * now.length / FINAL.N); }
const cash = 1 - wts.reduce((s, x) => s + x, 0), nextD = new Date((MT[E] + Math.round(FINAL.reb * 7 / 5)) * 86400000);
$('prop').innerHTML = `<p>Con los datos al <b>${fdate(MT[E])}</b>, la estrategia elegida arma esta cartera${gateOffNow.length ? `. <b>Hoy el filtro de régimen indica estar afuera (${gateOffNow.map(([r, pol]) => (pol ? REGS[r].off : REGS[r].on).replace(/^[A-ZÁÉÍÓÚ](?=[a-záéíóúñ])/, ch => ch.toLowerCase())).join(', ')}): queda todo en liquidez</b>` : FINAL.filt & 2 && !now.length ? '. <b>El filtro de mercado está apagado: el mercado está debajo de su SMA 200, así que queda todo en liquidez</b>' : ''}${FINAL.gate && !gateOffNow.length ? ` (el filtro de régimen está a favor: ${FINAL.gate.map(([r, pol]) => (pol ? REGS[r].on : REGS[r].off).replace(/^[A-ZÁÉÍÓÚ](?=[a-záéíóúñ])/, ch => ch.toLowerCase())).join(', ')})` : ''}:</p>
  <table><tr><th>Activo</th><th>Tipo · sector</th><th class="n">Peso</th><th class="n">Precio (US$)</th>${FINAL.stop ? '<th class="n">Stop −15%</th>' : ''}${FINAL.fs.map(f => `<th class="n">${FACT[f].name}</th>`).join('')}</tr>
  ${now.map(([a], i) => `<tr><td><b>${A[a].sim}</b></td><td class="note">${A[a].tipo} · ${A[a].sector}</td><td class="n">${pp(wts[i], 1)}</td><td class="n">${nf(C[a][E], C[a][E] < 10 ? 2 : 1)}</td>${FINAL.stop ? `<td class="n">${nf(C[a][E] * 0.85, 2)}</td>` : ''}${FINAL.fs.map(f => `<td class="n">percentil ${nf(P[f][KE][a] * 100, 0)}</td>`).join('')}</tr>`).join('')}
  ${cash > 0.005 ? `<tr><td>Liquidez</td><td></td><td class="n">${pp(cash, 1)}</td><td></td>${FINAL.stop ? '<td></td>' : ''}${FINAL.fs.map(() => '<td></td>').join('')}</tr>` : ''}</table>
  <h4 style="margin-top:14px">Duración propuesta</h4>
  <ul><li><b>Rebalanceo:</b> cada ${FINAL.reb} ruedas (${FINAL.reb === 5 ? 'semanal' : FINAL.reb === 20 ? 'mensual' : 'trimestral'}). Próximo: alrededor del ${fdate(nextD.getTime() / 86400000)}. En cada rebalanceo se vuelve a correr este reporte con datos nuevos y se ajusta la cartera.${FINAL.stop ? ' Entre rebalanceos, el activo que cae 15% desde la compra se vende y queda en liquidez hasta el siguiente.' : ''}</li>
  <li><b>Horizonte para evaluarla:</b> al menos <b>${hz.t}</b>. En la simulación, con ese plazo le ganó al universo el ${pp(hz.win)} de las veces y dio positivo el ${pp(hz.pos)}. Se pide como mínimo 6 meses y dos rebalanceos: con plazos más cortos el resultado depende mucho del momento de entrada. Estas cifras salen de la misma simulación con la que se eligió la estrategia, así que son optimistas.</li>
  <li><b>Cuándo abandonarla:</b> si la caída desde el máximo supera ${pc(Math.min(-0.15, pm.mdd * 1.3), 0)} (1,3 veces la peor caída de la simulación, ${pc(pm.mdd, 0)}), la estrategia se está comportando fuera de lo visto y conviene revisarla.</li></ul>`;
// estrategia con reglas de riesgo: la elegida + tope de 2 por sector y 2 argentinos + invertir solo con la tasa a 10 años en baja.
// No pasó la validación de la etapa 4 (empeora la 1.ª mitad); se muestra como estrategia aparte para comparar, no reemplaza a la elegida.
{
  const RV2 = { cap: 2, knife: FINAL.knife || 0, rg: true }, RS = withRV(FINAL, RV2), CAPC = { ...FINAL, cap: 2 }, RATEC = withRV(FINAL, { cap: FINAL.cap || 0, knife: FINAL.knife || 0, rg: true });
  const PRR = sim(RS, true), rm = m3(PRR.ret), cm = m3(sim(CAPC).ret), tm = m3(sim(RATEC).ret), bm = m3(PR.ret);
  const st4R = st4.find(R => R.v.cap === 2 && R.v.knife === (FINAL.knife || 0) && R.v.rg), mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN;
  curve($('cEqR'), [{ r: BM.ew, col: COLS.ew }, { r: PR.ret, col: COLS.pick }, { r: PRR.ret, col: 'var(--upText)', w: 2.4 }], S0);
  // tramos de la elegida y de la versión con reglas (mismo calendario de rebalanceo)
  const LA = PR.logs, LBR = PRR.logs, TR = LA.map((x, i) => { const d1 = i + 1 < LA.length ? LA[i + 1].d : E, d0 = Math.min(x.d + 1, d1); return { d: x.d, d1, a: x, b: LBR[i], ta: met(PR.ret, d0, d1).tot, tb: met(PRR.ret, d0, d1).tot, te: met(BM.ew, d0, d1).tot }; }).filter(t => t.d1 > t.d);
  const chipsR = (lg, d1) => lg && lg.pos.length ? lg.pos.map(([a]) => { const rr = C[a][d1] / C[a][lg.d] - 1; return `<span class="chip" title="${A[a].sector}">${A[a].sim} <span class="${cls(rr)}">${pc(rr, 0)}</span></span>`; }).join('') : `<span class="note">liquidez${REGV[rateR][lg ? lg.d : E] === 0 ? ' (tasa en suba)' : ''}</span>`;
  const nA = TR.filter(t => t.ta < 0), nB = TR.filter(t => t.tb < 0), mRow = (t, m) => `<tr><td>${t}</td>${rowM(m.full)}<td class="n">${nf(m.is.sharpe, 2)}</td><td class="n">${nf(m.oos.sharpe, 2)}</td></tr>`;
  const inv = (() => { let n = 0, k = 0; for (let d = S0; d <= E; d++) { if (REGV[rateR][d] === 1) n++; k++; } return n / k; })();
  $('ruleStrat').innerHTML = `<p style="font-size:15px"><b>${cfgTxt(RS)}</b></p>
  <p class="note">La estrategia elegida con dos reglas: como máximo 2 activos del mismo sector y 2 argentinos, y en liquidez cuando la tasa a 10 años subió en los últimos 3 meses (pasó el ${pp(1 - inv)} del período). Salen de los tramos que terminaron en pérdida: concentración en un país o sector y compras con la tasa en suba.</p>
  <p class="flag" style="font-size:13px">⚠ No pasó la validación de la etapa 4: en esta estrategia empeora el Sharpe de la 1.ª mitad (${nf(bm.is.sharpe, 2)} → ${nf(rm.is.sharpe, 2)}) y de la 2.ª (${nf(bm.oos.sharpe, 2)} → ${nf(rm.oos.sharpe, 2)}), porque también deja afuera tramos muy buenos. A cambio, achica las caídas${st4R ? ` y en el walk-forward (elegir cada 6 meses con lo que se sabía, todas las estrategias con estas reglas) dio ${pc(st4R.wfm.cagr)} anual contra ${pc(wfm.cagr)} sin reglas` : ''}. Las reglas se eligieron mirando los tramos negativos, así que esta comparación también es optimista.</p>
  <table><tr><th>Versión</th><th class="n">Anual</th><th class="n">Sharpe</th><th class="n">Caída máx.</th><th class="n">Sharpe 1.ª mitad</th><th class="n">Sharpe 2.ª mitad</th></tr>
  ${mRow('<b>Con tope + filtro de tasa</b>', rm)}${mRow('Solo tope por sector y país', cm)}${mRow('Solo filtro de tasa', tm)}${mRow('Sin reglas (estrategia elegida)', bm)}${mRow('<span class="note">Universo con mismo peso</span>', m3(BM.ew))}</table>
  <h4 style="margin-top:14px">Tramo por tramo</h4>
  <p class="note">Tramos negativos: ${nB.length} de ${TR.length} con reglas (promedio ${pc(mean(nB.map(t => t.tb)))}) contra ${nA.length} sin reglas (promedio ${pc(mean(nA.map(t => t.ta)))}). Con reglas quedó mejor en ${TR.filter(t => t.tb > t.ta + 1e-9).length} tramos y peor en ${TR.filter(t => t.tb < t.ta - 1e-9).length}.</p>
  <div class="scroll"><table><tr><th>Fecha</th><th>Sin reglas</th><th class="n">Tramo</th><th>Con reglas</th><th class="n">Tramo</th><th class="n">Universo</th></tr>
  ${TR.map(t => `<tr><td>${fdate(MT[t.d])}</td><td>${chipsR(t.a, t.d1)}</td><td class="n ${cls(t.ta)}">${pc(t.ta)}</td><td>${chipsR(t.b, t.d1)}</td><td class="n ${cls(t.tb)}">${pc(t.tb)}</td><td class="n">${pc(t.te)}</td></tr>`).join('')}</table></div>`;
  // cartera de hoy con reglas
  const rateUp = REGV[rateR][E] === 0, rNow = rateUp ? [] : selTop(cand, FINAL.N, 2, FINAL.univ);
  let rw = rNow.map(([a]) => FINAL.wt === 'iv' ? 1 / Math.max(0.05, VOL[KE][a]) : 1); { const sw = rw.reduce((s, x) => s + x, 0) || 1; rw = rw.map(w => w / sw * rNow.length / FINAL.N); }
  const inMain = new Set(now.map(([a]) => a)), rcash = 1 - rw.reduce((s, x) => s + x, 0), tnx = d => TNX && isFinite(TNX[d]) ? nf(TNX[d], 2) + '%' : '–';
  $('prop').insertAdjacentHTML('beforeend', `<h4 style="margin-top:18px">Cartera de la estrategia con reglas de riesgo (tope por sector y país + filtro de tasa)</h4>
  <p class="note">Estrategia aparte, no validada como mejora (ver su sección). Tasa a 10 años: ${tnx(E)} hoy contra ${tnx(E - 63)} hace 3 meses → <b>${rateUp ? 'en suba: la regla indica estar en liquidez' : REGV[rateR][E] === 1 ? 'en baja: la regla permite invertir' : 'sin dato'}</b>.</p>
  ${rNow.length ? `<table><tr><th>Activo</th><th>Tipo · sector</th><th class="n">Peso</th><th class="n">Precio (US$)</th></tr>
  ${rNow.map(([a], i) => `<tr><td><b>${A[a].sim}</b>${inMain.has(a) ? '' : ' <span class="pos">distinto de la principal</span>'}</td><td class="note">${A[a].tipo} · ${A[a].sector}</td><td class="n">${pp(rw[i], 1)}</td><td class="n">${nf(C[a][E], C[a][E] < 10 ? 2 : 1)}</td></tr>`).join('')}
  ${rcash > 0.005 ? `<tr><td>Liquidez</td><td></td><td class="n">${pp(rcash, 1)}</td><td></td></tr>` : ''}</table>` : `<p><b>Todo en liquidez</b> (letras del Tesoro de EE.UU. o equivalente) hasta que la tasa a 10 años vuelva a estar debajo de la de 3 meses antes. Se revisa en cada rebalanceo.</p>`}`);
}
$('report').style.display = '';
})().catch(e => { document.getElementById('prog').textContent = 'Error: ' + e.message; console.error(e); });
