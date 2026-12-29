"""Lectura de actos del Boletín. Ningún PDF ni texto se guarda en Git."""
import hashlib
import io
import json
import logging
import re
import time
import unicodedata
from datetime import date
from html import unescape
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit
from urllib.request import build_opener

from project_bom_layer import NoRedirect, PDF
from review_bom_pdf import verified

BOM = "https://www.boletinoficialdemineria.cl/"
ACTOS = ("renuncia", "prorroga", "sentencia", "remate")
ENLACE = re.compile(r"""<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>(.*?)</a>""", re.I | re.S)


def leer(url, limite=6000000):
    with build_opener(NoRedirect()).open(url, timeout=20) as res:
        datos = res.read(limite + 1)
        if res.status != 200 or not datos or len(datos) > limite:
            raise ValueError("Respuesta inválida")
        return datos


def enlaces(datos):
    try:
        html = datos.decode("utf8")
    except UnicodeDecodeError:
        html = datos.decode("latin1")
    for href, label in ENLACE.findall(html):
        texto = " ".join(unescape(re.sub("<[^>]+>", "", label)).split())
        yield urljoin(BOM, unescape(href)), texto


def indice(fecha, numero, obtener=leer):
    params = dict(date=date.fromisoformat(fecha).strftime("%d-%m-%Y"), edition=numero)
    base = BOM + "?" + urlencode(params)
    secciones = {}
    for url, nombre in enlaces(obtener(base)):
        if not url.startswith(BOM):
            continue
        sub = parse_qs(urlsplit(url).query).get("subseccion", [""])[0]
        if not re.fullmatch(r"\d{4}", sub):
            continue
        normal = unicodedata.normalize("NFD", nombre.lower()).encode("ascii", "ignore").decode()
        if sub=="7102":
            print("Sección",sub,re.sub("[^a-z ]","",normal)[:95])
        for tipo in ACTOS:
            if re.search(rf"\b{tipo}s?\b", normal):
                secciones[sub] = tipo
    avisos = {}
    for sub, tipo in secciones.items():
        time.sleep(0.4)
        cantidad = 0
        links=list(enlaces(obtener(base + "&subseccion=" + sub)))
        for url, titulo in links:
            partes=urlsplit(url)
            if partes.hostname != "www.diariooficial.interior.gob.cl":
                continue
            url="https://www.diariooficial.interior.gob.cl"+partes.path
            m = PDF.fullmatch(url)
            if not m:
                continue
            dia, edicion, cve = m.groups()
            if (dia.replace("/", "-"), edicion) != (fecha, numero) or not re.search(
                    rf"\bCVE\s*[-:]?\s*{cve}\b", titulo, re.I):
                raise ValueError("Enlace incongruente")
            if avisos.setdefault(cve, (tipo, url)) != (tipo, url):
                raise ValueError("CVE contradictorio")
            cantidad += 1
        if not cantidad:
            print("Falta", sub, [(urlsplit(u).hostname, re.sub("[^0-9./]", "_",urlsplit(u).path)[:65]) for u,t in links if "pdf" in u.lower()][:2], sorted(set(re.findall(r"subseccion=(\d+)", str(links)))))
    return avisos


def documento(url):
    from pypdf import PdfReader

    cve = PDF.fullmatch(url)[3]
    datos = leer(url, 16000000)
    if not datos.startswith(b"%PDF-"):
        raise ValueError("Respuesta sin PDF")
    pdf = PdfReader(io.BytesIO(datos))
    if not 1 <= len(pdf.pages) <= 100:
        raise ValueError("Extensión fuera de límite")
    texto = verified(" ".join(p.extract_text() or "" for p in pdf.pages), cve)
    return hashlib.sha256(datos).hexdigest(), texto


if __name__ == "__main__":
    logging.disable(logging.CRITICAL)
    for e in json.load(open("archivo/recientes.json"))["ediciones"][:8]:
        avisos = indice(e["fecha"],e["numero"])
        print(e["fecha"],len(avisos))
        for cve,(tipo,url) in list(avisos.items())[:3]:
            try:
                _, s = documento(url)
                print(tipo,cve,len(s),len(re.findall(r"\b[0-9]{5}[0-9A-Z]{4}-[0-9K]\b",s)),
                      [re.sub(r"\d","0", m) for m in re.findall(r"\bROL[ES ]{0,3}(?:NACIONAL|NAC.|MINERO|UNICO|DE MINERIA| N)?[ N°º.:0-9-]{1,24}",s)[:6]])
            except Exception as err:
                print(tipo,cve,type(err).__name__)
