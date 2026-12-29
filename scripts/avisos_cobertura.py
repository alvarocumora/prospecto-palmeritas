"""Une el estado histórico por CVE con la alerta territorial. No lee PDF ni usa la red."""

import argparse
from collections import Counter
import json
from pathlib import Path
import sqlite3

import avisos_dudosos as d
from motor_boletin import historico as h


def cobertura(db, fichas, detalle):
    """El detalle privado conserva cada CVE. El agregado territorial cuenta una vez por comuna."""
    _, corte, hasta = db.execute("SELECT revision,corte,fecha_indice FROM origen").fetchone()
    inventariadas, cotejadas, faltantes, adicionales, total = db.execute(
        "SELECT sum(inventariadas),sum(cotejadas),sum(faltantes),sum(adicionales),sum(avisos) FROM cobertura"
    ).fetchone()
    estados = dict(db.execute("SELECT estado,count(*) FROM avisos GROUP BY estado"))
    h.exigir(
        total == sum(estados.values()) and inventariadas == cotejadas + faltantes, "Totales incompatibles"
    )
    pendientes = total - estados.get("referencial", 0)
    por_comuna, globales, filas = Counter(), 0, 0
    consulta = """SELECT cve,numero,fecha,tipo,region,provincia,estado,sin_datum
                  FROM pendientes ORDER BY fecha DESC,cve"""
    for cve, numero, fecha, tipo, region, provincia, estado, medidas in db.execute(consulta):
        aviso = dict(cve=cve, fecha=fecha, tipo=tipo, region=region, provincia=provincia)
        # El juzgado puede ampliar el ámbito. La existencia de un conflicto la decide el histórico.
        ficha = dict(juzgado=fichas.get((tipo, cve)), conflicto=estado == "conflicto")
        if medidas and estado == "sin_datum":
            ficha["sin_datum"] = json.loads(medidas)
        fila = d.clasificar(aviso, ficha, False, estado != "sin_lectura")
        fila.update(estado=estado, edicion=numero, region=region, provincia=provincia)
        if fila["comunas"]:
            por_comuna.update(set(fila["comunas"]))
        else:
            globales += 1
        detalle.write(json.dumps(fila, ensure_ascii=False, separators=(",", ":")) + "\n")
        filas += 1
    h.exigir(filas == pendientes, "Faltan pendientes en la revisión territorial")
    return dict(
        version=1,
        fuente="bom-cl-cobertura",
        actualizado=hasta,
        corte_inventario=corte,
        inventariadas=inventariadas,
        cotejadas=cotejadas,
        faltantes=faltantes,
        adicionales=adicionales,
        avisos=total,
        pendientes=pendientes,
        estados=estados,
        sin_territorio=globales,
        por_comuna=dict(sorted(por_comuna.items())),
        limites=[dict(desde=a, hasta=b, motivo=t) for a, b, t in db.execute("SELECT * FROM limites")],
        disponibilidad_acreditada=False,
    )


def generar(archivo, destino, inventario=h.INVENTARIO):
    if h.git(archivo, "status", "--porcelain"):
        raise ValueError("Se requiere una copia limpia de la rama de datos")
    r = h.construir(archivo, inventario, destino)
    fichas = {}
    for tipo, (nombre, _) in d.SALIDAS.items():
        ruta = archivo / nombre.replace("-utm", "-tramites")
        if ruta.exists() or ruta.is_symlink():
            for cve, ficha in d.leer(ruta, "bom-cl-tramites")["avisos"].items():
                fichas[tipo, cve] = ficha.get("juzgado")
    db = sqlite3.connect((destino / "historico.sqlite").resolve().as_uri() + "?mode=ro", uri=True)
    try:
        with (destino / "pendientes-territorio.jsonl").open("x", encoding="utf-8") as detalle:
            publico = cobertura(db, fichas, detalle)
    finally:
        db.close()
    h.exigir(
        r["revision"] == h.revision(archivo) and not h.git(archivo, "status", "--porcelain"),
        "El archivo cambió durante el cruce",
    )
    (destino / "cobertura.json").write_text(
        json.dumps(publico, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n",
        encoding="utf-8",
    )
    return publico


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archivo", type=Path)
    p.add_argument("salida", type=Path)
    args = p.parse_args()
    datos = generar(args.archivo, args.salida)
    print(json.dumps({k: v for k, v in datos.items() if k != "por_comuna"}, ensure_ascii=False))
