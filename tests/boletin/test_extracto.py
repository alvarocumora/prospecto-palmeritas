"""Tests del parser de extractos en prosa y del vigía del índice del Boletín.

Fixtures:
- extracto_pedimento_real.txt / extracto_manifestacion_real.txt: redacción real
  de extractos de Valle Escondido SpA (Los Vilos, nov-2026) con titular y
  domicilio anonimizados. Coordenadas y lados reales.
- Las variantes de redacción de terceros y el HTML del índice son SINTÉTICOS
  (casos de prueba que imitan la forma del sitio), no datos reales.
"""
import importlib.util
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
FIX = Path(__file__).parent / "fixtures"


def _load(name, rel):
    spec = importlib.util.spec_from_file_location(name, ROOT / rel)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


bx = _load("boletin_extracto", "packages/reglas/boletin_extracto.py")
bp = _load("boletin_parser", "packages/reglas/boletin_parser.py")
bi = _load("boletin_indice", "etl/boletin_indice.py")


def test_pedimento_real_completo():
    e = bx.parsear_extracto((FIX / "extracto_pedimento_real.txt").read_text(encoding="utf-8"))
    assert e.tipo_acto == "pedimento"
    assert e.rol == "V-321-2026"
    assert e.nombre == "LEONOR 2"
    assert e.titular.startswith("MINERA EJEMPLO")
    assert e.comuna == "Los Vilos" and e.provincia == "Choapa"
    assert (e.norte, e.este) == (6452500.0, 303500.0)
    assert e.datum == "PSAD56" and e.huso == 19
    assert (e.lado_ns_m, e.lado_eo_m) == (2000.0, 1000.0)
    assert e.superficie_ha == 200.0
    assert len(e.vertices_utm) == 4
    assert e.tiene_area and e.estado_revision == "auto_ok"
    # Tilama, Coquimbo
    assert -71.2 < e.lon < -71.0 and -32.1 < e.lat < -32.0


def test_manifestacion_real_arma_rectangulo_desde_punto_de_interes():
    e = bx.parsear_extracto((FIX / "extracto_manifestacion_real.txt").read_text(encoding="utf-8"))
    assert e.tipo_acto == "manifestacion"
    assert e.tipo_punto == "interes"
    assert (e.lado_ns_m, e.lado_eo_m) == (700.0, 500.0)
    assert e.superficie_ha == 35.0
    assert e.tiene_area and len(e.poligono_wgs84) == 5
    assert "superficie_no_cuadra_con_lados" not in e.flags


SINTETICO_TERCERO = """
EXTRACTO. Juzgado de Letras de Illapel, Rol V-999-2026. Compañía Minera Ficticia Ltda.,
R.U.T. 77.777.777-7, solicita concesión de exploración denominada "AURORA UNO", comuna de
Illapel, provincia de Choapa. Punto medio: Norte: 6.512.500 Este: 324.500, Datum PSAD 56,
Huso 19. Superficie 300 hectáreas. Lados Norte-Sur miden 1.000 metros; lados Este-Oeste
miden 3.000 metros.
"""


def test_variante_sintetica_de_tercero():
    e = bx.parsear_extracto(SINTETICO_TERCERO)
    assert e.rol == "V-999-2026"
    assert e.nombre == "AURORA UNO"
    assert e.titular.startswith("Compañía Minera Ficticia")
    assert (e.norte, e.este) == (6512500.0, 324500.0)
    assert (e.lado_ns_m, e.lado_eo_m) == (1000.0, 3000.0)
    assert e.tiene_area


def test_sin_datum_no_se_geolocaliza():
    t = SINTETICO_TERCERO.replace("Datum PSAD 56,", "")
    e = bx.parsear_extracto(t)
    assert e.datum is None
    assert not e.geolocalizable and not e.tiene_area
    assert "datum_no_reconocido" in e.flags
    assert e.estado_revision == "pendiente_revision"


def test_superficie_incoherente_queda_marcada():
    t = SINTETICO_TERCERO.replace("300 hectáreas", "500 hectáreas")
    e = bx.parsear_extracto(t)
    assert "superficie_no_cuadra_con_lados" in e.flags


def test_parser_b3_usa_extracto_en_prosa():
    regs = bp.parsear_boletin((FIX / "extracto_pedimento_real.txt").read_text(encoding="utf-8"))
    assert len(regs) == 1
    r = regs[0]
    assert r.nombre == "LEONOR 2" and r.rol == "V-321-2026"
    assert r.este_psad56 == 303500.0 and r.huso == 19
    assert r.geolocalizable


def test_psad56_usa_juego_sngm():
    lon, lat = bx.a_wgs84(303500.0, 6452500.0, "PSAD56", 19)
    lon2, lat2 = bp.psad56_utm_a_wgs84(303500.0, 6452500.0, 19)
    assert lon == pytest.approx(lon2, abs=1e-9) and lat == pytest.approx(lat2, abs=1e-9)


