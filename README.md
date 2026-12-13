# Sport Intelligence V0.5

[Aplicación](https://informe041.github.io/sport-intelligence/) · [Informe de la primera entrega](INFORME-v04.md) · [Actualizaciones](https://github.com/informe041/sport-intelligence/actions/workflows/update.yml)

Análisis experimental NBA en español. La interfaz aprobada está en `site/`. Los prototipos de la raíz y el ZIP son históricos. No se usan para Pages. La tarjeta muestra primero al visitante. El margen es local menos visitante. El marcador se redondea a enteros y los cálculos conservan decimales. Partidos muestra las próximas siete jornadas disponibles en hora del Este de EE. UU. Los juegos desaparecen al inicio. La previa compara los datos disponibles y la proyección se calcula a menos de 36 horas si no quedan partidos anteriores pendientes. El corte de resultados figura en Fuentes. En Fuentes se muestran versión, publicación, hora de proceso y antigüedad.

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

GitHub Pages usa GitHub Actions. El flujo solo funciona en main y en repositorio público. Al integrar código publica la instantánea comprobada. Las ejecuciones manuales y las programadas a las 12:17, 18:17 y 23:17 UTC actualizan datos, registran versiones en `state/ledger.json`, verifican la exportación, guardan los cambios de datos en main y despliegan únicamente `site/`. El token efímero de Actions necesita escritura de contenido para esas rutas y el contador de consultas. El modo manual funciona sin credenciales. Se puede pausar desde Actions → Sport Intelligence · NBA y Pages → Disable workflow.

La caché de Actions guarda únicamente la instantánea reducida, el modelo y consumo. Puede caducar. El historial y el último JSON publicado se conservan en Git aunque se pierda la caché. Si falla una descarga o la validación, se detiene el despliegue y se conserva la publicación previa. El navegador calcula la antigüedad de la fuente y retira las proyecciones tras 48 h o al llegar la hora prevista. No hay promesa de disponibilidad en tiempo real. No se ejecutan apuestas.

## V0.5 · Uso y límites

- **Líneas** permite introducir una línea de total o el hándicap del equipo local, con signo. En el iPhone se puede invertir el signo con el botón del formulario. La cuota decimal opcional se aplica al primer lado (alta o local). Los ensayos se guardan en memoria por partido, se pierden al recargar y nunca se incorporan al historial oficial. Los porcentajes se obtienen aplicando los pares de errores de 2025–26 al marcador, redondeando a enteros y descartando empates de marcador. Se cuentan por separado los empates con la línea. El valor simulado por 100 unidades equivale a 100 × [P(acierto) × (cuota − 1) − P(fallo)]. No es una recomendación ni una estimación calibrada de rentabilidad.
- **Jugadores** distingue quintetos de liga ya observados y suplentes con minutos registrados. Los escenarios de participación muestran el diferencial del equipo durante la temporada con minutos o con un DNP explícito. Una ausencia de registros nunca confirma una baja. No se importan informes médicos sin autorización ni se descuentan puntos por una supuesta lesión.
- **Métricas** muestra el grado de acuerdo entre modelos y la carga de cuatro días. La confianza permanece limitada mientras falte disponibilidad confirmada. El acuerdo no garantiza independencia.
- **Auditoría** contrasta la simulación habitual con dos regresiones logísticas de victoria local. Una usa margen y la otra añade Elo y descanso. Se ajustaron exclusivamente sobre predicciones de 2025–26 y se evalúan a partir de 2026–27. Para reproducir el ajuste de la versión 575, ejecutar primero el ensayo moderno y luego `python -m intelligence.validation`. Los parámetros permanecen congelados en `state/challengers.json`. El primer corte V0.5 dio Brier de 0,2270, 0,2270 y 0,2274 y pérdida logarítmica de 0,6458, 0,6459 y 0,6465 en 206 proyecciones sin empate de marcador. Se mantiene el modelo original. El gráfico excluye los empates de probabilidad. La simulación de líneas automáticas se evalúa desde la primera referencia válida por mercado y separa empates.

### Referencias automáticas opcionales

La aplicación funciona sin registrar cuentas. El modo automático requiere una clave gratuita propia de [The Odds API](https://the-odds-api.com/) con uso autorizado según sus [condiciones](https://the-odds-api.com/terms-and-conditions.html). Guardarla exclusivamente como `ODDS_API_KEY` en [Actions Secrets](https://github.com/informe041/sport-intelligence/settings/secrets/actions/new) y ejecutar el flujo desde main. Nunca incluirla en archivos públicos. Sin clave o con error se mantiene disponible la simulación local. La fuente y su estado se muestran en Fuentes.

Una región (US), tres mercados de partido completo, máximo tres consultas al día UTC y 279 créditos presupuestados al mes. El contador en `state/odds-usage.json` se actualiza antes de consultar y se persiste con las publicaciones exitosas. Un trabajo interrumpido antes del commit puede perder el último cargo. No se comparten credenciales ni se contratan ampliaciones. Se descartan referencias de más de dos horas, rivales distintos, horarios con diferencia superior a 15 minutos y pares de precios incompatibles. Se selecciona una cotización observada por mercado, ordenando por línea y casa, y se compara con la primera del mismo proveedor. El historial empieza al disponer de referencias. No equivale a una línea oficial de apertura o cierre.
