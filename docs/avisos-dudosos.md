# Veta Catastro · Avisos del Boletín pendientes de revisión

El [archivo histórico](boletin-motor.md) decide el estado de cada CVE. La alerta territorial sirve para revisar documentos. Un aviso ausente del mapa puede seguir en la cola de pendientes. Ninguno de estos controles acredita la disponibilidad del terreno o la vigencia de un derecho.

## Reconstrucción sin conexión

Con Python 3.12 y una copia de Git limpia con todo el historial de la rama `data/boletin-cl`, ejecutar desde la raíz del código. La carpeta de salida debe ser nueva y estar fuera del archivo.

```sh
python -B scripts/avisos_cobertura.py ../archivo ../corte
python -B scripts/avisos_lote.py ../archivo --inventario config/boletin-seed/catalogo-2026-12-23.csv
python -B scripts/avisos_dudosos.py ../archivo ../recientes-dudosos.json --comunas
```

- El primer comando coteja por fecha, edición y huella. Genera el histórico y una fila por pendiente en `pendientes-territorio.jsonl`. Este detalle y la base SQLite son para revisión privada. El archivo público `cobertura.json` solo contiene agregados, fechas y límites.
- El segundo comando cuenta las ediciones adicionales por separado. El tercero es una vista de la ventana reciente de 90 días. Nunca se debe usar su total como cobertura histórica.
- En el [corte de datos del 29 de diciembre de 2026](https://github.com/alvarocumora/prospecto-palmeritas/tree/bac6335b679f73e24bece2a8cfba1780dbe04679) hay 34.580 avisos en 452 ediciones. Se cotejaron 450 de las 1.907 inventariadas al 23 de diciembre y dos son posteriores. Quedan 1.457 ediciones por incorporar. Falta además el inventario del 1 de enero al 2 de julio de 2017. La última fecha publicada en esta copia es el 28 de diciembre.
- De los 30.902 avisos pendientes, 29.501 carecen de lectura registrada, 810 tienen datum sin resolver y 591 siguen sin ubicar tras la lectura. Las 3.678 geometrías restantes son referenciales. La incorporación de índices por sí sola no resuelve los PDF.
- El juzgado puede ampliar el ámbito del índice y sirve para ordenar la revisión. Cada CVE puede estar en varias comunas. Sumar una sola vez los casos de `sin_territorio` a cualquier consulta local. No sumar comunas para estimar el total nacional. Si una comuna no aparece, mantener la advertencia.
- Las hipótesis de posición no acreditan el datum. Respetar el huso expreso y revisar la etapa del expediente y el [artículo 16 del Reglamento del Código de Minería](https://www.bcn.cl/leychile/navegar?idNorma=7227). Una lectura fallida no prueba una omisión. Los casos australes que pueden requerir SAD69 quedan sin dibujo hasta verificar la transformación.

## Operación

El flujo `avisos-dudosos.yml` comprueba los casos de regresión, reconstruye el corte y publica el agregado en la rama de datos tras integrar cambios y cuatro veces al día. No descarga PDF ni llama a un proveedor de IA. Respeta el bloqueo global `BOM_GIT_ENABLED=false` y permite detener solo este agregado mediante `BOM_COBERTURA_ENABLED=false`. La lista detallada de la ventana reciente en `dudosos.json` sigue desactivada salvo que se configure `AVISOS_DUDOSOS_ENABLED=true`. El envío a Git se hace sin forzar. Una corrida fallida exige revisar la fecha de la última copia.

El portal consulta el resumen nacional y filtra las comunas localmente. El cruce con una concesión conocida conserva prioridad. En ausencia de coincidencias se mantiene el estado sin confirmar. El Boletín no incluye presentaciones aún sin publicar. Los pedimentos, manifestaciones y solicitudes de mensura archivados no cubren todas las actuaciones posteriores.

## Lectura de documentos autorizados

```sh
python -B scripts/avisos_lote.py ../archivo ../originales ../lecturas --desde 2017-07 --hasta 2017-12
python -B scripts/avisos_ia.py ../originales
```

Cada original debe llamarse como su CVE. El lector usa pypdf y guarda las huellas por archivo, la versión del lector y el registro anterior cuando hay cambios. La carpeta de lecturas es privada. Las páginas ilegibles, contradicciones, archivos retirados y resultados parciales necesitan revisión. El proceso de propuestas no escribe geometrías públicas.

La segunda orden solo estima. El envío de texto requiere la opción explícita de envío, presupuesto positivo y reserva suficiente. Verificar las tarifas y los límites del proveedor antes de usarlo. La reserva local no garantiza el cargo final. Un escaneo completo nunca se adjunta. Ante páginas incompletas o CVE discordantes, revisar localmente. Dos propuestas de escaneo requieren también una transcripción independiente cotejada con el CVE. Revisar siempre las fuentes y la confidencialidad de los fragmentos.

La automatización de documentos originales depende del canal de acceso acordado con el [Diario Oficial](https://www.diariooficial.interior.gob.cl/condiciones/). El flujo de recuperación histórica trabaja con índices.

## Pruebas

```sh
python -B -m unittest discover -s tests/boletin -p 'test_avisos*.py'
python -B -m unittest discover -s scripts/motor_boletin
```

Las pruebas incluyen los 13 riesgos de la auditoría y un control válido. Los casos son sintéticos. Para medir precisión con originales, contrastar también avisos ya ubicados, cubrir distintos años y zonas y registrar las diferencias con las fuentes oficiales. Un contraste con MINFO requiere acceso autorizado.
