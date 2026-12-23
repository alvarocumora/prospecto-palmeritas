# Respaldo de consulta del Boletín Oficial de Minería

El flujo **Respaldo del Boletín Minero** lee la edición vigente en [el Boletín Oficial de Minería](https://www.boletinoficialdemineria.cl/) desde GitHub Actions. Sigue las subsecciones de pedimentos, manifestaciones y solicitudes de mensura. Usa el mismo lector de HTML que la ingesta de GeoCapitals. Una caída de la API o de Supabase no detiene esta copia. Un cambio de formato en el sitio oficial sí puede afectar a ambas lecturas.

## Alcance de la copia

La rama pública `data/boletin-cl` tiene su propio historial. Cada archivo `ediciones/AAAA-MM-DD-NUMERO.json` conserva los avisos de una edición. `recientes.json` reúne las ediciones capturadas de los últimos 90 días del calendario de Santiago. La fecha `actualizado` corresponde a la publicación más reciente. La primera captura respalda una edición y los días no capturados quedan sin confirmar.

El índice contiene fecha, número de edición, sección, CVE, nombre de la concesión cuando se puede separar, región, provincia y enlace al PDF del Diario Oficial. Los nombres dudosos se sustituyen por el CVE. Se excluyen campos de titulares, identificadores personales, HTML original, PDF binarios, geometrías y datos de usuarios de Veta. El índice permite buscar documentos. Para comprobar un aviso hay que consultar el original y su CVE.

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

Si la edición pierde avisos, contradice un registro, supera 12.000 filas o 6 MiB en el índice móvil, o aparece un CVE duplicado entre ediciones, el trabajo falla antes de publicar el lote. Ante una falla de red, repetir la edición exacta. Si se ha modificado el formato de origen, comparar los encabezados y corregir el lector antes de reanudar. Ante una corrección oficial, verificar el PDF y documentar la rectificación en un commit revisado. No forzar la rama.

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
- En un PR interno el flujo procesa los pedimentos de la edición vigente en una carpeta temporal. Compara los candidatos con los ya publicados para esos CVE y falla si se pierde o cambia uno. La prueba no escribe en la rama de datos. Para acotar una prueba local usa `python3 scripts/boletin_utm.py DIRECTORIO --limite 12` con pypdf 6.21.4 instalado.

El lector reconoce cuadrados con dos lados iguales y rectángulos con los dos ejes identificados. Acepta medidas en metros o mts., la unidad al final de un par explícito de lados, y las expresiones «mil» y «dos mil» en la medida de un lado. Si se repite la superficie, las menciones deben ser compatibles y coincidir con las dos dimensiones. Las referencias a La Canoa deben indicar 1956. Para la banda H se exige WGS84 y un punto claramente dentro de la banda. Ante cualquier duda de datum o huso, el aviso sigue disponible para revisión sin trazarlo en el mapa.

El resumen de la ejecución agrupa los motivos de revisión sin publicar datos del documento. Los errores de descarga se cuentan aparte. Para reprocesar una edición anterior dentro de los 90 días se utiliza la ejecución manual con fecha y número. Los rectángulos ya guardados se conservan y únicamente se vuelven a leer los pedimentos pendientes.

Cada PDF pendiente cuenta una vez, por el primer control que falló. El lector comprueba primero el punto medio, luego los lados y la superficie y por último la referencia UTM. Un aviso «Sin huso reconocible» ya pasó el control de medidas. Una coordenada ilegible impide llegar a ese control. Los motivos describen lo que pudo leer el programa y se deben contrastar con el original. Nunca se deduce el datum ni el huso de la provincia o de otros pedimentos.

En algunas publicaciones el punto medio UTM indica metros solo después del norte. Para el par con separadores de miles y dos decimales cero, seguido de «POR LO TANTO», la revisión local conserva la cifra este con la marca `east_unit_unconfirmed`. Se comprueban ambos lados y la superficie. Aunque se encuentre una referencia UTM, esta lectura permanece en revisión y queda fuera del índice de polígonos. Para inspeccionar un original local se puede ejecutar `python3 scripts/review_bom_pdf.py archivo.pdf CVE`.
