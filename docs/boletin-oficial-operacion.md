# Boletín Oficial de Minería · operación

Tras publicar, probar como superadministrador desde el panel Boletín. El POST
/hooks/sync-boletin-minero lee https://www.boletinoficialdemineria.cl/ y los enlaces
7099, 7100 y 7101 de la edición vigente. No requiere Firecrawl. Mantener
/api/public/sync-bulletins para las señales independientes de SERNAGEOMIN.

## Actualización

En GitHub Actions configurar la variable BOM_APP_ORIGIN (origen HTTPS de confianza
sin ruta), el secreto CRON_SECRET igual al del servidor y finalmente BOM_ENABLED=true.
El workflow sólo se ejecuta en main. Probar con Run workflow después del despliegue.
Se programa a las 12:17 y 20:17 UTC. Para detenerlo desactivar BOM_ENABLED.

Como alternativa a Actions, instalar en un único scheduler de confianza con Node 20+ y curl 7.76+.
Configurar APP_ORIGIN (origen HTTPS de la aplicación publicada) y CRON_SECRET
(el mismo secreto del servidor, mediante el gestor de secretos, nunca en git).
Ejemplo de crontab UTC con dos intentos diarios, ajustando el directorio:

    17 12,20 * * * cd /srv/geocapitals && sh scripts/sync-boletin-oficial.sh

Alertar si el comando falla, si la edición supera cuatro días o si pasan 36 horas
sin ejecución correcta. Desactivar retirando el trabajo. El PR no activa producción.
Revisar las últimas ejecuciones con:

    select started_at, status, payload, scraped_count, inserted_count, skipped_count, alerts_created
    from public.bulletin_sync_runs where source = 'bom-cl' order by started_at desc limit 10;

## Validación previa

En staging comparar los CVE de cada sección con su PDF, repetir la misma edición
y comprobar cero inserciones y cero alertas nuevas. Verificar que una petición
sin credenciales devuelve 401. Ante error parcial repetir antes del cambio de edición.
Se requiere la clave única existente sobre mining_bulletins.content_hash.
Los fallos y las ediciones sin CVE reconocibles requieren revisión manual.

## Cobertura

El job programado sólo lee la edición vigente. No hay OCR, RUT ni polígonos automáticos.
Las alertas del índice comparan nombres de titulares, no superficies. No se altera
la ingestión de las otras fuentes ni se eliminan filas antiguas. Si falta georreferenciar
algún aviso nacional reciente, el panel evita declarar libre un punto sin hallazgos.
Revisar los PDF antes de tomar decisiones. La última edición visible corresponde
al listado cargado, no acredita cobertura histórica completa.

## Recuperar una edición omitida

Con el mismo entorno protegido del job, ejecutar por cada edición confirmada en
el archivo oficial (no interpolar fechas o números entre días):

    sh scripts/sync-boletin-oficial.sh 2026-12-17 44626

Usa el mismo endpoint autenticado con ?date=2026-12-17&edition=44626.
Las filas se deduplican por CVE. El registro de ejecución usa bom-cl-history,
sin adelantar la vigencia del índice ni generar alertas por titulares históricos.
Ante redirecciones a otra fecha, detener la carga y revisar el enlace original.
No usar la recuperación para reparar alertas: repetir el job corriente ese día.

## Revisar un pedimento en PDF

Descargar el PDF oficial desde el enlace del CVE. En un entorno Python con pypdf:

    python scripts/review_bom_pdf.py /ruta/2918261.pdf 2918261
    python -m unittest discover -s tests/boletin -p 'test_review_bom_pdf.py'

La herramienta comprueba el CVE y reconoce sólo texto seleccionable en un formato
acotado de punto medio, norte, este y dimensiones enteras en metros. Para proponer
un anillo exige rectángulo, superficie consistente, datum y huso identificables.
En la edición 44626, el texto del CVE 2918261 permite contrastar 300 ha,
pero si falta el datum o huso se debe mantener sin geometría.
La salida local está en metros UTM (este, norte). No es longitud/latitud.
Validar original, hemisferio, datum, dimensiones y contexto con un profesional.
No se escribe en Supabase, no se publican polígonos ni se disparan alertas.

## Cruce local de un pedimento contra la tabla B2

En un entorno con pypdf, pyproj, psycopg 3 y acceso de lectura al catastro B2
(PostGIS 3.1+ con GEOS 3.9+), configurar DATABASE_URL mediante secretos y ejecutar:

    python scripts/review_bom_overlap.py /ruta/pedimento.pdf 2867032

El PDF debe ser legible por el revisor y corresponder al CVE. El cálculo es
indicativo y usa sólo versiones actuales (valid_to nulo) visibles de la fuente
sernageomin_concesiones. Validar cobertura, estado jurídico y fecha de carga
independientemente. No consulta el visor en vivo ni acredita disponibilidad.
Se rechaza un catastro vacío. En una carga parcial la ausencia de intersecciones
sólo describe los datos accesibles.

La consulta transforma concesiones a la cuadrícula del pedimento y mide en
hectáreas planas. Se usa una precisión de cálculo de 1 mm para estabilizar
bordes compartidos, sin atribuir esa exactitud a los datos. La superficie total
disuelve cruces entre roles. Los contactos aportan cero. El resultado es JSON
local sin modificar concesiones, alertas ni proyectos.
