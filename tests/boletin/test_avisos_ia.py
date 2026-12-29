"""La IA propone y el programa decide. Lecturas simuladas, cifras inventadas, sin red y sin gasto."""

import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import avisos_ia as ia
from avisos_dudosos import REGION_DE

COMUNAS = [c for c, r in REGION_DE.items() if "COQUIMBO" in r.upper()]
REF = "Datum Provisorio Sudamericano La Canoa de 1956, Huso 19"
TEXTO = (
    "PEDIMENTO. Punto medio Norte 6.480.000,00 metros y Este 300.000,00 metros, "
    + REF
    + ". Lados Norte-Sur de 3.000 metros "
    "y lados Este-Oeste de 1.000 metros. Superficie de 300 hectáreas."
)
LECTURA = dict(
    figura="rectangulo",
    centro=dict(norte=6480000, este=300000),
    lados=dict(norte_sur=3000, este_oeste=1000),
    vertices=[],
    hectareas=300,
    datum="PSAD56",
    huso=19,
    citas=dict(
        punto="Punto medio Norte 6.480.000,00 metros y Este 300.000,00 metros",
        lados="Lados Norte-Sur de 3.000 metros y lados Este-Oeste de 1.000 metros",
        superficie="Superficie de 300 hectáreas",
        referencia=REF,
    ),
)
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
        self.motivo(
            "cita_no_esta_en_el_aviso",
            con(dict(punto="Punto medio Norte 6.480.000,00 y Este 300.000,00, inventado")),
        )

    def test_orientacion_y_unidades(self):
        self.motivo("cifra_no_esta_en_la_cita", con(lados=dict(norte_sur=1000, este_oeste=3000)))
        lados = "Lados Norte-Sur de tres kilómetros y lados Este-Oeste de un kilómetro"
        superficie = "Superficie de trescientas hectáreas"
        original = TEXTO.replace(LECTURA["citas"]["lados"], lados).replace(
            LECTURA["citas"]["superficie"], superficie
        )
        self.assertEqual(
            ia.aceptar(con(dict(lados=lados, superficie=superficie)), original, COMUNAS), (BIEN, None)
        )

    def test_superficie_ligada_a_su_unidad(self):
        for cita in (
            "Inscripción 300. Superficie de 250 hectáreas",
            "Inscripción 300",
            "Superficie de 300 metros",
        ):
            original = TEXTO.replace(LECTURA["citas"]["superficie"], cita)
            self.motivo("superficie_sin_respaldo", con(dict(superficie=cita)), original)
        self.motivo("superficie_no_coincide", texto=TEXTO + " Superficie de 250 hectáreas.")
        cita = "30 pertenencias de 10 hectáreas"
        original = TEXTO.replace(LECTURA["citas"]["superficie"], cita)
        self.assertEqual(ia.aceptar(con(dict(superficie=cita)), original, COMUNAS), (BIEN, None))

    def test_punto_adicional_y_cve_distinto(self):
        self.motivo("medidas_ambiguas", texto=TEXTO + " Punto medio Norte 6.489.000 Este 300.000 metros.")
        self.motivo("cve_invalido", texto="CVE 1234567. CVE 7654321. " + TEXTO)
        self.assertEqual(
            ia.aceptar(LECTURA, "CVE 7654321. " + TEXTO, COMUNAS, cve="1234567"), (None, "cve_invalido")
        )

    def test_huso_sin_datum(self):
        for huso in (18, 19):
            ref = f"Huso {huso}"
            propuesta = con(dict(referencia=ref), datum="no_dice", huso=huso)
            m, motivo = ia.aceptar(propuesta, TEXTO.replace(REF, ref), COMUNAS)
            if huso == 18:
                self.assertEqual((m, motivo), (None, "fuera_de_la_region"))
            else:
                self.assertEqual((m["huso"], motivo), (19, "sin_datum"))
                self.assertNotIn("datum", m)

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
        self.motivo(
            "punto_desplazado", texto=TEXTO + " El terreno se ubica a 500 metros al Norte del punto medio."
        )
        self.motivo(
            "centro_no_declarado",
            con(dict(punto="Punto Norte 6.480.000,00 metros y Este 300.000,00 metros")),
            TEXTO.replace("Punto medio", "Punto"),
        )

    def test_otra_region(self):
        sur = [c for c, r in REGION_DE.items() if "LAGOS" in r.upper()]
        self.assertEqual(ia.aceptar(LECTURA, TEXTO, sur)[1], "fuera_de_la_region")

    def test_kilometros_y_letras(self):
        self.assertLessEqual({2000.0, 1000.0}, ia.valores("LADOS DE 2 KILOMETROS Y DE UN KILOMETRO"))
        self.assertLessEqual(
            {7105000.0, 517500.0, 35.0},
            ia.valores(
                "SIETE MILLONES CIENTO CINCO MIL METROS; QUINIENTOS DIECISIETE MIL QUINIENTOS METROS; TREINTA Y CINCO"
            ),
        )

    def test_vertices(self):
        v = [(6481000, 300000), (6481000, 301000), (6479000, 301000), (6479000, 300000)]
        t = (
            "SOLICITA MENSURA. Superficie total 200 hectáreas. "
            + REF
            + ". "
            + "; ".join(f"L{i} Norte {n:,} Este {e:,}".replace(",", ".") for i, (n, e) in enumerate(v, 1))
        )
        lee = con(
            dict(superficie="Superficie total 200 hectáreas"),
            figura="vertices",
            centro=None,
            lados=None,
            hectareas=200,
            vertices=[dict(norte=n, este=e) for n, e in v],
        )
        self.assertEqual(ia.aceptar(lee, t, COMUNAS)[0]["ha"], 200.0)
        cambiado = copy.deepcopy(lee)
        cambiado["vertices"][0]["norte"] = 6481001
        self.assertIsNone(ia.aceptar(cambiado, t, COMUNAS)[0])

    def test_pares_de_vertices_en_orden(self):
        nortes = [6481000, 6481000, 6479000, 6479000]
        estes = [300000, 301000, 302000, 301000]
        original = (
            "SOLICITA MENSURA. Superficie total 200 hectáreas. "
            + REF
            + ". "
            + "; ".join(
                f"L{i} Norte {n:,} Este {e:,}".replace(",", ".")
                for i, (n, e) in enumerate(zip(nortes, estes), 1)
            )
        )
        propuesta = con(
            dict(superficie="Superficie total 200 hectáreas"),
            figura="vertices",
            centro=None,
            lados=None,
            hectareas=200,
            vertices=[dict(norte=n, este=e) for n, e in zip(nortes, [301000, 302000, 301000, 300000])],
        )
        self.motivo("vertices_no_coinciden", propuesta, original)


