'use strict';
// =====================================================================
// Hipótesis verificables y su seguimiento rueda a rueda.
// En cada carga con datos nuevos se formulan hipótesis concretas (objetivo, invalidación y plazo)
// a partir de las señales del screener; se guardan en hipotesis.json vía el servidor local
// (o en el navegador si no hay servidor) y se evalúan contra los precios reales que van llegando.
// El tablero por método muestra qué señales aciertan de verdad, fuera de muestra.
// =====================================================================
(() => {
const $ = id => document.getElementById(id);
const nf = (x, d = 2) => x == null || !isFinite(x) ? '–' : x.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
const pc = (x, d = 1) => x == null || !isFinite(x) ? '–' : (x >= 0 ? '+' : '') + nf(x * 100, d) + '%';
const A = Q.assets, bySim = new Map(A.map(a => [a.sim, a]));
const fechaDatos = A.reduce((m, a) => a.date > m ? a.date : m, '');
const dayOf = s => Math.round(Date.parse(s + 'T00:00:00Z') / 864e5);
const SPY = Q.D.series && Q.D.series.SPY;
const API = location.protocol.startsWith('http') ? (location.pathname.includes('/screener/') ? '../api/hipotesis' : 'api/hipotesis') : null;
const LS = 'hipotesis_v1';

const TIPOS = {
  elliott: { name: 'Ondas de Elliott', how: 'toca el objetivo antes que la invalidación' },
  short: { name: 'Short (venta en corto)', how: 'baja 1,5 desvíos antes de subir 1 desvío en 40 ruedas' },
  momentum: { name: 'Momentum con tendencia', how: 'rinde más que el S&P 500 en 60 ruedas' },
  pullback: { name: 'Pullback en tendencia', how: 'recupera el máximo de 60 ruedas antes de caer 1,5 desvíos' },
  contrarian: { name: 'Contrarian', how: 'retorno positivo en 60 ruedas' },
  value: { name: 'Valor + calidad', how: 'rinde más que el S&P 500 en 120 ruedas' },
  season: { name: 'Estacionalidad', how: 'el mes cierra en alza' },
  pares: { name: 'Pares cointegrados', how: 'el spread vuelve a |z| < 0,5 antes del plazo' },
  rango: { name: 'Rango implícito de opciones', how: 'el precio termina dentro del rango 1σ al vencimiento (lo esperado es ~68%)' }
};

// ---------- formulación ----------
function generar(existentes) {
  // no se repite una hipótesis mientras la anterior del mismo método y activo siga abierta, ni dos veces el mismo día
  const abiertas = new Set(existentes.filter(h => h.fecha === fechaDatos || evaluar(h).estado === 'abierta').map(h => h.tipo + '|' + h.sim));
  const out = [], add = h => { const key = h.tipo + '|' + h.sim; if (abiertas.has(key)) return; abiertas.add(key); out.push({ id: `${fechaDatos}|${h.tipo}|${h.sim}`, fecha: fechaDatos, ...h }); };
  const prof = id => (Q.PROFILES.find(P => P.id === id) || { list: [] }).list;
  // Elliott: señal fuerte con objetivo e invalidación
  for (const a of A) { const E = a.ew; if (!E || Math.abs(E.signal) < 0.3 || E.toTarget == null || E.toInval == null || Math.sign(E.toTarget) === Math.sign(E.toInval)) continue;
    const dir = Math.sign(E.signal); if (Math.sign(E.toTarget) !== dir) continue;
    add({ tipo: 'elliott', sim: a.sim, dir, tgt: E.toTarget, stop: E.toInval, h: 60, texto: `${dir > 0 ? 'Sube' : 'Baja'} a ${nf(a.last * (1 + E.toTarget))} (${pc(E.toTarget)}) antes de tocar ${nf(a.last * (1 + E.toInval))} (${pc(E.toInval)}) · ${E.ref.why}` }); }
  // shorts: baja 1,5 desvíos de 20 ruedas antes de subir 1 desvío
  ['short_trend', 'short_top'].forEach(id => prof(id).slice(0, 5).forEach(a => { const sd = a.risk.vol20 / Math.sqrt(252) * Math.sqrt(20), tgt = -Math.max(0.04, 1.5 * sd), stop = Math.max(0.03, sd);
    add({ tipo: 'short', sim: a.sim, dir: -1, tgt, stop, h: 40, texto: `Short: baja a ${nf(a.last * (1 + tgt))} (${pc(tgt)}) antes de subir a ${nf(a.last * (1 + stop))} (${pc(stop)}) · ${id === 'short_top' ? 'agotamiento en techo' : 'tendencia bajista'}` }); }));
  prof('momentum').slice(0, 5).forEach(a => add({ tipo: 'momentum', sim: a.sim, dir: 1, h: 60, rel: 'SPY', texto: 'Rinde más que el S&P 500 en las próximas 60 ruedas' }));
  prof('value').slice(0, 5).forEach(a => add({ tipo: 'value', sim: a.sim, dir: 1, h: 120, rel: 'SPY', texto: 'Rinde más que el S&P 500 en las próximas 120 ruedas' }));
  prof('contrarian').slice(0, 5).forEach(a => add({ tipo: 'contrarian', sim: a.sim, dir: 1, h: 60, texto: 'Rebota: retorno positivo en las próximas 60 ruedas' }));
  prof('pullback').slice(0, 5).forEach(a => { const hi = Math.max(...a.s.h.slice(-60)), sd = a.risk.vol20 / Math.sqrt(252) * Math.sqrt(20), tgt = hi / a.last - 1, stop = -1.5 * sd; if (tgt < 0.02) return;
    add({ tipo: 'pullback', sim: a.sim, dir: 1, tgt, stop, h: 40, texto: `Recupera ${nf(hi)} (${pc(tgt)}) antes de perder ${pc(stop)}` }); });
  prof('season').slice(0, 5).forEach(a => { const d = new Date(fechaDatos + 'T00:00:00Z'), fin = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)), rest = Math.round((fin - d) / 864e5 * 5 / 7); if (rest < 5) return;
    add({ tipo: 'season', sim: a.sim, dir: 1, h: rest, texto: `Cierra el mes en alza (quedan ~${rest} ruedas)` }); });
  Q.pairs.filter(p => p.coint && Math.abs(p.z) > 2 && p.halfLife).slice(0, 6).forEach(p => { const a = bySim.get(p.a), b = bySim.get(p.b); if (!a || !b) return;
    const e0 = p.resid.at(-1), sd = e0 / p.z, alpha = Math.log(a.last) - p.hedge * Math.log(b.last) - e0;
    add({ tipo: 'pares', sim: p.a, par: p.b, hedge: p.hedge, alpha, sd, z0: p.z, h: Math.min(60, Math.max(10, Math.round(2 * p.halfLife))), texto: `El spread ${p.a}/${p.b} (z = ${nf(p.z, 1)}) vuelve a su equilibrio: ${p.z > 0 ? p.a + ' pierde contra ' + p.b : p.a + ' gana contra ' + p.b}` }); });
  A.filter(a => a.opt && a.opt.us && a.opt.us.main.atm && a.opt.us.main.range).sort((x, y) => (y.opt.us.cv + y.opt.us.pv) - (x.opt.us.cv + x.opt.us.pv)).slice(0, 10).forEach(a => { const m = a.opt.us.main, h = Math.max(3, Math.round(m.d * 5 / 7));
    add({ tipo: 'rango', sim: a.sim, lo: m.range[0] / a.last - 1, hi: m.range[1] / a.last - 1, h, texto: `Al vencimiento ${m.e} cierra entre ${nf(m.range[0])} y ${nf(m.range[1])} (volatilidad implícita ${nf(m.atm * 100, 0)}%)` }); });
  return out;
}

