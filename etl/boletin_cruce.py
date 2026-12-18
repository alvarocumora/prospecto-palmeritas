"""Cruce de extractos del Boletín contra las áreas vigiladas.

Lee los PDF que una persona dejó en docs/boletin/pdfs/ (avisos del Boletín
Oficial de Minería o impresiones de expedientes OJV), saca cada extracto con
packages/reglas/boletin_extracto.py, arma su rectángulo en WGS84 y lo cruza con
las áreas vigiladas (GeoJSON de polígonos):

- traslape   → el rectángulo del aviso pisa un área vigilada (se informan las ha)
- proximidad → queda a menos de --buffer metros (500 por defecto)
- punto      → el aviso no trae lados: se cruza solo el punto (marca sin_lados)

Los avisos de un titular propio (--propios) se informan aparte y no alertan.

Uso:
  python etl/boletin_cruce.py --pdfs docs/boletin/pdfs \
      --areas docs/boletin/areas_vigiladas.geojson [--areas otro.geojson] \
      --out docs/boletin/cruce [--propios "VALLE ESCONDIDO"]
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import sys
from pathlib import Path

from pyproj import Geod
from shapely.geometry import Point, Polygon, mapping, shape
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("boletin_extracto", ROOT / "packages/reglas/boletin_extracto.py")
bx = importlib.util.module_from_spec(_spec)
sys.modules["boletin_extracto"] = bx
_spec.loader.exec_module(bx)

GEOD = Geod(ellps="WGS84")
_A_UTM = Transformer.from_crs(4326, 32719, always_xy=True).transform


def _utm(g):
    import shapely

    return shapely.transform(g, lambda xy: __import__("numpy").column_stack(_A_UTM(xy[:, 0], xy[:, 1])))


def texto_pdf(p: Path) -> str:
    import pypdf  # dependencia del job, no de la suite

    r = pypdf.PdfReader(str(p))
    return "\n".join((pg.extract_text() or "") for pg in r.pages)


def cargar_areas(rutas: list[Path]) -> list[tuple[str, dict, object]]:
    areas = []
    for ruta in rutas:
        if not ruta.exists():
            continue
        gj = json.loads(ruta.read_text(encoding="utf-8"))
        for f in gj.get("features", []):
            g = shape(f["geometry"])
            props = f.get("properties", {})
            areas.append((props.get("nombre") or props.get("name") or "?", props, g))
    return areas


def ha(g) -> float:
    return abs(GEOD.geometry_area_perimeter(g)[0]) / 10_000.0


def dist_m(a, b) -> float:
    return _utm(a).distance(_utm(b))


def cruzar(extractos, areas, buffer_m: float, propios: list[str]):
    filas = []
    for fuente, e in extractos:
        es_propio = bool(e.titular) and any(p.lower() in e.titular.lower() for p in propios)
        if not e.geolocalizable:
            filas.append(dict(fuente=fuente, e=e, resultado="sin_geometria", area=None, ha=0, dist=None, propio=es_propio))
            continue
        geo = Polygon(e.poligono_wgs84) if e.tiene_area else Point(e.lon, e.lat)
        hits = 0
        for nombre, props, g in areas:
            if geo.intersects(g):
                sup = ha(geo.intersection(g)) if e.tiene_area else 0.0
                if e.tiene_area and sup < 0.05:  # solo comparten un borde
                    filas.append(dict(fuente=fuente, e=e, resultado="colinda", area=nombre,
                                      estado_area=props.get("estado"), ha=0, dist=0, propio=es_propio))
                else:
                    filas.append(dict(fuente=fuente, e=e, resultado="traslape", area=nombre,
                                      estado_area=props.get("estado"), ha=round(sup, 1), dist=0, propio=es_propio))
                hits += 1
            else:
                d = dist_m(geo, g)
                if d <= buffer_m:
                    filas.append(dict(fuente=fuente, e=e, resultado="proximidad", area=nombre,
                                      estado_area=props.get("estado"), ha=0, dist=round(d), propio=es_propio))
                    hits += 1
        if not hits:
            filas.append(dict(fuente=fuente, e=e, resultado="sin_conflicto", area=None, ha=0, dist=None, propio=es_propio))
    return filas


def informe_md(filas, n_pdfs: int, n_ext: int, buffer_m: float) -> str:
    alertas = [f for f in filas if f["resultado"] in ("traslape", "colinda", "proximidad") and not f["propio"]]
    l = ["# Cruce de avisos del Boletín contra áreas vigiladas", "",
         f"PDF leídos: {n_pdfs} · extractos: {n_ext} · alertas de terceros: {len(alertas)} · buffer {buffer_m:.0f} m", ""]
    if alertas:
        l += ["## Alertas", "", "| Aviso | Titular | Tipo | Resultado | Área vigilada | ha / m | Confianza |",
              "|---|---|---|---|---|---|---|"]
        for f in sorted(alertas, key=lambda f: (["traslape", "colinda", "proximidad"].index(f["resultado"]), f["area"] or "")):
            e = f["e"]
            med = f"{f['ha']} ha" if f["resultado"] == "traslape" else f"{f['dist']} m"
            marca = " (solo punto)" if not e.tiene_area else ""
            l.append(f"| {e.nombre} ({e.rol or 's/rol'}) | {e.titular or '?'} | {e.tipo_acto or '?'} | "
                     f"{f['resultado']}{marca} | {f['area']} ({f.get('estado_area') or '-'}) | {med} | {e.confianza:.2f} |")
        l.append("")
    revisar = [f for f in filas if f["e"].estado_revision == "pendiente_revision"]
    if revisar:
        l += ["## Revisar a mano (lectura incompleta)", ""]
        for f in revisar:
            l.append(f"- {f['fuente']}: {f['e'].nombre or '?'} — {', '.join(f['e'].flags)}")
        l.append("")
    sin = sorted({(f['e'].nombre, f['fuente']) for f in filas if f["resultado"] == "sin_conflicto"})
    if sin:
        l += ["## Sin conflicto", ""] + [f"- {n} ({src})" for n, src in sin] + [""]
    return "\n".join(l)


def geojson_avisos(extractos) -> dict:
    feats = []
    for fuente, e in extractos:
        if not e.geolocalizable:
            continue
        g = Polygon(e.poligono_wgs84) if e.tiene_area else Point(e.lon, e.lat)
        props = {k: v for k, v in e.como_dict().items() if k != "poligono_wgs84"}
        props["fuente"] = fuente
        feats.append({"type": "Feature", "geometry": mapping(g), "properties": props})
    return {"type": "FeatureCollection", "features": feats}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pdfs", default="docs/boletin/pdfs")
    ap.add_argument("--areas", action="append", default=[])
    ap.add_argument("--out", default="docs/boletin/cruce")
    ap.add_argument("--buffer", type=float, default=500.0)
    ap.add_argument("--propios", default="VALLE ESCONDIDO")
    a = ap.parse_args(argv)

    pdfs = sorted(Path(a.pdfs).glob("*.pdf")) if Path(a.pdfs).exists() else []
    extractos = []
    for p in pdfs:
        try:
            t = texto_pdf(p)
        except Exception as ex:  # noqa: BLE001
            print(f"{p.name}: no se pudo leer ({ex})", file=sys.stderr)
            continue
        partes = bx.separar_extractos(t) or ([t] if bx.es_extracto_en_prosa(t) else [])
        for parte in partes:
            extractos.append((p.name, bx.parsear_extracto(parte)))

    areas = cargar_areas([Path(x) for x in (a.areas or ["docs/boletin/areas_vigiladas.geojson"])])
    filas = cruzar(extractos, areas, a.buffer, [x.strip() for x in a.propios.split(",") if x.strip()])
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "cruce.md").write_text(informe_md(filas, len(pdfs), len(extractos), a.buffer), encoding="utf-8")
    (out / "avisos.geojson").write_text(json.dumps(geojson_avisos(extractos), ensure_ascii=False), encoding="utf-8")
    n_al = sum(1 for f in filas if f["resultado"] in ("traslape", "colinda", "proximidad") and not f["propio"])
    print(f"PDF {len(pdfs)} · extractos {len(extractos)} · áreas {len(areas)} · alertas {n_al}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
