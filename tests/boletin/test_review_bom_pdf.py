import unittest
from pathlib import Path
from runpy import run_path

review = run_path(str(Path(__file__).resolve().parents[2] / "scripts" / "review_bom_pdf.py"))["review"]

SAMPLE = """CVE 2918261 PEDIMENTO Punto medio U.T.M. Norte: 7.017.500 metros y
Este: 507.500 metros. Rectángulo de Norte a Sur medirán 3.000 metros,
de Este a Oeste medirán 1.000 metros. Total 300 hectáreas."""
FULL = SAMPLE + " Datum PSAD56 Huso 19 Sur"


class ReviewTests(unittest.TestCase):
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
