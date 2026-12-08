# Actualiza los datos del screener. Lo usan iniciar.bat y el botón "Actualizar datos".
# (Los reportes de GGAL e YPF ya no se actualizan: su análisis está en el screener.)
$root = $PSScriptRoot
$ok = $true
Write-Host "PASO 1/1: screener (3 a 4 minutos)"
try { & "$root\screener\actualizar.ps1" } catch { Write-Host "ERROR en screener: $($_.Exception.Message)"; $ok = $false }
$estado = if ($ok) { 'ok' } else { 'con errores' }
[IO.File]::WriteAllText("$root\ultima_actualizacion.txt", (Get-Date).ToString('yyyy-MM-dd HH:mm') + "|$estado")
Write-Host "FIN: datos actualizados ($estado)"