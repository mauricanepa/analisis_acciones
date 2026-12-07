'use strict';
// Interfaz del screener: arma tablas, tarjetas y gráficos a partir de Q (motor_quant.js)
(() => {
const $ = id => document.getElementById(id);
const nf = (x, d = 2) => x == null || !isFinite(x) ? '–' : x.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
const pc = (x, d = 1) => x == null || !isFinite(x) ? '–' : (x >= 0 ? '+' : '') + nf(x * 100, d) + '%';
const pp = (x, d = 0) => x == null || !isFinite(x) ? '–' : nf(x * 100, d) + '%';
const cls = x => x == null ? '' : x >= 0 ? 'pos' : 'neg';
const px = x => x == null ? '–' : nf(x, x < 1 ? 4 : x < 100 ? 2 : 1);
const MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const A = Q.assets, bySim = new Map(A.map(a => [a.sim, a]));

// ---- encabezado ----
const lastDate = A.reduce((m, a) => a.date > m ? a.date : m, '');
$('meta').textContent = `${A.length} activos analizados (${A.filter(a => a.tipo === 'ARG').length} argentinos, ${A.filter(a => a.tipo === 'CEDEAR').length} CEDEARs, ${A.filter(a => a.tipo === 'ETF').length} ETFs) · precios al ${Q.dayStr ? lastDate : ''} · datos descargados ${Q.D.generado} · CCL de referencia (GGAL) $ ${nf(Q.cclLast, 0)}`;

// ---- tarjetas de perfiles ----
const chip = s => s ? `<span class="chip">${s}</span>` : '';
const tag = a => `<span class="tag t-${a.tipo}">${a.tipo}</span>`;
$('profiles').innerHTML = Q.PROFILES.map(P => `<div class="card prof"><h3>${P.name} <span class="cnt">${P.list.length}</span></h3><p class="note">${P.desc}</p>
  <table class="mini">${P.list.slice(0, 8).map((a, i) => `<tr data-sim="${a.sim}"><td class="rk">${i + 1}</td><td><b>${a.sim}</b> ${tag(a)}${a.partial ? ' <span class="note" title="sin fundamentales: puntaje solo técnico">(solo técnico)</span>' : ''}<div class="why">${P.why(a).map(chip).join('')}</div>${a.flags.length ? `<div class="flag">⚠ ${a.flags.join(' · ')}</div>` : ''}</td><td class="n">${nf(a.score, 0)}</td></tr>`).join('') || '<tr><td class="note">Ningún activo cumple hoy las condiciones.</td></tr>'}</table></div>`).join('');

// ---- ranking general ----
const COLS = [
  ['sim', 'Activo', a => a.sim, a => `<b>${a.sim}</b> ${tag(a)}`],
  ['sector', 'Sector', a => a.sector, a => `<span class="note">${a.sector}</span>`],
  ['last', 'Precio US$', a => a.last, a => px(a.last) + (a.conv ? '*' : '')],
  ['m1', '1 mes', a => a.ret.m1, a => `<span class="${cls(a.ret.m1)}">${pc(a.ret.m1)}</span>`],
  ['m6', '6 meses', a => a.ret.m6, a => `<span class="${cls(a.ret.m6)}">${pc(a.ret.m6)}</span>`],
  ['y1', '1 año', a => a.ret.y1, a => `<span class="${cls(a.ret.y1)}">${pc(a.ret.y1)}</span>`],
  ['vol', 'Vol. anual', a => a.risk.vol60, a => pp(a.risk.vol60)],
  ['dd', 'Desde máx.', a => a.risk.dd.cur, a => `<span class="${a.risk.dd.cur < -0.3 ? 'neg' : ''}">${pc(a.risk.dd.cur, 0)}</span>`],
  ['rsi', 'RSI', a => a.tech.rsi, a => nf(a.tech.rsi, 0)],
  ['trend', 'Tendencia', a => a.trendScore, a => ['▼▼▼', '▼▼△', '▲▲▽', '▲▲▲'][a.trendScore]],
  ['reg', 'Régimen alcista', a => a.hmm.pBull, a => pp(a.hmm.pBull)],
  ['value', 'Valor', a => a.sc.value, a => nf(a.sc.value, 0)],
  ['quality', 'Calidad', a => a.sc.quality, a => nf(a.sc.quality, 0)],
  ['edge', 'Análogos 60d', a => a.analog ? a.analog.avg60 : null, a => a.analog ? `<span class="${cls(a.analog.edge60)}">${pc(a.analog.avg60)}</span>` : '–'],
  ['mc', 'P(sube 60d)', a => a.mc.pUp, a => pp(a.mc.pUp)],
  ['brecha', 'CEDEAR vs prom.', a => a.cedear && a.tipo !== 'ARG' ? a.cedear.dev : null, a => a.cedear && a.tipo !== 'ARG' ? `<span class="${a.cedear.dev < -0.015 ? 'pos' : a.cedear.dev > 0.015 ? 'neg' : ''}">${pc(a.cedear.dev)}</span>` : '–'],
  ['score', 'Puntaje', a => a.score, a => `<b>${nf(a.score, 0)}</b>`]
];
let sortK = 'score', sortDir = -1;
function renderTable() {
  const q = $('fq').value.trim().toUpperCase(), tp = $('ftipo').value, sec = $('fsec').value;
  const rows = A.filter(a => (!q || a.sim.includes(q) || (a.usd || '').includes(q)) && (!tp || a.tipo === tp) && (!sec || a.sector === sec));
  const col = COLS.find(c => c[0] === sortK); rows.sort((x, y) => { const a = col[2](x), b = col[2](y); if (a == null) return 1; if (b == null) return -1; return (a < b ? -1 : a > b ? 1 : 0) * sortDir; });
  $('rank').innerHTML = `<thead><tr>${COLS.map(c => `<th data-k="${c[0]}" class="${c[0] === sortK ? 'sorted' : ''}">${c[1]}${c[0] === sortK ? (sortDir < 0 ? ' ↓' : ' ↑') : ''}</th>`).join('')}</tr></thead><tbody>${rows.map(a => `<tr data-sim="${a.sim}">${COLS.map(c => `<td class="${c[0] === 'sim' || c[0] === 'sector' ? '' : 'n'}">${c[3](a)}</td>`).join('')}</tr>`).join('')}</tbody>`;
  $('rankN').textContent = `${rows.length} activos`;
}
$('fsec').innerHTML = '<option value="">Todos los sectores</option>' + [...new Set(A.map(a => a.sector))].sort().map(s => `<option>${s}</option>`).join('');
['fq', 'ftipo', 'fsec'].forEach(id => $(id).addEventListener('input', renderTable));
$('rank').addEventListener('click', e => { const th = e.target.closest('th'); if (th) { const k = th.dataset.k; sortDir = k === sortK ? -sortDir : -1; sortK = k; renderTable(); return; } });
renderTable();

// ---- pares ----
const PR = Q.pairs.filter(p => p.coint);
$('pairsN').textContent = `${Q.pairs.length} pares del mismo sector probados · ${PR.length} cointegrados al 95% (ADF < −3,37)`;
$('pairs').innerHTML = `<tr><th>Par</th><th>Sector</th><th class="n">Correlación</th><th class="n">ADF</th><th class="n">Cobertura β</th><th class="n">Vida media</th><th class="n">Z-score hoy</th><th>Lectura</th></tr>` +
  PR.sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).map(p => `<tr><td><b>${p.a}</b> / <b>${p.b}</b></td><td class="note">${p.sector}</td><td class="n">${nf(p.corr, 2)}</td><td class="n">${nf(p.adf, 2)}</td><td class="n">${nf(p.hedge, 2)}</td><td class="n">${p.halfLife ? nf(p.halfLife, 0) + ' días' : '–'}</td><td class="n"><b class="${Math.abs(p.z) > 2 ? 'hl' : ''}">${nf(p.z, 2)}</b></td>
  <td>${Math.abs(p.z) < 1 ? '<span class="note">en equilibrio</span>' : p.z > 0 ? `${p.a} caro vs ${p.b}` : `${p.a} barato vs ${p.b}`}${Math.abs(p.z) > 2 ? ' · <b>señal</b>' : ''}</td></tr>`).join('');

// ---- CEDEARs / CCL ----
$('cedN').textContent = `CCL de referencia: $ ${nf(Q.cclLast, 2)} (GGAL, ${Q.cclDate}). La columna clave es "vs su promedio 60d": un valor negativo indica que hoy el CEDEAR cotiza más barato de lo habitual frente a su subyacente. Esa medición no depende del ratio. La brecha absoluta se muestra solo cuando el ratio es confiable.`;
$('ced').innerHTML =`<tr><th>CEDEAR</th><th class="n">Precio BYMA</th><th class="n">Subyacente US$</th><th class="n">Ratio</th><th class="n">CCL implícito</th><th class="n">Brecha vs CCL ref.</th><th class="n">vs su promedio 60d</th><th class="n">Z</th></tr>` +
  Q.cedears.map(a => { const c = a.cedear; return `<tr data-sim="${a.sim}"><td><b>${a.sim}</b> ${tag(a)}</td><td class="n">$ ${nf(c.locLast, 1)}</td><td class="n">${px(a.last)}</td><td class="n">${nf(c.ratio, c.ratio % 1 ? 1 : 0)}${c.ratioInfer ? '<sup title="ratio inferido de los precios">i</sup>' : ''}</td><td class="n">${c.reliable ? '$ ' + nf(c.cclImp, 0) : '<span class="note">verificar ratio</span>'}</td><td class="n">${c.reliable ? pc(c.brecha) : '–'}</td><td class="n"><b class="${c.dev < -0.015 ? 'pos' : c.dev > 0.015 ? 'neg' : ''}">${pc(c.dev)}</b></td><td class="n">${nf(c.brechaZ, 1)}</td></tr>`; }).join('');

// ---- detalle ----
const NS = 'http://www.w3.org/2000/svg';
function svgEl(svg, tag, at) { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); svg.appendChild(e); return e; }
function lineChart(svg, W, H, series, opt = {}) { // series: [{y:[], color, w, dash}] ; x por índice
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = ''; const mL = 6, mR = 56, mT = 8, mB = 20, pw = W - mL - mR, ph = H - mT - mB;
  const all = series.flatMap(s => s.y.filter(v => v != null)).concat(opt.hl ? opt.hl.map(h => h.v) : []); let lo = Math.min(...all), hi = Math.max(...all);
  const LOG = opt.log && lo > 0, T = v => LOG ? Math.log(v) : v; let tl = T(lo), th = T(hi); const pad = (th - tl) * 0.05 || 1; tl -= pad; th += pad;
  const n = Math.max(...series.map(s => s.y.length)), x = i => mL + i / (n - 1) * pw, y = v => mT + ph - (T(v) - tl) / (th - tl) * ph;
  for (let k = 0; k <= 4; k++) { const v = LOG ? Math.exp(tl + (th - tl) * k / 4) : tl + (th - tl) * k / 4; svgEl(svg, 'line', { x1: mL, x2: mL + pw, y1: y(v), y2: y(v), stroke: 'var(--grid)' }); svgEl(svg, 'text', { x: mL + pw + 4, y: y(v) + 4 }).textContent = opt.fmt ? opt.fmt(v) : px(v); }
  if (opt.band) { let d = ''; opt.band.hi.forEach((v, i) => d += (i ? 'L' : 'M') + x(i) + ',' + y(v)); for (let i = opt.band.lo.length - 1; i >= 0; i--) d += 'L' + x(i) + ',' + y(opt.band.lo[i]); svgEl(svg, 'path', { d: d + 'Z', fill: opt.band.color, opacity: opt.band.op || 0.18 }); }
  if (opt.band2) { let d = ''; opt.band2.hi.forEach((v, i) => d += (i ? 'L' : 'M') + x(i) + ',' + y(v)); for (let i = opt.band2.lo.length - 1; i >= 0; i--) d += 'L' + x(i) + ',' + y(opt.band2.lo[i]); svgEl(svg, 'path', { d: d + 'Z', fill: opt.band2.color, opacity: 0.3 }); }
  if (opt.hband) svgEl(svg, 'rect', { x: mL, width: pw, y: y(opt.hband.hi), height: Math.max(1, y(opt.hband.lo) - y(opt.hband.hi)), fill: opt.hband.color, opacity: 0.12 });
  (opt.hl || []).forEach(h => { svgEl(svg, 'line', { x1: mL, x2: mL + pw, y1: y(h.v), y2: y(h.v), stroke: h.color, 'stroke-dasharray': '5 4', 'stroke-width': 1.25 }); svgEl(svg, 'text', { x: mL + 4, y: y(h.v) - 4, style: `fill:${h.color};font-weight:600` }).textContent = h.label; });
  series.forEach(s => { let d = ''; s.y.forEach((v, i) => { if (v == null) return; d += (d ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1); }); svgEl(svg, 'path', { d, fill: 'none', stroke: s.color, 'stroke-width': s.w || 1.75, 'stroke-dasharray': s.dash || '' }); });
  if (opt.xlab) opt.xlab.forEach(([i, t]) => svgEl(svg, 'text', { x: x(i), y: H - 5, 'text-anchor': 'middle' }).textContent = t);
}
function bars(svg, W, H, vals, labels, opt = {}) { svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = ''; const mT = 10, mB = 22, ph = H - mT - mB, n = vals.length, bw = W / n;
  const mx = Math.max(...vals.map(v => Math.abs(v || 0)), 1e-9), y0 = mT + ph / 2, sc = ph / 2 / mx; svgEl(svg, 'line', { x1: 0, x2: W, y1: y0, y2: y0, stroke: 'var(--axis)' });
  vals.forEach((v, i) => { if (v == null) return; svgEl(svg, 'rect', { x: i * bw + bw * 0.2, width: bw * 0.6, y: v >= 0 ? y0 - v * sc : y0, height: Math.max(1, Math.abs(v) * sc), rx: 2, fill: opt.hiIdx === i ? 'var(--s1)' : v >= 0 ? 'var(--up)' : 'var(--down)', opacity: opt.hiIdx === i ? 1 : 0.7 });
    svgEl(svg, 'text', { x: i * bw + bw / 2, y: H - 6, 'text-anchor': 'middle', style: opt.hiIdx === i ? 'font-weight:700;fill:var(--ink)' : '' }).textContent = labels[i];
    svgEl(svg, 'text', { x: i * bw + bw / 2, y: v >= 0 ? y0 - v * sc - 3 : y0 + Math.abs(v) * sc + 11, 'text-anchor': 'middle', style: 'font-size:10px' }).textContent = nf(v * 100, 1); }); }

