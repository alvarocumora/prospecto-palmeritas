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

import boletin_consenso as consenso
import boletin_mensura as mensura
from project_bom_layer import PDF, project, read_pdf
from review_bom_pdf import verified

MAX_BYTES = 6 * 1024 * 1024
MAX_FILAS = 12_000
# Suben cuando el lector reconoce más redacciones: lo ya rechazado se vuelve a leer una vez.
LECTOR = 3
SALIDAS = {"pedimento": ("pedimentos-utm.json", "bom-cl-pdf"),
           "manifestacion": ("manifestaciones-utm.json", "bom-cl-pdf-manifestaciones"),
           "mensura": ("mensuras-utm.json", "bom-cl-pdf-mensuras")}
# Lo que se guarda del trámite de manifestaciones y mensuras; lo leído antes se completa al final de la cola.
FICHA = 2
VENTANA = timedelta(days=89)
# Rechazos por una referencia contradictoria: no los rescata una segunda lectura.
FIRMES = {"Referencias UTM contradictorias", "Banda UTM incompatible con el punto", "Huso UTM no admitido o ambiguo",
          "Hemisferio norte incompatible con el catastro chileno"}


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


def perimetro(c):
    exigir(set(c) == {"datum", "huso", "ha", "vertices"} and c["datum"] in ("PSAD56", "WGS84") and c["huso"] in (18, 19))
    v = [tuple(p) for p in c["vertices"]]
    exigir(4 <= len(v) <= 99 and all(len(p) == 2 and all(type(x) in (int, float) for x in p) for p in v))
    exigir(all(90_000 <= e <= 910_000 and 3_000_000 <= n <= 8_100_000 for e, n in v) and mensura.simple(v))
    exigir(type(c["ha"]) in (int, float) and 0 < c["ha"] <= 5000 and abs(mensura.hectareas(v) - c["ha"]) <= 0.02)
    return c


def geometria(c):
    if "vertices" in c:
        return perimetro(c)
    exigir(set(c) == {"datum", "huso", "este", "norte", "ancho", "alto", "ha"})
    exigir(all(type(v) is int for k, v in c.items() if k != "datum"))
    exigir(c["datum"] in ("PSAD56", "WGS84") and c["huso"] in (18, 19))
    exigir(90_000 <= c["este"] <= 910_000 and 3_000_000 <= c["norte"] <= 8_100_000)
    exigir(0 < c["ancho"] <= 50_000 and 0 < c["alto"] <= 50_000 and 0 < c["ha"] <= 5000)
    exigir(c["ancho"] * c["alto"] == c["ha"] * 10000)
    return c


def revisados(ruta, avisos):
    """CVE ya leídos sin resultado por este mismo lector. Dañado o de otro lector, se empieza de nuevo."""
    try:
        datos = leer(ruta, "bom-cl-revisados")
        exigir(datos["lector"] == LECTOR and isinstance(datos["cves"], list))
        return {c for c in datos["cves"] if c in avisos}
    except (OSError, ValueError, KeyError, TypeError):
        return set()


def tramites(ruta, avisos):
    """Causa, juzgado y día de presentación ya leídos. Un archivo dañado se vuelve a formar."""
    try:
        datos = leer(ruta, "bom-cl-tramites")
        exigir(isinstance(datos["avisos"], dict))
        return {c: v for c, v in datos["avisos"].items() if c in avisos and isinstance(v, dict)}
    except (OSError, ValueError, KeyError, TypeError):
        return {}


def recuperar(ruta, ultimo, avisos, ediciones, tipo="pedimento", fuente="bom-cl-pdf"):
    if not ruta.exists() and not ruta.is_symlink():
        return {}
    previo = leer(ruta, fuente)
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
            exigir(avisos[cve]["tipo"] == tipo and avisos[cve]["pdf"] == fila["pdf"])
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


