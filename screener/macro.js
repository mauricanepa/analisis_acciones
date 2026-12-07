'use strict';
// =====================================================================
// Macro EE.UU.: estadísticas del BLS, camino de tasas implícito en los futuros
// de Fed Funds, curva del Tesoro e índice dólar (DXY). Además, sensibilidad de
// cada activo al dólar y a la tasa a 10 años, y el "viento macro" esperado.
// =====================================================================
const MQ = (() => {
const D = window.QDATA || {}, M = D.macro || {}, S = D.series || {};
const last = a => a[a.length - 1];
const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const ser = id => M.bls && M.bls.series && M.bls.series[id] ? M.bls.series[id].d : null;
const ago = (d, k) => d && d.length > k ? d[d.length - 1 - k][1] : null;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const per = p => { const [y, m] = p.split('-'); return `${MESES[+m - 1]} ${y}`; };
// próxima publicación estimada (calendarios habituales del BLS)
function firstWeekday(y, m, wd) { const d = new Date(Date.UTC(y, m, 1)); while (d.getUTCDay() !== wd) d.setUTCDate(d.getUTCDate() + 1); return d; }
function proxima(p0, tipo) { let [y, m] = p0.split('-').map(Number); m += 1; if (m > 12) { m = 1; y += 1; }   // el próximo dato es el del mes siguiente al último publicado
  let d;
  if (tipo === 'empleo') d = firstWeekday(y, m, 5);                  // primer viernes del mes siguiente
  else if (tipo === 'jolts') d = firstWeekday(y, m + 1, 2);          // primer martes, dos meses después
  else d = new Date(Date.UTC(y, m, tipo === 'ppi' ? 14 : 12));       // IPC ~12, PPI ~14 del mes siguiente
  return d.toISOString().slice(0, 10); }

function reportes() {
  const out = [];
  const yoy = d => d && d.length > 12 ? last(d)[1] / ago(d, 12) - 1 : null, ann3 = d => d && d.length > 3 ? (last(d)[1] / ago(d, 3)) ** 4 - 1 : null;
  const cpi = ser('CUSR0000SA0'), core = ser('CUSR0000SA0L1E'), un = ser('LNS14000000'), nfp = ser('CES0000000001'), ahe = ser('CES0500000003'), ppi = ser('WPSFD4'), jol = ser('JTS000000000000000JOL');
  if (cpi) out.push({ k: 'IPC (inflación)', p: last(cpi)[0], v: yoy(cpi), fmt: 'pct', prev: cpi.length > 13 ? ago(cpi, 1) / ago(cpi, 13) - 1 : null, extra: `3 meses anualizado ${pf(ann3(cpi))}`, prox: proxima(last(cpi)[0], 'ipc'),
    lect: yoy(cpi) > 0.03 ? 'por encima del objetivo de 2%: presiona a la Fed a no bajar tasas' : yoy(cpi) < 0.022 ? 'cerca del objetivo: deja espacio para bajar tasas' : 'algo por encima del objetivo', hawk: yoy(cpi) > 0.03 ? 1 : yoy(cpi) < 0.022 ? -1 : 0, serie: cpi.slice(-37).map((x, i, a) => i >= 12 ? x[1] / a[i - 12][1] - 1 : null).slice(12) });
  if (core) out.push({ k: 'IPC núcleo', p: last(core)[0], v: yoy(core), fmt: 'pct', prev: core.length > 13 ? ago(core, 1) / ago(core, 13) - 1 : null, extra: `3 meses anualizado ${pf(ann3(core))}`, prox: proxima(last(core)[0], 'ipc'),
    lect: ann3(core) > yoy(core) + 0.003 ? 'se acelera en el margen' : ann3(core) < yoy(core) - 0.003 ? 'se desacelera en el margen' : 'estable', hawk: ann3(core) > 0.03 ? 1 : ann3(core) < 0.025 ? -1 : 0, serie: core.slice(-37).map((x, i, a) => i >= 12 ? x[1] / a[i - 12][1] - 1 : null).slice(12) });
  if (un) { const a3 = un.slice(-3).map(x => x[1]), m3 = []; for (let i = 2; i < un.length; i++) m3.push(mean(un.slice(i - 2, i + 1).map(x => x[1]))); const sahm = m3.length > 12 ? last(m3) - Math.min(...m3.slice(-13, -1)) : null;
    out.push({ k: 'Desempleo', p: last(un)[0], v: last(un)[1] / 100, fmt: 'pct', prev: ago(un, 1) / 100, extra: sahm != null ? `regla de Sahm ${sahm.toFixed(2).replace('.', ',')} pts (≥ 0,5 = señal de recesión)` : '', prox: proxima(last(un)[0], 'empleo'),
      lect: sahm >= 0.5 ? 'la regla de Sahm marca riesgo de recesión' : last(un)[1] > ago(un, 6) + 0.3 ? 'subiendo: el mercado laboral se enfría' : 'estable', hawk: last(un)[1] > ago(un, 6) + 0.3 ? -1 : 0, serie: un.slice(-24).map(x => x[1] / 100) }); }
  if (nfp) { const ch = nfp.slice(1).map((x, i) => x[1] - nfp[i][1]), c3 = mean(ch.slice(-3));
    out.push({ k: 'Nóminas no agrícolas', p: last(nfp)[0], v: last(ch), fmt: 'miles', prev: ch[ch.length - 2], extra: `promedio 3 meses ${Math.round(c3)} mil`, prox: proxima(last(nfp)[0], 'empleo'),
      lect: c3 > 200 ? 'creación de empleo fuerte' : c3 < 75 ? 'creación de empleo débil' : 'creación de empleo moderada', hawk: c3 > 200 ? 1 : c3 < 75 ? -1 : 0, serie: ch.slice(-24) }); }
  if (ahe) out.push({ k: 'Salario por hora', p: last(ahe)[0], v: yoy(ahe), fmt: 'pct', prev: ahe.length > 13 ? ago(ahe, 1) / ago(ahe, 13) - 1 : null, extra: `3 meses anualizado ${pf(ann3(ahe))}`, prox: proxima(last(ahe)[0], 'empleo'),
    lect: yoy(ahe) > 0.04 ? 'salarios firmes: sostienen la inflación de servicios' : 'salarios moderándose', hawk: yoy(ahe) > 0.04 ? 1 : -1, serie: ahe.slice(-37).map((x, i, a) => i >= 12 ? x[1] / a[i - 12][1] - 1 : null).slice(12) });
  if (ppi) out.push({ k: 'Precios mayoristas (PPI)', p: last(ppi)[0], v: yoy(ppi), fmt: 'pct', prev: ppi.length > 13 ? ago(ppi, 1) / ago(ppi, 13) - 1 : null, extra: `3 meses anualizado ${pf(ann3(ppi))}`, prox: proxima(last(ppi)[0], 'ppi'),
    lect: ann3(ppi) > 0.03 ? 'presiones de costos en alza' : 'presiones de costos contenidas', hawk: ann3(ppi) > 0.03 ? 1 : 0, serie: ppi.slice(-37).map((x, i, a) => i >= 12 ? x[1] / a[i - 12][1] - 1 : null).slice(12) });
  if (jol) out.push({ k: 'Vacantes laborales (JOLTS)', p: last(jol)[0], v: last(jol)[1], fmt: 'milesN', prev: ago(jol, 1), extra: `vs hace un año ${pf(yoy(jol))}`, prox: proxima(last(jol)[0], 'jolts'),
    lect: yoy(jol) < -0.1 ? 'demanda de trabajo cayendo' : 'demanda de trabajo estable', hawk: yoy(jol) < -0.1 ? -1 : 0, serie: jol.slice(-24).map(x => x[1]) });
  return out;
}
const pf = x => x == null || !isFinite(x) ? '–' : (x * 100).toFixed(1).replace('.', ',') + '%';

// camino de tasas: tasa implícita mensual de los futuros de Fed Funds
function tasas() {
  const zq = (M.zq || []).map(([m, px]) => ({ m, r: (100 - px) / 100 })); if (!zq.length) return null;
  const r0 = zq[0].r, at = k => zq[Math.min(k, zq.length - 1)].r;
  const lastOf = sym => S[sym] ? S[sym].c[S[sym].c.length - 1] / 100 : null, chg = (sym, k) => S[sym] && S[sym].c.length > k ? (S[sym].c[S[sym].c.length - 1] - S[sym].c[S[sym].c.length - 1 - k]) / 100 : null;
  const y3m = lastOf('^IRX'), y5 = lastOf('^FVX'), y10 = lastOf('^TNX'), y30 = lastOf('^TYX');
  const d6 = at(6) - r0, d12 = at(12) - r0;
  return { path: zq, r0, d3: at(3) - r0, d6, d12, mov12: Math.round(d12 / 0.0025), y3m, y5, y10, y30, curva: y10 != null && y3m != null ? y10 - y3m : null, d10_1m: chg('^TNX', 21), d10_3m: chg('^TNX', 63),
    lect: d12 <= -0.0040 ? `el mercado descuenta ${Math.abs(Math.round(d12 / 0.0025))} bajas de 25 pb en 12 meses` : d12 >= 0.0040 ? `el mercado descuenta ${Math.round(d12 / 0.0025)} subas de 25 pb en 12 meses` : 'el mercado descuenta tasas prácticamente sin cambios en 12 meses' };
}
function dxy() { const s = S['DX-Y.NYB']; if (!s) return null; const c = s.c, n = c.length, L = c[n - 1], sma = k => mean(c.slice(-k));
  return { last: L, m1: L / c[n - 22] - 1, m3: L / c[n - 64] - 1, y1: n > 252 ? L / c[n - 253] - 1 : null, vs200: L / sma(200) - 1, serie: c.slice(-504), t: s.t.slice(-504),
    lect: L > sma(200) && sma(50) > sma(200) ? 'dólar en tendencia alcista: suele presionar a emergentes, materias primas y a Argentina' : L < sma(200) && sma(50) < sma(200) ? 'dólar en tendencia bajista: suele favorecer a emergentes y materias primas' : 'dólar sin tendencia clara' }; }

// sensibilidad semanal de un activo al DXY (% por 1% del dólar) y a la tasa a 10 años (% por +10 pb)
function sens(s) {
  const X = S['DX-Y.NYB'], Y = S['^TNX'], Pm = S.SPY; if (!X || !Y || !Pm) return null;
  const mp = o => { const m = new Map(); o.t.forEach((d, i) => m.set(d, o.c[i])); return m; }, mx = mp(X), my = mp(Y), mm = mp(Pm);
  const pts = []; for (let i = 0; i < s.t.length; i++) { const d = s.t[i]; if (mx.has(d) && my.has(d) && mm.has(d)) pts.push([s.c[i], mx.get(d), my.get(d), mm.get(d)]); }
  const w = []; for (let i = pts.length - 1; i >= 5 && w.length < 156; i -= 5) { const a = pts[i], b = pts[i - 5]; w.push([Math.log(a[0] / b[0]), Math.log(a[1] / b[1]), (a[2] - b[2]) * 10, Math.log(a[3] / b[3])]); }  // Δ10y en unidades de 10 pb
  if (w.length < 52) return null;
  // regresión múltiple: retorno ~ dólar + tasa + mercado (así el efecto del dólar y la tasa no se confunde con el del S&P 500)
  const Xm = w.map(r => [1, r[1], r[2], r[3]]), yv = w.map(r => r[0]), k = 4, XtX = Array.from({ length: k }, () => Array(k).fill(0)), Xty = Array(k).fill(0);
  Xm.forEach((row, i) => { for (let a = 0; a < k; a++) { Xty[a] += row[a] * yv[i]; for (let b = 0; b < k; b++) XtX[a][b] += row[a] * row[b]; } });
  const inv = invert(XtX); if (!inv) return null; const beta = inv.map(r => r.reduce((s2, v, j) => s2 + v * Xty[j], 0));
  const res = yv.map((v, i) => v - Xm[i].reduce((s2, x, j) => s2 + x * beta[j], 0)), s2 = res.reduce((a, b) => a + b * b, 0) / (w.length - k), se = inv.map((r, j) => Math.sqrt(Math.max(0, r[j] * s2)));
  return { dxy: beta[1], rate: beta[2], mkt: beta[3], tDxy: beta[1] / se[1], tRate: beta[2] / se[2], n: w.length };
}
function invert(Mx) { const n = Mx.length, A = Mx.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => i === j ? 1 : 0)]);
  for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; if (Math.abs(A[p][i]) < 1e-12) return null; [A[i], A[p]] = [A[p], A[i]];
    const d = A[i][i]; for (let j = 0; j < 2 * n; j++) A[i][j] /= d; for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i]; for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[i][j]; } }
  return A.map(r => r.slice(n)); }
const R = reportes(), T = tasas(), X = dxy();
// viento macro: efecto estimado si el dólar sigue su tendencia de 3 meses y la tasa a 10 años se mueve como en los últimos 3 meses
function viento(se) { if (!se) return null; const dx = X ? X.m3 : 0, dr = T && T.d10_3m != null ? T.d10_3m * 1000 : 0;   // en unidades de 10 pb
  const efD = se.dxy * dx * (Math.abs(se.tDxy) > 1.5 ? 1 : 0.3), efR = se.rate * dr *(Math.abs(se.tRate) > 1.5 ? 1 : 0.3);
  return { total: efD + efR, efD, efR }; }
const hawk = R.reduce((s, r) => s + (r.hawk || 0), 0);
return { reportes: R, tasas: T, dxy: X, sens, viento, hawk, fecha: M.bls ? M.bls.fecha : null, per };
})();
