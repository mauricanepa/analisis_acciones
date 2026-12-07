# Servidor local: sirve esta carpeta en http://localhost y actualiza los datos al arrancar.
# Uso: iniciar.bat (o iniciar.bat rapido para no actualizar al arrancar). Ctrl+C para cerrar.
param([switch]$SinActualizar, [switch]$NoAbrir)
$root = $PSScriptRoot
$log = Join-Path $root 'actualizacion.log'
$script:proc = $null

function Start-Actualizacion {
  if ($script:proc -and -not $script:proc.HasExited) { return }
  if (Test-Path $log) { Remove-Item $log -Force }
  $script:proc = Start-Process powershell -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$root\actualizar_todo.ps1`"" `
    -RedirectStandardOutput $log -WindowStyle Hidden -PassThru
  Write-Host "$(Get-Date -Format HH:mm) Actualización de datos iniciada..."
}
function Get-Estado {
  $corr = [bool]($script:proc -and -not $script:proc.HasExited)
  $ult = ''; $res = ''
  if (Test-Path "$root\ultima_actualizacion.txt") { $p = (Get-Content "$root\ultima_actualizacion.txt" -Raw).Trim().Split('|'); $ult = $p[0]; $res = $p[1] }
  $linea = ''; if (Test-Path $log) { $l = Get-Content $log -Tail 1 -ErrorAction SilentlyContinue; if ($l) { $linea = "$l" } }
  $paso = ''; if (Test-Path $log) { $m = Select-String -Path $log -Pattern '^PASO' | Select-Object -Last 1; if ($m) { $paso = $m.Line } }
  $esc = { param($s) ($s -replace '\\', '\\' -replace '"', '\"' -replace '[\x00-\x1f]', ' ') }
  return "{`"corriendo`":$($corr.ToString().ToLower()),`"ultima`":`"$(& $esc $ult)`",`"resultado`":`"$(& $esc $res)`",`"paso`":`"$(& $esc $paso)`",`"linea`":`"$(& $esc $linea)`"}"
}

$TIPOS = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json; charset=utf-8';
  '.csv' = 'text/csv; charset=utf-8'; '.md' = 'text/plain; charset=utf-8'; '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.ico' = 'image/x-icon' }

$l = $null; $port = $null
foreach ($p in 8090, 8091, 8092, 18734, 18735) {
  try { $l = New-Object System.Net.HttpListener; $l.Prefixes.Add("http://localhost:$p/"); $l.Start(); $port = $p; break } catch { $l = $null }
}
if (-not $l) { Write-Host "No se pudo abrir ningún puerto (8090-8092, 18734-18735)."; exit 1 }

$url = "http://localhost:$port/"
Write-Host ""
Write-Host "  Servidor en $url   (Ctrl+C para cerrar)"
Write-Host ""
if (-not $SinActualizar) { Start-Actualizacion }
if (-not $NoAbrir) { Start-Process $url }

$rootFull = [IO.Path]::GetFullPath($root)
while ($l.IsListening) {
  $ctx = $l.GetContext(); $req = $ctx.Request; $res = $ctx.Response
  try {
    $path = [Uri]::UnescapeDataString($req.Url.AbsolutePath)
    if ($path -eq '/api/estado') { $body = Get-Estado; $res.ContentType = 'application/json; charset=utf-8' }
    elseif ($path -eq '/api/actualizar' -and $req.HttpMethod -eq 'POST') { Start-Actualizacion; $body = Get-Estado; $res.ContentType = 'application/json; charset=utf-8' }
    elseif ($path -eq '/api/hipotesis') {
      # registro de hipótesis del screener: GET lo devuelve, POST lo reemplaza (con copia de respaldo)
      $hf = Join-Path $root 'hipotesis.json'; $res.ContentType = 'application/json; charset=utf-8'
      if ($req.HttpMethod -eq 'POST') {
        $sr = New-Object IO.StreamReader($req.InputStream, [Text.Encoding]::UTF8); $txt = $sr.ReadToEnd(); $sr.Close()
        if ($txt.TrimStart().StartsWith('[') -and $txt.Length -lt 20MB) {
          if (Test-Path $hf) { Copy-Item $hf (Join-Path $root 'hipotesis.bak.json') -Force }
          [IO.File]::WriteAllText($hf, $txt, (New-Object Text.UTF8Encoding $false)); $body = '{"ok":true}'
        } else { $res.StatusCode = 400; $body = '{"ok":false}' }
      } else { $body = if (Test-Path $hf) { [IO.File]::ReadAllText($hf) } else { '[]' } }
    }
    else {
      if ($path -eq '/' -or $path -eq '') { $path = '/index.html' }
      $file = [IO.Path]::GetFullPath((Join-Path $rootFull $path.TrimStart('/')))
      if (-not $file.StartsWith($rootFull) -or -not (Test-Path $file -PathType Leaf)) { $res.StatusCode = 404; $body = 'No encontrado'; $res.ContentType = 'text/plain; charset=utf-8' }
      else {
        $ext = [IO.Path]::GetExtension($file).ToLower(); $res.ContentType = if ($TIPOS[$ext]) { $TIPOS[$ext] } else { 'application/octet-stream' }
        $res.AddHeader('Cache-Control', 'no-store')
        $bytes = [IO.File]::ReadAllBytes($file); $res.OutputStream.Write($bytes, 0, $bytes.Length); $res.Close(); continue
      }
    }
    $b = [Text.Encoding]::UTF8.GetBytes($body); $res.AddHeader('Cache-Control', 'no-store'); $res.OutputStream.Write($b, 0, $b.Length)
  } catch { try { $res.StatusCode = 500 } catch {} }
  try { $res.Close() } catch {}
}
