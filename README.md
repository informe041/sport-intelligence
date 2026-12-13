# Sport Intelligence V0.3 — inicio gratuito

Interfaz web responsive basada en el diseño aprobado de `design/diseno-aprobado.png`. El logo SI está recreado en SVG. NBA disponible como demo; otros deportes son marcadores de futura expansión. El motor básico anterior se conserva, con acceso a lesiones desactivado por defecto. No se prometen aciertos ni rentabilidad y no se ejecutan apuestas. La demostración es ficticia.

## 1. Probar localmente (sin claves)

Desde la carpeta raíz, con Python 3.12 o superior, ejecuta `python -m http.server 8000 --directory site` y abre `http://localhost:8000`. En Windows puede ser `py -m http.server 8000 --directory site`. El HTML de demostración independiente también puede abrirse en un navegador compatible. Sin conexión, las imágenes externas podrían no cargar; aparece el logo SI como alternativa. No se han comprobado licencias para publicación comercial.

## 2. Verificar la integración

Desde la raíz ejecuta `python -m unittest discover -s tests -v`, `node --check site/app.js` y `node --check site/sw.js`. Para simular la ruta de Pages, sirve la raíz local y abre /site/. El directorio publicable es únicamente `site/`. Los HTML de la raíz son prototipos independientes.

En Chromium se comprobó la carga del service worker y las cuatro pestañas sin desbordamiento horizontal en 320, 360, 375, 390, 414 y 430 px con imágenes externas bloqueadas. La interfaz importada conserva el SVG recreado y los estilos del ZIP. Difiere de la captura aprobada en la cabecera, el selector de encuentros, el fondo de la tarjeta y la navegación inferior. Revisar visualmente antes de publicar. Las imágenes externas dependen de terceros y sus condiciones de uso.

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
