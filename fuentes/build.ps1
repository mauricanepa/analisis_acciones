# Arma los HTML finales a partir de fuentes/. Uso: powershell -File fuentes\build.ps1
$f=$PSScriptRoot; $root=Split-Path $f -Parent
$cfgs=@{
 GGAL='{"syms":["GGAL","GGAL.BA"],"ratio":10,"badge":"▼ Tendencia bajista","stochNote":"zona media","GGAL":{"name":"NASDAQ · ADR","cur":"US$","dec":2,"levels":[{"v":38.06,"t":"R"},{"v":35.21,"t":"R"},{"v":31.03,"t":"R"},{"v":25.58,"t":"S"},{"v":24.66,"t":"S"}]},"GGAL.BA":{"name":"BYMA · acción local","cur":"$","dec":1,"levels":[{"v":6280,"t":"R"},{"v":5710,"t":"R"},{"v":5355,"t":"R"},{"v":4482.5,"t":"S"},{"v":4347.5,"t":"S"},{"v":4000,"t":"S"}]}}'
 YPF='{"syms":["YPF","YPFD.BA"],"ratio":10,"badge":"▼ Bajista mediano plazo","stochNote":"zona media-baja","YPF":{"name":"NYSE · ADR","cur":"US$","dec":2,"levels":[{"v":48.36,"t":"R"},{"v":39.12,"t":"R"},{"v":35.86,"t":"R"},{"v":30.70,"t":"S"},{"v":28.80,"t":"S"},{"v":24.00,"t":"S"}]},"YPFD.BA":{"name":"BYMA · YPFD","cur":"$","dec":1,"levels":[{"v":7875,"t":"R"},{"v":7175,"t":"R"},{"v":6290,"t":"R"},{"v":5445,"t":"S"},{"v":4980,"t":"S"}]}}'
}
$titles=@{GGAL='GGAL – Análisis Técnico (BYMA y NASDAQ)';YPF='YPF – Análisis Técnico (BYMA y NYSE)'}
$enc=New-Object Text.UTF8Encoding $false
$css=[IO.File]::ReadAllText("$f\estilo.css"); if(Test-Path "$root\terminal.css"){ $css+="`n"+[IO.File]::ReadAllText("$root\terminal.css") }; $js=[IO.File]::ReadAllText("$f\motor.js")
foreach($tk in "GGAL","YPF"){
 $body=[IO.File]::ReadAllText("$f\cuerpo_$tk.html")
 $ewt="$f\elliott_$tk.html"; if(Test-Path $ewt){ $body=$body.Replace('<!--EWTEXT-->',[IO.File]::ReadAllText($ewt)) }
 $s=$js.Replace('/*DIARIO*/',[IO.File]::ReadAllText("$f\diario_$tk.json").Trim()).Replace('/*SEMANAL*/',[IO.File]::ReadAllText("$f\semanal_$tk.json").Trim()).Replace('/*CFG*/',$cfgs[$tk])
 $html="<!DOCTYPE html>`n<html lang=`"es`">`n<head>`n<meta charset=`"utf-8`">`n<meta name=`"viewport`" content=`"width=device-width, initial-scale=1`">`n<title>$($titles[$tk])</title>`n<style>$css</style>`n</head>`n<body>`n$body<script>`n$s</script>`n<script src=`"actualizar.js`"></script>`n</body>`n</html>`n"
 [IO.File]::WriteAllText("$root\$($tk)_analisis_tecnico.html",$html,$enc); "$tk ok" }