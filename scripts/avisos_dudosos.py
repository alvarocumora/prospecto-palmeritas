"""Lista de avisos publicados que el lector no pudo ubicar, con el lugar donde podrían estar.

Lee solo la copia ya archivada en `data/boletin-cl`: no consulta el Diario Oficial ni abre ningún PDF.
Un aviso sin ubicar no se dibuja, pero tampoco se calla: en sus comunas nadie puede leer «libre».
No escribe titulares, nombres ni texto de los avisos.
"""

import argparse
import json
import math
import re
from collections import Counter
from pathlib import Path

from boletin_utm import SALIDAS, exigir, geometria, guardar, indice, leer, recuperar, revisados

LUGARES = json.loads(
    (Path(__file__).resolve().parents[1] / "config/avisos-lugares.json").read_text(encoding="utf-8")
)
COMUNAS = {
    r: {c: p for cs in provincias.values() for c, p in cs.items()}
    for r, provincias in LUGARES["regiones"].items()
}
REGION_DE = {c: r for r, cs in COMUNAS.items() for c in cs}
# Los puntos son el centro de cada comuna: el margen cubre lo que se extiende más allá de ellos.
MARGEN = 1.2


def grados(este, norte, huso):
    """Latitud y longitud aproximadas (WGS84, sur). Sirve para saber en qué región cae, nunca para dibujar."""
    a, f = 6378137.0, 1 / 298.257223563
    e2 = f * (2 - f)
    e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    mu = (norte - 1e7) / 0.9996 / (a * (1 - e2 / 4 - 3 * e2**2 / 64 - 5 * e2**3 / 256))
    fi = (
        mu
        + (3 * e1 / 2 - 27 * e1**3 / 32) * math.sin(2 * mu)
        + (21 * e1**2 / 16 - 55 * e1**4 / 32) * math.sin(4 * mu)
        + 151 * e1**3 / 96 * math.sin(6 * mu)
    )
    s, c, t = math.sin(fi), math.cos(fi), math.tan(fi)
    n, r = a / math.sqrt(1 - e2 * s * s), a * (1 - e2) / (1 - e2 * s * s) ** 1.5
    ep, d = e2 / (1 - e2), (este - 5e5) / 0.9996 / n
    lat = fi - n * t / r * (d**2 / 2 - (5 + 3 * t * t + 10 * ep * c * c) * d**4 / 24)
    lon = (d - (1 + 2 * t * t + ep * c * c) * d**3 / 6) / c
    return math.degrees(lat), math.degrees(lon) + huso * 6 - 183


def sede(juzgado):
    """«2° JUZGADO DE LETRAS CIVIL DE ANTOFAGASTA» → ANTOFAGASTA. None si no está en la tabla."""
    s = re.sub(r"^.*\b(?:CIVIL|LETRAS|GARANTIA|GAR)\b[ .]*(?:DE )?", "", juzgado or "").strip(" .")
    return s if s in LUGARES["juzgados"] else None


def lugar(aviso, juzgado=None):
    """El juzgado es una pista adicional. Nunca reduce el ámbito del índice."""
    region = (aviso.get("region") or "").replace(" GRAL. ", " GENERAL ")
    provincia = aviso.get("provincia")
    if provincia == "Coihaique":
        provincia = "Coyhaique"
    provincias = LUGARES["regiones"].get(region)
    if not provincias:
        # El juzgado sin una región verificable no descarta ningún territorio.
        return [], "sin_lugar"
    declaradas = provincias.get(provincia)
    sugeridas = LUGARES["juzgados"].get(sede(juzgado), ())
    return sorted(set(declaradas or COMUNAS[region]).union(sugeridas)), (
        "provincia" if declaradas else "region"
    )


