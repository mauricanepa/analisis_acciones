# Descarga precios de GGAL e YPF (BYMA y ADR) desde Yahoo Finance y regenera los dos reportes HTML.
# Diario: 2 años. Semanal: 10 años. Si una descarga falla, se conserva el archivo anterior.
$ErrorActionPreference = 'Stop'
$f = $PSScriptRoot
$inv = [Globalization.CultureInfo]::InvariantCulture
$ua = @{ "User-Agent" = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36" }

function Get-Rows([string]$sym, [string]$range, [string]$interval) {
  for ($k = 0; $k -lt 3; $k++) {
    try {
      $j = (Invoke-WebRequest -UseBasicParsing -Headers $ua "https://query1.finance.yahoo.com/v8/finance/chart/$($sym)?range=$range&interval=$interval" -TimeoutSec 30).Content | ConvertFrom-Json
      $r = $j.chart.result[0]; $q = $r.indicators.quote[0]; $sb = New-Object System.Text.StringBuilder; $n = 0
      for ($i = 0; $i -lt $r.timestamp.Count; $i++) {
        if ($null -eq $q.close[$i] -or $null -eq $q.high[$i] -or $null -eq $q.low[$i] -or $null -eq $q.open[$i]) { continue }
        $d = [DateTimeOffset]::FromUnixTimeSeconds($r.timestamp[$i]).UtcDateTime.ToString('yyyy-MM-dd')
        $vals = @($q.open[$i], $q.high[$i], $q.low[$i], $q.close[$i]) | ForEach-Object { ([math]::Round([double]$_, 2)).ToString($inv) }
        $vol = $q.volume[$i]; if ($null -eq $vol) { $vol = 0 }
        if ($n -gt 0) { [void]$sb.Append(',') }
        [void]$sb.Append("[`"$d`",$($vals -join ','),$([int64]$vol)]"); $n++
      }
      if ($n -lt 30) { throw "pocos datos" }
      return "[$sb]"
    } catch { Start-Sleep -Milliseconds (800 * ($k + 1)) }
  }
  return $null
}

$pares = @{ GGAL = @('GGAL', 'GGAL.BA'); YPF = @('YPF', 'YPFD.BA') }
$enc = New-Object Text.UTF8Encoding $false
foreach ($tk in $pares.Keys) {
  foreach ($tf in @(@('diario', '2y', '1d'), @('semanal', '10y', '1wk'))) {
    $a = Get-Rows $pares[$tk][0] $tf[1] $tf[2]; $b = Get-Rows $pares[$tk][1] $tf[1] $tf[2]
    if ($a -and $b) {
      [IO.File]::WriteAllText("$f\$($tf[0])_$tk.json", "{`"$($pares[$tk][0])`":$a,`"$($pares[$tk][1])`":$b}", $enc)
      Write-Host "  $tk $($tf[0]) ok"
    } else { Write-Host "  $tk $($tf[0]): no se pudo descargar, se conservan los datos anteriores" }
  }
}
& "$f\build.ps1"
