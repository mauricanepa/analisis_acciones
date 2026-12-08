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
$('profiles').innerHTML = Q.PROFILES.map(P => `<div class="card prof${P.short ? ' short' : ''}"><h3>${P.short ? '▼ ' : ''}${P.name} <span class="cnt">${P.list.length}</span></h3><p class="note">${P.desc}</p>
  <table class="mini">${P.list.slice(0, 8).map((a, i) => `<tr data-sim="${a.sim}"><td class="rk">${i + 1}</td><td><b>${a.sim}</b> ${tag(a)}${a.partial ? ' <span class="note" title="sin fundamentales: puntaje solo técnico">(solo técnico)</span>' : ''}<div class="why">${P.why(a).map(chip).join('')}</div>${a.flags.length ? `<div class="flag">⚠ ${a.flags.join(' · ')}</div>` : ''}</td><td class="n">${nf(a.score, 0)}</td></tr>`).join('') || '<tr><td class="note">Ningún activo cumple hoy las condiciones.</td></tr>'}</table></div>`).join('');

// ---- Elliott: etiqueta de señal ----
const ewTxt = x => x >= 0.3 ? 'alcista fuerte' : x >= 0.1 ? 'alcista' : x <= -0.3 ? 'bajista fuerte' : x <= -0.1 ? 'bajista' : 'neutral';
function ewTag(a) { if (!a.ew) return '–'; const x = a.ew.signal, r = a.ew.ref;
  return `<span class="${x >= 0.1 ? 'pos' : x <= -0.1 ? 'neg' : 'note'}" title="${r ? (r === a.ew.D.best ? 'diario' : 'semanal') + ': ' + r.pattern + ' · onda ' + r.cur + ' · ' + r.why : ''}">${x >= 0.3 ? '▲▲' : x >= 0.1 ? '▲' : x <= -0.3 ? '▼▼' : x <= -0.1 ? '▼' : '·'} ${nf(x, 2)}</span>`; }

