"""Pruebas sin red de la proyección pública del respaldo Git."""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import boletin_utm as utm

HOY, AYER = "2025-05-14", "2025-05-13"
BASE = "https://www.diariooficial.interior.gob.cl/publicaciones/"


def texto(url):
    return (f"CVE {Path(url).stem} PEDIMENTO Punto medio UTM Norte: 6446000 metros Este: 339500 metros "
            "Rectángulo Norte a Sur de 1000 metros Este a Oeste de 3000 metros 300 hectáreas "
            "PSAD56 Huso 19 Sur. Titular omitido")


class PruebaUTM(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.raiz = Path(tmp.name).resolve()
        self.indice = self.raiz / "recientes.json"
        self.salida = self.raiz / "pedimentos-utm.json"
        self.ediciones, self.avisos = [], []
        for numero, fecha, tipos in [("44000", HOY, ["pedimento", "manifestacion", "pedimento"]),
                                     ("43999", AYER, ["pedimento"])]:
            self.ediciones.append(dict(numero=numero, fecha=fecha, cantidad=len(tipos)))
            for tipo in tipos:
                cve = str(1234567 + len(self.avisos))
                pdf = f"{BASE}{fecha.replace('-', '/')}/{numero}/07/{cve}.pdf"
                self.avisos.append(dict(cve=cve, tipo=tipo, fecha=fecha, pdf=pdf,
                                        nombre="Prueba", region="Coquimbo", provincia="Choapa"))
        self.escribir()

    def escribir(self):
        self.indice.write_text(json.dumps(dict(version=1, fuente="bom-cl", actualizado=HOY,
                                              ediciones=self.ediciones, avisos=self.avisos)))

    def generar(self, *args, leer=texto, **kwargs):
        return utm.generar(self.raiz, *args, leer_pdf=leer, pausa=lambda _: None, **kwargs)

    def test_solo_pedimentos_y_sin_reprocesar(self):
        indice = self.indice.read_bytes()
        self.assertEqual(self.generar(limite=1)["nuevos"], 1)
        archivo = json.loads(self.salida.read_text())
        aviso = self.avisos[0]
        self.assertEqual(archivo, dict(version=1, fuente="bom-cl-pdf", actualizado=HOY, candidatos=[
            dict(cve=aviso["cve"], fecha=HOY, pdf=aviso["pdf"],
                 candidato=dict(datum="PSAD56", huso=19, este=339500, norte=6446000,
                                ancho=3000, alto=1000, ha=300))]))
        self.assertEqual(self.generar()["intentos"], 1)
        self.assertEqual(self.generar(AYER, "43999")["candidatos"], 3)
        previo = self.salida.read_bytes()
        self.assertEqual(self.generar()["intentos"], 0)
        self.assertEqual(self.salida.read_bytes(), previo)
        self.assertEqual(self.indice.read_bytes(), indice)
        self.ediciones.pop()
        self.avisos.pop()
        self.escribir()
        self.assertEqual(self.generar()["candidatos"], 2)

    def test_atraso_lee_una_vez_lo_anterior_y_recuerda_lo_rechazado(self):
        malo = lambda url: texto(url) if url != self.avisos[3]["pdf"] else texto(url).replace("PSAD56", "")
        self.assertEqual(self.generar(leer=malo, atraso=5)["intentos"], 3)
        self.assertEqual(json.loads((self.raiz / "pedimentos-revisados.json").read_text())["cves"], [self.avisos[3]["cve"]])
        self.assertEqual(self.generar(leer=malo, atraso=5)["intentos"], 0)
        # Un lector que reconoce más redacciones vuelve a leer lo rechazado.
        with patch("boletin_utm.LECTOR", utm.LECTOR + 1):
            self.assertEqual(self.generar(atraso=5)["nuevos"], 1)

    def test_atraso_respeta_tanda_y_plazo(self):
        self.assertEqual(self.generar(atraso=0)["intentos"], 2)
        self.assertEqual(self.generar(atraso=5, plazo=0)["intentos"], 0)
        self.assertFalse((self.raiz / "manifestaciones-utm.json").exists())

    def test_manifestaciones_en_su_propio_archivo(self):
        def acta(url):
            return (f"CVE {Path(url).stem} MANIFESTACION Punto de interés: coordenadas UTM Norte 6.453.230,00 metros y "
                    "Este 302.650,00 metros, Datum Provisorio Sudamericano La Canoa de 1956, Huso 19. 208 pertenencias "
                    "de 1 hectárea de superficie cada una, con un total de 208 hectáreas. Rectángulo imaginario cuyas "
                    "diagonales se cortan en el punto de interés, orientación Norte-Sur ;U.T.M. miden 1.600 metros y "
                    "Este-Oeste U.T.M. miden 1.300 metros")

        self.assertEqual(self.generar(leer=acta, tipo="manifestacion")["nuevos"], 1)
        archivo = json.loads((self.raiz / "manifestaciones-utm.json").read_text())
        self.assertEqual(archivo["fuente"], "bom-cl-pdf-manifestaciones")
        self.assertEqual(archivo["candidatos"][0]["candidato"], dict(
            datum="PSAD56", huso=19, este=302650, norte=6453230, ancho=1300, alto=1600, ha=208))
        self.assertFalse(self.salida.exists())
        for otro, cambio in (("Rectángulo", "Polígono"), ("total de 208", "total de 209")):
            sin = lambda url: acta(url).replace(otro, cambio)
            (self.raiz / "manifestaciones-utm.json").unlink()
            self.assertEqual(self.generar(leer=sin, tipo="manifestacion")["nuevos"], 0)

    def test_guarda_tramite_y_no_inventa_el_datum(self):
        def acta(url):
            return (texto(url) + " CAUSA ROL: V-20-2025 CERTIFICO: Que el pedimento fue presentado con fecha "
                    "02 de mayo de 2025. Firma, 3 de mayo de 2025")

        self.generar(leer=lambda url: acta(url).replace("PSAD56 Huso 19 Sur", ""))
        fichas = json.loads((self.raiz / "pedimentos-tramites.json").read_text())["avisos"]
        cve = self.avisos[0]["cve"]
        self.assertEqual(fichas[cve], dict(causa="V-20-2025", presentado="2025-05-02", sin_datum=dict(
            este=339500, norte=6446000, ancho=3000, alto=1000, ha=300)))
        self.assertEqual(json.loads(self.salida.read_text())["candidatos"], [])
        # Con el dato completo pasa al mapa y conserva su trámite.
        self.assertEqual(self.generar(leer=acta)["nuevos"], 2)
        fichas = json.loads((self.raiz / "pedimentos-tramites.json").read_text())["avisos"]
        self.assertEqual(fichas[cve], dict(causa="V-20-2025", presentado="2025-05-02"))

    def test_completa_el_tramite_de_lo_ya_ubicado(self):
        self.generar(atraso=5)
        (self.raiz / "pedimentos-tramites.json").unlink()
        previo = self.salida.read_bytes()
        self.assertEqual(self.generar(atraso=5)["intentos"], 3)
        self.assertEqual(self.salida.read_bytes(), previo)
        self.assertEqual(self.generar(atraso=5)["intentos"], 0)

    def test_mensuras_en_su_propio_archivo(self):
        for a in self.avisos:
            a["tipo"] = "mensura"
        self.escribir()

        def acta(url):
            return (f"CVE {Path(url).stem} SOLICITA MENSURA de 5 pertenencias de 1 hectárea cada una. Datum La Canoa 1956, huso 19. "
                    "Vértice Norte Este L1 6.544.698,00 320.156,00 L2 6.544.698,00 320.256,00 L3 6.544.198,00 320.256,00 "
                    "L4 6.544.198,00 320.156,00. CAUSA ROL: V-114-2025")

        self.assertEqual(self.generar(leer=acta, tipo="mensura", atraso=5)["nuevos"], 4)
        archivo = json.loads((self.raiz / "mensuras-utm.json").read_text())
        self.assertEqual(archivo["fuente"], "bom-cl-pdf-mensuras")
        self.assertEqual(archivo["candidatos"][0]["candidato"], dict(datum="PSAD56", huso=19, ha=5.0, vertices=[
            [320156.0, 6544698.0], [320256.0, 6544698.0], [320256.0, 6544198.0], [320156.0, 6544198.0]]))
        fichas = json.loads((self.raiz / "mensuras-tramites.json").read_text())["avisos"]
        self.assertEqual(fichas[self.avisos[0]["cve"]], dict(causa="V-114-2025", v=utm.FICHA))
        self.assertEqual(self.generar(leer=acta, tipo="mensura", atraso=5)["intentos"], 0)
        # Un documento de otro CVE no entra, y uno alterado detiene la publicación.
        (self.raiz / "mensuras-utm.json").unlink()
        resumen = self.generar(leer=lambda _: acta("x/9999999.pdf"), tipo="mensura")
        self.assertEqual(resumen["revisar"], {"Verificar CVE": 3})
        # La cita de la manifestación no lo confunde: manda el membrete.
        cita = lambda url: (f"Boletín Oficial de Minería CVE {Path(url).stem} " + acta(url).split(" ", 2)[2] +
                            " Acompaña Boletín Oficial de Minería, CVE N° 7654321.")
        self.assertEqual(self.generar(leer=cita, tipo="mensura")["nuevos"], 3)
        fichas = json.loads((self.raiz / "mensuras-tramites.json").read_text())["avisos"]
        self.assertEqual(fichas[self.avisos[0]["cve"]]["manifestacion"], "7654321")
        archivo["candidatos"][0]["candidato"]["vertices"][0][0] += 50
        (self.raiz / "mensuras-utm.json").write_text(json.dumps(archivo))
        with self.assertRaises(ValueError):
            self.generar(leer=acta, tipo="mensura")

    def test_dos_lecturas_distintas_no_se_publican(self):
        with patch("boletin_utm.consenso.leer", return_value=(dict(datum="PSAD56"), None)):
            resumen = self.generar()
        self.assertEqual(resumen["revisar"], {"Las dos lecturas no coinciden": 2})
        self.assertEqual(json.loads(self.salida.read_text())["candidatos"], [])

    def test_fallos_y_pendientes(self):
        def falla(url):
            raise TimeoutError()

        def parcial(url):
            return texto(url) if url == self.avisos[0]["pdf"] else falla(url)

        self.assertEqual(self.generar(leer=parcial), dict(intentos=2, errores=1, nuevos=1, candidatos=1))
        copia = self.salida.read_bytes()
        with self.assertRaises(RuntimeError):
            self.generar(leer=falla)
        self.assertEqual(self.salida.read_bytes(), copia)
        for leer in [lambda _: "", lambda _: texto(self.avisos[0]["pdf"]),
                     lambda url: texto(url).replace("PSAD56", "")]:
            self.assertEqual(self.generar(leer=leer)["nuevos"], 0)
            self.assertEqual(self.salida.read_bytes(), copia)
        self.assertEqual(self.generar()["nuevos"], 1)

    def test_diagnostico_solo_en_resumen_sin_inferir_referencia(self):
        sin_ref = lambda url: texto(url).replace("PSAD56 Huso 19 Sur", "Titular omitido")
        resumen = self.generar(leer=sin_ref)
        self.assertEqual(resumen["revisar"], {"Sin datum ni huso reconocibles": 2})
        self.assertNotIn("Titular", json.dumps(resumen))
        self.assertNotIn("revisar", json.loads(self.salida.read_text()))
        self.assertEqual(json.loads(self.salida.read_text())["candidatos"], [])
        self.assertEqual(self.generar()["nuevos"], 2)

    def test_distingue_un_eje_ilegible_de_un_huso_pendiente(self):
        def parcial(url):
            if url == self.avisos[0]["pdf"]:
                return texto(url).replace("339500 metros", "ilegible").replace("PSAD56 Huso 19 Sur", "")
            return texto(url).replace("Huso 19 Sur", "")

        resumen = self.generar(leer=parcial)
        self.assertEqual(resumen["revisar"], {"Verificar coordenada este": 1, "Sin huso reconocible": 1})
        self.assertEqual(sum(resumen["revisar"].values()), resumen["intentos"])
        self.assertEqual(json.loads(self.salida.read_text())["candidatos"], [])
        for privado in ("Titular", "339500", "6446000", "ilegible", "1234567"):
            self.assertNotIn(privado, json.dumps(resumen))

    def test_invalidos_no_descargan_ni_publican(self):
        self.generar()
        previo = self.salida.read_bytes()
        solicitudes = []
        for args in [(HOY,), (AYER, "44000"), ("2025-02-30", "44000")]:
            with self.assertRaises(ValueError):
                self.generar(*args, leer=solicitudes.append)
        self.assertEqual(self.generar("2025-01-01", "43900"), {"fuera_de_ventana": 1})
        original = self.avisos[0]
        for cambio in [dict(pdf=original["pdf"].replace("www.", "otro.")), dict(tipo="mensura"),
                       dict(fecha=AYER), dict(cve="1234999"), self.avisos[2]]:
            self.avisos[0] = {**original, **cambio}
            self.escribir()
            with self.assertRaises(ValueError):
                self.generar(leer=solicitudes.append)
            self.assertEqual(self.salida.read_bytes(), previo)
        self.assertEqual(solicitudes, [])

    def test_rechaza_copia_alterada_y_enlaces(self):
        self.generar()
        raw = json.loads(self.salida.read_text())
        fila = raw["candidatos"][0]
        for f in [fila, {**fila, "cve": "1234999"}, {**fila, "extra": 1},
                  {**fila, "candidato": {**fila["candidato"], "ha": 200}}]:
            corrupto = json.dumps({**raw, "candidatos": [f, fila] if f is fila else [f]})
            self.salida.write_text(corrupto)
            with self.assertRaises(ValueError):
                self.generar()
            self.assertEqual(self.salida.read_text(), corrupto)
        self.salida.unlink()
        self.salida.symlink_to(self.indice)
        with self.assertRaises(ValueError):
            self.generar()

    @patch("boletin_utm.time.sleep")
    @patch("boletin_utm.read_pdf")
    def test_reintento_acotado(self, leer, dormir):
        url = self.avisos[0]["pdf"]
        leer.side_effect = [TimeoutError(), "ok", HTTPError(url, 404, "No disponible", {}, None)]
        self.assertEqual(utm.descargar(url), "ok")
        with self.assertRaises(HTTPError):
            utm.descargar(url)
        dormir.assert_called_once_with(2)
        self.assertEqual(leer.call_count, 3)


    def test_diagnostico_agregado_sin_publicar_documentos_identificadores_ni_medidas(self):
        def ambiguo(url):
            if url == self.avisos[0]["pdf"]:
                return texto(url).replace("Rectángulo", "Polígono") + " Punto medio. Manifestación. Titular confidencial."
            return texto(url).replace("300 hectáreas", "301 hectáreas")

        resumen = self.generar(leer=ambiguo)
        self.assertEqual(resumen["revisar"], {"Tipo de acto o punto medio ambiguo": 1,
                                              "Verificar forma, lados y superficie declarada": 1})
        self.assertEqual(resumen["diagnostico"], {"punto_medio_multiple": 1,
                                                 "mencion_manifestacion": 1,
                                                 "superficie_no_coincide": 1})
        self.assertEqual(resumen["intentos"], 2)
        self.assertEqual(resumen["nuevos"], 0)
        for privado in ("Titular", "confidencial", "339500", "6446000", self.avisos[0]["cve"]):
            self.assertNotIn(privado, json.dumps(resumen))
        salida = json.loads(self.salida.read_text())
        self.assertEqual(salida["candidatos"], [])
        self.assertNotIn("diagnostico", salida)
