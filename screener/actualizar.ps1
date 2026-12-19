# Descarga precios (Yahoo Finance) y fundamentales para el universo de universo.csv
# y genera datos\datos.js para screener.html.
# Uso:  powershell -ExecutionPolicy Bypass -File actualizar.ps1
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$inv = [Globalization.CultureInfo]::InvariantCulture
$ua = @{ "User-Agent" = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36" }
$uni = Import-Csv -Path (Join-Path $root 'universo.csv') -Encoding UTF8
$BENCH = @('SPY','EEM','ARGT','CL=F','GC=F','DX-Y.NYB','^IRX','^FVX','^TNX','^TYX',   # + índice dólar (DXY) y tasas del Tesoro
  'TLT','IEF','HYG','LQD','BTC-USD','^VIX','EFA','FXI','XLK','XLV','XLI','XLB','XLU','XLP','XLY','XLC','XLRE','XLE','XLF')   # flujos: bonos, crédito, cripto, volatilidad, regiones y sectores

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
  $t = New-Object System.Text.StringBuilder; $o = New-Object System.Text.StringBuilder; $c = New-Object System.Text.StringBuilder; $h = New-Object System.Text.StringBuilder; $l = New-Object System.Text.StringBuilder; $v = New-Object System.Text.StringBuilder
  $n = 0
  for ($i = 0; $i -lt $r.timestamp.Count; $i++) {
    $cl = $q.close[$i]; if ($null -eq $cl -or $null -eq $q.high[$i] -or $null -eq $q.low[$i]) { continue }
    $f = 1.0; if ($adj -and $null -ne $adj[$i] -and [double]$cl -ne 0) { $f = [double]$adj[$i] / [double]$cl }
    $day = [math]::Floor($r.timestamp[$i] / 86400)
    if ($n -gt 0) { [void]$t.Append(','); [void]$o.Append(','); [void]$c.Append(','); [void]$h.Append(','); [void]$l.Append(','); [void]$v.Append(',') }
    [void]$t.Append($day); [void]$o.Append($(if ($null -ne $q.open[$i]) { N ([double]$q.open[$i] * $f) } else { 'null' })); [void]$c.Append((N ([double]$cl * $f))); [void]$h.Append((N ([double]$q.high[$i] * $f))); [void]$l.Append((N ([double]$q.low[$i] * $f)))
    $vol = $q.volume[$i]; if ($null -eq $vol) { $vol = 0 }; [void]$v.Append([int64]$vol)
    $n++
  }
  if ($n -lt 30) { return $null }
  return "{`"cur`":$(JStr $r.meta.currency),`"t`":[$t],`"o`":[$o],`"c`":[$c],`"h`":[$h],`"l`":[$l],`"v`":[$v]}"
}

$series = [ordered]@{}
$todo = New-Object System.Collections.ArrayList
foreach ($u in $uni) {
  if ($u.yahoo_usd) { [void]$todo.Add(@($u.yahoo_usd, '5y')) }
  if ($u.yahoo_local) { $rg = if (-not $u.yahoo_usd -or $u.yahoo_local -eq 'GGAL.BA') { '5y' } elseif ($u.tipo -eq 'ARG') { '2y' } else { '1y' }; [void]$todo.Add(@($u.yahoo_local, $rg)) }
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
# Los ratios que mezclan precio con balance (P/B, P/E, EV/EBITDA, FCF yield) se calculan acá y no se toman de Yahoo:
# para ADRs Yahoo mezcla monedas (balance en ARS/TWD/... contra precio en USD) y ratios de ADR (ej. GGAL P/B 6,8 en vez de ~0,8).
# Se usa la capitalización en USD de Yahoo y el balance de fundamentals-timeseries, que trae la moneda de cada dato;
# ARS se convierte al CCL (GGAL.BA*10/GGAL), que es el tipo de cambio con que se valúa el ADR; el resto al tipo de cambio de Yahoo.
$SIN_EBITDA = @('GS','MS','AXP','NU','BYMA')   # financieras: EV/EBITDA y flujo libre no aplican (igual que bancos)
$TS_TYPES = 'trailingNetIncome,trailingEBITDA,trailingFreeCashFlow,trailingTotalRevenue,quarterlyNetIncome,quarterlyEBITDA,quarterlyFreeCashFlow,quarterlyTotalRevenue,quarterlyStockholdersEquity,quarterlyTotalDebt,quarterlyCashAndCashEquivalents,annualNetIncome,annualEBITDA,annualFreeCashFlow,annualTotalRevenue,annualStockholdersEquity,annualTotalDebt,annualCashAndCashEquivalents'
$FX = @{ 'USD' = 1.0 }
function Get-Last($res, [string]$type) {
  $x = $res | Where-Object { $_.meta.type[0] -eq $type } | Select-Object -First 1
  if (-not $x) { return $null }
  $v = @($x.$type | Where-Object { $_ -and $null -ne $_.reportedValue.raw }) | Sort-Object asOfDate | Select-Object -Last 1
  if (-not $v) { return $null }
  if (([datetime]::Today - [datetime]::Parse($v.asOfDate, $inv)).TotalDays -gt 550) { return $null }   # dato viejo
  return @{ v = [double]$v.reportedValue.raw; cur = "$($v.currencyCode)"; fecha = $v.asOfDate }
}
function Get-Item2($res, [string]$q, [string]$a) { $r = Get-Last $res $q; if ($r) { return $r }; return (Get-Last $res $a) }
# Últimos 12 meses: suma de los 4 trimestres más recientes si son consecutivos y más nuevos que el "trailing" de Yahoo
# (que a veces queda atrasado, ej. GGAL); si no, el trailing; si no, el último anual.
function Get-TTM($res, [string]$base) {
  $tr = Get-Last $res "trailing$base"
  $x = $res | Where-Object { $_.meta.type[0] -eq "quarterly$base" } | Select-Object -First 1
  if ($x) {
    $q = @($x."quarterly$base" | Where-Object { $_ -and $null -ne $_.reportedValue.raw } | Sort-Object asOfDate | Select-Object -Last 4)
    if ($q.Count -eq 4) {
      $d0 = [datetime]::Parse($q[0].asOfDate, $inv); $d3 = [datetime]::Parse($q[3].asOfDate, $inv)
      $nuevo = (-not $tr) -or ($d3 -gt [datetime]::Parse($tr.fecha, $inv))
      if (($d3 - $d0).TotalDays -lt 300 -and ([datetime]::Today - $d3).TotalDays -lt 550 -and $nuevo) {
        return @{ v = [double](($q | ForEach-Object { [double]$_.reportedValue.raw } | Measure-Object -Sum).Sum); cur = "$($q[3].currencyCode)"; fecha = $q[3].asOfDate }
      }
    }
  }
  if ($tr) { return $tr }
  return (Get-Last $res "annual$base")
}
function Get-FX([string]$cur) {   # unidades de $cur por 1 USD
  if (-not $cur) { $cur = 'USD' }
  if ($FX.ContainsKey($cur)) { return $FX[$cur] }
  $rate = $null
  if ($cur -eq 'ARS') {
    $a = Get-Json "https://query1.finance.yahoo.com/v8/finance/chart/GGAL.BA?range=5d&interval=1d"; $b = Get-Json "https://query1.finance.yahoo.com/v8/finance/chart/GGAL?range=5d&interval=1d"
    if ($a -and $b) { $rate = [double]$a.chart.result[0].meta.regularMarketPrice * 10 / [double]$b.chart.result[0].meta.regularMarketPrice }
  } else {
    $j = Get-Json "https://query1.finance.yahoo.com/v8/finance/chart/USD$cur=X?range=5d&interval=1d"
    if ($j -and $j.chart.result) { $rate = [double]$j.chart.result[0].meta.regularMarketPrice }
    if ($cur -eq 'GBp' -and $rate) { $rate = $rate * 100 }
  }
  $FX[$cur] = $rate; Write-Host "  tipo de cambio $cur/USD = $rate"
  return $rate
}
function ToUSD($it) { if (-not $it) { return $null }; $fx = Get-FX $it.cur; if (-not $fx) { return $null }; return $it.v / $fx }

if ($crumb) {
  $p2 = [int64]([DateTimeOffset]::UtcNow.ToUnixTimeSeconds()); $p1 = $p2 - 3 * 365 * 86400
  foreach ($u in $uni) {
    if (-not $u.yahoo_usd -or $u.tipo -eq 'ETF') { continue }
    $sy = [uri]::EscapeDataString($u.yahoo_usd)
    $j = Get-Json "https://query2.finance.yahoo.com/v10/finance/quoteSummary/$sy`?modules=price,summaryDetail,defaultKeyStatistics,financialData&crumb=$crumb" $sess
    if ($null -eq $j -or $null -eq $j.quoteSummary.result) { Write-Host "fund $($u.yahoo_usd) SIN DATOS"; continue }
    $r = $j.quoteSummary.result[0]; $vals = [ordered]@{}
    foreach ($f in $FIELDS) { $o = $r.($f[0]); $val = $null; if ($o -and $o.($f[1]) -and $null -ne $o.($f[1]).raw) { $val = $o.($f[1]).raw }; $vals[$f[2]] = $val }
    if ($r.price -and $r.price.marketCap -and $r.price.marketCap.raw) { $vals['mcap'] = [double]$r.price.marketCap.raw }
    foreach ($k2 in 'pe','pb','evEbitda','fcf','roe','margin','de') { $vals[$k2] = $null }   # se recalculan abajo
    $vals['cur'] = $null; $vals['fx'] = $null; $vals['balance'] = $null
    $ts = Get-Json "https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/$sy`?type=$TS_TYPES&period1=$p1&period2=$p2&crumb=$crumb" $sess
    $res = if ($ts -and $ts.timeseries.result) { $ts.timeseries.result } else { @() }
    $ni = Get-TTM $res 'NetIncome'; $eb = Get-TTM $res 'EBITDA'; $fc = Get-TTM $res 'FreeCashFlow'; $rv = Get-TTM $res 'TotalRevenue'
    $eq = Get-Item2 $res 'quarterlyStockholdersEquity' 'annualStockholdersEquity'
    $dt = Get-Item2 $res 'quarterlyTotalDebt' 'annualTotalDebt'; $ca = Get-Item2 $res 'quarterlyCashAndCashEquivalents' 'annualCashAndCashEquivalents'
    $fin = ($u.sector -eq 'Bancos') -or ($SIN_EBITDA -contains $u.simbolo)
    $mc = $vals['mcap']
    if ($eq) { $vals['cur'] = $eq.cur; $vals['fx'] = Get-FX $eq.cur; $vals['balance'] = $eq.fecha }
    $eqU = ToUSD $eq; $niU = ToUSD $ni
    if ($mc -and $eqU -gt 0) { $vals['pb'] = $mc / $eqU }
    if ($mc -and $niU -gt 0) { $vals['pe'] = $mc / $niU }
    if ($ni -and $eq -and $eq.v -gt 0 -and $ni.cur -eq $eq.cur) { $vals['roe'] = $ni.v / $eq.v }
    if ($ni -and $rv -and $rv.v -gt 0 -and $ni.cur -eq $rv.cur) { $vals['margin'] = $ni.v / $rv.v }
    if (-not $fin) {
      if ($dt -and $eq -and $eq.v -gt 0 -and $dt.cur -eq $eq.cur) { $vals['de'] = 100 * $dt.v / $eq.v }
      $ebU = ToUSD $eb
      if ($mc -and $ebU -gt 0) { $ev = $mc; if ($dt) { $ev += (ToUSD $dt) }; if ($ca) { $ev -= (ToUSD $ca) }; $vals['evEbitda'] = $ev / $ebU }
      $vals['fcf'] = ToUSD $fc
    }
    # Fallback a Yahoo solo para ratios que no dependen de la moneda
    if ($null -eq $vals['roe'] -and $r.financialData.returnOnEquity) { $vals['roe'] = $r.financialData.returnOnEquity.raw }
    if ($null -eq $vals['margin'] -and $r.financialData.profitMargins) { $vals['margin'] = $r.financialData.profitMargins.raw }
    # P/E forward: Yahoo divide precio del ADR por EPS estimado; si es incoherente con el P/E pasado (>6x de diferencia) se descarta
    if ($vals['fpe'] -and $vals['pe'] -and ($vals['fpe'] -lt $vals['pe'] / 6 -or $vals['fpe'] -gt $vals['pe'] * 6)) { $vals['fpe'] = $null }
    $parts = foreach ($k2 in $vals.Keys) { if ($vals[$k2] -is [string]) { "`"$k2`":$(JStr $vals[$k2])" } else { "`"$k2`":$(N $vals[$k2])" } }
    [void]$fund.Add("$(JStr $u.yahoo_usd):{$($parts -join ',')}")
    Write-Host ("fund {0} ok  P/B {1}  P/E {2}  EV/EBITDA {3}  ({4})" -f $u.yahoo_usd, (N $vals['pb']), (N $vals['pe']), (N $vals['evEbitda']), $vals['cur'])
  }
} else { Write-Host "No se pudo obtener el crumb de Yahoo: sin fundamentales." }

# Opciones (calls y puts)
# 1) Yahoo: cadenas de los subyacentes en EE.UU. Vencimiento más cercano (>= 5 días) y el más cercano a 30 días.
#    Se guardan bid/ask/último/volumen/interés abierto; la volatilidad implícita se calcula en el navegador (la de Yahoo
#    viene en 0 fuera de horario).
function OptRows($arr, [double]$spot) {
  $o = foreach ($x in $arr) { $k = [double]$x.strike; if ($k -lt 0.5 * $spot -or $k -gt 1.7 * $spot) { continue }
    "[$(N $k),$(N $x.bid),$(N $x.ask),$(N $x.lastPrice),$(if($x.volume){[int64]$x.volume}else{0}),$(if($x.openInterest){[int64]$x.openInterest}else{0})]" }
  return ($o -join ',') }
$opc = New-Object System.Collections.ArrayList
if ($crumb) {
  $done = @{}
  foreach ($u in $uni) {
    $sym = $u.yahoo_usd; if (-not $sym -or $done.ContainsKey($sym)) { continue }; $done[$sym] = 1
    $sy = [uri]::EscapeDataString($sym)
    $j = Get-Json "https://query2.finance.yahoo.com/v7/finance/options/$sy`?crumb=$crumb" $sess
    if ($null -eq $j -or -not $j.optionChain.result -or -not $j.optionChain.result[0].expirationDates) { continue }
    $r = $j.optionChain.result[0]; $spot = [double]$r.quote.regularMarketPrice; if (-not $spot) { continue }
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $exps = @($r.expirationDates | Where-Object { ($_ - $now) / 86400 -ge 5 })
    if (-not $exps.Count) { continue }
    $e1 = $exps[0]; $e2 = ($exps | Sort-Object { [math]::Abs(($_ - $now) / 86400 - 30) } | Select-Object -First 1)
    $parts = @()
    foreach ($e in (@($e1, $e2) | Select-Object -Unique)) {
      $jj = Get-Json "https://query2.finance.yahoo.com/v7/finance/options/$sy`?date=$e&crumb=$crumb" $sess
      if ($null -eq $jj -or -not $jj.optionChain.result -or -not $jj.optionChain.result[0].options) { continue }
      $op = $jj.optionChain.result[0].options[0]
      $parts += "{`"e`":$(JStr ([DateTimeOffset]::FromUnixTimeSeconds($e).ToString('yyyy-MM-dd'))),`"d`":$(N (($e - $now) / 86400)),`"c`":[$(OptRows $op.calls $spot)],`"p`":[$(OptRows $op.puts $spot)]}"
    }
    if ($parts.Count) { [void]$opc.Add("$(JStr $sym):{`"s`":$(N $spot),`"x`":[$($parts -join ',')]}"); Write-Host "opciones $sym ok ($($parts.Count) venc.)" }
  }
}
# 2) BYMA (datos abiertos, gratis): opciones locales (GGAL, YPFD, PAMP, ... y algunos CEDEARs). Sólo trae precios
#    en horario de mercado (11 a 17 h); fuera de horario se usa la última foto guardada en datos\opciones_byma.json.
$bymaFile = Join-Path $root 'datos\opciones_byma.json'; $opb = $null
try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $resp = Invoke-WebRequest -UseBasicParsing -Method Post -Headers @{ 'User-Agent' = $ua['User-Agent']; 'Content-Type' = 'application/json' } -Body '{"excludeZeroPxAndQty":false,"T2":false,"T1":false,"T0":true}' 'https://open.bymadata.com.ar/vanoms-be-core/rest/api/bymadata/free/options' -TimeoutSec 40
  $rows = $resp.Content | ConvertFrom-Json
  $con = @($rows | Where-Object { $_.trade -gt 0 -or $_.closingPrice -gt 0 -or $_.bidPrice -gt 0 -or $_.offerPrice -gt 0 -or $_.previousClosingPrice -gt 0 })
  if ($con.Count -gt 20) {
    $items = foreach ($x in $con) { $m = [regex]::Match($x.symbol, '^[A-Z]{3}[CV](\d+(?:\.\d+)?)'); if (-not $m.Success) { continue }
      $px = if ($x.trade -gt 0) { $x.trade } elseif ($x.closingPrice -gt 0) { $x.closingPrice } else { $x.previousClosingPrice }
      "[$(JStr $x.underlyingSymbol),$(JStr $x.symbol),$(JStr $(if($x.optionType -eq 'PUT'){'P'}else{'C'})),$(N $m.Groups[1].Value),$(JStr $x.maturityDate),$(N $x.bidPrice),$(N $x.offerPrice),$(N $px),$(N $x.volume)]" }
    $opb = "{`"fecha`":$(JStr (Get-Date).ToString('yyyy-MM-dd HH:mm')),`"filas`":[$($items -join ',')]}"
    New-Item -ItemType Directory -Force (Split-Path $bymaFile) | Out-Null
    [IO.File]::WriteAllText($bymaFile, $opb, (New-Object Text.UTF8Encoding $false)); Write-Host "opciones BYMA: $($con.Count) series con precio (guardadas)"
  } else { Write-Host "opciones BYMA: mercado cerrado, se usa la última foto guardada" }
} catch { Write-Host "opciones BYMA: sin respuesta ($($_.Exception.Message))" }
# foto diaria para la página de opciones (historia de la volatilidad implícita)
try { . (Join-Path $root 'byma_foto.ps1'); $null = Get-BymaFoto (Split-Path $root) } catch {}
if (-not $opb -and (Test-Path $bymaFile)) { $opb = [IO.File]::ReadAllText($bymaFile) }
if (-not $opb) { $opb = 'null' }

