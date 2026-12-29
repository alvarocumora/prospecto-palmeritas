"""Revisa PDF locales por CVE sin descargas.

Cada mes conserva un índice, los resultados del lector diario y una bitácora privada
de huellas y versiones. Un error de extracción no detiene los otros documentos.
"""

import argparse
import hashlib
import io
import json
import sqlite3
from collections import defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory

import boletin_consenso as consenso
import boletin_utm as utm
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
        fecha, filas, recuento = utm.indice(ruta)
        numero = ruta.stem[11:]
        exigir(
            ruta.name == f"{fecha.isoformat()}-{numero}.json" and recuento == {(fecha, numero): len(filas)}
        )
        exigir(not vistos.intersection(filas))
        vistos.update(filas)
        ediciones.append(dict(fecha=fecha.isoformat(), numero=numero, cantidad=len(filas)))
        avisos.extend(filas.values())
    return dict(
        version=1, fuente="bom-cl", actualizado=ediciones[-1]["fecha"], ediciones=ediciones, avisos=avisos
    )


def contenido(archivo):
    if archivo.is_symlink() or not archivo.is_file():
        raise FileNotFoundError(archivo.stem)
    with archivo.open("rb") as f:
        datos = f.read(MAX_PDF + 1)
    exigir(0 < len(datos) <= MAX_PDF)
    return datos


def extraer(datos):
    from pypdf import PdfReader

    pdf = PdfReader(io.BytesIO(datos))
    exigir(0 < len(pdf.pages) <= 12)
    paginas = []
    for pagina in pdf.pages:
        texto = pagina.extract_text()
        # Una página escaneada podría contener una rectificación.
        exigir(texto and texto.strip())
        paginas.append(texto)
        exigir(sum(map(len, paginas)) + len(paginas) - 1 <= 512 * 1024)
    return "\n".join(paginas)


def lector_local(carpeta):
    def leer_pdf(url):
        ruta = PDF.fullmatch(url)
        exigir(ruta)
        return extraer(contenido(carpeta / f"{ruta[3]}.pdf"))

    return leer_pdf


def interpretar(aviso, texto):
    """Aísla el CVE para que el lector diario nunca reutilice resultados de otro original."""
    _, numero = utm.identidad(aviso)
    cve, tipo, fecha = aviso["cve"], aviso["tipo"], aviso["fecha"]
    nombre, fuente = SALIDAS[tipo]
    with TemporaryDirectory() as temporal:
        tmp = Path(temporal).resolve()
        guardar(
            tmp / "recientes.json",
            dict(
                version=1,
                fuente="bom-cl",
                actualizado=fecha,
                ediciones=[dict(fecha=fecha, numero=numero, cantidad=1)],
                avisos=[aviso],
            ),
        )
        generar(tmp, tipo=tipo, leer_pdf=lambda _: texto)
        candidatos = utm.leer(tmp / nombre, fuente)["candidatos"]
        fichas = utm.leer(tmp / nombre.replace("-utm", "-tramites"), "bom-cl-tramites")["avisos"]
    ficha = fichas.get(cve, {})
    if "sin_datum" in ficha:
        normal = consenso.limpiar(texto)
        _, husos = consenso.referencias(normal)
        if len(husos) > 1 or not husos <= {18, 19} or consenso._NORTE.search(normal):
            ficha["conflicto"] = True
        elif husos:
            ficha["huso_declarado"] = husos.pop()
    return candidatos[0]["candidato"] if candidatos else None, ficha


def revisar(aviso, datos, bitacora, leer_pdf, cuenta):
    cve = aviso["cve"]
    ruta = bitacora / f"{cve}.json"
    anterior = utm.leer(ruta, "bom-cl-lectura") if ruta.exists() else None
    clave = dict(
        sha256=hashlib.sha256(datos).hexdigest(),
        lector=utm.LECTOR,
        version_ficha=utm.FICHA,
        tipo=aviso["tipo"],
        pdf=aviso["pdf"],
    )
    if anterior and anterior["clave"] == clave:
        return anterior
    cuenta["intentos"] += 1
    try:
        texto = leer_pdf(aviso["pdf"]) if leer_pdf else extraer(datos)
        exigir(texto and texto.strip() and len(texto) <= 512 * 1024)
    except (MemoryError, ImportError):
        raise
    except Exception:
        # Solo se aísla la extracción. Una escritura fallida no puede parecer un PDF ilegible.
        cuenta["errores"] += 1
        return None
    candidato, ficha = interpretar(aviso, texto)
    if anterior:
        # Archivar sin texto ni originales. Cambiar de huella no resuelve una contradicción.
        previo = anterior["ficha"]
        if (
            previo.get("conflicto")
            or (anterior["candidato"] is not None and anterior["candidato"] != candidato)
            or ("sin_datum" in previo and previo["sin_datum"] != ficha.get("sin_datum"))
            or ("huso_declarado" in previo and previo["huso_declarado"] != ficha.get("huso_declarado"))
        ):
            ficha["conflicto"] = True
        sello = hashlib.sha256(ruta.read_bytes()).hexdigest()
        guardar(bitacora / f"{cve}-{sello}.json", anterior)
    registro = dict(version=1, fuente="bom-cl-lectura", clave=clave, candidato=candidato, ficha=ficha)
    guardar(ruta, registro)
    return registro


