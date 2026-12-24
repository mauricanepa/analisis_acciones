'use strict';
// =====================================================================
// Página de opciones BYMA: cadena, volatilidad, volumen, tasa, armador y cartera.
// Datos: servidor.ps1 → /api/opciones (foto de BYMA), /api/opciones/historia (fotos guardadas), /api/yahoo (historia diaria).
// Modelo: Black-76 sobre el forward de la paridad put-call (la tasa la pone el mercado, sin suponerla).
// =====================================================================
(() => {
const $ = id => document.getElementById(id);
const LS = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => localStorage.setItem(k, JSON.stringify(v)) };
const ok = x => x != null && isFinite(x);
const nf = (x, d = 0) => ok(x) ? (Math.abs(x) < 0.5 * 10 ** -d ? 0 : x).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
const pc = (x, d = 1) => ok(x) ? nf(x * 100, d) + '%' : '—';
const sg = (x, d = 0) => ok(x) ? (x > 0 ? '+' : x < 0 ? '−' : '') + nf(Math.abs(x), d) : '—';
const sgp = (x, d = 1) => ok(x) ? (x > 0 ? '+' : x < 0 ? '−' : '') + nf(Math.abs(x) * 100, d) + '%' : '—';
const cls = x => ok(x) ? (x > 0 ? 'pos' : x < 0 ? 'neg' : '') : '';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- matemática ----------
const npdf = x => 0.3989422804014327 * Math.exp(-x * x / 2);
function ncdf(x) { // Abramowitz-Stegun 7.1.26 sobre erf
  const z = Math.abs(x) / Math.SQRT2, t = 1 / (1 + 0.3275911 * z);
  const e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
  return x >= 0 ? 0.5 * (1 + e) : 0.5 * (1 - e);
}
function b76(F, K, T, s, call) {
  if (!(s > 0) || !(T > 0)) return Math.max(0, call ? F - K : K - F);
  const v = s * Math.sqrt(T), d1 = (Math.log(F / K) + v * v / 2) / v, d2 = d1 - v;
  return call ? F * ncdf(d1) - K * ncdf(d2) : K * ncdf(-d2) - F * ncdf(-d1);
}
function greeks(F, K, T, s, call) {
  const v = s * Math.sqrt(T), d1 = (Math.log(F / K) + v * v / 2) / v, d2 = d1 - v, ph = npdf(d1);
  return { delta: call ? ncdf(d1) : ncdf(d1) - 1, gamma: ph / (F * v), vega: F * ph * Math.sqrt(T) / 100, theta: -F * ph * s / (2 * Math.sqrt(T)) / 365, itm: call ? ncdf(d2) : ncdf(-d2) };
}
function impVol(F, K, T, px, call) {
  const intr = Math.max(0, call ? F - K : K - F);
  if (!(px > intr * 1.0005 + 1e-9) || px >= (call ? F : K)) return null;
  let lo = 0.01, hi = 4; for (let i = 0; i < 70; i++) { const m = (lo + hi) / 2; if (b76(F, K, T, m, call) > px) hi = m; else lo = m; }
  const r = (lo + hi) / 2; return r > 0.012 && r < 3.9 ? r : null;
}
const median = a => { const s = a.filter(ok).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
function solve3(A, b) { // eliminación gaussiana 3x3
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < 3; c++) { let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-12) return null; for (let r = 0; r < 3; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]; } }
  return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]];
}

// ---------- estado ----------
const ST = { foto: null, und: LS.get('opc_und', 'GGAL'), exp: null, tab: LS.get('opc_tab', 'mesa'), mesaR: LS.get('opc_mesaR', '6m'), mesaP: LS.get('opc_mesaP', 's'), adr: {}, yh: {}, hist: {}, chains: new Map(), timer: null,
  comm: LS.get('opc_comm', 1.45), legs: LS.get('opc_legs', []), pxMode: LS.get('opc_pxmode', 'ejec') };
const fechaFoto = () => ST.foto && ST.foto.fecha ? new Date(ST.foto.fecha.replace(' ', 'T')) : new Date();
const daysTo = e => (new Date(e + 'T17:00:00') - fechaFoto()) / 864e5;

// índice de la última rueda de Yahoo hasta el día de la fecha dada (inclusive)
const ymd = d => d.getFullYear() * 1e4 + (d.getMonth() + 1) * 100 + d.getDate();
function yIdx(y, d) { const lim = ymd(d); let i = y.t.length - 1; while (i > 0 && ymd(new Date(y.t[i] * 1000)) > lim) i--; return i; }
// precio del subyacente: BYMA en vivo; si no, el cierre de Yahoo del día de la foto
function spotOf(und) {
  const s = ST.foto && ST.foto.spot && ST.foto.spot[und];
  if (s) { const v = s[0] > 0 ? s[0] : s[2] > 0 ? s[2] : s[1]; if (v > 0) return { S: v, src: s[0] > 0 ? 'BYMA' : 'BYMA cierre', prev: s[1] > 0 ? s[1] : null, vol: s[3] }; }
  const y = ST.yh[und]; if (y && y.c.length) { const i = yIdx(y, fechaFoto()); return { S: y.c[i], src: 'Yahoo ' + new Date(y.t[i] * 1000).toLocaleDateString('es-AR'), prev: y.c[i - 1] }; }
  return null;
}
const midOf = o => o.bid > 0 && o.ask > 0 && o.ask >= o.bid ? (o.bid + o.ask) / 2 : o.last > 0 ? o.last : o.close > 0 ? o.close : o.prev > 0 ? o.prev : null;

// ---------- una cadena (papel + vencimiento) ----------
function chainOf(und, exp) {
  const key = und + '|' + exp; if (ST.chains.has(key)) return ST.chains.get(key);
  const sp = spotOf(und), rows = (ST.foto ? ST.foto.filas : []).filter(r => r[0] === und && r[4] === exp);
  if (!sp || rows.length < 4) { ST.chains.set(key, null); return null; }
  const S = sp.S, days = Math.max(daysTo(exp), 0.25), T = days / 365;
  const scaleK = K => { let k = K; while (k > S * 4) k /= 10; return k; };
  const byK = new Map();
  for (const [, sym, t, K0, , bid, ask, last, vol, prev, close] of rows) {
    const K = scaleK(K0), o = { sym, t, K, bid, ask, last, vol: vol || 0, prev, close, call: t === 'C' }; o.mid = midOf(o);
    o.spr = bid > 0 && ask > 0 && ask >= bid ? (ask - bid) / ((ask + bid) / 2) : null;
    const g = byK.get(K) || { K }; g[t === 'C' ? 'c' : 'p'] = o; byK.set(K, g);
  }
  const Ks = [...byK.keys()].sort((a, b) => a - b);
  // forward por paridad con los strikes cercanos al spot que tengan call y put con precio
  const pair = Ks.filter(K => { const g = byK.get(K); return g.c && g.p && g.c.mid && g.p.mid; }).sort((a, b) => Math.abs(a - S) - Math.abs(b - S)).slice(0, 4);
  let F = pair.length ? median(pair.map(K => K + byK.get(K).c.mid - byK.get(K).p.mid)) : S;
  if (!(F > S * 0.8 && F < S * 1.4)) F = S;
  const all = [];
  for (const K of Ks) { const g = byK.get(K); for (const o of [g.c, g.p]) { if (!o) continue; o.iv = o.mid ? impVol(F, K, T, o.mid, o.call) : null; all.push(o); } }
  // sonrisa: ajuste cuadrático de la VI contra ln(K/F) con las opciones fuera del dinero, pesado por volumen y spread
  const pts = all.filter(o => o.iv && (o.call ? o.K >= F * 0.98 : o.K <= F * 1.02) && (o.spr == null || o.spr < 0.6));
  let fit = null;
  if (pts.length >= 4) {
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
    for (const o of pts) { const x = Math.log(o.K / F), w = (1 + Math.log1p(o.vol)) / (1 + 4 * (o.spr || 0.3)), v = [1, x, x * x];
      for (let i = 0; i < 3; i++) { b[i] += w * v[i] * o.iv; for (let j = 0; j < 3; j++) A[i][j] += w * v[i] * v[j]; } }
    const c = solve3(A, b); if (c && c[2] > -2) fit = c;
  }
  const xr = pts.length ? [Math.min(...pts.map(o => Math.log(o.K / F))), Math.max(...pts.map(o => Math.log(o.K / F)))] : [0, 0];
  const fitIV = K => { if (!fit) return null; const x = Math.min(Math.max(Math.log(K / F), xr[0] - 0.05), xr[1] + 0.05); const v = fit[0] + fit[1] * x + fit[2] * x * x; return v > 0.03 ? v : null; };
  const near = pts.filter(o => Math.abs(Math.log(o.K / F)) < 0.06);
  const atm = fitIV(F) || (near.length ? near.reduce((s, o) => s + o.iv, 0) / near.length : median(all.map(o => o.iv)));
  for (const o of all) {
    const s = o.iv || fitIV(o.K) || atm; o.sUsed = s;
    if (s) Object.assign(o, greeks(F, o.K, T, s, o.call));
    o.fit = fitIV(o.K); o.rich = o.iv && o.fit ? o.iv - o.fit : null;
    o.intr = Math.max(0, o.call ? S - o.K : o.K - S); o.tv = o.mid != null ? o.mid - o.intr : null;
    o.be = o.mid != null ? (o.call ? o.K + o.mid : o.K - o.mid) : null;
    o.prem = o.mid ? o.vol * o.mid * 100 : 0;
  }
  // delta 25: VI del put y del call con |delta| 0,25 (sobre la sonrisa)
  const k25 = call => { let lo = F * 0.3, hi = F * 3; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2, s = fitIV(m) || atm, d = greeks(F, m, T, s, call).delta; if (call ? d > 0.25 : d < -0.25) { if (call) lo = m; else hi = m; } else { if (call) hi = m; else lo = m; } } return (lo + hi) / 2; };
  const c25 = atm ? k25(true) : null, p25 = atm ? k25(false) : null;
  const ch = { und, exp, S, spot: sp, F, T, days, Ks, byK, all, fit, fitIV, atm, rTNA: (F / S - 1) * 365 / days,
    skew: c25 && p25 && fit ? (fitIV(p25) - fitIV(c25)) : null, c25, p25 };
  ST.chains.set(key, ch); return ch;
}
const optOf = (ch, t, K) => { if (!ch) return null; const g = ch.byK.get(K); return g ? g[t === 'C' ? 'c' : 'p'] : null; };

