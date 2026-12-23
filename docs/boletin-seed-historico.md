# Corpus histórico nacional compartido (Veta y GeoCapitals)

## Alcance y punto de partida

El objetivo es recuperar el archivo electrónico del Boletín Oficial de Minería
desde el **2017-07-03**, primera edición nacional (41798), hasta hoy, con
trazabilidad por CVE, fecha, edición, tipo de acto y documento oficial.
La [historia del Diario Oficial, p. 136](https://www.diariooficial.interior.gob.cl/assets/modal/LibroHDO.pdf#page=136)
informa 360 publicaciones de pedimentos, manifestaciones y solicitudes de
mensura en esa primera edición. MINFO declara un corpus de unas 316.000
publicaciones disponibles entre julio de 2017 y diciembre de 2025; es una
referencia de escala, no una licencia de datos ni un total oficial de cobertura.
[Referencia pública](https://minfo.cl/servicios/corpus-historico).
La fuente primaria para el seed será el [Boletín Oficial](https://www.boletinoficialdemineria.cl/),
no los datos, interfaz ni el corpus propietario de MINFO.

Al 2026-12-23, la ventana Git tenía 172 avisos (44630 y 44631) y 56 geometrías
referenciales anteriores. El lector vigente sigue sólo pedimentos,
manifestaciones y solicitudes de mensura; no se puede llamar a este piloto
un corpus completo de todas las categorías.

## Arquitectura objetivo: una identidad documental, dos consumidores

- **Índice oficial:** libro de ediciones verificadas y CVE, respaldado en
  archivos por mes y edición. El respaldo diario existente mantiene su
  ventana de 90 días y sus 56 geometrías, sin mezclar el seed.
- **GeoCapitals:** reutilizar la ingesta autenticada de
  `POST /hooks/sync-boletin-minero?date=...&edition=...`, que deduplica por
  `content_hash=bom-cl:CVE` y no crea alertas por ediciones históricas.
  Mantener `mining_bulletins` y `bom_map_candidates` como fuentes de consulta.
  La tabla B3 y su parser necesitan evaluación antes de integrar OCR;
  no crear una tercera tabla de documentos sin reconciliar las existentes.
- **Veta:** consulta la API pública `/api/public/boletin-avisos` y conserva
  el respaldo de Git como alternativa. La API permite hoy consultas acotadas
  a 120 días y 2.000 registros. El corpus completo requiere paginación por
  cursor, índices y búsqueda por CVE/nombre/rol/periodo; no cargar todo
  el histórico en el cliente. Los datos no disponibles se muestran como
  no verificados, nunca como cero derechos.
- **PDF y geometrías:** leer progresivamente los enlaces oficiales, registrar
  la huella y versión del extractor, conservar las medidas comprobadas e
  índices de revisión, con OCR local para escaneos en un worker separado.
  No publicar PDF completos, titulares, RUT ni texto bruto en Git.
  Mantener la geometría histórica separada de la concesión catastral
  vigente de SERNAGEOMIN. Nunca inferir datum, huso o vigencia jurídica.

## Primera fase: piloto sin escritura en producción

`config/boletin-seed/piloto.json` incluye dos pares oficiales explícitos:
2017-07-03/41798 y 2026-12-17/44626. Una edición ambigua, fuera de fecha o
incompleta se marca pendiente. No extrapolar números de edición a partir
de feriados ni presumir días sin publicaciones.

El ejecutor recibe un manifiesto versionado con enlaces exactos del Boletín
y como máximo 31 ediciones. Conserva cada edición en
`DIRECTORIO/AAAA-MM/ediciones/AAAA-MM-DD-NUMERO.json`, usando el lector
y las comprobaciones actuales. Cada mes tiene su propio directorio
temporal; no se sobrescribe `data/boletin-cl/recientes.json`.
El resumen identifica capturadas, reanudadas y pendientes. Un checkpoint
válido se reutiliza; si la fuente corrige una edición, revisar la copia
original y efectuar una reconciliación explícita, no una sobreescritura.
Las copias se deben generar en un entorno de confianza; el checkpoint
valida formato e identidad, no firma el origen de un archivo importado.

~~~sh
node --experimental-strip-types --test tests/boletin/comprobar-respaldo.mjs tests/boletin/comprobar-seed.mjs
destino=$(mktemp -d)
node --experimental-strip-types scripts/boletin-seed.mjs config/boletin-seed/piloto.json "$destino"
# Repetir el mismo comando y directorio para reanudar pendientes.
~~~

El workflow de prueba del PR obtiene las dos ediciones de la fuente real,
exige 360 avisos en 41798 y conserva un artefacto de revisión por 7 días.
No necesita secretos, no escribe en main o en la rama de datos, no hace
upsert en Supabase, no publica geometrías y no crea alertas.

## Inventario oficial capturado: 2026-12-23

El archivo `config/boletin-seed/catalogo-2026-12-23.csv` transcribe únicamente
los pares fecha/edición observados al abrir "Ediciones anteriores" en el
[calendario oficial](https://www.boletinoficialdemineria.cl/?date=23-12-2026&edition=44631)
el 23 de diciembre de 2026. Los 1.907 enlaces explícitos comienzan en
2017-07-03/41798 y terminan en 2026-12-23/44631. No se copiaron titulares
ni documentos. Los días sin enlace observado no se consideran días
confirmados sin publicaciones. El catálogo es una instantánea versionada,
no una consulta automatizada al calendario todavía.

`boletin-catalogo.mjs` valida el catálogo completo, arma manifiestos
por mes (hasta 31 ediciones por lote) y puede capturar hasta 90 días por
ejecución, reanudando copias existentes y verificando CVEs únicos en el
rango. Ante fallos de lectura, reintenta sólo las ediciones pendientes
como máximo dos veces con pausas crecientes; no convierte un fallo en
una edición vacía. La deduplicación entre ejecuciones independientes debe hacerse
en la ingesta final; no se considera cargado un aviso por estar indexada
su edición.

~~~sh
# Plan completo, sin red ni escritura:
node --experimental-strip-types scripts/boletin-catalogo.mjs plan config/boletin-seed/catalogo-2026-12-23.csv 2017-07-03 2026-12-23
# Prueba acotada: 49 ediciones observadas, cuatro lotes, 90 días inclusivos.
destino=$(mktemp -d)
node --experimental-strip-types scripts/boletin-catalogo.mjs capturar config/boletin-seed/catalogo-2026-12-23.csv 2026-09-25 2026-12-23 "$destino"
~~~

El segundo job de GitHub Actions captura esos 49 índices de la fuente
real y genera un artefacto temporal con las copias filtradas y su resumen.
No modifica la rama diaria de datos, la base ni las geometrías. La prueba
exige todas las ediciones solicitadas y CVEs distintos para el rango;
los resultados pendientes exigen revisión antes de cualquier ingesta.

## Fases de la carga completa

1. **Inventario oficial:** obtener desde el calendario de ediciones anteriores
   los pares fecha/número confirmados; registrar por día los estados
   descubierto, sin edición *confirmado*, pendiente de consulta o error.
   Automatizar el descubrimiento sólo tras verificar el mecanismo del calendario.
   La diferencia entre el número de edición actual y 41798 no equivale a
   miles de publicaciones mineras; puede haber ediciones sin sección minera.
2. **Backfill reciente primero:** lotes mensuales comprendidos en los últimos
   90 días, después 2026 y años anteriores hasta 2017. Control por lote:
   ediciones esperadas, capturadas, pendientes, recuentos por categoría, CVE
   globalmente único, fuente y fecha de actualización. Reintentos acotados;
   no confundir fallo HTTP con día vacío. No ejecutar múltiples ingestas que
   escriban a la misma rama de datos simultáneamente.
3. **Ingesta GeoCapitals y Veta:** staging y reconciliación con CVE existente;
   para una primera carga usar el endpoint histórico autenticado por cada
   edición confirmada; medir y preparar una importación transaccional
   idempotente del corpus si el ritmo de red no es suficiente. No generar
   alertas retroactivas. Publicación mensual a Git con un manifiesto de
   cobertura y/o almacenamiento de objetos; API paginada para ambos clientes.
4. **Ampliar categorías:** sentencias, prórrogas, oposiciones, renuncias y
   remates, entre otras, una vez verificadas las subsecciones y su modelo.
   No representar un acto como derecho constituido. Verificar que la
   clasificación y fechas se preserven.
5. **Enriquecer PDFs y catastro:** lectura en cola, OCR donde corresponda,
   extracción versionada de identificadores, vértices y coordenadas,
   validación por tipo de acto, y cruce prudente con SERNAGEOMIN.
   Mantener los casos ambiguos disponibles para revisión.
6. **Operación continua:** conservar los jobs corrientes; reconciliar
   diariamente los últimos días y recuperar omisiones según el calendario.
   Controlar fecha última publicación, fecha última sincronización,
   cobertura por periodo, fallos y porcentaje con geometría válida
   como métricas distintas.

A escala de 315.600 PDF, una lectura por segundo serían aproximadamente
88 horas sólo de lectura teórica; dosificar las peticiones según la fuente.
Primero capturar el índice (mucho más liviano), luego enriquecer por prioridad.
No prometer cobertura nacional total hasta reconciliar los conteos.
