# Respaldo de consulta del Boletín Oficial de Minería

El flujo **Respaldo del Boletín Minero** lee la edición vigente en [el Boletín Oficial de Minería](https://www.boletinoficialdemineria.cl/) desde GitHub Actions. Sigue las subsecciones de pedimentos, manifestaciones y solicitudes de mensura. Usa el mismo lector de HTML que la ingesta de GeoCapitals. Una caída de la API o de Supabase no detiene esta copia. Un cambio de formato en el sitio oficial sí puede afectar a ambas lecturas.

## Alcance de la copia

La rama pública `data/boletin-cl` tiene su propio historial. Cada archivo `ediciones/AAAA-MM-DD-NUMERO.json` conserva los avisos de una edición. `recientes.json` reúne las ediciones capturadas de los últimos 90 días del calendario de Santiago. La fecha `actualizado` corresponde a la publicación más reciente. La primera captura respalda una edición y los días no capturados quedan sin confirmar.

El índice contiene fecha, número de edición, sección, CVE, nombre de la concesión cuando se puede separar, región, provincia y enlace al PDF del Diario Oficial. Los nombres dudosos se sustituyen por el CVE. Se excluyen campos de titulares, identificadores personales, HTML original, PDF binarios, geometrías y datos de usuarios de Veta. El índice permite buscar documentos. Para comprobar un aviso hay que consultar el original y su CVE.

## Archivo permanente para ambas plataformas

Desde el 23 de diciembre de 2026, la misma rama de datos contiene
`catalogo.json` con fecha, edición, número de avisos, ruta inmutable y SHA-256
de cada edición archivada. El primer lote consolidado contiene 49 ediciones
(4.986 avisos distintos, desde 2026-09-28 hasta 2026-12-23). No depende de que
un artefacto de Actions siga vigente. Se conserva la geometría existente.

- [Catálogo permanente](https://raw.githubusercontent.com/alvarocumora/prospecto-palmeritas/refs/heads/data/boletin-cl/catalogo.json):
  lista de archivos por fecha; sólo incluye ediciones realmente recuperadas.
- [Índice móvil](https://raw.githubusercontent.com/alvarocumora/prospecto-palmeritas/refs/heads/data/boletin-cl/recientes.json):
  respuesta acotada compatible con Veta; no sustituye el histórico.
- Cada documento se consulta desde la ruta relativa `archivo` del catálogo
  bajo el mismo origen y rama de datos. El índice no almacena PDF binarios.
  La UI debe presentar la fecha y fuente de los datos, y no inferir vigencia
  o ausencia jurídica por un día faltante.

El flujo diario publica el catálogo junto con la nueva edición en un mismo
commit. Las ediciones archivadas no se sustituyen automáticamente: si el
origen cambia una edición (incluso si agrega CVE), se requiere reconciliación
explícita. Una solicitud manual de una edición ya archivada no descarga
de nuevo sus avisos. Cuando la ventana excede 12.000 avisos o 6 MiB, conserva
un prefijo de las ediciones más recientes completas; todas las demás siguen
accesibles desde el catálogo. No recorta una edición ni borra archivos.

El importador de un seed validado hace la unión con los archivos existentes,
verifica el catálogo anterior, la identidad de cada CVE, las huellas y la
unicidad global, y rechaza conflictos antes de publicar. Ejecutarlo siempre
en una copia de trabajo aislada, sin modificar `pedimentos-utm.json`:

```sh
node --experimental-strip-types scripts/boletin-archivo.mjs DIRECTORIO_DATOS DIRECTORIO_SEED
```

El flujo **Archivo histórico incremental del Boletín** compara cuatro veces al día el
catálogo oficial de 1.907 ediciones del 23-12-2026 con el archivo permanente.
Selecciona hasta 31 ediciones ausentes en un máximo de 90 días. Prioriza los meses recientes
sustancialmente incompletos en tres turnos; el turno de las 16:31 UTC rota por
meses del inventario, incluidos los antiguos, para evitar que fallos
persistentes del origen acaparen todos los turnos. Cada ejecución reintenta
los pendientes de forma acotada y conserva el límite de 31 ediciones.
El modo manual conserva el filtro mensual. Ver [motor histórico](boletin-motor.md) para reconstruir el índice y revisar las geometrías.
Los resúmenes de Actions muestran la cobertura antes de capturar y, tras
publicar, el conteo efectivo. La cobertura sólo se refiere al inventario
observado con fecha de corte 23-12-2026; las ediciones posteriores se archivan
por la captura diaria y no inflan ese porcentaje.
Una edición presente no se vuelve a descargar. Publica las copias válidas
aunque otra falle; señala los pendientes en un trabajo separado. Las
ediciones incompletas siguen pendientes y se pueden seleccionar por mes
mediante la ejecución manual. Se puede pausar este backfill con
`BOM_BACKFILL_ENABLED=false` o `BOM_GIT_ENABLED=false`.
El mismo grupo de concurrencia serializa la escritura con la captura diaria
y las geometrías; sólo se publica mediante avance normal de la rama.

La consulta automática (sin `fuente=archivo`) compara la última fecha de
publicación de la base, no la fecha de descarga. Completa las ediciones del
tramo reciente desde esa fecha inclusive (o todo el rango si la base no tiene
resultados). Conserva los CVE de la base, sus geometrías y atributos, agrega
sólo avisos ausentes y vuelve a ordenar y aplicar el límite. Los rangos
históricos ya poblados se mantienen en la base; para revisar todo el archivo
se usa `fuente=archivo`. No se agregan polígonos sin geometría confirmada.
La respuesta indica `fuente` (base, mixta o archivo), `respaldo`,
`ultimaPublicacionBase`, `actualizadoBase` y, si se comprueba el respaldo,
`actualizadoArchivo` y `edicionesArchivadas`. Una caída de la copia no borra
la respuesta no vacía de la base y se marca como `no-disponible`, sin caché.
Si la base está vacía y el respaldo no responde, se devuelve 503 para que el
cliente pueda intentar su copia directa. La
consulta auxiliar tiene un presupuesto de seis segundos; una consulta
explícita del archivo conserva veinte. No se modifica el estado de ingesta
ni las alertas privadas.

El archivo histórico público es compartido; la tabla de GeoCapitals y las
alertas privadas siguen siendo independientes. La ruta
`/api/public/boletin-avisos?fuente=archivo&desde=2026-09-28&hasta=2026-12-23&limite=2000`
permite consultar explícitamente el archivo sin Supabase y sirve de respaldo
automático si falla la consulta principal. Verifica el SHA-256 de cada
edición leída, evita cargar todo el corpus, conserva filtros y límites
existentes y devuelve `fuente: archivo`, `cobertura: ediciones-archivadas`.
La geometría, comuna y hectáreas no inferidas son nulas en este modo; las
56 geometrías del respaldo separado siguen accesibles por su archivo. Si
la fuente falla, la respuesta es 503 y no un cero engañoso. La API de base
conserva su proyección enriquecida cuando está operativa. Ambos clientes pueden
usar la consulta histórica a través de la misma API una vez desplegada;
la selección explícita en las interfaces y la importación a la base aún
requieren integración.

## Validar antes de publicar

Desde la raíz, con Node 22 actualizado o 24, sin credenciales de base de datos, se puede generar una copia local e inspeccionar las filas. La primera orden solo utiliza pruebas sintéticas.

```sh
node --experimental-strip-types --test tests/boletin/comprobar-respaldo.mjs
directorio=$(mktemp -d)
node --experimental-strip-types scripts/boletin-respaldo.mjs "$directorio"
node --experimental-strip-types scripts/boletin-respaldo.mjs "$directorio" 2026-12-17 44626
```

Comparar los recuentos por subsección y los enlaces con la edición oficial. Revisar que no se filtren datos personales. Repetir la misma edición debe dar archivos idénticos. Probar con la API principal sin conexión y verificar en Veta la fuente, fecha y marca de cobertura parcial.

## Activación y recuperación

1. El flujo captura la edición vigente dos veces al día, a las 13:43 y 21:43 UTC. También la captura cuando se actualiza el archivo del propio flujo en `main`. Solo los trabajos que publican en la rama de datos tienen permiso de escritura. En los PR del repositorio se prueba la fuente oficial en una carpeta temporal y se muestran únicamente totales. Un commit de datos no inicia otra captura.
2. Comparar el archivo de la rama con la copia local y comprobar la [ruta que consume Veta](https://raw.githubusercontent.com/alvarocumora/prospecto-palmeritas/refs/heads/data/boletin-cl/recientes.json). La caché de GitHub puede tardar en actualizarse.
3. Para recuperar una fecha faltante, usar **Ediciones anteriores** en el Boletín y ejecutar el mismo flujo con la fecha en formato `AAAA-MM-DD` y el número exacto de edición. Recuperar una edición a la vez. El sistema exige que coincidan fecha, número, CVE y URL del documento. Las fechas anteriores a la ventana móvil se guardan solo en el histórico.
4. El horario y la captura al cambiar el flujo están habilitados si la variable de repositorio `BOM_GIT_ENABLED` está ausente, vacía o vale `true`. Para pausarlos, fijarla en `false`. Aun con la pausa se puede ejecutar **Respaldo del Boletín Minero** desde `main` con ambas entradas vacías para leer la edición vigente. Este flujo no modifica `BOM_ENABLED`, la ingesta de la base ni las alertas de GeoCapitals.

## Fallos y recuperación de una versión anterior

Si la edición pierde avisos, contradice un registro, supera por sí sola 12.000 filas o 6 MiB, o aparece un CVE duplicado entre ediciones, el trabajo falla antes de publicar el lote. El límite combinado del índice móvil no impide archivar una edición válida. Ante una falla de red, repetir la edición exacta. Si se ha modificado el formato de origen, comparar los encabezados y corregir el lector antes de reanudar. Ante una corrección oficial, verificar el PDF y documentar la rectificación en un commit revisado. No forzar la rama.

Para recuperar el histórico desde un clon de solo lectura, identificar el último commit revisado y extraer sus archivos a una carpeta aparte. Sustituir el valor de REV por el identificador comprobado.

```sh
git fetch origin refs/heads/data/boletin-cl
git log --oneline FETCH_HEAD -- recientes.json
REV=IDENTIFICADOR_VERIFICADO
destino=$(mktemp -d)
git archive "$REV" recientes.json ediciones | tar -x -C "$destino"
```

Comprobar la copia extraída con los CVE oficiales antes de corregir la rama mediante un nuevo commit. Recuperar el índice no repone las tablas de producción, los PDF ni las capas personales.

## Coordenadas de pedimentos para Veta

Después de archivar la edición, un trabajo de solo lectura consulta en serie los PDF de sus pedimentos. Cada candidato exige un CVE coherente, datum PSAD56 o WGS84, huso 18 o 19 sur, un solo punto medio y dos lados que coincidan con la superficie. Los documentos escaneados, ambiguos o incompletos quedan disponibles en el índice general para revisión manual. Los rectángulos son estimaciones para revisar en el original. No acreditan un derecho, prioridades ni terreno libre.

Un trabajo separado añade `pedimentos-utm.json` a la misma rama si su revisión sigue intacta. Guarda solamente CVE, fecha, enlace y medidas UTM, sin documentos, texto ni titulares. Veta combina la geometría con un aviso que tenga la misma fecha, CVE, clase y URL oficial. No se envían las concesiones seguidas. El flujo de la base de datos y sus opciones de publicación se mantienen independientes.

- El informe muestra intentos, errores de lectura y candidatos nuevos y acumulados. Si falla todo el lote de descargas, se conserva la última capa y el índice del día sigue disponible.
- Para reintentar una edición dentro de la ventana usa la misma fecha y número en la ejecución manual. Se omiten candidatos ya guardados. Si avanzó la rama durante la extracción, reintenta con la revisión nueva.
- Para pausar la extracción en futuras ejecuciones, establece `BOM_GIT_UTM_ENABLED=false`. Si detectas una geometría equivocada, comprueba el CVE, corrige el lector y retira esa fila mediante un commit revisado en la rama de datos antes de reintentar.
- En un PR interno el flujo procesa los pedimentos de la edición vigente en una carpeta temporal. Compara los candidatos con los ya publicados para esos CVE y falla si se pierde o cambia uno. También reproduce desde cero la última edición histórica de la ventana que tenga candidatos publicados, aunque la edición vigente ya esté archivada pero no tenga geometrías. La prueba no escribe en la rama de datos. Para acotar una prueba local usa `python3 scripts/boletin_utm.py DIRECTORIO --limite 12` con pypdf 6.21.4 instalado.

El lector reconoce cuadrados con dos lados iguales y rectángulos con los dos ejes identificados. Una relación explícita de centro con el punto medio antes indicado o anteriormente señalado, al final de una cláusula, puede referirse a la misma cuadrícula; se mantienen los controles de acto, coordenadas únicas, unidades y CRS. Una segunda declaración de punto medio u otra referencia ambigua sigue bloqueando el trazado. Acepta medidas en metros o mts., la unidad al final de un par explícito de lados, y las expresiones «mil» y «dos mil» en la medida de un lado. Si se repite la superficie, las menciones deben ser compatibles y coincidir con las dos dimensiones. Las referencias a La Canoa deben indicar 1956. Para la banda H se exige WGS84 y un punto claramente dentro de la banda. Ante cualquier duda de datum o huso, el aviso sigue disponible para revisión sin trazarlo en el mapa.

La fórmula del Código de Minería «paralelogramo de ángulos rectos» equivale a rectángulo cuando el aviso no declara otra forma.

En cada ejecución programada, después de la edición vigente se leen por tandas los avisos de ediciones anteriores de la ventana que nunca se leyeron, del más nuevo al más viejo (`--atraso` y `--minutos`). `pedimentos-revisados.json` y `manifestaciones-revisados.json` guardan solo los CVE leídos sin resultado, para no repetirlos. Al ampliar el lector se sube `LECTOR` en `boletin_utm.py` y se vuelven a leer una vez. Los errores de descarga no se anotan: se reintentan.

`manifestaciones-utm.json` tiene el mismo formato para las manifestaciones cuyo terreno es un rectángulo con las diagonales en el punto de interés. Las demás redacciones quedan para revisión.

El resumen de la ejecución agrupa los motivos de revisión sin publicar datos del documento. Los errores de descarga se cuentan aparte. Para reprocesar una edición anterior dentro de los 90 días se utiliza la ejecución manual con fecha y número. Los rectángulos ya guardados se conservan y únicamente se vuelven a leer los pedimentos pendientes.

Cada PDF pendiente cuenta una vez en `revisar`, por el primer control que falló. El recuento agregado adicional `diagnostico` distingue causas independientes dentro del control de acto/punto medio o de forma, lados y superficie (por ejemplo, falta de UTM, punto medio repetido, eje sin reconocer o área discordante). Un aviso puede aportar varios indicadores; no deben sumarse como si fueran pedimentos distintos. Sólo se registran categorías predefinidas, sin CVE, titulares, texto o medidas; no se alteran los índices publicados. El lector comprueba primero el punto medio, luego los lados y la superficie y por último la referencia UTM. Un aviso «Sin huso reconocible» ya pasó el control de medidas. Una coordenada ilegible impide llegar a ese control. Los motivos describen lo que pudo leer el programa y se deben contrastar con el original. Nunca se deduce el datum ni el huso de la provincia o de otros pedimentos.

En algunas publicaciones el punto medio UTM indica metros solo después del norte. Para el par con separadores de miles y dos decimales cero, seguido de «POR LO TANTO», la revisión local conserva la cifra este con la marca `east_unit_unconfirmed`. Se comprueban ambos lados y la superficie. Aunque se encuentre una referencia UTM, esta lectura permanece en revisión y queda fuera del índice de polígonos. Para inspeccionar un original local se puede ejecutar `python3 scripts/review_bom_pdf.py archivo.pdf CVE`.

## Cotejo de pendientes con SERNAGEOMIN

El flujo **Cruce de pedimentos con SERNAGEOMIN** lee los dos índices de la rama de datos a las 23:15 UTC, también al incorporarse el flujo a main y en la prueba de un PR interno. Se puede reintentar desde Actions. El informe de revisión se conserva 14 días como artefacto de la ejecución. No se escriben polígonos ni se modifican índices o tablas. Para pausar la tarea programada, fija BOM_CRUCE_ENABLED en false. También respeta la pausa de la captura o la extracción.

Cada ejecución revisa hasta 64 pedimentos sin trazado. Si hay más, reserva 32 cupos para los más recientes y rota los restantes por fecha y CVE. Cada PDF debe repetir el CVE correcto y superar los controles de punto medio, dimensiones y superficie. Sólo se intenta completar una referencia cuando faltan ambos campos y no hay señales de otra referencia. La marca de unidad este pendiente se conserva incluso si hay coincidencia.

Se comparan los atributos de [PSAD56 19](https://arcgisawa.sernageomin.cl/server/rest/services/VIEW_PSAD56_19/FeatureServer/2) y [WGS84](https://arcgisawa.sernageomin.cl/server/rest/services/VIEW_WGS84/FeatureServer/2), dos vistas del mismo catastro. Se busca por nombre y también por año y número de inscripción. Si coinciden comuna, año, fojas y número bajo otro nombre, se avisa para cotejo manual. Sólo se corrobora con el nombre exacto y único. La causa se guarda con juzgado y sede para revisar el [Rol de Exploración](https://appsngmaz.sernageomin.cl/rebpatente21649/resumen/RolesExplora) manualmente. No equivale al rol nacional. La comuna se toma de los terrenos y el año del Registro de Descubrimientos. Se conserva la indicación de vuelta para revisión porque la vista sólo ofrece el número de fojas.

- El resultado «referencia_corroborada» exige coincidencia de rol e identificador en ambas vistas, exploración en estado admitido, comuna, fojas, número y año registral, hectáreas y cuatro esquinas en la vista métrica con tolerancia de un metro. Por ahora el cotejo se limita a PSAD56 y huso 19 explícitos en la concesión. Una capa EPSG 24879 con DATUM igual a 0 queda pendiente.
- «sin_coincidencia» indica que ni el nombre ni el asiento completo coincidieron en ese corte. «sin_nombre_exacto» indica que faltaban datos para buscar por inscripción. Los homónimos, diferencias de inscripción o geometría y otras referencias requieren cotejar el original y el plano. Una respuesta truncada, errónea o incompleta se registra como fallo de fuente y se reintenta en las siguientes rondas.
- Para ejecutar localmente, instala la misma versión de pypdf del respaldo y usa la orden siguiente con una copia de los dos índices. La salida sólo contiene claves de revisión, estados y recuentos. No contiene texto del PDF, titulares ni coordenadas.

```sh
python3 scripts/boletin_catastro.py DIRECTORIO revision-catastro.json
```

## Segunda lectura y datos de trámite

`scripts/boletin_consenso.py` lee las redacciones que el lector de frases completas no reconoce. Solo acepta un aviso cuando hay un único punto, un único par de lados y una superficie declarada igual a su producto. Si las dos lecturas dan un resultado distinto, el aviso no se publica. Una referencia contradictoria (dos datums, dos husos o banda incompatible) no se rescata.

En una muestra de 200 avisos del 24-12-2026, de los cuales 80 habían sido rechazados, 40 ya estaban ubicados y 80 no se habían leído, ninguna lectura contradijo a la primera en los 50 casos que ambas resolvieron.

`pedimentos-tramites.json` y `manifestaciones-tramites.json` guardan, por CVE, la causa, el juzgado y el día de presentación que certifica el tribunal. Falta el dato que no se pudo leer sin dudas. `sin_datum` conserva las cifras de los avisos que no nombran el datum: no se dibujan ni se les supone una referencia. No se guardan titulares, RUT ni correos.

### Mensuras

`scripts/boletin_mensura.py` lee la tabla de linderos de una solicitud de mensura. Exige numeración corrida, un perímetro que no se cruce y una superficie igual a una declarada en el aviso. El resultado va a `mensuras-utm.json`, con `vertices` como pares `[este, norte]` en el datum y huso del aviso.

En los archivos de trámite, `manifestacion` es el CVE de la manifestación que la mensura acompaña. `invocada` es la fecha del pedimento de origen que el solicitante pide reconocer: la declara él y no reemplaza a `presentado`, que certifica el tribunal. `v` indica la versión de la ficha, para completar las anteriores al final de la cola.

Un aviso puede citar otra publicación. En ese caso manda el CVE de su cabecera y pie de página.
