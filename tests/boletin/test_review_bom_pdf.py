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
