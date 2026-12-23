"""Cotejo de pedimentos pendientes. No publica polígonos ni modifica la copia Git."""
import argparse
import json
import logging
import math
import re
import signal
import sys
import time
import unicodedata
from collections import Counter
from datetime import datetime
from pathlib import Path
from http.client import HTTPException
from urllib.parse import urlencode
from urllib.request import build_opener
from zoneinfo import ZoneInfo

from boletin_inscripcion import inscripcion
from boletin_utm import MAX_BYTES, agotar_plazo, descargar, exigir, guardar, indice, objeto, recuperar
from project_bom_layer import NoRedirect
from review_bom_pdf import review

SERVICIO = "https://arcgisawa.sernageomin.cl/server/rest/services/VIEW_{}/FeatureServer/2/query"
VISTAS = {"PSAD56_19": 24879, "WGS84": 4326}
CAMPOS = ("NOMBRE", "ID_CONCESION", "NUMERO_ROL", "DV_ROL", "COMUNA", "HECTAREAS",
          "TIPO_CONCESION", "SITUACION_CONCESION", "DATUM", "HUSO", "FOJAS",
          "NRO_INSCRIPCION", "ANO_INSCRIPCION")
LOTE = 12


def nombre(valor):
    if isinstance(valor, str):
        nombre = " ".join(valor.upper().split())
        if re.fullmatch(r"[A-ZÁÉÍÓÚÜÑ0-9][A-ZÁÉÍÓÚÜÑ0-9 ./-]{0,59}", nombre) and not nombre.startswith("CVE "):
            return nombre
    return None


def consultar(vista, nombres, registros=()):
    def lista(valores):
        return ",".join(f"'{v}'" for v in sorted(set(valores)))

    exigir(vista in VISTAS)
    exigir(0 < len(nombres) <= LOTE and all(n and nombre(n) == n for n in nombres))
    where = f"UPPER(NOMBRE) IN ({lista(nombres)})"
    # Buscar también por el asiento aunque el nombre haya cambiado en el catastro.
    # La comuna y las fojas se comparan localmente, sin enviar texto libre del PDF.
    exigir(len(registros) <= LOTE)
    asientos = [r for r in registros if r and r.get("anio")]
    if asientos:
        exigir(all(re.fullmatch(r"[0-9]{4}", r["anio"]) and
                   re.fullmatch(r"[1-9][0-9]{0,8}", r["numero"]) for r in asientos))
        anios = lista(r["anio"] for r in asientos)
        numeros = lista(r["numero"].zfill(n) for r in asientos for n in (1, 4, 5))
        where += f" OR (ANO_INSCRIPCION IN ({anios}) AND NRO_INSCRIPCION IN ({numeros}))"
    params = dict(where=where, outFields=",".join(CAMPOS),
                  returnGeometry="true", f="json")
    url = SERVICIO.format(vista) + "?" + urlencode(params)
    with build_opener(NoRedirect()).open(url, timeout=18) as res:
        exigir(res.status == 200)
        raw = res.read(MAX_BYTES + 1)
    exigir(len(raw) <= MAX_BYTES)
    return json.loads(raw, object_pairs_hook=objeto)


def numero_finito(valor):
    return (type(valor) is int and abs(valor) < 2**53 or
            type(valor) is float and math.isfinite(valor))


def validar(datos, vista):
    exigir(isinstance(datos, dict) and "error" not in datos)
    exigir(datos.get("exceededTransferLimit", False) is False)
    sr = datos["spatialReference"]
    exigir(isinstance(sr, dict) and sr["wkid"] == sr.get("latestWkid", sr["wkid"]) == VISTAS[vista])
    exigir(datos["geometryType"] == "esriGeometryPolygon" and isinstance(datos["features"], list))
    for fila in datos["features"]:
        a = fila["attributes"]
        exigir(isinstance(a, dict) and isinstance(a["NOMBRE"], str))
        exigir(all(a[k] is None or type(a[k]) in (str, int) for k in CAMPOS if k != "HECTAREAS"))
        exigir(a["HECTAREAS"] is None or numero_finito(a["HECTAREAS"]))
        exigir(a["COMUNA"] is None or isinstance(a["COMUNA"], str))
        exigir(fila.get("geometry") is None or isinstance(fila["geometry"], dict))
    return datos["features"]


