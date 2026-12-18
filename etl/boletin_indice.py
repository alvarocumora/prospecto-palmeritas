"""Vigía del Boletín Oficial de Minería — índice de avisos por provincia.

Lee el ÍNDICE de cada edición en https://www.boletinoficialdemineria.cl (nombre,
titular, región, provincia y CVE de cada aviso) y guarda los avisos de las
provincias vigiladas.

Qué NO hace, a propósito:
- No descarga los PDF de los avisos. Viven en www.diariooficial.interior.gob.cl,
  cuyo robots.txt prohíbe a programas automáticos /publicaciones/. El vigía solo
  deja el link; los PDF relevantes los baja una persona y los deja en
  docs/boletin/pdfs/ para que etl/boletin_cruce.py los lea.

Uso:
  python etl/boletin_indice.py --desde 2026-08-01 --hasta 2026-12-18 \
      --provincias "Choapa,Petorca" --out docs/boletin/vigia [--volcar dir]
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import html
import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Optional

BASE = "https://www.boletinoficialdemineria.cl/"
UA = "GeoCapitals-VigiaBoletin/1.0 (+https://geocapitals.com; lectura del indice publico)"
PAUSA_S = 1.0

# Subsecciones del índice (códigos que usa el sitio). La página sin subsección
# trae los pedimentos y el resto de los avisos con su propio encabezado.
SUBSECCIONES = {
    None: None,
    "7100": "manifestacion",
    "7101": "mensura",
}

SECCIONES = [  # (palabra clave en el encabezado, tipo)
    ("pedimento", "pedimento"),
    ("manifestacion", "manifestacion"),
    ("mensura", "mensura"),
    ("sentencia", "sentencia"),
    ("prorroga", "prorroga"),
    ("oposicion", "oposicion"),
    ("renuncia", "renuncia"),
    ("remate", "remate"),
]

RE_PDF = re.compile(
    r"""href\s*=\s*["'](?P<url>https?://www\.diariooficial\.interior\.gob\.cl/publicaciones/"""
    r"""(?P<y>\d{4})/(?P<m>\d{2})/(?P<d>\d{2})/(?P<ed>\d+)/(?P<sec>\d{2})/(?P<cve>\d+)\.pdf)["']""",
    re.I,
)
RE_EDICION = re.compile(r"edition=(\d{4,6})")


@dataclass
class Aviso:
    fecha: str
    edicion: str
    tipo: str
    nombre: str
    titular: str
    region: str
    provincia: str
    cve: str
    pdf_url: str


