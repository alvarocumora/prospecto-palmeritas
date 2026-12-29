"""Reconstruye una copia privada desde el archivo de Git. No contacta sitios ni bases remotas."""

import argparse
import csv
import hashlib
import json
import os
import re
import sqlite3
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import boletin_utm as utm

CORTE_INICIAL = "2017-07-03"
SELLO = json.loads(Path(__file__).with_name("inventario.json").read_text(encoding="utf8"))
INVENTARIO = Path(__file__).resolve().parents[2] / "config/boletin-seed" / SELLO["archivo"]
ESQUEMA = """
PRAGMA foreign_keys=ON;
PRAGMA user_version=1;
CREATE TABLE origen(revision TEXT NOT NULL, corte TEXT NOT NULL, fecha_indice TEXT NOT NULL,
                     inventario_sha256 TEXT NOT NULL, fuente TEXT NOT NULL);
CREATE TABLE ediciones(numero TEXT PRIMARY KEY,fecha TEXT NOT NULL,inventario INTEGER NOT NULL,
                       cantidad INTEGER,sha256 TEXT, CHECK((cantidad IS NULL)=(sha256 IS NULL)));
CREATE TABLE avisos(cve TEXT PRIMARY KEY, numero TEXT NOT NULL REFERENCES ediciones(numero),
  fecha TEXT NOT NULL, tipo TEXT NOT NULL, nombre TEXT NOT NULL, region TEXT, provincia TEXT,
  comuna TEXT, pdf TEXT NOT NULL, estado TEXT NOT NULL DEFAULT 'sin_lectura',
  candidato TEXT, sin_datum TEXT, revision_lectura TEXT, fuera_ventana INTEGER NOT NULL DEFAULT 0,
  CHECK(estado IN ('sin_lectura','sin_ubicar','sin_datum','conflicto','referencial')),
  CHECK((estado='referencial')=(candidato IS NOT NULL)));
CREATE INDEX fecha_tipo ON avisos(fecha,tipo,cve);
CREATE INDEX ambito ON avisos(provincia,region,estado);
CREATE INDEX por_edicion ON avisos(numero);
CREATE VIEW limites AS SELECT '2017-01-01' desde,'2017-07-02' hasta,
 'Falta el inventario de los editores anteriores' motivo
 UNION ALL SELECT date(corte,'+1 day'),fecha_indice,'Fuera del calendario cotejado'
 FROM origen WHERE fecha_indice>corte;
CREATE VIEW pendientes AS SELECT * FROM avisos WHERE estado!='referencial';
CREATE VIEW cobertura AS SELECT substr(fecha,1,7) mes,sum(inventario) inventariadas,
 sum(inventario AND cantidad IS NOT NULL) cotejadas,
 sum(inventario AND cantidad IS NULL) faltantes, sum(NOT inventario) adicionales,
 coalesce(sum(cantidad),0) avisos FROM ediciones GROUP BY mes;
CREATE VIEW revision_territorial AS SELECT coalesce(region,'Región por determinar') region,
 coalesce(provincia,'Provincia por determinar') provincia,coalesce(comuna,'Comuna por determinar') comuna,
 tipo,estado,count(*) cantidad FROM pendientes GROUP BY 1,2,3,4,5;
"""


def exigir(ok, motivo):
    if not ok:
        raise ValueError(motivo)


def git(raiz, *args):
    # Una copia incompleta nunca debe iniciar una descarga implícita.
    env = dict(os.environ, GIT_NO_LAZY_FETCH="1", GIT_TERMINAL_PROMPT="0", GIT_ALLOW_PROTOCOL="")
    return subprocess.check_output(
        ["git", "--no-replace-objects", "-C", str(raiz), *args], env=env, timeout=60, stderr=subprocess.PIPE
    )


def revision(raiz):
    exigir(
        git(raiz, "rev-parse", "--is-shallow-repository").strip() == b"false",
        "Falta historia de Git. Usar una copia completa de la rama de datos.",
    )
    exigir(
        not git(raiz, "status", "--porcelain", "--", "catalogo.json", "ediciones"),
        "Hay ediciones locales sin versionar o alteradas",
    )
    return git(raiz, "rev-parse", "HEAD").decode().strip()


