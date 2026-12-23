// A public, shared read-only fallback. Never reads holder data or user projects.
const BASE =
  "https://raw.githubusercontent.com/alvarocumora/prospecto-palmeritas/refs/heads/data/boletin-cl/";
const DIARIO = "https://www.diariooficial.interior.gob.cl/publicaciones/";
type Consulta = { desde: string; hasta: string; limite: number; region?: string; tipo?: string };
type Entrada = { fecha: string; numero: string; cantidad: number; archivo: string; sha256: string };
type Aviso = {
  cve: string;
  fecha: string;
  tipo: string;
  nombre: string;
  region: string;
  provincia: string;
  pdf: string;
};
function exigir(ok: unknown, mensaje: string): asserts ok {
  if (!ok) throw new Error(mensaje);
}
function registro(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
const fecha = (v: unknown): v is string =>
  typeof v === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;
const numero = (v: unknown): v is string => typeof v === "string" && /^\d{5,6}$/.test(v);
function entrada(v: unknown): Entrada {
  exigir(registro(v), "Entrada inválida");
  exigir(
    fecha(v.fecha) &&
      numero(v.numero) &&
      typeof v.cantidad === "number" &&
      Number.isInteger(v.cantidad) &&
      v.cantidad > 0 &&
      v.cantidad <= 12000 &&
      typeof v.archivo === "string" &&
      v.archivo === "ediciones/" + v.fecha + "-" + v.numero + ".json" &&
      typeof v.sha256 === "string" &&
      /^[a-f0-9]{64}$/.test(v.sha256),
    "Entrada inválida",
  );
  return {
    fecha: v.fecha,
    numero: v.numero,
    cantidad: v.cantidad,
    archivo: v.archivo,
    sha256: v.sha256,
  };
}
function aviso(v: unknown, e: Entrada): Aviso {
  exigir(
    registro(v) &&
      typeof v.cve === "string" &&
      /^\d{5,10}$/.test(v.cve) &&
      v.fecha === e.fecha &&
      typeof v.tipo === "string" &&
      ["pedimento", "manifestacion", "mensura"].includes(v.tipo) &&
      typeof v.nombre === "string" &&
      v.nombre.length <= 300 &&
      typeof v.region === "string" &&
      v.region.length <= 120 &&
      typeof v.provincia === "string" &&
      v.provincia.length <= 120 &&
      typeof v.pdf === "string" &&
      v.pdf === DIARIO + e.fecha.replaceAll("-", "/") + "/" + e.numero + "/07/" + v.cve + ".pdf",
    "Aviso inválido",
  );
  return {
    cve: v.cve,
    fecha: e.fecha,
    tipo: v.tipo,
    nombre: v.nombre,
    region: v.region,
    provincia: v.provincia,
    pdf: v.pdf,
  };
}
const plegar = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es")
    .trim();
async function huella(texto: string) {
  const bytes = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)),
  );
  return Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join("");
}

// Some worker runtimes require the global fetch receiver. Keep the injectable reader
// separate without detaching the platform's fetch method.
const leerRemoto: typeof fetch = (input, init) => globalThis.fetch(input, init);

export async function consultarArchivoBoletin(q: Consulta, read = leerRemoto, timeoutMs = 20000) {
  const signal = AbortSignal.timeout(timeoutMs);
  const get = async (path: string, max: number) => {
    const url = BASE + path;
    let r: Response;
    try {
      // Workers without fetch_redirect_error support manual redirects only.
      // Never follow a redirection to another origin or another archive path.
      r = await read(url, { signal, redirect: "manual" });
    } catch (error) {
      const detalle = error instanceof Error ? error.message.slice(0, 200) : "Error desconocido";
      throw new Error("Descarga fallida de " + path + ": " + detalle);
    }
    exigir(r.ok, "Archivo no disponible (" + r.status + "): " + path);
    exigir(!r.redirected && (!r.url || r.url === url), "Redirección del archivo no permitida");
    exigir(Number(r.headers.get("content-length")) <= max, "Archivo demasiado grande");
    const texto = await r.text();
    exigir(new TextEncoder().encode(texto).byteLength <= max, "Archivo demasiado grande");
    return texto;
  };
  const c: unknown = JSON.parse(await get("catalogo.json", 8 * 1024 * 1024));
  exigir(
    registro(c) &&
      c.version === 1 &&
      c.fuente === "bom-cl" &&
      fecha(c.actualizado) &&
      fecha(c.primera) &&
      Array.isArray(c.ediciones) &&
      c.ediciones.length > 0 &&
      c.ediciones.length <= 10000,
    "Catálogo inválido",
  );
  const entradas = c.ediciones
    .map(entrada)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.numero.localeCompare(a.numero));
  exigir(
    c.totalEdiciones === entradas.length &&
      c.totalAvisos === entradas.reduce((n, e) => n + e.cantidad, 0) &&
      new Set(entradas.map((e) => e.numero)).size === entradas.length &&
      c.actualizado === entradas[0].fecha &&
      c.primera === entradas.at(-1)?.fecha,
    "Catálogo inconsistente",
  );
  const seleccion = entradas.filter((e) => e.fecha >= q.desde && e.fecha <= q.hasta);
  exigir(seleccion.length <= 120, "Rango de archivo excesivo");
  const filas: Aviso[] = [];
  const vistos = new Set<string>();
  const leerEdicion = async (e: Entrada) => {
    const texto = await get(e.archivo, 6 * 1024 * 1024);
    exigir((await huella(texto)) === e.sha256, "Edición no coincide con catálogo");
    const d: unknown = JSON.parse(texto);
    exigir(
      registro(d) &&
        d.version === 1 &&
        d.fuente === "bom-cl" &&
        d.actualizado === e.fecha &&
        Array.isArray(d.avisos) &&
        d.avisos.length === e.cantidad &&
        Array.isArray(d.ediciones) &&
        d.ediciones.length === 1 &&
        registro(d.ediciones[0]) &&
        d.ediciones[0].fecha === e.fecha &&
        d.ediciones[0].numero === e.numero &&
        d.ediciones[0].cantidad === e.cantidad,
      "Edición inválida",
    );
    return d.avisos.map((v) => aviso(v, e));
  };
  // Four concurrent downloads at most; never fetch the whole historical corpus.
  let i = 0;
  while (i < seleccion.length && filas.length <= q.limite) {
    let fin = Math.min(i + 4, seleccion.length);
    // Keep editions on the same date together so ties have deterministic ordering.
    while (fin < seleccion.length && seleccion[fin].fecha === seleccion[fin - 1].fecha) fin++;
    const lote: Aviso[] = [];
    for (let j = i; j < fin; j += 4)
      lote.push(
        ...(await Promise.all(seleccion.slice(j, Math.min(j + 4, fin)).map(leerEdicion))).flat(),
      );
    for (const a of lote) {
      exigir(!vistos.has(a.cve), "CVE duplicado en archivo");
      vistos.add(a.cve);
      if (
        (!q.tipo || a.tipo === q.tipo) &&
        (!q.region || plegar(a.region).includes(plegar(q.region)))
      )
        filas.push(a);
    }
    i = fin;
  }
  filas.sort((a, b) => b.fecha.localeCompare(a.fecha) || a.cve.localeCompare(b.cve));
  return {
    avisos: filas
      .slice(0, q.limite)
      .map((a) => ({ ...a, comuna: null, ha: null, candidato: null })),
    truncado: filas.length > q.limite,
    actualizado: c.actualizado,
    fuente: "archivo",
    cobertura: "ediciones-archivadas",
    edicionesArchivadas: seleccion.length,
  };
}