def norm(s: str) -> str:
    s = "".join(c for c in unicodedata.normalize("NFD", s or "") if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", s).strip().lower()


def texto_html(fragmento: str) -> str:
    t = re.sub(r"<(script|style)\b.*?</\1>", " ", fragmento, flags=re.S | re.I)
    t = re.sub(r"<br\s*/?>|</(td|th|p|div|li|tr|h\d)>", " | ", t, flags=re.I)
    t = re.sub(r"<[^>]+>", " ", t)
    t = html.unescape(t)
    t = re.sub(r"\s*\|\s*(\|\s*)*", " | ", t)
    return re.sub(r"\s+", " ", t).strip(" |")


def _seccion_en(html_txt: str, pos: int, defecto: Optional[str]) -> str:
    """Tipo según el último encabezado conocido antes de `pos`."""
    previo = norm(texto_html(html_txt[max(0, pos - 6000):pos]))
    mejor, idx = None, -1
    for clave, tipo in SECCIONES:
        i = previo.rfind(clave)
        if i > idx:
            mejor, idx = tipo, i
    return mejor or defecto or "otro"


def _partir_aviso(texto: str) -> tuple[str, str, str, str]:
    """'IMPERIO 30 / Navea Carlos (Atacama, Copiapó)' → (nombre, titular, región, provincia)."""
    t = re.sub(r"\bVer PDF\b", " ", texto, flags=re.I).strip(" |")
    t = re.sub(r"\(?\s*CVE[-\s]*\d+\s*\)?", "", t).strip(" |")
    m = re.search(r"^(?P<nom>.+?)\s*/\s*(?P<tit>.+?)\s*\(\s*(?P<reg>[^,()]+?)\s*,\s*(?P<prov>[^()]+?)\s*\)\s*$", t)
    if m:
        return m.group("nom").strip(" |"), m.group("tit").strip(" |"), m.group("reg").strip(), m.group("prov").strip()
    celdas = [c.strip() for c in t.split("|") if c.strip()]
    if len(celdas) >= 3:
        nom_tit = celdas[0].split("/", 1)
        nombre = nom_tit[0].strip()
        titular = nom_tit[1].strip() if len(nom_tit) > 1 else ""
        return nombre, titular, celdas[-2], celdas[-1]
    return t, "", "", ""


RE_FILA = re.compile(r"<tr\b[^>]*>(.*?)</tr>", re.S | re.I)
RE_TD_CLASE = re.compile(r"""<td[^>]*class\s*=\s*["'](title[345])["'][^>]*>(.*?)</td>""", re.S | re.I)


def _tipo_de_titulo(t: str) -> str:
    n = norm(t)
    for clave, tipo in SECCIONES:
        if clave in n:
            return tipo
    return "otro"


def parsear_indice_tabla(html_txt: str, fecha: str, edicion: str, tipo_defecto: Optional[str]) -> list[Aviso]:
    """Formato real del sitio (verificado 18-12-2026): una tabla de filas donde
    td.title3 = sección ("PEDIMENTOS MINEROS"), td.title4 = "REGIÓN DE ...",
    td.title5 = "Provincia de ..." y tr.content = "NOMBRE / TITULAR" + link al PDF."""
    avisos: list[Aviso] = []
    vistos: set[str] = set()
    sec, reg, prov = tipo_defecto, "", ""
    for fila in RE_FILA.finditer(html_txt):
        cuerpo = fila.group(1)
        t = RE_TD_CLASE.search(cuerpo)
        if t:
            clase, txt = t.group(1).lower(), texto_html(t.group(2))
            if clase == "title3":
                sec = tipo_defecto or _tipo_de_titulo(txt)
                reg = prov = ""
            elif clase == "title4":
                reg = re.sub(r"^regi[oó]n\s+(de(l| la| los)?\s+)?", "", txt, flags=re.I).strip().title()
                prov = ""
            elif clase == "title5":
                prov = re.sub(r"^provincia\s+(de(l| la| los)?\s+)?", "", txt, flags=re.I).strip()
            continue
        m = RE_PDF.search(cuerpo)
        if not m or m.group("cve") in vistos:
            continue
        vistos.add(m.group("cve"))
        celda = re.search(r"<td[^>]*>(.*?)</td>", cuerpo, re.S | re.I)
        txt = texto_html(celda.group(1)) if celda else ""
        nombre, _, titular = txt.partition(" / ")
        avisos.append(Aviso(fecha=fecha, edicion=edicion or m.group("ed"), tipo=sec or "otro",
                            nombre=nombre.strip(), titular=titular.strip(), region=reg, provincia=prov,
                            cve=m.group("cve"), pdf_url=m.group("url")))
    return avisos


def parsear_indice(html_txt: str, fecha: str, edicion: str, tipo_defecto: Optional[str]) -> list[Aviso]:
    if re.search(r"""class\s*=\s*["']title5["']""", html_txt, re.I):
        return parsear_indice_tabla(html_txt, fecha, edicion, tipo_defecto)
    avisos: list[Aviso] = []
    vistos: set[str] = set()
    for m in RE_PDF.finditer(html_txt):
        cve = m.group("cve")
        if cve in vistos:
            continue
        vistos.add(cve)
        # Fila que contiene el link (si hay tabla) o el tramo desde el link anterior.
        ini = html_txt.rfind("<tr", 0, m.start())
        fin = html_txt.find("</tr>", m.end())
        if ini == -1 or fin == -1 or (m.start() - ini) > 4000:
            ini = max(html_txt.rfind("</a>", 0, m.start()), html_txt.rfind("<li", 0, m.start()), m.start() - 1500)
            fin = html_txt.find("</a>", m.end())
            fin = fin + 4 if fin != -1 else m.end()
            # el texto del aviso puede ir después del link: tomar hasta el siguiente
            # link, cierre de ítem o 1.500 caracteres, lo que llegue primero
            cortes = [x for x in (html_txt.find("<a ", fin), html_txt.find("</li>", fin),
                                  html_txt.find("<li", fin)) if x != -1]
            fin = min(cortes + [fin + 1500])
        frag = texto_html(html_txt[ini:fin])
        nombre, titular, region, provincia = _partir_aviso(frag)
        avisos.append(Aviso(
            fecha=fecha, edicion=edicion or m.group("ed"),
            tipo=tipo_defecto or _seccion_en(html_txt, ini, None),
            nombre=nombre, titular=titular, region=region, provincia=provincia,
            cve=cve, pdf_url=m.group("url"),
        ))
    return avisos


def _get(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "es-CL,es"})
    with urllib.request.urlopen(req, timeout=40) as r:
        raw = r.read()
    time.sleep(PAUSA_S)
    for enc in ("utf-8", "latin-1"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", "replace")


def edicion_de(html_txt: str, fecha: dt.date) -> Optional[str]:
    ruta = f"/publicaciones/{fecha:%Y/%m/%d}/"
    m = re.search(re.escape(ruta) + r"(\d+)/", html_txt)
    if m:
        return m.group(1)
    eds = RE_EDICION.findall(html_txt)
    return eds[0] if eds else None


def leer_fecha(fecha: dt.date, volcar: Optional[Path] = None) -> list[Aviso]:
    f = f"{fecha:%d-%m-%Y}"
    portada = _get(f"{BASE}?date={f}")
    ed = edicion_de(portada, fecha)
    if volcar:
        volcar.mkdir(parents=True, exist_ok=True)
        (volcar / f"{fecha:%Y-%m-%d}_portada.html").write_text(portada, encoding="utf-8")
    if not ed:
        return []
    avisos: list[Aviso] = []
    for sub, tipo in SUBSECCIONES.items():
        url = f"{BASE}?date={f}&edition={ed}" + (f"&subseccion={sub}" if sub else "")
        h = portada if sub is None and f"/publicaciones/{fecha:%Y/%m/%d}/{ed}/" in portada else _get(url)
        if volcar:
            (volcar / f"{fecha:%Y-%m-%d}_{sub or 'base'}.html").write_text(h, encoding="utf-8")
        # solo avisos de ESTA fecha (la portada puede mostrar la última edición)
        avisos += [a for a in parsear_indice(h, f"{fecha:%Y-%m-%d}", ed, tipo)
                   if f"/{fecha:%Y/%m/%d}/" in a.pdf_url]
    unicos = {a.cve: a for a in avisos}
    return list(unicos.values())


def filtrar(avisos: list[Aviso], provincias: list[str]) -> list[Aviso]:
    objetivo = {norm(p) for p in provincias if p.strip()}
    if not objetivo:
        return avisos
    return [a for a in avisos if norm(a.provincia) in objetivo
            or any(p in norm(f"{a.region} {a.provincia}") for p in objetivo)]


CAMPOS = [f for f in Aviso.__dataclass_fields__]


def guardar(avisos: list[Aviso], out: Path) -> tuple[Path, list[Aviso]]:
    out.mkdir(parents=True, exist_ok=True)
    csv_p = out / "avisos.csv"
    previos: dict[str, dict] = {}
    if csv_p.exists():
        with csv_p.open(encoding="utf-8") as f:
            for r in csv.DictReader(f):
                previos[r["cve"]] = r
    nuevos = [a for a in avisos if a.cve not in previos]
    for a in avisos:
        previos[a.cve] = asdict(a)
    filas = sorted(previos.values(), key=lambda r: (r["fecha"], r["provincia"], r["nombre"]))
    with csv_p.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=CAMPOS)
        w.writeheader()
        w.writerows(filas)
    return csv_p, nuevos