def cargar_indice(db, raiz, inventario, rev):
    hoy = datetime.now(ZoneInfo("America/Santiago")).date().isoformat()
    csv_bytes = inventario.read_bytes()
    if inventario.name == SELLO["archivo"]:
        exigir(hashlib.sha256(csv_bytes).hexdigest() == SELLO["sha256"], "Inventario oficial alterado")
    filas = csv.reader(csv_bytes.decode().splitlines())
    exigir(next(filas, []) == ["fecha", "edicion"], "Inventario inválido")
    ultimo = ""
    for fecha, numero in filas:
        exigir(re.fullmatch(r"[0-9]{5,6}", numero) and ultimo <= fecha <= hoy, "Inventario incoherente")
        utm.dia(fecha)
        db.execute("INSERT INTO ediciones VALUES(?,?,1,NULL,NULL)", (numero, fecha))
        ultimo = fecha
    exigir(
        ultimo and db.execute("SELECT min(fecha) FROM ediciones").fetchone()[0] == CORTE_INICIAL,
        "No se encontró la primera edición nacional",
    )
    if inventario.name == SELLO["archivo"]:
        exigir(
            ultimo == SELLO["corte"]
            and db.execute("SELECT count(*) FROM ediciones").fetchone()[0] == SELLO["ediciones"],
            "Corte o total del inventario inesperado",
        )
    cat = utm.leer(raiz / "catalogo.json", "bom-cl")
    carpeta = raiz / "ediciones"
    exigir(not carpeta.is_symlink() and carpeta.is_dir(), "Carpeta de ediciones inválida")
    reales = {p.name for p in carpeta.iterdir()}
    exigir(len(reales) == len(cat["ediciones"]) == cat["totalEdiciones"] > 0, "Faltan archivos o ediciones")
    fechas, total = [], 0
    for e in cat["ediciones"]:
        f, n = e["fecha"], e["numero"]
        nombre = f"{f}-{n}.json"
        exigir(e["archivo"] == "ediciones/" + nombre and nombre in reales, "Ruta o edición no única")
        reales.remove(nombre)
        ruta = carpeta / nombre
        fecha, avisos, cuenta = utm.indice(ruta)
        exigir(
            fecha.isoformat() == f and cuenta == {(fecha, n): e["cantidad"]} and len(avisos) > 0,
            "Edición incoherente",
        )
        huella = hashlib.sha256(ruta.read_bytes()).hexdigest()
        exigir(huella == e["sha256"], "La edición no coincide con su huella")
        previa = db.execute("SELECT fecha,cantidad FROM ediciones WHERE numero=?", (n,)).fetchone()
        if previa is None:
            db.execute("INSERT INTO ediciones VALUES(?,?,0,?,?)", (n, f, len(avisos), huella))
        else:
            exigir(previa == (f, None), "Edición repetida o fecha contradictoria")
            db.execute("UPDATE ediciones SET cantidad=?,sha256=? WHERE numero=?", (len(avisos), huella, n))
        for a in avisos.values():
            exigir(
                set(a) == {"cve", "fecha", "tipo", "nombre", "region", "provincia", "pdf"}
                and all(
                    isinstance(a[k], str) and len(a[k]) <= m and not re.search(r"[\x00-\x1f\ufffd]", a[k])
                    for k, m in [("nombre", 300), ("region", 120), ("provincia", 120)]
                ),
                "Campos de aviso inesperados",
            )
            db.execute(
                """INSERT INTO avisos(cve,numero,fecha,tipo,nombre,region,provincia,pdf)
                         VALUES(?,?,?,?,?,?,?,?)""",
                (
                    a["cve"],
                    n,
                    f,
                    a["tipo"],
                    a["nombre"],
                    a["region"] or None,
                    a["provincia"] or None,
                    a["pdf"],
                ),
            )
        fechas.append(f)
        total += len(avisos)
    exigir(
        not reales
        and min(fechas) == cat["primera"]
        and max(fechas) == cat["actualizado"]
        and total == cat["totalAvisos"],
        "Totales de catálogo inconsistentes",
    )
    db.execute(
        "INSERT INTO origen VALUES(?,?,?,?,?)",
        (
            rev,
            ultimo,
            max(fechas),
            hashlib.sha256(csv_bytes).hexdigest(),
            "Boletín Oficial de Minería · Diario Oficial de Chile",
        ),
    )


