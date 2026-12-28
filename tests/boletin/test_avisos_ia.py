"""La IA propone y el programa decide. Lecturas simuladas, cifras inventadas, sin red y sin gasto."""
import copy
import json
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import avisos_ia as ia
from avisos_dudosos import REGION_DE

COMUNAS = [c for c, r in REGION_DE.items() if "COQUIMBO" in r.upper()]
REF = "Datum Provisorio Sudamericano La Canoa de 1956, Huso 19"
TEXTO = ("PEDIMENTO. Punto medio Norte 6.480.000,00 metros y Este 300.000,00 metros, " + REF + ". Lados Norte-Sur de 3.000 metros "
         "y lados Este-Oeste de 1.000 metros. Superficie de 300 hectáreas.")
LECTURA = dict(figura="rectangulo", centro=dict(norte=6480000, este=300000), lados=dict(norte_sur=3000, este_oeste=1000),
               vertices=[], hectareas=300, datum="PSAD56", huso=19,
               citas=dict(punto="Punto medio Norte 6.480.000,00 metros y Este 300.000,00 metros",
                          lados="Lados Norte-Sur de 3.000 metros y lados Este-Oeste de 1.000 metros",
                          superficie="Superficie de 300 hectáreas", referencia=REF))
BIEN = dict(datum="PSAD56", huso=19, este=300000, norte=6480000, ancho=1000, alto=3000, ha=300)


def con(citas=None, **cambios):
    return {**copy.deepcopy(LECTURA), **cambios, "citas": {**LECTURA["citas"], **(citas or {})}}


class Aceptar(unittest.TestCase):
    def motivo(self, esperado, lectura=LECTURA, texto=TEXTO):
        self.assertEqual(ia.aceptar(lectura, texto, COMUNAS)[1], esperado)

    def test_acepta_lo_que_calza(self):
        self.assertEqual(ia.aceptar(LECTURA, TEXTO, COMUNAS), (BIEN, None))

    def test_las_hectareas_tienen_que_calzar(self):
        self.motivo("superficie_no_coincide", con(hectareas=200))
        self.motivo("superficie_no_coincide", texto=TEXTO + " TOTAL 200 hectáreas")

    def test_una_cifra_que_no_esta_en_el_aviso_no_pasa(self):
        # El producto calza, pero el aviso no dice esos lados ni ese punto.
        self.motivo("cifra_no_esta_en_la_cita", con(lados=dict(norte_sur=1500, este_oeste=2000)))
        self.motivo("cifra_no_esta_en_la_cita", con(centro=dict(norte=6480100, este=300000)))
        self.motivo("cita_no_esta_en_el_aviso", con(dict(punto="Punto medio Norte 6.480.000,00 y Este 300.000,00, inventado")))

    def test_el_datum_nunca_lo_pone_la_ia(self):
        sin = TEXTO.replace(REF, "coordenadas U.T.M.")
        medidas, motivo = ia.aceptar(LECTURA, sin, COMUNAS)
        self.assertEqual(motivo, "sin_datum")
        self.assertNotIn("datum", medidas)
        self.motivo("referencia_no_admitida", texto=TEXTO + " Datum WGS84")
        self.motivo("referencia_no_admitida", texto=TEXTO.replace(", Huso 19", ""))

    def test_sirgas_junto_a_wgs84_no_es_otra_referencia(self):
        t = TEXTO.replace(REF, "Datum WGS84 (SIRGAS-Chile), Huso 19")
        self.assertEqual(ia.aceptar(LECTURA, t, COMUNAS), ({**BIEN, "datum": "WGS84"}, None))
        self.motivo("referencia_no_admitida", texto=TEXTO.replace(REF, "Datum SIRGAS, Huso 19"))

    def test_punto_que_no_es_el_centro(self):
        self.motivo("punto_desplazado", texto=TEXTO + " El terreno se ubica a 500 metros al Norte del punto medio.")
        self.motivo("centro_no_declarado", con(dict(punto="Punto Norte 6.480.000,00 metros y Este 300.000,00 metros")),
                    TEXTO.replace("Punto medio", "Punto"))

    def test_otra_region(self):
        sur = [c for c, r in REGION_DE.items() if "LAGOS" in r.upper()]
        self.assertEqual(ia.aceptar(LECTURA, TEXTO, sur)[1], "fuera_de_la_region")

    def test_kilometros_y_letras(self):
        self.assertLessEqual({2000.0, 1000.0}, ia.valores("LADOS DE 2 KILOMETROS Y DE UN KILOMETRO"))
        self.assertLessEqual({7105000.0, 517500.0, 35.0}, ia.valores(
            "SIETE MILLONES CIENTO CINCO MIL METROS; QUINIENTOS DIECISIETE MIL QUINIENTOS METROS; TREINTA Y CINCO"))

    def test_vertices(self):
        v = [(6481000, 300000), (6481000, 301000), (6479000, 301000), (6479000, 300000)]
        t = ("SOLICITA MENSURA. Superficie total 200 hectáreas. " + REF + ". " +
             "; ".join(f"L{i} Norte {n:,} Este {e:,}".replace(",", ".") for i, (n, e) in enumerate(v, 1)))
        lee = con(dict(superficie="Superficie total 200 hectáreas"), figura="vertices", centro=None, lados=None, hectareas=200,
                  vertices=[dict(norte=n, este=e) for n, e in v])
        self.assertEqual(ia.aceptar(lee, t, COMUNAS)[0]["ha"], 200.0)
        cambiado = copy.deepcopy(lee)
        cambiado["vertices"][0]["norte"] = 6481001
        self.assertIsNone(ia.aceptar(cambiado, t, COMUNAS)[0])


