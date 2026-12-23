import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { consultarArchivoBoletin } from "../../src/lib/boletinArchivo.server.ts";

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
