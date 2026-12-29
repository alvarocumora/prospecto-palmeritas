"""Regresiones del lector y los casos límite de la auditoría del Boletín.
No se llama a ningún proveedor. El lector PDF y el cliente de lotes se simulan en memoria.
"""

import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as Obj
from unittest.mock import patch

RAIZ = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(RAIZ / "scripts"), str(RAIZ / "tests/boletin")]
import avisos_dudosos as d
import avisos_ia as ia
import avisos_lote as lote
from test_avisos_ia import BIEN, TEXTO, COMUNAS, REF, LECTURA, con
from test_avisos_dudosos import archivo, COQUIMBO
from test_avisos_lote import texto
import test_avisos_lote


def pdf_simulado(*paginas):
    return patch.dict(
        sys.modules,
        {"pypdf": Obj(PdfReader=lambda *a: Obj(pages=[Obj(extract_text=lambda t=t: t) for t in paginas]))},
    )


class Pruebas(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.raiz = Path(tmp.name)

    def lote(self):
        a = test_avisos_lote.Lote()
        a.setUp()
        self.addCleanup(a.doCleanups)
        return a

    def test_00_control_geometria_correcta(self):
        self.assertEqual(ia.aceptar(LECTURA, TEXTO, COMUNAS), (BIEN, None))

    def test_01_ejes(self):
        propuesta = con(lados=dict(norte_sur=1000, este_oeste=3000))
        self.assertIsNone(ia.aceptar(propuesta, TEXTO, COMUNAS)[0])

    def test_02_unidad_y_superficie(self):
        cita = "Inscripción 300. Superficie de 250 hectáreas"
        original = TEXTO.replace("Superficie de 300 hectáreas", cita)
        self.assertIsNone(ia.aceptar(con(dict(superficie=cita)), original, COMUNAS)[0])

    def test_03_pares_de_vertices(self):
        ns = [6481000, 6481000, 6479000, 6479000]
        es = [300000, 301000, 302000, 301000]
        original = (
            "SOLICITA MENSURA. Superficie total 200 hectáreas. "
            + REF
            + ". "
            + "; ".join(
                f"L{i} Norte {n:,} Este {e:,}".replace(",", ".") for i, (n, e) in enumerate(zip(ns, es), 1)
            )
        )
        propuesta = con(
            dict(superficie="Superficie total 200 hectáreas"),
            figura="vertices",
            centro=None,
            lados=None,
            hectareas=200,
            vertices=[dict(norte=n, este=e) for n, e in zip(ns, [301000, 302000, 301000, 300000])],
        )
        self.assertIsNone(ia.aceptar(propuesta, original, COMUNAS)[0])

    def test_04_escaneo_sin_evidencia(self):
        a = con(dict(punto="", lados="", superficie=""))
        self.assertIsNone(ia.aceptar_escaneado(a, a, COMUNAS)[0])

    def test_05_huso_declarado_incompatible(self):
        original = TEXTO.replace(REF, "Huso 18")
        m, motivo = ia.aceptar(con(dict(referencia="Huso 18"), datum="no_dice", huso=18), original, COMUNAS)
        if m and motivo == "sin_datum":
            self.assertFalse([x["huso"] for x in d.posiciones(m, COMUNAS) if x["huso"] != 18])
        else:
            self.assertTrue(m is None or m["huso"] == 18)

    def test_06_conflicto_territorial(self):
        r = next(r for r in d.COMUNAS if "ATACAMA" in r)
        municipios, _ = d.lugar(dict(region=r, provincia=""), "JUZGADO DE LETRAS DE ILLAPEL")
        self.assertTrue(set(d.COMUNAS[r]) <= set(municipios), municipios)

    def test_07_conflicto_de_lectura(self):
        cve = "1234567"
        archivo(self.raiz, [(cve, "pedimento", COQUIMBO, "Choapa")], ubicados={cve}, sin_datum={cve})
        self.assertIn(cve, [f["cve"] for f in d.dudosos(self.raiz)["avisos"]])

    def test_08_pagina_sin_texto(self):
        a = self.lote()
        a.poner("1300001")
        with pdf_simulado(texto("1300001.pdf"), ""):
            try:
                lote.procesar(a.archivo, a.pdf, a.salida)
            except (ValueError, RuntimeError):
                return
            self.assertNotIn("1300001", a.ubicados("2018-03"))

    def test_09_reanudacion(self):
        a = self.lote()
        a.poner("1300001", "1300003")
        a.procesar()
        a.poner("1300004")
        try:
            a.procesar()
        except RuntimeError as exc:
            self.fail(str(exc))
        self.assertIn("1300004", a.ubicados("2018-04"))

    def test_10_pdf_corregido(self):
        a = self.lote()
        a.poner("1300001", "1300002", "1300003")
        a.procesar()
        (a.pdf / "1300001.pdf").write_bytes(b"%PDF-1.7 contenido distinto")
        lote.procesar(a.archivo, a.pdf, a.salida, leer_pdf=lambda url: texto(url).replace("339500", "349500"))
        candidatos = json.loads((a.salida / "2018-03/pedimentos-utm.json").read_text())["candidatos"]
        self.assertFalse(any(x["cve"] == "1300001" and x["candidato"]["este"] == 339500 for x in candidatos))

    def test_11_cve_distinto(self):
        (self.raiz / "1234567.pdf").write_bytes(b"%PDF-")
        with pdf_simulado("CVE 7654321. DATOS FICTICIOS. Superficie de trescientas hectareas"):
            try:
                pedidos, _, _ = ia.preparar(self.raiz)
            except (ValueError, RuntimeError):
                return
        self.assertEqual(len(pedidos), 0)

    def test_12_sin_transferir_pdf_legible(self):
        (self.raiz / "1234567.pdf").write_bytes(b"%PDF-")
        with pdf_simulado("CVE 1234567. DATOS FICTICIOS. Superficie de trescientas hectareas"):
            try:
                pedidos, _, _ = ia.preparar(self.raiz)
            except (ValueError, RuntimeError):
                return
        self.assertFalse('"document"' in json.dumps(pedidos), "Se preparó un documento completo")

    def test_13_presupuesto_cero(self):
        llamadas = []

        def crear(**kw):
            llamadas.append(len(kw["requests"]))
            return Obj(id="simulado")

        stub = Obj(Anthropic=lambda: Obj(messages=Obj(batches=Obj(create=crear))))
        with patch.dict(sys.modules, {"anthropic": stub}):
            try:
                ia.enviar([{"custom_id": "prueba"}], 0, 1, 0, "claude-haiku-5-5")
            except (ValueError, RuntimeError):
                pass
        self.assertEqual(llamadas, [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
