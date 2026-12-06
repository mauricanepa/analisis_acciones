# Screener cuantitativo: acciones argentinas y CEDEARs

## Cómo usarlo
1. **Actualizar los datos:** abrí PowerShell en esta carpeta y corré:
   ```powershell
   powershell -ExecutionPolicy Bypass -File actualizar.ps1
   ```
   Tarda 3 o 4 minutos. Descarga 5 años de precios diarios de Yahoo Finance (subyacentes en EE.UU., cotizaciones en BYMA y referencias: SPY, EEM, ARGT, WTI y oro). Para las acciones también baja los fundamentales. Todo queda en `datos/datos.js`.
2. **Ver el reporte:** abrí `screener.html` en el navegador. Los cálculos se hacen al abrir la página y tardan unos segundos.

## Archivos
| Archivo | Para qué sirve |
|---|---|
| `universo.csv` | Lista de activos. Se pueden agregar filas: símbolo, ticker en EE.UU., ticker en BYMA (`.BA`), tipo (ARG/CEDEAR/ETF), sector y ratio del CEDEAR (opcional). |
| `actualizar.ps1` | Descarga los datos. |
| `motor_quant.js` | Cálculos: riesgo, estadística, relativo, backtest, Monte Carlo, volumen, fundamentales y puntajes. |
| `ui.js`, `screener.html` | Interfaz. |

## Notas
- Todo se analiza en dólares sobre el subyacente. Las acciones argentinas sin ADR se convierten con el CCL implícito de GGAL (ratio 10).
- Los ratios de los CEDEARs emitidos por Banco Comafi se cargaron de su lista oficial (comafi.com.ar, Custodia Global > Programas CEDEARs) el 6/12/2026. Los de otros emisores (ETFs como SPY o QQQ, y MU, UBER, ABNB, MSTR, BLK, OXY) se infieren de los precios. Cuando haya un cambio de ratio, hay que actualizar la columna `ratio`.
- Yahoo no tiene datos para algunos tickers en BYMA (por ejemplo META.BA, AVGO.BA o PBR.BA): esos se analizan igual con su subyacente, pero sin el análisis de CCL.
- Es una herramienta de filtrado. No es una recomendación de inversión.