def inicio_ventana(db, reciente):
    # Un índice que perdió filas o encabezados no acredita la salida de un CVE por antigüedad.
    exigir(
        reciente["version"] == 1
        and reciente["fuente"] == "bom-cl"
        and 0 < len(reciente["ediciones"]) <= len(reciente["avisos"]) <= utm.MAX_FILAS,
        "Ventana móvil inválida",
    )
    fin = utm.dia(reciente["actualizado"])
    fechas, esperados = {}, {}
    for e in reciente["ediciones"]:
        n = e["numero"]
        fecha = utm.dia(e["fecha"])
        exigir(
            n not in fechas and fin - utm.VENTANA <= fecha <= fin, "Edición duplicada o fuera de la ventana"
        )
        filas = db.execute("SELECT cve,fecha,tipo,pdf FROM avisos WHERE numero=?", (n,)).fetchall()
        exigir(
            type(e["cantidad"]) is int and len(filas) == e["cantidad"] > 0,
            "Total de edición incoherente en ventana móvil",
        )
        fechas[n] = fecha
        for cve, dia, tipo, pdf in filas:
            exigir(dia == e["fecha"], "Fecha de edición incoherente en ventana móvil")
            esperados[cve] = (dia, tipo, pdf)
    for aviso in reciente["avisos"]:
        exigir(
            esperados.pop(aviso["cve"], None) == (aviso["fecha"], aviso["tipo"], aviso["pdf"]),
            "Identidad de aviso incoherente en ventana móvil",
        )
    exigir(not esperados and max(fechas.values()) == fin, "Ventana móvil incompleta")
    return min(fechas.values())


def instantaneas(db, raiz, rev, nombre):
    ruta = nombre + "-utm.json"
    ruta_ficha = nombre + "-tramites.json"
    ruta_vistos = nombre + "-revisados.json"
    cambios = (
        git(
            raiz,
            "log",
            "--first-parent",
            "--reverse",
            "--format=%H",
            rev,
            "--",
            ruta,
            ruta_ficha,
            ruta_vistos,
        )
        .decode()
        .splitlines()
    )
    for sha in cambios:
        objetos = {}
        for linea in (
            git(raiz, "ls-tree", "-l", sha, "--", ruta, ruta_ficha, ruta_vistos, "recientes.json")
            .decode()
            .splitlines()
        ):
            modo, clase, oid, tamano, archivo = linea.split()
            exigir(
                modo == "100644" and clase == "blob" and int(tamano) <= utm.MAX_BYTES,
                "Archivo de lectura inválido",
            )
            objetos[archivo] = json.loads(git(raiz, "cat-file", "blob", oid), object_pairs_hook=utm.objeto)
        exigir(ruta in objetos, "Falta el índice de geometrías de una revisión")
        inicio = inicio_ventana(db, objetos["recientes.json"])
        yield sha, objetos[ruta], objetos.get(ruta_ficha), objetos.get(ruta_vistos), inicio


def sin_referencia(c):
    # Sin crear un datum ni un huso ficticio. Estas medidas nunca alimentan el mapa.
    if not isinstance(c, dict):
        return False
    if set(c) == {"ha", "vertices"}:
        v = c["vertices"]
        return (
            isinstance(v, list)
            and 4 <= len(v) <= 99
            and all(
                isinstance(p, list)
                and len(p) == 2
                and all(type(x) in (int, float) for x in p)
                and 90000 <= p[0] <= 910000
                and 3000000 <= p[1] <= 8100000
                for p in v
            )
            and type(c["ha"]) in (int, float)
            and 0 < c["ha"] <= 5000
            and utm.mensura.simple([tuple(p) for p in v])
            and abs(utm.mensura.hectareas(v) - c["ha"]) <= 0.02
        )
    return (
        set(c) == {"este", "norte", "ancho", "alto", "ha"}
        and all(type(x) is int for x in c.values())
        and 90000 <= c["este"] <= 910000
        and 3000000 <= c["norte"] <= 8100000
        and 0 < c["ha"] <= 5000
        and 0 < c["ancho"] <= 50000
        and 0 < c["alto"] <= 50000
        and c["ancho"] * c["alto"] == 10000 * c["ha"]
    )


