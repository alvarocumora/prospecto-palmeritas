// Archivo público permanente: sólo índices filtrados y copias inmutables por edición.
import { createHash, randomUUID } from "node:crypto";
import {
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { serializar, serializarVentana, verificarCopiaEdicion } from "./boletin-respaldo.mjs";

const ARCHIVO = /^(\d{4}-\d{2}-\d{2})-(\d{5,6})\.json$/;
const MONTH = /^\d{4}-\d{2}$/;
const DIA = 86400000;
const MAX_CATALOGO = 8 * 1024 * 1024;

function exigir(ok, mensaje) {
  if (!ok) throw new Error(mensaje);
}
function carpeta(ruta) {
  exigir(
    lstatSync(ruta).isDirectory() && realpathSync(ruta) === ruta,
    "Directorio inválido o enlazado",
  );
}
function leer(ruta, limite = MAX_CATALOGO) {
  const info = lstatSync(ruta, { throwIfNoEntry: false });
  if (!info) return null;
  exigir(info.isFile() && info.nlink === 1 && info.size <= limite, "Archivo inválido");
  return readFileSync(ruta, "utf8");
}
function sha256(texto) {
  return createHash("sha256").update(texto, "utf8").digest("hex");
}
function clave(e) {
  return e.fecha + "-" + e.numero + ".json";
}
function leerEdiciones(raiz, ahora) {
  carpeta(raiz);
  const dir = join(raiz, "ediciones");
  carpeta(dir);
  return readdirSync(dir).map((nombre) => {
    const m = nombre.match(ARCHIVO);
    exigir(m, "Archivo ajeno en ediciones");
    const edicion = verificarCopiaEdicion(raiz, { date: m[1], edition: m[2] }, ahora);
    exigir(edicion, "Edición ausente");
    const texto = leer(join(dir, nombre));
    return { ...edicion, texto, sha256: sha256(texto) };
  });
}
function catalogar(ediciones) {
  const orden = [...ediciones].sort(
    (a, b) => a.fecha.localeCompare(b.fecha) || a.numero.localeCompare(b.numero),
  );
  const numeros = new Set();
  const cves = new Set();
  for (const e of orden) {
    exigir(!numeros.has(e.numero), "Número de edición repetido");
    numeros.add(e.numero);
    for (const a of e.avisos) {
      exigir(!cves.has(a.cve), "CVE repetido en archivo histórico");
      cves.add(a.cve);
    }
  }
  exigir(orden.length > 0, "Archivo vacío");
  return {
    version: 1,
    fuente: "bom-cl",
    primera: orden[0].fecha,
    actualizado: orden.at(-1).fecha,
    totalEdiciones: orden.length,
    totalAvisos: cves.size,
    ediciones: orden.map((e) => ({
      fecha: e.fecha,
      numero: e.numero,
      cantidad: e.avisos.length,
      archivo: "ediciones/" + clave(e),
      sha256: e.sha256,
    })),
  };
}
function canonico(ediciones) {
  const texto = JSON.stringify(catalogar(ediciones)) + "\n";
  exigir(Buffer.byteLength(texto) <= MAX_CATALOGO, "Catálogo supera límite");
  return texto;
}
function escribir(ruta, texto) {
  const temporal = ruta + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(temporal, texto, { flag: "wx" });
    renameSync(temporal, ruta);
  } finally {
    rmSync(temporal, { force: true });
  }
}

export function consolidarArchivo(directorio, seed, ahora = new Date()) {
  const raiz = resolve(directorio);
  const anteriores = leerEdiciones(raiz, ahora);
  const existentes = new Map(anteriores.map((e) => [clave(e), e]));
  // Any alteration of a previously catalogued edition needs manual reconciliation.
  const catalogoAnterior = leer(join(raiz, "catalogo.json"));
  if (catalogoAnterior !== null) {
    const c = JSON.parse(catalogoAnterior);
    exigir(Array.isArray(c.ediciones), "Catálogo previo inválido");
    const verificadas = c.ediciones.map((e) => existentes.get(clave(e)));
    exigir(
      verificadas.every(Boolean) && canonico(verificadas) === catalogoAnterior,
      "Catálogo previo o edición alterada",
    );
  }
  const recientesPrevio = leer(join(raiz, "recientes.json"));
  if (recientesPrevio !== null) {
    const p = JSON.parse(recientesPrevio);
    const incluidas = p.ediciones.map((e) => existentes.get(clave(e)));
    exigir(
      incluidas.every(Boolean) && serializar(incluidas) === recientesPrevio,
      "Índice previo incoherente",
    );
  }
  const nuevas = [];
  if (seed) {
    const origen = resolve(seed);
    exigir(origen !== raiz, "Seed debe estar aislado");
    carpeta(origen);
    for (const mes of readdirSync(origen)) {
      exigir(MONTH.test(mes), "Carpeta de seed inesperada");
      const entradas = leerEdiciones(join(origen, mes), ahora);
      for (const e of entradas) {
        exigir(e.fecha.slice(0, 7) === mes, "Edición fuera de su mes");
        const anterior = existentes.get(clave(e));
        if (anterior) {
          exigir(anterior.texto === e.texto, "Edición archivada distinta del seed");
          continue;
        }
        nuevas.push(e);
        existentes.set(clave(e), e);
      }
    }
  }
  // Validate the complete union before writing any bytes.
  const todas = [...existentes.values()];
  const catalogo = canonico(todas);
  const resumen = JSON.parse(catalogo);
  const hoy = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santiago" }).format(ahora);
  const desde = new Date(Date.parse(hoy) - 89 * DIA).toISOString().slice(0, 10);
  const vigentes = todas.filter((e) => e.fecha >= desde);
  // Preserve the existing bounded recent index semantics. Historic data is never
  // included in a client response merely because it exists in the archive.
  const recientes = vigentes.length ? serializarVentana(vigentes) : recientesPrevio;
  for (const e of nuevas) writeFileSync(join(raiz, "ediciones", clave(e)), e.texto, { flag: "wx" });
  if (catalogo !== catalogoAnterior) escribir(join(raiz, "catalogo.json"), catalogo);
  if (recientes !== null && recientes !== recientesPrevio)
    escribir(join(raiz, "recientes.json"), recientes);
  return {
    ediciones: resumen.totalEdiciones,
    avisos: resumen.totalAvisos,
    nuevas: nuevas.length,
    recientes: recientes ? JSON.parse(recientes).avisos.length : 0,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [destino, seed] = process.argv.slice(2);
    exigir(destino && process.argv.length <= 4, "Uso: boletin-archivo.mjs DIRECTORIO [SEED]");
    console.log(JSON.stringify(consolidarArchivo(destino, seed)));
  } catch {
    console.error("No se validó el archivo histórico; no publicar. Revisar copias y catálogo.");
    process.exitCode = 1;
  }
}