const optMain = a => a.opt ? (a.opt.us && a.opt.us.main.atm ? a.opt.us : a.opt.ba && a.opt.ba.main.atm ? a.opt.ba : a.opt.us || a.opt.ba) : null;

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
  ['ew', 'Elliott', a => a.ew ? a.ew.signal : null, a => ewTag(a)],
  ['iv', 'Vol. impl.', a => optMain(a) ? optMain(a).main.atm : null, a => { const o = optMain(a); return o && o.main.atm ? `${pp(o.main.atm)}${o.ivrv ? `<span class="note"> ×${nf(o.ivrv, 1)}</span>` : ''}` : '–'; }],
  ['pcr', 'Put/call', a => optMain(a) ? optMain(a).pcrVol : null, a => { const o = optMain(a); return o && o.pcrVol != null ? `<span class="${o.pcrVol > 1.3 ? 'neg' : o.pcrVol < 0.6 ? 'pos' : ''}">${nf(o.pcrVol, 2)}</span>` : '–'; }],
  ['brecha', 'CEDEAR vs prom.', a => a.cedear && a.tipo !== 'ARG' ? a.cedear.dev : null, a => a.cedear && a.tipo !== 'ARG' ? `<span class="${a.cedear.dev < -0.015 ? 'pos' : a.cedear.dev > 0.015 ? 'neg' : ''}">${pc(a.cedear.dev)}</span>` : '–'],
  ['score', 'Puntaje', a => a.score, a => `<b>${nf(a.score, 0)}</b>`],
  ['short', 'Puntaje short', a => a.shortScore, a => `<span class="${a.shortScore >= 65 ? 'neg' : ''}">${nf(a.shortScore, 0)}</span>`]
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
  if (opt.pts && opt.pts.length) { // conteo de Elliott: línea entre pivotes y etiquetas
    svgEl(svg, 'path', { d: opt.pts.map((p, j) => (j ? 'L' : 'M') + x(p.i).toFixed(1) + ',' + y(p.v).toFixed(1)).join(''), fill: 'none', stroke: 'var(--s1)', 'stroke-width': 2, 'stroke-dasharray': '' });
    opt.pts.forEach((p, j) => { const hi =j > 0 ? p.v > opt.pts[j - 1].v : (opt.pts[1] ? p.v > opt.pts[1].v : true);
      svgEl(svg, 'circle', { cx: x(p.i), cy: y(p.v), r: 3, fill: 'var(--s1)' });
      if (p.label) { const t = svgEl(svg, 'text', { x: x(p.i), y: y(p.v) + (hi ? -8 : 16), 'text-anchor': 'middle', style: 'font-weight:700;font-size:13px;fill:var(--s1)' }); t.textContent = p.label; } }); }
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
  $('dHead').innerHTML = `<div class="big">US$ ${px(a.last)}</div><div class="note">al ${a.date}</div><div class="score">Puntaje ${nf(a.score, 0)} · <span class="${a.shortScore >= 65 ? 'neg' : ''}">puntaje short ${nf(a.shortScore, 0)}</span></div>${a.flags.length ? `<div class="flag">⚠ ${a.flags.join(' · ')}</div>` : ''}
    <div class="factors">${[['Momentum', a.sc.mom], ['Tendencia', a.sc.trend], ['Valor', a.sc.value], ['Calidad', a.sc.quality], ['Crecimiento', a.sc.growth], ['Análogos', a.sc.edge], ['Riesgo/retorno', a.sc.risk], ['Monte Carlo', a.sc.mc], ['Elliott', a.sc.elliott]].map(([k, v]) => `<div class="fac"><span>${k}</span><div class="bar"><i style="width:${v == null ? 0 : v}%"></i></div><b>${v == null ? '–' : nf(v, 0)}</b></div>`).join('')}</div>`;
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
  $('pRel').innerHTML = kv([a.macro ? ['Sensibilidad al dólar (DXY)', nf(a.macro.dxy, 2), `% por cada 1% que sube el DXY · t = ${nf(a.macro.tDxy, 1)}${Math.abs(a.macro.tDxy) < 1.5 ? ' (poco significativa)' : ''}`] : null, a.macro ? ['Sensibilidad a la tasa a 10 años', pc(a.macro.rate, 2), `por cada +10 pb · t = ${nf(a.macro.tRate, 1)}${Math.abs(a.macro.tRate) < 1.5 ? ' (poco significativa)' : ''}`] : null, a.macro && a.macro.viento ? ['Viento macro (3 meses)', `<span class="${cls(a.macro.viento.total)}">${pc(a.macro.viento.total)}</span>`, `si el dólar y la tasa a 10 años siguen como en los últimos 3 meses: dólar ${pc(a.macro.viento.efD)} · tasas ${pc(a.macro.viento.efR)}`] : null,['Beta / correlación vs S&P 500', r.spy ? `${nf(r.spy.beta, 2)} / ${nf(r.spy.corr, 2)}` : '–'], ['Beta / correlación vs emergentes (EEM)', r.eem ? `${nf(r.eem.beta, 2)} / ${nf(r.eem.corr, 2)}` : '–'], ['Beta / correlación vs Argentina (ARGT)', r.argt ? `${nf(r.argt.beta, 2)} / ${nf(r.argt.corr, 2)}` : '–', 'sensibilidad al riesgo argentino'],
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
  if (curA !== a) { ewPick = null; if (!(a.loc && a.loc.c && a.loc.c.length > 60)) taMkt = 'us'; }
  curA = a; renderTA(); renderEW(); opMkt = a.opt && a.opt.us ? 'us' : 'ba'; renderOpt();
  if (window.HIPO) { const hs = window.HIPO.porSim(a.sim).slice(-6).reverse(); if (hs.length) $('dHead').insertAdjacentHTML('beforeend', `<div style="margin-top:10px"><div class="note"><b>Hipótesis sobre ${a.sim}</b></div>${hs.map(({ h, r }) => `<div class="note">${h.fecha} · ${h.texto} → <b class="${r.estado === 'acierto' ? 'pos' : r.estado === 'error' ? 'neg' : ''}">${r.estado}</b> (${pc(r.ret)})</div>`).join('')}</div>`); }
  $('detail').scrollIntoView({ behavior: 'smooth' });
}
// ---- detalle: ondas de Elliott (sigue el mercado elegido en el panel técnico) ----
let curA = null, ewTF = 'D', ewPick = null;
$('ewSeg').addEventListener('click', e => { const b = e.target.closest('button[data-tf]'); if (!b) return; ewTF = b.dataset.tf; ewPick = null; $('ewSeg').querySelectorAll('button[data-tf]').forEach(x => x.setAttribute('aria-pressed', x === b)); renderEW(); });
const ruleIco = st => st === true ? '<span class="pos">✓</span>' : st === false ? '<span class="neg">✗</span>' : st === 'pend' ? '<span class="note" title="pendiente">…</span>' : '<span class="flag" title="advertencia">!</span>';
function renderEW() {
  const a = curA; if (!a) return; const mkt = taMkt, E = ewOf(a, mkt), s = taSeries(a);
  if (!E) { $('pEW').innerHTML = '<p class="note">Sin conteos de Elliott para este activo.</p>'; $('pEWalt').innerHTML = ''; $('cEW').innerHTML = ''; $('ewSel').textContent = ''; return; }
  const T = ewTF === 'D' ? E.D : E.W, picked = ewPick && ewPick.tf === ewTF && ewPick.mkt === mkt && T.top.includes(ewPick.c) ? ewPick.c : null, c = picked || T.best;
  const rows = ewTF === 'D' ? EWQ.rowsOf(s) : EWQ.weekly(EWQ.rowsOf(s)), n = rows.length;
  const k0 = ewTF === 'D' ? Math.max(0, Math.min(c ? c.points[0].i - 15 : n - 252, n - 252)) : 0;
  const xl = []; let pm = -1; for (let i = k0; i < n; i++) { const d = new Date(rows[i].t * 86400000), m = d.getUTCMonth(); if (m !== pm && (ewTF === 'D' ? m % 3 === 0 : m === 0) && i > k0 + 3) xl.push([i - k0, (ewTF === 'D' ? MES[m] + ' ' : '') + String(d.getUTCFullYear()).slice(ewTF === 'D' ? 2 : 0)]); pm = m; }
  const hl = c ? [...c.targets.map(t => ({ v: t.p, label: t.r, color: 'var(--upText)' })), c.inval ? { v: c.inval, label: 'invalidación', color: 'var(--downText)' } : null].filter(h => h && h.v > 0) : [];
  lineChart($('cEW'), 760, 300, [{ y: rows.slice(k0).map(r => r.c), color: 'var(--ink2)', w: 1.25 }], { log: ewTF === 'W', xlab: xl, hl, pts: c ? c.points.filter(p => p.i >= k0).map(p => ({ i: p.i - k0, v: p.p, label: p.label })) : [] });
  $('ewSel').innerHTML = `${mkt === 'ba' ? '<b>BYMA, en pesos</b> · ' : ''}Señal combinada <b>${ewTag({ ew: E })}</b> (${ewTxt(E.signal)}) · sesgo ${nf(E.bias, 2)} × confianza ${nf(E.conf, 2)}${mkt === 'ba' ? ' · <span class="note">el puntaje usa la señal en US$</span>' : ''}`;
  if (!c) { $('pEW').innerHTML = '<p class="note">No hay conteos válidos en este marco temporal.</p>'; $('pEWalt').innerHTML = ''; return; }
  const last = s.c[s.c.length - 1];
  $('pEW').innerHTML = kv([[picked ? 'Conteo elegido' : 'Conteo con mejor ajuste', c.pattern], ['Onda en curso', `${c.cur} (${c.curDir})`, c.why], ['Puntaje del conteo', nf(c.score, 2), `zigzag ${c.thrs.map(t => Math.round(t * 100) + '%').join(', ')} · variante "${c.variant}"`],
    ['Sesgo del marco ' + (ewTF === 'D' ? 'diario' : 'semanal'), `${nf(T.bias, 2)}`, `confianza ${nf(T.conf, 2)} · ${T.n} conteos válidos · acuerdo ${pp(T.agree)}`],
    ...c.targets.map(t => [`Objetivo: ${t.r}`, px(t.p), pc(t.p / last - 1)]), c.inval ? ['Invalidación', px(c.inval), pc(c.inval / last - 1)] : null,
    !picked && E.rr != null && T === (E.ref === E.D.best ? E.D : E.W) ? ['Objetivo / invalidación', nf(E.rr, 1) + ' a 1', 'recorrido al objetivo más cercano contra distancia a la invalidación'] : null])
    + `<table class="kv" style="margin-top:6px">${c.rules.map(r => `<tr><td>${ruleIco(r.state)} ${r.name}</td></tr>`).join('')}${c.guides.map(g => `<tr><td class="note">${g.name}: ${nf(g.r, 3)} · ajuste ${nf(g.sc, 2)}</td></tr>`).join('')}</table>
    <p style="margin:8px 0 0"><button class="btn" id="ewToTA">Ver este conteo sobre las velas</button></p>`;
  $('pEWalt').innerHTML = `<div class="note">Mejores conteos alternativos (los que pesan en la señal). Tocá uno para verlo en el gráfico.</div><table class="kv"><tr><th>Conteo</th><th>Onda</th><th class="n">Sesgo</th><th class="n">Puntaje</th></tr>${T.top.map((x, k) => `<tr data-k="${k}" style="cursor:pointer${x === c ? ';background:var(--wash)' : ''}"><td>${x === c ? '▶ ' : ''}${x.pattern}<div class="note">desde ${px(x.points[0].p)} (${x.points[0].d})</div></td><td>${x.cur}</td><td class="n ${x.bias > 0 ? 'pos' : x.bias < 0 ? 'neg' : ''}">${nf(x.bias, 1)}</td><td class="n">${nf(x.score, 2)}</td></tr>`).join('')}</table>
    <p class="note">Elliott es interpretativo: varios conteos pueden ser válidos a la vez. Por eso la señal pondera los mejores en lugar de elegir uno, y conviene vigilar la invalidación.</p>`;
}
$('pEWalt').addEventListener('click', e => { const tr = e.target.closest('tr[data-k]'); if (!tr || !curA) return; const E = ewOf(curA, taMkt); if (!E) return; const T = ewTF === 'D' ? E.D : E.W;
  ewPick = { tf: ewTF, mkt: taMkt, c: T.top[+tr.dataset.k] }; renderEW(); if (taEW && taTF === ewTF) renderTA(); });
$('pEW').addEventListener('click', e => { if (e.target.id !== 'ewToTA') return; taEW = true; $('taEW').checked = true; if (taTF !== ewTF) { taTF = ewTF; taN = 0; } renderTA(); $('taCard').scrollIntoView({ behavior: 'smooth' }); });

// ---- detalle: análisis técnico (velas, indicadores, niveles, estructura y escenarios) ----
let taMkt = 'us', taTF = 'D', taN = 126, taEW = false;
const TA_RNG = { D: [['3M', 63], ['6M', 126], ['1A', 252], ['2A', 504], ['5A', 1300]], W: [['1A', 52], ['3A', 156], ['5A', 270]] };
const hasBA = a => !!(a.loc && a.loc.c && a.loc.c.length > 60);
const taSeries = a => taMkt === 'ba' && hasBA(a) ? a.loc : a.s;
function ewOf(a, mkt) { if (mkt !== 'ba' || !hasBA(a)) return a.ew; if (a._ewLoc === undefined) { try { a._ewLoc = EWQ.analyze(a.loc); } catch (e) { a._ewLoc = null; } } return a._ewLoc; }
function taOf(a) { const k = (taMkt === 'ba' && hasBA(a) ? 'ba' : 'us') + taTF; a._ta = a._ta || {}; if (!a._ta[k]) a._ta[k] = TAQ.analyze(taSeries(a), taTF); return a._ta[k]; }
const retOf = (s, k) => s && s.c.length > k ? s.c[s.c.length - 1] / s.c[s.c.length - 1 - k] - 1 : null;
function renderTA() {
  const a = curA; if (!a) return; const ba = hasBA(a); if (!ba) taMkt = 'us';
  $('taMkt').innerHTML = `<button data-m="us" aria-pressed="${taMkt === 'us'}">${a.conv ? 'US$ (pesos al CCL)' : (a.usd || a.sim) + ' · US$'}</button>` + (ba ? `<button data-m="ba" aria-pressed="${taMkt === 'ba'}">BYMA · $</button>` : '');
  $('taTF').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.tf === taTF));
  const T = taOf(a), R = T.R, N = R.length, E = ewOf(a, taMkt), ewT = E ? (taTF === 'D' ? E.D : E.W) : null;
  const ewC = taEW && ewT ? (ewPick && ewPick.tf === taTF && ewPick.mkt === taMkt && ewT.top.includes(ewPick.c) ? ewPick.c : ewT.best) : null;
  const rng = []; for (const r of TA_RNG[taTF]) { rng.push(r); if (r[1] >= N) break; }
  if (ewC) { const need = N - ewC.points[0].i + 8; if (taN < need) taN = (rng.find(([, n]) => n >= need) || rng[rng.length - 1])[1]; }
  if (!rng.some(([, n]) => n === taN)) taN = (rng.find(([, n]) => n >= (taTF === 'D' ? 126 : 156)) || rng[rng.length - 1])[1];
  $('taRng').innerHTML = rng.map(([l, n]) => `<button data-n="${n}" aria-pressed="${n === taN}">${l}</button>`).join('');
  TAQ.chart($('cTA'), $('taTip'), R, T.I, { n: taN, log: taTF === 'W', weekly: taTF === 'W', levels: ewC ? [] : T.L.R.concat(T.L.S), ew: ewC });
  $('legLev').style.display = ewC ? 'none' : ''; $('legEWta').style.display = ewC ? '' : 'none';
  const cur = taMkt === 'ba' ? '$' : 'US$', last = R[N - 1].c, F = TAQ.fpx;
  $('taBadge').innerHTML = `<span class="${T.sum.badge[1]}">${T.sum.badge[0]}</span> <span class="note">${taTF === 'W' ? 'semanal' : 'diario'} · ${cur} ${F(last)}</span>`;
  $('taSum').innerHTML = T.sum.pts.map(p => `<li>${p}</li>`).join('');
  const st = T.S, seq = arr => arr.length ? arr.map(p => `<span title="${p.tent ? 'en curso, ' : ''}${new Date(p.t * 86400000).toISOString().slice(0, 10)}">${F(p.p)}${p.tent ? '*' : ''}</span>`).join(' → ') : '–';
  $('taStr').innerHTML = `<p style="margin:0 0 4px"><b class="${st.cls}">${st.txt}</b></p><table class="kv"><tr><td>Máximos</td><td>${seq(st.H)}</td></tr><tr><td>Mínimos</td><td>${seq(st.L)}</td></tr></table><p class="note" style="margin:4px 0 0">Giros de al menos ${nf(st.thr * 100, 0)}% (según la volatilidad del activo). * = giro todavía en curso. Pasá el mouse por cada valor para ver la fecha.</p>`;
  const lrow = l => `<tr><td><span class="${l.t === 'R' ? 'neg' : 'pos'}">${l.t === 'R' ? 'Resistencia' : 'Soporte'}</span></td><td class="n">${F(l.v)}</td><td class="n">${pc(l.v / last - 1)}</td><td class="note">${l.ref}</td></tr>`;
  $('taLev').innerHTML = `<table class="kv"><tr><th>Tipo</th><th class="n">Nivel (${cur})</th><th class="n">Distancia</th><th>Referencia</th></tr>${T.L.R.slice().reverse().map(lrow).join('')}<tr><td><b>Precio actual</b></td><td class="n"><b>${F(last)}</b></td><td></td><td></td></tr>${T.L.S.map(lrow).join('')}</table>
    ${T.L.R.length ? '' : '<p class="note">No hay resistencias por encima en el período: está en máximos.</p>'}${T.L.S.length ? '' : '<p class="note">No hay soportes por debajo en el período: está en mínimos.</p>'}
    <p class="note" style="margin:4px 0 0">Giros del precio de ${T.L.per}, agrupados cuando están a menos de ~0,6 ATR entre sí, más las SMA 50 y 200. Cuantos más giros tiene un nivel, más pesa.</p>`;
  $('taInd').innerHTML = kv(T.ind);
  const sc = TAQ.scenarios(R, T.I, T.L, ewT ? { best: ewC || ewT.best } : null, T.wk);
  $('taEsc').innerHTML = `<table class="kv"><tr><td><b class="pos">▲ Suba</b></td><td>${sc.up}</td></tr><tr><td><b class="neg">▼ Baja</b></td><td>${sc.dn}</td></tr><tr><td><b>◆ Mientras tanto</b></td><td>${sc.mid}</td></tr></table>${sc.ewTxt ? `<p class="note" style="margin:6px 0 0">${sc.ewTxt}</p>` : ''}`;
  let note = '';
  if (ba && !a.conv) { const k3 = 63, k1 = 252, rU3 = retOf(a.s, k3), rB3 = retOf(a.loc, k3), rU1 = retOf(a.s, k1), rB1 = retOf(a.loc, k1);
    note = `<b>Comparación entre mercados:</b> en 3 meses ${pc(rB3)} en pesos (BYMA) contra ${pc(rU3)} en US$${rB1 != null && rU1 != null ? `; en 1 año ${pc(rB1)} contra ${pc(rU1)}` : ''}. La diferencia es el movimiento del dólar CCL${a.cedear ? ` (implícito hoy: $ ${nf(a.cedear.cclImp, 0)})` : ''}. Para leer la tendencia en moneda dura, manda el gráfico en US$.`; }
  else if (a.conv) note = 'Sin cotización en el exterior: el gráfico en US$ es el precio en pesos dividido por el CCL de GGAL.';
  $('taNote').innerHTML = note;
}
$('taMkt').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; taMkt = b.dataset.m; ewPick = null; renderTA(); renderEW(); });
$('taTF').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; taTF = b.dataset.tf; taN = 0; renderTA(); });
$('taRng').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; taN = +b.dataset.n; renderTA(); });
$('taEW').addEventListener('change', e => { taEW = e.target.checked; renderTA(); });
{ let rt = null; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (curA && $('detail').style.display !== 'none') renderTA(); }, 150); }); }

