import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import boletin_actos as actos

ROL = "031020847-7"
FILA = dict(
    NUMERO_ROL="031020847", DV_ROL="7", ID_CONCESION="557326", COMUNA="DIEGO DE ALMAGRO"
)
URL = "https://www.diariooficial.interior.gob.cl/publicaciones/2026/12/29/44635/07/1234567.pdf"


class Cruce(unittest.TestCase):
    def test_concesion_en_dos_vistas(self):
        r = actos.ubicar(ROL, [FILA, FILA])
        self.assertEqual(
            r, dict(estado="unico", id_concesion="557326", comuna="DIEGO DE ALMAGRO")
        )

    def test_ambiguedad(self):
        self.assertEqual(
            actos.ubicar(ROL, [FILA, FILA | dict(ID_CONCESION="22")]),
            dict(estado="solo_comuna", comuna="DIEGO DE ALMAGRO"),
        )
        for cambio in (dict(DV_ROL="K"), dict(COMUNA="COPIAPÓ"), dict(COMUNA=None)):
            self.assertNotIn("comuna", actos.ubicar(ROL, [FILA, FILA | cambio]))
        self.assertEqual(actos.ubicar(ROL, []), dict(estado="sin_coincidencia"))

    def test_vista_truncada(self):
        with patch.object(
            actos,
            "leer",
            side_effect=[
                b'{"features":[]}',
                b'{"features":[],"exceededTransferLimit":true}',
            ],
        ):
            with self.assertRaises(ValueError):
                actos.consultar({"031020847"})

    @patch("time.sleep")
    def test_indice(self, pausa):
        enlace = f'<a href="{URL}?x=1">CVE-1234567</a>'
        portada = (
            enlace + '<a href="?subseccion=7112">Prórrogas Concesión de Exploración</a>'
        )

        def leer(url):
            return ((enlace * 2) if "subseccion" in url else portada).encode()

        self.assertEqual(
            actos.indice("2026-12-29", "44635", leer), {"1234567": ("prorroga", URL)}
        )
        for malo in (
            enlace.replace("CVE-1234567", "CVE-7654321"),
            enlace.replace("/44635/", "/44636/"),
            enlace.replace("www.", "otra."),
            "",
        ):
            with self.assertRaises(ValueError):
                actos.indice(
                    "2026-12-29",
                    "44635",
                    lambda u: (malo if "subseccion" in u else portada).encode(),
                )

    def test_rol_minero(self):
        self.assertEqual(actos.extraer("ROL NACIONAL N° 03102-0847-7"), {ROL})
        self.assertEqual(actos.extraer("ROL MINERO 03102-U072-K"), {"03102U072-K"})
        for s in (
            "ROL V-123-2025",
            "ROL: 031020847-7",
            "RUT 12345678-9",
            "ROL NACIONAL 03102-0847",
        ):
            self.assertFalse(actos.extraer(s))

    @patch("time.sleep")
    @patch.object(actos, "consultar", return_value=[FILA])
    @patch.object(actos, "documento")
    def test_remate_y_errores(self, documento, consulta, pausa):
        texto = "ROL NACIONAL N° 03102-0847-7"
        documento.side_effect = [
            ("a" * 64, texto),
            ("b" * 64, texto + " Y 03102-1234-1"),
            ("c" * 64, "ROL V-1-2020"),
            ValueError(),
        ]
        avisos = {str(i): ("remate", URL) for i in range(4)}
        filas = actos.procesar("2026-12-29", "44635", avisos)["avisos"]
        consulta.assert_called_once_with(["031020847"])
        self.assertEqual(
            [f["estado"] for f in filas],
            ["unico", "varios_roles", "sin_rol_explicito", "pdf_no_verificado"],
        )
        for f in filas:
            self.assertEqual(f["patente"], "sin_verificar")
            self.assertNotIn("texto", f)
        for f in filas[1:]:
            self.assertNotIn("comuna", f)

    @patch("time.sleep")
    def test_cuatro_tipos(self, pausa):
        for sub, nombre, tipo in (
            ("7105", "Renuncias de Concesión Minera", "renuncia"),
            ("7107", "Nómina Concesiones para Remate", "remate"),
            ("7112", "Prórrogas Concesión de Exploración", "prorroga"),
            ("7999", "Extractos de Sentencias", "sentencia"),
        ):
            enlace = f'<a href="{URL}">CVE-1234567</a>'
            portada = enlace + f'<a href="?subseccion={sub}">{nombre}</a>'
            datos = actos.indice(
                "2026-12-29",
                "44635",
                lambda u: (enlace if "subseccion" in u else portada).encode(),
            )
            self.assertEqual(datos["1234567"], (tipo, URL))

    @patch("time.sleep")
    @patch.object(actos.catastro, "validar", side_effect=lambda filas, v: filas)
    @patch.object(actos.catastro, "consultar")
    @patch.object(actos, "documento")
    def test_rescate_sin_publicar_identificadores_del_texto(
        self, pdf, consultar, validar, pausa
    ):
        texto = (
            'CONCESION MINERA DENOMINADA "HITAN 5", UBICADA EN LA COMUNA DE DIEGO DE ALMAGRO, '
            "INSCRITA A FOJAS 1763 N° 1232 DEL REGISTRO DE DESCUBRIMIENTOS DEL ANO 1998."
        )
        pdf.return_value = ("a" * 64, texto)
        atributos = dict(
            NOMBRE="HITAN 5",
            COMUNA="DIEGO DE ALMAGRO",
            FOJAS="1763",
            NRO_INSCRIPCION="1232",
            ANO_INSCRIPCION="1998",
            ID_CONCESION="147785",
        )
        consultar.return_value = [{"attributes": atributos}]

        def leer(tipo):
            return actos.procesar("2026-12-29", "44635", {"1234567": (tipo, URL)})[
                "avisos"
            ][0]

        self.assertNotIn("comuna", leer("remate"))
        consultar.assert_not_called()
        r = leer("prorroga")
        self.assertEqual(r["id_concesion"], "147785")
        self.assertNotIn("HITAN", str(r))
        self.assertEqual(r["patente"], "sin_verificar")
        consultar.side_effect = [
            [{"attributes": atributos}],
            TimeoutError(),
            TimeoutError(),
            TimeoutError(),
        ]
        r = leer("renuncia")
        self.assertEqual(r["estado"], "catastro_pendiente")
        self.assertNotIn("comuna", r)

    @patch("time.sleep")
    def test_reintentos(self, pausa):
        from unittest.mock import Mock
        from urllib.error import HTTPError

        def error(codigo):
            return HTTPError("https://example.org", codigo, "", {}, None)

        consulta = Mock(side_effect=[error(500), TimeoutError(), b"ok"])
        self.assertEqual(actos.reintentar(consulta), b"ok")
        self.assertEqual(consulta.call_count, 3)
        for codigo, cantidad in [(503, 3), (403, 1), (429, 1)]:
            intento = Mock(side_effect=error(codigo))
            with self.assertRaises(HTTPError):
                actos.reintentar(intento)
            self.assertEqual(intento.call_count, cantidad)
