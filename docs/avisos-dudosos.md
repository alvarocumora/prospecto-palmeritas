# Avisos del Boletín que el lector no pudo ubicar

El lector diario dibuja solo los avisos que entiende por completo. Antes de este cambio, los demás no aparecían en
ninguna parte: un lugar con avisos sin ubicar se veía igual que uno sin avisos.

Nada de lo que sigue descarga documentos. Trabaja con lo ya guardado en `data/boletin-cl` o con PDF que estén en una
carpeta del computador.

## Medición

Copia de `data/boletin-cl` del 28-12-2026, 16:35 UTC: 90 días, 49 ediciones, todos los avisos leídos.

| Tipo          | Avisos    | Ubicados  | No dicen el datum | No entendidos |
| ------------- | --------- | --------- | ----------------- | ------------- |
| Pedimento     | 2.323     | 1.855     | 284               | 184           |
| Manifestación | 1.574     | 1.078     | 228               | 268           |
| Mensura       | 872       | 585       | 178               | 109           |
| **Total**     | **4.769** | **3.518** | **690**           | **561**       |

El motivo fino de cada rechazo no se guarda. Los registros de ejecución muestran los más repetidos: terreno sin
rectángulo en torno al punto, acto o punto medio ambiguo, superficie que no coincide y linderos que no son correlativos.

|                                              | Antes | Después |
| -------------------------------------------- | ----- | ------- |
| Avisos sin ubicar que se informan            | 0     | 1.251   |
| De ellos, con las comunas donde pueden estar | 0     | 1.250   |
| De ellos, con sus posiciones posibles        | 0     | 690     |

El aviso restante solo trae la región, y vale para todas sus comunas.

## Lista por comuna: `scripts/avisos_dudosos.py`

```sh
python3 scripts/avisos_dudosos.py COPIA_DE_LA_RAMA dudosos.json --comunas
```

- La comuna sale del juzgado de la causa (`config/avisos-lugares.json`). Sin juzgado, vale toda la provincia; sin
  provincia, toda la región. Ante la duda se nombran más comunas, no menos.
- Un aviso sin datum lleva el mismo terreno en PSAD56 y en WGS84. El huso se deduce de la región que nombra el índice;
  si calzan los dos, van los dos. Contrastado con los 3.518 avisos ubicados: el huso que declara el aviso estuvo siempre
  entre los deducidos, y fue el único en 3.424.
- No escribe nombres, titulares ni texto de los avisos.
- `.github/workflows/avisos-dudosos.yml` publica la lista en `data/boletin-cl`. Nace apagado: se enciende con la variable
  `AVISOS_DUDOSOS_ENABLED=true`.

## Historia desde 2017: `scripts/avisos_lote.py`

Lee por meses una carpeta de PDF llamados como su CVE, con los mismos lectores y exigencias del día a día. Se puede
interrumpir y retomar: lo que no tiene PDF queda como «sin leer».

```sh
python3 scripts/avisos_lote.py COPIA_DE_LA_RAMA CARPETA_CON_PDF SALIDA --desde 2017-07 --hasta 2017-12
```

No incluye descarga. El [`robots.txt` del Diario Oficial](https://www.diariooficial.interior.gob.cl/robots.txt), leído el
28-12-2026, excluye las publicaciones de la sección del Boletín de Minería, así que los archivos deben llegar por
autorización o entrega del propio Diario Oficial.

## Segunda lectura con IA: `scripts/avisos_ia.py`

La IA copia las medidas y el programa decide. Una lectura se acepta solo si:

1. las hectáreas calzan con los lados o con el perímetro;
2. cada cifra está escrita en el aviso y en la cita que entrega la IA;
3. el aviso nombra datum y huso sin contradicción (la IA nunca los elige);
4. el lugar cae en la región del aviso.

Un documento escaneado no tiene texto para comprobar: exige dos lecturas independientes iguales.

### Muestra

| Muestra                                            | Bien leídos | Bien descartados | No leídos | Mal ubicados |
| -------------------------------------------------- | ----------- | ---------------- | --------- | ------------ |
| 20 textos con redacción del Boletín, lector actual | 3 de 11     | 8 de 9           | 8         | 1            |
| 20 textos, IA con comprobación                     | 9 de 11     | 9 de 9           | 2         | 0            |
| 14 inscripciones escaneadas, IA con comprobación   | 14 de 14    | -                | 0         | 0            |

- Los 20 textos usan frases del Boletín con cifras inventadas, elegidas por difíciles. No representan la proporción real.
- «Bien leído» incluye dos avisos sin datum, con sus medidas correctas y sin ubicarlos.
- Los dos no leídos por la IA: lados en kilómetros, y un perímetro que el recorte cortaba al final (el lector actual sí lo lee). Ambos corregidos después; el
  primero ya pasa y el segundo no se volvió a leer con IA.
- La muestra se leyó sin usar la API de pago.
- **Falta probar con los 561 avisos reales no entendidos**: su texto no se guarda.

### Costo

`python3 scripts/avisos_ia.py CARPETA` estima el costo sin enviar nada. Para gastar hay que pedirlo con `--enviar` y un
`--tope-usd`. Estimación para 561 avisos, por lotes, con tokens supuestos (se miden con una primera tanda chica):

| Modelo            | Todos con texto | Todos escaneados |
| ----------------- | --------------- | ---------------- |
| claude-opus-5-6   | US$ 7,97        | US$ 30,29        |
| claude-sonnet-5-6 | US$ 3,98        | US$ 15,15        |
| claude-haiku-5-5  | US$ 0,20        | US$ 0,76         |

Al proveedor van solo los tramos con medidas, sin RUT ni correos. Un nombre escrito al lado de una medida puede ir
incluido. Los escaneados van completos.

## Dos fallas del lector actual, sin corregir aquí

- «Datum WGS84 (SIRGAS-Chile)» se rechaza como referencia contradictoria. Pasa en `boletin_consenso.referencias`.
- «El terreno se ubica a 500 metros al Norte del punto de interés» se lee como centrado en el punto. Pasa en
  `boletin_consenso.leer`; la segunda lectura ya lo descarta.

Van aparte porque un cambio en esos archivos hace que las pruebas automáticas descarguen PDF.