def generar(directorio, fecha=None, edicion=None, limite=MAX_FILAS, *, leer_pdf=descargar, pausa=time.sleep,
            tipo="pedimento", atraso=0, plazo=float("inf")):
    exigir(directorio.resolve() == Path(os.path.abspath(directorio)) and 1 <= limite <= MAX_FILAS)
    exigir((fecha is None) == (edicion is None))
    ultimo, avisos, ediciones = indice(directorio / "recientes.json")
    if fecha is not None:
        exigir(re.fullmatch("[0-9]{5,6}", edicion))
        solicitada = dia(fecha)
        if solicitada < ultimo - VENTANA:
            return {"fuera_de_ventana": 1}
        exigir((solicitada, edicion) in ediciones)
    nombre, fuente = SALIDAS[tipo]
    destino = directorio / nombre
    guardados = recuperar(destino, ultimo, avisos, ediciones, tipo, fuente)
    pendientes = [a for a in avisos.values() if a["tipo"] == tipo and a["cve"] not in guardados
                  and a["fecha"] == (fecha or ultimo.isoformat())
                  and (edicion is None or identidad(a)[1] == edicion)][:limite]
    # Lo de ediciones anteriores que nunca se leyó, de lo más nuevo a lo más viejo y por tandas.
    ruta_revisados = directorio / nombre.replace("-utm", "-revisados")
    ruta_tramites = directorio / nombre.replace("-utm", "-tramites")
    vistos = revisados(ruta_revisados, avisos) if atraso else set()
    conocidos = tramites(ruta_tramites, avisos)
    if atraso and fecha is None:
        previos = sorted((a for a in avisos.values() if a["tipo"] == tipo and a["cve"] not in guardados
                          and a["cve"] not in vistos and a["fecha"] < ultimo.isoformat()),
                         key=lambda a: (a["fecha"], a["cve"]), reverse=True)
        # Al final, lo ya ubicado antes de que se guardara la fecha de presentación.
        previos += [avisos[cve] for cve in guardados if cve in avisos
                   and (cve not in conocidos or tipo != "pedimento" and conocidos[cve].get("v") != FICHA)]
        pendientes += previos[:atraso]

    errores = nuevos = 0
    rechazos, diagnosticos = Counter(), Counter()
    hechos = 0
    for i, aviso in enumerate(pendientes):
        if time.monotonic() > plazo:
            break
        hechos += 1
        if i:
            pausa(0.5)
        try:
            texto = leer_pdf(aviso["pdf"])
        except (MemoryError, ImportError):
            raise
        except Exception:
            errores += 1
            continue
        motivos, detalles = Counter(), Counter()
        try:
            try:
                verified(texto, aviso["cve"])
                citas = False
            except ValueError:
                # Una mensura acompaña la publicación de su manifestación: cita otro CVE, pero el membrete es el suyo.
                if not consenso.membrete(texto, aviso["cve"]):
                    raise
                citas = True
            r = None if citas or tipo == "mensura" else project(aviso["pdf"], lambda _: texto, rechazos=motivos, diagnosticos=detalles, acto=tipo)
        except ValueError:  # Documento sin CVE inequívoco.
            rechazos["Verificar CVE"] += 1
            vistos.add(aviso["cve"])
            continue
        # Segunda lectura, por concordancia. Rescata otras redacciones y contradice a la primera si difieren.
        cve = aviso["cve"]
        otro, motivo = mensura.leer(texto) if tipo == "mensura" else consenso.leer(texto, tipo)
        ficha = consenso.tramite(texto, dia(aviso["fecha"]))
        if tipo != "pedimento":
            ficha["v"] = FICHA
        origen = mensura.manifestacion(texto, cve) if tipo == "mensura" else None
        if origen:
            ficha["manifestacion"] = origen
        c = None
        if r:
            c = dict(datum=r["datum"], huso=r["zone"], este=r["east_m"], norte=r["north_m"],
                     ancho=r["width_m"], alto=r["height_m"], ha=r["area_ha"])
            if otro and motivo is None and otro != c:
                c = None
                motivos["Las dos lecturas no coinciden"] += 1
        elif motivo is None and not FIRMES & set(motivos):
            c = otro
        elif motivo == "sin_datum" and not FIRMES & set(motivos):
            # Se guardan las cifras declaradas para revisarlas. No van al mapa: falta la referencia.
            ficha["sin_datum"] = otro
            if not any(m.startswith("Sin datum") for m in motivos):
                motivos = Counter({"Sin datum en el aviso": 1})
        if ficha or c or cve in guardados:
            conocidos[cve] = ficha
        if c:
            nuevos += cve not in guardados
            guardados[cve] = dict(cve=cve, fecha=aviso["fecha"], pdf=aviso["pdf"], candidato=geometria(c))
        else:
            if motivo and not motivos:
                motivos[motivo] += 1
            # Lo ya publicado solo se retira si las dos lecturas se contradicen.
            if "Las dos lecturas no coinciden" in motivos:
                guardados.pop(cve, None)
            if cve not in guardados:
                vistos.add(cve)
            rechazos.update(motivos)
            diagnosticos.update(detalles)

    if hechos and errores == hechos:
        raise RuntimeError("No se pudo leer ningún PDF")
    candidatos = [guardados[cve] for cve in avisos if cve in guardados]
    guardar(destino, dict(version=1, fuente=fuente, actualizado=ultimo.isoformat(), candidatos=candidatos))
    guardar(ruta_tramites, dict(version=1, fuente="bom-cl-tramites", avisos={c: conocidos[c] for c in avisos if c in conocidos}))
    if atraso:
        guardar(ruta_revisados, dict(version=1, fuente="bom-cl-revisados", lector=LECTOR, cves=sorted(vistos)))
    resumen = dict(intentos=hechos, errores=errores, nuevos=nuevos, candidatos=len(candidatos))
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
    parser.add_argument("--tipo", choices=tuple(SALIDAS), default="pedimento")
    parser.add_argument("--atraso", type=int, default=0, help="avisos de ediciones anteriores por ejecución")
    parser.add_argument("--minutos", type=float, default=0, help="plazo total de lectura, 0 sin plazo")
    args = parser.parse_args()
    logging.disable(logging.CRITICAL)
    if sys.platform == "linux":
        import resource
        suave, duro = resource.getrlimit(resource.RLIMIT_AS)
        tope = 768 * 1024 * 1024
        resource.setrlimit(resource.RLIMIT_AS, (min(tope, suave) if suave >= 0 else tope, duro))
        signal.signal(signal.SIGALRM, agotar_plazo)
    try:
        opciones = vars(args)
        minutos = opciones.pop("minutos")
        if minutos:
            opciones["plazo"] = time.monotonic() + minutos * 60
        print(json.dumps(generar(**opciones)))
    except RuntimeError:
        sys.exit("No se pudo procesar ningún PDF. Se conserva la copia anterior.")
    except Exception:
        sys.exit("No se pudo validar o actualizar la capa de pedimentos.")

