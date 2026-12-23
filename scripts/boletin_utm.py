"""Extrae candidatos referenciales de pedimentos del respaldo sin guardar PDF ni texto."""
import argparse
import json
import logging
import os
import re
import signal
import stat
import sys
import time
from collections import Counter
from datetime import date, datetime, timedelta
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.error import HTTPError, URLError
from zoneinfo import ZoneInfo

from project_bom_layer import PDF, project, read_pdf

MAX_BYTES = 6 * 1024 * 1024
MAX_FILAS = 12_000
VENTANA = timedelta(days=89)


def exigir(ok):
    if not ok:
        raise ValueError("Datos del Boletín inconsistentes")


def objeto(pares):
    datos = dict(pares)
    exigir(len(datos) == len(pares))
    return datos


def leer(ruta, fuente):
    info = ruta.lstat()
    exigir(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_size <= MAX_BYTES)
    datos = json.loads(ruta.read_text(encoding="utf-8"), object_pairs_hook=objeto)
    exigir(type(datos["version"]) is int and datos["version"] == 1 and datos["fuente"] == fuente)
    return datos


def dia(valor):
    fecha = date.fromisoformat(valor)
    exigir(fecha.isoformat() == valor and fecha >= date(2017, 7, 3))
    return fecha


def identidad(fila):
    ruta = PDF.fullmatch(fila["pdf"])
    exigir(ruta and fila["pdf"].isascii() and ruta[3] == fila["cve"])
    exigir(ruta[1].replace("/", "-") == fila["fecha"])
    return dia(fila["fecha"]), ruta[2]


def indice(ruta):
    datos = leer(ruta, "bom-cl")
    exigir(set(datos) == {"version", "fuente", "actualizado", "ediciones", "avisos"})
    ultimo = dia(datos["actualizado"])
    exigir(ultimo <= datetime.now(ZoneInfo("America/Santiago")).date())
    avisos = datos["avisos"]
    exigir(isinstance(avisos, list) and 0 < len(avisos) <= MAX_FILAS)
    cantidades = {}
    for ed in datos["ediciones"]:
        fecha, numero, n = dia(ed["fecha"]), ed["numero"], ed["cantidad"]
        exigir(ultimo - VENTANA <= fecha <= ultimo and re.fullmatch("[0-9]{5,6}", numero))
        exigir(type(n) is int and n > 0 and numero not in cantidades)
        cantidades[numero] = (fecha, n)
    exigir(max(f for f, _ in cantidades.values()) == ultimo)
    reales = Counter()
    por_cve = {}
    for fila in avisos:
        clave = identidad(fila)
        exigir(fila["cve"] not in por_cve and fila["tipo"] in ("pedimento", "manifestacion", "mensura"))
        reales[clave] += 1
        por_cve[fila["cve"]] = fila
    exigir(reales == {(f, num): n for num, (f, n) in cantidades.items()})
    return ultimo, por_cve, reales


def geometria(c):
    exigir(set(c) == {"datum", "huso", "este", "norte", "ancho", "alto", "ha"})
    exigir(all(type(v) is int for k, v in c.items() if k != "datum"))
    exigir(c["datum"] in ("PSAD56", "WGS84") and c["huso"] in (18, 19))
    exigir(90_000 <= c["este"] <= 910_000 and 3_000_000 <= c["norte"] <= 8_100_000)
    exigir(0 < c["ancho"] <= 50_000 and 0 < c["alto"] <= 50_000 and 0 < c["ha"] <= 5000)
    exigir(c["ancho"] * c["alto"] == c["ha"] * 10000)
    return c


def recuperar(ruta, ultimo, avisos, ediciones):
    if not ruta.exists() and not ruta.is_symlink():
        return {}
    previo = leer(ruta, "bom-cl-pdf")
    exigir(set(previo) == {"version", "fuente", "actualizado", "candidatos"})
    anterior = dia(previo["actualizado"])
    exigir(anterior <= ultimo and isinstance(previo["candidatos"], list))
    exigir(len(previo["candidatos"]) <= MAX_FILAS)
    guardados, vistos = {}, set()
    for fila in previo["candidatos"]:
        exigir(set(fila) == {"cve", "fecha", "pdf", "candidato"})
        fecha, numero = identidad(fila)
        cve = fila["cve"]
        exigir(anterior - VENTANA <= fecha <= anterior and cve not in vistos)
        vistos.add(cve)
        geometria(fila["candidato"])
        if cve in avisos:
            exigir(avisos[cve]["tipo"] == "pedimento" and avisos[cve]["pdf"] == fila["pdf"])
            guardados[cve] = fila
        else:
            exigir((fecha, numero) not in ediciones)
    return guardados


