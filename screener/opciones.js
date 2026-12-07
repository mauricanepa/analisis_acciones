'use strict';
// =====================================================================
// Opciones (calls y puts) para el screener.
// - EE.UU. (Yahoo): cadena del vencimiento más cercano y del más cercano a 30 días.
// - BYMA (datos abiertos): opciones locales en pesos (GGAL, YPFD, PAMP, ... y algunos CEDEARs).
// Volatilidad implícita propia con Black-76 sobre el forward implícito por paridad put-call
// (así no hace falta suponer la tasa, que en pesos es alta y variable).
// =====================================================================
const OPQ = (() => {
const D = window.QDATA || {};
const ncdf = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989422804 * Math.exp(-x * x / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
function b76(F, K, T, s, call) { if (s <= 0 || T <= 0) return Math.max(0, call ? F - K : K - F); const v = s * Math.sqrt(T), d1 = (Math.log(F / K) + v * v / 2) / v, d2 = d1 - v; return call ? F * ncdf(d1) - K * ncdf(d2) : K * ncdf(-d2) - F * ncdf(-d1); }
function iv(F, K, T, px, call) { const intr = Math.max(0, call ? F - K : K - F); if (!(px > intr + 1e-9) || px >= (call ? F : K)) return null;
  let lo = 0.01, hi = 5; for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (b76(F, K, T, m, call) > px) hi = m; else lo = m; } const r = (lo + hi) / 2; return r > 0.011 && r < 4.9 ? r : null; }
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const price = (bid, ask, last) => bid > 0 && ask > 0 && ask >= bid ? (bid + ask) / 2 : last > 0 ? last : null;

// una cadena: {T (años), S, calls:[{K,px,vol,oi}], puts:[...]}
function chain(S, T, calls, puts) {
  const byK = new Map(); calls.forEach(c => byK.set(c.K, { K: c.K, c })); puts.forEach(p => { const o = byK.get(p.K) || { K: p.K }; o.p = p; byK.set(p.K, o); });
  const Ks = [...byK.keys()].sort((a, b) => a - b);
  // forward por paridad: F = K + C − P en los 4 strikes con ambos precios más cercanos al spot
  const both = Ks.filter(K => byK.get(K).c && byK.get(K).p && byK.get(K).c.px && byK.get(K).p.px).sort((a, b) => Math.abs(a - S) - Math.abs(b - S)).slice(0, 4);
  let F = both.length ? median(both.map(K => K + byK.get(K).c.px - byK.get(K).p.px)) : S; if (!(F > S * 0.7 && F < S * 1.5)) F = S;
  // IV de opciones fuera del dinero (las más líquidas y con menos ruido)
  const pts = []; for (const K of Ks) { const o = byK.get(K), call = K >= F, x = call ? o.c : o.p; if (!x || !x.px) continue; const v = iv(F, K, T, x.px, call); if (v) pts.push({ K, m: K / F, iv: v, call }); }
  const near = (m, tol) => { const c = pts.filter(p => Math.abs(p.m - m) <= tol).sort((a, b) => Math.abs(a.m - m) - Math.abs(b.m - m)); return c.length ? c[0] : null; };
  const atmP = pts.filter(p => Math.abs(p.m - 1) < 0.06).sort((a, b) => Math.abs(a.m - 1) - Math.abs(b.m - 1)).slice(0, 2);
  const atm = atmP.length ? atmP.reduce((s, p) => s + p.iv, 0) / atmP.length : null;
  const p90 = near(0.9, 0.04), c110 = near(1.1, 0.04);
  // straddle en el strike más cercano al spot → movimiento implícito hasta el vencimiento
  const kS = Ks.slice().sort((a, b) => Math.abs(a - S) - Math.abs(b - S))[0], oS = kS != null ? byK.get(kS) : null;
  const strad = oS && oS.c && oS.p && oS.c.px && oS.p.px ? (oS.c.px + oS.p.px) / S : atm ? atm * Math.sqrt(T) * 0.8 : null;
  const sum = (arr, f) => arr.reduce((s, x) => s + (f(x) || 0), 0);
  const cv = sum(calls, x => x.vol), pv = sum(puts, x => x.vol), coi = sum(calls, x => x.oi), poi = sum(puts, x => x.oi);
  // max pain y paredes de interés abierto
  let maxPain = null; if (coi + poi > 0) { let best = Infinity; for (const k of Ks) { let pay = 0; calls.forEach(c => pay += (c.oi || 0) * Math.max(0, k - c.K)); puts.forEach(p => pay += (p.oi || 0) * Math.max(0, p.K - k)); if (pay < best) { best = pay; maxPain = k; } } }
  const top = (arr, f) => arr.filter(f).sort((a, b) => b.oi - a.oi)[0];
  const callWall = coi ? top(calls, c => c.K >= S && c.oi > 0) : null, putWall = poi ? top(puts, p => p.K <= S && p.oi > 0) : null;
  const unusual = [...calls.map(x => ({ ...x, t: 'call' })), ...puts.map(x => ({ ...x, t: 'put' }))].filter(x => x.vol >= 100 && x.vol > 2 * Math.max(1, x.oi)).sort((a, b) => b.vol - a.vol).slice(0, 4);
  return { T, S, F, atm, skew: p90 && c110 ? p90.iv - c110.iv : null, strad, range: atm ? [F * Math.exp(-atm * Math.sqrt(T)), F * Math.exp(atm * Math.sqrt(T))] : null,
    cv, pv, coi, poi, pcrVol: cv > 0 ? pv / cv : null, pcrOI: coi > 0 ? poi / coi : null, maxPain, callWall, putWall, unusual, pts, oiByK: Ks.map(K => ({ K, c: byK.get(K).c ? byK.get(K).c.oi || 0 : 0, p: byK.get(K).p ? byK.get(K).p.oi || 0 : 0, cv: byK.get(K).c ? byK.get(K).c.vol || 0 : 0, pv: byK.get(K).p ? byK.get(K).p.vol || 0 : 0 })) };
}

function us(sym, rv) {
  const o = D.opc && D.opc[sym]; if (!o || !o.x || !o.x.length) return null;
  const ex = o.x.map(x => { const mk = r => r.map(([K, b, a, l, v, oi]) => ({ K, px: price(b, a, l), vol: v, oi })); return { e: x.e, d: x.d, ...chain(o.s, Math.max(x.d, 0.5) / 365, mk(x.c), mk(x.p)) }; });
  const main = ex.slice().sort((a, b) => Math.abs(a.d - 30) - Math.abs(b.d - 30))[0];
  const cv = ex.reduce((s, x) => s + x.cv, 0), pv = ex.reduce((s, x) => s + x.pv, 0), coi = ex.reduce((s, x) => s + x.coi, 0), poi = ex.reduce((s, x) => s + x.poi, 0);
  return { mkt: 'EE.UU.', sym, S: o.s, ex, main, pcrVol: cv ? pv / cv : null, pcrOI: coi ? poi / coi : null, cv, pv, coi, poi, ivrv: main.atm && rv ? main.atm / rv : null };
}
function byma(locSym, Sloc, rv) {
  const B = D.opb; if (!B || !B.filas || !locSym || !Sloc) return null; const und = locSym.replace(/\.BA$/, '');
  const rows = B.filas.filter(r => r[0] === und); if (rows.length < 4) return null;
  const today = new Date(B.fecha.slice(0, 10) + 'T00:00:00Z');
  const scaleK = K => { let k = K; while (k > Sloc * 3) k /= 10; return k; };
  const byE = new Map(); rows.forEach(([, s, t, K, e, b, a, l, v]) => { const g = byE.get(e) || { calls: [], puts: [] }; (t === 'C' ? g.calls : g.puts).push({ K: scaleK(K), px: price(b, a, l), vol: v || 0, oi: 0, s }); byE.set(e, g); });
  const ex = [...byE.entries()].map(([e, g]) => { const d = (new Date(e + 'T00:00:00Z') - today) / 864e5; return { e, d, n: g.calls.length + g.puts.length, ...chain(Sloc, Math.max(d, 0.5) / 365, g.calls, g.puts) }; }).filter(x => x.d >= 0).sort((a, b) => a.d - b.d);
  if (!ex.length) return null; const main = ex.find(x => x.atm) || ex[0];
  const all = rows.map(([, s, t, K, e, b, a, l, v]) => ({ s, t, K: scaleK(K), e, vol: v || 0, px: price(b, a, l) })).sort((a, b) => b.vol - a.vol);
  const cv = all.filter(x => x.t === 'C').reduce((s, x) => s + x.vol, 0), pv = all.filter(x => x.t === 'P').reduce((s, x) => s + x.vol, 0);
  return { mkt: 'BYMA', sym: und, S: Sloc, fecha: B.fecha, ex, main, pcrVol: cv ? pv / cv : null, cv, pv, masOp: all.filter(x => x.vol > 0).slice(0, 5), ivrv: main.atm && rv ? main.atm / rv : null };
}
// lectura en palabras
function read(o) { if (!o) return []; const m = o.main, out = [];
  if (o.ivrv != null) out.push(o.ivrv > 1.4 ? 'opciones caras frente a la volatilidad realizada: el mercado espera un movimiento grande' : o.ivrv < 0.8 ? 'opciones baratas frente a la volatilidad realizada' : 'volatilidad implícita en línea con la realizada');
  if (o.pcrVol != null && (o.cv + o.pv) > 50) out.push(o.pcrVol > 1.3 ? 'mucho más volumen en puts que en calls: cobertura o apuesta bajista' : o.pcrVol < 0.6 ? 'predominan los calls: apuesta alcista' : 'volumen equilibrado entre calls y puts');
  if (m && m.skew != null) out.push(m.skew > 0.08 ? 'los puts fuera del dinero cotizan con prima alta (miedo a caídas)' : m.skew < -0.02 ? 'los calls fuera del dinero cotizan con prima (apetito alcista)' : 'sesgo de volatilidad normal');
  if (m && m.unusual && m.unusual.length) out.push(`actividad inusual: ${m.unusual.slice(0, 2).map(u => `${u.t} ${u.K} (vol. ${u.vol} vs interés abierto ${u.oi})`).join(', ')}`);
  return out; }
return { us, byma, read, b76, iv };
})();
