# Sport Intelligence V0.3 — inicio gratuito

Interfaz web responsive basada en el diseño aprobado de `design/diseno-aprobado.png`. El logo SI está recreado en SVG. NBA disponible como demo; otros deportes son marcadores de futura expansión. El motor básico anterior se conserva, con acceso a lesiones desactivado por defecto. No se prometen aciertos ni rentabilidad y no se ejecutan apuestas. La demostración es ficticia.

## 1. Probar localmente (sin claves)

Desde la carpeta raíz, con Python 3.12 o superior, ejecuta `python -m http.server 8000 --directory site` y abre `http://localhost:8000`. En Windows puede ser `py -m http.server 8000 --directory site`. El HTML de demostración independiente también puede abrirse en un navegador compatible. Sin conexión, las imágenes externas podrían no cargar; aparece el logo SI como alternativa. No se han comprobado licencias para publicación comercial.

## 2. Verificar la integración

Desde la raíz ejecuta `python -m unittest discover -s tests -v`, `node --check site/app.js` y `node --check site/sw.js`. Para simular la ruta de Pages, sirve la raíz local y abre /site/. El directorio publicable es únicamente `site/`. Los HTML de la raíz son prototipos independientes.

Ejecuta `python tests/mobile.py` con Playwright para Python y Chromium instalados. Prueba anchos de 320, 375, 390, 393 y 430 px, las cuatro pestañas, los deportes, los cambios de jornada y los partidos. Se verifican los límites de los elementos, el solapamiento de controles y la carga del service worker. Las capturas en `design/capturas/` se generan con imágenes externas bloqueadas.

La referencia es [el diseño aprobado](design/diseno-aprobado.png). La interfaz usa regiones de una copia local idéntica en `site/assets/approved.png` para la marca, iconos, escudos de GSW y CLE y retratos de Curry y Mitchell. No cambiar el tamaño del archivo sin revisar las coordenadas CSS. El resto de escudos depende del proveedor externo. La iluminación se recrea con CSS. Se añaden fecha, partido, etiqueta de demo y navegación. Las fechas de la demo son fijas y ficticias. Faltan la validación en Safari de iPhone y la verificación de derechos de los recursos de terceros.

## 3. Publicación manual gratuita

1. Tras revisar los cambios, fusionar la rama en main y mantener público el repositorio.
2. En Settings → Pages → Build and deployment elegir GitHub Actions como Source.
3. En Actions → Publicar demo en GitHub Pages → Run workflow elegir main.
4. Comprobar el enlace del trabajo deploy y la navegación en Safari de iPhone. URL prevista https://informe041.github.io/sport-intelligence/

Solo se usa un runner estándar de GitHub en un repositorio público. El flujo manual sustituye la programación del ZIP y bloquea la publicación si hay data.json o ledger.json en site. No requiere claves ni ejecuta update.py. La ausencia de data.json es esperada y activa la demo. No activar proveedores hasta verificar licencias, gratuidad y límites persistentes de cuota. BALLDONTLIE_API_KEY y ODDS_API_KEY son variables del motor opcional, nunca del cliente. Mantener ENABLE_INJURIES desactivado.

## 4. Instalar en iPhone

Abre la URL de Pages en Safari > Compartir > Añadir a pantalla de inicio. Manifest, iconos y service worker de interfaz incluidos. La caché no almacena datos JSON de pronóstico; cuando no se dispone de datos se indica demo o copia anterior. No se ha probado el despliegue ni la instalación en un iPhone real.

## Alcance y pruebas

Motor de referencia: medias de puntos anotados/recibidos en 10/30 juegos previos y ajuste por localía cuando hay muestra. Distribución empírica de residuos cronológicos con mínimo 100 ejemplos. No calibrado. Aún faltan ajuste de lesiones, ritmo, calidad de rival, modelos adicionales, fuente avanzada y auditoría ATS/alta-baja. La primera proyección prepartido queda registrada; conserva revisiones y evalúa aciertos de ganador y error total. No usar porcentajes de demo como datos reales. Tres pruebas unitarias aprobadas y sintaxis JavaScript/Python verificada. Sin backtest con datos reales. Ver `CODEX.md` para el plan completo.