# Macro EE.UU.
# 1) Estadísticas oficiales del BLS (API pública sin clave, máx. 25 consultas por día: se guarda copia en datos\macro_bls.json)
$BLS_SERIES = [ordered]@{ 'CUSR0000SA0' = 'IPC'; 'CUSR0000SA0L1E' = 'IPC núcleo'; 'LNS14000000' = 'Desempleo'; 'CES0000000001' = 'Nóminas no agrícolas';
  'CES0500000003' = 'Salario por hora'; 'WPSFD4' = 'Precios mayoristas (PPI)'; 'JTS000000000000000JOL' = 'Vacantes (JOLTS)' }
$blsFile = Join-Path $root 'datos\macro_bls.json'; $bls = $null
$y = (Get-Date).Year; [string[]]$ids = $BLS_SERIES.Keys | ForEach-Object { "$_" }; $parts = @()
# la API v1 rechaza (503) los pedidos con muchas series: se consulta de a 3 y con reintentos
for ($g = 0; $g -lt $ids.Count; $g += 3) {
  $grp = $ids[$g..([math]::Min($g + 2, $ids.Count - 1))]; $req = "{`"seriesid`":[$((($grp | ForEach-Object { JStr $_ }) -join ','))],`"startyear`":`"$($y-4)`",`"endyear`":`"$y`"}"; $jb = $null
  for ($k = 0; $k -lt 3 -and -not $jb; $k++) {
    try { $jb = (Invoke-WebRequest -UseBasicParsing -Method Post -Headers @{ 'User-Agent' = $ua['User-Agent']; 'Content-Type' = 'application/json' } -Body $req 'https://api.bls.gov/publicAPI/v1/timeseries/data/' -TimeoutSec 60).Content | ConvertFrom-Json }
    catch { Start-Sleep -Seconds (3 * ($k + 1)) } }
  if ($jb -and $jb.status -eq 'REQUEST_SUCCEEDED' -and $jb.Results.series) {
    foreach ($s in $jb.Results.series) { $pts = @($s.data | Where-Object { $_.period -match '^M(0[1-9]|1[0-2])$' -and $_.value -ne '-' } | Sort-Object { "$($_.year)$($_.period)" } | ForEach-Object { "[$(JStr ("$($_.year)-$($_.period.Substring(1))")),$(N ([double]::Parse($_.value, $inv)))]" })
      if ($pts.Count) { $parts += "$(JStr $s.seriesID):{`"nombre`":$(JStr $BLS_SERIES[$s.seriesID]),`"d`":[$($pts -join ',')]}" } }
  } else { Write-Host "macro BLS: sin respuesta para $($grp -join ', ')" }
}
if ($parts.Count) { $bls = "{`"fecha`":$(JStr (Get-Date).ToString('yyyy-MM-dd HH:mm')),`"series`":{$($parts -join ',')}}"
  New-Item -ItemType Directory -Force (Split-Path $blsFile) | Out-Null; [IO.File]::WriteAllText($blsFile, $bls, (New-Object Text.UTF8Encoding $false)); Write-Host "macro BLS: $($parts.Count) series" }