function kv(rows) { return `<table class="kv">${rows.filter(Boolean).map(([k, v, n]) => `<tr><td>${k}</td><td class="n">${v}</td>${n != null ? `<td class="note">${n}</td>` : ''}</tr>`).join('')}</table>`; }
function showDetail(sim) {
  const a = bySim.get(sim); if (!a) return; const s = a.s, n = s.c.length, k0 = Math.max(0, n - 504), I = a.I, f = a.fund, mNow = new Date(s.t.at(-1) * 86400000).getUTCMonth();
  $('detail').style.display = '';
  const bt = Object.values(a.bt.rules);
  $('dTitle').innerHTML = `${a.sim} ${tag(a)} <span class="note">${a.sector}${a.usd ? ' · subyacente ' + a.usd : ''}${a.conv ? ' · convertido a US$ con el CCL de GGAL' : ''}</span>`;
  $('dHead').innerHTML = `<div class="big">US$ ${px(a.last)}</div><div class="note">al ${a.date}</div><div class="score">Puntaje ${nf(a.score, 0)}</div>${a.flags.length ? `<div class="flag">⚠ ${a.flags.join(' · ')}</div>` : ''}
    <div class="factors">${[['Momentum', a.sc.mom], ['Tendencia', a.sc.trend], ['Valor', a.sc.value], ['Calidad', a.sc.quality], ['Crecimiento', a.sc.growth], ['Análogos', a.sc.edge], ['Riesgo/retorno', a.sc.risk], ['Monte Carlo', a.sc.mc]].map(([k, v]) => `<div class="fac"><span>${k}</span><div class="bar"><i style="width:${v == null ? 0 : v}%"></i></div><b>${v == null ? '–' : nf(v, 0)}</b></div>`).join('')}</div>`;
  // gráfico de precio
  const sl = arr => arr.slice(k0); const xl = []; let pm = -1; for (let i = k0; i < n; i++) { const d = new Date(s.t[i] * 86400000); if (d.getUTCMonth() !== pm && d.getUTCMonth() % 3 === 0 && i > k0 + 5) xl.push([i - k0, MES[d.getUTCMonth()] + ' ' + String(d.getUTCFullYear()).slice(2)]); pm = d.getUTCMonth(); }
  lineChart($('cPrice'), 760, 300, [{ y: sl(s.c), color: 'var(--ink)', w: 1.5 }, { y: sl(I.sma50), color: 'var(--s2)' }, { y: sl(I.sma200), color: 'var(--s7)' }], { log: true, xlab: xl, hband: { lo: a.vp.vaLo, hi: a.vp.vaHi, color: 'var(--s1)' }, hl: [{ v: a.vp.poc, label: 'POC', color: 'var(--s1)' }, a.vwapHi ? { v: a.vwapHi, label: 'VWAP desde máx.', color: 'var(--downText)' } : null, a.vwapLo ? { v: a.vwapLo, label: 'VWAP desde mín.', color: 'var(--upText)' } : null].filter(Boolean) });
  // Monte Carlo
  const fan = a.mc.fan, hist = s.c.slice(-60), Hh = hist.length; const pad = Array(Hh - 1).fill(null);
  lineChart($('cMC'), 380, 220, [{ y: hist.concat(Array(60).fill(null)), color: 'var(--ink)' }, { y: pad.concat([a.last], fan.map(f => f[2])), color: 'var(--s1)', dash: '4 3' }], { band: { lo: pad.concat([a.last], fan.map(f => f[0])), hi: pad.concat([a.last], fan.map(f => f[4])), color: 'var(--s1)' }, band2: { lo: pad.concat([a.last], fan.map(f => f[1])), hi: pad.concat([a.last], fan.map(f => f[3])), color: 'var(--s1)' }, xlab: [[0, '−60'], [Hh - 1, 'hoy'], [Hh + 59, '+60']] });
  // estacionalidad y régimen
  bars($('cSeas'), 380, 160, a.season.map(x => x.avg), MES.map(m => m.slice(0, 1)), { hiIdx: mNow });
  const hp = a.hmm.path; lineChart($('cReg'), 380, 140, [{ y: hp.map(v => v * 100), color: 'var(--s1)' }], { fmt: v => nf(v, 0) + '%', hl: [{ v: 50, label: '', color: 'var(--axis)' }] });
  // paneles
  const g = a.risk.garch;
  $('pRisk').innerHTML = kv([['Volatilidad 20 / 60 ruedas', `${pp(a.risk.vol20)} / ${pp(a.risk.vol60)}`, `percentil ${nf(a.risk.volPct, 0)} de su historia`], ['Volatilidad 1 año', pp(a.risk.vol1y)], ['GARCH(1,1): hoy → próximas 20 ruedas', `${pp(g.volNow)} → ${pp(g.vol20)}`, `largo plazo ${pp(g.volLR)} · persistencia ${nf(g.persist, 2)}`],
    ['Caída máxima (5 años)', pc(a.risk.dd.maxDD, 0)], ['Caída actual desde el máximo', pc(a.risk.dd.cur, 0), `máx. el ${a.risk.dd.peakDate} · ${a.risk.dd.daysSincePeak} ruedas`], ['Racha más larga bajo el máximo', a.risk.dd.maxDur + ' ruedas'],
    ['VaR 95% · 1 día / 1 semana', `${pc(a.risk.var1.VaR)} / ${pc(a.risk.var5.VaR)}`, '1 de cada 20 días se pierde más que esto'], ['CVaR 95% · 1 día / 1 semana', `${pc(a.risk.var1.CVaR)} / ${pc(a.risk.var5.CVaR)}`, 'pérdida promedio en ese 5% peor'], ['Sharpe 1 año (sin tasa libre)', nf(a.sharpe1y, 2)]]);
  const st = a.stats;
  $('pStats').innerHTML = kv([['Asimetría / curtosis en exceso', `${nf(st.skew, 2)} / ${nf(st.kurt, 1)}`, st.kurt > 3 ? 'colas muy pesadas: saltos frecuentes' : 'colas moderadas'], ['Días con movimientos de más de 3σ', pp(st.tail3, 1), 'en una curva normal: 0,3%'],
    ['Exponente de Hurst', nf(st.hurst, 2), st.hurst > 0.55 ? 'persistente: tiende a seguir su tendencia' : st.hurst < 0.45 ? 'antipersistente: tiende a revertir' : 'cercano a paseo aleatorio'], ['Autocorrelación diaria / semanal', `${nf(st.ac1d, 3)} / ${nf(st.ac1w, 3)}`],
    ['Régimen (HMM 2 estados, semanal)', `${pp(a.hmm.pBull)} alcista`, `alcista: ${pc(a.hmm.muBull, 2)}/sem · bajista: ${pc(a.hmm.muBear, 2)}/sem`], ['Persistencia de régimen', `${pp(a.hmm.stayBull)} / ${pp(a.hmm.stayBear)}`, 'probabilidad de seguir en el mismo estado la semana siguiente'],
    ['Mes actual (' + MES[mNow] + ')', `prom. ${pc(a.season[mNow].avg)}`, `positivo ${Math.round((a.season[mNow].hit || 0) * a.season[mNow].n)} de ${a.season[mNow].n} años`]]);
  const r = a.rel;
  $('pRel').innerHTML = kv([['Beta / correlación vs S&P 500', r.spy ? `${nf(r.spy.beta, 2)} / ${nf(r.spy.corr, 2)}` : '–'], ['Beta / correlación vs emergentes (EEM)', r.eem ? `${nf(r.eem.beta, 2)} / ${nf(r.eem.corr, 2)}` : '–'], ['Beta / correlación vs Argentina (ARGT)', r.argt ? `${nf(r.argt.beta, 2)} / ${nf(r.argt.corr, 2)}` : '–', 'sensibilidad al riesgo argentino'],
    r.oil ? ['Beta / correlación vs petróleo WTI', `${nf(r.oil.beta, 2)} / ${nf(r.oil.corr, 2)}`] : null,
    a.cedear ? [a.tipo === 'ARG' ? 'CCL implícito local vs ADR' : 'CCL implícito del CEDEAR', `$ ${nf(a.cedear.cclImp, 0)}`, `ratio ${nf(a.cedear.ratio, a.cedear.ratio % 1 ? 1 : 0)}${a.cedear.ratioInfer ? ' (inferido)' : ''} · brecha ${pc(a.cedear.brecha)} (prom. 60d ${pc(a.cedear.brechaAvg)})`] : null,
    ...Q.pairs.filter(p => p.coint && (p.a === a.sim || p.b === a.sim)).slice(0, 4).map(p => [`Par cointegrado ${p.a}/${p.b}`, `z = ${nf(p.z, 2)}`, `vida media ${p.halfLife ? nf(p.halfLife, 0) + ' días' : '–'}`])]);
  $('pBT').innerHTML = `<table class="kv"><tr><th>Regla (5 años)</th><th class="n">Casos</th><th class="n">% aciertos 20d</th><th class="n">Prom. 20d</th><th class="n">Prom. 60d</th><th class="n">Ventaja 20d</th><th>Última / activa</th></tr>${bt.map(b => `<tr><td>${b.name}</td><td class="n">${b.n}</td><td class="n">${pp(b.hit)}</td><td class="n ${cls(b.avg20)}">${pc(b.avg20)}</td><td class="n ${cls(b.avg60)}">${pc(b.avg60)}</td><td class="n ${cls(b.edge20)}">${pc(b.edge20)}</td><td>${b.active ? `<b class="hl">ACTIVA ${b.active}</b>` : b.last || '–'}</td></tr>`).join('')}
    <tr><td class="note">Referencia: cualquier día (comprar y mantener)</td><td></td><td></td><td class="n">${pc(a.bt.base20)}</td><td class="n">${pc(a.bt.base60)}</td><td></td><td></td></tr></table>
    <p class="note" style="margin:8px 0 0"><b>Situación actual:</b> ${Q.STATE_TXT(a.state)}.<br>En todo el universo hubo <b>${a.analog ? a.analog.n : 0}</b> días en esta misma situación. Después de 20 ruedas, el retorno promedio fue <b>${a.analog ? pc(a.analog.avg20) : '–'}</b> (positivo en ${a.analog ? pp(a.analog.hit20) : '–'} de los casos). Después de 60 ruedas fue <b>${a.analog ? pc(a.analog.avg60) : '–'}</b>, contra un promedio general de ${pc(Q.base60all)}.
    En el propio ${a.sim} hubo ${a.ownAnalog.n} casos, con un promedio a 20 ruedas de ${pc(a.ownAnalog.avg20)}.</p>`;
  $('pMC').innerHTML = kv([['Probabilidad de subir en 60 ruedas', pp(a.mc.pUp)], ['Retorno 60 ruedas: p5 / p50 / p95', `${pc(a.mc.p5, 0)} / ${pc(a.mc.p50, 0)} / ${pc(a.mc.p95, 0)}`], ...a.mc.touch.map(t => [`Toca ${t.name} (${px(t.p)})`, pp(t.prob)])]);
  $('pVol').innerHTML = kv([['POC: precio con más volumen operado en 1 año', px(a.vp.poc), `precio ${pc(a.last / a.vp.poc - 1)}`], ['Área de valor (70% del volumen)', `${px(a.vp.vaLo)} – ${px(a.vp.vaHi)}`, a.last > a.vp.vaHi ? 'por encima: aceptación alcista' : a.last < a.vp.vaLo ? 'por debajo: aceptación bajista' : 'dentro del rango'],
    ['VWAP anclado desde el máximo de 52 semanas', px(a.vwapHi), a.last > a.vwapHi ? 'los compradores desde el techo ganan' : 'los compradores desde el techo pierden'], ['VWAP anclado desde el mínimo de 52 semanas', px(a.vwapLo), a.last > a.vwapLo ? 'sobre el costo de los compradores del piso' : 'debajo del costo de los compradores del piso'],
    ['Chaikin Money Flow 20', nf(a.flow.cmf, 2), a.flow.cmf > 0.05 ? 'acumulación' : a.flow.cmf < -0.05 ? 'distribución' : 'neutral'], ['OBV vs precio (20 ruedas)', `${a.flow.obvUp ? '▲' : '▼'} / ${a.flow.pxUp ? '▲' : '▼'}`, a.flow.div ? `divergencia ${a.flow.div}` : 'sin divergencia']]);
  $('pFund').innerHTML = f ? kv([['P/E pasado / forward', `${nf(f.pe, 1)} / ${nf(f.fpe, 1)}`, f.peg ? `PEG ${nf(f.peg, 2)}` : null], ['EV/EBITDA', nf(f.evEbitda, 1)], ['Precio / valor libro', nf(f.pb, 2)], ['Rendimiento del flujo libre', pp(f.fcfY, 1)], ['ROE / margen neto', `${pp(f.roe)} / ${pp(f.margin)}`], ['Deuda / patrimonio', nf(f.de, 0)],
    ['Crecimiento de ventas / ganancias', `${pc(f.revG, 0)} / ${pc(f.epsG, 0)}`], ['Dividendo', pp(f.dy, 2)], ['Precio objetivo promedio de analistas', f.target ? `${px(f.target)} (${pc(f.upside, 0)})` : '–', f.nAn ? `${f.nAn} analistas · recomendación ${nf(f.rec, 1)} (1 = compra, 5 = venta)` : null], ['Capitalización', f.mcap ? 'US$ ' + nf(f.mcap / 1e9, 1) + ' mil M' : '–'],
    ['Balance usado', f.balance ? `${f.balance} · en ${f.cur}` : '–', f.cur && f.cur !== 'USD' ? `convertido a USD a ${nf(f.fx, 2)} ${f.cur}/US$${f.cur === 'ARS' ? ' (CCL)' : ''}; resultados de los últimos 12 meses` : 'resultados de los últimos 12 meses']])
    + `<p class="note">Percentiles en el universo: valor ${nf(a.sc.value, 0)} · calidad ${nf(a.sc.quality, 0)} · crecimiento ${nf(a.sc.growth, 0)} · recorrido según analistas ${nf(a.sc.analysts, 0)}.</p>` : '<p class="note">Sin datos fundamentales (ETF, o acción argentina sin ADR).</p>';
  $('detail').scrollIntoView({ behavior: 'smooth' });
}
document.body.addEventListener('click', e => { const tr = e.target.closest('tr[data-sim]'); if (tr) showDetail(tr.dataset.sim); });
window.showDetail = showDetail;
})();