def procesar(archivo, carpeta, salida, desde=None, hasta=None, *, leer_pdf=None):
    """Reconstruye cada mes desde sus lecturas verificadas, incluso si un PDF se retiró."""
    resumen = {}
    for mes, rutas in meses(archivo, desde, hasta).items():
        datos = indice_del_mes(rutas)
        destino = salida / mes
        bitacora = destino / "lecturas"
        exigir(not destino.is_symlink() and not bitacora.is_symlink())
        cuenta = dict(avisos=len(datos["avisos"]), con_pdf=0)
        resumen[mes] = cuenta
        resultados = {}
        for aviso in datos["avisos"]:
            cve = aviso["cve"]
            try:
                original = contenido(carpeta / f"{cve}.pdf")
            except (OSError, ValueError):
                continue
            cuenta["con_pdf"] += 1
            bitacora.mkdir(parents=True, exist_ok=True)
            cifras = cuenta.setdefault(aviso["tipo"], dict(intentos=0, errores=0, candidatos=0, conflictos=0))
            lectura = revisar(aviso, original, bitacora, leer_pdf, cifras)
            if lectura:
                resultados[cve] = (aviso, lectura)
        if not destino.exists():
            continue
        guardar(destino / "recientes.json", datos)
        for tipo, (nombre, fuente) in SALIDAS.items():
            candidatos, fichas, vistos = [], {}, []
            for cve, (aviso, r) in resultados.items():
                if aviso["tipo"] != tipo:
                    continue
                fichas[cve] = r["ficha"]
                if r["ficha"].get("conflicto"):
                    cuenta[tipo]["conflictos"] += 1
                elif r["candidato"]:
                    candidatos.append(
                        dict(
                            cve=cve,
                            fecha=aviso["fecha"],
                            pdf=aviso["pdf"],
                            candidato=utm.geometria(r["candidato"]),
                        )
                    )
                    cuenta[tipo]["candidatos"] += 1
                    continue
                vistos.append(cve)
            guardar(
                destino / nombre,
                dict(version=1, fuente=fuente, actualizado=datos["actualizado"], candidatos=candidatos),
            )
            guardar(
                destino / nombre.replace("-utm", "-tramites"),
                dict(version=1, fuente="bom-cl-tramites", avisos=fichas),
            )
            guardar(
                destino / nombre.replace("-utm", "-revisados"),
                dict(version=1, fuente="bom-cl-revisados", lector=utm.LECTOR, cves=sorted(vistos)),
            )
    return resumen


def cobertura(archivo, inventario=None):
    """El cotejo nacional comparte el verificador de fechas, números y huellas del histórico."""
    if inventario is None:
        resultado = {}
        for mes, rutas in meses(archivo).items():
            datos = indice_del_mes(rutas)
            fila = resultado.setdefault(mes[:4], dict(ediciones=None, con_indice=0, avisos=0))
            fila["con_indice"] += len(datos["ediciones"])
            fila["avisos"] += len(datos["avisos"])
        return resultado
    from motor_boletin import historico

    db = sqlite3.connect(":memory:")
    try:
        db.executescript(historico.ESQUEMA)
        historico.cargar_indice(db, archivo, inventario, "consulta-local")
        return {
            ano: dict(
                ediciones=total, con_indice=coinciden, faltantes=faltan, adicionales=otras, avisos=avisos
            )
            for ano, total, coinciden, faltan, otras, avisos in db.execute(
                """SELECT substr(mes,1,4), sum(inventariadas), sum(cotejadas), sum(faltantes),
                          sum(adicionales), sum(avisos) FROM cobertura GROUP BY 1 ORDER BY 1"""
            )
        }
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archivo", type=Path, help="copia de la rama data/boletin-cl")
    parser.add_argument("carpeta", type=Path, nargs="?", help="carpeta con los PDF, uno por CVE")
    parser.add_argument("salida", type=Path, nargs="?", help="directorio privado, fuera de la rama de datos")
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
