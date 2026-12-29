"""Lectura de actos del Boletín. Ningún PDF ni texto se guarda en Git."""

from collections import Counter
from pathlib import Path
import hashlib
import os
import io
import json
import logging
import re
import time
import unicodedata
from datetime import date
from html import unescape
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit
from urllib.error import HTTPError, URLError
from urllib.request import build_opener

import actos_inscripcion
import boletin_catastro as catastro
from boletin_catastro import SERVICIO, VISTAS
from project_bom_layer import NoRedirect, PDF
from review_bom_pdf import verified

BOM = "https://www.boletinoficialdemineria.cl/"
ACTOS = ("renuncia", "prorroga", "sentencia", "remate")
ENLACE = re.compile(
    r"""<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>(.*?)</a>""", re.I | re.S
)


def reintentar(consulta, *args):
    """Solo lecturas idempotentes. Un error definitivo conserva el lote previo."""
    for intento in range(3):
        try:
            return consulta(*args)
        except (OSError, URLError) as error:
            if intento == 2 or (
                isinstance(error, HTTPError)
                and error.code not in {408, 500, 502, 503, 504}
            ):
                raise
            time.sleep(3 * 2**intento)


def leer(url, limite=6000000):
    return reintentar(_descargar, url, limite)


def _descargar(url, limite):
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
                if "CVE" in titulo.upper():
                    raise ValueError("Ruta de CVE incorrecta")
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
    contenido = " ".join(p.extract_text() or "" for p in pdf.pages)
    if not contenido.strip():
        raise ValueError("PDF sin texto")
    verified(contenido, cve)
    texto = " ".join(unicodedata.normalize("NFC", contenido.upper()).split())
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
ETIQUETA = re.compile(
    r"\bROL (?:NACIONAL(?: MINERO| DE MINERIA)?|MINERO|UNICO NACIONAL)\b"
)
MINERO = re.compile(ETIQUETA.pattern + r"[: ,]*(?:N[°ºO.]* *)?" + NUMERO)
TODOS = re.compile(r"\b" + NUMERO)


def extraer(texto, patron=MINERO):
    return {
        re.sub("[ .–-]", "", n).zfill(9) + "-" + d for n, d in patron.findall(texto)
    }


def segunda_lectura(fila, original):
    """Nunca sustituir un rol presente, ni elegir una concesión de una nómina."""
    texto = actos_inscripcion.normalizar(original)
    if fila["tipo"] == "remate" or ETIQUETA.search(texto) or TODOS.search(texto):
        return
    if (
        os.environ.get("GITHUB_EVENT_NAME") == "pull_request"
        and fila["tipo"] == "prorroga"
    ):
        # Plantilla de estructura legal. Oculta cifras y palabras ajenas al vocabulario.
        vocabulario = set(
            "PRORROGA CONCESION MINERA DE EXPLORACION DENOMINADA DENOMINADO NOMBRE LA UBICADA EN EL SECTOR COMUNA PROVINCIA REGION LUGAR INSCRITA A FOJAS FS N NUMERO REGISTRO MINAS DEL DESCUBRIMIENTOS CONSERVADOR CORRESPONDIENTE ANO AL PARA VUELTA Y CON FECHA POR".split()
        )
        for m in re.finditer(r"\b(?:DENOMINADA|FOJAS|COMUNA)\b", texto):
            fragmento = texto[max(0, m.start() - 35) : m.end() + 150]
            print(
                "Estructura",
                re.sub(
                    r"[A-Z]+|[0-9]+",
                    lambda t: (
                        t[0] if t[0] in vocabulario else "#" if t[0].isdigit() else "_"
                    ),
                    fragmento,
                ),
            )
    datos = actos_inscripcion.extraer(original)
    # El texto extraído se usa en memoria. El JSON sólo conserva qué campos había.
    fila["campos_detectados"] = [
        k for k in ("nombre", "comuna", "fojas", "numero", "anio") if datos.get(k)
    ]
    if not datos.get("comuna") or not catastro.nombre(datos.get("nombre")):
        return
    fila["metodo"] = "nombre_comuna_inscripcion"
    try:
        candidatos = []
        for vista in VISTAS:
            respuesta = reintentar(
                catastro.consultar,
                vista,
                [datos["nombre"]],
                [datos] if datos.get("numero") and datos.get("anio") else [],
            )
            candidatos.extend(
                dict(f["attributes"], _vista=vista)
                for f in catastro.validar(respuesta, vista)
            )
    except Exception as error:
        print("Vista incompleta", fila["cve"], type(error).__name__)
        fila["estado"] = "catastro_pendiente"
        return
    resultado = actos_inscripcion.cotejar(datos, candidatos)
    fila["estado"] = resultado["estado"]
    if resultado["estado"] == "unico":
        fila.update(comuna=resultado["comuna"], id_concesion=resultado["id_concesion"])


