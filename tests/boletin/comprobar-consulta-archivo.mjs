import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { consultarArchivoBoletin } from "../../src/lib/boletinArchivo.server.ts";
import { complementarBoletin } from "../../src/lib/boletinFusion.ts";

const fecha = "2026-12-23",
  numero = "44631",
  archivo = "ediciones/" + fecha + "-" + numero + ".json";
const datos = {
  version: 1,
  fuente: "bom-cl",
  actualizado: fecha,
  ediciones: [{ fecha, numero, cantidad: 2 }],
  avisos: [
    {
      cve: "100002",
      fecha,
      tipo: "pedimento",
      nombre: "DELTA",
      region: "REGIÓN DE ÑUBLE",
      provincia: "",
      pdf: "https://www.diariooficial.interior.gob.cl/publicaciones/2026/12/23/44631/07/100002.pdf",
    },
    {
      cve: "100001",
      fecha,
      tipo: "manifestacion",
      nombre: "ALFA",
      region: "REGIÓN DE COQUIMBO",
      provincia: "",
      pdf: "https://www.diariooficial.interior.gob.cl/publicaciones/2026/12/23/44631/07/100001.pdf",
    },
  ],
};
const texto = JSON.stringify(datos) + "\n";
const c = {
  version: 1,
  fuente: "bom-cl",
  primera: fecha,
  actualizado: fecha,
  totalEdiciones: 1,
  totalAvisos: 2,
  ediciones: [
    {
      fecha,
      numero,
      cantidad: 2,
      archivo,
      sha256: createHash("sha256").update(texto).digest("hex"),
    },
  ],
};
const q = { desde: fecha, hasta: fecha, limite: 1 };
function fuente(catalogo = c, edicion = texto) {
  return async (url) =>
    new Response(url.endsWith("catalogo.json") ? JSON.stringify(catalogo) : edicion);
}
test("consulta histórica sin DB, filtro regional, orden y truncado", async () => {
  const r = await consultarArchivoBoletin(q, fuente());
  assert.equal(r.fuente, "archivo");
  assert.equal(r.truncado, true);
  assert.equal(r.avisos[0].cve, "100001");
  assert.equal(r.avisos[0].candidato, null);
  const f = await consultarArchivoBoletin({ ...q, region: "Nuble" }, fuente());
  assert.equal(f.avisos[0].cve, "100002");
  assert.equal(f.truncado, false);
});
test("no confunde archivo alterado o caído con cero avisos y no sigue rutas arbitrarias", async () => {
  await assert.rejects(consultarArchivoBoletin(q, fuente(c, texto + " ")), /no coincide/);
  await assert.rejects(
    consultarArchivoBoletin(
      q,
      fuente({ ...c, ediciones: [{ ...c.ediciones[0], archivo: "https://example.org" }] }),
    ),
    /Entrada inválida/,
  );
  await assert.rejects(
    consultarArchivoBoletin(q, async () => new Response("", { status: 503 })),
    /no disponible/,
  );
});

test("el lector predeterminado conserva el receptor de fetch en runtime worker", async (t) => {
  const lector = fuente();
  t.mock.method(globalThis, "fetch", function (url) {
    assert.equal(this, globalThis, "fetch requiere su receptor global");
    return lector(url);
  });
  const r = await consultarArchivoBoletin(q);
  assert.equal(r.fuente, "archivo");
  assert.equal(r.avisos[0].cve, "100001");
});

test("el fallo de transporte identifica el archivo sin tratarlo como cero avisos", async () => {
  await assert.rejects(
    consultarArchivoBoletin(q, async () => {
      throw new TypeError("Illegal invocation");
    }),
    /Descarga fallida de catalogo\.json: Illegal invocation/,
  );
});

test("runtime sin fetch_redirect_error usa manual y rechaza cualquier redirección", async () => {
  const lector = fuente();
  const r = await consultarArchivoBoletin(q, async (url, init) => {
    assert.equal(init.redirect, "manual");
    return lector(url);
  });
  assert.equal(r.fuente, "archivo");
  await assert.rejects(
    consultarArchivoBoletin(q, async (_url, init) => {
      assert.equal(init.redirect, "manual");
      return new Response(null, { status: 302, headers: { Location: "https://example.org/" } });
    }),
    /Archivo no disponible \(302\)/,
  );
  await assert.rejects(
    consultarArchivoBoletin(q, async () => {
      const r = new Response(JSON.stringify(c));
      Object.defineProperty(r, "redirected", { value: true });
      return r;
    }),
    /Redirección del archivo no permitida/,
  );
});