def resumen_md(nuevos: list[Aviso], provincias: list[str], desde: dt.date, hasta: dt.date,
               ediciones: int, total: int) -> str:
    l = [f"# Vigía del Boletín Oficial de Minería — {dt.date.today():%d-%m-%Y}", "",
         f"Rango revisado: {desde:%d-%m-%Y} a {hasta:%d-%m-%Y} · ediciones leídas: {ediciones} · "
         f"avisos en el índice: {total} · provincias vigiladas: {', '.join(provincias)}", ""]
    if not nuevos:
        l.append("Sin avisos nuevos en las provincias vigiladas.")
        return "\n".join(l) + "\n"
    l += [f"**{len(nuevos)} avisos nuevos.** Baja los PDF que te interesen y déjalos en "
          "`docs/boletin/pdfs/` para que el cruce los lea (el vigía no descarga PDF del Diario Oficial).", "",
          "| Fecha | Tipo | Nombre | Titular | Provincia | PDF |", "|---|---|---|---|---|---|"]
    for a in sorted(nuevos, key=lambda a: (a.provincia, a.fecha, a.nombre)):
        l.append(f"| {a.fecha} | {a.tipo} | {a.nombre} | {a.titular} | {a.provincia} | [CVE {a.cve}]({a.pdf_url}) |")
    return "\n".join(l) + "\n"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--desde", required=True)
    ap.add_argument("--hasta", default=None)
    ap.add_argument("--provincias", default="Choapa,Petorca")
    ap.add_argument("--out", default="docs/boletin/vigia")
    ap.add_argument("--volcar", default=None, help="carpeta para guardar el HTML leído (diagnóstico)")
    a = ap.parse_args(argv)
    desde = dt.date.fromisoformat(a.desde)
    hasta = dt.date.fromisoformat(a.hasta) if a.hasta else dt.date.today()
    provincias = [p.strip() for p in a.provincias.split(",") if p.strip()]
    volcar = Path(a.volcar) if a.volcar else None

    todos: list[Aviso] = []
    ediciones = 0
    d = desde
    while d <= hasta:
        if d.weekday() != 6:  # el Diario Oficial no publica domingo
            try:
                av = leer_fecha(d, volcar if (volcar and (d == hasta or d == desde)) else None)
            except (urllib.error.URLError, TimeoutError) as e:
                print(f"{d}: error {e}", file=sys.stderr)
                av = []
            if av:
                ediciones += 1
            todos += av
            print(f"{d}: {len(av)} avisos", file=sys.stderr)
        d += dt.timedelta(days=1)

    sel = filtrar(todos, provincias)
    out = Path(a.out)
    csv_p, nuevos = guardar(sel, out)
    (out / "ultimo.md").write_text(resumen_md(nuevos, provincias, desde, hasta, ediciones, len(todos)), encoding="utf-8")
    (out / "ultimo.json").write_text(json.dumps([asdict(x) for x in nuevos], ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"ediciones {ediciones} · avisos {len(todos)} · en provincias {len(sel)} · nuevos {len(nuevos)} → {csv_p}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
