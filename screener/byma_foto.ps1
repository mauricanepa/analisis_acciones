# Foto de opciones de BYMA (datos abiertos, gratis) para la página de opciones.
# La usan servidor.ps1 (/api/opciones) y actualizar.ps1. Guarda una foto por día en screener\datos\opciones_hist\AAAA-MM-DD.json
# (se reescribe en cada consulta con precios, así la última del día queda como cierre).
# Formato: {"fecha":"AAAA-MM-DD HH:mm","vivo":true|false,
#           "spot":{"GGAL":[último,cierre anterior,cierre,volumen],...},
#           "cauc":[[días,TNA,monto],...],
#           "filas":[[subyacente,especie,"C"|"P",base,vencimiento,compra,venta,último,volumen,cierre anterior,cierre],...]}
# BYMA sólo publica precios en horario de mercado; fuera de horario se devuelve la última foto guardada.

function Get-BymaJsonNum($x) { if ($null -eq $x) { return '0' }; $d = [double]$x; if ([double]::IsNaN($d) -or [double]::IsInfinity($d)) { return '0' }; return $d.ToString('0.########', [Globalization.CultureInfo]::InvariantCulture) }
function Get-BymaJsonStr([string]$s) { return '"' + ($s -replace '\\', '\\' -replace '"', '\"') + '"' }

function Invoke-BymaFree([string]$ep) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $r = Invoke-WebRequest -UseBasicParsing -Method Post -Headers @{ 'User-Agent' = 'Mozilla/5.0'; 'Content-Type' = 'application/json' } `
    -Body '{"excludeZeroPxAndQty":false,"T2":false,"T1":false,"T0":true}' "https://open.bymadata.com.ar/vanoms-be-core/rest/api/bymadata/free/$ep" -TimeoutSec 40
  $j = $r.Content | ConvertFrom-Json
  # algunos paneles vienen como lista y otros como { data: [...] }; en una lista, $j.data da una lista de nulos
  if ($j -is [array]) { return $j } elseif ($j.data) { return @($j.data) } else { return @($j) }
}

# Baja la foto. Devuelve el JSON (string). Si BYMA no tiene precios, devuelve la última foto guardada con "vivo":false.
function Get-BymaFoto([string]$root) {
  $dir = Join-Path $root 'screener\datos\opciones_hist'
  try {
    $rows = Invoke-BymaFree 'options'
    $con = @($rows | Where-Object { $_.trade -gt 0 -or $_.closingPrice -gt 0 -or $_.bidPrice -gt 0 -or $_.offerPrice -gt 0 -or $_.previousClosingPrice -gt 0 })
    # fuera de rueda BYMA deja sólo cierres: no se pisa la última foto buena (los precios llegan con unos 20 min de demora)
    $hora = Get-Date; $enRueda = $hora.DayOfWeek -notin 'Saturday', 'Sunday' -and $hora.TimeOfDay -ge '10:30' -and $hora.TimeOfDay -le '17:45'
    $puntas = @($con | Where-Object { $_.trade -gt 0 -or $_.bidPrice -gt 0 -or $_.offerPrice -gt 0 })
    if ($enRueda -and $puntas.Count -gt 20) {
      $f = foreach ($x in $con) {
        $m = [regex]::Match($x.symbol, '^[A-Z0-9]{3}[CV](\d+(?:\.\d+)?)'); if (-not $m.Success) { continue }
        '[' + (@((Get-BymaJsonStr $x.underlyingSymbol), (Get-BymaJsonStr $x.symbol), (Get-BymaJsonStr $(if ($x.optionType -eq 'PUT') { 'P' } else { 'C' })),
          (Get-BymaJsonNum $m.Groups[1].Value), (Get-BymaJsonStr $x.maturityDate), (Get-BymaJsonNum $x.bidPrice), (Get-BymaJsonNum $x.offerPrice),
          (Get-BymaJsonNum $x.trade), (Get-BymaJsonNum $x.volume), (Get-BymaJsonNum $x.previousClosingPrice), (Get-BymaJsonNum $x.closingPrice)) -join ',') + ']' }
      $unds = @($con | ForEach-Object { $_.underlyingSymbol } | Sort-Object -Unique)
      # precio de los subyacentes: panel líder y panel general (la fila con más volumen de cada especie)
      $sp = @{}
      foreach ($ep in 'leading-equity', 'general-equity') {
        try { foreach ($e in (Invoke-BymaFree $ep)) { if ($unds -notcontains $e.symbol) { continue }
            $prev = $sp[$e.symbol]; if ($prev -and $prev.volume -ge $e.volume) { continue }; $sp[$e.symbol] = $e } } catch {}
      }
      $spot = foreach ($k in $sp.Keys) { $e = $sp[$k]; "$(Get-BymaJsonStr $k):[$(Get-BymaJsonNum $e.trade),$(Get-BymaJsonNum $e.previousClosingPrice),$(Get-BymaJsonNum $e.closingPrice),$(Get-BymaJsonNum $e.volume)]" }
      # caución en pesos: tasa (TNA %) por plazo
      $cau = @()
      try { $cau = foreach ($c in (Invoke-BymaFree 'cauciones')) { if ($c.symbol -notlike 'PESOS-*') { continue }
          $t = if ($c.trade -gt 0) { $c.trade } elseif ($c.closingPrice -gt 0) { $c.closingPrice } else { 0 }; if ($t -le 0) { continue }; $t = 100 * $t  # BYMA la publica como fracción (0,227 = 22,7%)
          "[$(Get-BymaJsonNum $c.daysToMaturity),$(Get-BymaJsonNum $t),$(Get-BymaJsonNum $c.volumeAmount)]" } } catch {}
      $now = Get-Date
      $json = "{`"fecha`":$(Get-BymaJsonStr $now.ToString('yyyy-MM-dd HH:mm')),`"vivo`":true,`"spot`":{$($spot -join ',')},`"cauc`":[$($cau -join ',')],`"filas`":[$($f -join ',')]}"
      New-Item -ItemType Directory -Force $dir | Out-Null
      [IO.File]::WriteAllText((Join-Path $dir ($now.ToString('yyyy-MM-dd') + '.json')), $json, (New-Object Text.UTF8Encoding $false))
      return $json
    }
  } catch { Write-Host "BYMA: $($_.Exception.Message)" }
  return Get-BymaUltimaFoto $root
}

