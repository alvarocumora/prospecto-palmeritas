import unittest
from pathlib import Path
from runpy import run_path

review = run_path(str(Path(__file__).resolve().parents[2] / "scripts" / "review_bom_pdf.py"))["review"]

SAMPLE = """CVE 2918261 PEDIMENTO Punto medio U.T.M. Norte: 7.017.500 metros y
Este: 507.500 metros. Rectángulo de Norte a Sur medirán 3.000 metros,
de Este a Oeste medirán 1.000 metros. Total 300 hectáreas."""
FULL = SAMPLE + " Datum PSAD56 Huso 19 Sur"


class ReviewTests(unittest.TestCase):
    def test_sides_before_cardinal_directions(self):
        text = ("CVE 2920948 PEDIMENTO. U.T.M. Datum Sudamericano La Canoa de 1956, zona 19. "
                "Punto medio Norte: 6.669.200,00 metros Este: 373.600,00 metros. 300 hectáreas. "
                "Rectángulo de 3.000 metros en el sentido Norte-Sur UTM, "
                "por 1.000 metros en el sentido Este-Oeste UTM.")
        row = review(text, "2920948")
        self.assertEqual((row["width_m"], row["height_m"], row["datum"]), (1000, 3000, "PSAD56"))
        for extra in (" Huso 19/18", " Norte a Sur de 3.000 metros", " Datum desconocido",
                      " Huso 19° Norte", " Hemisferio Norte", " Punto de interés"):
            self.assertIsNone(review(text + extra, "2920948")["ring_utm_m"])
        with self.assertRaises(ValueError):
            review(text + " CVE 2920948-2", "2920948")

    def test_right_angled_parallelogram_and_same_reference(self):
        text = FULL.replace("Rectángulo", "Paralelogramo de ángulos rectos")
        row = review(text, "2918261")
        self.assertEqual((row["width_m"], row["height_m"], row["zone"]), (1000, 3000, 19))
        self.assertIsNotNone(row["ring_utm_m"])
        same = " Vértices en el mismo datum y huso"
        self.assertIsNotNone(review(text + same + ".", "2918261")["ring_utm_m"])
        for extra in (" 18", " 18 Sur", ": 18", " N° 18", " (18)", " Norte"):
            with self.subTest(extra=extra):
                self.assertIsNone(review(text + same + extra, "2918261")["ring_utm_m"])

    def test_missing_crs(self):
        row = review(SAMPLE, "2918261")
        self.assertEqual(row["north_m"], 7017500)
        self.assertIsNone(row["ring_utm_m"])

    def test_reason_tracks_the_failed_check_without_guessing_a_crs(self):
        for extra, reason in [
            ("", "Sin datum ni huso reconocibles"),
            (" Huso 19", "Sin datum reconocible"),
            (" PSAD56", "Sin huso reconocible"),
            (" Huso 19 PSAD56 WGS84", "Referencias UTM contradictorias"),
            (" Huso 19 Huso 18 WGS84", "Referencias UTM contradictorias"),
            (" Huso 19 PSAD56 Datum desconocido", "Datum no reconocido o incompatible"),
            (" Huso 19/18 PSAD56", "Huso UTM no admitido o ambiguo"),
            (" Huso 17 WGS84", "Huso UTM no admitido o ambiguo"),
        ]:
            with self.subTest(extra=extra):
                row = review(SAMPLE + extra, "2918261")
                self.assertEqual(row["reason"], reason)
                self.assertEqual(row["area_ha"], 300)
                self.assertEqual(row["status"], "revisar")
                self.assertIsNone(row["ring_utm_m"])
                self.assertNotIn("datum", row)
                self.assertNotIn("zone", row)

    def test_missing_axes_do_not_imply_missing_reference(self):
        for text, reason in [
            (SAMPLE.replace("7.017.500", "7.017.500,25"), "Verificar coordenada norte"),
            (FULL.replace("507.500", "507,50"), "Verificar coordenada este"),
            (SAMPLE.replace("metros", "unidades"), "Verificar ambas coordenadas del punto medio"),
        ]:
            row = review(text, "2918261")
            self.assertEqual(row["reason"], reason)
            self.assertNotIn("area_ha", row)
            self.assertIsNone(row["ring_utm_m"])

    def test_ring(self):
        ring = review(FULL, "2918261")["ring_utm_m"]
        self.assertEqual(ring[0], [507000, 7016000])
        self.assertEqual(ring[2], [508000, 7019000])
        self.assertEqual(ring[0], ring[-1])

    def test_read_paired_utm_for_review_only(self):
        text = ("CVE 2918261 PEDIMENTO Rectángulo de 1.000 metros de orientación Norte-Sur UTM por "
                "3.000 metros en orientación Este-Oeste UTM. Superficie de 300 hectáreas. "
                "Coordenadas UTM del Punto Medio son las siguientes: Norte 7.640.500,00 metros y "
                "Este 391.500,00. POR LO TANTO")
        for extra in ("", " PSAD56 Huso 19 Sur"):
            row = review(text + extra, "2918261")
            self.assertEqual((row["north_m"], row["east_m"], row["width_m"], row["height_m"], row["area_ha"]),
                             (7640500, 391500, 3000, 1000, 300))
            self.assertTrue(row["east_unit_unconfirmed"])
            self.assertEqual(row["status"], "revisar")
            self.assertIsNone(row["ring_utm_m"])
        for other in [
            text.replace("391.500,00", "391.500,12"),
            text.replace("391.500,00", "391.500,00 pies"),
            text.replace("391.500,00", "391.500,00.5"),
            text.replace("metros y Este", "y Este"),
            text.replace("300 hectáreas", "301 hectáreas"),
            text + " Este 398.500,00.",
            text + " Norte: 7.620.500 metros.",
        ]:
            with self.subTest(other=other):
                row = review(other, "2918261")
                self.assertNotIn("area_ha", row)
                self.assertIsNone(row["ring_utm_m"])

    def test_ambiguous(self):
        for sample in [FULL + " WGS84", FULL + " Huso 18", FULL + " Norte: 1234567 metros",
                       FULL.replace("300 hect", "200 hect"), FULL.replace("507.500", "507,500")]:
            self.assertIsNone(review(sample, "2918261")["ring_utm_m"])

    def test_wrong_document(self):
        with self.assertRaises(ValueError):
            review(SAMPLE, "2918260")

    def test_publication_coordinate_limits(self):
        for field, lo, hi in [("7.017.500", 3_000_000, 8_100_000), ("507.500", 90_000, 910_000)]:
            for value in (lo - 1, lo, hi, hi + 1, 9_000_000):
                with self.subTest(field=field, value=value):
                    row = review(FULL.replace(field, str(value)), "2918261")
                    self.assertEqual(row["ring_utm_m"] is not None, lo <= value <= hi)

    def test_publication_dimension_limits(self):
        # All areas agree with the dimensions, including those too large to publish.
        for h, w, allowed in [
            (50_000, 1_000, True),
            (1_000, 50_000, True),
            (50_100, 100, False),
            (100, 50_100, False),
            (10_000, 5_001, False),
        ]:
            with self.subTest(height=h, width=w):
                sample = FULL.replace("3.000 metros,", f"{h} metros,").replace(
                    "1.000 metros.", f"{w} metros."
                ).replace("300 hectáreas", f"{h * w // 10_000} hectáreas")
                self.assertEqual(review(sample, "2918261")["ring_utm_m"] is not None, allowed)

    def test_delta_style(self):
        row = review(DELTA, "2918500")
        self.assertEqual(row["status"], "candidato_para_revision")
        self.assertEqual((row["datum"], row["zone"], row["area_ha"]), ("PSAD56", 19, 300))
        self.assertEqual((row["east_m"], row["north_m"]), (339500, 6446000))
        self.assertEqual(row["ring_utm_m"][0], [338000, 6445500])
        self.assertEqual(row["ring_utm_m"][2], [341000, 6446500])

    def test_delta_requires_full_datum_and_unambiguous_geometry(self):
        for text in [
            DELTA.replace("La Canoa 1956", "1956"),
            DELTA.replace("1956", "1969"),
            DELTA + " WGS84",
            DELTA + " Huso 18",
            DELTA.replace("Huso 19", "Huso 19 Norte"),
            DELTA.replace("339.500,00", "339.500,25"),
            DELTA.replace("300 hectáreas", "305 hectáreas"),
        ]:
            with self.subTest(text=text):
                self.assertIsNone(review(text, "2918500")["ring_utm_m"])

    def test_ciclon_style(self):
        # Caso de regresión del CVE 2867032. Texto sintético con sus medidas.
        row = review(CICLON, "2867032")
        self.assertEqual(row["status"], "candidato_para_revision")
        self.assertEqual((row["datum"], row["zone"], row["area_ha"]), ("PSAD56", 19, 300))
        self.assertEqual(row["ring_utm_m"], [
            [467000, 7150000], [470000, 7150000], [470000, 7151000],
            [467000, 7151000], [467000, 7150000],
        ])

    def test_reject_conflicting_or_ambiguous_evidence(self):
        for text in [
            CICLON + " 468.501 metros Este",
            CICLON + " Punto medio",
            CICLON + " WGS84",
            CICLON + " Huso 18",
            CICLON.replace("Huso 19", "Huso 19N"),
            CICLON.replace("500,00", "500,25"),
            CICLON.replace("468.500", "46.8500"),
            CICLON.replace("300", "310"),
            CICLON.replace("468.500", "-468.500"),
        ]:
            with self.subTest(text=text):
                self.assertIsNone(review(text, "2867032")["ring_utm_m"])