def esquinas(fila, medidas):
    # Sólo la vista PSAD56 / 19S aporta metros comparables en esta revisión.
    # Admitir ambos sentidos y cualquier vértice inicial, nunca diagonales ni huecos.
    rings = (fila.get("geometry") or {}).get("rings")
    if not isinstance(rings, list) or len(rings) != 1:
        return False
    puntos = rings[0]
    if not isinstance(puntos, list) or len(puntos) != 5 or puntos[0] != puntos[-1]:
        return False
    if any(not isinstance(p, list) or len(p) != 2 or
           any(not numero_finito(x) for x in p) for p in puntos):
        return False
    e, n = medidas["east_m"], medidas["north_m"]
    dx, dy = medidas["width_m"] / 2, medidas["height_m"] / 2
    vertices = [(e-dx, n-dy), (e+dx, n-dy), (e+dx, n+dy), (e-dx, n+dy)]
    return any(all(math.dist(p, vertices[(i + paso*j) % 4]) <= 1 for j, p in enumerate(puntos[:4]))
               for i in range(4) for paso in (1, -1))


def coincide_inscripcion(a, registro):
    def numero(valor):
        return valor.lstrip("0") if isinstance(valor, str) and valor.isascii() and valor.isdigit() else None

    comuna = unicodedata.normalize("NFD", (a["COMUNA"] or "").strip().upper())
    comuna = "".join(c for c in comuna if not unicodedata.combining(c))
    return (registro and registro.get("anio") == a["ANO_INSCRIPCION"] and registro.get("anio")
            and registro["comuna"] == comuna and numero(a["FOJAS"]) == registro["fojas"]
            and numero(a["NRO_INSCRIPCION"]) == registro["numero"])


def cotejar(clave, medidas, registro, vistas):
    # Las dos proyecciones son del mismo catastro. No contar dos veces una concesión.
    grupos = [[f for f in filas if nombre(f["attributes"]["NOMBRE"]) == clave] for filas in vistas]
    if any(nombre(f["attributes"]["NOMBRE"]) != clave and coincide_inscripcion(f["attributes"], registro)
           for filas in vistas for f in filas):
        return dict(estado="asiento_con_otro_nombre")
    if not any(grupos):
        return dict(estado="sin_coincidencia" if registro and registro.get("anio") else "sin_nombre_exacto")
    if any(len(g) > 1 for g in grupos):
        return dict(estado="homonimos")
    if not all(grupos):
        return dict(estado="vistas_discrepantes")
    ps, wg = (g[0] for g in grupos)
    a = ps["attributes"]
    # Se comparan atributos en ambas vistas, y los vértices sólo en la cuadrícula métrica.
    if not (wg.get("geometry") or {}).get("rings") or any(a[k] != wg["attributes"][k] for k in CAMPOS):
        return dict(estado="vistas_discrepantes")
    if (a["TIPO_CONCESION"] != "EXPLORACION" or
            a["SITUACION_CONCESION"] not in ("CONSTITUIDA", "EN TRAMITE", "TRAMITE")):
        return dict(estado="tipo_o_estado_no_admitido")
    if not (re.fullmatch(r"(?!0+$)[0-9]{1,15}", str(a["ID_CONCESION"])) and
            re.fullmatch(r"(?!0+$)[0-9A-Z]{5,12}", str(a["NUMERO_ROL"])) and
            re.fullmatch(r"[0-9K]", str(a["DV_ROL"])) and coincide_inscripcion(a, registro)):
        return dict(estado="revisar_inscripcion")
    if a["HECTAREAS"] != medidas["area_ha"] or not esquinas(ps, medidas):
        return dict(estado="revisar_geometria")
    rol = f"{a['NUMERO_ROL']}-{a['DV_ROL']}"
    if a["HUSO"] != 19 or a["DATUM"] not in ("PSAD56", "PSAD 56", "PSAD-56"):
        return dict(estado="revisar_referencia", rol=rol)
    # El atributo DATUM de la fila es necesario incluso si wkid=24879.
    return dict(estado="referencia_corroborada", rol=rol, datum="PSAD56", huso=19)


