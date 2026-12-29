"""Inventario de secciones del índice oficial, sin titulares ni textos de avisos."""
import re
from html import unescape
from urllib.request import urlopen

BOM = "https://www.boletinoficialdemineria.cl/"
with urlopen(BOM+"?date=29-12-2026&edition=44635", timeout=20) as res:
    html = res.read(6000000).decode("utf8", "replace")
for code, label in re.findall(r"""<a\b[^>]*subseccion=(\d+)[^>]*>(.*?)</a>""", html, re.I | re.S):
    name = " ".join(unescape(re.sub("<[^>]+>", "", label)).split())
    if re.fullmatch(r"[\w ()/.,-]{0,90}",name):
        print("Sección",code,name)
print("Enlaces",sorted(set(re.findall(r"subseccion=(\d+)",html))))
