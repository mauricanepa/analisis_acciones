# Análisis de acciones argentinas y CEDEARs

Herramientas de análisis técnico y cuantitativo en HTML + JavaScript. No hace falta instalar nada: los reportes se abren en el navegador y los datos se bajan con PowerShell desde Yahoo Finance.

## Cómo usarlo (Windows)
Hacé doble clic en **`iniciar.bat`**. Hace tres cosas:
1. levanta un servidor local en `http://localhost:8090` y abre el navegador
2. actualiza todos los datos en segundo plano (unos 4 minutos) y recarga la página al terminar
3. agrega en cada página un botón **⟳ Actualizar datos** para volver a bajar precios cuando quieras

Si no querés que actualice al arrancar, usá `iniciar.bat rapido`. Para cerrar el servidor, cerrá la ventana o apretá Ctrl+C.

## Contenido

### Screener cuantitativo: acciones argentinas, CEDEARs y ETFs (`screener/`)
Analiza unos 127 activos en dólares, sobre el subyacente:
- análisis técnico de cada activo, en US$ y en BYMA (pesos): velas diarias o semanales con SMA, RSI y MACD, indicadores, soportes y resistencias automáticos, estructura de la tendencia y escenarios
- riesgo: volatilidad, GARCH, drawdown, VaR y CVaR
- estadística: estacionalidad, exponente de Hurst, régimen de Markov (HMM)
- relativo: betas, pares cointegrados y CCL implícito de los CEDEARs
- backtest de reglas técnicas y búsqueda de análogos históricos
- Monte Carlo, perfil de volumen y fundamentales

- ondas de Elliott por activo (diario y semanal), con validación histórica walk-forward de la señal
- opciones: calls y puts de EE.UU. (Yahoo) y de BYMA (volatilidad implícita, put/call, max pain, actividad inusual)
- macro EE.UU.: estadísticas del BLS, camino de tasas de los futuros de Fed Funds, curva del Tesoro y DXY, y la sensibilidad de cada activo al dólar y a las tasas
- candidatos a venta en corto, con un puntaje short propio
- hipótesis verificables que se controlan rueda a rueda (quedan en `hipotesis.json`, no se versiona)

Con todo eso arma 8 filtros de oportunidades: 6 para comprar y 2 para vender en corto.

`screener/opciones.html` trabaja con las opciones locales de BYMA (datos abiertos, se actualizan cada minuto en horario de mercado) y necesita el servidor (`iniciar.bat`). Tiene seis pestañas: la cadena con griegas y cuánto se aparta cada serie de la sonrisa ajustada; la volatilidad implícita contra la realizada, el sesgo, el movimiento esperado y su historia; el volumen y la prima por base; la tasa del lanzamiento cubierto y de puts contra la caución; un armador de estrategias con escenarios, empates, probabilidad de ganar y griegas; y la cartera con el resultado de cada posición. Cada consulta con precios guarda una foto del día en `screener/datos/opciones_hist/`, que arma la historia de la volatilidad implícita. BYMA gratis no da el interés abierto ni el lado de cada operación.

`screener/backtest.html` simula carteras armadas en cada fecha con los datos de ese momento, con costos de operación. Prueba 22 indicadores, osciladores y factores de macro y flujos solos y de a pares, cruza los mejores con universo, cantidad de activos, frecuencia de rebalanceo, filtros, ponderación y stop (unas 9.000 simulaciones en el navegador, menos de un minuto), y valida con dos mitades, walk-forward y Sharpe deflactado. También mide cómo cambian los resultados según 13 regímenes (tasas, curva, inflación, dólar, petróleo, oro, liquidez neta en dólares de la Fed y el Tesoro, crédito, acciones contra bonos, emergentes, Bitcoin, VIX y S&P 500), los prueba como filtros sobre las estrategias y muestra hacia dónde va el dinero hoy por clase de activo, región y sector. Prueba además reglas de riesgo (tope de 2 activos por sector y 2 argentinos, no comprar caídas fuertes o debajo de la SMA 50, invertir solo con la tasa a 10 años en baja), solas y combinadas, sobre todas las estrategias, y las adopta solo si mejoran en las dos mitades; además muestra aparte la estrategia elegida con tope por sector y país + filtro de tasa, tramo por tramo, con su cartera de hoy. Al final muestra la cartera que surge hoy de la estrategia más estable y cada cuánto rebalancearla. Uso:
```powershell
cd screener
powershell -ExecutionPolicy Bypass -File actualizar.ps1   # descarga los datos a screener/datos/ (no se versionan)
start screener.html
```
Más detalles en `screener/LEEME.md`.

### Videos explicativos (`videos/`)
`videos/index.html` tiene cuatro videos cortos con voz en español y subtítulos: cómo arrancar y actualizar, cómo leer el reporte técnico, el explorador de Elliott y el screener. Se abren desde la página de inicio. Son diapositivas animadas sobre capturas reales, y la voz la pone el navegador (Edge o Chrome); si no hay voz en español, avanzan solo con subtítulos.
- Los guiones están en `videos/guiones.js`.
- Para rehacer las capturas con datos nuevos, con el servidor abierto:
  ```powershell
  powershell -ExecutionPolicy Bypass -File videos\capturar.ps1
  ```

### Reportes viejos de GGAL e YPF
`GGAL_analisis_tecnico.html`, `YPF_analisis_tecnico.html` y `fuentes/` quedan como archivo histórico: ya no están en el menú ni se actualizan, porque todo su análisis está ahora en el screener.

## Aviso
Herramienta de análisis con fines informativos y educativos. No constituye recomendación de inversión ni asesoramiento financiero. Los datos provienen de Yahoo Finance y Banco Comafi. Sus términos de uso no permiten redistribuirlos, por eso los datos del screener no se incluyen en este repositorio.
