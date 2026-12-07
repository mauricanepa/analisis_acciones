# Captura las pantallas de los videos explicativos con Edge sin ventana (headless), via Chrome DevTools Protocol.
# Requiere el servidor corriendo (iniciar.bat). Uso: powershell -ExecutionPolicy Bypass -File videos\capturar.ps1 [-Puerto 8090]
# Genera videos\img\*.jpg y videos\img\escenas.js (posiciones de los elementos para los resaltados).
param([int]$Puerto = 8090, [int]$Ancho = 1440, [int]$Alto = 810, [string]$Solo = '')
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$img = Join-Path $root 'img'
New-Item -ItemType Directory -Force $img | Out-Null
$base = "http://localhost:$Puerto/"
try { Invoke-WebRequest "${base}api/estado" -UseBasicParsing -TimeoutSec 3 | Out-Null } catch { Write-Host "No hay servidor en $base. Abri iniciar.bat primero."; exit 1 }

$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { Write-Host 'No se encontro Microsoft Edge.'; exit 1 }
$perfil = Join-Path $env:TEMP 'videos_edge_perfil'
$dbg = 9333
$p = Start-Process $edge -ArgumentList "--headless=new --remote-debugging-port=$dbg --user-data-dir=`"$perfil`" --hide-scrollbars --no-first-run --disable-extensions --window-size=$Ancho,$Alto about:blank" -PassThru
try {
  $ws = $null
  for ($i = 0; $i -lt 40 -and -not $ws; $i++) {
    Start-Sleep -Milliseconds 250
    try { $t = (Invoke-WebRequest "http://127.0.0.1:$dbg/json" -UseBasicParsing -TimeoutSec 2).Content | ConvertFrom-Json; $ws = (@($t) | ForEach-Object { $_ } | Where-Object { $_.type -eq 'page' } | Select-Object -First 1).webSocketDebuggerUrl } catch {}
  }
  if (-not $ws) { throw 'Edge no respondio en el puerto de depuracion.' }
  $sock = New-Object System.Net.WebSockets.ClientWebSocket
  $sock.ConnectAsync([Uri]$ws, [Threading.CancellationToken]::None).Wait()
  $script:id = 0
  function Send-Cdp($method, $params = @{}) {
    $script:id++; $myId = $script:id
    $json = @{ id = $myId; method = $method; params = $params } | ConvertTo-Json -Depth 10 -Compress
    $b = [Text.Encoding]::UTF8.GetBytes($json)
    $sock.SendAsync((New-Object ArraySegment[byte] -ArgumentList (, $b)), 'Text', $true, [Threading.CancellationToken]::None).Wait()
    $buf = New-Object byte[] 1048576
    while ($true) {
      $ms = New-Object IO.MemoryStream
      do { $r = $sock.ReceiveAsync((New-Object ArraySegment[byte] -ArgumentList (, $buf)), [Threading.CancellationToken]::None).Result; $ms.Write($buf, 0, $r.Count) } while (-not $r.EndOfMessage)
      $txt = [Text.Encoding]::UTF8.GetString($ms.ToArray())
      if ($txt -match ('^\{"id":' + $myId + ',')) {
        $o = $txt | ConvertFrom-Json
        if ($o.error) { throw "$method : $($o.error.message)" }
        return $o.result
      }
    }
  }
  function Invoke-Js($code) {
    $r = Send-Cdp 'Runtime.evaluate' @{ expression = $code; returnByValue = $true; awaitPromise = $true }
    if ($r.exceptionDetails) { throw "JS: $($r.exceptionDetails.exception.description)" }
    return $r.result.value
  }
  Send-Cdp 'Emulation.setDeviceMetricsOverride' @{ width = $Ancho; height = $Alto; deviceScaleFactor = 1; mobile = $false } | Out-Null
  Send-Cdp 'Emulation.setEmulatedMedia' @{ features = @(@{ name = 'prefers-color-scheme'; value = 'light' }) } | Out-Null

  # Utilidades que se inyectan en cada pagina: H(texto) busca un h2/h3, go(el) hace scroll, R({...}) mide elementos.
  $util = @'
window.H = (t, sel) => [...document.querySelectorAll(sel || 'h2,h3')].find(e => e.textContent.includes(t));
window.go = (el, off) => { if (typeof el === 'string') el = document.querySelector(el); window.scrollTo(0, el.getBoundingClientRect().top + scrollY - (off == null ? 24 : off)); };
window.R = o => { const out = {}; for (const k in o) { let e = o[k]; if (typeof e === 'string') e = document.querySelector(e); if (!e) continue; const b = e.getBoundingClientRect();
  out[k] = [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; } return JSON.stringify(out); };
window.wait = ms => new Promise(r => setTimeout(r, ms));
window.PICK = () => { const s = ['NVDA', 'MSFT', 'AAPL', 'GOOGL'].find(x => document.querySelector('tr[data-sim="' + x + '"]')); return s || document.querySelector('tr[data-sim]').dataset.sim; };
'@

  $rep = 'GGAL_analisis_tecnico.html'
  $scr = 'screener/screener.html'
  # Cada toma: id, pagina, y JS que prepara la pantalla y devuelve R({...}) con las zonas a resaltar.
  $tomas = @(
    @('inicio_portada', '', "go(document.body,0); R({boton:'#upd', tarjetas:'.wrap', screener:'a.card:nth-of-type(1)', ggal:'a.card:nth-of-type(2)', ypf:'a.card:nth-of-type(3)'})"),
    @('inicio_corriendo', '', "document.getElementById('updBtn').disabled=true; document.getElementById('updBtn').innerHTML='<span class=spin>&#10227;</span> Actualizando&hellip;'; document.getElementById('updTxt').innerHTML='Paso 2/2: screener (3 a 4 minutos) &middot; [57/127] NVDA'; R({boton:'#upd'})"),
    @('inicio_sinservidor', '', "document.getElementById('updBtn').disabled=true; document.getElementById('updTxt').innerHTML='Para actualizar, abr&iacute; la p&aacute;gina con iniciar.bat'; R({boton:'#upd'})"),

    @('rep_portada', $rep, "go(document.body,0); R({titulo:'h1', resumen:'#summary', boton:'#upd'})"),
    @('rep_grafico', $rep, "go('#chartTop',10); R({mercado:'#symSeg', tf:'#tfSeg', rango:'#rngSeg', grafico:'#chartbox'})"),
    @('rep_tooltip', $rep, "go('#chartTop',10); R({grafico:'#chartbox', tip:'#tip'})", 'mouse:grafico:0.82:0.3'),
    @('rep_byma', $rep, "document.querySelector('#symSeg button:nth-child(2)').click(); await wait(400); go('#chartTop',10); R({mercado:'#symSeg', grafico:'#chartbox'})"),
    @('rep_semanal', $rep, "document.querySelector('#symSeg button:nth-child(1)').click(); document.querySelector('#tfSeg button[data-tf=W]').click(); await wait(500); go('#chartTop',10); R({tf:'#tfSeg', rango:'#rngSeg', grafico:'#chartbox'})"),
    @('rep_indicadores', $rep, "go(H('Indicadores','h2')); R({tablas:'#indTables'})"),
    @('rep_niveles', $rep, "go(H('Niveles clave','h2')); R({titulo:H('Niveles clave','h2')})"),
    @('rep_comparacion', $rep, "go(H('Comparaci','h2')); R({ccl:document.getElementById('ccl').closest('li')})"),
    @('rep_escenarios', $rep, "go(H('confirmar','h2')); R({alza:H('Rebote','h3').parentElement, baja:H('Sigue la baja','h3').parentElement})"),

    @('ew_texto', $rep, "go('#ewSection'); R({texto:'#ewText'})"),
    @('ew_explorador', $rep, "go(H('Explorador','h3')); R({stats:'#ewStats', top:'#ewTop', primero:'#ewTop > *:first-child', boton:'[data-show=\'0\']'})"),
    @('ew_grafico', $rep, "document.querySelector('[data-show=\'0\']').click(); await wait(500); go('#chartTop',10); R({grafico:'#chartbox', sel:'#ewSelTxt'})"),
    @('ew_semanal', $rep, "document.querySelector('#tfSeg button[data-tf=W]').click(); await wait(800); go(H('Explorador','h3')); R({ctx:'#ewCtx', primero:'#ewTop > *:first-child'})"),
    @('ew_semanal_grafico', $rep, "document.querySelector('#tfSeg button[data-tf=W]').click(); await wait(800); document.querySelector('[data-show=\'0\']').click(); await wait(500); go('#chartTop',10); R({grafico:'#chartbox', sel:'#ewSelTxt'})"),
    @('ew_todas', $rep, "const d=document.querySelector('#ewSection details'); d.open=true; await wait(300); go(d); R({tabla:d})"),

    @('scr_portada', $scr, "go(document.body,0); R({meta:'#meta', aviso:'.disc'})"),
    @('scr_perfiles', $scr, "go(H('Oportunidades','h2')); R({perfiles:'#profiles', primero:'#profiles > *:first-child', fila:'#profiles tr[data-sim]'})"),
    @('scr_detalle', $scr, "showDetail(PICK()); await wait(1500); go('#detail',0); R({titulo:'#dTitle', cabecera:'#dHead', mc:document.getElementById('cMC').closest('.card')})"),
    @('scr_precio', $scr, "showDetail(PICK()); await wait(1500); go(document.getElementById('cPrice').closest('.card')); R({precio:document.getElementById('cPrice').closest('.card')})"),
    @('scr_riesgo', $scr, "showDetail(PICK()); await wait(1500); go(document.getElementById('pRisk').closest('.card')); R({riesgo:document.getElementById('pRisk').closest('.card'), stats:document.getElementById('pStats').closest('.card')})"),
    @('scr_relativo', $scr, "showDetail(PICK()); await wait(1500); go(document.getElementById('pRel').closest('.card')); R({rel:document.getElementById('pRel').closest('.card'), mc:document.getElementById('pMC').closest('.card')})"),
    @('scr_backtest', $scr, "showDetail(PICK()); await wait(1500); go(document.getElementById('pBT').closest('.card')); R({bt:document.getElementById('pBT').closest('.card')})"),
    @('scr_volumen', $scr, "showDetail(PICK()); await wait(1500); go(document.getElementById('pVol').closest('.card')); R({vol:document.getElementById('pVol').closest('.card'), fund:document.getElementById('pFund').closest('.card')})"),
    @('scr_ranking', $scr, "go(H('Ranking','h2')); R({filtros:'.filters', cabecera:'#rank thead', tabla:'#rank'})"),
    @('scr_pares', $scr, "go(H('Pares','h2')); R({tabla:'#pairs'})"),
    @('scr_cedears', $scr, "go(H('CEDEARs: CCL','h2')); R({tabla:'#ced'})")
  )

  $escenas = [ordered]@{}
  $previo = Join-Path $img 'escenas.js'
  if ($Solo -and (Test-Path $previo)) {
    # Con -Solo se rehacen algunas tomas y se conservan las demas.
    $m = [regex]::Match([IO.File]::ReadAllText($previo), 'window\.TOMAS = (\{.*?\});')
    if ($m.Success) { ($m.Groups[1].Value | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $escenas[$_.Name] = $_.Value } }
  }
  $ultima = $null
  foreach ($t in $tomas) {
    if ($Solo -and $t[0] -notlike $Solo) { continue }
    $tid, $pag, $js = $t[0], $t[1], $t[2]
    Write-Host "  $tid"
    Send-Cdp 'Page.navigate' @{ url = "$base$pag" } | Out-Null
    Start-Sleep -Milliseconds 300
    for ($i = 0; $i -lt 60; $i++) { if ((Invoke-Js 'document.readyState') -eq 'complete') { break }; Start-Sleep -Milliseconds 200 }
    Start-Sleep -Milliseconds 1200
    Invoke-Js $util | Out-Null
    $js = $js -replace '^(.*)R\(\{', '$1return R({'
    $rects = Invoke-Js "(async () => { $js })()"
    if ($t.Count -gt 3 -and $t[3] -like 'mouse:*') {
      $m = $t[3].Split(':'); $box = ($rects | ConvertFrom-Json).($m[1])
      $mx = $box[0] + $box[2] * [double]::Parse($m[2], [Globalization.CultureInfo]::InvariantCulture)
      $my = $box[1] + $box[3] * [double]::Parse($m[3], [Globalization.CultureInfo]::InvariantCulture)
      Send-Cdp 'Input.dispatchMouseEvent' @{ type = 'mouseMoved'; x = $mx; y = $my } | Out-Null
      Start-Sleep -Milliseconds 300
      $rects = Invoke-Js "R({grafico:'#chartbox', tip:'#tip'})"
    }
    Start-Sleep -Milliseconds 500
    $shot = Send-Cdp 'Page.captureScreenshot' @{ format = 'jpeg'; quality = 80 }
    [IO.File]::WriteAllBytes((Join-Path $img "$tid.jpg"), [Convert]::FromBase64String($shot.data))
    $escenas[$tid] = $rects | ConvertFrom-Json
  }
  $json = $escenas | ConvertTo-Json -Depth 6 -Compress
  $fecha = Get-Date -Format 'yyyy-MM-dd HH:mm'
  [IO.File]::WriteAllText((Join-Path $img 'escenas.js'), "window.TOMAS = $json;`nwindow.TOMAS_FECHA = '$fecha'; window.TOMAS_TAM = [$Ancho, $Alto];`n")
  Write-Host "Listo: $($tomas.Count) capturas en $img"
} finally {
  if ($sock) { try { $sock.Dispose() } catch {} }
  try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch {}
  Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*videos_edge_perfil*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
