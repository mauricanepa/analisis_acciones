# Descarga precios (Yahoo Finance) y fundamentales para el universo de universo.csv
# y genera datos\datos.js para screener.html.
# Uso:  powershell -ExecutionPolicy Bypass -File actualizar.ps1
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$inv = [Globalization.CultureInfo]::InvariantCulture
$ua = @{ "User-Agent" = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36" }
$uni = Import-Csv -Path (Join-Path $root 'universo.csv') -Encoding UTF8
$BENCH = @('SPY','EEM','ARGT','CL=F','GC=F')

function Get-Json([string]$url, $session) {
  for ($k = 0; $k -lt 3; $k++) {
    try {
      if ($session) { return (Invoke-WebRequest -UseBasicParsing -Headers $ua -WebSession $session $url -TimeoutSec 30).Content | ConvertFrom-Json }
      else { return (Invoke-WebRequest -UseBasicParsing -Headers $ua $url -TimeoutSec 30).Content | ConvertFrom-Json }
    } catch { Start-Sleep -Milliseconds (800 * ($k + 1)) }
  }
  return $null
}
function N($x) { if ($null -eq $x) { return 'null' }; $d = [double]$x; if ([double]::IsNaN($d) -or [double]::IsInfinity($d)) { return 'null' }
  $a = [math]::Abs($d); $dec = if ($a -lt 1) { 5 } elseif ($a -lt 10) { 4 } elseif ($a -lt 1000) { 3 } else { 1 }
  return ([math]::Round($d, $dec)).ToString($inv) }
function JStr([string]$s) { return '"' + ($s -replace '\\', '\\' -replace '"', '\"') + '"' }

function Get-Series([string]$sym, [string]$range) {
  $j = Get-Json "https://query1.finance.yahoo.com/v8/finance/chart/$([uri]::EscapeDataString($sym))?range=$range&interval=1d&events=div,split"
  if ($null -eq $j -or $null -eq $j.chart.result) { return $null }
  $r = $j.chart.result[0]; if ($null -eq $r.timestamp) { return $null }
  $q = $r.indicators.quote[0]; $adj = $null
  if ($r.indicators.adjclose) { $adj = $r.indicators.adjclose[0].adjclose }
  $t = New-Object System.Text.StringBuilder; $c = New-Object System.Text.StringBuilder; $h = New-Object System.Text.StringBuilder; $l = New-Object System.Text.StringBuilder; $v = New-Object System.Text.StringBuilder
  $n = 0
  for ($i = 0; $i -lt $r.timestamp.Count; $i++) {
    $cl = $q.close[$i]; if ($null -eq $cl -or $null -eq $q.high[$i] -or $null -eq $q.low[$i]) { continue }
    $f = 1.0; if ($adj -and $null -ne $adj[$i] -and [double]$cl -ne 0) { $f = [double]$adj[$i] / [double]$cl }
    $day = [math]::Floor($r.timestamp[$i] / 86400)
    if ($n -gt 0) { [void]$t.Append(','); [void]$c.Append(','); [void]$h.Append(','); [void]$l.Append(','); [void]$v.Append(',') }
    [void]$t.Append($day); [void]$c.Append((N ([double]$cl * $f))); [void]$h.Append((N ([double]$q.high[$i] * $f))); [void]$l.Append((N ([double]$q.low[$i] * $f)))
    $vol = $q.volume[$i]; if ($null -eq $vol) { $vol = 0 }; [void]$v.Append([int64]$vol)
    $n++
  }
  if ($n -lt 30) { return $null }
  return "{`"cur`":$(JStr $r.meta.currency),`"t`":[$t],`"c`":[$c],`"h`":[$h],`"l`":[$l],`"v`":[$v]}"
}

$series = [ordered]@{}
$todo = New-Object System.Collections.ArrayList
foreach ($u in $uni) {
  if ($u.yahoo_usd) { [void]$todo.Add(@($u.yahoo_usd, '5y')) }
  if ($u.yahoo_local) { $rg = if (-not $u.yahoo_usd -or $u.yahoo_local -eq 'GGAL.BA') { '5y' } else { '1y' }; [void]$todo.Add(@($u.yahoo_local, $rg)) }
}
foreach ($b in $BENCH) { [void]$todo.Add(@($b, '5y')) }
$seen = @{}; $k = 0; $fail = @()
foreach ($it in $todo) {
  $sym = $it[0]; if ($seen.ContainsKey($sym)) { continue }; $seen[$sym] = 1; $k++
  $s = Get-Series $sym $it[1]
  if ($s) { $series[$sym] = $s; Write-Host ("[{0}/{1}] {2} ok" -f $k, $todo.Count, $sym) } else { $fail += $sym; Write-Host ("[{0}/{1}] {2} SIN DATOS" -f $k, $todo.Count, $sym) }
}

# Fundamentales
$sess = New-Object Microsoft.PowerShell.Commands.WebRequestSession
try { Invoke-WebRequest -UseBasicParsing -Headers $ua -WebSession $sess "https://fc.yahoo.com" -TimeoutSec 20 | Out-Null } catch {}
$crumb = $null; try { $crumb = (Invoke-WebRequest -UseBasicParsing -Headers $ua -WebSession $sess "https://query2.finance.yahoo.com/v1/test/getcrumb" -TimeoutSec 20).Content } catch {}
$fund = New-Object System.Collections.ArrayList
$FIELDS = @(
  @('summaryDetail','trailingPE','pe'), @('summaryDetail','forwardPE','fpe'), @('defaultKeyStatistics','priceToBook','pb'),
  @('defaultKeyStatistics','enterpriseToEbitda','evEbitda'), @('financialData','returnOnEquity','roe'), @('financialData','profitMargins','margin'),
  @('financialData','revenueGrowth','revG'), @('financialData','earningsGrowth','epsG'), @('financialData','debtToEquity','de'),
  @('summaryDetail','dividendYield','dy'), @('financialData','freeCashflow','fcf'), @('summaryDetail','marketCap','mcap'),
  @('financialData','targetMeanPrice','target'), @('financialData','recommendationMean','rec'), @('financialData','numberOfAnalystOpinions','nAn'),
  @('summaryDetail','beta','beta'), @('defaultKeyStatistics','pegRatio','peg'))
if ($crumb) {
  foreach ($u in $uni) {
    if (-not $u.yahoo_usd -or $u.tipo -eq 'ETF') { continue }
    $j = Get-Json "https://query2.finance.yahoo.com/v10/finance/quoteSummary/$([uri]::EscapeDataString($u.yahoo_usd))?modules=summaryDetail,defaultKeyStatistics,financialData&crumb=$crumb" $sess
    if ($null -eq $j -or $null -eq $j.quoteSummary.result) { Write-Host "fund $($u.yahoo_usd) SIN DATOS"; continue }
    $r = $j.quoteSummary.result[0]; $parts = @()
    foreach ($f in $FIELDS) { $o = $r.($f[0]); $val = $null; if ($o -and $o.($f[1]) -and $null -ne $o.($f[1]).raw) { $val = $o.($f[1]).raw }; $parts += "`"$($f[2])`":$(N $val)" }
    [void]$fund.Add("$(JStr $u.yahoo_usd):{$($parts -join ',')}")
    Write-Host "fund $($u.yahoo_usd) ok"
  }
} else { Write-Host "No se pudo obtener el crumb de Yahoo: sin fundamentales." }

# Universo y salida
$uj = ($uni | ForEach-Object { "{`"sim`":$(JStr $_.simbolo),`"usd`":$(JStr $_.yahoo_usd),`"loc`":$(JStr $_.yahoo_local),`"tipo`":$(JStr $_.tipo),`"sector`":$(JStr $_.sector),`"ratio`":$(if($_.ratio){N $_.ratio}else{'null'})}" }) -join ','
$sj = ($series.Keys | ForEach-Object { "$(JStr $_):$($series[$_])" }) -join ",`n"
$gen = (Get-Date).ToString('yyyy-MM-dd HH:mm')
$out = "window.QDATA={`"generado`":$(JStr $gen),`"bench`":[$((($BENCH|ForEach-Object{JStr $_}) -join ','))],`"universo`":[$uj],`"fund`":{$($fund -join ',')},`"series`":{`n$sj`n}};"
$dir = Join-Path $root 'datos'; New-Item -ItemType Directory -Force $dir | Out-Null
[IO.File]::WriteAllText((Join-Path $dir 'datos.js'), $out, (New-Object Text.UTF8Encoding $false))
Write-Host "Listo: $($series.Count) series, $($fund.Count) fundamentales. Fallaron: $($fail -join ', ')"
