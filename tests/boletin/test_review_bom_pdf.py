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

    def test_missing_crs(self):
        row = review(SAMPLE, "2918261")
        self.assertEqual(row["north_m"], 7017500)
        self.assertIsNone(row["ring_utm_m"])

    def test_ring(self):
        ring = review(FULL, "2918261")["ring_utm_m"]
        self.assertEqual(ring[0], [507000, 7016000])
        self.assertEqual(ring[2], [508000, 7019000])
        self.assertEqual(ring[0], ring[-1])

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
