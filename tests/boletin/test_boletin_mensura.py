"""Tablas de linderos reales del Boletín, con nombres y cifras cambiados."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
from boletin_mensura import hectareas, leer, simple

ACTA = "SOLICITA MENSURA de 40 pertenencias de 5 hectáreas cada una. Datum Provisorio Sudamericano La Canoa 1956, Huso 19. {}"
V = [[301000.0, 6481500.0], [302000.0, 6481500.0], [302000.0, 6479500.0], [301000.0, 6479500.0]]


class Mensura(unittest.TestCase):
    def test_tablas(self):
        for tabla in [
            "Vértice Norte Este P.I. 6.480.500,00 301.500,00 L1 6.481.500,00 301.000,00 L2 6.481.500,00 302.000,00 "
            "L3 6.479.500,00 302.000,00 L4 6.479.500,00 301.000,00",
            "L-1 6.481.500,00 301.000,00 L-2 6.481.500,00 302.000,00 L-3 6.479.500,00 302.000,00 L-4 6.479.500,00 301.000,00 "
            "La relación entre el lindero L-1 y el punto de interés es de 1.118,03 metros",
            "V1 Norte: 6.481.500,00 metros Este: 301.000,00 metros V2 Norte: 6.481.500,00 metros Este: 302.000,00 metros "
            "V3 Norte: 6.479.500,00 metros Este: 302.000,00 metros V4 Norte: 6.479.500,00 metros Este: 301.000,00 metros",
            "Vértice 1 (N-W) 6.481.500,00 301.000,00 Vértice 2 6.481.500,00 302.000,00 Vértice 3 6.479.500,00 302.000,00 "
            "Vértice 4 6.479.500,00 301.000,00",
            "L1 301.000,00 6.481.500,00 L2 302.000,00 6.481.500,00 L3 302.000,00 6.479.500,00 L4 301.000,00 6.479.500,00 "
            "L1 301.000,00 6.481.500,00",
        ]:
            with self.subTest(tabla[:40]):
                self.assertEqual(leer(ACTA.format(tabla)), (dict(datum="PSAD56", huso=19, ha=200.0, vertices=V), None))

    def test_perimetro_con_entrante(self):
        t = ACTA.replace("40 pertenencias de 5 hectáreas cada una", "una superficie total de 152 hectáreas").format(
            "L1 6.481.500,00 301.000,00 L2 6.481.500,00 302.000,00 L3 6.479.500,00 302.000,00 L4 6.479.500,00 301.000,00 "
            "L5 6.480.200,00 301.000,00 L6 6.480.200,00 301.600,00 L7 6.481.000,00 301.600,00 L8 6.481.000,00 301.000,00")
        self.assertEqual((leer(t)[0]["ha"], len(leer(t)[0]["vertices"])), (152.0, 8))

    def test_lo_dudoso_queda_para_revision(self):
        t = ACTA.format("L1 6.481.500,00 301.000,00 L2 6.481.500,00 302.000,00 L3 6.479.500,00 302.000,00 L4 6.479.500,00 301.000,00")
        for antes, despues, motivo in [
            ("302.000,00 L3", "402.000,00 L3", "superficie_no_coincide"),
            ("L3 6", "L5 6", "linderos_no_correlativos"),
            ("L4 6.479.500,00 301.000,00", "L4 6.482.500,00 301.500,00", "perimetro_no_simple"),
            ("L4 6.479.500,00 301.000,00", "L4 6.481.500,00 301.000,00", "perimetro_no_simple"),
            ("Huso 19", "Huso 19 y Huso 18", "referencia_no_admitida"),
            ("MENSURA", "MANIFESTACIÓN", "acto_no_reconocido"),
        ]:
            with self.subTest(motivo + despues):
                self.assertIn(antes, t)
                self.assertEqual(leer(t.replace(antes, despues)), (None, motivo))
        medidas, motivo = leer(t.replace("Datum Provisorio Sudamericano La Canoa 1956, Huso 19.", ""))
        self.assertEqual((motivo, sorted(medidas)), ("sin_datum", ["ha", "vertices"]))

    def test_geometria(self):
        self.assertEqual(hectareas([tuple(p) for p in V]), 200)
        self.assertFalse(simple([(0, 0), (1, 1), (1, 0), (0, 1)]))
        self.assertFalse(simple([(0, 0), (2, 0), (1, 0), (1, 1)]))


if __name__ == "__main__":
    unittest.main()