const consultaAuto = { desde: "2026-12-19", hasta: fecha, limite: 10 };
const candidatoBase = {
  datum: "WGS84",
  huso: 19,
  este: 350000,
  norte: 6700000,
  ancho: 1000,
  alto: 1000,
  ha: 100,
};
const filaBase = {
  ...datos.avisos[0],
  fecha: "2026-12-19",
  cve: "100003",
  comuna: "Comuna",
  ha: 100,
  candidato: candidatoBase,
};
const base = {
  avisos: [filaBase],
  truncado: false,
  actualizado: "2026-12-23T12:00:00Z",
  ultimaPublicacion: "2026-12-19",
};
test("completa base atrasada aunque el scrape tenga una fecha reciente", async () => {
  const r = await complementarBoletin(consultaAuto, base, (q) => {
    assert.equal(q.desde, "2026-12-19");
    return consultarArchivoBoletin(q, fuente());
  });
  assert.equal(r.fuente, "mixta");
  assert.equal(r.actualizado, fecha);
  assert.equal(r.ultimaPublicacionBase, "2026-12-19");
  assert.equal(r.actualizadoArchivo, fecha);
  assert.deepEqual(
    r.avisos.map((a) => a.cve),
    ["100001", "100002", "100003"],
  );
  assert.deepEqual(r.avisos[2].candidato, candidatoBase);
});
test("misma última edición: incorpora CVE omitidos sin sustituir geometrías ni duplicar", async () => {
  const duplicado = { ...filaBase, cve: "100002", fecha };
  const r = await complementarBoletin(
    consultaAuto,
    { ...base, ultimaPublicacion: fecha, avisos: [duplicado] },
    (q) => {
      assert.equal(q.desde, fecha);
      return consultarArchivoBoletin(q, fuente());
    },
  );
  assert.deepEqual(
    r.avisos.map((a) => a.cve),
    ["100001", "100002"],
  );
  assert.equal(r.avisos[1], duplicado);
  assert.equal(r.fuente, "mixta");
});
test("base vacía: consulta todo el rango con filtros y límite", async () => {
  const pedido = { ...consultaAuto, region: "Nuble", tipo: "pedimento", limite: 1 };
  const r = await complementarBoletin(pedido, { ...base, avisos: [] }, (q) => {
    assert.deepEqual(q, pedido);
    return consultarArchivoBoletin(q, fuente());
  });
  assert.equal(r.fuente, "archivo");
  assert.deepEqual(
    r.avisos.map((a) => a.cve),
    ["100002"],
  );
  assert.equal(r.truncado, false);
});
test("respeta límite, orden y truncado después de fusionar", async () => {
  const r = await complementarBoletin({ ...consultaAuto, limite: 1 }, base, (q) =>
    consultarArchivoBoletin(q, fuente()),
  );
  assert.deepEqual(
    r.avisos.map((a) => a.cve),
    ["100001"],
  );
  assert.equal(r.truncado, true);
});
test("no consulta el archivo para históricos poblados ni publicaciones fuera de su alcance", async () => {
  const nunca = () => assert.fail("No debería consultar el archivo");
  const historico = await complementarBoletin(
    { desde: "2026-12-01", hasta: "2026-12-18", limite: 10 },
    base,
    nunca,
  );
  assert.equal(historico.respaldo, "no-necesario");
  assert.equal(historico.fuente, "base");
  const otro = await complementarBoletin({ ...consultaAuto, tipo: "otro" }, base, nunca);
  assert.equal(otro.respaldo, "no-necesario");
});
test("una caída del respaldo conserva la base e informa que no se comprobó cobertura", async () => {
  const r = await complementarBoletin(consultaAuto, base, async () => {
    throw new Error("Archivo no disponible");
  });
  assert.equal(r.respaldo, "no-disponible");
  assert.equal(r.fuente, "base");
  assert.deepEqual(r.avisos, base.avisos);
  assert.equal(r.actualizado, base.actualizado);
});
