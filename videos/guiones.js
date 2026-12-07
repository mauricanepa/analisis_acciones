// Guiones de los videos explicativos. Cada escena muestra una captura (s) o una tarjeta (card) y tiene frases (t).
// En cada frase, hl resalta una zona medida por capturar.ps1 (img/escenas.js) y z:true acerca la cámara a esa zona.
window.TARJETAS = {
  titulo: (n, t, sub) => `<div class="ct-num">Video ${n}</div><h1>${t}</h1><p>${sub}</p>`,
  consola: `<div class="term"><div class="term-bar"><i></i><i></i><i></i><span>C:\\Windows\\System32\\cmd.exe</span></div>
    <pre><span class="dim">C:\\...\\AT GGAL YPF&gt;</span> iniciar.bat

  Servidor en http://localhost:8090/   (Ctrl+C para cerrar)

<span class="dim">19:02</span> Actualización de datos iniciada...</pre></div>
    <div class="folder"><div class="file">📁 fuentes</div><div class="file">📁 screener</div><div class="file">📁 videos</div><div class="file sel">⚙️ iniciar.bat</div><div class="file">🌐 index.html</div><div class="file">🌐 GGAL_analisis_tecnico.html</div><div class="file">🌐 YPF_analisis_tecnico.html</div></div>`,
  rapido: `<div class="term solo"><div class="term-bar"><i></i><i></i><i></i><span>Windows PowerShell</span></div>
    <pre><span class="dim">PS C:\\...\\AT GGAL YPF&gt;</span> .\\iniciar.bat rapido

  Servidor en http://localhost:8090/   (Ctrl+C para cerrar)
<span class="dim">  (no baja datos: usa los que ya tenés)</span></pre></div>`,
  queSe: `<h2>¿Qué se actualiza con el botón?</h2><div class="cols"><div><h3 class="ok">Sí se actualiza</h3><ul><li>Precios y velas, diario y semanal</li><li>Medias, RSI, MACD y demás indicadores</li><li>Explorador de conteos de Elliott</li><li>Todo el screener: ranking, perfiles, pares, CEDEARs</li></ul></div>
    <div><h3 class="no">No se reescribe</h3><ul><li>Textos del resumen de GGAL e YPF</li><li>Niveles y escenarios comentados</li><li>Lectura escrita de Elliott</li></ul><p class="small">Reflejan los datos de la fecha en que se escribieron.</p></div></div>`,
  elliott: `<h2>Repaso: ondas de Elliott</h2><svg viewBox="0 0 760 300" class="ewd">
    <polyline points="40,260 150,150 205,205 370,50 420,110 520,20" class="imp"/><polyline points="520,20 590,140 640,90 720,230" class="cor"/>
    <g class="lb"><text x="150" y="138">1</text><text x="205" y="228">2</text><text x="370" y="38">3</text><text x="420" y="134">4</text><text x="520" y="12">5</text>
    <text x="590" y="164">A</text><text x="640" y="78">B</text><text x="720" y="254">C</text></g>
    <line x1="40" y1="150" x2="560" y2="150" class="ov"/><text x="440" y="168" class="sm">la onda 4 no entra en el terreno de la onda 1</text></svg>
    <div class="cols three"><div><b>Regla 1</b><br>La onda 2 no retrocede más del 100% de la onda 1.</div><div><b>Regla 2</b><br>La onda 3 nunca es la más corta de 1, 3 y 5.</div><div><b>Regla 3</b><br>La onda 4 no se superpone con la onda 1.</div></div>`,
  usoScreener: `<h2>Una forma de usarlo</h2><ol class="steps"><li><b>Perfiles</b><span>mirá qué candidatos aparecen en cada filtro</span></li><li><b>Ficha</b><span>abrí el detalle y entendé de dónde sale el puntaje</span></li><li><b>Riesgo</b><span>chequeá volatilidad, caídas y fundamentales</span></li><li><b>Técnico</b><span>recién ahí, mirá el gráfico y los niveles</span></li></ol>`,
  fin: (sig) => `<h2>Importante</h2><p class="disc">Herramienta de análisis con fines <b>informativos y educativos</b>. No constituye recomendación de inversión ni asesoramiento financiero. Los resultados pasados y las simulaciones no garantizan resultados futuros.</p>${sig ? `<p class="next">Próximo video: <b>${sig}</b></p>` : ''}`
};