// ---- detalle: opciones ----
let opMkt = 'us';
$('opSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; opMkt = b.dataset.m; renderOpt(); });
function oiChart(svg, rows, S, mp, useVol, W = 380, H = 230) {
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = ''; const r = rows.filter(x => x.K > S * 0.7 && x.K < S * 1.35 && (useVol ? x.cv + x.pv : x.c + x.p) > 0); if (!r.length) { svgEl(svg, 'text', { x: 10, y: 20 }).textContent = 'sin datos de esta cadena'; return; }
  const mL = 8, mR = 8, mT = 10, mB = 22, pw = W - mL - mR, ph = H - mT - mB, k0 = Math.min(...r.map(x => x.K), S), k1 = Math.max(...r.map(x => x.K), S);
  const x = k => mL + (k - k0) / ((k1 - k0) || 1) * pw, vc = x2 => useVol ? x2.cv : x2.c, vp = x2 => useVol ? x2.pv : x2.p, mx = Math.max(...r.map(x2 => Math.max(vc(x2), vp(x2))), 1), y0 = mT + ph / 2, sc = ph / 2 / mx, bw = Math.max(2, pw / r.length * 0.7);
  svgEl(svg, 'line', { x1: mL, x2: mL + pw, y1: y0, y2: y0, stroke: 'var(--axis)' });
  r.forEach(o => { if (vc(o)) svgEl(svg, 'rect', { x: x(o.K) - bw / 2, width: bw, y: y0 - vc(o) * sc, height: Math.max(1, vc(o) * sc), fill: 'var(--up)', opacity: .85 }); if (vp(o)) svgEl(svg, 'rect', { x: x(o.K) - bw / 2, width: bw, y: y0, height: Math.max(1, vp(o) * sc), fill: 'var(--down)', opacity: .85 }); });
  const vl = (k, col, lab, dy) => { svgEl(svg, 'line', { x1: x(k), x2: x(k), y1: mT, y2: mT + ph, stroke: col, 'stroke-dasharray': '4 3', 'stroke-width': 1.25 }); svgEl(svg, 'text', { x: x(k) + 3, y: mT + 10 + dy, style: `fill:${col};font-weight:700` }).textContent = lab; };
  vl(S, 'var(--s1)', 'precio', 0); if (mp) vl(mp, 'var(--s2)', 'max pain', 12);
  const ticks = 5; for (let i = 0; i <= ticks; i++) { const k = k0 + (k1 - k0) * i / ticks; svgEl(svg, 'text', { x: x(k), y: H - 6, 'text-anchor': 'middle' }).textContent = nf(k, k < 20 ? 1 : 0); }
  svgEl(svg, 'text', { x: mL, y: mT + 8 }).textContent = useVol ? '▲ calls (volumen)' : '▲ calls (interés abierto)'; svgEl(svg, 'text', { x: mL, y: H - mB - 2 }).textContent = useVol ? '▼ puts (volumen)' : '▼ puts (interés abierto)';
}
function renderOpt() {
  const a = curA; if (!a) return; const O = a.opt || {}, has = { us: !!O.us, ba: !!O.ba };
  if (!has[opMkt]) opMkt = has.us ? 'us' : 'ba';
  $('opSeg').innerHTML = [['us', `EE.UU. ${O.us ? '(' + O.us.sym + ', US$)' : ''}`], ['ba', `BYMA ${O.ba ? '(' + O.ba.sym + ', $)' : ''}`]].filter(([k]) => has[k]).map(([k, l]) => `<button data-m="${k}" aria-pressed="${k === opMkt}">${l}</button>`).join('');
  const o = O[opMkt];
  if (!o) { $('cOI').innerHTML = ''; $('opLeg').textContent = ''; $('pOpt').innerHTML = `<p class="note">Sin opciones con datos para ${a.sim}. Yahoo sólo tiene cadenas de acciones y ETFs de EE.UU.; las opciones de BYMA se toman en horario de mercado (11 a 17 h) y se guarda la última foto.</p>`; $('pOpt2').innerHTML = ''; return; }
  const m = o.main, ba = opMkt === 'ba', pxf = v => (ba ? '$ ' : '') + px(v);
  oiChart($('cOI'), m.oiByK, o.S, m.maxPain, ba || !(m.coi + m.poi));
  $('opLeg').innerHTML = `Vencimiento ${m.e} (${nf(m.d, 0)} días). ${ba ? 'BYMA no publica el interés abierto: se grafica el volumen operado.' : ''}`;
  $('pOpt').innerHTML = kv([
    ['Volatilidad implícita ATM', m.atm ? pp(m.atm, 1) : '–', o.ivrv ? `${nf(o.ivrv, 2)} veces la realizada de 20 ruedas` : null],
    ['Movimiento implícito al vencimiento', m.strad ? '±' + pp(m.strad, 1) : '–', 'precio del straddle en el dinero / precio'],
    ['Rango 1σ al vencimiento', m.range ? `${pxf(m.range[0])} – ${pxf(m.range[1])}` : '–', '≈ 68% de probabilidad según las opciones'],
    ['Sesgo (put 90% − call 110%)', m.skew != null ? (m.skew >= 0 ? '+' : '') + nf(m.skew * 100, 1) + ' pts' : '–', 'positivo: se paga más por protegerse de caídas'],
    ['Put/call por volumen', o.pcrVol != null ? nf(o.pcrVol, 2) : '–', `${nf(o.pv, 0)} puts / ${nf(o.cv, 0)} calls operados`],
    !ba ? ['Put/call por interés abierto', o.pcrOI != null ? nf(o.pcrOI, 2) : '–', `${nf(o.poi, 0)} / ${nf(o.coi, 0)} contratos abiertos`] : null,
    !ba && m.maxPain ? ['Max pain', pxf(m.maxPain), `strike donde más opciones vencen sin valor · ${pc(m.maxPain / o.S - 1)} vs precio`] : null,
    !ba && m.callWall ? ['Pared de calls (resistencia)', pxf(m.callWall.K), `${nf(m.callWall.oi, 0)} contratos abiertos`] : null,
    !ba && m.putWall ? ['Pared de puts (soporte)', pxf(m.putWall.K), `${nf(m.putWall.oi, 0)} contratos abiertos`] : null,
    ['Forward implícito', pxf(m.F), ba ? `${pc(m.F / o.S - 1)} vs contado: incluye la tasa en pesos` : `${pc(m.F / o.S - 1)} vs contado`],
    ba ? ['Foto de BYMA', o.fecha, 'se actualiza cuando corrés la actualización en horario de mercado'] : null]);
  const rd = OPQ.read(o);
  $('pOpt2').innerHTML = (rd.length ? `<p class="note"><b>Lectura:</b> ${rd.join(' · ')}.</p>` : '') +
    (m.unusual && m.unusual.length ? `<p class="note">Actividad inusual (volumen mayor al doble del interés abierto): ${m.unusual.map(u => `${u.t} ${pxf(u.K)} · vol. ${nf(u.vol, 0)} / abierto ${nf(u.oi, 0)}`).join(' · ')}</p>` : '') +
    (ba && o.masOp && o.masOp.length ? `<p class="note">Series más operadas: ${o.masOp.map(x => `${x.s} (${x.t === 'C' ? 'call' : 'put'} ${pxf(x.K)}, ${x.e}) · vol. ${nf(x.vol, 0)}`).join(' · ')}</p>` : '') +
    `<p class="note">${o.ex.length} vencimiento(s) analizados. Volatilidad implícita propia con Black-76 sobre el forward implícito por paridad put-call. Fuera de horario se usan los últimos precios operados, que pueden estar desactualizados.</p>`;
}

// ---- validación histórica de la señal Elliott (en segundo plano) ----
{ const r = Q.ewBT; if (!r) $('ewBT').innerHTML = '<p class="note">No se pudo calcular la validación.</p>'; else {
  const row = (name, g) => `<tr><td>${name}</td><td class="n">${g.n}</td><td class="n">${pp(g.hit20)}</td><td class="n ${cls(g.avg20 - r.all.avg20)}">${pc(g.avg20)}</td><td class="n">${g.hit60 != null ? pp(g.hit60) : '–'}</td><td class="n ${g.avg60 != null ? cls(g.avg60 - r.all.avg60) : ''}">${pc(g.avg60)}</td></tr>`;
  $('ewBT').innerHTML = `<p class="note">Se recalculó la señal cada ${r.step} ruedas de los últimos 3 años en los ${A.length} activos, usando solo los datos disponibles hasta cada fecha (${r.n} casos, ${nf(r.ms / 1000, 1)} s). Luego se midió qué pasó con el precio 20 y 60 ruedas después. Se recalcula cada vez que se actualizan los datos.</p>
    <div class="scroll"><table class="kv"><tr><th>Señal Elliott</th><th class="n">Casos</th><th class="n">% sube 20d</th><th class="n">Prom. 20d</th><th class="n">% sube 60d</th><th class="n">Prom. 60d</th></tr>${r.buckets.map(b => row(b.name, b)).join('')}${row('<span class="note">Todos los casos (referencia)</span>', r.all)}</table></div>
    <p class="note" style="margin-top:6px"><b>Diferencia alcista − bajista a 60 ruedas: ${pc(r.spread60)}</b> · correlación de rango señal/retorno 60d: ${nf(r.ic, 3)}. ${r.edge ? '<b>La señal tuvo ventaja en este período, así que pesa 10 en el puntaje.</b> La ventaja es modesta: sirve como un factor más, no por sí sola.' : '<b>En este período la señal no mostró ventaja, así que hoy pesa 0 en el puntaje.</b> El conteo queda como contexto de la estructura del precio (objetivos e invalidación), no como predicción. Si en una actualización futura muestra ventaja, vuelve a pesar 10 automáticamente.'} Los activos y los períodos se solapan, así que los casos no son independientes.</p>`;
  if (!r.edge) { const pr = document.querySelectorAll('.prof')[Q.PROFILES.findIndex(P => P.id === 'elliott')]; if (pr) pr.querySelector('.note').insertAdjacentHTML('beforeend', ' <b style="color:var(--warn)">Atención: la validación histórica no muestra ventaja para esta señal (ver abajo).</b>'); } } }
document.body.addEventListener('click', e => { const tr = e.target.closest('tr[data-sim]'); if (tr) showDetail(tr.dataset.sim); });
window.showDetail = showDetail;
window.UI = { lineChart, bars, kv, nf, pc, pp, px, cls, svgEl, MES };
})();
