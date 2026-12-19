"""Exercise the actual public projection and RLS without leaving tables behind."""
import os
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[2]


def test_map_permissions():
    psycopg = pytest.importorskip("psycopg")
    url = os.getenv("DATABASE_URL")
    if not url:
        pytest.skip("Requires isolated CI database")
    with psycopg.connect(url) as conn, conn.cursor() as cur:
        for role in ("anon", "authenticated", "service_role"):
            cur.execute(f"DO $$ BEGIN CREATE ROLE {role}; EXCEPTION WHEN duplicate_object "
                        "THEN NULL; END $$")
        cur.execute((ROOT / "supabase/migrations/20261218160000_bom_map_candidates.sql").read_text())
        cur.execute("SELECT relrowsecurity FROM pg_class WHERE oid='public.bom_map_candidates'::regclass")
        assert cur.fetchone()[0]
        for role in ("anon", "authenticated"):
            cur.execute(f"SET LOCAL ROLE {role}")
            cur.execute("SELECT * FROM public.bom_map_candidates WHERE cve='2867032'")
            assert cur.fetchone()[-1] == 300
            assert {c.name for c in cur.description} == {
                "cve", "edition", "published", "datum", "zone", "east_m", "north_m",
                "width_m", "height_m", "area_ha",
            }
            cur.execute("SELECT has_table_privilege('public.bom_map_candidates', "
                        "'INSERT, UPDATE, DELETE, TRUNCATE')")
            assert not cur.fetchone()[0]
            cur.execute("RESET ROLE")
        conn.rollback()


def test_public_projection(monkeypatch):
    from runpy import run_path
    monkeypatch.syspath_prepend(str(ROOT / "scripts"))
    project = run_path(str(ROOT / "scripts/project_bom_layer.py"))["project"]
    url = "https://www.diariooficial.interior.gob.cl/publicaciones/2026/09/09/44546/07/2867032.pdf"
    raw = ("CVE 2867032 PEDIMENTO Punto medio UTM Norte: 7150500 metros Este: 468500 metros "
           "Rectángulo Norte a Sur de 1000 metros Este a Oeste de 3000 metros 300 hectáreas "
           "PSAD56 Huso 19 Sur Titular de prueba")
    result = project(url, lambda _: raw)
    assert result["area_ha"] == 300 and result["published"] == "2026-09-09"
    assert "Titular" not in str(result)
    assert project(url, lambda _: raw.replace("PSAD56", "")) is None
    with pytest.raises(ValueError):
        project(url.replace("2867032", "9999999"), lambda _: raw)
    with pytest.raises(ValueError):
        project(url.replace("www.", "otro."), lambda _: pytest.fail("Unexpected fetch"))