class Escaneado(unittest.TestCase):
    def test_dos_lecturas_iguales(self):
        self.assertEqual(ia.aceptar_escaneado(LECTURA, LECTURA, COMUNAS), (BIEN, None))
        otra = con(centro=dict(norte=6480000, este=300100))
        self.assertEqual(ia.aceptar_escaneado(LECTURA, otra, COMUNAS)[1], "las_dos_lecturas_no_coinciden")
        self.assertEqual(ia.aceptar_escaneado(LECTURA, con(huso=18), COMUNAS)[1], "las_dos_lecturas_no_coinciden")

    def test_el_datum_debe_estar_copiado(self):
        sin = con(dict(referencia=""))
        self.assertEqual(ia.aceptar_escaneado(sin, sin, COMUNAS)[1], "referencia_no_admitida")


class Pedido(unittest.TestCase):
    def test_no_salen_nombres_rut_ni_correos(self):
        t = ("Señora PERSONA INVENTADA, cédula 11.111.111-1, correo a@b.cl, domiciliada en una calle cualquiera de una ciudad "
             "cualquiera, a Usía con todo respeto digo que vengo en pedir lo que se dirá a continuación en esta presentación. " * 3
             + TEXTO)
        s = ia.recortar(t)
        for dato in ("11.111.111", "A@B.CL", "INVENTADA"):
            self.assertNotIn(dato, s)
        self.assertIn("6.480.000,00", s)

    def test_no_corta_cifras(self):
        t = "HECTAREAS " + " ".join(f"({i}) 6.48{i % 10}.000,00" for i in range(60))
        for cifra in ia.recortar(t).split():
            self.assertRegex(cifra, r"^(HECTAREAS|\(\d+\)|6\.48\d\.000,00|\[…\])$")

    def test_forma_del_pedido_y_costo(self):
        p = ia.pedido("1234567", ia.contenido(texto=TEXTO))
        json.dumps(p)
        self.assertEqual(p["params"]["output_config"]["format"]["schema"], ia.ESQUEMA)
        self.assertGreater(ia.costo(10, 10), ia.costo(20, 0))
        with self.assertRaises(ValueError):
            ia.enviar([], 0, 100, 0)  # Sin tope de gasto no se envía nada.

    def test_respuesta_incompleta_no_es_lectura(self):
        m = lambda texto, fin="end_turn": SimpleNamespace(stop_reason=fin, content=[SimpleNamespace(type="text", text=texto)])
        self.assertEqual(ia.respuesta(m(json.dumps(LECTURA))), LECTURA)
        self.assertIsNone(ia.respuesta(m(json.dumps(LECTURA), "max_tokens")))
        self.assertIsNone(ia.respuesta(m("{}")))
        self.assertIsNone(ia.respuesta(m("no es JSON")))


if __name__ == "__main__":
    unittest.main()
