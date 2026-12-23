"""Contrastes sintéticos de pedimentos sin red ni base de datos."""
from copy import deepcopy
from datetime import date, timedelta
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import boletin_catastro as cruce

NOMBRE = "PRUEBA XII"
MEDIDAS = dict(north_m=7000000, east_m=400000, height_m=1000, width_m=3000, area_ha=300)
REGISTRO = dict(comuna="COPIAPO", fojas="102", vuelta=False, numero="98", anio="2025")
ANILLO = [[398500, 6999500], [401500, 6999500], [401500, 7000500],
          [398500, 7000500], [398500, 6999500]]
FILA = dict(attributes=dict(NOMBRE=NOMBRE, ID_CONCESION="54321", NUMERO_ROL="03201M001",
                            DV_ROL="0", COMUNA="Copiapó", HECTAREAS=300, TIPO_CONCESION="EXPLORACION",
                            SITUACION_CONCESION="EN TRAMITE", DATUM="PSAD 56", HUSO=19, FOJAS="0102",
                            NRO_INSCRIPCION="0098", ANO_INSCRIPCION="2025"), geometry=dict(rings=[ANILLO]))
CAUSA = "Juzgado: 2° Juzgado de Letras de Copiapó. Causa rol: V-114-2025."
PDF = (f"CVE 1234567 PEDIMENTO Fs. 102 N° 98. Terrenos abiertos e incultos de la comuna y "
       f"provincia de Copiapó, región de Atacama, {CAUSA} Resolución. {CAUSA} "
       "Fojas 102 N° 98 del Registro de Descubrimiento de Minas del año 2025. "
       "Rectángulo de 1.000 metros de orientación Norte-Sur UTM por "
       "3.000 metros en orientación Este-Oeste UTM. Superficie de 300 hectáreas. "
       "Coordenadas UTM del punto medio son las siguientes: Norte 7.000.000,00 metros y "
       "Este 400.000,00. POR LO TANTO. Datos reservados.")


def respuesta(vista, claves, registros):
    return dict(geometryType="esriGeometryPolygon", spatialReference=dict(wkid=cruce.VISTAS[vista]),
                features=[deepcopy(FILA)])


def estado(fila=FILA, registro=REGISTRO, **atributos):
    f = deepcopy(fila)
    f["attributes"].update(atributos)
    return cruce.cotejar(NOMBRE, MEDIDAS, registro, [[f], [dict(FILA, attributes=f["attributes"])]])


class PruebaCruce(unittest.TestCase):
    def test_corrobora_atributos_y_cuatro_vertices(self):
        self.assertEqual(estado(), dict(estado="referencia_corroborada", datum="PSAD56",
                                      huso=19, rol="03201M001-0"))
        for anillo in [ANILLO[::-1], ANILLO[1:] + ANILLO[1:2]]:
            self.assertIn("datum", estado(dict(FILA, geometry=dict(rings=[anillo]))))

    def test_no_inferir_datum_del_servicio_ni_aceptar_eliminados(self):
        for k, v in [("DATUM", "0"), ("DATUM", None), ("DATUM", "WGS84"), ("HUSO", 18),
                     ("FOJAS", "0103"), ("ANO_INSCRIPCION", "2024"), ("NRO_INSCRIPCION", None),
                     ("COMUNA", "Iquique"), ("TIPO_CONCESION", "EXPLOTACION"), ("HECTAREAS", 301),
                     ("SITUACION_CONCESION", "ELIMINADA"), ("ID_CONCESION", None), ("DV_ROL", None),
                     ("ID_CONCESION", "0"), ("NUMERO_ROL", "000000000"),
                     ("NOMBRE", "PRUEBA 12"), ("NOMBRE", "PRUEBA XII A")]:
            with self.subTest(k=k, v=v):
                self.assertFalse({"datum", "huso"}.intersection(estado(**{k: v})))
        for registro in [None, dict(REGISTRO, anio=None)]:
            self.assertEqual(estado(registro=registro)["estado"], "revisar_inscripcion")

    def test_no_aceptar_envolvente_diagonales_huecos_o_desplazamiento(self):
        for rings in [[], [ANILLO, ANILLO], [ANILLO[:4]], [ANILLO[:1] + ANILLO[2:0:-1] + ANILLO[3:]],
                      [[[e+2, n] for e, n in ANILLO]], [[[float("nan"), 1]]*5]]:
            self.assertEqual(estado(dict(FILA, geometry=dict(rings=rings)))["estado"], "revisar_geometria")

    def test_homonimos_y_vistas_discrepantes(self):
        otro = deepcopy(FILA)
        otro["attributes"]["NUMERO_ROL"] = "03201M002"
        for vistas in [[[FILA, otro], [FILA]], [[FILA], [otro]], [[], [FILA]], [[FILA], [dict(FILA, geometry=None)]]]:
            self.assertNotIn("datum", cruce.cotejar(NOMBRE, MEDIDAS, REGISTRO, vistas))

    @patch("boletin_catastro.build_opener")
    def test_consulta_acotada_sin_titulares(self, opener):
        for clave in [None, "", "CVE 123", "A' OR 1=1", "A"*61]:
            with self.assertRaises(ValueError):
                cruce.consultar("PSAD56_19", [clave])
        opener.assert_not_called()
        res = opener.return_value.open.return_value.__enter__.return_value
        res.status, res.read.return_value = 200, b"{}"
        cruce.consultar("PSAD56_19", [NOMBRE])
        url = urlsplit(opener.return_value.open.call_args.args[0])
        self.assertEqual(url.netloc, "arcgisawa.sernageomin.cl")
        self.assertEqual(parse_qs(url.query)["where"], ["UPPER(NOMBRE) IN ('PRUEBA XII')"])
        self.assertNotIn("TITULAR", url.query)

    @patch("boletin_catastro.build_opener")
    def test_busqueda_independiente_por_asiento_y_cambio_de_nombre(self, opener):
        for campo in ("numero", "anio"):
            with self.assertRaises(ValueError):
                cruce.consultar("PSAD56_19", [NOMBRE], [dict(REGISTRO, **{campo: "1' OR 1=1"})])
        opener.assert_not_called()
        res = opener.return_value.open.return_value.__enter__.return_value
        res.status, res.read.return_value = 200, b"{}"
        cruce.consultar("PSAD56_19", [NOMBRE], [REGISTRO])
        url = urlsplit(opener.return_value.open.call_args.args[0])
        filtro = parse_qs(url.query)["where"][0]
        self.assertIn(" OR (ANO_INSCRIPCION IN ('2025') AND NRO_INSCRIPCION IN ('00098','0098','98'))", filtro)
        self.assertEqual(estado(NOMBRE="PRUEBA 12"), dict(estado="asiento_con_otro_nombre"))
        self.assertEqual(estado(NOMBRE="PRUEBA 12", FOJAS="0088"), dict(estado="sin_coincidencia"))

    def test_ventana_rotativa(self):
        filas = [dict(cve=str(i), fecha="2025-03-01") for i in range(155)]
        dias = [date(2025, 3, 1) + timedelta(days=i) for i in range(5)]
        grupos = [cruce.seleccionar(filas, d) for d in dias]
        self.assertTrue(all(len({x["cve"] for x in g}) == 64 for g in grupos))
        self.assertEqual(len({x["cve"] for g in grupos for x in g}), 155)


