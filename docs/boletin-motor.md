# Veta Catastro · Motor histórico del Boletín

## Qué cubre este corte

La fuente es el [Boletín Oficial de Minería del Diario Oficial de Chile](https://www.boletinoficialdemineria.cl/), a través del [archivo compartido con GeoCapitals](https://github.com/alvarocumora/prospecto-palmeritas/tree/7d7bb9a39f8e6b95f065ae3d8132c23dd2ec8ba6). La copia local del 28 de diciembre de 2026 reúne **33.315 avisos de 421 ediciones**. De ellas, 419 coinciden con las 1.907 ediciones del inventario cerrado el 23 de diciembre. Las ediciones del 24 y del 28 suman 93 avisos adicionales. No se incluyen en el 22,0 % de cobertura. Este porcentaje mide ediciones del inventario y no mide derechos mineros, calidad de ubicación ni fracción de avisos nacionales.

| Año | Ediciones cotejadas | Inventariadas | Faltan | Avisos en la copia |
|---|---:|---:|---:|---:|
| 2017 desde julio | 1 | 97 | 96 | 360 |
| 2018 | 0 | 199 | 199 | 0 |
| 2019 | 0 | 200 | 200 | 0 |
| 2020 | 0 | 203 | 203 | 0 |
| 2021 | 0 | 205 | 205 | 0 |
| 2022 | 49 | 202 | 153 | 4.861 |
| 2023 | 33 | 200 | 167 | 4.363 |
| 2024 | 0 | 197 | 197 | 0 |
| 2025 | 135 | 203 | 68 | 7.365 |
| 2026 con dos ediciones adicionales | 201 | 201 | 0 | 16.366 |

El [cambio de editor](https://www.boletinoficialdemineria.cl/informacion.php) se produjo el 3 de julio de 2017. Debe inventariarse por separado el tramo del 1 de enero al 2 de julio de 2017. Hay que actualizar el inventario nacional después del 23 de diciembre. Un día que no aparece en el calendario no se ha comprobado como día sin publicación.

| Tipo | Referencial | Datum pendiente | Otras revisiones sin ubicación | Sin lectura registrada | Total |
|---|---:|---:|---:|---:|---:|
| Pedimento | 1.941 | 390 | 194 | 17.269 | 19.794 |
| Manifestación | 1.117 | 229 | 282 | 7.287 | 8.915 |
| Solicitud de mensura | 620 | 191 | 115 | 3.680 | 4.606 |
| **Total** | **3.678** | **810** | **591** | **28.236** | **33.315** |

Las 3.678 referencias incluyen 160 que salieron del índice móvil de 90 días. Se recuperaron desde las revisiones de Git y se verificaron contra la identidad del documento y los controles de geometría existentes. No se releyeron los originales ni se certificaron firmas. Hay 29.637 avisos sin geometría de referencia. El índice solo cubre los tres tipos de la tabla y no incluye todos los actos posteriores que podrían cambiar la situación jurídica.

**Regla de producto.** Mantener «Cobertura incompleta» en las búsquedas territoriales. Un aviso no acredita un derecho vigente y una búsqueda vacía no demuestra terreno libre. Conservar los cruces conocidos, avisar sobre solicitudes pendientes de publicación y contrastar expediente, inscripciones y catastro vigente de Sernageomin. El índice no identifica la comuna de forma fiable. La consulta por provincia incluye los avisos con provincia desconocida. No se imputan centroides ni se inventa un datum.

## Contenido del paquete de datos

- `historico.sqlite` contiene los avisos, el número de edición, su fecha de publicación, el CVE, el enlace al original y el estado. La vista `pendientes` conserva todo lo que falta ubicar. La tabla `origen` identifica revisión e inventario. `cobertura` y `limites` muestran el alcance real.
- `resumen.json`, `cobertura_mensual.csv` y `limites_inventario.csv` separan el inventario cotejado de las fechas sin verificar.
- `ediciones_pendientes.csv` identifica las 1.488 faltantes. `plan_teorico.csv` simula su reparto en 49 lotes sin errores. El calendario simulado parte del 29 de diciembre de 2026 a las 04:31 UTC. No programa ejecuciones ni garantiza fechas.
- `revision.csv` y `por_territorio.csv` permiten repartir las revisiones. Los originales, el texto completo y los datos de los usuarios no forman parte del paquete.

## Flujo propuesto

**GitHub Actions** mantiene la captura diaria y el histórico de índices de la rama `data/boletin-cl`. El cambio local de `boletin-backfill.mjs` completa huecos de varios meses sin exceder las 31 ediciones ni los 90 días por lote. Respeta el mes manual, la rotación, el límite de reintentos y la ejecución en serie. Si falla un mes conserva los meses válidos. El plan se vuelve a calcular en cada ejecución. Antes de aplicar, comprobar que las cuatro ventanas diarias y el volumen efectivo respeten el acceso acordado con el proveedor.

El nuevo flujo `boletin-motor.yml` ejecuta pruebas con datos ficticios y coteja el archivo público en los PR internos. En la rama principal admite revisión manual o una auditoría diaria opcional con `BOM_AUDIT_ENABLED=true`. Solo usa permisos de lectura. Reconstruye el corte en espacio temporal y deja contadores en el resumen de Actions. No publica el archivo SQLite. El histórico duradero está en la rama de datos y sus revisiones. Conservar copias privadas independientes con sus huellas para recuperarse de una eventual pérdida de historial.

**Procesamiento privado.** El mismo constructor puede ejecutarse fuera de GitHub en Linux y guardar cortes inmutables para consulta. Descargar los índices una vez. Mantener un solo responsable de escritura, separar originales del directorio servido, guardar las propuestas de lectura para revisión y exponer a Veta únicamente consultas paginadas por territorio, tipo y fecha. Este paquete no despliega una API ni reemplaza el backend o la app. Antes de conectar producción se deben probar la lectura de cortes, la reversión al último verificado y las alertas sin envíos retroactivos.

**Acceso.** El flujo preexistente `boletin-respaldo.yml` contempla PDF si `BOM_GIT_UTM_ENABLED` no es `false`. No se cambió su configuración. La [reutilización del Diario Oficial](https://www.diariooficial.interior.gob.cl/condiciones/) exige respetar el contenido y sentido, mostrar la fuente y fechar la publicación. No resuelve expresamente la descarga automática masiva. Confirmar canal, frecuencia, licencias y límites con [el Diario Oficial](https://www.diariooficial.interior.gob.cl/contacto/) antes de ampliar esa descarga. El índice HTML consultado desde la máquina local respondió HTTP 403. Este corte se preparó con los datos ya archivados.

## Reproducción sin escritura remota

Usar el repositorio `alvarocumora/prospecto-palmeritas` con los cambios locales, Node 22.18 o posterior, Git y Python 3.12 en Linux. Para fijar este corte se usa la revisión indicada. Para otros cortes usar la rama completa y verificar su revisión. El manifiesto `scripts/motor_boletin/inventario.json` fija el nombre, la huella SHA-256, el total y el corte del inventario oficial. Para avanzar de corte hay que revisar el nuevo calendario y actualizar el manifiesto junto con las referencias al CSV en el flujo. Cada ventana de geometrías se contrasta por edición y CVE con los avisos archivados antes de recuperar una referencia que salió de la ventana móvil. El constructor requiere una carpeta de salida que todavía no exista, valida las huellas, rechaza CVE duplicados y conserva las copias anteriores.

```sh
git clone --single-branch --branch data/boletin-cl https://github.com/alvarocumora/prospecto-palmeritas.git ../datos-bom
git -C ../datos-bom checkout --detach 7d7bb9a39f8e6b95f065ae3d8132c23dd2ec8ba6
python3 -B scripts/motor_boletin/historico.py ../datos-bom ../corte
python3 -B scripts/motor_boletin/informe.py ../corte/historico.sqlite ../corte/explorador.html
node --experimental-strip-types scripts/motor_boletin/lotes.mjs config/boletin-seed/catalogo-2026-12-23.csv ../datos-bom/catalogo.json 2026-12-29T04:31:00Z > ../corte/plan_teorico.csv
```

## Pruebas y alcance

El cálculo de cobertura y el simulador utilizan índices. La lectura de originales, la identificación de posibles comunas y las propuestas de IA se revisan por separado en el [PR 431](https://github.com/alvarocumora/prospecto-palmeritas/pull/431). Este módulo no requiere esas funciones y no llama a la IA.

```sh
python3 -B -m unittest discover -s scripts/motor_boletin
node --experimental-strip-types --test tests/boletin/comprobar-*.mjs
```

Los ensayos incluyen un inventario recortado, encabezados perdidos, CVE sustituidos sin variar el total y geometrías retiradas antes de salir de la ventana. Los cruces con PostGIS requieren una base aislada de integración.