CICLON = """CVE 2867032 PEDIMENTO 300 hectáreas. Punto medio en coordenadas
U.T.M. 7.150.500,00 metros Norte y 468.500,00 metros Este
Datum Sudamericano la Canoa 1956, Huso 19. Rectángulo centrado en el
punto medio ya indicado. Norte-Sur U.T.M. medirán 1.000 metros.
Este-Oeste U.T.M. medirán 3.000 metros."""

# Medidas y formato de DELTA 3, con texto sintético y sin datos de titulares.
DELTA = """CVE 2918500 PEDIMENTO. Punto medio en coordenadas U.T.M.
Norte: 6.446.000,00 metros y Este: 339.500,00 metros.
Datum Provisorio Sudamericano La Canoa 1956; Huso 19.
Rectángulo: Norte-Sur U.T.M medirán 1.000 metros y Este-Oeste U.T.M.
medirán 3.000 metros. Superficie 300 hectáreas."""


# Synthetic fragments with the order and units of the 22 December issue.
SOLAR = """CVE 2920976 Pedimento, superficie de 100 hectáreas. UTM punto medio
Norte 6.898.000 metros y Este 303.000 metros. Datum Sudamericano La Canoa de 1956,
huso 19. Superficie de 100 hectáreas. Cuadrado. Lados Norte Sur miden 1.000 metros
y los lados Este Oeste miden 1.000 metros."""
GANESHA = """CVE 2920863 Pedimento de 300 hectáreas, punto medio UTM
Norte: 7.010.500,00 mts. y Este: 496.800,00 mts. Datum Provisorio Sudamericano
La Canoa de 1956, Huso 19. Rectángulo con centro en el punto medio ya indicado.
Norte-Sur medirán 1000 y de Este-Oeste medirán 3000 mts."""
BELLOTO = """CVE 2920558 Pedimento. Superficie total de 100 hectáreas.
Punto medio UTM datum WGS1984, huso 19H: Norte: 6.355.312,00 metros.
Este: 301.112,00 metros. Cuadrado centrado en el punto medio señalado.
1.000 metros en orientación UTM Norte-Sur y 1.000 metros en orientación UTM Este-Oeste.
Superficie total de 100 hectáreas. Solicitud de 100 hectáreas."""