def conciliar(db, tipo, fuente, versiones):
    previos, conflictos, evaluados, sin_datum = {}, set(), {}, {}
    fechas = {}
    originales = {}
    anterior = None
    for sha, datos, fichas, vistos, inicio_real in versiones:
        exigir(datos["version"] == 1 and datos["fuente"] == fuente, "Fuente de geometría inesperada")
        hasta = utm.dia(datos["actualizado"])
        exigir(
            (not anterior or hasta >= anterior)
            and hasta <= datetime.now(ZoneInfo("America/Santiago")).date(),
            "Retroceso o fecha futura del lector",
        )
        anterior = hasta
        desde = hasta - utm.VENTANA
        actuales = set()
        exigir(
            inicio_real <= hasta and len(datos["candidatos"]) <= utm.MAX_FILAS,
            "El índice no corresponde al corte de lectura",
        )
        for a in datos["candidatos"]:
            cve = a["cve"]
            fecha, _ = utm.identidad(a)
            exigir(
                desde <= fecha <= hasta and cve not in actuales, "Candidato repetido o fuera de la ventana"
            )
            if cve not in fechas:
                fila = db.execute("SELECT tipo,fecha,pdf FROM avisos WHERE cve=?", (cve,)).fetchone()
                exigir(fila == (tipo, a["fecha"], a["pdf"]), "Candidato sin original concordante")
                fechas[cve] = fecha
                originales[cve] = a["pdf"]
            exigir(fechas[cve] == fecha and originales[cve] == a["pdf"], "Cambio de documento")
            actuales.add(cve)
            geo = utm.geometria(a["candidato"])
            exigir(("vertices" in geo) == (tipo == "mensura"), "Geometría incompatible con su acto")
            if (
                cve in sin_datum
                and {k: v for k, v in geo.items() if k not in ("datum", "huso")} != sin_datum[cve][0]
            ):
                conflictos.add(cve)
            if cve in previos and previos[cve][0] != geo:
                conflictos.add(cve)
            previos[cve] = (geo, sha)
        # Distinguir la eliminación durante la vigencia de la ventana del simple envejecimiento.
        # Una edición puede salir del índice en días sin publicación o por el límite
        # de bytes. La fecha del último PDF no es el inicio de la ventana real.
        for cve in set(previos) - actuales:
            if fechas[cve] >= inicio_real:
                conflictos.add(cve)
        if fichas is not None:
            exigir(fichas["version"] == 1 and fichas["fuente"] == "bom-cl-tramites", "Fichas incorrectas")
            for cve, fila in fichas["avisos"].items():
                if "sin_datum" in fila:
                    medidas = fila["sin_datum"]
                    if (
                        not sin_referencia(medidas)
                        or ("vertices" in medidas) != (tipo == "mensura")
                        or (cve in sin_datum and medidas != sin_datum[cve][0])
                    ):
                        conflictos.add(cve)
                    sin_datum[cve] = (medidas, sha)
                    if cve in actuales:
                        conflictos.add(cve)
        if vistos is not None:
            exigir(
                vistos["fuente"] == "bom-cl-revisados" and vistos["version"] == 1,
                "Cola de revisión incorrecta",
            )
            for cve in vistos["cves"]:
                evaluados[cve] = sha
    for cve in sorted(set(previos) | set(evaluados) | set(sin_datum)):
        geo, ref = previos.get(cve, (None, None))
        medidas, otra = sin_datum.get(cve, (None, None))
        if cve in conflictos:
            estado = "conflicto"
            geo = medidas = None
        elif geo:
            estado = "referencial"
            medidas = None
        else:
            estado = "sin_datum" if medidas else "sin_ubicar"
        r = db.execute(
            """UPDATE avisos SET estado=?,candidato=?,sin_datum=?,revision_lectura=?,fuera_ventana=?
                      WHERE cve=? AND tipo=?""",
            (
                estado,
                json.dumps(geo, separators=(",", ":")) if geo else None,
                json.dumps(medidas, separators=(",", ":")) if medidas else None,
                ref or otra or evaluados.get(cve),
                int(bool(geo) and cve not in actuales),
                cve,
                tipo,
            ),
        )
        exigir(r.rowcount == 1, "Lectura sin aviso o tipo contradictorio")


