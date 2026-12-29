"""Contrastes locales del acceso asistido a TGR."""

from pathlib import Path
import sys
import unittest
from unittest.mock import call, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import patentes_tgr as tgr

ROL = "03102U072-K"
FILA = dict(
    NUMERO_ROL="03102U072", DV_ROL="K", COMUNA="DIEGO DE ALMAGRO", ID_CONCESION="12"
)
MENU = f'<a href="{tgr.CERTIFICADO}"></a><a href="{tgr.TRAMITE}"></a>'.encode()


class Patentes(unittest.TestCase):
    def test_formato_sin_perder_ceros(self):
        ficha = tgr.ficha(ROL.lower(), 2026)
        self.assertEqual((ficha["rol"], ficha["dv"]), ("03102U072", "K"))
        self.assertEqual(ficha["patente"], "sin_verificar")

    @patch.object(tgr, "consultar")
    def test_rechaza_entradas_invalidas_antes_de_consultar(self, consultar):
        for rol in (None, "V-123-2026", "03102U072", ROL + "?x=1", "03102U072-X"):
            with self.assertRaises(ValueError):
                tgr.consulta(rol, 2026)
        for periodo in ("2026", 2026.0, None, 1, True):
            with self.assertRaises(ValueError):
                tgr.consulta(ROL, periodo)
        consultar.assert_not_called()

    @patch.object(tgr, "consultar", return_value=[FILA, FILA])
    @patch.object(tgr, "leer", side_effect=[MENU, tgr.RUTA_FORMULARIO])
    def test_tgr_recibe_solo_rutas_publicas(self, leer, consultar):
        datos = tgr.consulta(ROL, 2026)
        consultar.assert_called_once_with(["03102U072"])
        self.assertEqual(leer.call_args_list, [call(tgr.PORTAL), call(tgr.FORMULARIOS)])
        self.assertEqual(datos["tgr"]["estado"], "consulta_humana_requerida")
        self.assertEqual(datos["patente"], "sin_verificar")
        self.assertEqual(datos["periodo"], 2026)

    @patch.object(tgr, "leer")
    @patch.object(
        tgr,
        "consultar",
        side_effect=[
            [],
            [FILA | dict(DV_ROL="1")],
            [FILA, FILA | dict(ID_CONCESION="2")],
            TimeoutError(),
        ],
    )
    def test_sin_atribucion_unica_se_detiene(self, consultar, leer):
        for estado in (
            "sin_coincidencia",
            "discordante",
            "solo_comuna",
            "catastro_no_disponible",
        ):
            datos = tgr.consulta(ROL, 2026)
            self.assertEqual(datos["catastro"]["estado"], estado)
            self.assertEqual(datos["tgr"], {"estado": "revisar_catastro"})
            self.assertEqual(datos["patente"], "sin_verificar")
        leer.assert_not_called()

    @patch.object(tgr, "consultar", return_value=[FILA])
    @patch.object(
        tgr,
        "leer",
        side_effect=[b"human verification", MENU, b"formulario nuevo", TimeoutError()],
    )
    def test_fuente_interrumpida_o_cambiada(self, leer, consultar):
        for estado in ("revisar_enlaces", "revisar_enlaces", "fuente_no_disponible"):
            datos = tgr.consulta(ROL, 2026)
            self.assertEqual(datos["tgr"], {"estado": estado})
            self.assertEqual(datos["patente"], "sin_verificar")
