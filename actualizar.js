// Botón "Actualizar datos": habla con servidor.ps1 (/api/estado y /api/actualizar).
// Si la página se abre sin el servidor, el botón queda deshabilitado y explica cómo iniciarlo.
(() => {
  const css = `#upd{position:fixed;top:12px;right:12px;z-index:50;display:flex;gap:8px;align-items:center;background:var(--surface,#fff);color:var(--ink,#191919);
    border:1px solid var(--border,rgba(0,0,0,.12));border-radius:10px;padding:6px 8px 6px 12px;box-shadow:0 4px 16px rgba(0,0,0,.12);font:13px system-ui,-apple-system,"Segoe UI",sans-serif;max-width:min(560px,calc(100vw - 24px))}
    #upd span{color:var(--ink2,#666);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #upd button{all:unset;cursor:pointer;padding:5px 12px;border-radius:7px;background:var(--s1,#257de0);color:#fff;font-weight:600;white-space:nowrap}
    #upd button:disabled{opacity:.5;cursor:default} #upd button:focus-visible{outline:2px solid var(--ink,#000)}
    #upd .spin{display:inline-block;animation:updspin 1s linear infinite} @keyframes updspin{to{transform:rotate(360deg)}}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const box = document.createElement('div'); box.id = 'upd'; box.innerHTML = '<span id="updTxt">…</span><button id="updBtn">⟳ Actualizar datos</button>'; document.body.appendChild(box);
  const txt = box.querySelector('#updTxt'), btn = box.querySelector('#updBtn');
  let was = false, timer = null;
  const base = location.pathname.includes('/screener/') ? '../' : '';
  const show = e => {
    if (e.corriendo) {
      was = true; btn.disabled = true; btn.innerHTML = '<span class="spin">⟳</span> Actualizando…';
      const paso = e.paso ? e.paso.replace('PASO ', 'Paso ') : 'Iniciando'; txt.textContent = paso + (e.linea && e.linea !== e.paso ? ' · ' + e.linea : '');
      if (!timer) timer = setInterval(poll, 2500);
    } else {
      if (timer) { clearInterval(timer); timer = null; }
      if (was) { txt.textContent = 'Listo. Recargando…'; setTimeout(() => location.reload(), 600); return; }
      btn.disabled = false; btn.textContent = '⟳ Actualizar datos';
      txt.textContent = e.ultima ? `Última actualización: ${e.ultima}${e.resultado && e.resultado !== 'ok' ? ' (' + e.resultado + ')' : ''}` : 'Sin actualizaciones desde el servidor';
    }
  };
  const poll = () => fetch(base + 'api/estado', { cache: 'no-store' }).then(r => r.json()).then(show).catch(() => {
    if (timer) { clearInterval(timer); timer = null; }
    btn.disabled = true; txt.textContent = 'Para actualizar, abrí la página con iniciar.bat';
  });
  btn.addEventListener('click', () => { btn.disabled = true; fetch(base + 'api/actualizar', { method: 'POST' }).then(r => r.json()).then(show).catch(poll); });
  poll();
})();
