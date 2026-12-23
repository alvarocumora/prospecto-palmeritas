// Réplica de consulta pública. Nunca guardar la respuesta completa, los PDF o los titulares.
import { randomUUID } from "node:crypto";
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { fetchOfficialIndex } from "../src/lib/cadastre/officialBulletin.ts";

const MAX_AVISOS = 12_000;
const MAX_BYTES = 6 * 1024 * 1024;
const SECCIONES = new Set(["pedimento", "manifestacion", "mensura"]);
const ARCHIVO = /^(\d{4}-\d{2}-\d{2})-(\d{5,6})\.json$/;
const DIARIO = "https://www.diariooficial.interior.gob.cl/publicaciones/";
const DIA_MS = 86400000;

function exigir(condicion, mensaje) {
  if (!condicion) throw new Error(mensaje);
}

function comprobarEdicion(fecha, numero, hoy) {
  exigir(
    typeof fecha === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(fecha) &&
      Number.isFinite(Date.parse(fecha)) &&
      new Date(fecha).toISOString().startsWith(fecha) &&
      fecha >= "2017-07-03" &&
      fecha <= hoy &&
      typeof numero === "string" &&
      /^\d{5,6}$/.test(numero),
    "Fecha o número de edición inválidos",
  );
}

function limpiar(valor) {
  if (typeof valor !== "string" || /[\p{C}\uFFFD]/u.test(valor)) return "";
  return valor.normalize("NFC").trim().replace(/\s+/g, " ");
}

function claveNombre(s) {
  return limpiar(s)
    .toUpperCase()
    .replace(/[^\p{L}0-9]+/gu, " ")
    .trim();
}

