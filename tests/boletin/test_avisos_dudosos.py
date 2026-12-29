"""Lista de avisos sin ubicar. Todas las cifras y los avisos son inventados."""

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import avisos_dudosos as d
from boletin_utm import LECTOR

HOY = "2025-05-14"
TERRENO = dict(este=300000, norte=6480000, ancho=1000, alto=3000, ha=300)


def archivo(raiz, avisos, ubicados=(), sin_datum=(), leidos=(), juzgados=None):
    """Copia mínima de la rama de datos. `avisos`: (cve, tipo, región, provincia)."""
    filas = [
        dict(
            cve=c,
            tipo=t,
            fecha=HOY,
            nombre="PRUEBA PRIVADA",
            region=r,
            provincia=p,
            pdf=f"https://www.diariooficial.interior.gob.cl/publicaciones/2025/05/14/44000/07/{c}.pdf",
        )
        for c, t, r, p in avisos
    ]
    guardar = lambda nombre, datos: (raiz / nombre).write_text(json.dumps(datos), encoding="utf-8")
    guardar(
        "recientes.json",
        dict(
            version=1,
            fuente="bom-cl",
            actualizado=HOY,
            avisos=filas,
            ediciones=[dict(numero="44000", fecha=HOY, cantidad=len(filas))],
        ),
    )
    for tipo, (nombre, fuente) in d.SALIDAS.items():
        propias = [f for f in filas if f["tipo"] == tipo]
        guardar(
            nombre,
            dict(
                version=1,
                fuente=fuente,
                actualizado=HOY,
                candidatos=[
                    dict(
                        cve=f["cve"],
                        fecha=HOY,
                        pdf=f["pdf"],
                        candidato=dict(datum="PSAD56", huso=19, **TERRENO),
                    )
                    for f in propias
                    if f["cve"] in ubicados
                ],
            ),
        )
        fichas = {
            f["cve"]: dict(
                causa="V-1-2025",
                **({"sin_datum": TERRENO} if f["cve"] in sin_datum else {}),
                **({"juzgado": juzgados[f["cve"]]} if f["cve"] in (juzgados or {}) else {}),
            )
            for f in propias
        }
        guardar(nombre.replace("-utm", "-tramites"), dict(version=1, fuente="bom-cl-tramites", avisos=fichas))
        guardar(
            nombre.replace("-utm", "-revisados"),
            dict(
                version=1,
                fuente="bom-cl-revisados",
                lector=LECTOR,
                cves=[f["cve"] for f in propias if f["cve"] in leidos],
            ),
        )


COQUIMBO = next(r for r in d.LUGARES["regiones"] if "COQUIMBO" in r.upper())


