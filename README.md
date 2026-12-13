# Sport Intelligence V0.4

[Aplicación](https://informe041.github.io/sport-intelligence/) · [Informe de la primera entrega](INFORME-v04.md) · [Actualizaciones](https://github.com/informe041/sport-intelligence/actions/workflows/update.yml)

Análisis experimental NBA en español. La interfaz aprobada está en `site/`. Los prototipos de la raíz y el ZIP son históricos. No se usan para Pages. La tarjeta muestra primero al visitante. El margen es local menos visitante. El marcador se redondea a enteros y los cálculos conservan decimales. Partidos muestra las próximas siete jornadas disponibles en hora del Este de EE. UU. Los juegos desaparecen al inicio. La previa compara los datos disponibles y la proyección se calcula a menos de 36 horas si no quedan partidos anteriores pendientes. El corte de resultados figura en Fuentes. En Fuentes se muestran versión, publicación, hora de proceso y antigüedad.

## Reproducir con Python 3.12 y Node

```sh
python -m unittest discover -s tests -v
node --check site/app.js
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

Los ensayos opcionales `python -m intelligence.history` y `python -m intelligence.feed` usan FiveThirtyEight y TheSportsDB, respectivamente. No alimentan la aplicación. El antiguo `update.py` se conserva por compatibilidad con las pruebas originales. No ejecutarlo para producir V0.4.

## Operación

GitHub Pages usa GitHub Actions. El flujo solo funciona en main y en repositorio público. Al integrar código publica la instantánea comprobada. Las ejecuciones manuales y las programadas a las 12:17, 18:17 y 23:17 UTC actualizan datos, registran versiones en `state/ledger.json`, verifican la exportación, guardan los cambios de datos en main y despliegan únicamente `site/`. El token efímero de Actions necesita escritura de contenido para esas dos rutas. No se requiere ningún secreto de proveedor. Se puede pausar desde Actions → Sport Intelligence · NBA y Pages → Disable workflow.

La caché de Actions guarda únicamente la instantánea reducida, el modelo y consumo. Puede caducar. El historial y el último JSON publicado se conservan en Git aunque se pierda la caché. Si falla una descarga o la validación, se detiene el despliegue y se conserva la publicación previa. El navegador calcula la antigüedad de la fuente y retira las proyecciones tras 48 h o al llegar la hora prevista. No hay promesa de disponibilidad en tiempo real. No se ejecutan apuestas.