# Última foto guardada (o la foto vieja del screener, convertida), marcada "vivo":false.
function Get-BymaUltimaFoto([string]$root) {
  $dir = Join-Path $root 'screener\datos\opciones_hist'
  if (Test-Path $dir) {
    $u = Get-ChildItem $dir -Filter '*.json' | Sort-Object Name | Select-Object -Last 1
    if ($u) { return ([IO.File]::ReadAllText($u.FullName)) -replace '"vivo":true', '"vivo":false' }
  }
  $old = Join-Path $root 'screener\datos\opciones_byma.json'
  if (Test-Path $old) {
    # formato viejo: filas de 9 columnas, sin cierre anterior ni cierre ni precio del subyacente
    $t = [IO.File]::ReadAllText($old)
    return $t -replace '^\{', '{"vivo":false,"spot":{},"cauc":[],' -replace '\]\]\}$', ',0,0]]}' -replace '\],\[', ',0,0],['
  }
  return '{"fecha":"","vivo":false,"spot":{},"cauc":[],"filas":[]}'
}

# Todas las fotos guardadas de un subyacente (para la historia de la volatilidad implícita).
function Get-BymaHistoria([string]$root, [string]$und) {
  $dir = Join-Path $root 'screener\datos\opciones_hist'; $out = @()
  if (-not (Test-Path $dir)) { return '[]' }
  $pat = '\["' + [regex]::Escape($und) + '",[^\]]*\]'
  foreach ($fi in (Get-ChildItem $dir -Filter '*.json' | Sort-Object Name)) {
    $t = [IO.File]::ReadAllText($fi.FullName)
    $fe = [regex]::Match($t, '"fecha":"([^"]*)"').Groups[1].Value
    $sp = [regex]::Match($t, '"' + [regex]::Escape($und) + '":\[[^\]]*\]').Value
    $rows = [regex]::Matches($t, $pat) | ForEach-Object { $_.Value }
    if (-not $rows) { continue }
    $out += "{`"fecha`":$(Get-BymaJsonStr $fe),`"spot`":{$sp},`"filas`":[$($rows -join ',')]}"
  }
  return '[' + ($out -join ',') + ']'
}
