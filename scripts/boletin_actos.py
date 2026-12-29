"""Lectura de actos del Boletín. Ningún PDF ni texto se guarda en Git."""

from collections import Counter
from pathlib import Path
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

from boletin_catastro import SERVICIO, VISTAS
from project_bom_layer import NoRedirect, PDF
from review_bom_pdf import verified

BOM = "https://www.boletinoficialdemineria.cl/"
ACTOS = ("renuncia", "prorroga", "sentencia", "remate")
ENLACE = re.compile(
    r"""<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>(.*?)</a>""", re.I | re.S
)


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
    portada = list(enlaces(obtener(base)))
    if not any(
        f"/publicaciones/{fecha.replace('-', '/')}/{numero}/07/" in u
        and "CVE" in nombre.upper()
        for u, nombre in portada
    ):
        raise ValueError("Portada sin edición verificable")
    for url, nombre in portada:
        if not url.startswith(BOM):
            continue
        sub = parse_qs(urlsplit(url).query).get("subseccion", [""])[0]
        if not re.fullmatch(r"\d{4}", sub):
            continue
        normal = (
            unicodedata.normalize("NFD", nombre.lower())
            .encode("ascii", "ignore")
            .decode()
        )
        if sub == "7102":
            print("Sección", sub, re.sub("[^a-z ]", "", normal)[:95])
        for tipo in ACTOS:
            if re.search(rf"\b{tipo}s?\b", normal):
                secciones[sub] = tipo
    avisos = {}
    for sub, tipo in secciones.items():
        time.sleep(0.4)
        cantidad = 0
        links = list(enlaces(obtener(base + "&subseccion=" + sub)))
        for url, titulo in links:
            partes = urlsplit(url)
            if (
                "/07/" in partes.path
                and "CVE" in titulo.upper()
                and partes.hostname != "www.diariooficial.interior.gob.cl"
            ):
                raise ValueError("Origen no admitido")
            if partes.hostname != "www.diariooficial.interior.gob.cl":
                continue
            url = "https://www.diariooficial.interior.gob.cl" + partes.path
            m = PDF.fullmatch(url)
            if not m:
                continue
            dia, edicion, cve = m.groups()
            if (dia.replace("/", "-"), edicion) != (fecha, numero) or not re.search(
                rf"\bCVE\s*[-:]?\s*{cve}\b", titulo, re.I
            ):
                raise ValueError("Enlace incongruente")
            if avisos.setdefault(cve, (tipo, url)) != (tipo, url):
                raise ValueError("CVE contradictorio")
            cantidad += 1
        if not cantidad:
            raise ValueError("Sección sin CVE")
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


def consultar(roles):
    filas = []
    if (
        not roles
        or len(roles) > 40
        or not all(re.fullmatch(r"[0-9]{5}[A-Z0-9]{4}", r) for r in roles)
    ):
        raise ValueError("Lote de roles inválido")
    lista = ",".join(f"'{r}'" for r in sorted(roles))
    params = urlencode(
        dict(
            where=f"NUMERO_ROL IN ({lista})",
            outFields="NUMERO_ROL,DV_ROL,ID_CONCESION,COMUNA",
            returnGeometry="false",
            f="json",
        )
    )
    for vista in VISTAS:
        respuesta = json.loads(leer(SERVICIO.format(vista) + "?" + params))
        if (
            "error" in respuesta
            or respuesta.get("exceededTransferLimit", False) is not False
            or not isinstance(respuesta["features"], list)
        ):
            raise ValueError("Vista incompleta")
        for fila in respuesta["features"]:
            a = fila["attributes"]
            if a["NUMERO_ROL"] not in roles:
                raise ValueError("Rol no solicitado")
            filas.append(a)
    return filas


def ubicar(rol, filas):
    numero, dv = rol.split("-")
    candidatos = set()
    for a in filas:
        if a["NUMERO_ROL"] != numero:
            continue
        comuna = a["COMUNA"]
        clave = str(a["ID_CONCESION"])
        if (
            str(a["DV_ROL"]).upper() != dv
            or not re.fullmatch(r"[0-9]{1,15}", clave)
            or not isinstance(comuna, str)
            or not re.fullmatch(r"[A-ZÁÉÍÓÚÑÜ .'’-]{2,65}", comuna)
        ):
            return {"estado": "discordante"}
        candidatos.add((clave, comuna))
    if len(candidatos) > 1 and len({c for _, c in candidatos}) == 1:
        return {"estado": "solo_comuna", "comuna": next(iter(candidatos))[1]}
    if len(candidatos) != 1:
        return {"estado": "ambiguo" if candidatos else "sin_coincidencia"}
    clave, comuna = candidatos.pop()
    return {"estado": "unico", "id_concesion": clave, "comuna": comuna}


