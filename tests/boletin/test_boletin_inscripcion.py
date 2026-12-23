"""Formas sintéticas sin documentos, titulares ni consultas externas."""
import unittest
from pathlib import Path
from runpy import run_path


inscripcion = run_path(str(Path(__file__).resolve().parents[2] / "scripts" / "boletin_inscripcion.py"))["inscripcion"]

TERRENO = ("Terrenos abiertos e incultos, ubicados en la comuna de Río Claro, "
           "provincia de Parque, región de las Palmas,")
TRIBUNAL = "Juzgado: 3° Juzgado de Letras de Villa Alta. Causa rol: V-502-2025."
REGISTRO = "Registro de Descubrimiento de Minas del año 2.026"
TEXTO = (
    f"F8. Edición 2027. FS. 123 Vta. N°.88 Pedimento minero. Domicilio en la comuna de Villa Sur, "
    f"provincia de Parque, región de las Palmas, {TERRENO} {TRIBUNAL} Resolución. "
    f"{TRIBUNAL} Fs.123 vta. No88 del {REGISTRO}."
)


class InscripcionTests(unittest.TestCase):
    def test_domicilio_distinto_vuelta_y_ano_del_asiento(self):
        self.assertEqual(inscripcion(TEXTO), {
            "comuna": "RIO CLARO", "causa": "V-502-2025", "juzgado": "3", "sede": "VILLA ALTA",
            "fojas": "123", "vuelta": True, "numero": "88", "anio": "2026",
        })

    def test_fojas_con_miles_y_provincia_coincidente(self):
        texto = ("Fojas 1.650 N° 1.010 Pedimento. En terrenos abiertos e incultos de la comuna y "
                 "provincia de Ñuble, región de Campo, "
                 f"{TRIBUNAL} {TRIBUNAL.replace('Alta.', 'Alta')} "
                 "Fojas 1650 N°1010, Registro de Descubrimientos, año 2024.")
        self.assertEqual(inscripcion(texto), {
            "comuna": "NUBLE", "causa": "V-502-2025", "juzgado": "3", "sede": "VILLA ALTA",
            "fojas": "1650", "vuelta": False, "numero": "1010", "anio": "2024",
        })

    def test_no_infiere_ano_de_causa_publicacion_o_fecha_suelta(self):
        for final in ["", "Registro de Descubrimientos", "Registro de cabecera Descubrimiento de Minas del año 2026",
                      "Registro de Descubrimientos, año 2026/7"]:
            with self.subTest(final=final):
                self.assertNotIn("anio", inscripcion(TEXTO.replace(REGISTRO, final)))

    def test_cabecera_oficial_intercalada_en_el_asiento(self):
        cabecera = ("DIARIO OFICIAL DE LA REPÚBLICA DE CHILE Núm. 44.123 Martes 2 de Junio de 2026 "
                    "Página 2 de 2 CVE 1234567 | Director: Ejemplo. Para verificar la autenticidad de "
                    "una representación impresa del mismo, ingrese este código en el sitio web www.diarioficial.cl")
        texto = TEXTO.replace("Registro de ", f"Registro de {cabecera} ")
        self.assertEqual(inscripcion(texto)["anio"], "2026")
        self.assertNotIn("anio", inscripcion(texto.replace("diarioficial.cl", "ejemplo.cl")))

    def test_descarta_menciones_contradictorias_o_cortadas(self):
        for antes, despues in [
            ("FS. 123", "FS. 124"), ("N°.88", "N°.8.8"), ("No88", "No88-1"),
            ("No88", "No89"), ("Vta.", ""), ("V-502-2025", "V-503-2025"),
            ("V-502-2025", "V-502-2025-1"), ("3°", "4°"), ("Villa Alta", "Villa Baja"),
            (TRIBUNAL, ""), (TERRENO, ""), ("Pedimento", "Mensura"),
        ]:
            with self.subTest(antes=antes, despues=despues):
                self.assertIsNone(inscripcion(TEXTO.replace(antes, despues, 1)))
        for extra in [TERRENO, "Causa rol: V-1-2025", "Fojas ilegibles",
                      "Registro de Descubrimientos, año 2024"]:
            with self.subTest(extra=extra):
                self.assertIsNone(inscripcion(TEXTO + " " + extra))

    def test_no_asigna_rol_solo_ni_datos_incompletos(self):
        for texto in [None, 123, "", "Pedimento. " + TRIBUNAL, TEXTO.replace("Fs.123 vta. No88", "")]:
            self.assertIsNone(inscripcion(texto))