class FormatosTests(unittest.TestCase):
    def test_cuadrados_y_rectangulos_con_medidas_repetidas(self):
        casos = [
            (SOLAR, (303000, 6898000, 1000, 1000, 100)),
            (SOLAR.replace("100 hectáreas", "300 hectáreas").replace("Cuadrado", "Rectángulo")
             .replace("Sur miden 1.000", "Sur miden 3.000"), (303000, 6898000, 1000, 3000, 300)),
            (SOLAR.replace("Sur miden 1.000", "Sur miden 2.000").replace("Cuadrado", "Rectángulo")
             .replace("100 hectáreas", "200 hectáreas"), (303000, 6898000, 1000, 2000, 200)),
            (GANESHA, (496800, 7010500, 3000, 1000, 300)),
            (BELLOTO, (301112, 6355312, 1000, 1000, 100)),
        ]
        for text, expected in casos:
            with self.subTest(expected=expected):
                row = review(text, text.split()[1])
                self.assertEqual(row["status"], "candidato_para_revision")
                self.assertEqual(row["zone"], 19)
                self.assertEqual(row["datum"], "WGS84" if text == BELLOTO else "PSAD56")
                self.assertEqual(tuple(row[k] for k in ("east_m", "north_m", "width_m", "height_m", "area_ha")), expected)

    def test_both_orientations_and_lengths_in_words(self):
        text = ("CVE 2921017 Pedimento. Punto medio UTM Norte 6.447.326,00.- MTS. Y Este 331.597,00.- MTS. "
                "Rectángulo. Los lados medirán mil metros de largo en el sentido Este - Oeste UTM. "
                "Norte-Sur UTM medirán dos mil metros de ancho. 200 hectáreas. PSAD56 Huso 19.")
        row = review(text, "2921017")
        self.assertEqual((row["width_m"], row["height_m"], row["north_m"], row["east_m"]),
                         (1000, 2000, 6447326, 331597))
        otro = ("CVE 2920711 Pedimento U.T.M. Punto medio Datum Provisorio La Canoa de 1956, Zona 19. "
                "Norte: 6.973.800,00 metros y Este: 415.420,00 metros. "
                "Rectángulo. Norte – Sur miden 2000 metros y 1000 metros los lados orientados de Este a Oeste. "
                "Superficie 200 hectáreas.")
        row = review(otro, "2920711")
        self.assertEqual((row["width_m"], row["height_m"], row["datum"]), (1000, 2000, "PSAD56"))

    def test_incomplete_reference_or_conflicting_numbers_cannot_create_a_rectangle(self):
        for text in [
            SOLAR.replace("100 hectáreas", "200 hectáreas", 1),
            SOLAR.replace("100 hectáreas", "100,01 hectáreas", 1),
            SOLAR.replace("Sur miden 1.000", "Sur miden 2.000").replace("100 hectáreas", "200 hectáreas"),
            SOLAR.replace("303.000", "303.000,50"),
            SOLAR.replace("Huso 19", "Huso 19/18").replace("huso 19", "huso 19 / 18"),
            SOLAR.replace("huso 19", "huso 19 (Norte)"),
            SOLAR.replace("huso 19", "huso 19H"),
            SOLAR.replace("La Canoa de 1956", "desconocido"),
            SOLAR + " Este: 302.000 mts.",
            GANESHA.replace("3000 mts.", "3000"),
            GANESHA.replace("huso 19", "").replace("Huso 19", ""),
            GANESHA + " Norte-Sur de 2000 mts.",
            GANESHA + " Otra superficie de 500 ha.",
            GANESHA + " Norte: 7.010.501 mts.",
            BELLOTO.replace("6.355.312", "7.355.312"),
            BELLOTO.replace("WGS1984", "PSAD56"),
            BELLOTO.replace("19H", "19N"),
            CICLON.replace("468.500", "1 468.500"),
        ]:
            with self.subTest(text=text):
                self.assertIsNone(review(text, text.split()[1])["ring_utm_m"])

    def test_medidas_escritas_y_eje_posterior_sin_inferencias(self):
        # Fragmentos sintéticos: no se presume contenido de la edición 44631.
        base = ("CVE 2921999 Pedimento. Punto medio UTM Norte: 6.447.000 metros "
                "Este: 331.500 metros. Rectángulo. PSAD56 Huso 19 Sur. "
                "Superficie de 200 hectáreas. ")
        muestra = (base + "Norte-Sur UTM de dos mil metros. "
                   "1.000 metros los lados orientados de Este a Oeste.")
        row = review(muestra, "2921999")
        self.assertEqual((row["height_m"], row["width_m"], row["area_ha"]), (2000, 1000, 200))
        self.assertEqual(row["status"], "candidato_para_revision")
        for variant in ("lados orientados de", "los lados orientados", "lados de"):
            with self.subTest(variant=variant):
                self.assertEqual(review(muestra.replace("los lados orientados de", variant),
                                        "2921999")["ring_utm_m"], row["ring_utm_m"])
        for irregular in [
            muestra.replace("1.000 metros", "1.000"),
            muestra.replace("1.000 metros", "tres mil metros"),
            muestra.replace("dos mil metros", "tres mil metros"),
            muestra.replace("dos mil metros", "veintidós mil metros"),
            muestra.replace("dos mil metros", "dos mil"),
            muestra + " 1.000 metros lados de Este a Oeste.",
            muestra.replace("200 hectáreas", "201 hectáreas"),
            muestra + " 3.000 metros los lados orientados de Este a Oeste.",
            muestra.replace("PSAD56 Huso 19 Sur", "PSAD56"),
            muestra.replace("PSAD56", "WGS84 PSAD56"),
        ]:
            with self.subTest(irregular=irregular):
                self.assertIsNone(review(irregular, "2921999")["ring_utm_m"])



    def test_referencia_explicita_al_centro_sin_crear_otro_punto(self):
        # Fragmentos sintéticos; no son transcripciones de 44631.
        esperado = review(FULL, "2918261")["ring_utm_m"]
        for referencia in (
            "Rectángulo centrado en el punto medio antes indicado.",
            "Rectángulo con centro en el punto medio anteriormente señalado.",
            "Figura centrada en el punto medio ya señalado.",
        ):
            with self.subTest(referencia=referencia):
                # "Rectángulo" repeats the same shape, not a new shape.
                self.assertEqual(review(FULL + ". " + referencia, "2918261")["ring_utm_m"],
                                 esperado)
        for referencia in (
            "Punto medio antes indicado.",
            "Rectángulo centrado en el punto medio anteriormente indicado: Norte 7000000 metros.",
            "Rectángulo centrado en el punto medio antes señalado. Punto medio.",
            "Rectángulo centrado en el punto medio antes indicado. Manifestación.",
        ):
            with self.subTest(referencia=referencia):
                self.assertIsNone(review(FULL + ". " + referencia, "2918261")["ring_utm_m"])

    def test_diagnostico_ambiguo_sin_texto_ni_datos_personales(self):
        text = FULL + " Punto medio. Manifestación. Titular omitido."
        row = review(text, "2918261")
        self.assertEqual(row["reason"], "Tipo de acto o punto medio ambiguo")
        self.assertEqual(row["diagnostico"], ["punto_medio_multiple", "mencion_manifestacion"])
        self.assertIsNone(row["ring_utm_m"])
        row = review(FULL.replace("Este a Oeste medirán 1.000 metros", "lado este ilegible")
                     .replace("Rectángulo", "polígono"), "2918261")
        self.assertEqual(row["diagnostico"], ["forma_ausente", "lado_eo_no_reconocido"])
        self.assertIsNone(row["ring_utm_m"])
        row = review(FULL + " Este a Oeste medirán 1.000 metros.", "2918261")
        self.assertEqual(row["diagnostico"], ["lado_eo_multiple"])
        row = review(FULL.replace("300 hectáreas", "301 hectáreas"), "2918261")
        self.assertEqual(row["diagnostico"], ["superficie_no_coincide"])
