'use strict';
// Sección "Macro EE.UU." del screener (datos de macro.js, gráficos de ui.js)
(() => {
const $ = id => document.getElementById(id), U = window.UI, { nf, pc, pp, kv, cls } = U;
const A = Q.assets;
// ---- reportes ----
const R = MQ.reportes;
const val = (r, v) => v == null ? '–' : r.fmt === 'pct' ? pp(v, 1) : r.fmt === 'miles' ? `${v >= 0 ? '+' : ''}${nf(v, 0)} mil` : `${nf(v / 1000, 2)} M`;
const spark = (arr, W = 90, H = 22) => { const a = arr.filter(v => v != null); if (a.length < 3) return ''; const lo = Math.min(...a), hi = Math.max(...a), x = i => i / (a.length - 1) * W, y = v => H - 2 - (v - lo) / ((hi - lo) || 1) * (H - 4);
  return `<svg viewBox="0 0 ${W} ${H}" style="width:${W}px;height:${H}px;display:inline-block;vertical-align:middle"><path d="${a.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1)).join('')}" fill="none" stroke="var(--s1)" stroke-width="1.5"/></svg>`; };
if (!R.length) $('mRep').innerHTML = '<p class="note">Sin datos del BLS (la API pública admite 25 consultas por día; se usa la última copia guardada cuando hay).</p>';
else { const hk = MQ.hawk;
  $('mRep').innerHTML = `<div class="scroll"><table class="kv"><tr><th>Indicador</th><th class="n">Último</th><th class="n">Anterior</th><th>Últimos 2 años</th><th>Próximo dato (est.)</th></tr>${R.map(r => `<tr><td><b>${r.k}</b><div class="note">${MQ.per(r.p)} · ${r.extra}</div><div class="note ${r.hawk > 0 ? 'neg' : r.hawk < 0 ? 'pos' : ''}">${r.lect}</div></td><td class="n">${val(r, r.v)}</td><td class="n note">${val(r, r.prev)}</td><td>${spark(r.serie)}</td><td class="note">${r.prox}</td></tr>`).join('')}</table></div>
    <p class="note"><b>Balance de los datos: ${hk > 1 ? 'halcón (empujan a tasas más altas)' : hk < -1 ? 'paloma (dan espacio para bajar tasas)' : 'mixto'}</b> (${R.filter(r => r.hawk > 0).length} presionan a subir tasas, ${R.filter(r => r.hawk < 0).length} a bajarlas). Fuente: BLS${MQ.fecha ? ', descargado ' + MQ.fecha : ''}. Las fechas de publicación son estimadas según el calendario habitual del BLS. PIB, PCE y ventas minoristas no están: su fuente (FRED/BEA) no respondió desde esta PC.</p>`; }
// ---- tasas ----
const T = MQ.tasas;
if (!T) $('mTasas').innerHTML = '<p class="note">Sin datos de futuros de Fed Funds.</p>';
else {
  U.lineChart($('cTasas'), 380, 200, [{ y: T.path.map(p => p.r * 100), color: 'var(--s1)', w: 2 }], { fmt: v => nf(v, 2) + '%', hl: [{ v: T.r0 * 100, label: 'hoy', color: 'var(--axis)' }], xlab: T.path.map((p, i) => [i, i % 3 === 0 ? U.MES[+p.m.slice(5) - 1] + ' ' + p.m.slice(2, 4) : '']).filter(x => x[1]) });
  const bp = x => x == null ? '–' : `${x >= 0 ? '+' : ''}${Math.round(x * 10000)} pb`, yy = x => x == null ? '–' : pp(x, 2);
  $('mTasas').innerHTML = kv([['Tasa implícita del mes en curso', yy(T.r0)], ['Cambio esperado en 3 / 6 / 12 meses', `${bp(T.d3)} / ${bp(T.d6)} / ${bp(T.d12)}`, T.lect],
    ['Curva del Tesoro: 3 meses · 5 · 10 · 30 años', `${yy(T.y3m)} · ${yy(T.y5)} · ${yy(T.y10)} · ${yy(T.y30)}`], ['Pendiente 10 años − 3 meses', bp(T.curva), T.curva < 0 ? 'curva invertida: históricamente anticipa recesión' : 'curva positiva'],
    ['Tasa a 10 años: cambio 1 / 3 meses', `${bp(T.d10_1m)} / ${bp(T.d10_3m)}`, T.d10_3m > 0.002 ? 'tasas largas subiendo: presión sobre acciones de crecimiento y emergentes' : T.d10_3m < -0.002 ? 'tasas largas bajando: alivio para acciones de crecimiento' : '']]) +
    '<p class="note">Cada futuro de Fed Funds liquida contra la tasa promedio de su mes: 100 − precio = tasa esperada. La curva de arriba es el camino de tasas que descuenta el mercado.</p>';
}
// ---- DXY ----
const X = MQ.dxy;
if (!X) $('mDXY').innerHTML = '<p class="note">Sin datos del DXY.</p>';
else { const sma = Q.smaArr(Q.D.series['DX-Y.NYB'].c, 200).slice(-504), xl = []; let pm = -1; X.t.forEach((d, i) => { const m = new Date(d * 864e5).getUTCMonth(); if (m !== pm && m % 4 === 0 && i > 5) xl.push([i, U.MES[m] + ' ' + String(new Date(d * 864e5).getUTCFullYear()).slice(2)]); pm = m; });
  U.lineChart($('cDXY'), 380, 200, [{ y: X.serie, color: 'var(--ink)', w: 1.5 }, { y: sma, color: 'var(--s7)' }], { xlab: xl });
  $('mDXY').innerHTML = kv([['DXY', nf(X.last, 2)], ['Variación 1 mes / 3 meses / 1 año', `<span class="${cls(X.m1)}">${pc(X.m1)}</span> / <span class="${cls(X.m3)}">${pc(X.m3)}</span> / <span class="${cls(X.y1)}">${pc(X.y1)}</span>`], ['vs SMA 200', pc(X.vs200), X.lect]]) + '<p class="note">Línea violeta: SMA 200.</p>'; }
// ---- exposición de los activos ----
const W = A.filter(a => a.macro && a.macro.viento).sort((x, y) => x.macro.viento.total - y.macro.viento.total);
const li = a => `<tr data-sim="${a.sim}"><td><b>${a.sim}</b> <span class="note">${a.sector}</span></td><td class="n ${cls(a.macro.viento.total)}">${pc(a.macro.viento.total)}</td><td class="n note">${nf(a.macro.dxy, 2)}</td><td class="n note">${pc(a.macro.rate, 2)}</td></tr>`;
const hd = '<tr><th>Activo</th><th class="n">Viento 3m</th><th class="n">β dólar</th><th class="n">por +10 pb</th></tr>';
$('mExp').innerHTML = W.length ? `<p class="note">Efecto estimado si el dólar y la tasa a 10 años siguen la tendencia de los últimos 3 meses (DXY ${pc(X ? X.m3 : null)}, 10 años ${T && T.d10_3m != null ? (T.d10_3m >= 0 ? '+' : '') + Math.round(T.d10_3m * 10000) + ' pb' : '–'}). Sensibilidades de una regresión semanal de 3 años contra el DXY, la tasa a 10 años y el S&amp;P 500; las que no son significativas cuentan a un 30%.</p>
  <div class="grid2"><div><div class="note"><b class="neg">Más perjudicados</b> (candidatos a short por macro)</div><table class="kv">${hd}${W.slice(0, 8).map(li).join('')}</table></div>
  <div><div class="note"><b class="pos">Más beneficiados</b></div><table class="kv">${hd}${W.slice(-8).reverse().map(li).join('')}</table></div></div>` : '<p class="note">Sin datos para estimar sensibilidades.</p>';
})();
