# Sport Intelligence · Primer corte V0.4

**13 de diciembre de 2026, UTC.** La versión 574 de [Eoin A. Moore en Kaggle](https://www.kaggle.com/datasets/eoinamoore/historical-nba-data-and-player-box-scores/versions/574) se publicó el 12 de diciembre a las 05:46 UTC. Se descargaron y comprobaron los cuatro CSV entre las 07:14 y las 07:16 UTC del día 13. El último resultado regular corresponde al **10 de diciembre ET**. La hora de descarga y la de observación deportiva son distintas.

## Cobertura comprobada sin pagar

| Medida | Resultado inicial |
|---|---:|
| Partidos programados de temporada regular 2026–27 | 1.230 |
| Equipos con 82 encuentros programados | 30 |
| Resultados regulares conciliados | 355 |
| Registros de equipo | 710 |
| Filas de jugadores, incluidas no participaciones | 9.687 |
| Quintetos históricos de cinco jugadores | 710 |
| Partidos excluidos del ritmo por minutos inconsistentes | 6 |
| Partidos ya iniciados sin cierre en esa versión | 8 |
| Próximas fechas en el selector | 3 |
| Proyecciones registradas para el 13 de diciembre | 6 |

Los resultados coinciden con los marcadores colectivos, la reconstrucción por tiros y la suma de puntos individuales. Es una comprobación interna de un proveedor. La fecha, la licencia declarada, las URL de descarga y las huellas SHA-256 de los CSV se heredan del bloque `origin` de [datos](site/data.json). Cada partido tiene ID y hora ET. No se publican los archivos masivos ni credenciales.

La clasificación de Auditoría ordena por porcentaje de victorias, sin reglas oficiales de desempate. Los perfiles muestran al anotador con mejor promedio entre quienes tienen al menos cinco apariciones verificables en los últimos diez partidos de su equipo. Se descartan minutos incoherentes. Un DNP explícito permite contrastar diferenciales del equipo con y sin participación. No se interpreta un campo vacío como baja ni se estima un impacto causal. No se dispone de sustituciones minuto a minuto, parte médico autorizado ni titulares futuros.

## Modelos y validación cronológica

Se entrenó una regresión ridge de dos salidas con 1.075 partidos elegibles de 2024–25. Usa puntos a favor y en contra en los últimos diez partidos de ambos equipos y descanso de liga. La temporada 2025–26 se evaluó con parámetros fijos y suministró residuos para los intervalos posteriores. La temporada 2026–27 es una comprobación temporal adicional. Los datos se agrupan por fecha y se calculan las variables antes de incorporar cualquier resultado de ese día. Los datos históricos pueden incluir correcciones posteriores del proveedor. No existen instantáneas de publicación contemporáneas de cada partido histórico.

| Modelo | Acierto 2025–26 | Acierto 2026–27 | MAE margen 2026–27 | MAE total 2026–27 |
|---|---:|---:|---:|---:|
| Forma reciente | 65,98 % | 63,32 % | 11,11 | 15,08 |
| Eficiencia | 65,58 % | 64,32 % | 11,11 | 14,86 |
| Elo | 68,28 % | 58,29 % | — | — |
| Regresión | 65,12 % | 60,80 % | 11,18 | 15,17 |

Hay 1.075 partidos de prueba en 2025–26 y 199 en 2026–27. Para el acierto de forma se excluyeron dos empates proyectados en 2025–26. Elo comienza en 1.500 por temporada con K de 20 y sin localía añadida. El comparador de forma promedia ataque y defensa rival. El de eficiencia usa ratings y ritmo de diez partidos. Ninguna métrica es una garantía.

La tarjeta usa regresión, sin seleccionar retrospectivamente el modelo ganador. La simulación Monte Carlo reutiliza 2.000 pares de errores de marcador con reemplazo y semilla por partido. Los percentiles 10 y 90 forman intervalos experimentales. La probabilidad se condiciona a escenarios sin empate. No se simula una prórroga independiente. Las probabilidades **no están calibradas**. Los resultados de Auditoría prospectiva se computan sobre la primera versión previa al inicio con coincidencia de fecha y equipos. Se excluyen cambios de hora pendientes de revisión. El [registro](state/ledger.json) conserva las revisiones. En este primer corte todavía no hay resultados prospectivos evaluables.

## Estadísticas

Se calculan ventanas de 5, 10 y 20, temporada, local y visitante. La dificultad se resume por el porcentaje medio de victorias de los rivales al corte. La tendencia compara los últimos cinco con los cinco anteriores. Estas dos variables son descriptivas. Para el descanso mostrado se cuenta también la final de Copa. El descanso usado por la regresión es de temporada regular.

Las posesiones estimadas promedian entre los equipos FGA + 0,44 × FTA − ORB + pérdidas. Los ratings equivalen a puntos por 100 posesiones. Net es su diferencia. El ritmo se normaliza a 48 minutos con tiempo válido de ambos equipos. eFG pondera los triples con medio acierto extra. TS divide puntos entre el doble de FGA + 0,44 × FTA, con la suma entre paréntesis. TOV usa pérdidas sobre FGA + 0,44 × FTA + pérdidas. ORB usa rebotes ofensivos sobre estos más defensivos rivales. Son estimaciones propias.

## Fuentes y restricciones consultadas

- [Kaggle](https://www.kaggle.com/api/v1/datasets/view/eoinamoore/historical-nba-data-and-player-box-scores) declara CC0 y procedencia NBA.com. Se usa su API de conjuntos de datos, sin claves, para estadísticas derivadas. No se presume que CC0 cubra imágenes o marcas. El límite interno es 12 solicitudes por día UTC, separadas por cinco segundos, con control de versión y caché de 20 horas. No se encontró garantía de cuota o disponibilidad permanente. La expulsión de la caché puede reiniciar el contador local.
- [TheSportsDB](https://www.thesportsdb.com/documentation) devolvió partidos pasados y futuros. Límites gratuitos observados en documentación de 30 solicitudes por minuto, tres resultados por día consultado y uno por consulta de próximo o anterior de liga. Estadísticas y quinteto nulos en el ejemplo 2601991. Solo desarrollo según sus [condiciones](https://www.thesportsdb.com/docs_terms_of_use.php). Sin uso en Pages.
- [NBA Stats](https://www.nba.com/stats) y [NBA Official](https://official.nba.com/) ofrecen consulta pública. El apartado 9 de las [condiciones NBA](https://www.nba.com/termsofuse) restringe bases actualizadas y otros usos. No se extraen automáticamente. Los derechos de terceros y un eventual uso comercial requieren revisión separada.
- [BALLDONTLIE](https://nba.balldontlie.io/) respondió HTTP 401 sin clave. El plan gratuito documenta cinco solicitudes por minuto y acceso a equipos, jugadores y partidos. Estadísticas individuales por partido, lesiones, quintetos y líneas están excluidos del plan gratuito. No se activó una prueba.
- [Basketball Reference](https://www.sports-reference.com/data_use.html) devolvió HTTP 403 en la consulta de uso de datos. Sin extracción. No se usa el servicio no documentado de ESPN como fuente de resultados.
- [The Odds API](https://the-odds-api.com/) anuncia 500 créditos gratuitos al mes con clave. No se configuró ninguna. Alta, baja, hándicap y su auditoría quedan pendientes de líneas verificables. Los campos vacíos no significan cero.
- [FiveThirtyEight](https://github.com/fivethirtyeight/data/tree/master/nba-elo), con datos de Basketball Reference y licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), sirvió para otro ensayo local, normalizado y filtrado a 2013–14 y 2014–15. No se mezcla con las estimaciones actuales.

## Límites operativos

El servicio depende de actualizaciones externas. Se evita proyectar si falta un partido previo del equipo, la publicación supera 48 horas o el encuentro está a más de 36 horas. La fuente tiene retraso y no es un servicio en directo. No hay conexión a operadores ni gasto adicional. Quedan pendientes calibración independiente, disponibilidad y sensibilidad ajustada de jugadores, líneas autorizadas, revisión de cambios de fecha y validación de V0.4 en iOS físico. Las imágenes de equipo y jugadores dependen de sus CDN y conservan el monograma de respaldo de V0.3.
