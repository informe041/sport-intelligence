# Sport Intelligence V0.7

[Aplicación](https://informe041.github.io/sport-intelligence/) · [Informe de la primera entrega](INFORME-v04.md) · [Actualizaciones](https://github.com/informe041/sport-intelligence/actions/workflows/update.yml)

Análisis experimental NBA en español. La interfaz aprobada está en `site/`. Los prototipos de la raíz y el ZIP son históricos. No se usan para Pages. La tarjeta muestra primero al visitante y expresa la ventaja a favor del equipo proyectado. El marcador se redondea a enteros y los cálculos conservan decimales. Partidos muestra las próximas siete jornadas disponibles en hora del Este de EE. UU. Los juegos conservan su ficha original tras el inicio y pueden consultarse por fecha durante 30 días. La previa compara los datos disponibles y la proyección se calcula a menos de 36 horas si no quedan partidos anteriores pendientes. El corte de resultados figura en Fuentes. En Fuentes se muestran versión, publicación, hora de proceso y antigüedad.

## Cómo se explica el favorito matemático

La jornada y la ficha muestran una explicación antes del inicio. Para comparar ataque, defensa y descanso, se iguala una variable de ambos equipos a su media y se calcula el cambio del margen lineal sin redondear. Se enseña la mayor contribución favorable coherente con los promedios de diez juegos o el descanso verificado. Los efectos están en puntos del marcador y describen sensibilidad del modelo. No son efectos causales ni cambios porcentuales. Si faltan datos se explica el margen o la simulación sin atribuir ventajas. La probabilidad procede de 2.000 simulaciones de errores históricos, excluyendo empates del denominador. El texto no modifica selecciones ni genera consultas de IA.

## Aviso de actualización en Venezuela

La jornada anuncia las 6:00 p. m. de Caracas para los encuentros posteriores a esa hora. La ficha distingue la revisión de la tarde, un informe parcial y las tres selecciones verificadas. El horario es una previsión y no activa llamadas ni valida pronósticos. Para partidos tempranos se recomienda consultar antes del inicio. El aviso se retira al comenzar el juego.

## Reproducir con Python 3.12 y Node

```sh
python -m unittest discover -s tests -v
node --check site/app.js
node --check site/research.js
node --check site/sw.js
python -m http.server 8000 --directory site
```

Para la prueba móvil opcional, usar Chromium y Playwright para Python y ejecutar `python tests/mobile.py`. Los resultados locales se guardan en `.intelligence/` y no se publican.

## Actualizar con datos gratuitos

```sh
python -m intelligence.season
python -m intelligence.publish
python -m unittest discover -s tests -v
```

Ejecutar el segundo comando solo si el primero tiene éxito. La primera carga descarga aproximadamente 440 MB de CSV sin claves. Se necesitan unos 600 MB libres por versión. El segundo comando crea el JSON local y añade observaciones al historial. No sube archivos a GitHub. Los modelos se entrenan por versión al exportar. Para repetir el ensayo moderno con los CSV locales ejecutar `python -m intelligence.replay`. La importación se limita a 2026–27 y las dos temporadas previas de entrenamiento y prueba. La adaptación a otra temporada requiere cambiar archivos e identificadores y verificar formatos.

Los ensayos opcionales `python -m intelligence.history` y `python -m intelligence.feed` usan FiveThirtyEight y TheSportsDB, respectivamente. No alimentan la aplicación. El antiguo `update.py` se conserva por compatibilidad con las pruebas originales. No ejecutarlo para producir V0.5.

## Operación

GitHub Pages usa GitHub Actions. El flujo solo funciona en main y en repositorio público. Al integrar código publica la instantánea comprobada. Las ejecuciones manuales y las programadas a las 12:17, 18:17 y 23:17 UTC actualizan datos, registran versiones en `state/ledger.json`, verifican la exportación, guardan los cambios de datos en main y despliegan únicamente `site/`. El token efímero de Actions necesita escritura de contenido para esas rutas y el contador de consultas. Las referencias del modelo no requieren credenciales. Se puede pausar desde Actions → Sport Intelligence · NBA y Pages → Disable workflow.

La caché de Actions guarda únicamente la instantánea reducida, el modelo y consumo. Puede caducar. El historial y el último JSON publicado se conservan en Git aunque se pierda la caché. Si falla una descarga o la validación, se detiene el despliegue y se conserva la publicación previa. El navegador calcula la antigüedad de la fuente y retira las proyecciones vigentes tras 48 h; las fichas prepartido se conservan como historial tras el inicio. No hay promesa de disponibilidad en tiempo real. No se ejecutan apuestas.

## V0.5 · Uso y límites

- **Líneas** se calcula automáticamente. Cuando hay referencias externas vigentes se muestran la fuente, la hora y la comparación correspondiente. Sin ellas, la suma proyectada sirve de referencia para los porcentajes de alta, baja e igualdad. La ventaja se ilustra con la probabilidad de ganar por el primer número entero superior al margen proyectado. Estos ejemplos estadísticos no se guardan como líneas de mercado. Se aplican pares de errores históricos al marcador estimado, se redondea a enteros y se descartan marcadores empatados.
- **Jugadores** distingue quintetos de liga ya observados y suplentes con minutos registrados. Los escenarios de participación muestran el diferencial del equipo durante la temporada con minutos o con un DNP explícito. Una ausencia de registros nunca confirma una baja. No se importan informes médicos sin autorización ni se descuentan puntos por una supuesta lesión.
- **Métricas** muestra el grado de acuerdo entre modelos y la carga de cuatro días. La confianza permanece limitada mientras falte disponibilidad confirmada. El acuerdo no garantiza independencia.
- **Auditoría** contrasta la simulación habitual con dos regresiones logísticas de victoria local. Una usa margen y la otra añade Elo y descanso. Se ajustaron exclusivamente sobre predicciones de 2025–26 y se evalúan a partir de 2026–27. Para reproducir el ajuste de la versión 575, ejecutar primero el ensayo moderno y luego `python -m intelligence.validation`. Los parámetros permanecen congelados en `state/challengers.json`. El primer corte V0.5 dio Brier de 0,2270, 0,2270 y 0,2274 y pérdida logarítmica de 0,6458, 0,6459 y 0,6465 en 206 proyecciones sin empate de marcador. Se mantiene el modelo original. El gráfico excluye los empates de probabilidad. La simulación de líneas automáticas se evalúa desde la primera referencia válida por mercado y separa empates.

### Referencias automáticas opcionales

La aplicación funciona sin registrar cuentas. Solo el proveedor externo requiere una clave gratuita propia de [The Odds API](https://the-odds-api.com/) con uso autorizado según sus [condiciones](https://the-odds-api.com/terms-and-conditions.html). Guardarla exclusivamente como `ODDS_API_KEY` en [Actions Secrets](https://github.com/informe041/sport-intelligence/settings/secrets/actions/new) y ejecutar el flujo desde main. Nunca incluirla en archivos públicos. Sin clave o con error se muestran las referencias automáticas del modelo. La fuente y su estado se muestran en Fuentes.

Una región (US), tres mercados de partido completo, máximo tres consultas al día UTC y 279 créditos presupuestados al mes. El contador en `state/odds-usage.json` se actualiza antes de consultar y se persiste con las publicaciones exitosas. Un trabajo interrumpido antes del commit puede perder el último cargo. No se comparten credenciales ni se contratan ampliaciones. Se descartan referencias de más de dos horas, rivales distintos, horarios con diferencia superior a 15 minutos y pares de precios incompatibles. Se selecciona una cotización observada por mercado, ordenando por línea y casa, y se compara con la primera del mismo proveedor. El historial empieza al disponer de referencias. No equivale a una línea oficial de apertura o cierre.


## V0.7 · Contexto y verificación independiente

- `python -m intelligence.context` obtiene enlaces del índice oficial de lesiones de NBA.com y valida fecha, equipo, partido y hora impresa del PDF con pdftotext. Si no se obtiene un documento legible, se conserva el último registro con su fecha; ausencia de datos no equivale a ausencia de bajas.
- Consulta los boxscores públicos de NBA.com para finales recientes (hasta 20 por ejecución), verifica identificador, equipos, hora y estado final. Guarda marcadores y, cuando consten, principales actuaciones. No modifica los pronósticos congelados. Si hay conflicto entre fuentes, la interfaz suspende la evaluación.
- Contexto se solicita a los minutos 07 y 37 de las horas UTC 00–05 y 13–23; el proceso completo sigue a las 12:17, 18:17 y 23:17 UTC. GitHub Actions puede retrasar o saltar ejecuciones. No es tiempo real garantizado ni notificaciones push. La app abierta consulta archivos publicados cada cinco minutos.
- La interfaz alerta de márgenes estrechos, discrepancia entre modelos, reportes ausentes o incompletos y cambios explícitos de disponibilidad. No altera probabilidades ni marcador por lesiones: falta validar impacto, reemplazos y alineaciones. Los umbrales son avisos heurísticos, no recomendaciones.
- Referencias de mercado opcionales: con una clave existente autorizada, se guardan comparables del proveedor y la variación observada dentro de una misma casa y línea. No se activan credenciales ni se aumenta la cuota. Sin datos verificados se muestra esa condición. Apuestas Royal, TriunfoBet y MiCasino no tienen integración verificada.
- No se hace scraping de redes, no se ejecutan apuestas, no se ajustan pesos con una sola jornada. Próxima etapa: contrastar fuentes, titulares oficiales y modelo de impacto individual con validación cronológica.


## V0.8 · Consulta manual de resultados
- El botón ↻ consulta directamente, por fecha seleccionada, la API pública documentada de Ball Exclusives (https://ballexclusives.com/data/api/), sin clave ni coste. No usa scraping de Google ni ESPN. El enlace Google es solo para consulta humana.
- La consulta manual no vuelve a entrenar ni cambia la previsión original. Distingue programado, en juego y final; exige fecha, equipos, hora y estado coincidentes. Marcadores parciales nunca cuentan como acierto o fallo. Si los finales publicados y consultados discrepan se suspende la calificación.
- La fuente alternativa también se consulta para finales faltantes en las ejecuciones de contexto ya existentes, máximo tres fechas recientes por ejecución. Las consultas manuales permanecen en la sesión del navegador; el registro compartido se conserva cuando las ejecuciones de contexto verifican los finales.
- La probabilidad mostrada sigue siendo una estimación prepartido no calibrada; no es una probabilidad en vivo. El porcentaje de aciertos observados se calcula solo para partidos finalizados con predicción prepartido.
- La disponibilidad de terceros no está garantizada: si falla una consulta se muestra el aviso correspondiente y se conserva el último registro.


## V0.9 · Auditoría deportiva ampliada
- Conserva el ganador, total, margen y distribución originales. Añade errores por equipo, intervalo de margen, revisión de los cuatro modelos y cumplimiento del margen estadístico SI que ya aparecía en Líneas (primer entero superior al margen previsto). Ese margen no sustituye ni representa el hándicap de una casa.
- No inventa líneas externas retrospectivas. Cuando una referencia de mercado válida no se archivó, explica la limitación fuera de la tabla de resultados deportivos.
- El contexto consulta, para finales recientes, el CSV público documentado de Ball Exclusives. El marcador de cada período se deduce de los acumulados y solo se publica si concuerda con el final, liga e identificador del partido. Máximo 12 consultas de detalle por ejecución, con caché persistente de lo verificado. Los datos posteriores al inicio no se usan para modificar pronósticos.
- Datos deportivos: https://ballexclusives.com/data/. Sin nuevas cuentas ni servicios pagos. Los datos históricos de mercado siguen sujetos a disponibilidad y autorización del proveedor.


## V0.10 · Memoria deportiva SI
- Desde 13/12/2026 se conserva cada final verificado en site/memory.json, sin eliminar registros por el límite de 30 días de la interfaz. Se deduplica por ID y se excluyen conflictos de marcador.
- Guarda períodos verificados, estadísticas completas de equipo cuando estén disponibles y registros de jugadores del proveedor. Contrasta tiros y puntos con el marcador. Importa boxscores del dataset CC0 a medida que se actualice, o intenta el boxscore oficial NBA de finales recientes.
- Métricas muestra tendencias propias de los últimos 5/10/20 encuentros disponibles, con tamaño de muestra y corte temporal. No mezcla automáticamente estas observaciones con el histórico que ya usa el modelo. Los resultados posteriores al corte base se muestran como contexto complementario, sin modificar probabilidades no validadas.
- Auditoría muestra cobertura de finales, períodos y boxscores. No se infieren tiros faltantes, no se consideran cero. El registro de pronósticos state/ledger.json permanece independiente e inmutable respecto a resultados posteriores.


## V0.11 · Escaneo contextual prepartido
- ↻ vuelve a consultar la jornada seleccionada, la memoria, los datos publicados y el contexto oficial más reciente del repositorio. Para partidos futuros intenta leer directamente el índice y PDF oficial NBA desde el navegador mediante PDF.js 4.10.38. No usa proxy ni credenciales. CORS, la estructura del PDF o la conexión pueden impedir la consulta directa; en tal caso se muestra el último reporte automático con su hora real y un aviso explícito.
- La actualización automática existente conserva el ciclo contextual aproximado de 30 minutos en las ventanas de actividad; la interfaz abierta consulta el registro cada cinco minutos. Los retrasos de Actions son posibles.
- La evaluación cualitativa pasa a revisión ante bajas o dudas de jugadores relevantes, incluyendo titulares y jugadores de rotación reciente con 20 minutos o más; si los reportes son incompletos o antiguos, queda provisional. Se muestra el favorito y la probabilidad BASE diferenciados; no se altera numéricamente la predicción sin validar un modelo de impacto.
- Guarda hasta 40 reportes oficiales por encuentro en el contexto automático y los traslada al archivo permanente cuando hay final. Los escaneos directos se conservan en la sesión del navegador; no se afirma haberlos guardado en el servidor. No modifica los pronósticos congelados. No confirma quintetos, no automatiza búsqueda de redes o noticias, no cambia pesos ni habilita servicios pagos.

## V0.12 · Memoria conectada al motor

- Reconcilia finales verificados por ID, equipos, hora y momento de observación antes de calcular la forma reciente y Elo; no duplica resultados ya incluidos en el dataset base.
- Reutiliza el modelo y caché del último corte; recalcula después de cada ciclo contextual, sin consultas de mercado adicionales. Las estadísticas de eficiencia de equipos con boxscores incompletos se marcan como anteriores y se excluye su voto del contraste.
- Conserva pronósticos originales y resultados. Si no hay caché válida, conserva la publicación previa; no genera cifras ficticias. Las bajas siguen siendo contexto cualitativo, no ajuste numérico.


## V0.13 · Resumen explicativo
La pestaña Resumen presenta primero la conclusión del modelo, su metodología, forma reciente, descanso, contexto de jugadores y último encuentro registrado, evidencia contradictoria y límites. Distingue entradas efectivas de regresión de datos complementarios de jugadores, eficiencia y lesiones. La memoria y los reportes usados para explicar una ficha histórica se limitan a observaciones previas a su captura; el resultado posterior se muestra separado. La explicación se actualiza con los datos recibidos al pulsar ↻, sin alterar los pronósticos ni inventar estadísticas individuales.


## V0.14 · Calidad de evidencia, perfiles individuales y alertas
- La escala experimental 1–6 cuenta seis condiciones comprobables de cobertura: proyección vigente, forma reciente, eficiencia actualizada, reporte oficial reciente de ambos clubes, intervalo y calibración. Si no hay proyección vigente se limita a 1; las fichas históricas no se reclasifican retrospectivamente. No representa tamaño de apuesta, probabilidad de victoria, edge ni una clasificación validada de rendimiento. La fórmula definitiva del documento queda pendiente de evaluación.
- Filtro de cobertura para próximos partidos en la jornada, en orden cronológico. Explicación de los criterios en la tarjeta. La falta de reporte no confirma alineaciones.
- Perfiles de hasta cinco titulares del último registro y tres suplentes con más minutos; últimos diez partidos con mínimo cinco apariciones por estadística. Se muestran promedios observados, mínimos/máximos, n y minutos; PRA suma puntos, rebotes y asistencias de la misma aparición. Los triples requieren que la fuente los incluya (cachés antiguas pueden carecer del campo). Con/sin se muestra solo con cinco o más casos por grupo, sin inferencia causal. No se etiquetan estos datos como pronósticos individuales validados.
- Centro de alertas de cambios de disponibilidad y resultados verificados; elimina duplicados, permite filtros y conserva la lectura en el almacenamiento local del navegador. No envía notificaciones push ni alertas de oportunidades económicas.
- Sin cambios de pesos, integración de nuevas cuotas, ajustes matemáticos de lesiones ni modificación de pronósticos históricos. Sin servicios pagos nuevos.


## V0.15 · Inteligencia individual y validación
- Amplía perfiles con lanzamientos, triples, tiros libres, robos, tapones, pérdidas y porcentajes acumulados si los campos existen. Relectura del mismo CSV verificado por SHA-256 dentro del límite de consultas gratuito. Se mantienen faltantes como desconocidos.
- Prueba retrospectiva de promedios individuales con solo apariciones de días anteriores, muestra mínima cinco. Reporta MAE y cobertura del rango observado; no valida pronósticos condicionados a disponibilidad futura.
- Estudio de ausencias DNP con al menos cinco casos comparables y tres apariciones anteriores por caso, misma localía y diferencia de forma reciente menor o igual a cinco puntos. Asociación descriptiva, no causal. No se suma el impacto de varias bajas ni se cambia el modelo principal.
- Auditoría de calibración en bandas con intervalos Wilson 95% y comparación de modelos logísticos ya existentes, sin promoción automática. Los pronósticos anteriores se mantienen intactos.
- Descubrimiento de referencias periodísticas mediante índice GDELT DOC 2.0 (consulta acotada, sin clave), con enlaces, dominios y fecha de indexación. No descarga ni reproduce artículos, no asume hechos confirmados ni cobertura exhaustiva de redes. Conserva el último registro si falla.
- Las alineaciones oficiales prepartido, los ajustes matemáticos validados, las cuotas externas sin clave y las notificaciones push con la app cerrada siguen sin integración confirmada. Sin servicios pagos nuevos.


### Validación prospectiva adicional
Los promedios individuales de la ficha se guardan como estimación experimental condicionada a jugar, con el primer registro previo al inicio; la auditoría compara PTS/REB/AST/3P/PRA/minutos cuando existen boxscores individuales compatibles. Registros sin actuación comprobada se excluyen y cuentan aparte. Para una única baja confirmada entre perfiles reconocidos, y muestra histórica suficiente, se archiva un escenario paralelo de margen: asociación histórica reducida por n/(n+10), signo según localía. Es una hipótesis fija que requiere contrastar MAE frente a la base en los mismos encuentros. No recalcula la probabilidad principal ni suma impactos.
Los avisos locales son opcionales, solo mientras la aplicación está abierta, requieren permiso de notificación y un navegador compatible. No se promete push remoto con la app cerrada. Fuentes de referencia: https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/ y https://the-odds-api.com/sports/nba-odds.html. No se activa un servicio con costo ni una cuenta de apuestas.


## V0.16 · Interfaz móvil compacta
- Campana de alertas junto al botón actualizar, con contador de novedades sin leer y estado accesible. Se conserva la lectura local; la barra inferior vuelve a tres secciones.
- Resumen conciso visible y análisis completo desplegable. Comparativas, memoria, lesiones, noticias, rotaciones, historial y resto de la jornada se organizan en secciones que se abren bajo demanda.
- Fichas de jugadores con retratos NBA por identificador, promedios de puntos, rebotes, asistencias y minutos a primera vista. Detalles ampliados y gráficos de barras seleccionables por PTS/REB/AST/3P/MIN, basados en las actuaciones observadas de los últimos diez partidos del equipo; sin inventar series. Fichas históricas anteriores sin series muestran la limitación.
- Las fichas abiertas y el indicador de gráfico seleccionado se conservan al redibujar la misma vista. No se modifica el motor predictivo, los permisos de avisos ni la conexión segura de datos.

## SI 26 · Interfaz clara y resumen
Se recupera el fondo blanco y la tarjeta azul/fucsia de la identidad inicial. Jornada con fechas y estados, marcadores reales diferenciados de pronósticos, auditoría breve y detalles ampliables, perfiles con foto y cuatro métricas básicas. Navegación inferior de cinco opciones y espacio reservado. No cambia el modelo ni los registros históricos. Los pronósticos sin captura prepartido verificable no se califican.

## SI 27 · Resumen editorial visible
El resumen prepartido aparece junto a ganador, total y margen/hándicap con porcentajes grandes. En móviles se apilan. Los fundamentos describen forma, eficiencia, descanso, cruces, referencias y cautelas sobre disponibilidad y noticias, sin alterar probabilidades. Los partidos finalizados conservan el análisis original visible y su auditoría separada. Se excluyen los hechos posteriores al corte; noticias indexadas no equivalen a hechos verificados. Sin nuevos servicios ni cambios del motor.


## Revisión IA y calibración (17/12/2026)
Gemini interpreta evidencia externa sin Google Search facturable; OpenAI audita el mismo corte. GDELT y CBS RSS recopilan referencias, no confirman noticias. NBA oficial conserva prioridad; no se infieren alineaciones ni bajas. Dos ventanas de IA, con topes mensuales existentes (31 Gemini, 40 OpenAI, no garantía de coste); un intento por ventana y proveedor. La consulta contextual se programa cada 30 minutos, sujeta a retrasos de GitHub, y el mercado sigue limitado a tres consultas diarias. Se conserva el candidato logístico en sombra: se evalúa la primera predicción emparejada anterior al inicio contra el mismo final, Brier y log loss; no sustituye el modelo base. Se requiere una reserva futura independiente de al menos 200 partidos y una mejora estable antes de considerar promoción.

### Calidad de referencias externas
El índice de referencias de noticias conserva metadatos y enlaces HTTPS normalizados, excluye promociones y exige que el titular mencione contexto deportivo relevante (lesiones, disponibilidad, rotación, traspasos, descanso, etc.). Las coincidencias nuevas se limitan a encuentros futuros dentro de 36 h. Los enlaces históricos sin esta validación no se reintroducen en el índice activo. No se publica texto de artículos ni se transforma una coincidencia en hecho confirmado. Se conserva el reporte oficial como fuente primaria. No se habilitan nuevos proveedores de pago.


### Expediente estructurado de investigación IA (esquema 3)
Gemini y OpenAI comparten un paquete limitado a 26.000 caracteres por jornada, con reducción adaptativa del detalle sin recortar JSON. Incluye ventanas 5/10/20, localía, fuerza rival, descanso, eficiencia y antigüedad, perfiles y rotaciones observadas, asociaciones DNP con muestra, finales y boxscores de memoria con fecha de verificación, cambios documentados en reportes oficiales y comparables/movimiento de mercado con vigencia explícita. Las referencias periodísticas siguen siendo referencias, sin descargar artículos. No se infieren causas, quintetos ni datos ausentes. La cobertura por encuentro y nivel de detalle se registran en el informe; no se cambian probabilidades ni cuotas de llamadas. No se añaden servicios pagos. Los informes anteriores a esquema 3 no prueban ejecución del expediente nuevo. La prueba automatizada incluye exclusión de observaciones futuras y mercado vencido; el despliegue real debe verificarse en Actions y /report.


### Modo OpenAI único (17/12/2026)
Gemini permanece configurado pero suspendido; no se borra su clave ni se ejecuta su API. GPT-5.4 mini investiga web pública mediante Responses API, máximo cuatro llamadas de herramienta y 2500 tokens de salida por ejecución, con contexto de búsqueda bajo y expediente SI de hasta 26000 caracteres. Se mantienen dos ventanas y máximo 40 intentos OpenAI por mes incluyendo intentos anteriores; no hay reintentos automáticos de IA. Objetivo de gasto $5/mes, no límite monetario garantizado: el informe conserva uso y costo aproximado según tarifas de $0.75/M entrada, $4.50/M salida, $0.01/búsqueda. Verificar saldo y gasto real en OpenAI. Cada fila debe corresponder al ID solicitado; solo se muestran URLs devueltas por la herramienta, cobertura limitada cuando faltan. No se cambian probabilidades matemáticas ni se presentan como verificadas por dos IA. Las fuentes oficiales y la memoria siguen activas. No se activó facturación Google ni se cambia la interfaz visual aprobada.


### Investigación web OpenAI — revisión 2
Se solicitan ambos campos documentados de resultados y fuentes, además de anotaciones de cita y URLs de páginas abiertas por la herramienta. Se registran tipos y cantidades de resultados (sin exponer contenido bruto ni secretos), se exige una fuente por encuentro para validar la jornada completa en CI, se priorizan consultas específicas por equipo y fecha y se emplea contexto medio. Se permite una nueva reserva versionada por ventana dentro del mismo límite mensual de 40 intentos. Un informe parcial sigue identificado como tal. No se modifica el motor probabilístico.

## SI 59 · Mi Parlay móvil
- La navegación inferior de teléfonos y tabletas abre una pantalla independiente de Mi Parlay con selector de jornada, edición manual, resumen y seguimiento por marcador. En escritorio se mantiene el panel lateral original.
- La pantalla comparte el almacenamiento local `si-parlay-v1` y estado de finalización existente; no se duplica el ticket ni se transfieren datos entre dispositivos. No ejecuta apuestas. Los estados dependen de los marcadores disponibles.
- Pruebas: `node tests/reference.js` y `python tests/parlay_browser.py` (Chromium instalado mediante Playwright; datos sintéticos sin consultas externas).

## SI · Revisión 10: control de coherencia y retroalimentación
- OpenAI tiene búsqueda web requerida en la petición con herramientas; se conservan los topes existentes (40 intentos mensuales, máximo 4 búsquedas por intento), Gemini suspendido. Si la búsqueda no aporta fuentes suficientes, el informe sigue limitado y no hay ajuste externo. No se ejecutan peticiones IA durante despliegue.
- Los nombres, lados, porcentajes, signos de hándicap y explicación numérica se generan **desde los datos estructurados**. `originalResearch` conserva el texto original para inspección, pero no se usa para atribuir cifras. Las fichas revisión 9 muestran referencias estructuradas en vez de reproducir razones inconsistentes. No se cambian pesos del modelo ni se inventa evidencia.
- `pick-history.json` distingue la primera selección validada de la primera tendencia realmente mostrada (pueden coincidir; no sumarlas). Conserva todas las nuevas revisiones prepartido. Recupera informes previos por GET, sin consumo de IA, y liquida con finales verificados. Para revisión 9, recuperación de selecciones existentes en el informe original, con sello de inicio de ejecución y control pretip del Worker; no reconstruye recomendaciones ausentes. Nulos, sin selección, conflicto y pendiente se mantienen separados.
- `postgame.json` se genera después de refrescar la memoria/selecciones. Desde 13/12 compara la última proyección válida antes del comienzo contra el marcador real; errores con signo, MAE, ganador modelo/mercado, Brier emparejado, factores de descanso, discrepancias, reportes oficiales conocidos y cambios antes del inicio, triples, pérdidas, rebotes, eFG, posesiones estimadas y destacados cuando hay planilla consistente. Recopila referencias periodísticas postpartido a partir de las mismas consultas gratuitas; no las trata como hechos ni como causa.
- Corrección de sesgo experimental en sombra: media reducida de errores conocidos antes del corte (mínimo 20, máximo 60, contracción n/(n+40)). Se compara solamente sobre los mismos partidos, sin fuga de datos; permanece fuera de producción y exige al menos 200 casos independientes antes de considerar promoción. No recalibra tras tres resultados.
- Panel Auditoría: rendimiento separado y retroalimentación por encuentro. Mantiene la interfaz clara aprobada. No requiere nuevas claves, servicios, cuotas de pago ni colocación de apuestas.

### Cierre 17/12 y disponibilidad del informe
- Se incorpora un respaldo explícito y limitado de tres marcadores finales verificados en NBA.com y las ocho tendencias que constaban en el informe original revisión 9 (cinco aciertos, tres fallos y un ganador sin selección); los archivos `state/verified-finals-2026-12-17.json` y `state/report-recovery-2026-12-17.json` reúnen sus fuentes, sello de verificación y líneas originales. La ingestión exige identidad del ledger, concilia con el proveedor automático y suspende resultados en conflicto. Las observaciones parciales de pospartido se guardan con referencia, sin simular planillas completas. Ninguna selección recuperada se reclasifica como validada.
- En jornadas numerosas se compacta exclusivamente el expediente de investigación si supera su límite de tamaño; no se omiten partidos de la jornada. El cálculo y relato numérico conservan los datos originales. La prueba de Chromium usa un informe sintético **solo dentro del navegador de pruebas** si todavía no existe el informe diario; la interfaz publicada continúa mostrando el estado real y los datos verificados.

## NBA · Auditoría de precisión del 18 de diciembre de 2026

El candidato ridge-24-25-v06-empirical usa todos los residuos emparejados válidos una vez. Ganador, intervalos, totales y hándicap comparten los mismos marcadores redondeados, positivos y sin empate. Se elimina la variación por ID y se conserva el registro de las versiones anteriores. Al reutilizar cuotas durante un refresco de contexto, se exige identidad de equipos y hora, vigencia de dos horas y se recalcula la simulación sobre la proyección actual en una copia. Cada casa cuenta una vez. Para ganador se registra en paralelo la cotización real mediana por probabilidad sin margen, la inferior si hay dos centrales. Se mantiene la referencia histórica en producción por el resultado de la comparación. market_replay solo usa paneles completos. audit.validation compara el cálculo empírico (empirical) y el vigente (raw) sobre la temporada en curso.

Pruebas reproducibles desde la raíz con Python 3.12

```sh
python -m unittest discover -s tests -v
python -m intelligence.precision_replay
python -m intelligence.postgame
```

La segunda orden compara paneles completos del último pronóstico prepartido válido. La tercera regenera site/postgame.json localmente. summary.paired compara ganador sobre los mismos encuentros y validated_fusion compara modelo, mercado, promedio previo al ajuste y puntuación final sobre la primera captura validada por partido, con la misma línea. Solo incluye selecciones emitidas. Los nulos de línea se separan y el 50 % entra en Brier sin contar como decisión. Menor Brier indica menor error probabilístico. Las selecciones provisionales quedan fuera.

Corte del 13 al 17 de diciembre. La base acertó 18 de 33, con error absoluto medio de 11,64 puntos de total y 10,32 de margen. En 27 juegos emparejados la base acertó 15 (Brier 0,239491), la referencia archivada 16 (0,206787) y la cotización mediana 16 (0,207603). Cambiaron 19 probabilidades. No se demostró una ganancia predictiva. No había capturas validadas para medir el ajuste de IA. El histórico congelado carece de los residuos necesarios para reconstruir toda la versión nueva. Falta repetir la validación con la caché de temporada, comprobar el flujo completo y evaluar al menos 200 casos futuros independientes antes de promover ajustes. No se modifican los pesos ni se añaden llamadas de pago.


### Resultado de la validación de temporada

El 18/12/2026 la ejecución 50251138583 comparó 241 encuentros. El ganador empírico obtuvo Brier 0,2276 y pérdida logarítmica 0,6470 frente a 0,2273 y 0,6464 del modelo v05. Se conserva v05 en producción. El candidato con Elo y descanso obtuvo 0,2264 y 0,6436. Ambos candidatos continúan en paralelo. El campo prospective_winner de postgame.json compara los tres sobre la primera observación válida que los incluye simultáneamente por partido. No reescribe observaciones anteriores.

## SI 62 · Registro y administración

La portada pública muestra horarios y resultados. El registro solicita nombre y apellido, correo, WhatsApp internacional y contraseña. La aprobación es manual. Correo y teléfono son declarados, sin verificación automática. El administrador debe comprobar la identidad por un canal independiente. No hay recuperación automática por correo.

La contraseña se procesa con PBKDF2-SHA256 en el navegador (600 000 iteraciones, contexto y correo normalizado). El derivado se transmite por HTTPS y se guarda en D1 como verificador con sal aleatoria. El derivado también es secreto. No debe registrarse en logs. El navegador conserva un token de sesión por 30 días. Cerrar sesión lo revoca. Las suspensiones y rechazos invalidan las sesiones de la cuenta. Al entrar por la portada, los aprobados pasan directamente a la aplicación. Mi acceso y Administrar abren el panel de cuenta. Las claves antiguas se admiten hasta vincular la cuenta y se invalidan con la vinculación. El ID se mantiene. Mi Parlay continúa siendo local.

Activación inicial del propietario únicamente desde la cuenta GitHub propietaria, en Actions → SI · Activar propietario → Run workflow, rama main, con el ID de solicitud de 16 caracteres. No introducir la contraseña ni la clave privada. La administración de los demás usuarios se realiza desde la app.

Pruebas de roles y sesiones con node --test tests/*.test.mjs y de navegador con python tests/access_browser.py después de generar el paquete público en el flujo de Pages.

### Mi Parlay · ranking manual
La lista se ordena por confianza estimada y solo se añade una selección al tocarla. Se excluyen los partidos iniciados y las jornadas sin fecha de publicación válida o con más de 48 horas. Las líneas validadas requieren mercado vigente. Si solo hay una lectura inicial compatible, el ganador aparece como modelo provisional. Puede no haber opciones. La lista se prueba con datos sintéticos en Chromium y no implica garantía de acierto.

### Desplazamiento en escritorio
Desde 1280 px, la jornada, el análisis y Mi Parlay se desplazan de forma independiente. La clasificación comparte el desplazamiento de la derecha. En pantallas más estrechas se mantiene la navegación móvil. La prueba de Chromium en tests/parlay_browser.py usa contenido sintético a 1280 × 600 y 1440 × 900 para comprobar la rueda, el gráfico y los límites de la ventana. No cubre Safari nativo.

### SI 63 · Marcadores y seguimiento en vivo

Con la app NBA visible, consulta las jornadas activas cada 30 segundos, incluidos encuentros recientes de la noche anterior y selecciones pendientes de Mi Parlay, sin esperar al informe de IA ni a la carga de archivos privados. Reanuda al volver a la pestaña o recuperar conexión. La consulta primaria usa el API público documentado Ball Exclusives; si falla, devuelve HTML, no tiene un marcador utilizable o está desactualizada, consulta el marcador JSON de ESPN a través del Worker autenticado con caché pública interna de 20 segundos; si no está disponible, intenta la consulta directa sin credenciales. ESPN es una fuente pública secundaria de integración no oficial (referencia técnica: https://py.sportsdataverse.org/docs/nba/reference/site/other). No es una garantía de servicio ni una nueva suscripción. Su sello es de observación, no de publicación del proveedor. Si ambas fuentes fallan, se conserva el último marcador como demorado y no se liquida con datos parciales. Valida identidad, equipos, hora, estado y marcadores enteros, y mantiene los conflictos finales en revisión.

El tablero y Mi Parlay comparten los mismos resultados; el reloj admite formatos de segundos decimales y los logros reflejan avance, ritmo orientativo y cierre únicamente con resultado final válido. Los formularios no se destruyen durante una edición. Se conserva la sesión y el ticket local. No se ejecutan apuestas ni se generan probabilidades en vivo. Las pruebas sintéticas son `node tests/reference.js`, `node --test tests/live.test.mjs` y `python tests/live_browser.py`; verificar disponibilidad de las fuentes en producción antes de asegurar operación en tiempo real.

### SI 64 · Auditoría y prevención de regresiones

- Se separa la efectividad acumulada de ganadores (última proyección prepartido y final verificado) de los recuentos de mercados de la primera observación. Se muestran aciertos, fallos, porcentajes, denominador y corte en Caracas, sin contar nulos ni datos ausentes como errores.
- Mi Parlay permite registrar hándicaps de equipo con signo y medios puntos; el ranking se mantiene manual, con lista desplazable en escritorio y móvil, líneas exactas y sin opciones vencidas. Actualizar consulta la fecha de Mi Parlay cuando esa vista está activa.
- Un respaldo de marcadores vacío o incompleto ya no impide consultar la fuente directa secundaria. Se conservan los controles de identificación, antigüedad y conflictos. Las ediciones de formulario no se pierden al finalizar una carga asíncrona de IA.
- El flujo de publicación ejecuta también las pruebas Node completas, incluyendo ranking, métricas y fallback. Se añade validación de navegador sintética previa a integrar cambios; no se consultan fuentes externas, D1 ni IA desde esa prueba. Las pruebas privadas de producción siguen siendo obligatorias en main.
- No se cambia el motor probabilístico, las cuotas de consumo ni la privacidad de los informes. La respuesta de fuentes externas y la vista autenticada en producción requieren comprobación real.
