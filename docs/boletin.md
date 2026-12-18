# Vigilancia del Boletín Oficial de Minería (B3)

> **La pieza más frágil.** Un boletín mal parseado puede inventar un solape que no
> existe, o callar uno real. Por eso el diseño es **conservador**: nada se
> auto-aprueba sin superar un umbral de confianza, y un registro sin coordenadas
> verificables **nunca** recibe una ubicación por defecto — va a revisión humana.

## Qué hace

1. **Extrae** el texto del PDF de la edición (con **OCR de respaldo** si es escaneo).
2. **Parsea** cada registro (pedimento / manifestación / mensura / sentencia),
   normaliza coordenadas **PSAD56 → WGS84** con el mismo juego que el catastro
   oficial (**EPSG:1204**, `-288,175,-376`, ver `docs/datums.md`).
3. Asigna **confianza** (0–1) por completitud y consistencia.
4. **Ingiere** de forma idempotente (hash por edición y por registro).
5. **Cruza** cada registro geolocalizado contra `catastro_concesiones` (+buffer):
   - punto dentro de un polígono vigente → alerta `dentro_de_concesion`;
   - punto dentro del buffer (por defecto 500 m) → alerta `proximidad`.
6. Los registros bajo el umbral quedan en la vista **`boletin_cola_revision`**.

## Modelo de confianza (pesos editables)

`packages/reglas/boletin_parser.py` · `PESOS` (suman 1,0):

| Factor                 | Peso | Señal                                            |
| ---------------------- | ---- | ------------------------------------------------ |
| `tipo_acto` reconocido | 0,20 | pedimento/manifestación/mensura/sentencia        |
| `rol` presente         | 0,15 | rol de la concesión                              |
| `coords_validas`       | 0,30 | Este/Norte en rango UTM plausible de Chile       |
| `huso` (18/19)         | 0,10 | huso declarado                                   |
| `comuna` presente      | 0,10 |                                                  |
| `titular` presente     | 0,15 | solicitante publicado (dato de registro público) |

- **Umbral de auto-aprobación:** `UMBRAL_AUTO = 0.75`. Bajo eso → cola de revisión.
- **Geolocalización:** solo si hay coords válidas **y** huso. Si no, `geom` queda
  `NULL` y se marca `no_geolocalizable`. **Nunca** una coordenada por defecto.
- **Rangos plausibles** (marcan `coordenada_fuera_de_rango` si se salen):
  Este 90.000–910.000 m; Norte 5.600.000–7.720.000 m.

## Vigía del Boletín (dic-2026) — índice + PDF a mano + cruce

Lo que ya corre en `.github/workflows/boletin-vigia.yml` (lunes a sábado 08:23 Chile,
o a mano con *Run workflow*, eligiendo rango y provincias):

1. **Índice** — `etl/boletin_indice.py` lee las ediciones de
   `https://www.boletinoficialdemineria.cl/?date=DD-MM-AAAA` (pedimentos, más las
   subsecciones 7100 manifestaciones y 7101 mensuras) y guarda en
   `docs/boletin/vigia/avisos.csv` los avisos de las provincias vigiladas
   (por defecto Choapa y Petorca): nombre, titular, región, provincia, CVE y link.
   `docs/boletin/vigia/ultimo.md` lista los nuevos.
2. **PDF a mano** — los PDF de los avisos viven en `diariooficial.interior.gob.cl`,
   cuyo `robots.txt` prohíbe `/publicaciones/` a programas. **El vigía no los baja.**
   Una persona abre los links de `ultimo.md`, guarda los PDF que importan y los sube
   a `docs/boletin/pdfs/` (sirven también impresiones de expedientes OJV).
3. **Cruce** — `etl/boletin_cruce.py` lee esos PDF con
   `packages/reglas/boletin_extracto.py` (formato real en prosa: punto medio o de
   interés, datum, huso, lados N-S/E-O, superficie y vértices), arma el rectángulo en
   WGS84 con el juego SNGM y lo cruza contra `docs/boletin/areas_vigiladas.geojson`:
   `traslape` (con ha), `colinda` y `proximidad` (500 m). Informe en
   `docs/boletin/cruce/cruce.md` y polígonos en `docs/boletin/cruce/avisos.geojson`.

**Áreas privadas.** Las piezas aún no presentadas no van al repo (es público). Para
vigilarlas, guardar su GeoJSON en base64 en el secreto `BOLETIN_AREAS_PRIVADAS`: el
job las cruza y deja el resultado solo como artefacto `boletin-cruce-privado`.

**Validación del lector de extractos.** Probado contra 54 expedientes OJV reales y
9 extractos de Valle Escondido (Los Vilos, nov-2026): 54/54 con punto, datum, huso
y lados; las geometrías WGS84 coinciden con los vértices del expediente.

**Lo que ningún método cubre.** Lo presentado en los últimos ~30 días aún no se
publica; el catastro público de SERNAGEOMIN (VIEW_*) tiene corte 16-07-2026.

## Gate declarado — NO se inventa (B3 original)

- **Endpoint del Boletín (URL, login, periodicidad): SIN VERIFICAR.** El módulo no
  descarga nada por su cuenta; `run()` recibe el texto ya obtenido. La descarga
  real es una sub-tarea a definir con el endpoint que confirme el equipo.
- **Formato exacto del boletín (etiquetas, separador de registros): SUPUESTO.** El
  parser asume un bloque por registro con líneas `CAMPO: valor` y separador
  `---`/`===`/`***`. Cuando se confirme el formato real de una edición, ajustar
  `SEP_REGISTRO` y los patrones de campos en el parser. Las fixtures de los tests
  (`tests/boletin/`) son **sintéticas**: casos de prueba, no datos reales.
- **OCR:** el respaldo usa `pdf2image` + `pytesseract` (+ binario `tesseract`).
  No son dependencias de la suite de CI; se instalan en el runner del job.

## Tablas (migración `20260725000000_b3_boletin.sql`)

- `boletin_ediciones` — una fila por publicación; `origen_hash` da idempotencia.
- `boletin_registros` — registros con `confianza`, `estado_revision`, `flags`,
  crudos PSAD56 + `geom` (Point 4326, o NULL).
- `boletin_alertas` — cruce espacial (`dentro_de_concesion` / `proximidad`),
  idempotente por `(registro_id, concesion_external_id)`.
- `boletin_cola_revision` — vista de los registros pendientes de revisión humana.
