# Sport Intelligence
Sport Intelligence — Plataforma de inteligencia predictiva deportiva.

## Estado inicial y arranque desde iPhone

El prototipo independiente se encuentra en `demo.html`. Los datos son ficticios. Las instrucciones de desarrollo están en `AGENTS.md` y `CODEX.md`.

Para importar el proyecto completo desde iPhone, subir `Sport_Intelligence_v03_Codex.zip` a la raíz del repositorio desde GitHub, abrir Codex Cloud, seleccionar este repositorio y solicitar que extraiga el ZIP en una rama de trabajo. Conservar el diseño aprobado, verificar todos los archivos y pruebas, y revisar los cambios antes de integrar en main. No publicar claves API ni activar servicios pagos. GitHub Pages aún requiere configuración manual.

---

# Sport Intelligence V0.3 — inicio gratuito

Interfaz web responsive basada en el diseño aprobado de `design/diseno-aprobado.png`. El logo SI está recreado en SVG. NBA disponible como demo; otros deportes son marcadores de futura expansión. El motor básico anterior se conserva, con acceso a lesiones desactivado por defecto. No se prometen aciertos ni rentabilidad y no se ejecutan apuestas. La demostración es ficticia.

## 1. Probar localmente (sin claves)

Descomprime el ZIP. Desde la carpeta raíz, con Python 3.12 o superior, ejecuta `python -m http.server 8000 --directory site` y abre `http://localhost:8000`. En Windows puede ser `py -m http.server 8000 --directory site`. El HTML de demostración independiente también puede abrirse en un navegador compatible. Sin conexión, las imágenes externas podrían no cargar; aparece el logo SI como alternativa. No se han comprobado licencias para publicación comercial.

## 2. Crear repositorio y cargarlo en Codex

1. Crea un repositorio público independiente `sport-intelligence` en GitHub Free (https://github.com/new). No inicialices con README si usarás Git local. Un repositorio público no es apropiado para datos privados o secretos.
2. En la carpeta descomprimida, ejecuta `git init`, `git add .`, `git commit -m "Sport Intelligence V0.3"`, `git branch -M main`, `git remote add origin https://github.com/TU_USUARIO/sport-intelligence.git`, `git push -u origin main`. Alternativa: subir archivos y carpetas mediante GitHub Desktop; incluye `.github/` y `AGENTS.md`.
3. En Codex abre el proyecto local o conecta GitHub y selecciona ese repositorio. Pide leer `AGENTS.md`, `CODEX.md`, `README.md` y el diseño aprobado. Trabaja en una rama nueva y revisa los cambios antes de fusionarlos. Usa acceso incluido disponible, sin comprar créditos ni activar servicios pagos.
4. Ejecuta `python -m unittest discover -s tests -v` y `node --check site/app.js` (si Node está instalado). Verifica la interfaz móvil, datos ausentes, carga de imágenes y navegación antes de dar por terminada la primera fase.

## 3. Publicar gratuitamente

GitHub > Settings > Pages > Build and deployment > Source: GitHub Actions. Luego Actions > Actualizar Sport Intelligence > Run workflow. Sin claves, publica una demo. En Settings > Pages aparecerá la URL al finalizar correctamente. El workflow usa runners estándar públicos y Pages; los archivos publicados y el historial de pronósticos son públicos. No subir datos personales ni credenciales. Revisa los permisos del workflow y los logs si hay un error.

## 4. Activar datos reales con límites gratuitos

Crea una cuenta gratuita en https://app.balldontlie.io/ si los términos y cuotas vigentes son adecuados. Configura `BALLDONTLIE_API_KEY` en Settings > Secrets and variables > Actions > New repository secret. Nunca en `site/`. Opcionalmente añade `ODDS_API_KEY` de https://the-odds-api.com/ solo después de verificar cuota gratuita y que no requiere gasto. El flujo está programado tres veces al día (12:17, 18:17, 23:17 UTC); GitHub puede retrasar ejecuciones. Las ejecuciones manuales también consumen cuota. No activar pago cuando se agote. El botón actualizar recarga JSON publicado, no ejecuta el servidor. Las lesiones quedan sin verificar salvo fuente confirmada; `ENABLE_INJURIES=1` solo tras verificar endpoint, permisos y gratuidad. No se ha hecho una consulta real a los proveedores. Los secretos no se incluyen en el ZIP. Se debe implementar un límite de consumo persistente antes de activar la fuente de líneas.

## 5. Instalar en iPhone

Abre la URL de Pages en Safari > Compartir > Añadir a pantalla de inicio. Manifest, iconos y service worker de interfaz incluidos. La caché no almacena datos JSON de pronóstico; cuando no se dispone de datos se indica demo o copia anterior. No se ha probado el despliegue ni la instalación en un iPhone real.

## Alcance y pruebas

Motor de referencia: medias de puntos anotados/recibidos en 10/30 juegos previos y ajuste por localía cuando hay muestra. Distribución empírica de residuos cronológicos con mínimo 100 ejemplos. No calibrado. Aún faltan ajuste de lesiones, ritmo, calidad de rival, modelos adicionales, fuente avanzada y auditoría ATS/alta-baja. La primera proyección prepartido queda registrada; conserva revisiones y evalúa aciertos de ganador y error total. No usar porcentajes de demo como datos reales. Tres pruebas unitarias aprobadas y sintaxis JavaScript/Python verificada. El navegador de este entorno bloqueó las pruebas integrales; repetir en Codex. Ver `CODEX.md` para el plan completo.