// ---------- evaluación ----------
function idxDe(s, fecha) { const d = dayOf(fecha); let i = -1; for (let k = 0; k < s.t.length; k++) { if (s.t[k] <= d) i = k; else break; } return i; }
function evaluar(h) {
  const a = bySim.get(h.sim); if (!a) return { estado: 'sin datos' }; const s = a.s, i0 = idxDe(s, h.fecha); if (i0 < 0) return { estado: 'sin datos' };
  const e = s.c[i0], n = s.c.length, fin = Math.min(i0 + h.h, n - 1), dias = fin - i0, venc = i0 + h.h <= n - 1, ret = s.c[fin] / e - 1;
  const r = { entrada: e, dias, ret, pct: dias / h.h };
  if (h.tipo === 'elliott' || h.tipo === 'pullback' || h.tipo === 'short') { const T = e * (1 + h.tgt), S = e * (1 + h.stop), up = h.dir > 0;
    for (let i = i0 + 1; i <= fin; i++) { const tocS = up ? s.l[i] <= S : s.h[i] >= S, tocT = up ? s.h[i] >= T : s.l[i] <= T;
      if (tocS) return { ...r, estado: 'error', ret: h.stop, dias: i - i0, nota: 'tocó la invalidación' };
      if (tocT) return { ...r, estado: 'acierto', ret: h.tgt, dias: i - i0, nota: 'tocó el objetivo' }; }
    if (venc) return { ...r, estado: ret * h.dir > 0 ? 'parcial' : 'error', nota: 'venció el plazo sin tocar ningún nivel' };
    return { ...r, estado: 'abierta', avance: (s.c[fin] - e) / (T - e) }; }
  if (h.rel) { const B = Q.D.series[h.rel]; if (!B) return { ...r, estado: 'sin datos' }; const j0 = idxDe(B, h.fecha), j1 = idxDe(B, Q.dayStr(s.t[fin])); const rb = B.c[j1] / B.c[j0] - 1, ex = ret - rb;
    return { ...r, rb, ex, estado: venc ? (ex > 0 ? 'acierto' : 'error') : 'abierta' }; }
  if (h.tipo === 'pares') { const b = bySim.get(h.par); if (!b) return { ...r, estado: 'sin datos' };
    for (let i = i0 + 1; i <= fin; i++) { const j = idxDe(b.s, Q.dayStr(s.t[i])); if (j < 0) continue; const z = (Math.log(s.c[i]) - h.alpha - h.hedge * Math.log(b.s.c[j])) / h.sd;
      if (Math.abs(z) < 0.5) return { ...r, estado: 'acierto', dias: i - i0, nota: `z llegó a ${nf(z, 2)}` }; if (i === fin) r.z = z; }
    return { ...r, estado: venc ? 'error' : 'abierta', nota: r.z != null ? `z actual ${nf(r.z, 2)}` : '' }; }
  if (h.tipo === 'rango') { const dentro = ret >= h.lo && ret <= h.hi; return { ...r, estado: venc ? (dentro ? 'acierto' : 'error') : 'abierta', nota: dentro ? 'hoy dentro del rango' : 'hoy fuera del rango' }; }
  return { ...r, estado: venc ? (ret > 0 ? 'acierto' : 'error') : 'abierta' };   // contrarian, season
}