// ---------- historia diaria (Yahoo) ----------
// respuesta de Yahoo → series. La última rueda a veces viene sin cierre en la serie: se completa con el resumen (meta)
function parseYahoo(j) {
  const R = j.chart.result[0], q = R.indicators.quote[0], m = R.meta || {}, t = [], c = [], o = [], hi = [], lo = [], v = [];
  R.timestamp.forEach((ts, i) => { if (q.close[i] > 0) { t.push(ts); c.push(q.close[i]); o.push(q.open[i] || q.close[i]); hi.push(q.high[i] || q.close[i]); lo.push(q.low[i] || q.close[i]); v.push(q.volume[i] || 0); } });
  if (m.regularMarketPrice > 0 && m.regularMarketDayHigh > 0 && t.length && m.regularMarketTime - t[t.length - 1] > 864e2 * 0.7) {
    const i = R.timestamp.length - 1, op = q.open[i] > 0 && ymd(new Date(R.timestamp[i] * 1000)) === ymd(new Date(m.regularMarketTime * 1000)) ? q.open[i] : c[c.length - 1];
    t.push(m.regularMarketTime); c.push(m.regularMarketPrice); o.push(op); hi.push(m.regularMarketDayHigh); lo.push(m.regularMarketDayLow); v.push(m.regularMarketVolume || 0);
  }
  return { t, c, o, h: hi, l: lo, v };
}
// ADR de cada papel, para los pivots en dólares
const ADR = { GGAL: 'GGAL', YPFD: 'YPF', BMA: 'BMA', BBAR: 'BBAR', SUPV: 'SUPV', PAMP: 'PAM', EDN: 'EDN', CEPU: 'CEPU', LOMA: 'LOMA', TGSU2: 'TGS', CRES: 'CRESY', IRSA: 'IRS', TECO2: 'TEO' };
async function loadADR(und) {
  if (ST.adr[und] !== undefined || !ADR[und]) return;
  ST.adr[und] = null;
  try { ST.adr[und] = parseYahoo(await fetch(`../api/yahoo?s=${ADR[und]}&r=1y`, { cache: 'no-store' }).then(r => r.json())); } catch {}
}
async function loadYahoo(und) {
  if (ST.yh[und] !== undefined) return ST.yh[und];
  ST.yh[und] = null;
  try {
    const j = await fetch(`../api/yahoo?s=${encodeURIComponent(und + '.BA')}&r=2y`, { cache: 'no-store' }).then(r => r.json());
    ST.yh[und] = parseYahoo(j);
  } catch { ST.yh[und] = null; }
  return ST.yh[und];
}
function realized(y) {
  if (!y || y.c.length < 60) return null;
  const r = []; for (let i = 1; i < y.c.length; i++) r.push(Math.log(y.c[i] / y.c[i - 1]));
  const sd = a => { const m = a.reduce((s, x) => s + x, 0) / a.length; return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)) * Math.sqrt(252); };
  const win = n => sd(r.slice(-n));
  let v = r.slice(0, 20).reduce((s, x) => s + x * x, 0) / 20; for (const x of r) v = 0.94 * v + 0.06 * x * x;
  const roll = []; for (let i = 20; i <= r.length; i++) roll.push({ t: y.t[i], v: sd(r.slice(i - 20, i)) });
  const yr = roll.slice(-250).map(o => o.v), cur = roll[roll.length - 1].v;
  const sorted = [...r.slice(-250)].sort((a, b) => a - b);
  return { rv10: win(10), rv20: win(20), rv40: win(40), ewma: Math.sqrt(v * 252), roll, pctRV: yr.filter(x => x <= cur).length / yr.length, badDay: sorted[Math.floor(sorted.length * 0.05)] };
}
async function loadHist(und) {
  if (ST.hist[und] !== undefined) return ST.hist[und];
  ST.hist[und] = [];
  try { ST.hist[und] = await fetch(`../api/opciones/historia?s=${encodeURIComponent(und)}`, { cache: 'no-store' }).then(r => r.json()); } catch {}
  return ST.hist[und];
}
// VI del dinero de cada foto guardada (vencimiento más cercano con más de 10 días)
function histIV(und) {
  const out = [];
  for (const h of ST.hist[und] || []) {
    const sp = h.spot && h.spot[und]; let S = sp ? (sp[0] > 0 ? sp[0] : sp[2] > 0 ? sp[2] : sp[1]) : null;
    const f = new Date(h.fecha.replace(' ', 'T'));
    if (!(S > 0)) { const y = ST.yh[und]; if (y) { S = y.c[yIdx(y, f)]; } }
    if (!(S > 0)) continue;
    const exps = [...new Set(h.filas.map(r => r[4]))].map(e => ({ e, d: (new Date(e + 'T17:00:00') - f) / 864e5 })).filter(x => x.d > 10).sort((a, b) => a.d - b.d);
    if (!exps.length) continue;
    const { e, d } = exps[0], T = d / 365, rows = h.filas.filter(r => r[4] === e);
    const m = new Map(); for (const r of rows) { const o = { bid: r[5], ask: r[6], last: r[7], prev: r[9], close: r[10] }; const g = m.get(r[3]) || {}; g[r[2]] = midOf(o); m.set(r[3], g); }
    const Ks = [...m.keys()].filter(K => m.get(K).C && m.get(K).P).sort((a, b) => Math.abs(a - S) - Math.abs(b - S)).slice(0, 3);
    if (!Ks.length) continue;
    const F = median(Ks.map(K => K + m.get(K).C - m.get(K).P));
    const ivs = Ks.slice(0, 2).flatMap(K => [impVol(F, K, T, m.get(K).C, true), impVol(F, K, T, m.get(K).P, false)]).filter(ok);
    if (ivs.length) out.push({ t: f.getTime() / 1000, fecha: h.fecha, iv: ivs.reduce((s, x) => s + x, 0) / ivs.length, S });
  }
  return out;
}

// ---------- gráficos SVG ----------
function chart({ w = 640, h = 260, series = [], vlines = [], hlines = [], xf = v => nf(v), yf = v => nf(v), bars = null, xmin, xmax, ymin, ymax, zero = false }) {
  const P = { l: 58, r: 12, t: 10, b: 24 }, W = w - P.l - P.r, H = h - P.t - P.b;
  const xs = series.flatMap(s => s.pts.map(p => p[0])).concat(bars ? bars.flatMap(b => [b.x]) : []);
  const ys = series.flatMap(s => s.pts.map(p => p[1])).concat(bars ? bars.flatMap(b => [b.y1 || 0, b.y2 || 0]) : []).concat(hlines.map(l => l.y)).filter(ok);
  let x0 = xmin ?? Math.min(...xs), x1 = xmax ?? Math.max(...xs), y0 = ymin ?? Math.min(...ys), y1 = ymax ?? Math.max(...ys);
  if (zero) { y0 = Math.min(y0, 0); y1 = Math.max(y1, 0); }
  if (!(x1 > x0)) x1 = x0 + 1; if (!(y1 > y0)) { y1 = y0 + 1; } const pad = (y1 - y0) * 0.06; y0 -= pad; y1 += pad;
  const X = v => P.l + (v - x0) / (x1 - x0) * W, Y = v => P.t + H - (v - y0) / (y1 - y0) * H;
  const tick = (a, b, n) => { const raw = (b - a) / n, mag = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) || raw; const o = []; for (let v = Math.ceil(a / st) * st; v <= b + 1e-9; v += st) o.push(v); return o; };
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img">`;
  for (const v of tick(y0, y1, 5)) s += `<line x1="${P.l}" x2="${P.l + W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--grid)"/><text x="${P.l - 6}" y="${Y(v) + 4}" text-anchor="end">${yf(v)}</text>`;
  for (const v of tick(x0, x1, 7)) s += `<text x="${X(v)}" y="${h - 6}" text-anchor="middle">${xf(v)}</text>`;
  if (zero && y0 < 0 && y1 > 0) s += `<line x1="${P.l}" x2="${P.l + W}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--axis)"/>`;
  for (const l of hlines) s += `<line x1="${P.l}" x2="${P.l + W}" y1="${Y(l.y)}" y2="${Y(l.y)}" stroke="${l.c}" stroke-dasharray="4 3"/><text x="${P.l + W}" y="${Y(l.y) - 3}" text-anchor="end" style="fill:${l.c}">${esc(l.label || '')}</text>`;
  if (bars) { const bw = Math.max(2, W / (bars.length * 2.6)); for (const b of bars) { if (b.y1) s += `<rect x="${X(b.x) - bw}" y="${Math.min(Y(0), Y(b.y1))}" width="${bw}" height="${Math.abs(Y(b.y1) - Y(0))}" fill="var(--up)"><title>${esc(b.tip || '')}</title></rect>`; if (b.y2) s += `<rect x="${X(b.x)}" y="${Math.min(Y(0), Y(b.y2))}" width="${bw}" height="${Math.abs(Y(b.y2) - Y(0))}" fill="var(--down)"><title>${esc(b.tip || '')}</title></rect>`; } }
  for (const l of vlines) if (l.x >= x0 && l.x <= x1) s += `<line x1="${X(l.x)}" x2="${X(l.x)}" y1="${P.t}" y2="${P.t + H}" stroke="${l.c}" stroke-dasharray="${l.dash || '3 3'}"/><text x="${X(l.x) + 3}" y="${P.t + 11}" style="fill:${l.c}">${esc(l.label || '')}</text>`;
  for (const se of series) {
    const pts = se.pts.filter(p => ok(p[1]) && p[0] >= x0 && p[0] <= x1); if (!pts.length) continue;
    if (se.dots) s += pts.map(p => `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="${se.r || 3}" fill="${se.c}"><title>${esc((se.tip ? se.tip(p) : ''))}</title></circle>`).join('');
    else s += `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('')}" fill="none" stroke="${se.c}" stroke-width="${se.wd || 1.8}" ${se.dash ? `stroke-dasharray="${se.dash}"` : ''}/>`;
  }
  return s + '</svg>';
}
const legend = items => `<div class="note" style="margin:4px 0">${items.map(([c, t]) => `<span style="color:${c}">■</span> ${t}`).join(' &nbsp; ')}</div>`;