def seleccionar(pendientes, dia, limite=64):
    if len(pendientes) <= limite:
        return pendientes
    # Reservar la mitad de los cupos para volver a consultar ediciones anteriores.
    orden = sorted(pendientes, key=lambda a: (a["fecha"], a["cve"]))
    resto, ultimos = orden[:-limite//2], orden[-limite//2:]
    inicio = (dia.toordinal() * (limite//2)) % len(resto)
    return ultimos + (resto[inicio:] + resto[:inicio])[:limite//2]


def revisar(directorio, *, leer_pdf=descargar, buscar=consultar, pausa=time.sleep):
    ultimo, avisos, ediciones = indice(directorio / "recientes.json")
    origen = directorio / "pedimentos-utm.json"
    exigir(origen.exists())
    previos = recuperar(origen, ultimo, avisos, ediciones)
    pendientes = [a for a in avisos.values() if a["tipo"] == "pedimento" and a["cve"] not in previos]
    ahora = datetime.now(ZoneInfo("America/Santiago"))
    filas, consultas = [], []
    frecuencias = Counter(nombre(a.get("nombre")) for a in pendientes)
    for i, aviso in enumerate(seleccionar(pendientes, ahora.date())):
        if i:
            pausa(0.5)
        fila = dict(cve=aviso["cve"], fecha=aviso["fecha"], estado="revisar_pdf")
        filas.append(fila)
        try:
            texto = leer_pdf(aviso["pdf"])
        except (MemoryError, ImportError):
            raise
        except Exception:
            fila["estado"] = "error_pdf"
            continue
        try:
            medidas = review(texto, fila["cve"])
        except ValueError:
            fila["estado"] = "verificar_cve"
            continue
        if not medidas.get("missing_crs"):
            continue
        fila["este_sin_unidad"] = medidas.get("east_unit_unconfirmed", False)
        fila["inscripcion"] = inscripcion(texto)
        clave = nombre(aviso.get("nombre"))
        if not clave or frecuencias[clave] != 1:
            fila["estado"] = "revisar_nombre"
            continue
        consultas.append((clave, medidas, fila))

    for i in range(0, len(consultas), LOTE):
        lote = consultas[i:i + LOTE]
        claves = [clave for clave, _, _ in lote]
        try:
            registros = [fila["inscripcion"] for _, _, fila in lote]
            vistas = [validar(buscar(vista, claves, registros), vista) for vista in VISTAS]
        except (ValueError, TypeError, KeyError, OSError, HTTPException, RecursionError):
            for _, _, fila in lote:
                fila["estado"] = "fuente_incompleta"
            continue
        for clave, medidas, fila in lote:
            fila.update(cotejar(clave, medidas, fila["inscripcion"], vistas))

    resumen = dict(pendientes=len(pendientes), intentos=len(filas), nombres_consultados=len(consultas),
                   inscripciones=sum(bool(f.get("inscripcion")) for f in filas),
                   con_anio=sum("anio" in (f.get("inscripcion") or {}) for f in filas),
                   sin_unidad_este=sum(f.get("este_sin_unidad", False) for f in filas),
                   estados=dict(Counter(f["estado"] for f in filas)))
    return dict(corte=ultimo.isoformat(), consulta=ahora.isoformat(timespec="seconds"),
                resumen=resumen, revision=filas)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directorio", type=Path)
    parser.add_argument("salida", type=Path)
    args = parser.parse_args()
    logging.disable(logging.CRITICAL)
    if sys.platform == "linux":
        signal.signal(signal.SIGALRM, agotar_plazo)
    exigir(not args.salida.resolve().is_relative_to(args.directorio.resolve()))
    informe = revisar(args.directorio)
    guardar(args.salida, informe)
    print(json.dumps(informe["resumen"]))
    estados = informe["resumen"]["estados"]
    if "fuente_incompleta" in estados or "error_pdf" in estados:
        sys.exit("La revisión se completó parcialmente. Reintentar las consultas fallidas.")
