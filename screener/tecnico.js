'use strict';
// =====================================================================
// Análisis técnico por activo (lo que antes estaba en los reportes de
// GGAL e YPF, ahora automático para cualquier activo del screener):
// - velas diarias o semanales con SMA 20/50/200, RSI 14 y MACD 12/26/9
// - indicadores: SMA, RSI, MACD, Bollinger, ATR, estocástico
// - soportes y resistencias automáticos (giros del precio agrupados)
// - estructura de la tendencia (máximos y mínimos recientes)
// - resumen y escenarios: qué confirmaría la suba o la baja
// Funciona en US$ o en pesos (BYMA) según la serie que se le pase.
// =====================================================================
const TAQ = (() => {
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const nf = (x, d = 2) => x == null || !isFinite(x) ? '–' : x.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
const pc = (x, d = 1) => x == null || !isFinite(x) ? '–' : (x >= 0 ? '+' : '') + nf(x * 100, d) + '%';
const fd = t => { const d = new Date(t * 86400000); return d.getUTCDate() + '/' + (d.getUTCMonth() + 1) + '/' + String(d.getUTCFullYear()).slice(2); };
const fpx = v => v == null || !isFinite(v) ? '–' : nf(v, v >= 1000 ? 0 : v >= 100 ? 1 : 2);

// ---- filas OHLCV ----
function rowsOf(s) { const n = s.c.length, o = [];
  for (let i = 0; i < n; i++) { const c = s.c[i], op = s.o && s.o[i] != null ? s.o[i] : (i ? s.c[i - 1] : c);
    o.push({ t: s.t[i], o: op, h: Math.max(s.h[i], op, c), l: Math.min(s.l[i], op, c), c, v: s.v ? s.v[i] || 0 : 0 }); }
  return o; }
function weekly(R) { const o = []; let wk = null;
  for (const r of R) { const k = Math.floor((r.t + 3) / 7);
    if (k !== wk) { o.push({ ...r }); wk = k; } else { const w = o[o.length - 1]; w.h = Math.max(w.h, r.h); w.l = Math.min(w.l, r.l); w.c = r.c; w.v += r.v; w.t = r.t; } }
  return o; }

// ---- indicadores ----
function sma(c, p) { const o = Array(c.length).fill(null); let s = 0; for (let i = 0; i < c.length; i++) { s += c[i]; if (i >= p) s -= c[i - p]; if (i >= p - 1) o[i] = s / p; } return o; }
function ema(c, p) { const m = 2 / (p + 1), e = [c[0]]; for (let i = 1; i < c.length; i++) e.push(c[i] * m + e[i - 1] * (1 - m)); return e; }
function rsi(c, p = 14) { const r = Array(c.length).fill(null); if (c.length <= p) return r; let g = 0, l = 0;
  for (let i = 1; i <= p; i++) { const d = c[i] - c[i - 1]; d > 0 ? g += d : l -= d; } let ag = g / p, al = l / p; r[p] = 100 - 100 / (1 + ag / Math.max(al, 1e-12));
  for (let i = p + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; ag = (ag * (p - 1) + Math.max(d, 0)) / p; al = (al * (p - 1) + Math.max(-d, 0)) / p; r[i] = 100 - 100 / (1 + ag / Math.max(al, 1e-12)); }
  return r; }
function calc(R) {
  const c = R.map(r => r.c), n = c.length, e12 = ema(c, 12), e26 = ema(c, 26), macd = c.map((_, i) => e12[i] - e26[i]), sig = ema(macd, 9);
  const atr = Array(n).fill(null); let sum = 0;
  for (let i = 1; i < n; i++) { const tr = Math.max(R[i].h - R[i].l, Math.abs(R[i].h - c[i - 1]), Math.abs(R[i].l - c[i - 1]));
    if (i <= 14) { sum += tr; if (i === 14) atr[i] = sum / 14; } else atr[i] = (atr[i - 1] * 13 + tr) / 14; }
  const sma20 = sma(c, 20), bbU = Array(n).fill(null), bbL = Array(n).fill(null);
  for (let i = 19; i < n; i++) { let ss = 0; for (let k = i - 19; k <= i; k++) ss += (c[k] - sma20[i]) ** 2; const sd = Math.sqrt(ss / 20); bbU[i] = sma20[i] + 2 * sd; bbL[i] = sma20[i] - 2 * sd; }
  return { c, sma20, sma50: sma(c, 50), sma100: sma(c, 100), sma200: sma(c, 200), rsi: rsi(c), macd, sig, hist: macd.map((m, i) => m - sig[i]), atr, bbU, bbL };
}

// ---- giros del precio (zigzag por porcentaje de reversión) ----
function zigzag(R, pct, off = 0) {
  const piv = []; let dir = 0, extI = 0, hiI = 0, loI = 0;
  for (let i = 1; i < R.length; i++) {
    if (dir === 0) { if (R[i].h > R[hiI].h) hiI = i; if (R[i].l < R[loI].l) loI = i;
      if (R[hiI].h / R[loI].l - 1 >= pct) { if (loI < hiI) { piv.push({ i: loI, p: R[loI].l, hi: false }); dir = 1; extI = hiI; } else { piv.push({ i: hiI, p: R[hiI].h, hi: true }); dir = -1; extI = loI; } }
      continue; }
    if (dir === 1) { if (R[i].h >= R[extI].h) extI = i; else if (R[extI].h / R[i].l - 1 >= pct) { piv.push({ i: extI, p: R[extI].h, hi: true }); dir = -1; extI = i; } }
    else { if (R[i].l <= R[extI].l) extI = i; else if (R[i].h / R[extI].l - 1 >= pct) { piv.push({ i: extI, p: R[extI].l, hi: false }); dir = 1; extI = i; } }
  }
  if (dir !== 0) piv.push({ i: extI, p: dir === 1 ? R[extI].h : R[extI].l, hi: dir === 1, tent: true });
  return piv.map(p => ({ ...p, i: p.i + off, t: R[p.i].t }));
}
const atrPct = (R, I) => { const n = R.length - 1; return (I.atr[n] || R[n].c * 0.02) / R[n].c; };

// ---- soportes y resistencias ----
// giros de los últimos `lb` períodos, agrupados si están a menos de ~0,6 ATR; se suman SMA 50/200 y extremos del período
function levels(R, I, lb, weeklyTF) {
  const n = R.length, last = R[n - 1].c, ap = atrPct(R, I), s0 = Math.max(0, n - lb), sub = R.slice(s0);
  const thr = weeklyTF ? Math.min(0.30, Math.max(0.08, 2.2 * ap)) : Math.min(0.15, Math.max(0.035, 2.5 * ap));
  const piv = zigzag(sub, thr, s0).filter(p => p.i < n - 1 || !p.tent);
  let hiAll = -Infinity, loAll = Infinity, hiT = 0, loT = 0; for (const r of sub) { if (r.h > hiAll) { hiAll = r.h; hiT = r.t; } if (r.l < loAll) { loAll = r.l; loT = r.t; } }
  const yrs = Math.round(sub.length / (weeklyTF ? 52 : 252) * 2) / 2, per = yrs >= 1 ? (yrs === 1 ? '1 año' : nf(yrs, yrs % 1 ? 1 : 0) + ' años') : sub.length + (weeklyTF ? ' semanas' : ' ruedas');
  const cand = piv.map(p => ({ v: p.p, hi: p.hi, t: p.t }));
  if (!cand.some(c => c.t === hiT && c.hi)) cand.push({ v: hiAll, hi: true, t: hiT });
  if (!cand.some(c => c.t === loT && !c.hi)) cand.push({ v: loAll, hi: false, t: loT });
  cand.sort((a, b) => a.v - b.v);
  const tol = Math.max(0.012, 0.6 * ap), cl = [];
  for (const c of cand) { const g = cl[cl.length - 1]; if (g && c.v / g.lo - 1 <= tol) { g.m.push(c); g.hi = c.v; } else cl.push({ lo: c.v, hi: c.v, m: [c] }); }
  const out = cl.map(g => {
    const m = g.m.sort((a, b) => b.t - a.t), v = m.reduce((s, x) => s + x.v, 0) / m.length, nH = m.filter(x => x.hi).length, nL = m.length - nH;
    const isTop = m.some(x => x.v === hiAll), isBot = m.some(x => x.v === loAll);
    const above = v > last;
    let ref = m.length > 1 ? `${m.length} giros (${m.slice(0, 3).map(x => (x.hi ? 'máx. ' : 'mín. ') + fd(x.t)).join(', ')})` : `${m[0].hi ? 'Máximo' : 'Mínimo'} del ${fd(m[0].t)}`;
    if (isTop) ref += ` · máximo de ${per}`; if (isBot) ref += ` · mínimo de ${per}`;
    if (above && nL > 0 && nH === 0) ref += ' · piso que pasó a ser techo';
    if (!above && nH > 0 && nL === 0) ref += ' · techo que pasó a ser piso';
    return { v, lo: g.lo, hi: g.hi, t: above ? 'R' : 'S', n: m.length, ref, last: m[0].t };
  });
  // medias móviles como niveles dinámicos
  for (const [k, lab] of [['sma50', 'SMA 50'], ['sma200', 'SMA 200']]) { const v = I[k][n - 1]; if (v == null) continue;
    const near = out.find(o => Math.abs(v / o.v - 1) <= tol); if (near) near.ref += ' · ' + lab; else out.push({ v, lo: v, hi: v, t: v > last ? 'R' : 'S', n: 0, ref: lab + (weeklyTF ? ' semanal' : ''), dyn: true }); }
  const gap = 0.003;
  const Rs = out.filter(o => o.v > last * (1 + gap)).sort((a, b) => a.v - b.v).slice(0, 4);
  const Ss = out.filter(o => o.v < last * (1 - gap)).sort((a, b) => b.v - a.v).slice(0, 4);
  return { R: Rs, S: Ss, thr, per, hiAll, loAll };
}

// ---- estructura de la tendencia ----
function structure(R, I, lb, weeklyTF) {
  const n = R.length, ap = atrPct(R, I), s0 = Math.max(0, n - lb);
  const thr = weeklyTF ? Math.min(0.30, Math.max(0.10, 2.5 * ap)) : Math.min(0.15, Math.max(0.05, 3 * ap));
  const piv = zigzag(R.slice(s0), thr, s0);
  const H = piv.filter(p => p.hi).slice(-4), L = piv.filter(p => !p.hi).slice(-4);
  const dirOf = a0 => { const a = a0.filter(p => !p.tent); if (a.length < 2) return 0; const x = a[a.length - 1].p, y = a[a.length - 2].p; return x > y ? 1 : x < y ? -1 : 0; };
  const dh = dirOf(H), dl = dirOf(L);
  const cnt = (a, sgn) => { let k = 0; for (let j = a.length - 1; j > 0; j--) { if (Math.sign(a[j].p - a[j - 1].p) === sgn) k++; else break; } return k; };
  let txt, cls;
  if (dh > 0 && dl > 0) { txt = 'Alcista: máximos y mínimos cada vez más altos'; cls = 'pos'; }
  else if (dh < 0 && dl < 0) { txt = 'Bajista: máximos y mínimos cada vez más bajos'; cls = 'neg'; }
  else if (dh < 0 && dl > 0) { txt = 'Triángulo que se cierra: máximos más bajos y mínimos más altos'; cls = ''; }
  else if (dh > 0 && dl < 0) { txt = 'Rango que se abre: máximos más altos y mínimos más bajos'; cls = ''; }
  else { txt = 'Sin estructura definida'; cls = ''; }
  return { H, L, txt, cls, thr, upH: cnt(H, 1), dnH: cnt(H, -1), upL: cnt(L, 1), dnL: cnt(L, -1) };
}

// ---- resumen automático ----
function summary(R, I, wk) {
  const n = R.length - 1, c = R[n].c, s200 = I.sma200[n], s50 = I.sma50[n], k = wk ? 4 : 20;
  const sl200 = s200 != null && I.sma200[n - k] != null ? s200 / I.sma200[n - k] - 1 : null;
  let trend = 0; if (s200 != null) { trend = (c > s200 ? 1 : -1) + (sl200 > 0 ? 1 : sl200 < 0 ? -1 : 0) + (s50 != null ? (s50 > s200 ? 1 : -1) : 0); }
  const badge = trend >= 2 ? ['▲ Tendencia alcista', 'pos'] : trend <= -2 ? ['▼ Tendencia bajista', 'neg'] : ['◆ Tendencia mixta', ''];
  const pts = [];
  if (s200 != null) pts.push(`Precio ${c > s200 ? 'por encima' : 'por debajo'} de la SMA 200 (${pc(c / s200 - 1)}), que ${sl200 > 0.002 ? 'sube' : sl200 < -0.002 ? 'baja' : 'está plana'}${s50 != null ? `; la SMA 50 está ${s50 > s200 ? 'arriba' : 'abajo'} de la 200` : ''}.`);
  const r = I.rsi[n], r20 = I.rsi[n - k];
  if (r != null) pts.push(`RSI ${nf(r, 0)}${r20 != null ? ` (hace ${k} ${wk ? 'semanas' : 'ruedas'}: ${nf(r20, 0)})` : ''}: ${r >= 70 ? 'sobrecompra' : r <= 30 ? 'sobreventa' : r20 != null && r20 <= 32 && r > r20 + 8 ? 'se recupera desde sobreventa' : r20 != null && r20 >= 68 && r < r20 - 8 ? 'pierde fuerza desde sobrecompra' : r > 55 ? 'impulso comprador' : r < 45 ? 'impulso vendedor' : 'zona neutral'}.`);
  let cross = null; for (let j = n; j > n - 10 && j > 0; j--) if (Math.sign(I.hist[j]) !== Math.sign(I.hist[j - 1])) { cross = { j, up: I.hist[j] > 0 }; break; }
  pts.push(cross ? `MACD: cruce ${cross.up ? 'alcista' : 'bajista'} hace ${n - cross.j} ${wk ? 'semanas' : 'ruedas'}, ${I.macd[n] < 0 ? 'por debajo' : 'por encima'} de cero.` : `MACD ${I.hist[n] > 0 ? 'sobre' : 'bajo'} su señal (histograma ${I.hist[n] > I.hist[n - 5] ? 'mejorando' : 'empeorando'}), ${I.macd[n] < 0 ? 'por debajo' : 'por encima'} de cero.`);
  const bu = I.bbU[n], bl = I.bbL[n]; if (bu != null) pts.push(`Bollinger: ${c > bu ? 'cierra por encima de la banda superior' : c < bl ? 'cierra por debajo de la banda inferior' : `dentro de las bandas (${nf((c - bl) / (bu - bl) * 100, 0)}% del ancho)`}. ATR ${nf(atrPct(R, I) * 100, 1)}% por ${wk ? 'semana' : 'rueda'}.`);
  return { badge, pts, trend };
}

// ---- tabla de indicadores ----
function indicators(R, I, wk) {
  const n = R.length - 1, c = R[n].c, u = wk ? 'semanas' : 'ruedas', k = wk ? 4 : 20;
  const hh = Math.max(...R.slice(n - 13).map(x => x.h)), ll = Math.min(...R.slice(n - 13).map(x => x.l)), st = (c - ll) / Math.max(1e-12, hh - ll) * 100;
  const ret = p => n - p >= 0 ? c / R[n - p].c - 1 : null, dec = c >= 1000 ? 0 : c >= 100 ? 1 : 2;
  const rows = [];
  for (const p of [20, 50, 100, 200]) { const v = I['sma' + p][n]; rows.push([`SMA ${p}`, nf(v, dec), v ? `precio ${pc(c / v - 1)}` : '']); }
  const sl = I.sma50[n - k] ? I.sma50[n] / I.sma50[n - k] - 1 : null;
  rows.push([`Pendiente SMA 50 (${k} ${u})`, pc(sl), sl == null ? '' : sl > 0 ? 'sube' : 'baja']);
  rows.push(['RSI 14', nf(I.rsi[n], 1), `hace ${k} ${u}: ${nf(I.rsi[n - k], 1)}`]);
  rows.push(['MACD / señal', `${nf(I.macd[n], dec)} / ${nf(I.sig[n], dec)}`, `${I.macd[n] > I.sig[n] ? 'sobre' : 'bajo'} la señal, ${I.macd[n] < 0 ? 'bajo' : 'sobre'} cero`]);
  rows.push(['Histograma MACD', nf(I.hist[n], dec), `hace 5 ${u}: ${nf(I.hist[n - 5], dec)}`]);
  rows.push(['Bollinger 20 (inf / sup)', `${nf(I.bbL[n], dec)} / ${nf(I.bbU[n], dec)}`, I.sma20[n] ? `ancho ${nf((I.bbU[n] - I.bbL[n]) / I.sma20[n] * 100, 1)}%` : '']);
  rows.push(['ATR 14', nf(I.atr[n], dec), `${nf(atrPct(R, I) * 100, 1)}% por ${wk ? 'semana' : 'rueda'}`]);
  rows.push(['Estocástico %K 14', nf(st, 1), st > 80 ? 'zona alta' : st < 20 ? 'zona baja' : 'zona media']);
  if (wk) { rows.push(['Rendimiento 1 año', pc(ret(52)), '']); rows.push(['Rendimiento 3 años', pc(ret(156)), '']); }
  else { rows.push(['Rendimiento 3 meses', pc(ret(63)), '']); rows.push(['Rendimiento 1 año', pc(ret(252)), '']); }
  return rows;
}

// ---- escenarios ----
function scenarios(R, I, L, ew, wk) {
  const n = R.length - 1, c = R[n].c, ap = atrPct(R, I), r1 = L.R[0], r2 = L.R[1], s1 = L.S[0], s2 = L.S[1];
  const up = r1 ? `Cierre por encima de <b>${fpx(r1.v)}</b> (${r1.ref}, ${pc(r1.v / c - 1)}).${r2 ? ` Primer objetivo: <b>${fpx(r2.v)}</b> (${r2.ref}).` : ' Por arriba no hay más resistencias en el período: sería un máximo nuevo.'}` : `Está en máximos del período: el escenario alcista sigue mientras no pierda <b>${s1 ? fpx(s1.v) : '–'}</b>.`;
  const dn = s1 ? `Cierre por debajo de <b>${fpx(s1.v)}</b> (${s1.ref}, ${pc(s1.v / c - 1)}).${s2 ? ` Siguiente soporte: <b>${fpx(s2.v)}</b> (${s2.ref}).` : ' Por debajo no hay soportes en el período: sería un mínimo nuevo.'}` : `Está en mínimos del período: no hay soportes por debajo. El escenario bajista sigue mientras no recupere <b>${r1 ? fpx(r1.v) : '–'}</b>.`;
  let mid = r1 && s1 ? `Rango entre <b>${fpx(s1.v)}</b> y <b>${fpx(r1.v)}</b> (${nf((r1.v / s1.v - 1) * 100, 1)}% de ancho). ` : '';
  mid += `Con un ATR de ${nf(ap * 100, 1)}% por ${wk ? 'semana' : 'rueda'}, un stop a menos de ${nf(ap * 150, 1)}% suele saltar por ruido.`;
  let ewTxt = '';
  if (ew && ew.best) { const b = ew.best, tg = b.targets.slice(0, 2).map(t => fpx(t.p)).join(' / ');
    ewTxt = `Elliott (${wk ? 'semanal' : 'diario'}): ${b.pattern}, onda ${b.cur} en curso (${b.curDir})${tg ? `, objetivos ${tg}` : ''}${b.inval ? `, se invalida en ${fpx(b.inval)}` : ''}.`; }
  return { up, dn, mid, ewTxt };
}

// ---- gráfico de velas con RSI y MACD ----
const NS = 'http://www.w3.org/2000/svg';
function el(svg, tag, at) { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); svg.appendChild(e); return e; }
function niceTicks(min, max, count) { const span = max - min, step0 = span / count, mag = 10 ** Math.floor(Math.log10(step0)), err = step0 / mag; const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag; const t = []; for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) t.push(v); return t; }
function chart(svg, tip, R, I, o) {
  const W = Math.max(360, Math.round(svg.parentNode.clientWidth || 760)), N = R.length, start = Math.max(0, N - o.n), idx = []; for (let i = start; i < N; i++) idx.push(i);
  const mL = 6, mR = 66, H1 = 330, H2 = 80, H3 = 90, gap = 16, top = 8, bot = 22, H = top + H1 + gap + H2 + gap + H3 + bot;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H); svg.innerHTML = '';
  const pw = W - mL - mR, bw = pw / idx.length, x = i => mL + (i - start + 0.5) * bw, LOGY = !!o.log;
  let lo = Infinity, hi = -Infinity;
  for (const i of idx) { lo = Math.min(lo, R[i].l); hi = Math.max(hi, R[i].h); for (const k of ['sma20', 'sma50', 'sma200']) if (I[k][i] != null) { lo = Math.min(lo, I[k][i]); hi = Math.max(hi, I[k][i]); } }
  const span = hi - lo, inR = v => v > lo - span * 0.35 && v < hi + span * 0.35;
  const lv = (o.levels || []).filter(l => inR(l.v)), ewL = [];
  if (o.ew) { for (const t of o.ew.targets || []) if (inR(t.p)) ewL.push({ v: t.p, kind: 'T' }); if (o.ew.inval != null && inR(o.ew.inval)) ewL.push({ v: o.ew.inval, kind: 'X' }); }
  for (const l of lv.concat(ewL)) { lo = Math.min(lo, l.v); hi = Math.max(hi, l.v); }
  const tY = v => LOGY ? Math.log(v) : v; let tlo = tY(lo), thi = tY(hi); const pad = (thi - tlo) * 0.05 || 1; tlo -= pad; thi += pad;
  const y1 = v => top + H1 - (tY(v) - tlo) / (thi - tlo) * H1, p2 = top + H1 + gap, y2 = v => p2 + H2 - v / 100 * H2, p3 = p2 + H2 + gap;
  let mx = 1e-12; for (const i of idx) mx = Math.max(mx, Math.abs(I.macd[i]), Math.abs(I.sig[i]), Math.abs(I.hist[i])); mx *= 1.1; const y3 = v => p3 + H3 / 2 - v / mx * (H3 / 2);
  const yt = LOGY ? (() => { const a = [], l2 = Math.exp(tlo), h2 = Math.exp(thi); for (let e = Math.floor(Math.log10(l2)); e <= Math.ceil(Math.log10(h2)); e++) for (const m of [1, 2, 5]) { const v = m * 10 ** e; if (v >= l2 && v <= h2) a.push(v); } return a.length >= 3 ? a : niceTicks(l2, h2, 5); })() : niceTicks(tlo, thi, 6);
  for (const t of yt) { el(svg, 'line', { x1: mL, x2: mL + pw, y1: y1(t), y2: y1(t), stroke: 'var(--grid)' }); el(svg, 'text', { x: mL + pw + 6, y: y1(t) + 4, class: 'gl' }).textContent = fpx(t); }
  for (const t of [30, 50, 70]) { el(svg, 'line', { x1: mL, x2: mL + pw, y1: y2(t), y2: y2(t), stroke: t === 50 ? 'var(--grid)' : 'var(--axis)', 'stroke-dasharray': t === 50 ? '' : '3 3' }); el(svg, 'text', { x: mL + pw + 6, y: y2(t) + 4 }).textContent = t; }
  el(svg, 'line', { x1: mL, x2: mL + pw, y1: y3(0), y2: y3(0), stroke: 'var(--axis)' });
  el(svg, 'text', { x: mL + 4, y: p2 + 11 }).textContent = 'RSI 14'; el(svg, 'text', { x: mL + 4, y: p3 + 11 }).textContent = 'MACD 12/26/9';
  if (LOGY) el(svg, 'text', { x: mL + 4, y: top + 12 }).textContent = 'Escala logarítmica';
  const months = idx.length * (o.weekly ? 12 / 52 : 12 / 252), every = months > 60 ? 12 : months > 30 ? 6 : months > 14 ? 3 : months > 7 ? 2 : 1;
  let pm = ''; for (const i of idx) { const d = new Date(R[i].t * 86400000), m = d.getUTCFullYear() + '-' + d.getUTCMonth(), mm = d.getUTCMonth();
    if (m !== pm && i !== start && mm % every === 0) { el(svg, 'line', { x1: x(i), x2: x(i), y1: top, y2: p3 + H3, stroke: 'var(--grid)' }); el(svg, 'text', { x: x(i), y: H - 6, 'text-anchor': 'middle' }).textContent = every >= 12 ? d.getUTCFullYear() : MES[mm] + (mm === 0 ? ' ' + String(d.getUTCFullYear()).slice(2) : ''); }
    pm = m; }
  const fade = o.ew ? 0.55 : 1;
  for (const l of lv) el(svg, 'line', { x1: mL, x2: mL + pw, y1: y1(l.v), y2: y1(l.v), stroke: l.t === 'S' ? 'var(--upText)' : 'var(--downText)', 'stroke-dasharray': l.dyn ? '2 4' : '6 4', 'stroke-width': 1.25, opacity: 0.85 });
  for (const l of ewL) el(svg, 'line', { x1: mL, x2: mL + pw, y1: y1(l.v), y2: y1(l.v), stroke: l.kind === 'T' ? 'var(--s1)' : 'var(--ink2)', 'stroke-dasharray': l.kind === 'T' ? '2 3' : '8 4', 'stroke-width': l.kind === 'T' ? 1.25 : 1.75 });
  const cw = Math.max(1, Math.min(10, bw * 0.65));
  for (const i of idx) { const r = R[i], up = r.c >= r.o, col = up ? 'var(--up)' : 'var(--down)';
    el(svg, 'line', { x1: x(i), x2: x(i), y1: y1(r.h), y2: y1(r.l), stroke: col, 'stroke-width': 1, opacity: fade });
    const a = y1(Math.max(r.o, r.c)), b = y1(Math.min(r.o, r.c)); el(svg, 'rect', { x: x(i) - cw / 2, y: a, width: cw, height: Math.max(1, b - a), fill: col, opacity: fade }); }
  const path = (arr, yf) => { let d = ''; for (const i of idx) { if (arr[i] == null) continue; d += (d ? 'L' : 'M') + x(i).toFixed(1) + ',' + yf(arr[i]).toFixed(1); } return d; };
  const so = o.ew ? 0.35 : 1;
  el(svg, 'path', { d: path(I.sma20, y1), fill: 'none', stroke: 'var(--s1)', 'stroke-width': 1.75, opacity: so });
  el(svg, 'path', { d: path(I.sma50, y1), fill: 'none', stroke: 'var(--s2)', 'stroke-width': 1.75, opacity: so });
  el(svg, 'path', { d: path(I.sma200, y1), fill: 'none', stroke: 'var(--s7)', 'stroke-width': 1.75, opacity: so });
  el(svg, 'path', { d: path(I.rsi, y2), fill: 'none', stroke: 'var(--s1)', 'stroke-width': 1.5 });
  const hw = Math.max(1, bw * 0.6); for (const i of idx) { const h = I.hist[i]; el(svg, 'rect', { x: x(i) - hw / 2, y: Math.min(y3(0), y3(h)), width: hw, height: Math.max(0.5, Math.abs(y3(h) - y3(0))), fill: h >= 0 ? 'var(--up)' : 'var(--down)', opacity: 0.55 }); }
  el(svg, 'path', { d: path(I.macd, y3), fill: 'none', stroke: 'var(--s1)', 'stroke-width': 1.5 });
  el(svg, 'path', { d: path(I.sig, y3), fill: 'none', stroke: 'var(--s2)', 'stroke-width': 1.5 });
  if (o.ew && o.ew.points) { const P = o.ew.points.filter(p => p.i >= start);
    if (P.length) { el(svg, 'path', { d: P.map((p, j) => (j ? 'L' : 'M') + x(p.i).toFixed(1) + ',' + y1(p.p).toFixed(1)).join(''), fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2, 'stroke-linejoin': 'round' });
      const all = o.ew.points, lastP = all[all.length - 1];
      P.forEach(p => { const k = all.indexOf(p), nx = all[k + 1], pv = all[k - 1], isHi = (nx && nx.p < p.p) || (!nx && pv && pv.p < p.p);
        el(svg, 'circle', { cx: x(p.i), cy: y1(p.p), r: 4, fill: 'var(--surface)', stroke: 'var(--ink)', 'stroke-width': 2 });
        if (p.label) el(svg, 'text', { x: x(p.i), y: y1(p.p) + (isHi ? -10 : 18), 'text-anchor': 'middle', style: 'font-size:13px;font-weight:700;fill:var(--ink);paint-order:stroke;stroke:var(--surface);stroke-width:4px' }).textContent = p === lastP ? `(${p.label})` : p.label; }); } }
  // etiquetas de precio a la derecha
  const lc = R[N - 1].c, tags = lv.map(l => ({ v: l.v, y: y1(l.v), kind: l.t })).concat(ewL.map(l => ({ v: l.v, y: y1(l.v), kind: l.kind }))); tags.push({ v: lc, y: y1(lc), kind: 'LAST' });
  tags.sort((a, b) => a.y - b.y); for (let k = 1; k < tags.length; k++) if (tags[k].y - tags[k - 1].y < 17) tags[k].y = tags[k - 1].y + 17;
  for (let k = tags.length - 2; k >= 0; k--) if (tags[k].y > tags[k + 1].y - 17) tags[k].y = tags[k + 1].y - 17;
  const tcol = { S: 'var(--upText)', R: 'var(--downText)', T: 'var(--s1)', X: 'var(--ink2)' };
  for (const t of tags) { const txt = (t.kind === 'X' ? '✕ ' : '') + fpx(t.v);
    if (t.kind === 'LAST') { el(svg, 'rect', { x: mL + pw + 1, y: t.y - 8, width: mR - 2, height: 16, rx: 3, fill: 'var(--ink)' }); el(svg, 'text', { x: mL + pw + 6, y: t.y + 4, style: 'fill:var(--surface);font-weight:600' }).textContent = txt; }
    else { el(svg, 'rect', { x: mL + pw + 1, y: t.y - 8, width: mR - 2, height: 16, rx: 3, fill: 'var(--surface)', stroke: tcol[t.kind] }); el(svg, 'text', { x: mL + pw + 6, y: t.y + 4, style: `fill:${tcol[t.kind]};font-weight:600` }).textContent = txt; } }
  svg.querySelectorAll('text.gl').forEach(e => { const yy = +e.getAttribute('y') - 4; if (tags.some(t => Math.abs(t.y - yy) < 14)) e.remove(); });
  // cruz y valores al pasar el mouse
  const cross = el(svg, 'line', { x1: 0, x2: 0, y1: top, y2: p3 + H3, stroke: 'var(--ink2)', 'stroke-dasharray': '2 3', visibility: 'hidden' });
  const hit = el(svg, 'rect', { x: mL, y: top, width: pw, height: p3 + H3 - top, fill: 'transparent' }), dec = lc >= 1000 ? 0 : lc >= 100 ? 1 : 2;
  hit.addEventListener('mousemove', ev => { const rb = svg.getBoundingClientRect(), sc = W / rb.width, px = (ev.clientX - rb.left) * sc; let i = start + Math.floor((px - mL) / bw); i = Math.max(start, Math.min(N - 1, i));
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
    const r = R[i], Rw = (k, v) => `<div class="r">${k}<b>${v}</b></div>`;
    tip.innerHTML = `<div class="d">${o.weekly ? 'Semana al ' : ''}${fd(r.t)}</div>${Rw('Apertura', nf(r.o, dec))}${Rw('Máximo', nf(r.h, dec))}${Rw('Mínimo', nf(r.l, dec))}${Rw('Cierre', nf(r.c, dec))}${Rw(o.weekly ? 'Var. semana' : 'Var. día', i > 0 ? pc(r.c / R[i - 1].c - 1) : '–')}${Rw('Volumen', r.v.toLocaleString('es-AR'))}${Rw('SMA 20 / 50', nf(I.sma20[i], dec) + ' / ' + nf(I.sma50[i], dec))}${Rw('SMA 200', nf(I.sma200[i], dec))}${Rw('RSI 14', nf(I.rsi[i], 1))}${Rw('MACD / hist.', nf(I.macd[i], dec) + ' / ' + nf(I.hist[i], dec))}`;
    tip.style.display = 'block'; const tw = tip.offsetWidth, cx = x(i) / sc; let tx = cx + 14; if (tx + tw > rb.width) tx = cx - tw - 14; tip.style.left = tx + 'px'; tip.style.top = Math.max(0, ev.clientY - rb.top - 60) + 'px'; });
  hit.addEventListener('mouseleave', () => { tip.style.display = 'none'; cross.setAttribute('visibility', 'hidden'); });
}

// análisis completo de una serie: diario (2 años de niveles) o semanal (todo el historial)
function analyze(s, tf) {
  const D = rowsOf(s), wk = tf === 'W', R = wk ? weekly(D) : D, I = calc(R), lb = wk ? R.length : Math.min(R.length, 504);
  const L = levels(R, I, lb, wk);
  return { R, I, wk, L, S: structure(R, I, lb, wk), sum: summary(R, I, wk), ind: indicators(R, I, wk) };
}
return { analyze, chart, scenarios, rowsOf, weekly, calc, fpx };
})();
