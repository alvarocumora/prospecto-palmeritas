"""Ensayo con una rama efímera de avisos ficticios. Sin conexión ni datos de usuario."""

import csv
import hashlib
import json
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import unittest

if __package__:
    from . import historico as h
else:
    import historico as h


def guardar(path, value):
    raw = (json.dumps(value, ensure_ascii=False) + "\n").encode()
    path.write_bytes(raw)
    return hashlib.sha256(raw).hexdigest()


def aviso(cve, fecha, numero):
    return dict(
        cve=cve,
        fecha=fecha,
        tipo="pedimento",
        nombre="Ensayo",
        region="Atacama",
        provincia="Copiapó",
        pdf="https://www.diariooficial.interior.gob.cl/publicaciones/"
        + fecha.replace("-", "/")
        + "/"
        + numero
        + "/07/"
        + cve
        + ".pdf",
    )


GEO = dict(datum="PSAD56", huso=19, este=360000, norte=6960000, ancho=2000, alto=1000, ha=200)


class Historico(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.base = Path(t.name)
        self.datos = self.base / "datos"
        (self.datos / "ediciones").mkdir(parents=True)
        self.inventario = self.base / "indice.csv"
        self.inventario.write_text("fecha,edicion\n2017-07-03,41798\n2017-07-10,41804\n")
        self.cmd("init", "-q")
        self.primera = aviso("1234510", "2017-07-03", "41798")
        self.otra = aviso("1234511", "2017-07-03", "41798")
        self.adicional = aviso("1234512", "2017-07-11", "41805")
        self.crear_archivo()
        self.ventana(self.primera["fecha"])
        self.lectura(GEO)
        self.commit()

    def cmd(self, *args):
        return subprocess.check_output(["git", "-C", str(self.datos), *args])

    def commit(self):
        self.cmd("add", ".")
        self.cmd(
            "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-q", "-m", "ensayo"
        )

    def crear_archivo(self):
        ediciones = []
        for n, avisos in [("41798", [self.primera, self.otra]), ("41805", [self.adicional])]:
            fecha = avisos[0]["fecha"]
            e = dict(numero=n, fecha=fecha, cantidad=len(avisos))
            ruta = f"ediciones/{fecha}-{n}.json"
            sha = guardar(
                self.datos / ruta,
                dict(version=1, fuente="bom-cl", actualizado=fecha, ediciones=[e], avisos=avisos),
            )
            ediciones.append(dict(**e, archivo=ruta, sha256=sha))
        guardar(
            self.datos / "catalogo.json",
            dict(
                version=1,
                fuente="bom-cl",
                primera="2017-07-03",
                actualizado="2017-07-11",
                totalEdiciones=2,
                totalAvisos=3,
                ediciones=ediciones,
            ),
        )

    def ventana(self, fecha):
        numero = "41798" if fecha == "2017-07-03" else "41805"
        datos = (self.datos / "ediciones" / f"{fecha}-{numero}.json").read_bytes()
        (self.datos / "recientes.json").write_bytes(datos)

    def lectura(self, geo):
        a = {k: self.primera[k] for k in ["cve", "fecha", "pdf"]}
        guardar(
            self.datos / "pedimentos-utm.json",
            dict(
                version=1,
                fuente="bom-cl-pdf",
                actualizado="2017-07-11",
                candidatos=[] if geo is None else [dict(**a, candidato=geo)],
            ),
        )

    def construir(self, nombre="salida"):
        return h.construir(self.datos, self.inventario, self.base / nombre)

    def test_inventario_oficial_recortado_no_acredita_cobertura(self):
        self.inventario = self.base / h.INVENTARIO.name
        self.inventario.write_text("fecha,edicion\n2017-07-03,41798\n")
        with self.assertRaisesRegex(ValueError, "Inventario oficial alterado"):
            self.construir()
        self.assertFalse((self.base / "salida").exists())

    def test_no_recupera_retirados_si_falta_una_edicion_en_la_cabecera(self):
        self.ventana("2017-07-11")
        ruta = self.datos / "recientes.json"
        datos = json.loads(ruta.read_bytes())
        datos["avisos"].extend([self.primera, self.otra])
        guardar(ruta, datos)
        self.lectura(None)
        self.commit()
        with self.assertRaisesRegex(ValueError, "ventana móvil"):
            self.construir()

    def test_ventana_con_mismo_total_y_cve_distinto(self):
        ruta = self.datos / "recientes.json"
        datos = json.loads(ruta.read_bytes())
        datos["avisos"][0] = aviso("1234515", "2017-07-03", "41798")
        guardar(ruta, datos)
        self.lectura(None)
        self.commit()
        with self.assertRaisesRegex(ValueError, "Identidad"):
            self.construir()

    def test_indice_y_repeticion(self):
        info = self.construir()
        self.assertEqual(
            (info["cotejadas"], info["pendientes"], info["adicionales"], info["avisos"]), (1, 1, 1, 3)
        )
        self.assertFalse(info["disponibilidad_acreditada"])
        self.assertEqual(info, self.construir("otra"))
        with self.assertRaises(ValueError):
            self.construir()
        with (self.base / "salida/ediciones_pendientes.csv").open(encoding="utf-8-sig") as f:
            self.assertEqual(list(csv.reader(f))[1:], [["2017-07-10", "41804"]])

    def test_salida_real_de_ventana_conserva_candidato(self):
        self.ventana("2017-07-11")
        self.lectura(None)
        self.commit()
        self.assertEqual(self.construir()["referencias_recuperadas"], 1)

    def test_retiro_en_ventana_no_resucita(self):
        self.lectura(None)
        self.commit()
        r = self.construir()
        self.assertEqual(r["por_tipo"]["pedimento"]["conflicto"], 1)
        self.assertEqual(r["referencias_recuperadas"], 0)

    def test_cambio_entre_lecturas(self):
        self.lectura(dict(GEO, este=365000))
        self.commit()
        self.assertEqual(self.construir()["por_tipo"]["pedimento"]["conflicto"], 1)

    def test_sin_datum_no_genera_geometria(self):
        datos = {k: v for k, v in GEO.items() if k not in ("huso", "datum")}
        guardar(
            self.datos / "pedimentos-tramites.json",
            dict(version=1, fuente="bom-cl-tramites", avisos={self.otra["cve"]: {"sin_datum": datos}}),
        )
        self.commit()
        self.assertEqual(self.construir()["por_tipo"]["pedimento"]["sin_datum"], 1)
        db = sqlite3.connect(self.base / "salida/historico.sqlite")
        self.addCleanup(db.close)
        r = db.execute(
            "SELECT candidato,comuna,provincia FROM pendientes WHERE estado='sin_datum'"
        ).fetchone()
        self.assertEqual(r, (None, None, "Copiapó"))

    def test_archivo_manipulado_o_incompleto(self):
        self.construir("valido")
        p = self.datos / "ediciones/2017-07-03-41798.json"
        p.write_bytes(p.read_bytes() + b" ")
        self.commit()
        with self.assertRaisesRegex(ValueError, "huella"):
            self.construir()
        self.assertFalse((self.base / "salida").exists())
        self.assertTrue((self.base / "valido/historico.sqlite").exists())

    def test_area_incoherente_detiene_copia(self):
        self.lectura(dict(GEO, ha=250))
        self.commit()
        with self.assertRaises(ValueError):
            self.construir()

    def test_inventario_con_edicion_repetida(self):
        with self.inventario.open("a") as f:
            f.write("2017-07-10,41804\n")
        with self.assertRaises(sqlite3.IntegrityError):
            self.construir()

    def test_cve_repetido_entre_ediciones(self):
        self.adicional = aviso(self.primera["cve"], "2017-07-11", "41805")
        self.crear_archivo()
        self.commit()
        with self.assertRaises(sqlite3.IntegrityError):
            self.construir()

    def test_pdf_ajeno(self):
        self.adicional["pdf"] = "https://example.invalid/1234512.pdf"
        self.crear_archivo()
        self.commit()
        with self.assertRaises(ValueError):
            self.construir()