def resumen(db):
    rev, corte, ultimo = db.execute("SELECT revision,corte,fecha_indice FROM origen").fetchone()
    total, cotejo, fuera = db.execute(
        "SELECT sum(inventario),sum(inventario AND cantidad IS NOT NULL),sum(NOT inventario) FROM ediciones"
    ).fetchone()
    por_tipo = {}
    for tipo, estado, n in db.execute(
        "SELECT tipo,estado,count(*) FROM avisos GROUP BY tipo,estado ORDER BY tipo,estado"
    ):
        por_tipo.setdefault(tipo, {})[estado] = n
    return dict(
        revision=rev,
        desde_nacional=CORTE_INICIAL,
        corte_inventario=corte,
        ultima_archivada=ultimo,
        inventariadas=total,
        cotejadas=cotejo,
        pendientes=total - cotejo,
        adicionales=fuera,
        avisos=db.execute("SELECT count(*) FROM avisos").fetchone()[0],
        referencias_recuperadas=db.execute("SELECT sum(fuera_ventana) FROM avisos").fetchone()[0],
        por_tipo=por_tipo,
        disponibilidad_acreditada=False,
        primer_semestre_2017="Sin inventario de los editores anteriores",
        alcance="Solo pedimentos, manifestaciones y solicitudes de mensura. No acredita vigencia.",
    )


def exportar(db, carpeta, info):
    for nombre, query in [
        (
            "ediciones_pendientes",
            "SELECT fecha,numero FROM ediciones WHERE inventario AND cantidad IS NULL ORDER BY fecha,numero",
        ),
        ("cobertura_mensual", "SELECT * FROM cobertura ORDER BY mes"),
        ("limites_inventario", "SELECT * FROM limites ORDER BY desde"),
        ("por_territorio", "SELECT * FROM revision_territorial ORDER BY 1,2,3,4,5"),
        (
            "revision",
            "SELECT fecha,numero,cve,tipo,region,provincia,comuna,estado,pdf FROM pendientes ORDER BY fecha DESC,cve",
        ),
    ]:
        with (carpeta / (nombre + ".csv")).open("x", encoding="utf-8-sig", newline="") as f:
            w = csv.writer(f)
            rows = db.execute(query)
            w.writerow([d[0] for d in rows.description])
            for fila in rows:
                w.writerow(
                    [
                        ("'" + s if isinstance(s, str) and s.lstrip().startswith(("=", "+", "-", "@")) else s)
                        for s in fila
                    ]
                )
    (carpeta / "resumen.json").write_text(
        json.dumps(info, ensure_ascii=False, indent=2) + "\n", encoding="utf8"
    )


def construir(raiz, inventario, destino):
    raiz = raiz.resolve(strict=True)
    destino = destino.absolute()
    exigir(
        not destino.exists() and not destino.is_symlink() and not destino.is_relative_to(raiz),
        "Usar una nueva carpeta de salida fuera de la rama de datos",
    )
    rev = revision(raiz)
    with tempfile.TemporaryDirectory(dir=destino.parent, prefix=".bom-") as tmp:
        carpeta = Path(tmp)
        db = sqlite3.connect(carpeta / "historico.sqlite")
        try:
            db.executescript(ESQUEMA)
            with db:
                cargar_indice(db, raiz, inventario, rev)
                for tipo, (nombre, fuente) in utm.SALIDAS.items():
                    conciliar(db, tipo, fuente, instantaneas(db, raiz, rev, nombre.removesuffix("-utm.json")))
            exigir(
                db.execute("PRAGMA integrity_check").fetchone() == ("ok",)
                and not db.execute("PRAGMA foreign_key_check").fetchall(),
                "Copia SQLite inválida",
            )
            info = resumen(db)
            exportar(db, carpeta, info)
            exigir(revision(raiz) == rev, "La rama cambió durante el cálculo")
        finally:
            db.close()
        carpeta.rename(destino)
    return info


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("datos", type=Path)
    parser.add_argument("salida", type=Path)
    parser.add_argument("--inventario", type=Path, default=INVENTARIO)
    args = parser.parse_args()
    print(json.dumps(construir(args.datos, args.inventario, args.salida), ensure_ascii=False))
