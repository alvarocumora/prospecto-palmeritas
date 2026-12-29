"""Comprobar agregados públicos sin documentos, titulares ni geometrías."""

import io
import json
import sqlite3
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
from avisos_cobertura import cobertura, h


class Cobertura(unittest.TestCase):
    def test_antiguos_sin_region_conflictos_y_adicionales(self):
        c = sqlite3.connect(":memory:")
        self.addCleanup(c.close)
        c.executescript(h.ESQUEMA)
        c.execute("INSERT INTO origen VALUES('corte','2025-01-01','2026-01-01','hash','bom')")
        c.executescript(
            """
            INSERT INTO ediciones VALUES ('41000','2018-01-01',1,2,'hash'),
                                         ('43000','2019-01-01',1,NULL,NULL),
                                         ('44000','2026-01-01',0,1,'hash');
            INSERT INTO avisos(cve,numero,fecha,tipo,nombre,region,provincia,pdf,estado)
            VALUES ('1000001','41000','2018-01-01','pedimento','Reservado','REGIÓN DE COQUIMBO','Choapa','url','sin_lectura'),
                   ('1000002','41000','2018-01-01','pedimento','Reservado',NULL,NULL,'url','conflicto'),
                   ('1000003','44000','2026-01-01','pedimento','Reservado','REGIÓN DE COQUIMBO','Choapa','url','sin_ubicar');
        """
        )
        salida = io.StringIO()
        datos = cobertura(c, {("pedimento", "1000001"): "JUZGADO DE LETRAS DE ILLAPEL"}, salida)
        self.assertEqual(
            [datos[k] for k in ("inventariadas", "cotejadas", "faltantes", "adicionales")], [2, 1, 1, 1]
        )
        self.assertEqual(datos["pendientes"], 3)
        self.assertEqual(datos["sin_territorio"], 1)
        self.assertEqual(datos["por_comuna"]["Los Vilos"], 2)
        self.assertFalse(datos["disponibilidad_acreditada"])
        detalle = [json.loads(s) for s in salida.getvalue().splitlines()]
        self.assertEqual([x["estado"] for x in detalle], ["sin_ubicar", "sin_lectura", "conflicto"])
        self.assertEqual(detalle[-1]["motivo"], "conflicto")
        for dato in ("1000001", "Reservado", "url", "juzgado", "posiciones", "cve"):
            self.assertNotIn(dato, json.dumps(datos))

    def test_rechaza_inventario_inconsistente(self):
        c = sqlite3.connect(":memory:")
        self.addCleanup(c.close)
        c.executescript(h.ESQUEMA)
        c.execute("INSERT INTO origen VALUES('corte','2025-01-01','2025-01-01','hash','bom')")
        c.execute("INSERT INTO ediciones VALUES ('41000','2018-01-01',1,2,'hash')")
        with self.assertRaises(ValueError):
            cobertura(c, {}, io.StringIO())
