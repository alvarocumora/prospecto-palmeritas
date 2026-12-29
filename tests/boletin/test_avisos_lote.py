"""Lectura de una carpeta de PDF por meses, sin red. Avisos inventados."""

import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import avisos_lote as lote
from avisos_dudosos import dudosos

BASE = "https://www.diariooficial.interior.gob.cl/publicaciones/"


def texto(url):
    return (
        f"CVE {Path(url).stem} PEDIMENTO Punto medio UTM Norte: 6446000 metros Este: 339500 metros "
        "Rectángulo Norte a Sur de 1000 metros Este a Oeste de 3000 metros 300 hectáreas PSAD56 Huso 19 Sur."
    )


class Lote(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.raiz = Path(tmp.name).resolve()
        self.archivo, self.pdf, self.salida = (self.raiz / n for n in ("archivo", "pdf", "salida"))
        for r in (self.archivo / "ediciones", self.pdf, self.salida):
            r.mkdir(parents=True)
        for numero, fecha, cves in [
            ("41800", "2018-03-05", ["1300001", "1300002"]),
            ("41810", "2018-03-19", ["1300003"]),
            ("41840", "2018-04-02", ["1300004"]),
        ]:
            avisos = [
                dict(
                    cve=c,
                    tipo="pedimento",
                    fecha=fecha,
                    nombre="Prueba",
                    region="Coquimbo",
                    provincia="Choapa",
                    pdf=f"{BASE}{fecha.replace('-', '/')}/{numero}/07/{c}.pdf",
                )
                for c in cves
            ]
            (self.archivo / "ediciones" / f"{fecha}-{numero}.json").write_text(
                json.dumps(
                    dict(
                        version=1,
                        fuente="bom-cl",
                        actualizado=fecha,
                        avisos=avisos,
                        ediciones=[dict(numero=numero, fecha=fecha, cantidad=len(cves))],
                    )
                )
            )

    def poner(self, *cves):
        for c in cves:
            (self.pdf / f"{c}.pdf").write_bytes(b"%PDF-")

    def procesar(self, **k):
        def leer(url):
            if not (self.pdf / Path(url).name).exists():
                raise FileNotFoundError(url)
            return texto(url)

        return lote.procesar(self.archivo, self.pdf, self.salida, leer_pdf=leer, **k)

    def ubicados(self, mes):
        return [
            c["cve"]
            for c in json.loads((self.salida / mes / "pedimentos-utm.json").read_text())["candidatos"]
        ]

    def test_lee_lo_que_hay_y_retoma_lo_que_falta(self):
        self.poner("1300001", "1300003")
        r = self.procesar()
        self.assertEqual(r["2018-03"]["con_pdf"], 2)
        self.assertEqual(r["2018-04"], dict(avisos=1, con_pdf=0))
        self.assertFalse((self.salida / "2018-04").exists())
        self.assertEqual(sorted(self.ubicados("2018-03")), ["1300001", "1300003"])
        # El que no tiene PDF queda como sin leer, no como leído sin resultado.
        self.assertEqual(
            [(a["cve"], a["motivo"]) for a in dudosos(self.salida / "2018-03")["avisos"]],
            [("1300002", "sin_leer")],
        )
        self.poner("1300002")
        self.assertEqual(self.procesar()["2018-03"]["pedimento"]["intentos"], 1)
        self.assertEqual(len(self.ubicados("2018-03")), 3)

    def test_rango_de_meses(self):
        self.poner("1300001", "1300004")
        self.assertEqual(list(self.procesar(desde="2018-04")), ["2018-04"])

    def test_lector_local_no_sale_a_la_red(self):
        with self.assertRaises(FileNotFoundError):
            lote.lector_local(self.pdf)(f"{BASE}2018/03/05/41800/07/1300001.pdf")

    def test_repetir_mes_incompleto_no_impide_procesar_el_siguiente(self):
        self.poner("1300001", "1300003")
        self.procesar()
        self.poner("1300004")
        cuenta = self.procesar()
        self.assertEqual(cuenta["2018-03"]["pedimento"]["intentos"], 0)
        self.assertEqual(cuenta["2018-04"]["pedimento"]["intentos"], 1)
        self.assertEqual(self.ubicados("2018-04"), ["1300004"])

    def test_pdf_corregido_cambia_huella_y_abre_conflicto(self):
        self.poner("1300001", "1300002", "1300003")
        self.procesar()
        (self.pdf / "1300001.pdf").write_bytes(b"%PDF-1.7 correccion")
        r = lote.procesar(
            self.archivo, self.pdf, self.salida, leer_pdf=lambda url: texto(url).replace("339500", "349500")
        )
        self.assertEqual(r["2018-03"]["pedimento"]["intentos"], 1)
        self.assertEqual(r["2018-03"]["pedimento"]["conflictos"], 1)
        self.assertNotIn("1300001", self.ubicados("2018-03"))
        marzo = self.salida / "2018-03"
        versiones = list((marzo / "lecturas").glob("1300001*.json"))
        self.assertEqual(
            {json.loads(f.read_text())["candidato"]["este"] for f in versiones}, {339500, 349500}
        )
        self.procesar()
        self.assertEqual(dudosos(marzo)["avisos"][0]["motivo"], "conflicto")

    def test_ilegible_y_retirado_quedan_sin_leer(self):
        self.poner("1300001")
        paginas = [
            SimpleNamespace(extract_text=lambda: texto("1300001.pdf")),
            SimpleNamespace(extract_text=lambda: " "),
        ]
        simulado = SimpleNamespace(PdfReader=lambda _: SimpleNamespace(pages=paginas))
        with patch.dict(sys.modules, {"pypdf": simulado}):
            r = lote.procesar(self.archivo, self.pdf, self.salida)
        self.assertEqual(r["2018-03"]["pedimento"]["errores"], 1)
        self.assertEqual(self.ubicados("2018-03"), [])
        self.assertEqual(self.procesar()["2018-03"]["pedimento"]["intentos"], 1)
        self.assertEqual(self.ubicados("2018-03"), ["1300001"])
        (self.pdf / "1300001.pdf").unlink()
        self.procesar()
        self.assertEqual(self.ubicados("2018-03"), [])
        self.assertEqual({f["motivo"] for f in dudosos(self.salida / "2018-03")["avisos"]}, {"sin_leer"})

    def test_huella_nueva_invalida_rechazo_anterior(self):
        self.poner("1300001", "1300003")
        lote.procesar(self.archivo, self.pdf, self.salida, leer_pdf=lambda _: "No interpretable")
        self.assertEqual(self.procesar()["2018-03"]["pedimento"]["intentos"], 0)
        (self.pdf / "1300001.pdf").write_bytes(b"%PDF-nueva")
        self.assertEqual(self.procesar()["2018-03"]["pedimento"]["intentos"], 1)
        self.assertEqual(self.ubicados("2018-03"), ["1300001"])

    def test_cobertura(self):
        inventario = self.raiz / "inventario.csv"
        inventario.write_text("fecha,edicion\n2017-07-03,41000\n2018-03-05,41800\n2018-03-19,41810\n")
        ediciones = []
        for ruta in sorted((self.archivo / "ediciones").glob("*.json")):
            ediciones.append(
                dict(
                    **json.loads(ruta.read_text())["ediciones"][0],
                    archivo="ediciones/" + ruta.name,
                    sha256=hashlib.sha256(ruta.read_bytes()).hexdigest(),
                )
            )
        (self.archivo / "catalogo.json").write_text(
            json.dumps(
                dict(
                    version=1,
                    fuente="bom-cl",
                    primera="2018-03-05",
                    actualizado="2018-04-02",
                    totalEdiciones=3,
                    totalAvisos=4,
                    ediciones=ediciones,
                )
            )
        )
        self.assertEqual(
            lote.cobertura(self.archivo, inventario),
            {
                "2017": dict(ediciones=1, con_indice=0, faltantes=1, adicionales=0, avisos=0),
                "2018": dict(ediciones=2, con_indice=2, faltantes=0, adicionales=1, avisos=4),
            },
        )
        self.assertEqual(lote.cobertura(self.archivo)["2018"]["con_indice"], 3)
        archivo = self.archivo / ediciones[0]["archivo"]
        archivo.write_bytes(archivo.read_bytes() + b" ")
        with self.assertRaisesRegex(ValueError, "huella"):
            lote.cobertura(self.archivo, inventario)


if __name__ == "__main__":
    unittest.main()
