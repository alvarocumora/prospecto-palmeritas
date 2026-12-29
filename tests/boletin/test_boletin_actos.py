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