NUMERO = r"([0-9]{4,5}(?: *[-.–] *)?[A-Z0-9]{4})\s*[-–—]\s*([0-9K])\b"
MINERO = re.compile(
    r"\bROL (?:NACIONAL(?: MINERO| DE MINERIA)?|MINERO|UNICO NACIONAL)[: ,]*(?:N[°ºO.]* *)?"
    + NUMERO
)
TODOS = re.compile(r"\b" + NUMERO)


def extraer(texto):
    explicitos = {
        re.sub("[ .–-]", "", n).zfill(9) + "-" + d for n, d in MINERO.findall(texto)
    }
    if not explicitos:
        return set()
    return {re.sub("[ .–-]", "", n).zfill(9) + "-" + d for n, d in TODOS.findall(texto)}


def procesar(fecha, numero, avisos):
    filas = []
    numeros = set()
    for cve, (tipo, url) in avisos.items():
        fila = dict(tipo=tipo, cve=cve, pdf=url, patente="sin_verificar")
        filas.append(fila)
        try:
            time.sleep(0.35)
            firma, texto = documento(url)
            fila["sha256"] = firma
            encontrados = extraer(texto)
            print(
                tipo,
                cve,
                len(encontrados),
                [
                    re.sub("[A-Z]", "X", re.sub("[0-9]", "0", x))
                    for x in re.findall(r"\bROL.{0,35}", texto)[:3]
                ],
            )
            if not encontrados:
                fila["estado"] = "sin_rol_explicito"
            elif len(encontrados) > 1:
                fila["estado"] = "varios_roles"
                fila["cantidad_roles"] = len(encontrados)
            else:
                rol = encontrados.pop()
                fila["rol"] = rol
                numeros.add(rol.split("-")[0])
        except Exception:
            fila["estado"] = "pdf_pendiente"
    orden = sorted(numeros)
    for i in range(0, len(orden), 40):
        lote = set(orden[i : i + 40])
        try:
            candidatos = consultar(lote)
            resultados = [
                (f, ubicar(f["rol"], candidatos))
                for f in filas
                if f.get("rol", "").split("-")[0] in lote
            ]
            for f, r in resultados:
                f.update(r)
        except Exception:
            for f in filas:
                if f.get("rol", "").split("-")[0] in lote:
                    f["estado"] = "catastro_pendiente"
    return dict(version=1, fecha=fecha, numero=numero, avisos=filas)


def main():
    logging.disable(logging.CRITICAL)
    salida = Path("salida")
    salida.mkdir(exist_ok=True)
    cuenta = {t: Counter() for t in ACTOS}
    with open("archivo/recientes.json") as archivo:
        ediciones = json.load(archivo)["ediciones"][:9]
    if not ediciones:
        raise ValueError("Sin ediciones para contrastar")
    fallas = 0
    vistos = set()
    for e in ediciones:
        if e["numero"] not in ("44635", "44634", "44629", "44624"):
            continue
        fecha, numero = e["fecha"], e["numero"]
        if date.fromisoformat(fecha).isoformat() != fecha or not re.fullmatch(
            r"\d{5,6}", numero
        ):
            raise ValueError("Edición inválida")
        try:
            avisos = indice(fecha, numero)
            if vistos.intersection(avisos):
                raise ValueError("CVE repetido entre ediciones")
            vistos.update(avisos)
        except Exception as err:
            print(fecha, "índice pendiente", type(err).__name__)
            fallas += 1
            continue
        informe = procesar(fecha, numero, avisos)
        print(fecha, len(avisos), "avisos")
        for fila in informe["avisos"]:
            cuenta[fila["tipo"]][fila["estado"]] += 1
            if fila["estado"].endswith("_pendiente"):
                fallas += 1
        (salida / f"{fecha}-{numero}.json").write_text(
            json.dumps(informe, ensure_ascii=False, indent=2) + "\n", encoding="utf8"
        )
    for tipo, estados in cuenta.items():
        print(tipo, sum(estados.values()), dict(estados))
    if fallas:
        raise SystemExit("Lote incompleto. Conservar copia previa y reintentar.")


if __name__ == "__main__":
    main()
