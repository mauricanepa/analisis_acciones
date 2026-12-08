'use strict';
// =====================================================================
// Ondas de Elliott para el screener: el mismo motor que los reportes de
// GGAL/YPF (fuentes/motor.js) pero sin estado global, para cualquier serie.
// - zigzag con varios umbrales, variantes "sigue" / "giró"
// - familias: impulso, impulso + A-B-C, A-B-C, A-B-C + impulso
// - reglas duras, pautas de Fibonacci, puntaje, objetivos e invalidación
// - sesgo de cada conteo según la onda en curso y su avance, y sesgo
//   combinado diario + semanal ponderado por puntaje
// - validación histórica walk-forward (sin mirar el futuro)
// =====================================================================
const EWQ = (() => {
const THR = { D: [0.10, 0.15, 0.20, 0.30, 0.45], W: [0.15, 0.25, 0.35, 0.50, 0.75, 1.00] };
const FAM = {
  IMP: { labels: ['1', '2', '3', '4', '5'], kmin: 3, kmax: 5 },
  IMPABC: { labels: ['1', '2', '3', '4', '5', 'A', 'B', 'C'], kmin: 6, kmax: 8 },
  ABC: { labels: ['A', 'B', 'C'], kmin: 3, kmax: 3 },
  ABCIMP: { labels: ['A', 'B', 'C', '1', '2', '3', '4', '5'], kmin: 4, kmax: 8 }
};
const nf = (x, d) => x.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
const dayStr = d => new Date(d * 86400000).toISOString().slice(0, 10);

// filas {h,l,c,t} desde una serie del screener; semanal = agrupada por semana (lunes a viernes)
function rowsOf(s, upto) { const n = upto == null ? s.c.length : upto + 1, o = []; for (let i = 0; i < n; i++) o.push({ h: s.h[i], l: s.l[i], c: s.c[i], t: s.t[i] }); return o; }
function weekly(rows) { const o = []; let wk = null;
  for (const r of rows) { const k = Math.floor((r.t + 3) / 7); if (k !== wk) { o.push({ h: r.h, l: r.l, c: r.c, t: r.t }); wk = k; } else { const w = o[o.length - 1]; if (r.h > w.h) w.h = r.h; if (r.l < w.l) w.l = r.l; w.c = r.c; w.t = r.t; } }
  return o; }

function zigzag(rows, pct) {
  const piv = []; let dir = 0, extI = 0, hiI = 0, loI = 0;
  for (let i = 1; i < rows.length; i++) {
    if (dir === 0) {
      if (rows[i].h > rows[hiI].h) hiI = i; if (rows[i].l < rows[loI].l) loI = i;
      if (rows[hiI].h / rows[loI].l - 1 >= pct) { if (loI < hiI) { piv.push({ i: loI, p: rows[loI].l }); dir = 1; extI = hiI; } else { piv.push({ i: hiI, p: rows[hiI].h }); dir = -1; extI = loI; } }
      continue;
    }
    if (dir === 1) { if (rows[i].h >= rows[extI].h) extI = i; else if (rows[extI].h / rows[i].l - 1 >= pct) { piv.push({ i: extI, p: rows[extI].h }); dir = -1; extI = i; } }
    else { if (rows[i].l <= rows[extI].l) extI = i; else if (rows[i].h / rows[extI].l - 1 >= pct) { piv.push({ i: extI, p: rows[extI].l }); dir = 1; extI = i; } }
  }
  if (dir !== 0) piv.push({ i: extI, p: dir === 1 ? rows[extI].h : rows[extI].l, tent: true });
  return piv;
}
function fibScore(r, targets) { let b = 0; for (const t of targets) b = Math.max(b, Math.exp(-(Math.log(r / t) ** 2) / (2 * 0.12 ** 2))); return b; }

function ewCount(rows, LOG, thr, variant, pts, fam, light) {
  const V = p => LOG ? Math.log(p) : p, IV = v => LOG ? Math.exp(v) : v;
  const k = pts.length - 1, F = FAM[fam], labels = F.labels.slice(0, k);
  const seg = []; for (let j = 0; j < k; j++) seg.push({ a: V(pts[j].p), b: V(pts[j + 1].p), L: Math.abs(V(pts[j + 1].p) - V(pts[j].p)), lab: labels[j] });
  const up0 = pts[1].p > pts[0].p;
  const rules = [], guides = []; let invalid = false;
  const rule = (name, state) => { rules.push({ name, state }); if (state === false) invalid = true; };
  const live = k - 1, impStart = fam === 'ABCIMP' ? 3 : 0, hasImp = fam !== 'ABC' && k > impStart;
  if (hasImp) {
    const s = j => seg[impStart + j], n = k - impStart, bull = fam === 'ABCIMP' ? !up0 : up0, beyond = (x, y) => bull ? x > y : x < y;
    if (n >= 2) rule('Onda 2 no retrocede más del 100% de la onda 1', s(1).L < s(0).L);
    if (n >= 3) { const ok = beyond(s(2).b, s(1).a); rule('Onda 3 supera el final de la onda 1', ok ? true : (impStart + 2 === live ? 'pend' : false)); }
    if (n >= 4) rule('Onda 4 no se superpone con la onda 1', beyond(s(3).b, s(0).b));
    if (n >= 5) {
      const L1 = s(0).L, L3 = s(2).L, L5 = s(4).L, isLive = impStart + 4 === live;
      if (L3 < L1) rule('Onda 3 no es la más corta', L5 < L3 ? (isLive ? 'pend' : true) : false); else rule('Onda 3 no es la más corta', true);
      const trunc = beyond(s(4).b, s(2).b); rule('Onda 5 supera el final de la onda 3 (sin truncamiento)', trunc ? true : (isLive ? 'pend' : 'warn'));
    }
    if (n >= 3) guides.push({ name: 'Retroceso onda 2 (ideal 50–61,8%)', r: s(1).L / s(0).L, sc: fibScore(s(1).L / s(0).L, [0.5, 0.618]) });
    if (n >= 4) guides.push({ name: 'Onda 3 / onda 1 (ideal 1,618 o 2,618)', r: s(2).L / s(0).L, sc: fibScore(s(2).L / s(0).L, [1.618, 2.618]) });
    if (n >= 5) { guides.push({ name: 'Retroceso onda 4 (ideal 23,6–38,2%)', r: s(3).L / s(2).L, sc: fibScore(s(3).L / s(2).L, [0.236, 0.382]) });
      const a2 = s(1).L / s(0).L, a4 = s(3).L / s(2).L; guides.push({ name: 'Alternancia ondas 2 y 4', r: a2 / a4, sc: Math.min(1, Math.abs(a2 - a4) / 0.3) }); }
    if (n >= 6) guides.push({ name: 'Onda 5 / onda 1 (ideal 0,618, 1 o 1,618)', r: s(4).L / s(0).L, sc: fibScore(s(4).L / s(0).L, [0.618, 1, 1.618]) });
  }
  const cStart = fam === 'IMPABC' ? 5 : (fam === 'ABC' || fam === 'ABCIMP') ? 0 : -1;
  let ctype = '';
  if (cStart >= 0 && k > cStart + 1) {
    const A = seg[cStart], B = seg[cStart + 1], rb = B.L / A.L, bLive = cStart + 1 === live;
    rule('Onda B no retrocede más del 138,2% de A', rb <= 1.382);
    ctype = rb < 0.9 ? 'zigzag' : rb <= 1 ? 'plana regular' : 'plana expandida';
    if (k > cStart + 2) {
      const C = seg[cStart + 2], cLive = cStart + 2 === live, dirA = A.b < A.a, pastA = dirA ? C.b < A.b : C.b > A.b;
      if (ctype === 'zigzag') rule('Onda C supera el final de A (zigzag)', pastA ? true : (cLive ? 'pend' : false));
      if (!cLive || fam === 'ABCIMP') guides.push({ name: 'Onda C / onda A (ideal 1 o 1,618)', r: C.L / A.L, sc: fibScore(C.L / A.L, [1, 1.618, 0.618]) });
    }
    if (!bLive) guides.push({ name: ctype === 'zigzag' ? 'Retroceso onda B (ideal 50–61,8%)' : 'Onda B / onda A (plana: 90–138%)', r: rb, sc: ctype === 'zigzag' ? fibScore(rb, [0.5, 0.618]) : 1 });
    if (fam === 'ABC') { const prev = pts.prev; if (prev) { const Pm = Math.abs(V(pts[0].p) - V(prev.p)), endC = k > 2 ? seg[2].b : seg[k - 1].b, ret = Math.abs(endC - V(pts[0].p)) / Pm;
      rule('La corrección no supera el inicio del tramo que corrige', ret < 1); } }
  }
  const allP = pts.map(p => p.p), st = pts[0].p, isMax = st >= Math.max(...allP), isMin = st <= Math.min(...allP);
  rule('El inicio del patrón es el extremo de todo el recorrido', (fam === 'IMP' || fam === 'IMPABC') ? (up0 ? isMin : isMax) : fam === 'ABC' ? (up0 ? isMin : isMax) : true);
  const gAvg = guides.length ? guides.reduce((a, g) => a + g.sc, 0) / guides.length : 0.4;
  const warn = rules.filter(r => r.state === 'warn').length;
  const score = invalid ? 0 : Math.max(0, Math.min(1, gAvg * (0.55 + 0.09 * Math.min(guides.length, 5)) - 0.1 * warn));
  const cur = seg[live], curLab = cur.lab;

  // ---- sesgo: hacia dónde debería ir el precio según este conteo (+1 alcista … −1 bajista) ----
  // impulso: 1 y 3 a favor; 2 y 4 son correcciones que deberían retomar el impulso; 5 a favor pero cerca del final.
  // corrección: A y B anticipan una C en contra; C avanzada anticipa el fin de la corrección.
  const impBull = fam === 'ABCIMP' ? !up0 : up0, sI = impBull ? 1 : -1;
  const prog = (j, ref) => seg[j].L / Math.max(1e-12, seg[ref].L);
  let bias = 0, why = '';
  if (fam === 'IMP' || fam === 'ABCIMP' || (fam === 'IMPABC' && live <= 4)) {
    const j = live - impStart;  // posición dentro del impulso
    if (j === 0) { bias = 0.5 * sI; why = 'onda 1 en curso'; }
    else if (j === 2) { const p = prog(live, impStart); bias = (p < 1.618 ? 1 : 0.5) * sI; why = p < 1.618 ? 'onda 3 en curso, con recorrido' : 'onda 3 ya extendida'; }
    else if (j === 4) { const p = prog(live, impStart); bias = (p < 0.618 ? 0.5 : 0.1) * sI; why = p < 0.618 ? 'onda 5 en curso' : 'onda 5 madura: fin de impulso cerca'; }
    else if (j === 1 || j === 3) { const p = prog(live, live - 1), deep = j === 1 ? p >= 0.382 : p >= 0.236; bias = (deep ? 0.6 : 0.3) * sI; why = `corrección en onda ${j + 1}${deep ? ' en zona de compra' : ', puede profundizar'}`; }
  } else {
    // A-B-C (en IMPABC corrige el impulso; en ABC corrige el tramo previo)
    const a0 = fam === 'IMPABC' ? 5 : 0, dA = seg[a0].b > seg[a0].a ? 1 : -1, j = live - a0;
    if (j === 0) { bias = 0.6 * dA; why = 'onda A en curso'; }
    else if (j === 1) { bias = 0.5 * dA; why = 'rebote B: falta la C'; }
    else { const p = prog(live, a0); bias = p < 0.8 ? 0.5 * dA : -0.4 * dA; why = p < 0.8 ? 'onda C en curso' : 'onda C avanzada: fin de corrección cerca'; }
  }
  if (light) return { valid: !invalid, score, bias, cur: curLab };

  const tgt = []; let inval = null; const P = (base, dist, sign) => IV(base + sign * dist), sg = j => seg[j];
  if (curLab === '2') { const w1 = sg(live - 1); [0.5, 0.618].forEach(r => tgt.push({ r: `${nf(r * 100, 1)}% de la 1`, p: P(w1.b, r * w1.L, w1.b > w1.a ? -1 : 1) })); inval = pts[live - 1].p; }
  if (curLab === '3') { const w1 = sg(live - 2); [1, 1.618].forEach(r => tgt.push({ r: `${nf(r, 3)} × onda 1`, p: P(cur.a, r * w1.L, w1.b > w1.a ? 1 : -1) })); inval = pts[live - 2].p; }
  if (curLab === '4') { const w3 = sg(live - 1); [0.236, 0.382, 0.5].forEach(r => tgt.push({ r: `${nf(r * 100, 1)}% de la 3`, p: P(w3.b, r * w3.L, w3.b > w3.a ? -1 : 1) })); inval = pts[live - 2].p; }
  if (curLab === '5') { const w1 = sg(live - 4), d = w1.b > w1.a ? 1 : -1; tgt.push({ r: 'onda 5 = 0,618 × onda 1', p: P(cur.a, 0.618 * w1.L, d) }); tgt.push({ r: 'onda 5 = onda 1', p: P(cur.a, w1.L, d) }); inval = pts[live - 3].p; }
  if (curLab === 'A' && fam === 'IMPABC') { const tot = Math.abs(seg[4].b - seg[0].a), d = seg[4].b > seg[0].a ? -1 : 1; [0.382, 0.5, 0.618].forEach(r => tgt.push({ r: `${nf(r * 100, 1)}% del impulso`, p: P(seg[4].b, r * tot, d) })); }
  if (curLab === 'B') { const A = sg(live - 1), d = A.b > A.a ? -1 : 1; [0.5, 0.618].forEach(r => tgt.push({ r: `${nf(r * 100, 1)}% de A`, p: P(A.b, r * A.L, d) })); inval = IV(A.b + d * 1.382 * A.L); }
  if (curLab === 'C') { const A = sg(live - 2), d = A.b > A.a ? 1 : -1; [1, 1.618].forEach(r => tgt.push({ r: `C = ${nf(r, 3)} × A`, p: P(cur.a, r * A.L, d) })); const B = sg(live - 1); inval = IV(B.a + (B.b > B.a ? 1 : -1) * 1.382 * A.L); }
  if (curLab === '1') { inval = pts[live].p; if (fam === 'ABCIMP') { const tot = Math.abs(seg[2].b - seg[0].a), d = seg[2].b > seg[0].a ? -1 : 1; [0.382, 0.5, 0.618].forEach(r => tgt.push({ r: `${nf(r * 100, 1)}% de toda la A-B-C`, p: P(seg[2].b, r * tot, d) })); } }
  for (let j = tgt.length - 1; j >= 0; j--) if (!(tgt[j].p > 0)) tgt.splice(j, 1);
  const dirTxt = impBull ? 'alcista' : 'bajista';
  const pattern = fam === 'IMP' ? `Impulso ${dirTxt}` : fam === 'IMPABC' ? `Impulso ${dirTxt} completo + corrección` : fam === 'ABC' ? `Corrección A-B-C ${up0 ? 'alcista' : 'bajista'}${ctype ? ' (' + ctype + ')' : ''}` : `Corrección A-B-C${ctype ? ' (' + ctype + ')' : ''} + nuevo impulso ${dirTxt}`;
  return { thr, variant, fam, pattern, ctype, k, valid: !invalid, score, bias, why, rules, guides, targets: tgt, inval,
    cur: curLab, curDir: cur.b > cur.a ? 'sube' : 'baja',
    points: pts.map((p, j) => ({ i: p.i, p: p.p, label: j === 0 ? (fam === 'ABC' || fam === 'ABCIMP' ? '' : '0') : labels[j - 1], d: dayStr(rows[p.i].t) })) };
}

function run(rows, LOG, tf, light) {
  const last = rows.length - 1, out = [], seen = new Map();
  for (const thr of THR[tf]) {
    const piv = zigzag(rows, thr); if (piv.length < 3) continue;
    const variants = [{ name: 'sigue', pts: piv }], tp = piv[piv.length - 1];
    if (tp.i < last) variants.push({ name: 'giró', pts: piv.concat([{ i: last, p: rows[last].c, now: true }]) });
    for (const v of variants) { const Pt = v.pts, m = Pt.length;
      for (let s = Math.max(0, m - 9); s <= m - 4; s++) { const k = m - 1 - s;
        for (const fam in FAM) { const F = FAM[fam]; if (k < F.kmin || k > F.kmax) continue;
          const key = fam + '|' + Pt.slice(s).map(p => p.i).join(',');
          if (seen.has(key)) { if (!light) seen.get(key).thrs.push(thr); continue; }
          const pts = Pt.slice(s); pts.prev = s > 0 ? Pt[s - 1] : null;
          const c = ewCount(rows, LOG, thr, v.name, pts, fam, light); c.thrs = [thr]; seen.set(key, c); out.push(c); } } }
  }
  return out.filter(c => c.valid && c.score > 0).sort((a, b) => b.score - a.score);
}
// sesgo de un marco temporal: promedio de los mejores conteos ponderado por puntaje;
// la confianza combina la calidad del mejor conteo con el acuerdo entre conteos
function summarize(counts) {
  const top = counts.slice(0, 6); if (!top.length) return { bias: 0, conf: 0, n: 0, best: null, top: [] };
  let sw = 0, sb = 0, sa = 0; for (const c of top) { sw += c.score; sb += c.score * c.bias; sa += c.score * Math.abs(c.bias); }
  const bias = sb / sw, agree = sa ? Math.abs(sb) / sa : 0;
  return { bias, conf: Math.min(1, top[0].score / 0.7) * agree, agree, n: counts.length, best: top[0], top };
}
function combine(D, W) { const wD = 0.6 * D.conf, wW = 0.4 * W.conf, w = wD + wW;
  const bias = w ? (wD * D.bias + wW * W.bias) / w : 0, conf = 0.6 * D.conf + 0.4 * W.conf;
  return { bias, conf, signal: bias * conf }; }

// análisis completo al último dato
function analyze(s) {
  const rD = rowsOf(s), rW = weekly(rD);
  const D = summarize(run(rD, false, 'D')), W = summarize(run(rW, true, 'W'));
  const cmb = combine(D, W), last = s.c[s.c.length - 1];
  // objetivo e invalidación del mejor conteo diario que coincide con el sesgo
  const ref = [D.best, W.best].find(c => c && Math.sign(c.bias) === Math.sign(cmb.bias) && c.bias !== 0) || D.best;
  let up = null, down = null;
  if (ref) { const dir = Math.sign(ref.bias) || 1, tg = ref.targets.map(t => t.p / last - 1).filter(x => x * dir > 0.005).sort((a, b) => Math.abs(a) - Math.abs(b));
    up = tg.length ? tg[0] : null; down = ref.inval ? ref.inval / last - 1 : null; }
  return { D, W, ...cmb, ref, toTarget: up, toInval: down, rr: up != null && down != null && Math.sign(up) !== Math.sign(down) && down !== 0 ? Math.abs(up / down) : null };
}
// señal con datos hasta el índice i (para el backtest): versión liviana sin objetivos
function signalAt(s, i) {
  const rD = rowsOf(s, i), rW = weekly(rD);
  return combine(summarize(run(rD, false, 'D', true)), summarize(run(rW, true, 'W', true))).signal;
}
// validación walk-forward: cada `step` ruedas, señal con datos hasta ese día y retorno de las 20/60 ruedas siguientes
function backtest(series, step = 15, from = 300, onDone, onProg) {
  const ev = []; const jobs = []; series.forEach((s, a) => { for (let i = Math.max(from, s.c.length - 756); i < s.c.length - 20; i += step) jobs.push([a, i]); });
  let j = 0; const t0 = Date.now();
  (function chunk() { const tEnd = Date.now() + 40;
    while (j < jobs.length && Date.now() < tEnd) { const [a, i] = jobs[j++], s = series[a], c = s.c;
      ev.push({ a, sig: signalAt(s, i), f20: c[i + 20] / c[i] - 1, f60: i + 60 < c.length ? c[i + 60] / c[i] - 1 : null }); }
    if (onProg) onProg(j / jobs.length);
    if (j < jobs.length) setTimeout(chunk, 0); else onDone(stats(ev), Date.now() - t0); })();
}
function backtestSync(series, step = 20, from = 300) { const ev = [], t0 = Date.now();
  series.forEach(s => { const c = s.c; for (let i = Math.max(from, c.length - 756); i < c.length - 20; i += step) ev.push({ sig: signalAt(s, i), f20: c[i + 20] / c[i] - 1, f60: i + 60 < c.length ? c[i + 60] / c[i] - 1 : null }); });
  const r = stats(ev); r.ms = Date.now() - t0; r.step = step;
  r.edge = r.spread60 != null && r.spread60 > 0.01 && r.ic != null && r.ic > 0.02;   // ventaja mínima para pesar en el puntaje
  return r; }
function stats(ev) {
  const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  const grp = f => { const g = ev.filter(f), x20 = g.map(e => e.f20), x60 = g.map(e => e.f60).filter(v => v != null);
    return { n: g.length, avg20: mean(x20), hit20: x20.filter(v => v > 0).length / (x20.length || 1), avg60: x60.length ? mean(x60) : null, hit60: x60.length ? x60.filter(v => v > 0).length / x60.length : null }; };
  const all = grp(() => true);
  const buckets = [['Alcista fuerte (≥ +0,30)', e => e.sig >= 0.3], ['Alcista (+0,10 a +0,30)', e => e.sig >= 0.1 && e.sig < 0.3], ['Neutral (−0,10 a +0,10)', e => Math.abs(e.sig) < 0.1],
    ['Bajista (−0,30 a −0,10)', e => e.sig <= -0.1 && e.sig > -0.3], ['Bajista fuerte (≤ −0,30)', e => e.sig <= -0.3]].map(([name, f]) => ({ name, ...grp(f) }));
  // correlación de rango (Spearman) entre señal y retorno a 60 ruedas
  const pr = ev.filter(e => e.f60 != null), rank = a => { const idx = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]), r = Array(a.length); idx.forEach(([, i], k) => r[i] = k); return r; };
  let ic = null; if (pr.length > 30) { const ra = rank(pr.map(e => e.sig)), rb = rank(pr.map(e => e.f60)), ma = mean(ra), mb = mean(rb); let n = 0, da = 0, db = 0; ra.forEach((v, i) => { n += (v - ma) * (rb[i] - mb); da += (v - ma) ** 2; db += (rb[i] - mb) ** 2; }); ic = n / Math.sqrt(da * db); }
  const bull = grp(e => e.sig >= 0.1), bear = grp(e => e.sig <= -0.1);
  return { n: ev.length, all, buckets, ic, spread60: bull.avg60 != null && bear.avg60 != null ? bull.avg60 - bear.avg60 : null, bull, bear };
}
return { analyze, backtest, backtestSync, weekly, rowsOf, signalAt };
})();