// ---------- encabezado ----------
function renderHead(ch) {
  const f = ST.foto, live = f && f.vivo;
  $('stat').innerHTML = !f || !f.filas.length ? '<span class="old">sin datos</span>' : live ? `<span class="live">● en vivo</span> · BYMA ${f.fecha.slice(11)}` : `<span class="old">● foto del ${f.fecha.slice(8, 10)}/${f.fecha.slice(5, 7)} ${f.fecha.slice(11)}</span> (BYMA no publica precios fuera de horario)`;
  if (!ch) { $('head').innerHTML = ''; return; }
  const sp = ch.spot, var1 = sp.prev ? sp.S / sp.prev - 1 : null, rv = realized(ST.yh[ch.und]);
  const sd = ch.atm * Math.sqrt(ch.T);
  $('head').innerHTML = [
    [ch.und, nf(ch.S, 2), `<span class="${cls(var1)}">${sgp(var1, 2)}</span> · ${esc(sp.src)}`],
    ['Vencimiento', `${nf(ch.days, 0)} días`, `${ch.exp.split('-').reverse().join('/')} · forward ${nf(ch.F, 0)}`],
    ['VI del dinero', pc(ch.atm), rv ? `realizada 20 ruedas ${pc(rv.rv20)} · <span class="${cls(ch.atm - rv.rv20)}">${sg((ch.atm - rv.rv20) * 100, 1)} pp</span>` : ''],
    ['Movimiento esperado', '±' + pc(sd, 1), `1σ ${nf(ch.F * Math.exp(-sd), 0)} – ${nf(ch.F * Math.exp(sd), 0)}`],
    ['Tasa de la cadena', pc(ch.rTNA), 'TNA implícita en la paridad put-call'],
  ].map(([k, v, s]) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`).join('');
}

// ---------- pestaña: cadena ----------
function rCadena(ch) {
  const sd = ch.atm * Math.sqrt(ch.T), b1 = [ch.F * Math.exp(-sd), ch.F * Math.exp(sd)], b2 = [ch.F * Math.exp(-2 * sd), ch.F * Math.exp(2 * sd)];
  const nearest = (v) => ch.Ks.reduce((a, K) => Math.abs(K - v) < Math.abs(a - v) ? K : a, ch.Ks[0]);
  const m1 = new Set([nearest(b1[0]), nearest(b1[1])]), m2 = new Set([nearest(b2[0]), nearest(b2[1])]);
  const kSpot = ch.Ks.find(K => K >= ch.S);
  const side = (o, call) => {
    if (!o) return '<td colspan="8" class="dim">—</td>';
    const itm = call ? o.K < ch.S : o.K > ch.S, c = `opt${itm ? ' itm' : ''}`, d = `data-t="${call ? 'C' : 'P'}" data-k="${o.K}"`;
    const rich = o.rich == null ? '<span class="dim">—</span>' : `<span class="${o.rich > 0.015 ? 'rich' : o.rich < -0.015 ? 'cheap' : 'dim'}">${sg(o.rich * 100, 1)}</span>`;
    const cells = [nf(o.bid, 2), nf(o.ask, 2), `<b>${nf(o.mid, 2)}</b>`, o.vol ? nf(o.vol) : '<span class="dim">0</span>', pc(o.iv), nf(o.delta, 2), nf(o.theta, 1), rich];
    return (call ? cells : cells.reverse()).map(x => `<td class="${c}" ${d}>${x}</td>`).join('');
  };
  const hc = ['compra', 'venta', 'medio', 'vol.', 'VI', 'Δ', 'Θ/día', 'vs curva'];
  let h = `<p class="lead">Clic en una prima para sumarla al armador comprada; con Mayúscula, vendida. <span class="note">"vs curva": puntos de VI por encima (cara, rojo) o por debajo (barata, verde) de la sonrisa ajustada. Las bases con ·1σ y ·2σ marcan el rango que descuentan las primas.</span></p>`;
  h += `<div class="card scroll"><table id="chain"><thead><tr><th colspan="8" style="text-align:center">CALLS</th><th></th><th colspan="8" style="text-align:center">PUTS</th></tr><tr>${hc.map(x => `<th>${x}</th>`).join('')}<th style="text-align:center">base</th>${[...hc].reverse().map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>`;
  for (const K of ch.Ks) { const g = ch.byK.get(K); h += `<tr class="${K === kSpot ? 'spot' : ''} ${m2.has(K) ? 's2' : m1.has(K) ? 's1' : ''}">${side(g.c, true)}<td class="k">${nf(K, K % 1 ? 1 : 0)}</td>${side(g.p, false)}</tr>`; }
  h += '</tbody></table></div>';
  $('view').innerHTML = h;
  $('chain').addEventListener('click', e => { const td = e.target.closest('td.opt'); if (!td) return; addLeg({ und: ch.und, exp: ch.exp, t: td.dataset.t, K: +td.dataset.k, q: e.shiftKey ? -1 : 1 }); flash(`${e.shiftKey ? 'Vendida' : 'Comprada'} ${td.dataset.t === 'C' ? 'call' : 'put'} ${td.dataset.k} al armador`); });
}
function flash(t) { const tip = $('tip'); tip.textContent = t; tip.style.display = 'block'; tip.style.left = '50%'; tip.style.top = '14px'; clearTimeout(flash.t); flash.t = setTimeout(() => tip.style.display = 'none', 1600); }

// ---------- pestaña: volatilidad ----------
function rVol(ch) {
  const rv = realized(ST.yh[ch.und]), hs = histIV(ch.und), sd = ch.atm * Math.sqrt(ch.T), dayMove = ch.atm / Math.sqrt(252);
  const pctIV = hs.length >= 15 ? hs.filter(x => x.iv <= ch.atm).length / hs.length : null;
  const tiles = [
    ['VI del dinero', pc(ch.atm), pctIV != null ? `arriba del ${pc(pctIV, 0)} de las ${hs.length} fotos guardadas` : `historia: ${hs.length} foto${hs.length === 1 ? '' : 's'} guardada${hs.length === 1 ? '' : 's'}; el percentil aparece con 15`],
    ['Realizada 10 / 20 / 40', rv ? `${pc(rv.rv10, 0)} / ${pc(rv.rv20, 0)} / ${pc(rv.rv40, 0)}` : '—', rv ? `ponderando lo reciente (λ 0,94): ${pc(rv.ewma)}` : 'sin historia de Yahoo'],
    ['VI contra realizada', rv ? `${sg((ch.atm - rv.rv20) * 100, 1)} pp` : '—', rv ? (ch.atm < rv.rv20 * 0.9 ? 'las primas cobran menos de lo que se mueve: baratas' : ch.atm > rv.rv20 * 1.15 ? 'las primas cobran más de lo que se mueve: caras' : 'en línea con lo que se mueve') : ''],
    ['Realizada contra su año', rv ? `percentil ${pc(rv.pctRV, 0)}` : '—', 'la de 20 ruedas, contra las últimas 250'],
    ['Sesgo 25Δ (put − call)', ch.skew != null ? `${sg(ch.skew * 100, 1)} pp` : '—', ch.skew == null ? '' : ch.skew > 0.03 ? 'los puts pagan más: miedo a la baja' : ch.skew < -0.02 ? 'los calls pagan más: apuro por la suba' : 'parejos'],
    ['Al vencimiento (1σ / 2σ)', `±${pc(sd, 1)}`, `${nf(ch.F * Math.exp(-sd), 0)}–${nf(ch.F * Math.exp(sd), 0)} · 2σ ${nf(ch.F * Math.exp(-2 * sd), 0)}–${nf(ch.F * Math.exp(2 * sd), 0)}`],
    ['Por rueda (1σ)', `±${pc(dayMove, 1)}`, `±$${nf(ch.S * dayMove, 0)} · empate diario de una compra de volatilidad`],
    ['Un día malo', rv ? pc(rv.badDay, 1) : '—', 'en el último año, uno de cada veinte días cayó más que esto'],
  ];
  let h = `<div class="tiles">${tiles.map(([k, v, s]) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`).join('')}</div>`;
  // sonrisa
  const cp = ch.all.filter(o => o.iv && o.call && o.K >= ch.F * 0.97).map(o => [o.K, o.iv * 100]), pp = ch.all.filter(o => o.iv && !o.call && o.K <= ch.F * 1.03).map(o => [o.K, o.iv * 100]);
  const kmin = Math.min(...ch.Ks), kmax = Math.max(...ch.Ks), fitPts = []; if (ch.fit) for (let i = 0; i <= 80; i++) { const K = kmin + (kmax - kmin) * i / 80, v = ch.fitIV(K); if (v) fitPts.push([K, v * 100]); }
  const ys = cp.concat(pp).map(p => p[1]);
  h += `<div class="grid2"><div class="card"><h3>Sonrisa · ${ch.exp.split('-').reverse().join('/')}</h3><div class="note">Opciones fuera del dinero (las que tienen precio más limpio).</div>${legend([['var(--up)', 'calls'], ['var(--down)', 'puts'], ['var(--amber)', 'curva ajustada']])}` +
    chart({ series: [{ pts: fitPts, c: 'var(--amber)' }, { pts: cp, c: 'var(--up)', dots: 1, tip: p => `call ${nf(p[0])}: ${nf(p[1], 1)}%` }, { pts: pp, c: 'var(--down)', dots: 1, tip: p => `put ${nf(p[0])}: ${nf(p[1], 1)}%` }],
      vlines: [{ x: ch.S, c: 'var(--s2)', label: 'hoy' }], yf: v => nf(v, 0) + '%', ymin: Math.max(0, Math.min(...ys) - 5), ymax: Math.min(Math.max(...ys) + 5, 150) }) + '</div>';
  // estructura temporal
  const term = expsOf(ch.und).map(e => chainOf(ch.und, e)).filter(c => c && c.atm);
  h += `<div class="card"><h3>VI del dinero por vencimiento</h3><table><thead><tr><th class="l">vencimiento</th><th>días</th><th>VI</th><th>±1σ</th><th>rango 1σ</th><th>sesgo 25Δ</th><th>tasa de la cadena</th></tr></thead><tbody>` +
    term.map(c => { const s = c.atm * Math.sqrt(c.T); return `<tr><td class="l">${c.exp.split('-').reverse().join('/')}</td><td>${nf(c.days)}</td><td>${pc(c.atm)}</td><td>${pc(s)}</td><td>${nf(c.F * Math.exp(-s))}–${nf(c.F * Math.exp(s))}</td><td>${c.skew != null ? sg(c.skew * 100, 1) + ' pp' : '—'}</td><td>${pc(c.rTNA)}</td></tr>`; }).join('') + '</tbody></table></div></div>';
  // historia
  if (rv) {
    const from = Date.now() / 1000 - 365 * 864e2, rr = rv.roll.filter(o => o.t >= from).map(o => [o.t, o.v * 100]);
    const ivp = hs.filter(x => x.t >= from).map(x => [x.t, x.iv * 100]); ivp.push([fechaFoto().getTime() / 1000, ch.atm * 100]);
    h += `<div class="card" style="margin-top:12px"><h3>Implícita y realizada, último año</h3>${legend([['var(--s2)', 'realizada 20 ruedas'], ['var(--amber)', 'implícita del dinero (fotos guardadas y hoy)']])}` +
      chart({ h: 240, series: [{ pts: rr, c: 'var(--s2)' }, { pts: ivp, c: 'var(--amber)', dots: 1, r: 3.5, tip: p => `${new Date(p[0] * 1000).toLocaleDateString('es-AR')}: ${nf(p[1], 1)}%` }], xf: v => new Date(v * 1000).toLocaleDateString('es-AR', { month: 'short', year: '2-digit' }), yf: v => nf(v, 0) + '%', ymin: 0 }) +
      `<div class="note">La implícita de cada día sale de las fotos que se guardan al abrir esta página en horario de mercado o al correr la actualización. La línea se completa con el tiempo.</div></div>`;
  }
  $('view').innerHTML = h;
}

// ---------- pestaña: volumen (flujo sin lado) ----------
function rFlujo(ch) {
  const o = ch.all, C = o.filter(x => x.call), P = o.filter(x => !x.call);
  const sum = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0);
  const cv = sum(C, x => x.vol), pv = sum(P, x => x.vol), cp = sum(C, x => x.prem), ppm = sum(P, x => x.prem);
  const cd = sum(C, x => x.vol * 100 * (x.delta || 0)), pd = sum(P, x => x.vol * 100 * (x.delta || 0));
  const cvg = sum(C, x => x.vol * 100 * (x.vega || 0)), pvg = sum(P, x => x.vol * 100 * (x.vega || 0));
  const avgK = (a) => { const v = sum(a, x => x.vol); return v ? sum(a, x => x.vol * x.K) / v : null; };
  const allE = expsOf(ch.und).map(e => chainOf(ch.und, e)).filter(Boolean), totAll = sum(allE.flatMap(c => c.all), x => x.vol);
  const tiles = [
    ['Lotes calls / puts', `${nf(cv)} / ${nf(pv)}`, cv + pv ? `${pc(cv / (cv + pv), 0)} calls · put/call ${nf(cv ? pv / cv : null, 2)}` : 'sin operaciones'],
    ['Prima operada', '$' + nf((cp + ppm) / 1e6, 1) + ' M', `calls $${nf(cp / 1e6, 1)} M · puts $${nf(ppm / 1e6, 1)} M`],
    ['Delta operada', `${nf(cd)} / ${nf(pd)}`, 'acciones equivalentes en calls / puts (sin saber quién compró)'],
    ['Vega operada', `$${nf((cvg + pvg) / 1e6, 2)} M`, 'por punto de VI, sumando calls y puts'],
    ['Base promedio', `${nf(avgK(C))} / ${nf(avgK(P))}`, 'ponderada por lotes, calls / puts'],
    ['Todos los vencimientos', nf(totAll) + ' lotes', `${pc(totAll ? (cv + pv) / totAll : null, 0)} en este`],
  ];
  let h = `<p class="lead">BYMA gratis no informa si cada operación entró comprando o vendiendo, ni el interés abierto. Esto es volumen y prima por base: muestra dónde estuvo la actividad, no la dirección.</p>`;
  h += `<div class="tiles">${tiles.map(([k, v, s]) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`).join('')}</div>`;
  const bars = ch.Ks.map(K => { const g = ch.byK.get(K); return { x: K, y1: g.c ? g.c.vol : 0, y2: g.p ? -g.p.vol : 0, tip: `${nf(K)}: calls ${nf(g.c ? g.c.vol : 0)} · puts ${nf(g.p ? g.p.vol : 0)}` }; });
  h += `<div class="grid2"><div class="card"><h3>Lotes por base</h3>${legend([['var(--up)', 'calls (arriba)'], ['var(--down)', 'puts (abajo)']])}${chart({ bars, series: [], vlines: [{ x: ch.S, c: 'var(--s2)', label: 'hoy' }], zero: true, yf: v => nf(Math.abs(v)) })}</div>`;
  const top = [...o].filter(x => x.vol > 0).sort((a, b) => b.prem - a.prem).slice(0, 12);
  h += `<div class="card"><h3>Series con más prima</h3><table><thead><tr><th class="l">serie</th><th>lotes</th><th>prima $</th><th>precio</th><th>vs cierre ant.</th><th>VI</th><th>Δ</th></tr></thead><tbody>` +
    top.map(x => `<tr><td class="l">${x.call ? 'call' : 'put'} ${nf(x.K)} <span class="dim">${esc(x.sym)}</span></td><td>${nf(x.vol)}</td><td>${nf(x.prem / 1e6, 1)} M</td><td>${nf(x.mid, 2)}</td><td class="${cls(x.prev ? x.mid / x.prev - 1 : null)}">${x.prev ? sgp(x.mid / x.prev - 1, 0) : '—'}</td><td>${pc(x.iv)}</td><td>${nf(x.delta, 2)}</td></tr>`).join('') +
    '</tbody></table></div></div>';
  $('view').innerHTML = h;
}

// ---------- pestaña: tasa ----------
function caucion(days) {
  const c = (ST.foto && ST.foto.cauc) || []; if (!c.length) return null;
  const best = c.filter(x => x[2] > 0 || c.length < 5).sort((a, b) => Math.abs(a[0] - days) - Math.abs(b[0] - days))[0] || c[0];
  return { d: best[0], tna: best[1] / 100 };
}
function rTasa(ch) {
  const cau = caucion(ch.days), ref = cau ? cau.tna : ch.rTNA, refTxt = cau ? `caución a ${cau.d} días ${pc(cau.tna)}` : `tasa implícita de la cadena ${pc(ch.rTNA)} (sin cauciones en la foto)`;
  const k = 1 + ST.comm / 100, d = ch.days, S = ch.S;
  const rows = ch.Ks.map(K => ch.byK.get(K)).filter(g => g.c && (g.c.bid > 0 || g.c.mid)).map(g => {
    const p = (ST.pxMode === 'ejec' && g.c.bid > 0 ? g.c.bid : g.c.mid) / k, inv = S * k - p;
    const noEj = p / inv * 365 / d, ej = (g.K / k - S * k + p) / inv * 365 / d;
    return { K: g.K, p, noEj, ej, prot: (S * k - p) / S - 1, prob: g.c.itm != null ? 1 - g.c.itm : null };
  });
  const putRows = ch.Ks.map(K => ch.byK.get(K)).filter(g => g.p && (g.p.bid > 0 || g.p.mid) && g.K <= S * 1.05).map(g => {
    const p = (ST.pxMode === 'ejec' && g.p.bid > 0 ? g.p.bid : g.p.mid) / k;
    return { K: g.K, p, tna: p / (g.K - p) * 365 / d, compra: g.K - p, dist: (g.K - p) / S - 1, prob: g.p.itm != null ? 1 - g.p.itm : null };
  });
  const best = rows.filter(r => r.K >= S * 0.97).sort((a, b) => b.noEj - a.noEj)[0];
  let h = `<p class="lead">Contra qué se compara: ${refTxt}. Precios ${ST.pxMode === 'ejec' ? 'a la punta compradora (lo que cobrás hoy si lanzás)' : 'medios'}, con ${nf(ST.comm, 2)}% de costos por operación.${best ? ` El lanzamiento cubierto que más deja cerca del dinero es la base ${nf(best.K)}: ${pc(best.noEj)} de TNA si no te ejercen (${sg((best.noEj - ref) * 100, 1)} pp contra la referencia).` : ''}</p>`;
  h += `<div class="grid2"><div class="card"><h3>Lanzamiento cubierto (comprás la acción y vendés el call)</h3><table><thead><tr><th>base</th><th>prima neta</th><th>TNA si no te ejercen</th><th>TNA si te ejercen</th><th>cubre hasta</th><th>prob. de no ejercicio</th></tr></thead><tbody>` +
    rows.filter(r => r.K >= S * 0.85 && r.K <= S * 1.3).map(r => `<tr><td>${nf(r.K)}</td><td>${nf(r.p, 2)}</td><td class="${r.noEj > ref ? 'pos' : ''}">${pc(r.noEj)}</td><td class="${r.ej > ref ? 'pos' : r.ej < 0 ? 'neg' : ''}">${pc(r.ej)}</td><td>${sgp(r.prot)}</td><td>${pc(r.prob, 0)}</td></tr>`).join('') +
    `</tbody></table><div class="note">"Si no te ejercen" supone que la acción termina igual que hoy. "Cubre hasta" es cuánto puede caer la acción antes de perder.</div></div>`;
  h += `<div class="card"><h3>Lanzamiento de puts (cobrás por comprometerte a comprar más abajo)</h3><table><thead><tr><th>base</th><th>prima neta</th><th>TNA sobre la garantía</th><th>comprarías a</th><th>distancia</th><th>prob. de no ejercicio</th></tr></thead><tbody>` +
    putRows.map(r => `<tr><td>${nf(r.K)}</td><td>${nf(r.p, 2)}</td><td class="${r.tna > ref ? 'pos' : ''}">${pc(r.tna)}</td><td>${nf(r.compra)}</td><td>${sgp(r.dist)}</td><td>${pc(r.prob, 0)}</td></tr>`).join('') +
    `</tbody></table><div class="note">La garantía es la base menos la prima (lo que tendrías que poner si te ejercen).</div></div></div>`;
  const cc = ((ST.foto && ST.foto.cauc) || []).slice().sort((a, b) => a[0] - b[0]);
  if (cc.length) h += `<div class="card" style="margin-top:12px"><h3>Caución en pesos por plazo</h3>${chart({ h: 200, series: [{ pts: cc.map(c => [c[0], c[1]]), c: 'var(--amber)', dots: 1, tip: p => `${p[0]} días: ${nf(p[1], 2)}%` }, { pts: [[ch.days, ch.rTNA * 100]], c: 'var(--s2)', dots: 1, r: 5, tip: () => 'tasa de la cadena' }], xf: v => nf(v) + 'd', yf: v => nf(v, 0) + '%' })}${legend([['var(--amber)', 'caución'], ['var(--s2)', 'tasa implícita en la cadena de opciones']])}</div>`;
  $('view').innerHTML = h;
}

// ---------- armador ----------
const MULT = l => l.t === 'S' ? 1 : 100;
function legState(l) { // precio y griegas actuales de una pata
  const ch = chainOf(l.und, l.exp);
  if (l.t === 'S') { const sp = spotOf(l.und); return { ch, mid: sp ? sp.S : null, bid: sp ? sp.S : null, ask: sp ? sp.S : null, delta: 1, gamma: 0, vega: 0, theta: 0, iv: null }; }
  const o = optOf(ch, l.t, l.K); if (!o) return { ch, mid: null };
  return { ch, mid: o.mid, bid: o.bid, ask: o.ask, iv: o.sUsed, delta: o.delta, gamma: o.gamma, vega: o.vega, theta: o.theta, o };
}
function entryPx(l, st) { if (ST.pxMode === 'ejec') { if (l.q > 0 && st.ask > 0) return st.ask; if (l.q < 0 && st.bid > 0) return st.bid; } return st.mid; }
function addLeg(l) { if (ST.legs.length && ST.legs[0].und !== l.und) { ST.legs = []; flash('El armador es de un solo papel: empezó uno nuevo con ' + l.und); } const st = legState(l); ST.legs.push({ ...l, px: entryPx(l, st) }); LS.set('opc_legs', ST.legs); }
// valor de la posición si el papel vale X dentro de "dt" días (vencimiento de cada pata respetado)
function posValue(legs, X, dt) {
  let v = 0;
  for (const l of legs) {
    if (l.t === 'S') { v += l.q * X; continue; }
    const ch = chainOf(l.und, l.exp), days = ch ? ch.days : Math.max(daysTo(l.exp), 0), rem = days - dt;
    const mult = MULT(l);
    if (rem <= 0.01) { v += l.q * mult * Math.max(0, l.t === 'C' ? X - l.K : l.K - X); continue; }
    const T = rem / 365, r = ch ? Math.log(ch.F / ch.S) / ch.T : 0, F = X * Math.exp(r * T), o = optOf(ch, l.t, l.K);
    const s = (ch && ch.fitIV ? ch.fitIV(l.K * (ch.S / X)) : null) || (o && o.sUsed) || (ch && ch.atm) || 0.4; // la sonrisa se mueve con el papel (sticky delta)
    v += l.q * mult * b76(F, l.K, T, s, l.t === 'C');
  }
  return v;
}
function analyze(legs, comm) {
  if (!legs.length) return null;
  const und = legs[0].und, base = chainOf(legs[0].und, legs.filter(l => l.t !== 'S').map(l => l.exp).sort()[0] || legs[0].exp) || chainOf(und, expsOf(und)[0]);
  const sp = spotOf(und); if (!sp) return null; const S = sp.S;
  const k = comm / 100, cost = legs.reduce((s, l) => s + l.q * MULT(l) * (l.px || 0), 0), fees = legs.reduce((s, l) => s + Math.abs(l.q) * MULT(l) * (l.px || 0) * k, 0);
  const firstExp = legs.filter(l => l.t !== 'S').map(l => chainOf(l.und, l.exp)).filter(Boolean).map(c => c.days).sort((a, b) => a - b)[0] ?? 0;
  // costos de salida sobre lo que se cobra o paga al cerrar (el neto de la posición)
  const valAt = (X, dt) => posValue(legs, X, dt);
  const pnl = (X, dt, withExit = true) => { const v = valAt(X, dt); return v - cost - fees - (withExit ? Math.abs(v) * k : 0); };
  const lo = S * 0.7, hi = S * 1.35, N = 130, grid = []; for (let i = 0; i <= N; i++) grid.push(lo + (hi - lo) * i / N);
  const curves = { hoy: grid.map(X => [X, pnl(X, 0)]), mitad: grid.map(X => [X, pnl(X, firstExp / 2)]), venc: grid.map(X => [X, pnl(X, firstExp)]) };
  // máximos sobre un rango amplio y pendiente en los extremos
  const wide = []; for (let i = 0; i <= 400; i++) wide.push(S * (0.02 + 4.98 * i / 400));
  const wv = wide.map(X => pnl(X, firstExp));
  const slopeHi = valAt(wide[400], firstExp) - valAt(wide[399], firstExp);
  const maxG = slopeHi > 1 ? Infinity : Math.max(...wv), maxL = Math.min(...wv);
  const unbLoss = slopeHi < -1; // pierde sin límite si sube
  const be = []; for (let i = 1; i < wide.length; i++) if ((wv[i - 1] < 0) !== (wv[i] < 0)) be.push(wide[i - 1] + (wide[i] - wide[i - 1]) * (-wv[i - 1]) / (wv[i] - wv[i - 1]));
  // probabilidad de ganar al primer vencimiento (lognormal con la VI del dinero)
  let pp = null; if (base && base.atm) { const T = firstExp / 365, s = base.atm, Fw = S * Math.exp(Math.log(base.F / base.S) / base.T * T); let acc = 0, tot = 0;
    for (let z = -5; z <= 5; z += 0.02) { const w = npdf(z), X = Fw * Math.exp(s * Math.sqrt(T) * z - s * s * T / 2); tot += w; if (pnl(X, firstExp) > 0) acc += w; } pp = acc / tot; }
  // griegas en $ (delta en acciones equivalentes, gamma: cambio de delta por 1%)
  const G = { delta: 0, gamma: 0, vega: 0, theta: 0 };
  for (const l of legs) { const st = legState(l), m = l.q * MULT(l); if (l.t === 'S') { G.delta += l.q; continue; } if (!ok(st.delta)) continue;
    const ch = st.ch, adj = ch ? ch.F / ch.S : 1; G.delta += m * st.delta * adj; G.gamma += m * st.gamma * adj * adj * S * 0.01; G.vega += m * st.vega; G.theta += m * st.theta; }
  const now = posValue(legs, S, 0), mtm = now - cost;
  return { S, und, base, cost, fees, curves, maxG, maxL, unbLoss, be, pp, G, firstExp, now, mtm, pnl };
}
function legRow(l, i, editable) {
  const st = legState(l), m = MULT(l), cur = l.q > 0 ? (st.bid > 0 ? st.bid : st.mid) : (st.ask > 0 ? st.ask : st.mid), res = ok(cur) && ok(l.px) ? l.q * m * (st.mid - l.px) : null;
  const exps = expsOf(l.und);
  const tSel = `<select data-i="${i}" data-f="t">${[['C', 'call'], ['P', 'put'], ['S', 'acción']].map(([v, t]) => `<option value="${v}" ${l.t === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  const eSel = `<select data-i="${i}" data-f="exp" ${l.t === 'S' ? 'disabled' : ''}>${exps.map(e => `<option value="${e}" ${l.exp === e ? 'selected' : ''}>${e.split('-').reverse().join('/')}</option>`).join('')}</select>`;
  const ch = chainOf(l.und, l.exp), Ks = ch ? ch.Ks : [];
  const kSel = l.t === 'S' ? '<span class="dim">—</span>' : `<select data-i="${i}" data-f="K">${Ks.map(K => `<option value="${K}" ${K === l.K ? 'selected' : ''}>${nf(K)}</option>`).join('')}</select>`;
  if (!editable) return `<tr><td class="l">${l.q > 0 ? 'compra' : 'venta'} ${Math.abs(l.q)} ${l.t === 'S' ? 'acciones' : (l.t === 'C' ? 'call ' : 'put ') + nf(l.K)} ${l.t !== 'S' ? `<span class="dim">${l.exp.slice(5).split('-').reverse().join('/')}</span>` : ''}</td><td>${nf(l.px, 2)}</td><td>${nf(st.mid, 2)}</td><td>${nf(st.bid, 2)} / ${nf(st.ask, 2)}</td><td class="${cls(res)}">${sg(res)}</td><td class="${cls(res)}">${ok(res) && l.px ? sgp((st.mid - l.px) / l.px * Math.sign(l.q)) : '—'}</td><td>${pc(st.iv)}</td><td>${sg(ok(st.delta) ? l.q * m * st.delta : null)}</td><td>${sg(ok(st.theta) ? l.q * m * st.theta : null)}</td></tr>`;
  return `<tr><td>${tSel}</td><td>${eSel}</td><td>${kSel}</td><td><input type="number" step="1" data-i="${i}" data-f="q" value="${l.q}"></td><td><input type="number" step="0.01" data-i="${i}" data-f="px" value="${ok(l.px) ? +l.px.toFixed(3) : ''}"></td><td>${nf(st.bid, 2)} / ${nf(st.ask, 2)}</td><td>${pc(st.iv)}</td><td>${sg(ok(st.delta) ? l.q * m * st.delta : null)}</td><td>${sg(ok(st.theta) ? l.q * m * st.theta : null)}</td><td><button class="btn sm" data-del="${i}">✕</button></td></tr>`;
}
function analysisHTML(a, title) {
  if (!a) return '<div class="note">Sin datos para valuar.</div>';
  const c = a.curves, ys = [...c.venc, ...c.hoy].map(p => p[1]);
  const lim = Math.max(Math.abs(Math.min(...ys)), Math.abs(Math.max(...ys))) * 1.05;
  const maxGtxt = a.maxG === Infinity ? 'sin techo' : '$' + sg(a.maxG);
  const tiles = [
    [a.cost >= 0 ? 'Pagás' : 'Cobrás', '$' + nf(Math.abs(a.cost)), `más $${nf(a.fees)} de costos de entrada`],
    ['Ganás hasta', maxGtxt, a.firstExp ? `al vencimiento (${nf(a.firstExp)} días)` : ''],
    ['Perdés hasta', a.unbLoss ? 'sin límite si sube' : '$' + sg(a.maxL), 'peor caso al vencimiento, con costos de salida'],
    ['Empatás en', a.be.length ? a.be.map(b => nf(b)).join(' y ') : '—', a.be.length ? a.be.map(b => sgp(b / a.S - 1)).join(' / ') + ' contra hoy' : ''],
    ['Prob. de ganar', pc(a.pp, 0), 'al vencimiento, con la VI del dinero'],
    ['Delta', sg(a.G.delta) + ' acc.', `$${sg(a.G.delta * a.S / 100)} por cada 1% del papel`],
    ['Gamma (1%)', sg(a.G.gamma, 0) + ' acc.', 'cuánto cambia la delta si el papel se mueve 1%'],
    ['Vega / Theta', `$${sg(a.G.vega)} / $${sg(a.G.theta)}`, 'por punto de VI / por día'],
  ];
  let h = `<div class="tiles">${tiles.map(([k, v, s]) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`).join('')}</div>`;
  h += `<div class="grid2"><div class="card"><h3>${title || 'Resultado'} según el precio de ${esc(a.und)}</h3>${legend([['var(--amber)', 'al vencimiento'], ['var(--s2)', 'hoy'], ['var(--s7)', 'a mitad de camino']])}` +
    chart({ h: 280, series: [{ pts: c.mitad, c: 'var(--s7)', wd: 1.2, dash: '4 3' }, { pts: c.hoy, c: 'var(--s2)', wd: 1.5 }, { pts: c.venc, c: 'var(--amber)', wd: 2.2 }], zero: true, ymin: -lim, ymax: lim,
      vlines: [{ x: a.S, c: 'var(--val)', label: 'hoy ' + nf(a.S) }, ...a.be.filter(b => b > c.venc[0][0] && b < c.venc[c.venc.length - 1][0]).map(b => ({ x: b, c: 'var(--ink2)', label: 'empate', dash: '1 3' }))], yf: v => Math.abs(lim) >= 2e6 ? nf(v / 1e6, 1) + ' M' : nf(v / 1000) + ' mil' }) + '</div>';
  const steps = [-0.3, -0.2, -0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.2, 0.3];
  h += `<div class="card"><h3>Escenarios</h3><table><thead><tr><th>papel</th><th>precio</th><th>hoy</th><th>mitad</th><th>vencimiento</th></tr></thead><tbody>` +
    steps.map(s => { const X = a.S * (1 + s); return `<tr${s === 0 ? ' style="outline:1px solid var(--amber)"' : ''}><td>${sgp(s, 0)}</td><td>${nf(X)}</td>${[0, a.firstExp / 2, a.firstExp].map(dt => { const v = a.pnl(X, dt); return `<td class="${cls(v)}">${sg(v)}</td>`; }).join('')}</tr>`; }).join('') +
    `</tbody></table><div class="note">En pesos, con costos de entrada y de salida. "Hoy" y "mitad" valúan con la sonrisa actual.</div></div></div>`;
  return h;
}
const PRESETS = {
  'Bull spread': (ch, k) => [['C', k(0), 1], ['C', k(1), -1]],
  'Bear spread': (ch, k) => [['P', k(0), 1], ['P', k(-1), -1]],
  'Cono (straddle)': (ch, k) => [['C', k(0), 1], ['P', k(0), 1]],
  'Cuña (strangle)': (ch, k) => [['C', k(1), 1], ['P', k(-1), 1]],
  'Cuña lanzada': (ch, k) => [['C', k(1), -1], ['P', k(-1), -1]],
  'Mariposa': (ch, k, at) => { const c = k(0), w = k(0.5) - c; return [['C', at(c - w), 1], ['C', c, -2], ['C', at(c + w), 1]]; },
  'Cóndor': (ch, k, at) => { const p = k(-0.75), c = k(0.75), w = Math.max(k(1.5) - c, 1); return [['P', at(p - w), 1], ['P', p, -1], ['C', c, -1], ['C', at(c + w), 1]]; },
  'Ratio 1x2': (ch, k) => [['C', k(0), 1], ['C', k(1), -2]],
  'Backspread': (ch, k) => [['C', k(0), -1], ['C', k(1), 2]],
  'Lanzamiento cubierto': (ch, k) => [['S', null, 100], ['C', k(0.5), -1]],
  'Collar': (ch, k) => [['S', null, 100], ['P', k(-1), 1], ['C', k(1), -1]],
};
function rArmador(ch) {
  const a = analyze(ST.legs, ST.comm);
  let h = `<div class="bar"><span class="note">Armados rápidos sobre ${esc(ch.und)} ${ch.exp.split('-').reverse().join('/')}:</span>${Object.keys(PRESETS).map(p => `<button class="btn sm" data-pre="${esc(p)}">${esc(p)}</button>`).join('')}</div>`;
  h += `<div class="bar"><label>Precios de entrada <select id="pxMode"><option value="ejec" ${ST.pxMode === 'ejec' ? 'selected' : ''}>ejecutables (comprás a la venta, vendés a la compra)</option><option value="medio" ${ST.pxMode === 'medio' ? 'selected' : ''}>medios</option></select></label>
    <button class="btn" id="addC">+ call</button><button class="btn" id="addP">+ put</button><button class="btn" id="addS">+ acción</button><button class="btn" id="clr">Vaciar</button><button class="btn" id="neut">Neutralizar delta</button><button class="btn" id="save">Guardar en cartera</button></div>`;
  h += `<div class="card"><table class="legs"><thead><tr><th class="l">tipo</th><th class="l">vencimiento</th><th class="l">base</th><th>cantidad</th><th>precio</th><th>compra / venta</th><th>VI</th><th>Δ acc.</th><th>Θ $/día</th><th></th></tr></thead><tbody>` +
    (ST.legs.length ? ST.legs.map((l, i) => legRow(l, i, true)).join('') : '<tr><td class="l" colspan="10"><span class="note">Sin patas. Elegí un armado de arriba, agregá patas, o hacé clic en una prima en la pestaña Cadena. Cantidad en lotes de 100 para opciones (negativo = vendida) y en acciones para el papel.</span></td></tr>') +
    '</tbody></table></div>';
  h += ST.legs.length ? analysisHTML(a, 'Armado') : '';
  $('view').innerHTML = h;
  const v = $('view');
  v.querySelectorAll('[data-pre]').forEach(b => b.onclick = () => {
    const sd = ch.atm * Math.sqrt(ch.T), at = v => ch.Ks.reduce((x, K) => Math.abs(K - v) < Math.abs(x - v) ? K : x, ch.Ks[0]), k = n => at(ch.F * Math.exp(n * sd));
    ST.legs = []; for (const [t, K, q] of PRESETS[b.dataset.pre](ch, k, at)) addLeg({ und: ch.und, exp: ch.exp, t, K: K ?? 0, q }); LS.set('opc_legs', ST.legs); render();
  });
  v.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { ST.legs.splice(+b.dataset.del, 1); LS.set('opc_legs', ST.legs); render(); });
  v.querySelectorAll('.legs [data-f]').forEach(el => el.onchange = () => {
    const l = ST.legs[+el.dataset.i], f = el.dataset.f;
    if (f === 'q' || f === 'px' || f === 'K') l[f] = +el.value; else l[f] = el.value;
    if (f === 't' || f === 'exp' || f === 'K') { if (l.t !== 'S') { const c2 = chainOf(l.und, l.exp); if (c2 && !c2.byK.has(l.K)) l.K = c2.Ks.reduce((x, K) => Math.abs(K - c2.S) < Math.abs(x - c2.S) ? K : x, c2.Ks[0]); }
      if (f === 't' && l.t === 'S' && Math.abs(l.q) < 10) l.q = 100 * Math.sign(l.q || 1); l.px = entryPx(l, legState(l)); }
    LS.set('opc_legs', ST.legs); render();
  });
  $('pxMode').onchange = e => { ST.pxMode = e.target.value; LS.set('opc_pxmode', ST.pxMode); ST.legs.forEach(l => l.px = entryPx(l, legState(l))); LS.set('opc_legs', ST.legs); render(); };
  const near = () => ch.Ks.reduce((x, K) => Math.abs(K - ch.S) < Math.abs(x - ch.S) ? K : x, ch.Ks[0]);
  $('addC').onclick = () => { addLeg({ und: ch.und, exp: ch.exp, t: 'C', K: near(), q: 1 }); render(); };
  $('addP').onclick = () => { addLeg({ und: ch.und, exp: ch.exp, t: 'P', K: near(), q: 1 }); render(); };
  $('addS').onclick = () => { addLeg({ und: ch.und, exp: ch.exp, t: 'S', K: 0, q: 100 }); render(); };
  $('clr').onclick = () => { ST.legs = []; LS.set('opc_legs', ST.legs); render(); };
  $('neut').onclick = () => { if (!a) return; const n = -Math.round(a.G.delta); if (!n) return; addLeg({ und: ch.und, exp: ch.exp, t: 'S', K: 0, q: n }); flash(`${n > 0 ? 'Compra' : 'Venta'} de ${Math.abs(n)} acciones para neutralizar la delta`); render(); };
  $('save').onclick = () => { if (!ST.legs.length) return; const nombre = prompt('Nombre de la posición', `${ch.und} ${new Date().toLocaleDateString('es-AR')}`); if (!nombre) return;
    const cart = leerCartera(); cart.push({ id: Date.now(), nombre, fecha: new Date().toISOString().slice(0, 10), legs: ST.legs.map(l => ({ ...l })) }); LS.set('opc_cartera', cart); flash('Guardada en Cartera'); };
}

// ---------- cartera ----------
function seedCartera() { // tu posición de febrero, con los precios de los boletos (27/11, 09/12 y 21/12)
  const L = (t, K, q, px, venta) => ({ und: 'GGAL', exp: '2027-02-19', t, K, q, px, ...(venta ? { venta } : {}) });
  return [{ id: 2, nombre: 'GGAL febrero (boletos hasta el 21/12)', fecha: '2026-12-21',
    legs: [L('C', 6200, 34, 257.999), L('P', 4800, 50, 60), L('P', 4800, 20, 210)],
    cerradas: [L('C', 4800, 10, 585, 1043.078), L('C', 5400, 30, 276, 610.827)] }];
}
// la posición original (id 1) se reemplaza por la que quedó después de las operaciones del 21/12
function leerCartera() {
  let cart = LS.get('opc_cartera', null);
  if (!cart) { cart = seedCartera(); LS.set('opc_cartera', cart); }
  const i = cart.findIndex(p => p.id === 1 && p.legs.some(l => l.und === 'GGAL' && l.t === 'C' && l.K === 5400 && l.q === 30));
  if (i >= 0) { cart[i] = seedCartera()[0]; LS.set('opc_cartera', cart); }
  return cart;
}
// resultado de las patas ya vendidas, con costos de entrada y de salida
const realizado = p => (p.cerradas || []).reduce((s, l) => s + l.q * MULT(l) * (l.venta - l.px) - Math.abs(l.q) * MULT(l) * (l.venta + l.px) * ST.comm / 100, 0);
function rCartera() {
  const cart = leerCartera();
  let h = `<div class="bar"><span class="note">Las posiciones se guardan en este navegador.</span><button class="btn" id="exp">Exportar</button><button class="btn" id="imp">Importar</button></div>`;
  if (!cart.length) h += '<div class="note">Ninguna posición. Armá una en el Armador y tocá "Guardar en cartera".</div>';
  cart.forEach((p, i) => {
    const a = analyze(p.legs, ST.comm), exitBid = p.legs.reduce((s, l) => { const st = legState(l); const x = l.q > 0 ? (st.bid > 0 ? st.bid : st.mid) : (st.ask > 0 ? st.ask : st.mid); return s + l.q * MULT(l) * (x || 0); }, 0);
    const cost = p.legs.reduce((s, l) => s + l.q * MULT(l) * l.px, 0), fees = p.legs.reduce((s, l) => s + Math.abs(l.q) * MULT(l) * l.px * ST.comm / 100, 0);
    const valMid = p.legs.reduce((s, l) => { const st = legState(l); return ok(s) && ok(st.mid) ? s + l.q * MULT(l) * st.mid : null; }, 0), resMid = ok(valMid) ? valMid - cost - fees : null, resEx = exitBid - cost - fees - Math.abs(exitBid) * ST.comm / 100;
    const real = realizado(p), hayReal = (p.cerradas || []).length > 0, tot = ok(resMid) ? resMid + real : null;
    h += `<h2>${esc(p.nombre)}</h2><div class="tiles">` + [
      ['Pusiste', '$' + nf(cost + fees), `${nf(cost)} + ${nf(fees)} de costos`],
      ['Vale hoy (medio)', '$' + nf(valMid), ''],
      ['Resultado (medio)', `<span class="${cls(resMid)}">$${sg(resMid)}</span>`, `<span class="${cls(resMid)}">${sgp(resMid / (cost + fees))}</span>`],
      ['Si cerrás ya', `<span class="${cls(resEx)}">$${sg(resEx)}</span>`, 'vendiendo a la compra y recomprando a la venta, con costos'],
      ...(hayReal ? [['Ya cobrado', `<span class="${cls(real)}">$${sg(real)}</span>`, 'patas vendidas, con costos'], ['Total', `<span class="${cls(tot)}">$${sg(tot)}</span>`, 'lo cobrado más lo abierto (medio)']] : []),
    ].map(([k, v, s]) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`).join('') + '</div>';
    h += `<div class="card"><table><thead><tr><th class="l">pata</th><th>entrada</th><th>medio hoy</th><th>compra / venta</th><th>resultado $</th><th>%</th><th>VI</th><th>Δ acc.</th><th>Θ $/día</th></tr></thead><tbody>${p.legs.map((l, j) => legRow(l, j, false)).join('')}</tbody></table>
      <div class="bar"><button class="btn sm" data-open="${i}">Abrir en el armador</button><button class="btn sm" data-ren="${i}">Renombrar</button><button class="btn sm" data-rm="${i}">Borrar</button></div></div>`;
    if (hayReal) h += `<div class="card"><table><thead><tr><th class="l">pata cerrada</th><th>cantidad</th><th>compra</th><th>venta</th><th>resultado $ (sin costos)</th><th>%</th></tr></thead><tbody>${p.cerradas.map(l => { const r = l.q * MULT(l) * (l.venta - l.px); return `<tr><td class="l">${esc(l.und)} ${l.t}${nf(l.K)}</td><td>${nf(l.q)}</td><td>${nf(l.px, 1)}</td><td>${nf(l.venta, 1)}</td><td class="${cls(r)}">${sg(r)}</td><td class="${cls(r)}">${sgp(l.venta / l.px - 1)}</td></tr>`; }).join('')}</tbody></table></div>`;
    h += analysisHTML(a, 'Resultado sobre lo que pusiste');
  });
  $('view').innerHTML = h;
  const v = $('view');
  v.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { ST.legs = cart[+b.dataset.open].legs.map(l => ({ ...l })); LS.set('opc_legs', ST.legs); setTab('armador'); });
  v.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { if (!confirm('¿Borrar esta posición?')) return; cart.splice(+b.dataset.rm, 1); LS.set('opc_cartera', cart); render(); });
  v.querySelectorAll('[data-ren]').forEach(b => b.onclick = () => { const n = prompt('Nombre', cart[+b.dataset.ren].nombre); if (n) { cart[+b.dataset.ren].nombre = n; LS.set('opc_cartera', cart); render(); } });
  $('exp').onclick = () => { const bl = new Blob([JSON.stringify(cart, null, 1)], { type: 'application/json' }), u = URL.createObjectURL(bl), aa = document.createElement('a'); aa.href = u; aa.download = 'cartera_opciones.json'; aa.click(); URL.revokeObjectURL(u); };
  $('imp').onclick = () => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json'; inp.onchange = async () => { try { const d = JSON.parse(await inp.files[0].text()); if (Array.isArray(d)) { LS.set('opc_cartera', d); render(); } } catch { alert('Archivo inválido'); } }; inp.click(); };
}

// ---------- navegación ----------
// ---------- pestaña: mesa (precio + lo que descuentan las opciones) ----------
const RANGOS = [['1m', 22], ['3m', 66], ['6m', 130], ['1a', 252]];
// probabilidad de terminar debajo de K al vencimiento, implícita en la sonrisa (derivada de los calls respecto de la base)
function rnCDF(ch, K) {
  const h = ch.F * 0.003, C = k => b76(ch.F, k, ch.T, ch.fitIV(k) || ch.atm, true);
  return Math.min(1, Math.max(0, 1 + (C(K + h) - C(K - h)) / (2 * h)));
}
function rnQuant(ch, p) { let lo = ch.F * 0.15, hi = ch.F * 5; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (rnCDF(ch, m) < p) lo = m; else hi = m; } return (lo + hi) / 2; }
// bases con más volumen acumulado (fotos guardadas + hoy) a cada lado del precio: aproximan las paredes de interés abierto
function walls(ch) {
  const acc = new Map(), add = (K, t, v) => { const o = acc.get(K) || { C: 0, P: 0 }; o[t] += v || 0; acc.set(K, o); };
  const sc = K => { let k = K; while (k > ch.S * 4) k /= 10; return k; }, hoy = ST.foto.fecha.slice(0, 10);
  let dias = 1;
  for (const h of ST.hist[ch.und] || []) { if (h.fecha.slice(0, 10) === hoy) continue; let any = false; for (const r of h.filas) if (r[4] === ch.exp) { add(sc(r[3]), r[2], r[8]); any = true; } if (any) dias++; }
  for (const o of ch.all) add(o.K, o.call ? 'C' : 'P', o.vol);
  let cw = null, pw = null;
  for (const [K, o] of acc) { if (K >= ch.S && o.C > 0 && (!cw || o.C > cw.v)) cw = { K, v: o.C }; if (K <= ch.S && o.P > 0 && (!pw || o.P > pw.v)) pw = { K, v: o.P }; }
  return { cw, pw, dias };
}
// pivots clásicos con el máximo, mínimo y cierre del último período completo (rueda, semana o mes)
const PIVOTS = [['no', 'no'], ['d', 'día'], ['s', 'semana'], ['m', 'mes']];
function pivots(y, per) {
  if (!y || !y.c.length || per === 'no') return null;
  const key = d => { if (per === 'd') return ymd(d); if (per === 'm') return Math.floor(ymd(d) / 100); const l = new Date(d); l.setDate(l.getDate() - (l.getDay() + 6) % 7); return ymd(l); };
  // próxima rueda (después de las 18 cuenta la de mañana): el período al que pertenece es el que está en curso
  const s = new Date(); if (s.getHours() >= 18) s.setDate(s.getDate() + 1); while (s.getDay() % 6 === 0) s.setDate(s.getDate() + 1);
  const cur = key(s), ks = y.t.map(t => key(new Date(t * 1000))); let b = y.c.length - 1; while (b >= 0 && ks[b] >= cur) b--;
  if (b < 0) return null;
  let a = b; while (a > 0 && ks[a - 1] === ks[b]) a--;
  const H = Math.max(...y.h.slice(a, b + 1)), L = Math.min(...y.l.slice(a, b + 1)), C = y.c[b], P = (H + L + C) / 3;
  return { desde: y.t[a], hasta: y.t[b], H, L, C, niv: [['R3', H + 2 * (P - L)], ['R2', P + H - L], ['R1', 2 * P - L], ['P', P], ['S1', 2 * P - H], ['S2', P - H + L], ['S3', L - 2 * (H - P)]] };
}
function rMesa(ch) {
  const y = ST.yh[ch.und];
  if (!y || y.c.length < 60) { $('view').innerHTML = '<div class="msg">Sin historia de precios de Yahoo para este papel.</div>'; return; }
  const rng = RANGOS.find(r => r[0] === ST.mesaR) || RANGOS[2], n = y.c.length, i0 = Math.max(0, n - rng[1]);
  const sma = k => y.c.map((_, i) => i >= k - 1 ? y.c.slice(i - k + 1, i + 1).reduce((s, x) => s + x, 0) / k : null);
  const m20 = sma(20), m50 = sma(50), rv = realized(y), hs = histIV(ch.und), W = walls(ch);
  // lo que descuenta el mercado al vencimiento (con la sonrisa): cuantiles y probabilidades
  const Q = { q025: rnQuant(ch, 0.025), q16: rnQuant(ch, 0.1587), q50: rnQuant(ch, 0.5), q84: rnQuant(ch, 0.8413), q975: rnQuant(ch, 0.975) };
  const pUp = 1 - rnCDF(ch, ch.S * 1.1), pDn = rnCDF(ch, ch.S * 0.9);
  // geometría
  const VW = 1000, PL = 6, PR = 124, top = 26, hP = 400, hV = 70, gap = 8, hR = 110, axis = 22;
  const yV0 = top + hP + gap, yR0 = yV0 + hV + gap, VH = yR0 + hR + axis;
  const tNow = Math.min(y.t[n - 1] + 43200, fechaFoto().getTime() / 1000), tExp = new Date(ch.exp + 'T17:00:00').getTime() / 1000;
  const t0 = y.t[i0], tEnd = tExp + (tExp - t0) * 0.16, X = t => PL + (t - t0) / (tEnd - t0) * (VW - PL - PR);
  const lows = y.l.slice(i0), highs = y.h.slice(i0);
  let pMin = Math.min(...lows, Q.q025, ch.S * 0.85), pMax = Math.max(...highs, Q.q975, ch.S * 1.15); const pp = (pMax - pMin) * 0.04; pMin -= pp; pMax += pp;
  const Y = p => top + hP - (p - pMin) / (pMax - pMin) * hP;
  const vMax = Math.max(...y.v.slice(i0), 1), YV = v => yV0 + hV - v / vMax * hV;
  const rr = rv ? rv.roll.filter(o => o.t >= t0) : [], ivp = hs.filter(x => x.t >= t0).map(x => [x.t, x.iv]); ivp.push([tNow, ch.atm]);
  const rAll = rr.map(o => o.v).concat(ivp.map(p => p[1])).filter(ok), rMin = Math.min(...rAll) * 0.9, rMax = Math.max(...rAll) * 1.08;
  const YR = v => yR0 + hR - (v - rMin) / (rMax - rMin || 1) * hR;
  const dayW = (X(t0 + 864e2) - X(t0)), cw = Math.max(1.5, Math.min(9, dayW * 0.62));
  let s = `<svg viewBox="0 0 ${VW} ${VH}" id="mesaSvg" style="cursor:crosshair"><style>#mesaSvg text{font-size:13px}</style>`;
  // grilla de precios
  const tick = (a, b, k) => { const raw = (b - a) / k, mag = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 2.5, 5, 10].map(m => m * mag).find(x => x >= raw); const o = []; for (let v = Math.ceil(a / st) * st; v <= b; v += st) o.push(v); return o; };
  for (const v of tick(pMin, pMax, 6)) s += `<line x1="${PL}" x2="${VW - PR}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--grid)"/><text x="${VW - PR + 6}" y="${Y(v) + 4}">${nf(v)}</text>`;
  // meses
  const d0 = new Date(t0 * 1000); for (let d = new Date(d0.getFullYear(), d0.getMonth() + 1, 1); d.getTime() / 1000 < tEnd; d.setMonth(d.getMonth() + 1)) { const x = X(d.getTime() / 1000); s += `<line x1="${x}" x2="${x}" y1="${top}" y2="${yR0 + hR}" stroke="var(--grid)" stroke-dasharray="2 4"/><text x="${x}" y="${VH - 4}" text-anchor="middle"${d.getMonth() === 0 ? ' style="fill:var(--val);font-weight:700"' : ''}>${d.getMonth() === 0 ? d.getFullYear() : d.toLocaleDateString('es-AR', { month: 'short' })}</text>`; }
  // cono: desde hoy hasta el vencimiento, abriéndose con la raíz del tiempo hasta los cuantiles de la sonrisa
  const cone = (qa, qb) => { const up = [], dn = []; for (let i = 0; i <= 40; i++) { const t = tNow + (tExp - tNow) * i / 40, f = Math.sqrt(i / 40); up.push([X(t), Y(ch.S * Math.exp(f * Math.log(qb / ch.S)))]); dn.push([X(t), Y(ch.S * Math.exp(f * Math.log(qa / ch.S)))]); } return 'M' + up.map(p => p.join(' ')).join('L') + 'L' + dn.reverse().map(p => p.join(' ')).join('L') + 'Z'; };
  s += `<path d="${cone(Q.q025, Q.q975)}" fill="rgba(255,179,64,.07)" stroke="var(--ink2)" stroke-dasharray="3 3" stroke-width="1"/>`;
  s += `<path d="${cone(Q.q16, Q.q84)}" fill="rgba(255,179,64,.13)" stroke="none"/>`;
  // densidad al vencimiento, de costado
  const xE = X(tExp), dW = VW - PR - xE - 6, dens = [];
  for (let i = 0; i <= 120; i++) { const K = pMin + (pMax - pMin) * i / 120, h = (pMax - pMin) / 240; dens.push([K, Math.max(0, (rnCDF(ch, K + h) - rnCDF(ch, K - h)) / (2 * h))]); }
  const dMax = Math.max(...dens.map(d => d[1])) || 1;
  s += `<path d="M${xE} ${Y(pMin)}${dens.map(([K, d]) => `L${(xE + d / dMax * dW).toFixed(1)} ${Y(K).toFixed(1)}`).join('')}L${xE} ${Y(pMax)}Z" fill="rgba(168,168,168,.16)" stroke="var(--ink2)" stroke-width="1"/>`;
  s += `<rect x="${xE}" y="${Y(Q.q84)}" width="${dW}" height="${Y(Q.q16) - Y(Q.q84)}" fill="rgba(168,168,168,.10)"/>`;
  // vencimientos
  for (const e of expsOf(ch.und)) { const t = new Date(e + 'T17:00:00').getTime() / 1000; if (t < t0 || t > tEnd) continue; const x = X(t), sel = e === ch.exp;
    s += `<line x1="${x}" x2="${x}" y1="${top}" y2="${yV0 + hV}" stroke="${sel ? 'var(--val)' : 'var(--axis)'}" stroke-dasharray="${sel ? '4 3' : '2 4'}"/><circle cx="${x}" cy="${yV0 + hV - 8}" r="8" fill="#000" stroke="var(--ink2)"/><text x="${x}" y="${yV0 + hV - 4}" text-anchor="middle" style="fill:var(--val)">V</text>`; }
  // volumen y velas
  for (let i = i0; i < n; i++) { const x = X(y.t[i]), up = y.c[i] >= (i ? y.c[i - 1] : y.o[i]);
    s += `<rect x="${x - cw / 2}" y="${YV(y.v[i])}" width="${cw}" height="${yV0 + hV - YV(y.v[i])}" fill="${up ? 'rgba(0,210,106,.35)' : 'rgba(255,59,59,.35)'}"/>`;
    const bull = y.c[i] >= y.o[i], col = bull ? 'var(--up)' : 'var(--down)';
    s += `<line x1="${x}" x2="${x}" y1="${Y(y.h[i])}" y2="${Y(y.l[i])}" stroke="${col}"/><rect x="${x - cw / 2}" y="${Y(Math.max(y.o[i], y.c[i]))}" width="${cw}" height="${Math.max(1, Math.abs(Y(y.o[i]) - Y(y.c[i])))}" fill="${col}"/>`; }
  s += `<path d="${m20.map((v, i) => [i, v]).filter(([i, v]) => i >= i0 && v).map(([i, v], j) => (j ? 'L' : 'M') + X(y.t[i]).toFixed(1) + ' ' + Y(v).toFixed(1)).join('')}" fill="none" stroke="#c9a227" stroke-width="1.5"/>`;
  // pivots: de hoy al vencimiento, con el nombre sobre la línea
  const PV = pivots(y, ST.mesaP);
  if (PV) { let ly = -1e9; for (const [k, p] of PV.niv) { if (p < pMin || p > pMax) continue; const col = k === 'P' ? 'var(--val)' : k[0] === 'R' ? 'var(--down)' : 'var(--up)', ty = Math.max(Y(p) - 3, ly + 12); ly = ty;
    s += `<line x1="${X(tNow)}" x2="${xE}" y1="${Y(p)}" y2="${Y(p)}" stroke="${col}" stroke-opacity=".75"/><text x="${xE - 6}" y="${ty}" text-anchor="end" style="fill:${col};font-size:11px">${k} ${nf(p)}</text>`; } }
  // líneas horizontales: precio, paredes aproximadas
  const lab = (p, txt, val, bg, fg = '#000') => `<rect x="${VW - PR + 2}" y="${Y(p) - 9}" width="${PR - 4}" height="17" fill="${bg}"/><text x="${VW - PR + 6}" y="${Y(p) + 4}" style="fill:${fg};font-weight:700">${txt} ${val}</text>`;
  const hl = (p, c, dash) => `<line x1="${PL}" x2="${VW - PR}" y1="${Y(p)}" y2="${Y(p)}" stroke="${c}" stroke-dasharray="${dash}"/>`;
  const labs = [];
  if (W.cw) { s += hl(W.cw.K, 'var(--amber)', '2 3'); labs.push([W.cw.K, 'calls', nf(W.cw.K), 'var(--amber)']); }
  if (W.pw) { s += hl(W.pw.K, 'var(--s7)', '6 3'); labs.push([W.pw.K, 'puts', nf(W.pw.K), 'var(--s7)']); }
  s += hl(ch.S, 'var(--val)', '1 2');
  labs.push([ch.S, '', nf(ch.S, 1), 'var(--val)'], [Q.q975, '95%', nf(Q.q975), '#333', 'var(--val)'], [Q.q84, '+1σ', nf(Q.q84), '#222', 'var(--val)'], [Q.q16, '−1σ', nf(Q.q16), '#222', 'var(--val)'], [Q.q025, '95%', nf(Q.q025), '#333', 'var(--val)']);
  // que las etiquetas no se pisen
  labs.sort((a, b) => Y(a[0]) - Y(b[0])); let last = -1e9; for (const l of labs) { let yy = Math.max(Y(l[0]), last + 18); last = yy; const p = pMin + (top + hP - yy) / hP * (pMax - pMin); s += lab(p, l[1], l[2], l[3], l[4]); }
  // texto de lo que descuenta el mercado
  s += `<text x="${xE - 8}" y="${top + 12}" text-anchor="end" style="fill:var(--val)">lo que descuentan las primas al ${ch.exp.slice(8)}/${ch.exp.slice(5, 7)}</text><text x="${xE - 8}" y="${top + 28}" text-anchor="end">95%: ${nf(Q.q025)} a ${nf(Q.q975)}</text><text x="${xE - 8}" y="${top + 44}" text-anchor="end">sube 10% o más: ${pc(pUp, 0)}</text><text x="${xE - 8}" y="${top + 60}" text-anchor="end">baja 10% o más: ${pc(pDn, 0)}</text>`;
  // panel de volatilidad
  s += `<line x1="${PL}" x2="${VW - PR}" y1="${yR0}" y2="${yR0}" stroke="var(--border)"/>`;
  if (rr.length) s += `<path d="${rr.map((o, j) => (j ? 'L' : 'M') + X(o.t).toFixed(1) + ' ' + YR(o.v).toFixed(1)).join('')}" fill="none" stroke="var(--val)" stroke-width="1.3"/>`;
  s += `<line x1="${PL}" x2="${VW - PR}" y1="${YR(ch.atm)}" y2="${YR(ch.atm)}" stroke="var(--s2)" stroke-dasharray="3 3"/>` + ivp.map(p => `<circle cx="${X(p[0])}" cy="${YR(p[1])}" r="3" fill="var(--s2)"/>`).join('');
  s += `<text x="${PL + 4}" y="${yR0 + 13}" style="fill:var(--val)">Volatilidad realizada 20 ${rv ? pc(rv.rv20) : '—'}</text><text x="${PL + 220}" y="${yR0 + 13}" style="fill:var(--s2)">implícita ${pc(ch.atm)}</text>`;
  if (rv) s += `<rect x="${VW - PR + 2}" y="${YR(rv.rv20) - 9}" width="${PR - 4}" height="17" fill="#222"/><text x="${VW - PR + 6}" y="${YR(rv.rv20) + 4}" style="fill:var(--val);font-weight:700">RV ${pc(rv.rv20)}</text>`;
  s += `<rect x="${VW - PR + 2}" y="${YR(ch.atm) - 9 + (rv && Math.abs(YR(rv.rv20) - YR(ch.atm)) < 18 ? 18 : 0)}" width="${PR - 4}" height="17" fill="var(--s2)"/><text x="${VW - PR + 6}" y="${YR(ch.atm) + 4 + (rv && Math.abs(YR(rv.rv20) - YR(ch.atm)) < 18 ? 18 : 0)}" style="fill:#000;font-weight:700">VI ${pc(ch.atm)}</text>`;
  s += `<line id="mx" x1="0" x2="0" y1="${top}" y2="${yR0 + hR}" stroke="var(--amber)" stroke-width="1" style="display:none"/><rect id="mov" x="${PL}" y="${top}" width="${VW - PL - PR}" height="${yR0 + hR - top}" fill="transparent"/></svg>`;
  // encabezado en palabras
  const last1 = y.c[n - 1], prev1 = y.c[n - 2], v30 = y.v.slice(n - 31, n - 1).reduce((a, b) => a + b, 0) / 30;
  const dt = new Date(y.t[n - 1] * 1000).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
  const lead = `${esc(ch.und)} ${last1 >= prev1 ? 'subió' : 'bajó'} ${pc(Math.abs(last1 / prev1 - 1), 1)} el ${dt}, ${pc(Math.abs(last1 / m50[n - 1] - 1), 0)} ${last1 >= m50[n - 1] ? 'arriba' : 'abajo'} de su media de 50. Volumen ${nf(y.v[n - 1] / 1e6, 1)} M, ${nf(y.v[n - 1] / v30, 1)}× su media de 30 ruedas. Las opciones pagan ${pc(ch.atm)}${rv ? `, ${sg((ch.atm - rv.rv20) * 100, 1)} pp contra la realizada: ${ch.atm < rv.rv20 * 0.9 ? 'cobran barato' : ch.atm > rv.rv20 * 1.15 ? 'cobran caro' : 'en línea'}` : ''}.`;
  // cadena compacta centrada en el precio
  const kAt = ch.Ks.findIndex(K => K >= ch.S), ks = ch.Ks.slice(Math.max(0, kAt - 6), kAt + 6);
  const cell = (o, t, K, v) => `<td class="opt ${t === 'C' ? 'pos' : 'neg'}" data-t="${t}" data-k="${K}">${o && v > 0 ? nf(v, v < 100 ? 2 : 1) : '<span class="dim">—</span>'}</td>`;
  let side = `<div class="card"><table id="chain" class="mini"><thead><tr><th>compra</th><th>venta</th><th style="text-align:center">base</th><th>compra</th><th>venta</th></tr><tr><th colspan="2" style="text-align:center">calls</th><th></th><th colspan="2" style="text-align:center">puts</th></tr></thead><tbody>`;
  ks.slice().reverse().forEach((K) => { const g = ch.byK.get(K);
    if (K < ch.S && !side.includes('spotrow')) side += `<tr class="spotrow"><td colspan="5" style="text-align:center;border-top:1px solid var(--s2);border-bottom:1px solid var(--s2);color:var(--val);font-weight:700">${nf(ch.S, 1)}</td></tr>`;
    side += `<tr>${cell(g.c, 'C', K, g.c && g.c.bid)}${cell(g.c, 'C', K, g.c && g.c.ask)}<td class="k">${nf(K)}</td>${cell(g.p, 'P', K, g.p && g.p.bid)}${cell(g.p, 'P', K, g.p && g.p.ask)}</tr>`; });
  side += '</tbody></table><div class="note">Clic: suma al armador comprada (Mayúscula: vendida).</div></div>';
  const ivs = hs.filter(x => x.t >= Date.now() / 1000 - 182 * 864e2).map(x => x.iv).concat([ch.atm]);
  const r6 = rv ? rv.roll.filter(o => o.t >= Date.now() / 1000 - 182 * 864e2).map(o => o.v) : [];
  const useIV = ivs.length >= 10, mm = useIV ? ivs : r6;
  side += `<div class="card" style="margin-top:8px"><h3>Volatilidad</h3><table class="kv"><tbody>
    <tr><td class="l">${ch.exp.split('-').reverse().join('/')} · ${nf(ch.days)} d</td><td><b>${pc(ch.atm)}</b></td></tr>
    <tr><td class="l">Sobreprecio contra la realizada</td><td class="${cls(rv ? ch.atm - rv.rv20 : null)}">${rv ? sg((ch.atm - rv.rv20) * 100, 1) + ' pp' : '—'}</td></tr>
    <tr><td class="l">Realizada 20 ruedas</td><td>${rv ? pc(rv.rv20) : '—'}</td></tr>
    <tr><td class="l">Mín. 6 m ${useIV ? '' : '(realizada)'}</td><td>${mm.length ? pc(Math.min(...mm)) : '—'}</td></tr>
    <tr><td class="l">Máx. 6 m ${useIV ? '' : '(realizada)'}</td><td>${mm.length ? pc(Math.max(...mm)) : '—'}</td></tr></tbody></table>`;
  const term = expsOf(ch.und).map(e => chainOf(ch.und, e)).filter(c => c && c.atm);
  side += `<table style="margin-top:8px"><thead><tr><th class="l">vence</th><th>VI</th><th>sesgo</th><th>alas</th><th>lotes</th></tr></thead><tbody>` + term.map(c => {
    const sd = c.atm * Math.sqrt(c.T), wing = c.fit ? ((c.fitIV(c.F * Math.exp(-2 * sd)) || c.atm) + (c.fitIV(c.F * Math.exp(2 * sd)) || c.atm)) / 2 - c.atm : null;
    return `<tr><td class="l">${c.exp.slice(8)}/${c.exp.slice(5, 7)}</td><td>${pc(c.atm)}</td><td>${c.skew != null ? sg(c.skew * 100, 1) : '—'}</td><td>${wing != null ? sg(wing * 100, 1) : '—'}</td><td>${nf(c.all.reduce((a, o) => a + o.vol, 0))}</td></tr>`; }).join('') +
    `</tbody></table><div class="note">Sesgo: put 25Δ menos call 25Δ. Alas: VI a ±2σ contra la del dinero, en puntos.</div></div>`;
  if (PV) {
    const ya = ST.adr[ch.und], PA = pivots(ya, ST.mesaP), f = t => new Date(t * 1000).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
    const loc = ST.foto.vivo ? ch.S : y.c[n - 1], pa = ya ? ya.c[ya.c.length - 1] : null, dist = (p, s0) => `<span class="dim">${sgp(p / s0 - 1)}</span>`;
    const ref = PA ? `<tr><td class="l"><b>ahora</b></td><td><b>${nf(loc, 1)}</b></td><td></td><td><b>${nf(pa, 2)}</b></td><td></td></tr>` : `<tr><td class="l"><b>ahora</b></td><td><b>${nf(loc, 1)}</b></td><td></td></tr>`;
    side += `<div class="card" style="margin-top:8px"><h3>Pivots · ${{ d: 'rueda', s: 'semana', m: 'mes' }[ST.mesaP]} ${f(PV.desde)}${ST.mesaP === 'd' ? '' : ' al ' + f(PV.hasta)}</h3><table><thead><tr><th class="l">nivel</th><th>local $</th><th></th>${PA ? `<th>ADR US$</th><th></th>` : ''}</tr></thead><tbody>${ref}` +
      PV.niv.map(([k, p], i) => `<tr><td class="l ${k === 'P' ? '' : k[0] === 'R' ? 'neg' : 'pos'}">${k}</td><td>${nf(p)}</td><td>${dist(p, loc)}</td>${PA ? `<td>${nf(PA.niv[i][1], 2)}</td><td>${dist(PA.niv[i][1], pa)}</td>` : ''}</tr>`).join('') +
      `</tbody></table><div class="note">Pivot clásico: P = (máximo + mínimo + cierre) / 3 del último período completo. R: resistencias; S: soportes. Precios de Yahoo.</div></div>`;
  }
  const wTxt = W.cw || W.pw ? `Líneas de calls y puts: la base con más volumen acumulado a cada lado del precio en ${W.dias} rueda${W.dias === 1 ? '' : 's'} guardada${W.dias === 1 ? '' : 's'}${W.cw ? ` (calls ${nf(W.cw.K)}: ${nf(W.cw.v)} lotes` : ''}${W.pw ? `${W.cw ? '; ' : ' ('}puts ${nf(W.pw.K)}: ${nf(W.pw.v)} lotes` : ''}). Aproximan las paredes de interés abierto, que BYMA gratis no publica.` : '';
  const stale = !ST.foto.vivo && ymd(fechaFoto()) < ymd(new Date(y.t[n - 1] * 1000)) ? ` <span class="old">Las primas son de la foto del ${ST.foto.fecha.slice(8, 10)}/${ST.foto.fecha.slice(5, 7)}: el cono arranca ahí, con el precio de ese día (${nf(ch.S)}).</span>` : '';
  $('view').innerHTML = `<p class="lead">${lead}${stale}</p>
    <div class="bar"><div class="seg" id="mesaR">${RANGOS.map(([k]) => `<button aria-pressed="${k === rng[0]}" data-r="${k}">${k}</button>`).join('')}</div> <span class="note">pivots</span> <div class="seg" id="mesaP">${PIVOTS.map(([k, t]) => `<button aria-pressed="${k === ST.mesaP}" data-p="${k}">${t}</button>`).join('')}</div>
    ${legend([['var(--up)', 'velas'], ['#c9a227', 'media de 20'], ['rgba(255,179,64,.5)', 'cono: ±1σ y 95% de lo que descuentan las primas'], ['var(--s2)', 'implícita del dinero']])}</div>
    <div class="mesaGrid"><div class="card" style="padding:6px">${s}</div><div>${side}</div></div>
    <div class="note" style="margin-top:6px">El cono se abre con la raíz del tiempo hasta los cuantiles del vencimiento, que salen de la sonrisa (no supone una curva normal: incluye el sesgo de cada lado). La forma gris de la derecha es la distribución que descuentan las primas para el ${ch.exp.split('-').reverse().join('/')}. ${wTxt}</div>`;
  $('mesaR').querySelectorAll('button').forEach(b => b.onclick = () => { ST.mesaR = b.dataset.r; LS.set('opc_mesaR', ST.mesaR); render(); });
  $('mesaP').querySelectorAll('button').forEach(b => b.onclick = () => { ST.mesaP = b.dataset.p; LS.set('opc_mesaP', ST.mesaP); render(); });
  $('chain').addEventListener('click', e => { const td = e.target.closest('td.opt'); if (!td) return; addLeg({ und: ch.und, exp: ch.exp, t: td.dataset.t, K: +td.dataset.k, q: e.shiftKey ? -1 : 1 }); flash(`${e.shiftKey ? 'Vendida' : 'Comprada'} ${td.dataset.t === 'C' ? 'call' : 'put'} ${td.dataset.k} al armador`); });
  // lectura al pasar el mouse
  const svg = $('mesaSvg'), tip = $('tip'), mx = $('mx');
  svg.querySelector('#mov').addEventListener('mousemove', e => {
    const r = svg.getBoundingClientRect(), vx = (e.clientX - r.left) / r.width * VW, t = t0 + (vx - PL) / (VW - PL - PR) * (tEnd - t0);
    let html;
    if (t <= y.t[n - 1] + 43200) {
      let i = i0; for (let k = i0; k < n; k++) if (Math.abs(y.t[k] - t) < Math.abs(y.t[i] - t)) i = k;
      const rvI = rv ? rv.roll.find(o => o.t === y.t[i]) : null;
      html = `<b>${new Date(y.t[i] * 1000).toLocaleDateString('es-AR')}</b><br>A ${nf(y.o[i], 1)} · M ${nf(y.h[i], 1)} · m ${nf(y.l[i], 1)} · C ${nf(y.c[i], 1)} <span class="${cls(y.c[i] / y.c[i - 1] - 1)}">${sgp(y.c[i] / y.c[i - 1] - 1, 2)}</span><br>vol ${nf(y.v[i] / 1e6, 2)} M · media 20 ${nf(m20[i], 1)}${rvI ? ` · realizada ${pc(rvI.v)}` : ''}`;
      mx.setAttribute('x1', X(y.t[i])); mx.setAttribute('x2', X(y.t[i]));
    } else {
      const tt = Math.min(t, tExp), f = Math.sqrt(Math.max(0, (tt - tNow) / (tExp - tNow))), at = q => ch.S * Math.exp(f * Math.log(q / ch.S));
      html = `<b>${new Date(tt * 1000).toLocaleDateString('es-AR')}</b> · en ${nf((tt - tNow) / 864e2)} días<br>±1σ: ${nf(at(Q.q16))} a ${nf(at(Q.q84))}<br>95%: ${nf(at(Q.q025))} a ${nf(at(Q.q975))}`;
      mx.setAttribute('x1', X(tt)); mx.setAttribute('x2', X(tt));
    }
    mx.style.display = ''; tip.innerHTML = html; tip.style.display = 'block'; tip.style.left = Math.min(e.clientX + 14, innerWidth - 300) + 'px'; tip.style.top = (e.clientY + 14) + 'px';
  });
  svg.querySelector('#mov').addEventListener('mouseleave', () => { tip.style.display = 'none'; mx.style.display = 'none'; });
}
const TABS = [['mesa', 'Mesa', rMesa], ['cadena', 'Cadena', rCadena], ['vol', 'Volatilidad', rVol], ['flujo', 'Volumen', rFlujo], ['tasa', 'Tasa', rTasa], ['armador', 'Armador', rArmador], ['cartera', 'Cartera', rCartera]];
function setTab(t) { ST.tab = t; LS.set('opc_tab', t); render(); }
function expsOf(und) { return [...new Set((ST.foto ? ST.foto.filas : []).filter(r => r[0] === und).map(r => r[4]))].filter(e => daysTo(e) > -0.5).sort(); }
function fillSelectors() {
  const vol = new Map(); for (const r of ST.foto.filas) vol.set(r[0], (vol.get(r[0]) || 0) + (r[8] || 0) + 1);
  const unds = [...vol.keys()].filter(u => ST.foto.filas.filter(r => r[0] === u).length >= 8).sort((a, b) => vol.get(b) - vol.get(a));
  if (!unds.includes(ST.und)) ST.und = unds.includes('GGAL') ? 'GGAL' : unds[0];
  $('und').innerHTML = unds.map(u => `<option ${u === ST.und ? 'selected' : ''}>${u}</option>`).join('');
  const exps = expsOf(ST.und);
  if (!exps.includes(ST.exp)) { // el vencimiento con más volumen entre los de más de 7 días
    const ev = exps.map(e => ({ e, d: daysTo(e), v: ST.foto.filas.filter(r => r[0] === ST.und && r[4] === e).reduce((s, r) => s + (r[8] || 0), 0) }));
    ST.exp = (ev.filter(x => x.d > 7).sort((a, b) => b.v - a.v)[0] || ev[0] || {}).e;
  }
  $('exp').innerHTML = exps.map(e => `<option value="${e}" ${e === ST.exp ? 'selected' : ''}>${e.split('-').reverse().join('/')} · ${nf(daysTo(e))} d</option>`).join('');
}
function render() {
  $('tabs').innerHTML = TABS.map(([k, t]) => `<button role="tab" aria-pressed="${k === ST.tab}" data-tab="${k}">${t}</button>`).join('');
  $('tabs').querySelectorAll('button').forEach(b => b.onclick = () => setTab(b.dataset.tab));
  if (!ST.foto || !ST.foto.filas.length) { $('view').innerHTML = '<div class="msg">No hay datos de opciones. Abrí la página con iniciar.bat en horario de mercado (11 a 17 h) para bajar la primera foto.</div>'; renderHead(null); return; }
  fillSelectors();
  const ch = chainOf(ST.und, ST.exp); renderHead(ch);
  if (ST.tab === 'cartera') { rCartera(); return; }
  if (!ch) { $('view').innerHTML = `<div class="msg">Sin precio para ${esc(ST.und)} o la serie tiene muy pocas bases con precio.</div>`; return; }
  (TABS.find(t => t[0] === ST.tab) || TABS[0])[2](ch);
}
async function load(first) {
  $('refresh').disabled = true;
  try {
    const f = await fetch('../api/opciones', { cache: 'no-store' }).then(r => { if (!r.ok) throw 0; return r.json(); });
    ST.foto = f; ST.chains = new Map(); ST.hist = {};
  } catch { if (first) { $('view').innerHTML = '<div class="msg">Esta página necesita el servidor local: abrila con iniciar.bat (http://localhost:8090/screener/opciones.html).</div>'; $('refresh').disabled = false; return; } }
  const und = ST.und || 'GGAL';
  await Promise.all([loadYahoo(und), loadHist(und), loadADR(und)]);
  if (ST.foto && ST.foto.spot && !ST.foto.spot[und]) ST.chains = new Map();
  render(); $('refresh').disabled = false;
  clearInterval(ST.timer); if (ST.foto && ST.foto.vivo) ST.timer = setInterval(() => load(false), 60000);
}
$('und').onchange = async e => { ST.und = e.target.value; ST.exp = null; LS.set('opc_und', ST.und); await Promise.all([loadYahoo(ST.und), loadHist(ST.und), loadADR(ST.und)]); ST.chains = new Map(); render(); };
$('exp').onchange = e => { ST.exp = e.target.value; render(); };
$('refresh').onclick = () => load(false);
$('comm').value = ST.comm; $('comm').onchange = e => { ST.comm = Math.max(0, +e.target.value || 0); LS.set('opc_comm', ST.comm); render(); };
load(true);
})();