def descargar(url):
    # El lector limita los bytes, las páginas y los redireccionamientos.
    # En Linux el plazo total también incluye la descompresión y el análisis.
    plazo = hasattr(signal, "SIGALRM") and signal.getsignal(signal.SIGALRM) == agotar_plazo
    for intento in range(2):
        try:
            if plazo:
                signal.alarm(25)
            texto = read_pdf(url)
            exigir(len(texto) <= 512 * 1024)
            return texto
        except (URLError, TimeoutError, ConnectionError) as exc:
            if intento or isinstance(exc, HTTPError) and exc.code not in (408, 500, 502, 503, 504):
                raise
        finally:
            if plazo:
                signal.alarm(0)
        time.sleep(2)


def guardar(ruta, datos):
    contenido = json.dumps(datos, separators=(",", ":")) + "\n"
    exigir(len(contenido) <= MAX_BYTES)
    archivo = NamedTemporaryFile(dir=ruta.parent, delete=False)
    temporal = Path(archivo.name)
    try:
        with archivo:
            archivo.write(contenido.encode("ascii"))
        temporal.replace(ruta)
    finally:
        temporal.unlink(missing_ok=True)


def generar(directorio, fecha=None, edicion=None, limite=MAX_FILAS, *, leer_pdf=descargar, pausa=time.sleep):
    exigir(directorio.resolve() == Path(os.path.abspath(directorio)) and 1 <= limite <= MAX_FILAS)
    exigir((fecha is None) == (edicion is None))
    ultimo, avisos, ediciones = indice(directorio / "recientes.json")
    if fecha is not None:
        exigir(re.fullmatch("[0-9]{5,6}", edicion))
        solicitada = dia(fecha)
        if solicitada < ultimo - VENTANA:
            return {"fuera_de_ventana": 1}
        exigir((solicitada, edicion) in ediciones)
    destino = directorio / "pedimentos-utm.json"
    guardados = recuperar(destino, ultimo, avisos, ediciones)
    pendientes = [a for a in avisos.values() if a["tipo"] == "pedimento" and a["cve"] not in guardados
                  and a["fecha"] == (fecha or ultimo.isoformat())
                  and (edicion is None or identidad(a)[1] == edicion)][:limite]

    errores = nuevos = 0
    rechazos, diagnosticos = Counter(), Counter()
    for i, aviso in enumerate(pendientes):
        if i:
            pausa(0.5)
        try:
            texto = leer_pdf(aviso["pdf"])
        except (MemoryError, ImportError):
            raise
        except Exception:
            errores += 1
            continue
        try:
            r = project(aviso["pdf"], lambda _: texto, rechazos=rechazos, diagnosticos=diagnosticos)
        except ValueError:  # Documento sin CVE inequívoco.
            rechazos["Verificar CVE"] += 1
            continue
        if r:
            c = geometria(dict(datum=r["datum"], huso=r["zone"], este=r["east_m"], norte=r["north_m"],
                               ancho=r["width_m"], alto=r["height_m"], ha=r["area_ha"]))
            guardados[r["cve"]] = dict(cve=r["cve"], fecha=r["published"], pdf=aviso["pdf"], candidato=c)
            nuevos += 1

    if pendientes and errores == len(pendientes):
        raise RuntimeError("No se pudo leer ningún PDF")
    candidatos = [guardados[cve] for cve in avisos if cve in guardados]
    guardar(destino, dict(version=1, fuente="bom-cl-pdf", actualizado=ultimo.isoformat(), candidatos=candidatos))
    resumen = dict(intentos=len(pendientes), errores=errores, nuevos=nuevos, candidatos=len(candidatos))
    if rechazos:
        resumen["revisar"] = dict(rechazos)
    if diagnosticos:
        # Enumeration-only counters, not document text, names or coordinates.
        # A PDF can contribute several independent failed checks.
        resumen["diagnostico"] = dict(diagnosticos)
    return resumen


def agotar_plazo(*_):
    raise TimeoutError()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directorio", type=Path)
    parser.add_argument("fecha", nargs="?")
    parser.add_argument("edicion", nargs="?")
    parser.add_argument("--limite", type=int, default=MAX_FILAS)
    args = parser.parse_args()
    logging.disable(logging.CRITICAL)
    if sys.platform == "linux":
        import resource
        suave, duro = resource.getrlimit(resource.RLIMIT_AS)
        tope = 768 * 1024 * 1024
        resource.setrlimit(resource.RLIMIT_AS, (min(tope, suave) if suave >= 0 else tope, duro))
        signal.signal(signal.SIGALRM, agotar_plazo)
    try:
        print(json.dumps(generar(**vars(args))))
    except RuntimeError:
        sys.exit("No se pudo procesar ningún PDF. Se conserva la copia anterior.")
    except Exception:
        sys.exit("No se pudo validar o actualizar la capa de pedimentos.")