class Escaneado(unittest.TestCase):
    def test_dos_lecturas_iguales(self):
        self.assertEqual(ia.aceptar_escaneado(LECTURA, con(), COMUNAS), (None, "requiere_revision_local"))
        local = dict(transcripcion="CVE 1234567. " + TEXTO, cve="1234567")
        self.assertEqual(ia.aceptar_escaneado(LECTURA, con(), COMUNAS, **local), (BIEN, None))
        for campo in ("punto", "lados", "superficie"):
            sin_cita = con({campo: ""})
            self.assertEqual(
                ia.aceptar_escaneado(sin_cita, sin_cita, COMUNAS), (None, "evidencia_incompleta")
            )
            self.assertEqual(
                ia.aceptar_escaneado(sin_cita, sin_cita, COMUNAS, **local), (None, "evidencia_incompleta")
            )
        sin_citas = con(dict(punto="", lados="", superficie=""))
        self.assertEqual(ia.aceptar_escaneado(sin_citas, sin_citas, COMUNAS), (None, "evidencia_incompleta"))
        corregido = "CVE 1234567. " + TEXTO.replace("300 hectáreas", "250 hectáreas")
        self.assertIsNone(
            ia.aceptar_escaneado(LECTURA, con(), COMUNAS, transcripcion=corregido, cve="1234567")[0]
        )
        self.assertIsNone(
            ia.aceptar_escaneado(
                LECTURA, con(centro=dict(norte=6480000.49, este=300000.49)), COMUNAS, **local
            )[0]
        )
        otra = con(centro=dict(norte=6480000, este=300100))
        self.assertEqual(ia.aceptar_escaneado(LECTURA, otra, COMUNAS)[1], "las_dos_lecturas_no_coinciden")
        self.assertEqual(
            ia.aceptar_escaneado(LECTURA, con(huso=18), COMUNAS)[1], "las_dos_lecturas_no_coinciden"
        )

    def test_el_datum_debe_estar_copiado(self):
        sin = con(dict(referencia=""))
        self.assertEqual(ia.aceptar_escaneado(sin, sin, COMUNAS)[1], "referencia_no_admitida")