function territorio(valor, titulares) {
  const lugar = limpiar(valor);
  return /^[\p{L} .'’–-]{1,120}$/u.test(lugar) && !titulares?.has(claveNombre(lugar)) ? lugar : "";
}

function nombrePublico(valor, cve, titular, titulares) {
  const nombre = limpiar(valor);
  const clave = claveNombre(nombre);
  const persona = claveNombre(titular);
  // Un separador suelto puede ser el límite entre concesión y titular. Se admite 1/20.
  if (
    !/^[\p{L}0-9 .,'’º°()/-]{1,300}$/u.test(nombre) ||
    /(?<!\d)\/|\/(?!\d)/.test(nombre) ||
    /\d{7}/.test(nombre.replace(/[ .-]/g, "")) ||
    /\d[\d. ]{4,}-\s*[\dk]\b/i.test(nombre) ||
    /\b(?:r[. ]*u[. ]*[tn]|titular|sociedad|limitada|ltda|spa|eirl|s\.?\s*a)\b/i.test(nombre) ||
    titulares?.has(clave) ||
    (persona && (" " + clave + " ").includes(" " + persona + " "))
  )
    return "CVE " + cve;
  return nombre;
}

function aviso(fila, fecha, numero, titular, titulares) {
  const { cve, tipo, pdf } = fila;
  exigir(
    typeof cve === "string" &&
      /^\d{5,10}$/.test(cve) &&
      fila.fecha === fecha &&
      SECCIONES.has(tipo) &&
      pdf === DIARIO + fecha.replaceAll("-", "/") + "/" + numero + "/07/" + cve + ".pdf",
    "CVE, sección o enlace oficial inválido",
  );
  const nombre = nombrePublico(fila.nombre, cve, titular, titulares);
  const region = territorio(fila.region, titulares);
  const provincia = region ? territorio(fila.provincia, titulares) : "";
  return { cve, fecha, tipo, nombre, region, provincia, pdf };
}

function desdeOficial(filas, hoy, pedida) {
  exigir(filas.length > 0 && filas.length <= MAX_AVISOS, "Cantidad de avisos inválida");
  const fecha = filas[0].publication_date;
  const numero = filas[0].raw_payload.edition;
  comprobarEdicion(fecha, numero, hoy);
  exigir(!pedida || (pedida.date === fecha && pedida.edition === numero), "Edición inesperada");
  const titulares = new Set(filas.map((fila) => claveNombre(fila.holder_name)).filter(Boolean));
  const avisos = filas.map((f) =>
    aviso(
      {
        cve: f.publication_number,
        fecha: f.publication_date,
        tipo: f.publication_type,
        nombre: f.concession_name,
        region: f.region,
        provincia: f.provincia,
        pdf: f.source_url,
      },
      fecha,
      numero,
      f.holder_name,
      titulares,
    ),
  );
  avisos.sort((a, b) => Number(b.cve) - Number(a.cve));
  return { fecha, numero, avisos };
}

// El índice conserva agrupación por edición y es reproducible sin la hora de ejecución.
export function serializar(ediciones) {
  const orden = [...ediciones].sort(
    (a, b) => b.fecha.localeCompare(a.fecha) || Number(b.numero) - Number(a.numero),
  );
  const avisos = orden.flatMap((e) => e.avisos);
  exigir(avisos.length > 0 && avisos.length <= MAX_AVISOS, "Cantidad de avisos fuera de límites");
  const texto =
    JSON.stringify({
      version: 1,
      fuente: "bom-cl",
      actualizado: orden[0].fecha,
      ediciones: orden.map(({ fecha, numero, avisos }) => ({
        fecha,
        numero,
        cantidad: avisos.length,
      })),
      avisos,
    }) + "\n";
  exigir(Buffer.byteLength(texto) <= MAX_BYTES, "El índice supera 6 MiB");
  return texto;
}

// In archive mode the compact client index is bounded, not the permanent corpus.
// Keep a contiguous prefix of whole editions, never partial notices from one issue.
export function serializarVentana(ediciones) {
  const orden = [...ediciones].sort(
    (a, b) => b.fecha.localeCompare(a.fecha) || Number(b.numero) - Number(a.numero),
  );
  let mejor = serializar(orden.slice(0, 1));
  let inicio = 2;
  let fin = orden.length;
  while (inicio <= fin) {
    const medio = Math.floor((inicio + fin) / 2);
    try {
      mejor = serializar(orden.slice(0, medio));
      inicio = medio + 1;
    } catch (error) {
      if (
        !["Cantidad de avisos fuera de límites", "El índice supera 6 MiB"].includes(error.message)
      )
        throw error;
      fin = medio - 1;
    }
  }
  return mejor;
}

function carpeta(ruta) {
  if (!lstatSync(ruta, { throwIfNoEntry: false })) {
    exigir(realpathSync(dirname(ruta)) === dirname(ruta), "Directorio enlazado");
    mkdirSync(ruta);
  }
  exigir(
    lstatSync(ruta).isDirectory() && realpathSync(ruta) === ruta,
    "Directorio enlazado o inválido",
  );
}

function leer(ruta) {
  const info = lstatSync(ruta, { throwIfNoEntry: false });
  if (!info) return null;
  exigir(
    info.isFile() && info.nlink === 1 && info.size <= MAX_BYTES,
    "Archivo inválido, enlazado o demasiado grande",
  );
  return readFileSync(ruta, "utf8");
}

function leerEdicion(texto, fecha, numero) {
  const { avisos } = JSON.parse(texto);
  const edicion = { fecha, numero, avisos: avisos.map((f) => aviso(f, fecha, numero)) };
  exigir(serializar([edicion]) === texto, "Copia de edición alterada");
  return edicion;
}

// Read-only validation for an isolated seed checkpoint. Reuse exactly the
// same schema, URL and canonical-serialization checks as the daily archive.
export function verificarCopiaEdicion(directorio, pedida, ahora = new Date()) {
  const hoy = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santiago" }).format(ahora);
  comprobarEdicion(pedida.date, pedida.edition, hoy);
  const raiz = resolve(directorio);
  const archivo = join(raiz, "ediciones");
  for (const ruta of [raiz, archivo]) {
    const info = lstatSync(ruta, { throwIfNoEntry: false });
    if (!info) return null;
    exigir(info.isDirectory() && realpathSync(ruta) === ruta, "Directorio enlazado o inválido");
  }
  const texto = leer(join(archivo, pedida.date + "-" + pedida.edition + ".json"));
  if (texto === null) return null;
  const edicion = leerEdicion(texto, pedida.date, pedida.edition);
  exigir(
    new Set(edicion.avisos.map((a) => a.cve)).size === edicion.avisos.length,
    "CVE repetido en edición",
  );
  return edicion;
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

export async function respaldar(
  directorio,
  pedida,
  { read = fetch, ahora = new Date(), permanente = false } = {},
) {
  const hoy = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santiago" }).format(ahora);
  const desde = new Date(Date.parse(hoy) - 89 * DIA_MS).toISOString().slice(0, 10);
  if (pedida) comprobarEdicion(pedida.date, pedida.edition, hoy);
  if (permanente && pedida) {
    const previa = verificarCopiaEdicion(directorio, pedida, ahora);
    if (previa)
      return {
        fecha: previa.fecha,
        numero: previa.numero,
        cantidad: previa.avisos.length,
        archivada: true,
      };
  }
  const nueva = desdeOficial(await fetchOfficialIndex(read, pedida), hoy, pedida);
  const raiz = resolve(directorio);
  const archivo = join(raiz, "ediciones");
  const indice = join(raiz, "recientes.json");
  const clave = nueva.fecha + "-" + nueva.numero + ".json";
  carpeta(raiz);
  carpeta(archivo);
  const previo = leer(indice);
  const resumen = previo && JSON.parse(previo);
  const incluidas = new Set(resumen?.ediciones.map((e) => e.fecha + "-" + e.numero + ".json"));
  const anteriores = [];
  const vigentes = [];
  const vistos = new Set();
  const numeros = new Set();
  let original = null;
  let ultima = "";
  let total = 0;

  // Verificar el histórico antes de tocar ambos destinos. Sólo retenemos en memoria las
  // ediciones del índice anterior y de la ventana que se va a publicar.
  for (const nombre of new Set([...readdirSync(archivo), clave])) {
    const partes = nombre.match(ARCHIVO);
    exigir(partes, "Archivo inesperado en ediciones");
    const [, fecha, numero] = partes;
    comprobarEdicion(fecha, numero, hoy);
    exigir(!numeros.has(numero), "Número de edición repetido en otra fecha");
    numeros.add(numero);
    const texto = leer(join(archivo, nombre));
    const anterior = texto === null ? null : leerEdicion(texto, fecha, numero);
    if (anterior && fecha > ultima) ultima = fecha;
    if (anterior && incluidas.has(nombre)) anteriores.push(anterior);
    if (nombre === clave) {
      original = texto;
      if (anterior) {
        if (permanente)
          exigir(serializar([nueva]) === texto, "Edición inmutable: requiere revisión");
        const porCve = new Map(nueva.avisos.map((a) => [a.cve, JSON.stringify(a)]));
        exigir(
          anterior.avisos.every((a) => porCve.get(a.cve) === JSON.stringify(a)),
          "La edición omite o contradice avisos archivados",
        );
      }
    }
    const edicion = nombre === clave ? nueva : anterior;
    exigir(edicion, "Edición ausente");
    for (const { cve } of edicion.avisos) {
      exigir(!vistos.has(cve), "CVE repetido entre ediciones");
      vistos.add(cve);
    }
    if (fecha >= desde) {
      total += edicion.avisos.length;
      if (!permanente) exigir(total <= MAX_AVISOS, "La ventana de 90 días supera 12.000 avisos");
      vigentes.push(edicion);
    }
  }
  exigir(
    pedida || (nueva.fecha >= ultima && nueva.fecha >= desde),
    "La portada oficial ha retrocedido",
  );
  if (previo !== null)
    exigir(serializar(anteriores) === previo, "Índice previo inconsistente con el histórico");
  const contenido = serializar([nueva]);
  const recientes = vigentes.length
    ? permanente
      ? serializarVentana(vigentes)
      : serializar(vigentes)
    : previo;
  const destino = join(archivo, clave);
  if (contenido !== original) escribir(destino, contenido);
  try {
    if (recientes !== previo) escribir(indice, recientes);
  } catch (error) {
    if (contenido !== original) {
      if (original === null) rmSync(destino);
      else escribir(destino, original);
    }
    throw error;
  }
  return {
    fecha: nueva.fecha,
    numero: nueva.numero,
    cantidad: nueva.avisos.length,
    recientes: permanente && recientes ? JSON.parse(recientes).avisos.length : total,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [directorio, date, edition] = process.argv.slice(2);
  try {
    exigir(
      directorio && [3, 5].includes(process.argv.length),
      "Uso: boletin-respaldo.mjs DIRECTORIO [YYYY-MM-DD NUMERO_EDICION]",
    );
    console.log(
      JSON.stringify(
        await respaldar(directorio, date === undefined ? undefined : { date, edition }, {
          permanente: process.env.BOM_ARCHIVO_PERMANENTE === "true",
        }),
      ),
    );
  } catch {
    // Los errores del parser, la red o JSON podrían incluir parte de una respuesta sin filtrar.
    console.error(
      "No se pudo respaldar la edición del Boletín. Revisa la fuente, los parámetros y la copia anterior.",
    );
    process.exitCode = 1;
  }
}