class Flujo(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.raiz = Path(temp.name)
        url = "https://www.diariooficial.interior.gob.cl/publicaciones/2025/02/11/44000/07/"
        a = dict(cve="1234567", fecha="2025-02-11", nombre=NOMBRE, tipo="pedimento", pdf=url+"1234567.pdf")
        b = dict(a, cve="1234568", nombre="OTRA", pdf=url+"1234568.pdf")
        c = dict(a, cve="1234569", tipo="manifestacion", pdf=url+"1234569.pdf")
        base = dict(version=1, actualizado=a["fecha"])
        ed = dict(fecha=a["fecha"], numero="44000", cantidad=3)
        capa = dict(datum="WGS84", huso=19, norte=7000000, este=390000, ancho=1000, alto=1000, ha=100)
        previo = dict(cve=b["cve"], fecha=b["fecha"], pdf=b["pdf"], candidato=capa)
        (self.raiz / "recientes.json").write_text(json.dumps(dict(
            base, fuente="bom-cl", ediciones=[ed], avisos=[a, b, c])))
        (self.raiz / "pedimentos-utm.json").write_text(json.dumps(dict(
            base, fuente="bom-cl-pdf", candidatos=[previo])))

    def correr(self, texto=PDF, buscar=respuesta):
        return cruce.revisar(self.raiz, leer_pdf=lambda _: texto, buscar=buscar, pausa=lambda _: None)

    def test_no_modifica_indices_ni_publica_poligono_aun_si_hay_coincidencia(self):
        antes = {p: p.read_bytes() for p in self.raiz.iterdir()}
        informe = self.correr()
        self.assertEqual(informe["resumen"]["pendientes"], 1)
        fila, = informe["revision"]
        self.assertEqual(fila["estado"], "referencia_corroborada")
        self.assertTrue(fila["este_sin_unidad"])
        for campo in ["reservados", "north_m", "rings", "candidato", "pdf", "400000"]:
            self.assertNotIn(campo, json.dumps(informe))
        self.assertEqual(antes, {p: p.read_bytes() for p in self.raiz.iterdir()})

    def test_hectareas_decimales_se_comparan_por_fila(self):
        for ha, esperado in [(300.0, "referencia_corroborada"), (300.25, "revisar_geometria"),
                             (float("inf"), "fuente_incompleta"), (True, "fuente_incompleta")]:
            def buscar(vista, claves, registros):
                datos = respuesta(vista, claves, registros)
                datos["features"][0]["attributes"]["HECTAREAS"] = ha
                vecina = deepcopy(FILA)
                vecina["attributes"].update(NOMBRE="OTRA", HECTAREAS=100.5, FOJAS="148")
                datos["features"].append(vecina)
                return datos
            with self.subTest(ha=ha):
                self.assertEqual(self.correr(buscar=buscar)["resumen"]["estados"], {esperado: 1})

    def test_distingue_ausencia_de_fallos_de_fuente(self):
        for cambios in [dict(features=[]), dict(exceededTransferLimit=True), dict(error={}),
                        dict(spatialReference=dict(wkid=4326)), dict(features=[{}])]:
            def buscar(vista, claves, registros):
                return dict(respuesta(vista, claves, registros), **cambios)
            esperado = "sin_coincidencia" if cambios == dict(features=[]) else "fuente_incompleta"
            self.assertEqual(self.correr(buscar=buscar)["resumen"]["estados"], {esperado: 1})

        def timeout(vista, claves, registros):
            raise TimeoutError()
        self.assertEqual(self.correr(buscar=timeout)["resumen"]["estados"], {"fuente_incompleta": 1})

    def test_no_completar_una_referencia_parcial_o_conflictiva(self):
        for texto in [PDF + " Huso 18", PDF + " PSAD 56", PDF + " WGS84 PSAD56", PDF + " Datum SIRGAS",
                      PDF + " UTM (18 S)", PDF + " 18 SUR", PDF + " ITRF2014", PDF + " UTM: 18S",
                      PDF + " CVE 1234566", PDF.replace("300 hectáreas", "500 hectáreas")]:
            self.assertEqual(self.correr(texto)["resumen"]["nombres_consultados"], 0)
