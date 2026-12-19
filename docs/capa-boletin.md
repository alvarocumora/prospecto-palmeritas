# Pedimentos del Boletín en el mapa de Chile

En /catastro/mapa elegir Chile, activar Pedimentos del Boletín, seleccionar
la publicación y pulsar Ubicar. Un clic sobre un polígono actualiza el CVE y
el PDF. Ocultar la capa permite seleccionar la concesión subyacente.
Los trazos naranjos son candidatos de revisión, no títulos ni una evaluación
de prioridad. La selección no altera las exportaciones de SERNAGEOMIN.
Se consultan hasta 500 candidatos por fecha de publicación descendente.
El CVE 2867032 (CICLON 12) se incluye al migrar como referencia histórica
de 300 ha basada en el documento oficial, no como verificación de vigencia.

## Puesta en marcha

1. En staging aplicar 20261218160000_bom_map_candidates.sql. Confirmar que
   anon y authenticated pueden leer sólo la proyección sin datos personales y
   que no pueden modificarla. No relajar las políticas de mining_bulletins.
2. Publicar la aplicación y comprobar que al activar la capa aparece CVE 2867032,
   que Ubicar encuadra Taltal, que el PDF corresponde a la edición 44546 y
   que al cambiar de país desaparece la capa. Probar también en pantalla estrecha.
3. Configurar el job de docs/boletin-oficial-operacion.md. Activar BOM_MAP_ENABLED=true
   junto a BOM_ENABLED=true y probar el workflow en main. El índice se ingiere primero.
   Sólo el paso de publicación usa el secreto para la escritura de la capa.
   Los PDF no se envían a servicios externos. Verificar el recuento en los logs.
4. Una carga manual desde el panel actualiza el índice, no las geometrías.
   Para procesar una edición histórica desde un entorno de confianza:

       sh scripts/sync-boletin-oficial.sh 2026-09-09 44546 > index.json
       python scripts/project_bom_layer.py index.json map.json
       node scripts/publish-bom-map.mjs map.json

   Usar el mismo APP_ORIGIN y CRON_SECRET. El paso Python necesita pypdf.
   El servidor comprueba el enlace del índice por CVE, fecha y edición antes
   del upsert. Repetir la misma edición no duplica la clave. No se sobrescribe
   el estado de revisión ni el centroide de la tabla privada.

## Límites y operación

No se procesan PDFs escaneados, geometrías ambiguas ni otros actos.
Los cruces de PostGIS siguen disponibles como herramienta local separada.
La ausencia de un aviso no prueba disponibilidad. Ante una extracción incorrecta
pausar BOM_MAP_ENABLED, revisar el PDF y retirar el registro afectado con una
cuenta autorizada antes de reactivar el proceso corregido. Deshabilitar el job
detiene nuevas altas y conserva los datos existentes.