def procesar(fecha, numero, avisos):
    filas = []
    derechos = {}
    for cve, (tipo, url) in avisos.items():
        fila = dict(tipo=tipo, cve=cve, pdf=url, patente="sin_verificar")
        filas.append(fila)
        time.sleep(0.35)
        try:
            firma, texto = documento(url)
        except ValueError as error:
            # El analizador puede incluir texto del aviso en sus excepciones.
            causas = {
                "Respuesta sin PDF",
                "Extensión fuera de límite",
                "PDF sin texto",
                "CVE ausente, ambiguo o distinto del solicitado",
                "Respuesta inválida",
            }
            print(
                "PDF no verificado",
                cve,
                str(error) if str(error) in causas else "formato",
            )
            fila["estado"] = "pdf_no_verificado"
            continue
        except Exception as error:
            print("Descarga o lectura pendiente", cve, type(error).__name__)
            fila["estado"] = "pdf_pendiente"
            continue
        fila["sha256"] = firma
        original = texto
        texto = actos_inscripcion.normalizar(original)
        roles = extraer(texto)
        if not roles:
            fila["estado"] = "sin_rol_explicito"
            segunda_lectura(fila, original)
            continue
        if (
            len(roles) > 1
            or len(extraer(texto, TODOS)) > 1
            or len(ETIQUETA.findall(texto)) > len(MINERO.findall(texto))
        ):
            fila["estado"] = "varios_roles"
            enlaces = fila["derechos"] = [{"rol": r} for r in sorted(roles)]
        else:
            fila["rol"] = roles.pop()
            enlaces = [fila]
        for enlace in enlaces:
            derechos.setdefault(enlace["rol"].split("-")[0], []).append(enlace)
    orden = sorted(derechos)
    for i in range(0, len(orden), 40):
        lote = orden[i : i + 40]
        grupo = [item for n in lote for item in derechos[n]]
        try:
            candidatos = consultar(lote)
            resultados = [ubicar(f["rol"], candidatos) for f in grupo]
        except Exception as error:
            print("Catastro pendiente", type(error).__name__)
            resultados = [{"estado": "catastro_pendiente"} for f in grupo]
        for item, r in zip(grupo, resultados, strict=True):
            item.update(r)
    return dict(version=1, fecha=fecha, numero=numero, avisos=filas)


def main():
    logging.disable(logging.CRITICAL)
    salida = Path("salida")
    salida.mkdir(exist_ok=True)
    campos = Counter()
    cuenta = {t: Counter() for t in ACTOS}
    with open("archivo/recientes.json") as archivo:
        ediciones = json.load(archivo)["ediciones"][:3]
    if os.environ.get("GITHUB_EVENT_NAME") == "pull_request":
        ediciones = [
            dict(fecha="2026-12-" + dia, numero=n)
            for dia, n in (
                ("29", "44635"),
                ("28", "44634"),
                ("21", "44629"),
                ("15", "44624"),
            )
        ]
    if not ediciones:
        raise ValueError("Sin ediciones para contrastar")
    fallas = 0
    vistos = set()
    for e in ediciones:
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
            campos.update(fila.get("campos_detectados", []))
            cuenta[fila["tipo"]][fila["estado"]] += 1
            for d in fila.get("derechos", []):
                print(
                    "Derecho en nómina", fila["cve"], d["estado"], d.get("comuna", "")
                )
            if any(
                f["estado"].endswith("_pendiente")
                for f in [fila, *fila.get("derechos", [])]
            ):
                fallas += 1
        if os.environ.get("GITHUB_EVENT_NAME") == "pull_request":
            if not avisos or len(informe["avisos"]) != len(avisos):
                raise ValueError("Faltan avisos en la muestra")
            for fila in informe["avisos"]:
                if fila["patente"] != "sin_verificar" or (
                    "sha256" not in fila and "comuna" in fila
                ):
                    raise ValueError("Resultado sin respaldo")
        (salida / f"{fecha}-{numero}.json").write_text(
            json.dumps(informe, ensure_ascii=False, indent=2) + "\n", encoding="utf8"
        )
    print("Campos en la segunda lectura", dict(campos))
    for tipo, estados in cuenta.items():
        print(tipo, sum(estados.values()), dict(estados))
    if fallas:
        raise SystemExit("Lote incompleto. Conservar copia previa y reintentar.")


if __name__ == "__main__":
    main()