HTML_INDICE = """
<h3>Pedimentos Mineros</h3>
<table>
<tr><td>IMPERIO 30 / Navea Carlos</td><td>Atacama</td><td>Copiapó</td>
<td><a href="http://www.diariooficial.interior.gob.cl/publicaciones/2026/12/17/44626/07/2918261.pdf">Ver PDF</a></td></tr>
<tr><td>DELTA 3 / Stardust SpA</td><td>Valparaíso</td><td>Petorca</td>
<td><a href="http://www.diariooficial.interior.gob.cl/publicaciones/2026/12/17/44626/07/2918500.pdf">Ver PDF</a></td></tr>
</table>
"""

HTML_INDICE_LISTA = """
<h3>Pedimentos Mineros</h3>
<ul>
<li><a href="http://www.diariooficial.interior.gob.cl/publicaciones/2026/12/17/44626/07/2918722.pdf">Ver PDF (CVE-2918722)</a>
LA NEGRA 10 / Alto Sur Minerals SpA (O'Higgins, Cachapoal)</li>
</ul>
"""


def test_indice_tabla():
    av = bi.parsear_indice(HTML_INDICE, "2026-12-17", "44626", None)
    assert [a.cve for a in av] == ["2918261", "2918500"]
    d = av[1]
    assert (d.nombre, d.titular, d.region, d.provincia, d.tipo) == (
        "DELTA 3", "Stardust SpA", "Valparaíso", "Petorca", "pedimento")
    assert bi.filtrar(av, ["Choapa", "Petorca"]) == [d]


def test_indice_lista_con_parentesis():
    av = bi.parsear_indice(HTML_INDICE_LISTA, "2026-12-17", "44626", None)
    assert len(av) == 1
    a = av[0]
    assert (a.nombre, a.titular, a.provincia) == ("LA NEGRA 10", "Alto Sur Minerals SpA", "Cachapoal")


def test_vigia_no_baja_pdf_del_diario_oficial():
    src = (ROOT / "etl/boletin_indice.py").read_text(encoding="utf-8")
    # El único host que se consulta es el índice; los PDF quedan solo como link.
    assert "_get(a.pdf_url" not in src and "_get(m.group(\"url\")" not in src


def test_cruce_traslape_colinda_y_proximidad():
    bc = _load("boletin_cruce", "etl/boletin_cruce.py")
    from shapely.geometry import box

    e = bx.parsear_extracto((FIX / "extracto_pedimento_real.txt").read_text(encoding="utf-8"))
    minx, miny, maxx, maxy = __import__("shapely").geometry.Polygon(e.poligono_wgs84).bounds
    w = maxx - minx
    areas = [
        ("mitad", {"estado": "presentada"}, box(minx + w / 2, miny, maxx + w, maxy)),
        ("borde", {"estado": "propuesta"}, box(maxx, miny, maxx + w, maxy)),
        ("lejos", {}, box(maxx + 0.002, miny, maxx + 0.003, maxy)),
        ("muy_lejos", {}, box(maxx + 0.2, miny, maxx + 0.3, maxy)),
    ]
    filas = bc.cruzar([("fixture", e)], areas, 500.0, [])
    res = {f["area"]: f["resultado"] for f in filas}
    assert res["mitad"] == "traslape"
    assert res["borde"] == "colinda"
    assert res["lejos"] == "proximidad"
    assert "muy_lejos" not in res
    ha_mitad = [f["ha"] for f in filas if f["area"] == "mitad"][0]
    assert 95 < ha_mitad < 105  # la mitad de 200 ha


def test_cruce_titular_propio_no_alerta():
    bc = _load("boletin_cruce", "etl/boletin_cruce.py")
    from shapely.geometry import Polygon

    e = bx.parsear_extracto((FIX / "extracto_pedimento_real.txt").read_text(encoding="utf-8"))
    filas = bc.cruzar([("f", e)], [("misma", {}, Polygon(e.poligono_wgs84))], 500.0, ["MINERA EJEMPLO"])
    assert filas[0]["propio"] is True
    assert "alertas de terceros: 0" in bc.informe_md(filas, 1, 1, 500.0)


def test_indice_formato_real_del_sitio():
    """Recorte del índice real (01-08-2026, manifestaciones): title4/title5 dan región y provincia."""
    h = (FIX / "indice_real_2026-08-01_manifestaciones.html").read_text(encoding="utf-8")
    av = bi.parsear_indice(h, "2026-08-01", "44514", "manifestacion")
    assert len(av) == 6
    a = av[0]
    assert a.nombre == "TALTAPE 5 1 AL 30"
    assert a.titular.startswith("Río Tinto")
    assert a.provincia == "Arica" and a.region.lower().startswith("arica")
    assert all(x.tipo == "manifestacion" and x.provincia for x in av)
