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

Sólo índice actual, sin reconstrucción de días perdidos, OCR, RUT ni polígonos.
Las alertas del índice comparan nombres de titulares, no superficies. No se altera
la ingestión de las otras fuentes ni se eliminan filas antiguas. Si falta georreferenciar
algún aviso nacional reciente, el panel evita declarar libre un punto sin hallazgos.
Revisar los PDF antes de tomar decisiones. La última edición visible corresponde
al listado cargado, no acredita cobertura histórica completa.