window.VIDEOS = [
  {
    id: 'inicio', titulo: 'Cómo arrancar y actualizar los datos', resumen: 'iniciar.bat, el servidor local, el botón Actualizar datos y el modo rápido.',
    escenas: [
      { card: TARJETAS.titulo(1, 'Cómo arrancar y actualizar los datos', 'iniciar.bat · servidor local · botón Actualizar datos'), segs: [
        { t: 'Hola. En este video vas a ver cómo arrancar las herramientas de análisis y cómo mantener los datos al día.' }] },
      { card: TARJETAS.consola, segs: [
        { t: 'Todo empieza en la carpeta AT GGAL YPF. Ahí hay un archivo que se llama iniciar.bat: hacé doble clic.' },
        { t: 'Se abre una ventana negra. Es un pequeño servidor que corre en tu propia computadora, en la dirección localhost, puerto 8090.' },
        { t: 'Solo sale a internet para bajar precios de Yahoo Finance. No cierres esa ventana mientras uses las herramientas: cuando termines, cerrala o apretá Ctrl+C.' }] },
      { s: 'inicio_portada', segs: [
        { t: 'Al mismo tiempo se abre el navegador con la página de inicio, que tiene tres accesos:', hl: 'tarjetas' },
        { t: 'el screener cuantitativo, con más de cien activos entre acciones argentinas, CEDEARs y ETFs;', hl: 'screener' },
        { t: 'el análisis técnico de GGAL;', hl: 'ggal' },
        { t: 'y el de YPF.', hl: 'ypf' }] },
      { s: 'inicio_corriendo', segs: [
        { t: 'Apenas arranca, el servidor empieza a bajar precios nuevos. Arriba a la derecha ves en qué paso va.', hl: 'boton', z: true },
        { t: 'Primero actualiza los reportes de GGAL e YPF, y después el screener, que es lo más largo: tarda entre tres y cuatro minutos.', hl: 'boton', z: true },
        { t: 'Mientras tanto podés navegar tranquilo. Cuando termina, la página se recarga sola con los datos nuevos.', hl: 'boton' }] },
      { s: 'inicio_portada', segs: [
        { t: 'Cuando no está actualizando, el recuadro muestra la fecha y la hora de la última actualización.', hl: 'boton', z: true },
        { t: 'Y el botón Actualizar datos vuelve a bajar todo cuando quieras, por ejemplo después del cierre del mercado. Está en las tres páginas.', hl: 'boton', z: true }] },
      { card: TARJETAS.rapido, segs: [
        { t: 'Si no querés esperar la actualización al arrancar, porque ya actualizaste hoy, abrí una consola en la carpeta y escribí iniciar.bat rapido.' },
        { t: 'Así levanta el servidor sin bajar nada, y usa los datos que ya tenés.' }] },
      { s: 'inicio_sinservidor', segs: [
        { t: 'Un detalle: si abrís los archivos HTML con doble clic, sin el servidor, las páginas se ven igual,', hl: 'boton', z: true },
        { t: 'pero el botón queda deshabilitado y te avisa que tenés que entrar con iniciar.bat.', hl: 'boton', z: true }] },
      { card: TARJETAS.queSe, segs: [
        { t: '¿Qué se actualiza? Los precios, los gráficos, los indicadores, el explorador de conteos de Elliott y todo el screener.' },
        { t: 'Lo que no cambia solo son los textos escritos del análisis de GGAL e YPF: el resumen, los niveles comentados y los escenarios.' },
        { t: 'Esos textos reflejan el momento en que se escribieron. Si el precio se movió mucho, tomalos como referencia.' },
        { t: 'Y como los datos son de cierre diario, un fin de semana vas a ver el cierre del viernes.' }] },
      { card: TARJETAS.fin('Cómo leer el reporte técnico'), segs: [
        { t: 'Recordá que es una herramienta con fines informativos y educativos, no una recomendación de inversión. En el próximo video vemos cómo leer el reporte técnico.' }] }
    ]
  },
  {
    id: 'reporte', titulo: 'Cómo leer el reporte técnico', resumen: 'Resumen, gráfico de velas, BYMA vs ADR, indicadores, niveles, CCL y escenarios.',
    escenas: [
      { card: TARJETAS.titulo(2, 'Cómo leer el reporte técnico', 'GGAL e YPF · BYMA y Estados Unidos · diario y semanal'), segs: [
        { t: 'En este video recorremos el reporte de análisis técnico. Usamos GGAL como ejemplo; el de YPF funciona exactamente igual.' }] },
      { s: 'rep_portada', segs: [
        { t: 'Arriba está el título, los dos mercados donde cotiza y la fecha del último cierre.', hl: 'titulo' },
        { t: 'Debajo, el resumen: una tarjeta para el ADR, que cotiza en Estados Unidos en dólares, y otra para la acción local en BYMA, en pesos.', hl: 'resumen' },
        { t: 'Cada una muestra el precio, la variación y una lectura rápida de la tendencia.', hl: 'resumen', z: true }] },
      { s: 'rep_grafico', segs: [
        { t: 'El corazón del reporte es el gráfico de velas. Cada vela es un día: verde si cerró arriba de la apertura, roja si cerró abajo.', hl: 'grafico' },
        { t: 'Las tres líneas son medias móviles de 20, 50 y 200 ruedas. Con el precio debajo de las tres, y las cortas debajo de las largas, la tendencia es bajista.', hl: 'grafico' },
        { t: 'Las líneas punteadas marcan los soportes, en verde, y las resistencias, en rojo.', hl: 'grafico' },
        { t: 'Con estos botones elegís el mercado: Estados Unidos en dólares, o BYMA en pesos.', hl: 'mercado', z: true },
        { t: 'Acá, la temporalidad: diaria o semanal.', hl: 'tf', z: true },
        { t: 'Y acá, el período que querés ver.', hl: 'rango', z: true }] },
      { s: 'rep_tooltip', segs: [
        { t: 'Si pasás el mouse sobre el gráfico, aparece una ficha con los datos de ese día: apertura, máximo, mínimo, cierre y volumen,', hl: 'tip', z: true },
        { t: 'y también las medias móviles, el RSI y el MACD de ese momento.', hl: 'tip', z: true }] },
      { s: 'rep_grafico', segs: [
        { t: 'Debajo del precio hay dos paneles. El RSI de 14 ruedas mide la fuerza del movimiento: por debajo de 30 se considera sobrevendido, y por encima de 70, sobrecomprado.', hl: 'grafico' },
        { t: 'El MACD compara dos medias exponenciales. Cuando la línea azul cruza hacia arriba a la naranja y el histograma pasa a verde, el impulso mejora.', hl: 'grafico' }] },
      { s: 'rep_byma', segs: [
        { t: 'Al pasar a BYMA ves la misma empresa en pesos.', hl: 'mercado', z: true },
        { t: 'Conviene comparar los dos gráficos: parte del movimiento en pesos es solo la variación del dólar contado con liquidación.', hl: 'grafico' }] },
      { s: 'rep_semanal', segs: [
        { t: 'La vista semanal, de hasta diez años, sirve para ver la estructura grande: máximos y mínimos históricos y la tendencia de fondo.', hl: 'grafico' },
        { t: 'Está en escala logarítmica, así una misma suba porcentual ocupa el mismo espacio en cualquier parte del gráfico.', hl: 'grafico' }] },
      { s: 'rep_indicadores', segs: [
        { t: 'Más abajo, la tabla de indicadores para cada mercado: medias móviles, RSI, MACD, bandas de Bollinger, estocástico, volatilidad y rendimientos.', hl: 'tablas' }] },
      { s: 'rep_niveles', segs: [
        { t: 'Después vienen los niveles clave: soportes y resistencias para el ADR y para BYMA, con el motivo de cada uno.', hl: 'titulo' }] },
      { s: 'rep_comparacion', segs: [
        { t: 'En la comparación entre mercados está el CCL implícito: el precio en BYMA por diez, dividido el precio del ADR, porque un ADR equivale a diez acciones.', hl: 'ccl', z: true },
        { t: 'Si se aleja mucho del dólar CCL de mercado, una de las dos plazas está relativamente cara o barata.', hl: 'ccl', z: true }] },
      { s: 'rep_escenarios', segs: [
        { t: 'Por último, qué confirmaría cada escenario: qué tendría que pasar para pensar en un rebote,', hl: 'alza' },
        { t: 'y qué indicaría que la baja continúa.', hl: 'baja' },
        { t: 'Acordate que estos textos se escribieron con los datos de una fecha puntual y no se reescriben solos al actualizar.' }] },
      { card: TARJETAS.fin('El explorador de ondas de Elliott'), segs: [
        { t: 'Usá el reporte para ordenar la lectura, no como una señal automática. No es una recomendación de inversión. En el próximo video, las ondas de Elliott.' }] }
    ]
  },
  {
    id: 'elliott', titulo: 'El explorador de ondas de Elliott', resumen: 'Reglas, conteos automáticos, puntaje, objetivos, invalidación y vista semanal.',
    escenas: [
      { card: TARJETAS.titulo(3, 'El explorador de ondas de Elliott', 'todas las combinaciones de conteo · diario y semanal'), segs: [
        { t: 'En este video vemos la sección de ondas de Elliott: el análisis escrito, y el explorador automático que prueba todas las combinaciones de conteo.' }] },
      { card: TARJETAS.elliott, segs: [
        { t: 'Un repaso rápido. Según Elliott, la tendencia avanza en cinco ondas, numeradas del uno al cinco, y corrige en tres, llamadas A, B y C.' },
        { t: 'Hay tres reglas que no se pueden romper: la onda dos nunca retrocede más del cien por ciento de la uno;' },
        { t: 'la tres nunca es la más corta; y la cuatro no se superpone con el terreno de la uno.' },
        { t: 'Además, las proporciones entre ondas suelen parecerse a números de Fibonacci, como 0,618 o 1,618.' }] },
      { s: 'ew_texto', segs: [
        { t: 'La sección arranca con el análisis escrito: primero la estructura mayor en semanal y sus alternativas, después el corto plazo en diario, para el ADR y para BYMA, y al final una síntesis.', hl: 'texto' }] },
      { s: 'ew_explorador', segs: [
        { t: 'Más abajo está el explorador. El título dice para qué mercado y temporalidad calcula, cuántas combinaciones probó, cuántas cumplen todas las reglas y cuántas descartó.', hl: 'stats', z: true },
        { t: 'Para armarlas, marca los giros del precio con varios umbrales, prueba el último tramo como si siguiera en curso y como si ya hubiera girado,', hl: 'stats' },
        { t: 'y ensaya cada secuencia como impulso, como corrección, o como combinación de ambas.', hl: 'stats' },
        { t: 'Los conteos válidos se ordenan por puntaje. Cada tarjeta dice el patrón y en qué onda estaríamos hoy.', hl: 'primero' },
        { t: 'Muestra los objetivos de la onda en curso, y el nivel de invalidación: si el precio lo cruza, ese conteo deja de servir.', hl: 'primero' },
        { t: 'También qué reglas cumple, y qué tan cerca están sus proporciones de Fibonacci. De ahí sale el puntaje.', hl: 'primero' },
        { t: 'Con el botón Ver en el gráfico, el conteo se dibuja sobre las velas.', hl: 'boton', z: true }] },
      { s: 'ew_grafico', segs: [
        { t: 'Así queda: los puntos de giro numerados, las líneas de objetivo y la línea de invalidación.', hl: 'grafico' },
        { t: 'Debajo del gráfico se indica qué conteo estás viendo, y lo podés sacar con el botón Quitar conteo.', hl: 'grafico' }] },
      { s: 'ew_semanal', segs: [
        { t: 'El explorador sigue a los botones del gráfico. Si cambiás a semanal, o a BYMA, recalcula todo para esa serie.', hl: 'ctx', z: true },
        { t: 'En semanal usa umbrales de giro más amplios y escala logarítmica.', hl: 'primero' }] },
      { s: 'ew_semanal_grafico', segs: [
        { t: 'Este es el mejor conteo semanal, dibujado sobre diez años de historia.', hl: 'grafico' }] },
      { s: 'ew_todas', segs: [
        { t: 'Y si querés ver todo, Todas las combinaciones probadas despliega la tabla completa, incluidas las descartadas.', hl: 'tabla' }] },
      { card: TARJETAS.fin('El screener cuantitativo'), segs: [
        { t: 'Elliott es subjetivo. Por eso conviene mirar varios conteos y, sobre todo, sus niveles de invalidación.' },
        { t: 'Un puntaje alto no es una predicción: es la lectura que mejor encaja hoy con las reglas. No es una recomendación de inversión.' }] }
    ]
  },
  {
    id: 'screener', titulo: 'El screener cuantitativo', resumen: 'Perfiles de oportunidad, ficha de cada activo, ranking, pares cointegrados y CEDEARs.',
    escenas: [
      { card: TARJETAS.titulo(4, 'El screener cuantitativo', 'acciones argentinas, CEDEARs y ETFs · siempre sobre el subyacente en dólares'), segs: [
        { t: 'En este video vemos el screener cuantitativo: analiza acciones argentinas, CEDEARs y ETFs, siempre sobre el activo subyacente en dólares, y busca oportunidades.' }] },
      { s: 'scr_portada', segs: [
        { t: 'Arriba ves la fecha de los datos y cuántos activos se analizaron.', hl: 'meta', z: true },
        { t: 'Y un aviso que vale la pena repetir: es un filtro estadístico que arma listas de candidatos para estudiar, no recomendaciones de compra.', hl: 'aviso', z: true }] },
      { s: 'scr_perfiles', segs: [
        { t: 'La primera sección son las oportunidades detectadas: cinco filtros con lógicas distintas.', hl: 'perfiles' },
        { t: 'Momentum con tendencia; pullback en tendencia alcista; valor más calidad; contrarian, para sobreventas extremas; y estacionalidad favorable.', hl: 'perfiles' },
        { t: 'Cada tarjeta explica la lógica del filtro y lista los mejores candidatos con su puntaje, de cero a cien.', hl: 'primero', z: true },
        { t: 'El puntaje combina ocho factores: momentum, tendencia, valor, calidad, crecimiento, análogos históricos, retorno sobre riesgo y Monte Carlo.', hl: 'primero', z: true },
        { t: 'Tocá cualquier fila y se abre el análisis completo de ese activo.', hl: 'fila', z: true }] },
      { s: 'scr_detalle', segs: [
        { t: 'La ficha arranca con el precio, el puntaje y una barra por factor, para ver de dónde sale la nota.', hl: 'cabecera' },
        { t: 'Al lado, el Monte Carlo: dos mil escenarios a sesenta ruedas, armados con bloques de retornos reales. Las bandas muestran dónde cae la mitad y el noventa por ciento de los escenarios.', hl: 'mc' }] },
      { s: 'scr_precio', segs: [
        { t: 'El gráfico de dos años, en escala logarítmica, suma las medias de 50 y 200 ruedas,', hl: 'precio' },
        { t: 'el área de valor, donde se negoció el setenta por ciento del volumen del último año, y los VWAP anclados al máximo y al mínimo de 52 semanas.', hl: 'precio' }] },
      { s: 'scr_riesgo', segs: [
        { t: 'Después vienen siete bloques. Riesgo: volatilidad y su percentil, pronóstico GARCH, caídas máximas, y cuánto se podría perder en un mal día o una mala semana.', hl: 'riesgo' },
        { t: 'Estadística: asimetría, colas gordas, estacionalidad por mes, y el exponente de Hurst, que indica si el activo tiende a seguir tendencias o a volver a su media.', hl: 'stats' },
        { t: 'Y un modelo de Markov que estima si está en un régimen alcista o bajista.', hl: 'stats' }] },
      { s: 'scr_relativo', segs: [
        { t: 'Relativo: betas y correlaciones contra el S&P 500, emergentes, Argentina y petróleo.', hl: 'rel' },
        { t: 'Y los escenarios de Monte Carlo, con la probabilidad de tocar niveles clave.', hl: 'mc' }] },
      { s: 'scr_backtest', segs: [
        { t: 'El backtest prueba cinco reglas técnicas sobre cinco años y las compara contra comprar en cualquier día.', hl: 'bt' },
        { t: 'Los análogos buscan en todo el universo situaciones parecidas a la de hoy, y miden qué pasó veinte y sesenta ruedas después.', hl: 'bt' }] },
      { s: 'scr_volumen', segs: [
        { t: 'Volumen y flujo: perfil de volumen, Chaikin Money Flow y divergencias del OBV.', hl: 'vol' },
        { t: 'Y fundamentales del subyacente: múltiplos, rentabilidad, deuda, crecimiento y precio objetivo de los analistas, cada uno como percentil dentro del universo.', hl: 'fund' }] },
      { s: 'scr_ranking', segs: [
        { t: 'Más abajo está el ranking completo. Podés buscar por símbolo y filtrar por tipo o por sector,', hl: 'filtros', z: true },
        { t: 'y ordenar tocando el título de cualquier columna.', hl: 'cabecera', z: true }] },
      { s: 'scr_pares', segs: [
        { t: 'Los pares cointegrados sirven para pair trading: dos activos del mismo sector que históricamente se mueven juntos.', hl: 'tabla' },
        { t: 'El z-score dice cuánto se separaron hoy. Con más de dos desvíos, el spread suele volver a su media en un plazo del orden de la vida media.', hl: 'tabla' }] },
      { s: 'scr_cedears', segs: [
        { t: 'Por último, los CEDEARs: el CCL implícito de cada uno, calculado con los ratios oficiales, y cuánto se desvía de su promedio de sesenta días.', hl: 'tabla' },
        { t: 'Un CEDEAR con un CCL más bajo que el resto está relativamente barato contra su subyacente.', hl: 'tabla' }] },
      { card: TARJETAS.usoScreener, segs: [
        { t: 'Una forma práctica de usarlo: mirá los perfiles, abrí la ficha de los candidatos, chequeá riesgo y fundamentales,' },
        { t: 'y recién ahí, si te interesa, pasá al análisis técnico.' }] },
      { card: TARJETAS.fin(''), segs: [
        { t: 'Recordá: no es asesoramiento financiero, y los resultados pasados y las simulaciones no garantizan resultados futuros. ¡Gracias por mirar!' }] }
    ]
  }
];

// Cómo se pronuncian algunas siglas en la voz (los subtítulos quedan como están).
window.PRONUNCIA = [
  [/iniciar\.bat rapido/g, 'iniciar punto bat, espacio, rápido'], [/iniciar\.bat/g, 'iniciar punto bat'], [/Ctrl\+C/g, 'control C'],
  [/\bGGAL\b/g, 'Galicia'], [/\bYPF\b/g, 'i pe efe'], [/\bADR\b/g, 'a de erre'], [/\bBYMA\b/g, 'Byma'], [/\bCCL\b/g, 'ce ce ele'],
  [/\bRSI\b/g, 'erre ese i'], [/\bMACD\b/g, 'em a ce de'], [/\bVWAP\b/g, 'vi wap'], [/\bOBV\b/g, 'o be ve'], [/\bETFs\b/g, 'e te efes'],
  [/S&P 500/g, 'ese and pi quinientos'], [/\bHTML\b/g, 'hache te eme ele'], [/\bAT\b/g, 'a te'], [/z-score/g, 'zeta score'], [/0,618/g, 'cero coma seis uno ocho'], [/1,618/g, 'uno coma seis uno ocho']
];