// ---------- almacenamiento ----------
async function cargar() { if (API) { try { const r = await fetch(API, { cache: 'no-store' }); if (r.ok) { const j = await r.json(); if (Array.isArray(j)) return { list: j, donde: 'servidor' }; } } catch (e) { } }
  try { return { list: JSON.parse(localStorage.getItem(LS) || '[]'), donde: 'navegador' }; } catch (e) { return { list: [], donde: 'navegador' }; } }
async function guardar(list, donde) { const body = JSON.stringify(list);
  if (donde === 'servidor') { try { const r = await fetch(API, { method: 'POST', body, headers: { 'Content-Type': 'application/json' } }); if (r.ok) return 'servidor'; } catch (e) { } }
  try { localStorage.setItem(LS, body); } catch (e) { } return 'navegador'; }

// ---------- interfaz ----------
const EST = { acierto: '<span class="pos">✓ acierto</span>', parcial: '<span class="note">≈ parcial</span>', error: '<span class="neg">✗ error</span>', abierta: '<span style="color:var(--s1)">● abierta</span>', 'sin datos': '<span class="note">sin datos</span>' };
function render(list, donde, nuevas) {
  const ev = list.map(h => ({ h, r: evaluar(h) }));
  const card = TIPOS, rows = Object.keys(card).map(t => { const g = ev.filter(x => x.h.tipo === t), c = g.filter(x => ['acierto', 'parcial', 'error'].includes(x.r.estado)), ok = c.reduce((s, x) => s + (x.r.estado === 'acierto' ? 1 : x.r.estado === 'parcial' ? 0.5 : 0), 0);
    const rr = c.map(x => x.h.rel ? x.r.ex : (x.h.dir || 1) * x.r.ret).filter(v => v != null && isFinite(v));
    return `<tr><td><b>${card[t].name}</b><div class="note">${card[t].how}</div></td><td class="n">${g.filter(x => x.r.estado === 'abierta').length}</td><td class="n">${c.length}</td><td class="n">${c.length ? nf(ok / c.length * 100, 0) + '%' : '–'}</td><td class="n">${rr.length ? pc(rr.reduce((s, v) => s + v, 0) / rr.length) : '–'}</td></tr>`; }).join('');
  const abiertas = ev.filter(x => x.r.estado === 'abierta').sort((x, y) => y.h.fecha.localeCompare(x.h.fecha) || x.h.tipo.localeCompare(y.h.tipo));
  const cerradas = ev.filter(x => ['acierto', 'parcial', 'error'].includes(x.r.estado)).sort((x, y) => y.h.fecha.localeCompare(x.h.fecha)).slice(0, 40);
  const fila = ({ h, r }) => `<tr data-sim="${h.sim}"><td class="note">${h.fecha}</td><td><b>${h.sim}</b>${h.par ? '/' + h.par : ''}</td><td class="note">${TIPOS[h.tipo].name}</td><td>${h.texto}</td><td class="n">${r.dias != null ? `${r.dias}/${h.h}` : '–'}</td><td class="n ${r.ret >= 0 ? 'pos' : 'neg'}">${pc(r.ret)}${r.ex != null ? `<div class="note">vs SPY ${pc(r.ex)}</div>` : ''}</td><td>${EST[r.estado] || r.estado}${r.nota ? `<div class="note">${r.nota}</div>` : ''}</td></tr>`;
  const head = '<tr><th>Fecha</th><th>Activo</th><th>Método</th><th>Hipótesis</th><th class="n">Ruedas</th><th class="n">Resultado</th><th>Estado</th></tr>';
  $('hipo').innerHTML = `<p class="note">${list.length} hipótesis registradas (${abiertas.length} abiertas)${nuevas ? ` · <b>${nuevas} nuevas con los datos del ${fechaDatos}</b>` : ''} · guardadas en ${donde === 'servidor' ? '<code>hipotesis.json</code> (servidor local)' : 'este navegador (abrí con iniciar.bat para guardarlas en archivo)'}.</p>
    <h3 style="margin-top:10px">Tablero por método (fuera de muestra)</h3>
    <table class="kv"><tr><th>Método</th><th class="n">Abiertas</th><th class="n">Cerradas</th><th class="n">% acierto</th><th class="n">Resultado prom.</th></tr>${rows}</table>
    <p class="note">Acierto = 1, parcial = 0,5 (venció el plazo a favor sin tocar el objetivo), error = 0. Resultado prom.: retorno en la dirección de la hipótesis (o exceso sobre el S&amp;P 500). Se precisan varias semanas de ruedas para que estos números signifiquen algo.</p>
    <h3 style="margin-top:14px">Abiertas</h3><div class="scroll" style="max-height:460px"><table>${head}${abiertas.map(fila).join('') || '<tr><td colspan="7" class="note">Ninguna.</td></tr>'}</table></div>
    <h3 style="margin-top:14px">Cerradas recientes</h3><div class="scroll" style="max-height:380px"><table>${head}${cerradas.map(fila).join('') || '<tr><td colspan="7" class="note">Todavía ninguna: se van cerrando a medida que pasan las ruedas.</td></tr>'}</table></div>`;
  window.HIPO = { ev, porSim: sim => ev.filter(x => x.h.sim === sim || x.h.par === sim) };
}

(async () => {
  try {
    const { list, donde } = await cargar();
    const nuevas = generar(list), todas = list.concat(nuevas);
    const d2 = nuevas.length ? await guardar(todas, donde) : donde;
    render(todas, d2, nuevas.length);
  } catch (e) { $('hipo').innerHTML = `<p class="note">No se pudieron cargar las hipótesis: ${e.message}</p>`; }
})();
})();
