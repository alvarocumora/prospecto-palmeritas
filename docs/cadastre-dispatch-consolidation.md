# Consolidación segura de la agenda catastral (fase 1)

## Decisión

La ruta `POST /api/public/sync-catastro` es la candidata canónica para sincronizar
proyectos con concesiones. La cobertura incluye todos los `project_id` no nulos de
`mining_concessions`, incluso las concesiones sin `external_id`. El dispatcher legacy
`sync-all-projects` selecciona sólo concesiones con `external_id` y no pagina esa
selección; por diseño puede cubrir menos proyectos.

El cambio de código de esta fase **no altera horarios, jobs, permisos, tablas, datos,
alertas, Boletín Oficial ni catastro nacional**. La deduplicación es por proyecto dentro
de una sola corrida; no presupone idempotencia entre corridas ni ejecuciones simultáneas.

## Inventario observado; confirmar de nuevo antes de cualquier cambio

En la revisión del 23 de diciembre encontramos:

| Job | Horario observado UTC | Función |
| --- | --- | --- |
| refresh-catastro-daily | 06:00 diario | `public.refresh_all_projects_catastro()` |
| refresh-catastro-weekly | lunes 11:00 | misma llamada sin argumentos |
| sync-all-projects-daily | 03:00 diario | `functions/v1/sync-all-projects` |
| sync-catastro-daily | 06:00 diario | `/api/public/sync-catastro` |

Los primeros dos son candidatos a consolidación sólo después de comprobar la función
real y su ejecución. Las dos últimas rutas llaman a `functions/v1/sync-catastro` por
proyecto. El alcance legacy es un subconjunto del canónico en el diseño, **no evidencia
por sí solo que ambas corridas hayan completado efectivamente**. No existe todavía una
migración versionada de los cron legacy ni del SQL de `refresh_all_projects_catastro`;
la ausencia en Git no autoriza eliminarlos. No asumir equivalencia de los dos pares.

No consolidar aquí `cadastre_national_daily_sync` (cache nacional), watchdog, alertas,
`sync-bulletins-daily` (vigilancia SERNAGEOMIN) ni
`sync-boletin-minero-daily`/workflows del Boletín Oficial.

## Contrato compatible de observabilidad

El endpoint canónico conserva el secreto, la consulta paginada, la concurrencia de
cuatro, la deduplicación, el HTTP 200 y el campo `ok: true` de una corrida despachada,
aunque existan fallos parciales. Los errores de descubrimiento siguen siendo HTTP 500.
La lectura de la respuesta de cada Edge ahora se limita por el mismo timeout que
la solicitud (incluido el cuerpo). No hay retries adicionales.

Por compatibilidad, `failed` sigue contando fallos de transporte, pero se añaden:

- `verified` y `unverified`: número de proyectos con/sin confirmación estructurada
  de la Edge; el éxito exige `ok:true` y contadores enteros coherentes.
- `coverageComplete`: alcance no vacío y confirmación válida de **todos** los proyectos.
- `verifiedTotals`: sumas de `checked`, `changed`, `missing`, `alertsCreated` sólo
  de resultados verificados; jamás tratar como total completo si falta cobertura.
- `results`: añade `verified`, contadores o motivo de verificación al resultado de
  cada proyecto, sin cambiar los campos antiguos.

Este nuevo campo verifica la respuesta reportada, **no** acredita la vigencia jurídica,
la completitud del proveedor ni la persistencia real de historia/alertas. Un HTTP 200,
`cron.job_run_details.status=succeeded` o `coverageComplete=true` solos no autorizan
retirar un job. No almacenar credenciales, nombres, coordenadas ni resultados privados
en Git; conservar evidencia operacional en el ámbito autorizado.

## Inventario de sólo lectura (operador, desde SQL editor)

Las consultas son SELECT agregados; no devuelven el texto de los comandos cron que
puede contener credenciales ni los identificadores de proyectos.

```sql
SELECT jobname, schedule, active,
  regexp_replace(lower(command), '[[:space:];]+', '', 'g')
    = 'selectpublic.refresh_all_projects_catastro()' AS exact_refresh_no_args
FROM cron.job
WHERE jobname IN (
  'refresh-catastro-daily', 'refresh-catastro-weekly',
  'sync-all-projects-daily', 'sync-catastro-daily'
)
ORDER BY jobname;

SELECT count(*) AS concessions,
       count(DISTINCT project_id) AS canonical_projects,
       count(DISTINCT project_id) FILTER
         (WHERE external_id IS NOT NULL) AS legacy_projects,
       count(*) FILTER
         (WHERE project_id IS NOT NULL AND external_id IS NULL) AS without_external_id
FROM public.mining_concessions;
```

Si faltan filas, el usuario de BD no ve comandos o la primera verificación cambia,
detener la propuesta: inventario incompleto no es equivalencia.

## Gate antes de cualquier retiro (fase 2 separada)

1. Con datos sintéticos y fuente controlada, ejecutar
   `npm run test -- src/lib/server/cadastreDispatch.test.ts`. Comparar con la URL
   autenticada en staging, nunca generar carga de prueba en producción.
2. Confirmar alcance completo incluyendo concesiones sin ID externo; testar resultados
   vacíos, fallos parciales, timeout, cuerpos inconsistentes y permisos/secretos actuales.
3. En staging ejecutar dos veces la misma fuente estable; verificar historial, estados,
   fechas y exactamente las alertas esperadas (sin duplicados ni pérdida). Revisar
   también errores de escritura que la Edge pueda no reportar y fallos reales de fuente.
   Las pruebas del dispatcher de fase 1 no prueban esto.
4. Durante al menos siete días de corridas normales, incluyendo lunes, comprobar
   horas, éxito HTTP y `coverageComplete`, reconciliar todos los proyectos, registros
   persistidos y alertas con la corrida antigua. Si la plataforma no retiene el resultado
   HTTP, instrumentar evidencia de duración y contadores antes de proponer supresión.
5. Sólo con aprobación separada: preparar migración incremental del job redundante
   identificado, reversible y sin modificar el resto de la agenda. Mantener configuración
   anterior y prueba de rollback con horario, identidad de función y alertas invariantes.
   No registrar ni versionar textos de comandos que incluyan secretos.
6. Medir carga, memoria y tarifa por instancia. Retirar corridas redundantes reduce
   trabajo, no garantiza por sí solo una reducción de créditos de servidor. Proponer un
   downsizing separado únicamente si la telemetría lo permite.

La fase 1 no programa, pausa ni desprograma cron y no ejecuta migraciones.