def centro(medidas):
    if "vertices" in medidas:
        xs, ys = zip(*medidas["vertices"])
        return (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    return medidas["este"], medidas["norte"]


def husos(medidas, comunas):
    """Husos con los que las cifras caen en la región del aviso. La región la dice el índice, no se supone."""
    regiones = {REGION_DE[c] for c in comunas}
    hallados = []
    for huso in (18, 19):
        if "huso" in medidas and (type(medidas["huso"]) is not int or medidas["huso"] != huso):
            continue
        lat, lon = grados(*centro(medidas), huso)
        for r in regiones:
            ys, xs = zip(*COMUNAS[r].values())
            if min(ys) - MARGEN <= lat <= max(ys) + MARGEN and min(xs) - MARGEN <= lon <= max(xs) + MARGEN:
                hallados.append(huso)
                break
    return hallados


def posiciones(medidas, comunas):
    """Hipótesis de lectura, sin atribuir una omisión legal a un fallo de lectura."""
    lista = []
    exigir("datum" not in medidas)
    for huso in husos(medidas, comunas):
        # Art. 16. Al sur de 43°30′ puede corresponder SAD69. La capa no lo admite.
        # Conservar la advertencia también cerca del límite por la aproximación usada.
        if grados(*centro(medidas), huso)[0] <= -43.49:
            return []
        for datum in ("PSAD56", "WGS84"):
            lista.append(geometria(dict(medidas, datum=datum, huso=huso)))
    return lista


def clasificar(aviso, ficha, ubicado, leido):
    """Si una geometría contradice otra evidencia, el aviso queda en revisión."""
    if ubicado and "sin_datum" not in ficha and not ficha.get("conflicto"):
        return None
    comunas, dato = lugar(aviso, ficha.get("juzgado"))
    fila = dict(cve=aviso["cve"], fecha=aviso["fecha"], tipo=aviso["tipo"], comunas=comunas, segun=dato)
    juzgado = sede(ficha.get("juzgado"))
    if juzgado:
        fila["sugeridas"] = sorted(LUGARES["juzgados"][juzgado])
    if ubicado or ficha.get("conflicto"):
        fila["motivo"] = "conflicto"
    elif "sin_datum" in ficha:
        medidas = ficha["sin_datum"]
        fila["motivo"] = "sin_datum"
        if comunas:
            try:
                if "huso_declarado" in ficha:
                    medidas = dict(medidas, huso=ficha["huso_declarado"])
                if not husos(medidas, comunas):
                    fila["motivo"] = "cifras_fuera_de_la_region"
                elif candidatas := posiciones(medidas, comunas):
                    fila["posiciones"] = candidatas
                else:
                    fila["motivo"] = "revisar_datum_austral"
            except (KeyError, TypeError, ValueError, ArithmeticError):
                fila["motivo"] = "conflicto"
    else:
        fila["motivo"] = "no_entendido" if leido else "sin_leer"
    return fila


def dudosos(directorio):
    ultimo, avisos, ediciones = indice(directorio / "recientes.json")
    filas, resumen = [], {}
    for tipo, (archivo, fuente) in SALIDAS.items():
        # Si falta un archivo de geometrías, todo ese tipo quedaría como dudoso sin serlo: mejor no publicar nada.
        exigir((directorio / archivo).exists())
        ubicados = recuperar(directorio / archivo, ultimo, avisos, ediciones, tipo, fuente)
        ruta = directorio / archivo.replace("-utm", "-tramites")
        # Un fichero dañado podría ocultar un conflicto. No publicar una lista incompleta.
        fichas = leer(ruta, "bom-cl-tramites")["avisos"] if ruta.exists() or ruta.is_symlink() else {}
        exigir(isinstance(fichas, dict) and all(isinstance(f, dict) for f in fichas.values()))
        leidos = revisados(directorio / archivo.replace("-utm", "-revisados"), avisos)
        propios = [a for a in avisos.values() if a["tipo"] == tipo]
        motivos, precision = Counter(), Counter()
        for a in propios:
            cve = a["cve"]
            fila = clasificar(a, fichas.get(cve, {}), cve in ubicados, cve in leidos)
            if fila is not None:
                motivos[fila["motivo"]] += 1
                precision[fila["segun"]] += 1
                filas.append(fila)
        resumen[tipo] = dict(
            avisos=len(propios),
            ubicados=len(propios) - sum(motivos.values()),
            motivos=dict(motivos),
            segun=dict(precision),
        )
    filas.sort(key=lambda f: (f["fecha"], f["cve"]), reverse=True)
    return dict(
        version=1, fuente="bom-cl-dudosos", actualizado=ultimo.isoformat(), resumen=resumen, avisos=filas
    )


def tabla(datos):
    """Resumen por comuna, para revisar a mano. Un aviso que puede estar en varias comunas cuenta en cada una."""
    con, sin = Counter(), Counter()
    for f in datos["avisos"]:
        for c in f["comunas"] or ["(sin lugar)"]:
            (con if "posiciones" in f else sin)[c] += 1
    lineas = ["| Comuna | Sin ubicar | Con posiciones hipotéticas |", "|---|---|---|"]
    for c in sorted({*con, *sin}, key=lambda c: (-sin[c] - con[c], c)):
        lineas.append(f"| {c} | {sin[c]} | {con[c]} |")
    return "\n".join(lineas)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directorio", type=Path, help="copia de la rama data/boletin-cl")
    parser.add_argument("salida", type=Path)
    parser.add_argument("--comunas", action="store_true", help="muestra el recuento por comuna")
    args = parser.parse_args()
    datos = dudosos(args.directorio)
    guardar(args.salida, datos)
    print(json.dumps(datos["resumen"], ensure_ascii=False))
    if args.comunas:
        print(tabla(datos))
