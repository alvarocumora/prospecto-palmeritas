"""Lee avisos desde una carpeta de PDF que ya están en el computador, sin descargar nada.

Sirve para la historia del Boletín (desde 2017) una vez que el Diario Oficial entregue los archivos o autorice
su descarga. Cada PDF se llama como su CVE: `2867032.pdf`. Usa los mismos lectores y las mismas exigencias que
la lectura diaria, y deja un directorio por mes con el formato de `data/boletin-cl`.
"""
import argparse
import json
from collections import defaultdict
from pathlib import Path

import boletin_utm
from boletin_utm import SALIDAS, exigir, generar, guardar
from project_bom_layer import PDF

MAX_PDF = 8_000_000


def meses(archivo, desde=None, hasta=None):
    """Ediciones archivadas, agrupadas por mes."""
    grupos = defaultdict(list)
    for ruta in sorted((archivo / "ediciones").glob("*.json")):
        mes = ruta.name[:7]
        if (desde or mes) <= mes <= (hasta or mes):
            grupos[mes].append(ruta)
    return grupos


def indice_del_mes(rutas):
    ediciones, avisos, vistos = [], [], set()
    for ruta in rutas:
        datos = json.loads(ruta.read_text(encoding="utf-8"))
        exigir(datos["version"] == 1 and datos["fuente"] == "bom-cl")
        ediciones += datos["ediciones"]
        avisos += datos["avisos"]
    for a in avisos:
        exigir(a["cve"] not in vistos)
        vistos.add(a["cve"])
    return dict(version=1, fuente="bom-cl", actualizado=max(e["fecha"] for e in ediciones), ediciones=ediciones, avisos=avisos)


def lector_local(carpeta):
    """Texto de un PDF de la carpeta. Falla si no está: queda pendiente, no como leído sin resultado."""
    def leer_pdf(url):
        ruta = PDF.fullmatch(url)
        exigir(ruta)
        archivo = carpeta / f"{ruta[3]}.pdf"
        if not archivo.is_file() or archivo.is_symlink():
            raise FileNotFoundError(ruta[3])
        exigir(archivo.stat().st_size <= MAX_PDF)
        from pypdf import PdfReader
        pdf = PdfReader(archivo)
        exigir(len(pdf.pages) <= 12)
        texto = "\n".join(p.extract_text() or "" for p in pdf.pages)
        exigir(len(texto) <= 512 * 1024)
        return texto
    return leer_pdf


def procesar(archivo, carpeta, salida, desde=None, hasta=None, *, leer_pdf=None):
    """Un resumen por mes. Los meses sin ningún PDF en la carpeta se informan y no se crean."""
    leer_pdf = leer_pdf or lector_local(carpeta)
    presentes = {p.stem for p in carpeta.glob("*.pdf")}
    resumen = {}
    for mes, rutas in meses(archivo, desde, hasta).items():
        datos = indice_del_mes(rutas)
        faltan = {a["cve"] for a in datos["avisos"]} - presentes
        cuenta = dict(avisos=len(datos["avisos"]), con_pdf=len(datos["avisos"]) - len(faltan))
        resumen[mes] = cuenta
        if not cuenta["con_pdf"]:
            continue
        destino = salida / mes
        destino.mkdir(parents=True, exist_ok=True)
        guardar_indice(destino / "recientes.json", datos)
        for tipo in SALIDAS:
            if not any(a["tipo"] == tipo and a["cve"] in presentes for a in datos["avisos"]):
                # Sin documentos de esta clase: un archivo vacío, para que la lista de dudosos los cuente.
                if not (destino / SALIDAS[tipo][0]).exists():
                    guardar(destino / SALIDAS[tipo][0], dict(version=1, fuente=SALIDAS[tipo][1],
                                                            actualizado=datos["actualizado"], candidatos=[]))
                continue
            r = generar(destino, tipo=tipo, atraso=boletin_utm.MAX_FILAS, leer_pdf=leer_pdf, pausa=lambda _: None)
            cuenta[tipo] = {k: r[k] for k in ("intentos", "errores", "candidatos")}
    return resumen


def guardar_indice(ruta, datos):
    contenido = json.dumps(datos, ensure_ascii=False, separators=(",", ":")) + "\n"
    exigir(len(contenido.encode()) <= boletin_utm.MAX_BYTES)
    ruta.write_text(contenido, encoding="utf-8")


def cobertura(archivo, inventario=None):
    """Lo que falta por año: ediciones del inventario oficial sin índice y avisos indexados."""
    archivadas, avisos = defaultdict(int), defaultdict(int)
    for ruta in (archivo / "ediciones").glob("*.json"):
        archivadas[ruta.name[:4]] += 1
        avisos[ruta.name[:4]] += len(json.loads(ruta.read_text(encoding="utf-8"))["avisos"])
    total = defaultdict(int)
    if inventario:
        for linea in inventario.read_text(encoding="utf-8").splitlines()[1:]:
            total[linea[:4]] += 1
    return {a: dict(ediciones=total.get(a), con_indice=archivadas[a], avisos=avisos[a]) for a in sorted({*total, *archivadas})}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archivo", type=Path, help="copia de la rama data/boletin-cl")
    parser.add_argument("carpeta", type=Path, nargs="?", help="carpeta con los PDF, uno por CVE")
    parser.add_argument("salida", type=Path, nargs="?")
    parser.add_argument("--desde", help="mes AAAA-MM")
    parser.add_argument("--hasta", help="mes AAAA-MM")
    parser.add_argument("--inventario", type=Path)
    args = parser.parse_args()
    if not args.carpeta:
        for a, c in cobertura(args.archivo, args.inventario).items():
            print(a, c)
    else:
        exigir(args.salida is not None)
        for mes, r in procesar(args.archivo, args.carpeta, args.salida, args.desde, args.hasta).items():
            print(mes, json.dumps(r, ensure_ascii=False))