class Dudosos(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.raiz = Path(tmp.name).resolve()

    def test_cada_aviso_queda_ubicado_o_en_la_lista(self):
        archivo(
            self.raiz,
            [
                ("1234567", "pedimento", COQUIMBO, "Choapa"),
                ("1234568", "pedimento", COQUIMBO, "Choapa"),
                ("1234569", "manifestacion", COQUIMBO, "Choapa"),
                ("1234570", "mensura", COQUIMBO, "Choapa"),
            ],
            ubicados={"1234567"},
            sin_datum={"1234568"},
            leidos={"1234568", "1234569"},
        )
        r = d.dudosos(self.raiz)
        self.assertEqual(
            {f["cve"]: f["motivo"] for f in r["avisos"]},
            {"1234568": "sin_datum", "1234569": "no_entendido", "1234570": "sin_leer"},
        )
        for tipo in r["resumen"].values():
            self.assertEqual(tipo["avisos"], tipo["ubicados"] + sum(tipo["motivos"].values()))
        self.assertNotIn("PRIVADA", json.dumps(r))

    def test_sin_datum_deja_las_dos_posiciones_y_no_elige(self):
        archivo(
            self.raiz,
            [("1234568", "pedimento", COQUIMBO, "Choapa")],
            sin_datum={"1234568"},
            leidos={"1234568"},
        )
        fila = d.dudosos(self.raiz)["avisos"][0]
        self.assertEqual(
            [(p["datum"], p["huso"]) for p in fila["posiciones"]], [("PSAD56", 19), ("WGS84", 19)]
        )
        self.assertEqual({(p["este"], p["norte"]) for p in fila["posiciones"]}, {(300000, 6480000)})

    def test_cifras_de_otra_region_no_se_ubican(self):
        magallanes = next(r for r in d.LUGARES["regiones"] if "MAGALLANES" in r.upper())
        archivo(
            self.raiz, [("1234568", "pedimento", magallanes, "")], sin_datum={"1234568"}, leidos={"1234568"}
        )
        fila = d.dudosos(self.raiz)["avisos"][0]
        self.assertEqual(fila["motivo"], "cifras_fuera_de_la_region")
        self.assertNotIn("posiciones", fila)

    def test_conflicto_entre_candidato_y_ficha(self):
        archivo(
            self.raiz,
            [("1234568", "pedimento", COQUIMBO, "Choapa")],
            sin_datum={"1234568"},
            ubicados={"1234568"},
        )
        resultado = d.dudosos(self.raiz)
        self.assertEqual(resultado["resumen"]["pedimento"]["ubicados"], 0)
        self.assertEqual(resultado["avisos"][0]["motivo"], "conflicto")
        self.assertNotIn("posiciones", resultado["avisos"][0])

    def test_sin_datum_con_huso_explicito_no_cambia_de_huso(self):
        self.assertEqual(d.posiciones(dict(TERRENO, huso=18), ["Illapel"]), [])
        self.assertEqual([p["huso"] for p in d.posiciones(dict(TERRENO, huso=19), ["Illapel"])], [19, 19])

    def test_austral_sin_transformacion_sad69(self):
        medidas = dict(TERRENO, este=700000, norte=4900000)
        self.assertEqual(d.husos(medidas, ["Coyhaique"]), [18])
        self.assertEqual(d.posiciones(medidas, ["Coyhaique"]), [])
        aviso = dict(
            cve="1234567", fecha=HOY, tipo="pedimento", region=d.REGION_DE["Coyhaique"], provincia="Coihaique"
        )
        fila = d.clasificar(aviso, dict(sin_datum=medidas), False, True)
        self.assertEqual(fila["motivo"], "revisar_datum_austral")
        self.assertIn("Coyhaique", fila["comunas"])
        self.assertEqual(fila["segun"], "provincia")

    def test_si_falta_un_archivo_no_hay_lista(self):
        archivo(self.raiz, [("1234568", "pedimento", COQUIMBO, "Choapa")])
        (self.raiz / "mensuras-utm.json").unlink()
        with self.assertRaises(ValueError):
            d.dudosos(self.raiz)


class Lugar(unittest.TestCase):
    aviso = staticmethod(lambda region=COQUIMBO, provincia="Choapa": dict(region=region, provincia=provincia))

    def test_el_juzgado_no_acota_y_la_duda_amplia(self):
        choapa, dato = d.lugar(self.aviso())
        self.assertEqual(dato, "provincia")
        juzgado = d.lugar(self.aviso(), "JUZGADO DE LETRAS DE ILLAPEL")
        self.assertEqual(juzgado[1], "provincia")
        self.assertEqual(juzgado[0], choapa)
        # Juzgado de otra provincia: no se elige, quedan los dos lugares.
        mixto, dato = d.lugar(self.aviso(), "2° JUZGADO DE LETRAS DE COPIAPO")
        self.assertEqual(dato, "provincia")
        self.assertLess(set(choapa), set(mixto))

    def test_conflicto_con_la_region_y_sin_provincia(self):
        region = d.REGION_DE["Copiapó"]
        comunas, segun = d.lugar(self.aviso(region, ""), "JUZGADO DE LETRAS DE ILLAPEL")
        self.assertEqual(segun, "region")
        self.assertLess(set(d.COMUNAS[region]), set(comunas))
        self.assertIn("Illapel", comunas)
        self.assertEqual(d.lugar(self.aviso("", ""), "JUZGADO DE LETRAS DE ILLAPEL"), ([], "sin_lugar"))
        abreviada = d.REGION_DE["Rancagua"].replace(" GENERAL ", " GRAL. ")
        self.assertIn("Rancagua", d.lugar(self.aviso(abreviada, "Cachapoal"))[0])

    def test_sin_provincia_vale_la_region_y_sin_region_ninguna(self):
        self.assertEqual(d.lugar(self.aviso(provincia=""))[1], "region")
        self.assertEqual(d.lugar(self.aviso(region="", provincia="")), ([], "sin_lugar"))

    def test_tabla_de_lugares_coherente(self):
        comunas = [c for ps in d.LUGARES["regiones"].values() for cs in ps.values() for c in cs]
        self.assertEqual(len(comunas), len(set(comunas)))
        self.assertTrue(all(cs and set(cs) <= set(comunas) for cs in d.LUGARES["juzgados"].values()))

    def test_grados_contra_un_punto_conocido(self):
        # Meridiano central del huso 19 y ecuador: 69° O, 0°.
        lat, lon = d.grados(500000, 10_000_000, 19)
        self.assertAlmostEqual(lat, 0, places=6)
        self.assertAlmostEqual(lon, -69, places=6)
        # 1.000 km al sur del ecuador, sobre el meridiano central: 9,0468° S por arco de meridiano.
        self.assertAlmostEqual(d.grados(500000, 9_000_000, 19)[0], -9.0468, places=3)


if __name__ == "__main__":
    unittest.main()
