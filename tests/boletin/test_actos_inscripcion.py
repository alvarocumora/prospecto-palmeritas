"""Actos de prueba redactados para estos casos, con atributos públicos de Inca de Oro."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
from actos_inscripcion import cotejar, extraer

MINA = (
    "Concesión minera denominada “HITAN 5”, ubicada en la comuna de Diego de Almagro, "
)
ASIENTO = (
    "inscrita a fojas 1.763 N° 1.232 del registro de descubrimientos del año 1998."
)
ATRIBUTOS = dict(
    NOMBRE="HITAN 5",
    COMUNA="DIEGO DE ALMAGRO",
    FOJAS="1763",
    NRO_INSCRIPCION="1232",
    ANO_INSCRIPCION="1998",
    ID_CONCESION="147785",
)
VISTAS = [dict(ATRIBUTOS, _vista=v) for v in ("PSAD56_19", "WGS84")]


class PruebaActos(unittest.TestCase):
    def test_asiento_completo(self):
        datos = extraer(MINA + ASIENTO)
        self.assertEqual(
            cotejar(datos, VISTAS),
            dict(estado="unico", comuna="DIEGO DE ALMAGRO", id_concesion="147785"),
        )
        self.assertEqual(
            datos,
            extraer(
                MINA.replace("“", "").replace("”", "")
                + ASIENTO.replace("1.763", "01763")
            ),
        )

    def test_no_acepta_domicilio_ni_tribunal(self):
        texto = (
            "Concesión minera denominada “HITAN 5”, con domicilio en la comuna de Diego de Almagro, "
            + ASIENTO
        )
        self.assertNotIn("comuna", extraer(texto))
        self.assertNotIn(
            "comuna", extraer("Juzgado de la comuna de Diego de Almagro, " + ASIENTO)
        )

    def test_sin_asiento(self):
        datos = extraer(MINA + "causa rol V-123-1998.")
        self.assertEqual(
            cotejar(datos, VISTAS), dict(estado="candidato_sin_inscripcion")
        )
        self.assertEqual(cotejar(datos, VISTAS[:1]), dict(estado="discordante"))
        self.assertEqual(
            cotejar(datos, VISTAS + [dict(ATRIBUTOS, ID_CONCESION="32")]),
            dict(estado="ambiguo"),
        )
        self.assertEqual(
            cotejar(datos, [VISTAS[0], dict(VISTAS[1], FOJAS="1")]),
            dict(estado="discordante"),
        )

    def test_discrepancias(self):
        datos = extraer(MINA + ASIENTO)
        for campo in (
            "NOMBRE",
            "COMUNA",
            "FOJAS",
            "NRO_INSCRIPCION",
            "ANO_INSCRIPCION",
        ):
            otras = [VISTAS[0], dict(VISTAS[1], **{campo: "OTRA"})]
            self.assertEqual(cotejar(datos, otras), dict(estado="discordante"))
        self.assertEqual(
            cotejar(datos, VISTAS + [dict(ATRIBUTOS, ID_CONCESION="32")]),
            dict(estado="ambiguo"),
        )

    def test_no_mezcla_asientos(self):
        for texto in (
            MINA + ASIENTO + " FS. 100",
            MINA + ASIENTO + " " + ASIENTO.replace("1998", "1999"),
            MINA + ASIENTO + " " + MINA.replace("5", "6"),
            MINA + ASIENTO.replace("N°", "VTA. N°"),
            MINA + ASIENTO.replace("1998", "1998/1999"),
        ):
            self.assertEqual(extraer(texto), {})

    def test_nombre_exacto_con_enie_y_tilde(self):
        datos = extraer(MINA.replace("HITAN 5", "PEÑA AZÚL"))
        self.assertEqual(datos["nombre"], "PEÑA AZÚL")
        for nombre, estado in [
            ("PEÑA AZÚL", "candidato_sin_inscripcion"),
            ("PENA AZUL", "sin_coincidencia"),
        ]:
            self.assertEqual(
                cotejar(datos, [dict(v, NOMBRE=nombre) for v in VISTAS])["estado"],
                estado,
            )

    def test_redacciones_prorrogas(self):
        terreno = (
            "Concesión de exploración denominada “HITAN 5” con una superficie de 100 hectáreas, "
            "situada en la Región de Atacama, Provincia de Chañaral, comuna de Diego de Almagro, "
            "titular con domicilio en la comuna de Santiago, "
        )
        for registro in (
            "a fojas 1763, bajo el N°1232, del Registro de Descubrimientos del Conservador de Minas de Chañaral, correspondiente al año 1998.",
            "a fojas 1763 N°1232 del Registro de Descubrimientos del Conservador de Minas de Chañaral, con fecha 12 de enero de 1998.",
            "a fojas 1763 N°1232 del año 1998 del Registro de Descubrimientos.",
        ):
            self.assertEqual(extraer(terreno + registro), extraer(MINA + ASIENTO))