class Pedido(unittest.TestCase):
    def test_no_salen_nombres_rut_ni_correos(self):
        t = (
            "Señora PERSONA INVENTADA, cédula 11.111.111-1, correo a@b.cl, domiciliada en una calle cualquiera de una ciudad "
            "cualquiera, a Usía con todo respeto digo que vengo en pedir lo que se dirá a continuación en esta presentación. "
            * 3
            + TEXTO
        )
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

    def test_solo_texto_con_cve_correcto_y_todas_las_paginas(self):
        paginas = {
            "1234567": ["CVE 1234567. Superficie de trescientas hectáreas."],
            "1234568": ["CVE 7654321. " + TEXTO],
            "1234569": ["CVE 1234569. " + TEXTO, "   "],
            "1234570": [None],
            "1234571": [TEXTO],
        }

        def lector(ruta):
            return SimpleNamespace(
                pages=[SimpleNamespace(extract_text=lambda t=t: t) for t in paginas[ruta.stem]]
            )

        with tempfile.TemporaryDirectory() as carpeta, patch.dict(
            sys.modules, {"pypdf": SimpleNamespace(PdfReader=lector)}
        ):
            for cve in paginas:
                (Path(carpeta) / f"{cve}.pdf").write_bytes(b"%PDF-")
            pedidos, t, pendientes = ia.preparar(Path(carpeta))
        self.assertEqual((t, pendientes), (1, 4))
        self.assertEqual(pedidos[0]["custom_id"], "1234567")
        self.assertNotIn('"document"', json.dumps(pedidos))
        self.assertIn("TRESCIENTAS", pedidos[0]["params"]["messages"][0]["content"][0]["text"])

    def test_presupuesto_positivo_y_maximo_por_pedido(self):
        llamadas = []

        def crear(**kwargs):
            llamadas.append(kwargs["requests"])
            return SimpleNamespace(id="lote-simulado")

        api = SimpleNamespace(
            Anthropic=lambda **kw: SimpleNamespace(
                messages=SimpleNamespace(batches=SimpleNamespace(create=crear))
            )
        )
        modelo = "claude-haiku-5-5"
        pedidos = [ia.pedido("1234567", ia.contenido(TEXTO), modelo)]
        with patch.dict(sys.modules, {"anthropic": api}):
            self.assertGreater(ia.costo(1, 0, modelo), 0)
            for tope in [0, -1, float("inf"), float("nan"), ia.costo(1, 0, modelo)]:
                with self.assertRaises(ValueError):
                    ia.enviar(pedidos, tope, 1, 0, modelo)
            with self.assertRaises(ValueError):
                ia.enviar(pedidos, 100, 0, 0, modelo)
            documento = [ia.pedido("1234567", [dict(type="document", source="prueba")], modelo)]
            with self.assertRaises(ValueError):
                ia.enviar(documento, 100, 1, 0, modelo)
            self.assertEqual(llamadas, [])
            self.assertEqual(ia.enviar(pedidos, ia.reserva(pedidos, modelo), 1, 0, modelo), "lote-simulado")
            self.assertEqual(llamadas, [pedidos])

    def test_respuesta_incompleta_no_es_lectura(self):
        m = lambda texto, fin="end_turn": SimpleNamespace(
            stop_reason=fin, content=[SimpleNamespace(type="text", text=texto)]
        )
        self.assertEqual(ia.respuesta(m(json.dumps(LECTURA))), LECTURA)
        self.assertIsNone(ia.respuesta(m(json.dumps(LECTURA), "max_tokens")))
        self.assertIsNone(ia.respuesta(m("{}")))
        for valor in (True, float("nan"), float("inf"), "300"):
            self.assertIsNone(ia.respuesta(m(json.dumps(con(hectareas=valor)))))
        self.assertIsNone(ia.respuesta(m("no es JSON")))


if __name__ == "__main__":
    unittest.main()
