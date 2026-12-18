"""Revisión local de un pedimento contra el catastro B2. Sólo lectura."""
import argparse
import json
import os
from pathlib import Path
from runpy import run_path

ROOT = Path(__file__).resolve().parents[1]
review = run_path(str(ROOT / "scripts/review_bom_pdf.py"))["review"]

# Intersect in the declared UTM grid; dissolve overlaps before summing.
# Use the indexed WGS84 envelope to limit transformations to nearby features.
SQL = """
WITH claim AS (
    SELECT ST_GeomFromText(%(wkt)s) AS g, %(proj)s::text AS crs
), nearby AS (
    SELECT c.external_id, c.estado, c.valid_from, p.g,
           ST_Transform(c.geom, p.crs) AS projected
    FROM public.catastro_concesiones c CROSS JOIN claim p
    WHERE c.fuente_id = 'sernageomin_concesiones' AND c.valid_to IS NULL
      AND c.geom && ST_Expand(ST_Transform(ST_Segmentize(p.g, 100), p.crs, 4326), 0.001)
), hits AS (
    SELECT external_id, estado, valid_from,
           ST_Intersection(g, projected, 0.001) AS piece
    FROM nearby WHERE ST_DWithin(g, projected, 0.001)
), measured AS (
    SELECT *, ST_Area(piece) AS m2 FROM hits WHERE NOT ST_IsEmpty(piece)
)
SELECT COALESCE(ST_Area(ST_Union(piece)), 0),
       COALESCE(jsonb_agg(jsonb_build_object(
           'rol', external_id, 'estado', estado, 'desde', valid_from,
           'tipo', CASE WHEN m2 > 0 THEN 'superposicion' ELSE 'contacto' END,
           'ha', m2 / 10000
       ) ORDER BY external_id), '[]'::jsonb),
       EXISTS (SELECT 1 FROM public.catastro_concesiones
               WHERE fuente_id = 'sernageomin_concesiones' AND valid_to IS NULL)
FROM measured
"""


def parameters(row):
    if row.get("status") != "candidato_para_revision" or not row.get("ring_utm_m"):
        raise ValueError("Se requiere un rectángulo con referencia espacial identificada")
    datum, zone = row["datum"], row["zone"]
    if zone not in (18, 19) or datum not in ("PSAD56", "WGS84"):
        raise ValueError("Referencia espacial no admitida")
    ring = row["ring_utm_m"]
    if len(ring) != 5 or ring[0] != ring[-1] or not all(
        90000 <= x <= 910000 and 3000000 <= y <= 8100000 for x, y in ring
    ):
        raise ValueError("Vértices fuera de rango o anillo abierto")
    if datum == "PSAD56":
        shift = run_path(str(ROOT / "packages/reglas/boletin_parser.py"))["SNGM_TOWGS84"]
        ellipsoid = f"+ellps=intl +towgs84={shift}"
    else:
        ellipsoid = "+datum=WGS84"
    return {
        "proj": f"+proj=utm +zone={zone} +south {ellipsoid} +units=m +no_defs",
        "wkt": "POLYGON((" + ",".join(f"{x} {y}" for x, y in ring) + "))",
    }


def overlap(cur, row):
    cur.execute(SQL, parameters(row))
    area, hits, available = cur.fetchone()
    if not available:
        raise ValueError("Catastro B2 sin datos visibles. Revisar ingesta y permisos")
    return {
        "cve": row["cve"], "estado": "candidato_para_revision",
        "fuente": "catastro_concesiones / sernageomin_concesiones",
        "area_pedida_ha": row["area_ha"], "interseccion_union_ha": area / 10000,
        "porcentaje_intersectado": area / (100 * row["area_ha"]),
        "coincidencias": hits,
    }


def main():
    import psycopg
    from pypdf import PdfReader

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    parser.add_argument("cve")
    args = parser.parse_args()
    text = "\n".join(page.extract_text() or "" for page in PdfReader(args.pdf).pages)
    row = review(text, args.cve)
    if not row["ring_utm_m"]:
        raise SystemExit(row.get("reason", "Revisar PDF y coordenadas"))
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn, conn.cursor() as cur:
        cur.execute("SET TRANSACTION READ ONLY")
        cur.execute("SET LOCAL search_path TO public, extensions")
        cur.execute("SET LOCAL statement_timeout = '30s'")
        print(json.dumps(overlap(cur, row), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