if (-not $bls -and (Test-Path $blsFile)) { $bls = [IO.File]::ReadAllText($blsFile); Write-Host 'macro BLS: se usa la última copia guardada' }
if (-not $bls) { $bls = 'null' }
# 2) Futuros de Fed Funds (CBOT, vía Yahoo): tasa implícita = 100 − precio, para los próximos 13 meses
$MC = 'F','G','H','J','K','M','N','Q','U','V','X','Z'; $zq = @()
for ($k = 0; $k -le 12; $k++) { $d = (Get-Date -Day 1).AddMonths($k); $sym = "ZQ$($MC[$d.Month-1])$($d.ToString('yy')).CBT"
  $j = Get-Json "https://query1.finance.yahoo.com/v8/finance/chart/$([uri]::EscapeDataString($sym))?range=5d&interval=1d"
  if ($j -and $j.chart.result -and $j.chart.result[0].meta.regularMarketPrice) { $zq += "[$(JStr $d.ToString('yyyy-MM')),$(N $j.chart.result[0].meta.regularMarketPrice)]" } }
Write-Host "futuros Fed Funds: $($zq.Count) meses"
# 3) Liquidez en dólares (miles de millones de US$): tenencias de bonos de la Fed (SOMA, semanal, Fed de Nueva York),
#    cuenta del Tesoro en la Fed (TGA, diaria, Tesoro de EE.UU.) y repos inversos (RRP, diarios, Fed de Nueva York).
#    Liquidez neta = SOMA − TGA − RRP. Se guarda copia en datos\macro_liq.json por si alguna fuente no responde.
$liqFile = Join-Path $root 'datos\macro_liq.json'; $liq = $null
try {
  $desde = (Get-Date).AddYears(-5).ToString('yyyy-MM-dd'); $h = @{ 'User-Agent' = $ua['User-Agent'] }
  $js = (Invoke-WebRequest -UseBasicParsing -Headers $h 'https://markets.newyorkfed.org/api/soma/summary.json' -TimeoutSec 60).Content | ConvertFrom-Json
  $soma = @(foreach ($x in $js.soma.summary) { if ($x.asOfDate -ge $desde -and $x.total) { "[$(JStr $x.asOfDate),$(N ([double]$x.total / 1e9))]" } })
  $tga = @(); $pg = 1
  do { $jt = (Invoke-WebRequest -UseBasicParsing -Headers $h "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/dts/operating_cash_balance?fields=record_date,account_type,open_today_bal&filter=record_date:gte:$desde&sort=record_date&page[size]=10000&page[number]=$pg" -TimeoutSec 60).Content | ConvertFrom-Json
    foreach ($x in $jt.data) { if ($x.account_type -match 'Opening Balance' -and $x.account_type -match 'TGA|Federal Reserve Account' -and $x.open_today_bal -match '^[0-9.]+$') { $tga += "[$(JStr $x.record_date),$(N ([double]$x.open_today_bal / 1e3))]" } }
    $pg++ } while ($jt.meta -and $pg -le [int]$jt.meta.'total-pages')
  $rrp = @(); for ($yy = (Get-Date).Year - 5; $yy -le (Get-Date).Year; $yy++) {
    $jr = (Invoke-WebRequest -UseBasicParsing -Headers $h "https://markets.newyorkfed.org/api/rp/reverserepo/propositions/search.json?startDate=$yy-01-01&endDate=$yy-12-31" -TimeoutSec 60).Content | ConvertFrom-Json
    foreach ($x in $jr.repo.operations) { if ($null -ne $x.totalAmtAccepted) { $rrp += "[$(JStr $x.operationDate),$(N ([double]$x.totalAmtAccepted / 1e9))]" } } }
  if ($soma.Count -gt 50 -and $tga.Count -gt 200 -and $rrp.Count -gt 200) {
    $liq = "{`"fecha`":$(JStr (Get-Date).ToString('yyyy-MM-dd HH:mm')),`"soma`":[$($soma -join ',')],`"tga`":[$($tga -join ',')],`"rrp`":[$($rrp -join ',')]}"
    [IO.File]::WriteAllText($liqFile, $liq, (New-Object Text.UTF8Encoding $false)); Write-Host "liquidez: SOMA $($soma.Count) semanas, TGA $($tga.Count) días, RRP $($rrp.Count) operaciones" }
  else { Write-Host "liquidez: datos incompletos (SOMA $($soma.Count), TGA $($tga.Count), RRP $($rrp.Count))" }
} catch { Write-Host "liquidez: $($_.Exception.Message)" }
if (-not $liq -and (Test-Path $liqFile)) { $liq = [IO.File]::ReadAllText($liqFile); Write-Host 'liquidez: se usa la última copia guardada' }
if (-not $liq) { $liq = 'null' }
$macro = "{`"bls`":$bls,`"zq`":[$($zq -join ',')],`"liq`":$liq}"

# Universo y salida
$uj = ($uni | ForEach-Object { "{`"sim`":$(JStr $_.simbolo),`"usd`":$(JStr $_.yahoo_usd),`"loc`":$(JStr $_.yahoo_local),`"tipo`":$(JStr $_.tipo),`"sector`":$(JStr $_.sector),`"ratio`":$(if($_.ratio){N $_.ratio}else{'null'})}" }) -join ','
$sj = ($series.Keys | ForEach-Object { "$(JStr $_):$($series[$_])" }) -join ",`n"
$gen = (Get-Date).ToString('yyyy-MM-dd HH:mm')
$out = "window.QDATA={`"generado`":$(JStr $gen),`"bench`":[$((($BENCH|ForEach-Object{JStr $_}) -join ','))],`"universo`":[$uj],`"fund`":{$($fund -join ',')},`"opc`":{$($opc -join ',')},`"opb`":$opb,`"macro`":$macro,`"series`":{`n$sj`n}};"
$dir = Join-Path $root 'datos'; New-Item -ItemType Directory -Force $dir | Out-Null
[IO.File]::WriteAllText((Join-Path $dir 'datos.js'), $out, (New-Object Text.UTF8Encoding $false))
Write-Host "Listo: $($series.Count) series, $($fund.Count) fundamentales. Fallaron: $($fail -join ', ')"
