# Actualiza todos los datos: reportes GGAL/YPF y screener. Lo usan iniciar.bat y el botón "Actualizar datos".
$root = $PSScriptRoot
$ok = $true
Write-Host "PASO 1/2: reportes GGAL e YPF"
try { & "$root\fuentes\actualizar_reportes.ps1" } catch { Write-Host "ERROR en reportes: $($_.Exception.Message)"; $ok = $false }
Write-Host "PASO 2/2: screener (3 a 4 minutos)"
try { & "$root\screener\actualizar.ps1" } catch { Write-Host "ERROR en screener: $($_.Exception.Message)"; $ok = $false }
$estado = if ($ok) { 'ok' } else { 'con errores' }
[IO.File]::WriteAllText("$root\ultima_actualizacion.txt", (Get-Date).ToString('yyyy-MM-dd HH:mm') + "|$estado")
Write-Host "FIN: datos actualizados ($estado)"
