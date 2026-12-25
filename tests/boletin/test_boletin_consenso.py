"""Redacciones reales del Boletín, con nombres y cifras cambiados."""
import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
from boletin_consenso import leer, tramite

REF = " referidas al elipsoide internacional de 1924, Datum Provisorio Sudamericano La Canoa de 1956, Huso 19. "
CORTE = (" Diario Oficial de la República de Chile Núm. 44.600 Lunes 9 de Noviembre de 2026 Página 2 de 3 CVE 1234567 | "
         "Director: N. N. Sitio Web: www.diarioficial.cl Para verificar la autenticidad de una representación impresa del "
         "mismo, ingrese este código en el sitio web www.diarioficial.cl ")


def rect(este, norte, ancho, alto, datum="PSAD56", huso=19):
    return dict(datum=datum, huso=huso, este=este, norte=norte, ancho=ancho, alto=alto, ha=ancho * alto // 10_000)


class Consenso(unittest.TestCase):
    def bien(self, acto, texto, esperado):
        self.assertEqual(leer(texto, acto), (esperado, None))

    def test_manifestaciones(self):
        for forma in [
            "Rectángulo, cuyas diagonales se cortan en el punto de interés ya mencionado, siendo la longitud de sus lados con "
            "orientación U.T.M. Norte-Sur de 3.000 metros y la longitud de sus lados con orientación" + CORTE +
            "U.T.M. Este-Oeste de 1.000 metros. 60 pertenencias de 5 hectáreas cada una",
            "rectángulo cuyos lados orientados Norte-Sur U.T.M. miden 3.000 metros y aquellos orientados Este-Oeste U.T.M., "
            "1.000 metros, encerrando una superficie total de 300 hectáreas",
            "El rectángulo que se manifiesta tendrá 3.000 metros en el sentido Norte-Sur UTM por 1.000 metros en el sentido "
            "Este-Oeste UTM y una superficie de 300 hectáreas",
            "rectángulo con orientación Norte-Sur UTM, con 3.000 metros de ancho en el sentido Norte-Sur y 1.000 metros de "
            "largo en el sentido Este-Oeste, encerrando una superficie total de 300 hectáreas",
        ]:
            with self.subTest(forma[:60]):
                self.bien("manifestacion", "MANIFESTACIÓN. El punto de interés tiene coordenadas UTM Norte: 7.105.000,00 metros"
                          " y Este: 517.500,00 metros," + REF + forma, rect(517500, 7105000, 1000, 3000))

    def test_pedimentos(self):
        base = "PEDIMENTO. {} El punto medio se ubica en la comuna. " + REF
        for punto in ["Norte 7.105.000,00 metros y Este 517.500,00 metros", "7.105.000,00 metros Norte y 517.500,00 metros Este",
                      "Norte: siete millones ciento cinco mil coma cero cero (7.105.000,00) metros y Este: quinientos diecisiete "
                      "mil quinientos coma cero cero (517.500,00) metros", "Norte: 7.105.000 Este: 517.500",
                      "Norte 7.105,000,00 metros y Este 517.500,00 metros"]:
            with self.subTest(punto):
                self.bien("pedimento", base.format(punto) + "Cuadrado de 1.000 metros en orientación Norte - Sur y 1.000 metros en"
                          " la orientación Este - Oeste, 100 hectáreas", rect(517500, 7105000, 1000, 1000))

    def test_vertices_confirman_o_contradicen(self):
        t = ("PEDIMENTO. Punto medio Norte 6.447.000,00 y Este 305.500,00 metros" + REF + "Rectángulo, lados Norte-Sur 2.000 metros"
             " y lados Este-Oeste 1.000 metros, 200 hectáreas. Vértices: NW Norte 6.448.000,00 / Este 305.000,00; NE Norte "
             "6.448.000,00, Este {}")
        self.bien("pedimento", t.format("306.000,00"), rect(305500, 6447000, 1000, 2000))
        self.assertEqual(leer(t.format("306.500,00"), "pedimento"), (None, "punto_multiple"))

    def test_lo_dudoso_queda_para_revision(self):
        t = ("PEDIMENTO. Punto medio Norte 7.105.000,00 metros y Este 517.500,00 metros," + REF +
             "Rectángulo, lados Norte-Sur 3.000 metros y lados Este-Oeste 1.000 metros, 300 hectáreas.")
        self.assertIsNone(leer(t, "pedimento")[1])
        for antes, despues, motivo in [
            ("300 hect", "310 hect", "superficie_no_coincide"),
            ("Rectángulo", "Polígono", "forma_no_rectangular"),
            ("Rectángulo", "Cuadrado", "cuadrado_lados_distintos"),
            ("Huso 19", "Huso 19 y Huso 18", "referencia_no_admitida"),
            ("Huso 19", "", "referencia_no_admitida"),
            ("Huso 19", "Huso 19/18", "referencia_no_admitida"),
            ("Huso 19", "Huso 19 y 18", "referencia_no_admitida"),
            ("Huso 19", "Huso 19H", "referencia_no_admitida"),
            ("Huso 19", "Huso 19K", "referencia_no_admitida"),
            ("Punto medio", "Vértice noroeste", "centro_no_declarado"),
            ("Punto medio", "Punto medio ubicado en la comuna. Vértice noroeste", "centro_no_declarado"),
            ("Huso 19", "Huso 19, WGS84", "referencia_no_admitida"),
            ("Datum Provisorio Sudamericano La Canoa de 1956", "Datum Sudamericano Chuá 1969", "referencia_no_admitida"),
            ("PEDIMENTO", "PEDIMENTO, certificado de rectificación", "acto_ambiguo"),
            ("Este-Oeste 1.000 metros", "Este-Oeste 1.000 metros, Norte-Sur", "lados_ambiguos"),
            ("300 hectáreas.", "300 hectáreas. Norte 7.200.000,00 metros y Este 400.000,00 metros", "punto_multiple"),
        ]:
            with self.subTest(despues):
                self.assertIn(antes, t)
                self.assertEqual(leer(t.replace(antes, despues), "pedimento"), (None, motivo))

    def test_sin_datum_conserva_las_cifras_sin_referencia(self):
        medidas, motivo = leer("PEDIMENTO. Punto medio Norte 7.105.000,00 metros y Este 517.500,00 metros. Rectángulo, lados "
                               "Norte-Sur 3.000 metros y Este-Oeste 1.000 metros, 300 hectáreas.", "pedimento")
        self.assertEqual(motivo, "sin_datum")
        self.assertNotIn("datum", medidas)

    def test_tramite(self):
        hoy = date(2026, 12, 14)
        causa = "JUZGADO: 1° JUZGADO DE LETRAS DE COPIAPO. CAUSA ROL: V-484-2026 CARATULADO: Persona/ "
        esperado = dict(causa="V-484-2026", juzgado="1° JUZGADO DE LETRAS DE COPIAPO", presentado="2026-11-17")
        for certificado in [
            "CERTIFICO: Que la manifestación fue presentada con fecha 17 de noviembre de 2026, a las 12:40. Copiapó, 18 de noviembre de 2026",
            "CERTIFICO: el escrito figura ingresado con fecha DIECISIETE de noviembre de dos mil veintiséis",
            "CERTIFICO: fue recibida a las 10:53 horas del día 17 de noviembre de 2026",
            "CERTIFICO: fue presentada por Oficina Judicial Virtual. Fecha Envío: 17/11/2026 16:23:09",
        ]:
            with self.subTest(certificado):
                self.assertEqual(tramite(causa + certificado, hoy), esperado)
        # La fecha del pedimento de origen la declara el solicitante: se guarda aparte de la certificada.
        pide = " La manifestación debe tenerse por presentada el 14 de septiembre de 2022, fecha en que se presentó el pedimento"
        self.assertEqual(tramite(causa + "CERTIFICO: presentada con fecha 17 de noviembre de 2026." + pide, hoy),
                         dict(esperado, invocada="2022-09-14"))
        self.assertNotIn("invocada", tramite(causa + pide.replace("pedimento", "escrito"), hoy))
        # Sin certificado, o con fechas o causas que se contradicen, no se elige una.
        self.assertNotIn("presentado", tramite(causa + "Copiapó, 18 de noviembre de 2026", hoy))
        self.assertNotIn("presentado", tramite(causa + "CERTIFICO: presentado el 17 de enero de 2027", hoy))
        self.assertNotIn("causa", tramite(causa + "CAUSA ROL: V-9-2022", hoy))
        self.assertNotIn("Persona", str(tramite(causa, hoy)).title())


if __name__ == "__main__":
    unittest.main()
