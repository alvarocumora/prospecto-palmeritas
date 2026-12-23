// Seed de índices oficiales por lotes. Sólo prepara archivos locales,
// separados del respaldo diario y de las bases de producción.
import { lstatSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as pausa } from "node:timers/promises";
import { respaldar, verificarCopiaEdicion } from "./boletin-respaldo.mjs";

const BOM = "https://www.boletinoficialdemineria.cl/";
const MAX_EDICIONES = 31;
const URL_EDICION =
  /^https:\/\/www\.boletinoficialdemineria\.cl\/\?date=(\d{2})-(\d{2})-(\d{4})&edition=(\d{5,6})$/;

function exigir(ok, mensaje) {
  if (!ok) throw new Error(mensaje);
}

export function planificar(manifiesto, ahora = new Date()) {
  exigir(
    manifiesto &&
      Object.keys(manifiesto).sort().join(",") === "ediciones,fuente,version" &&
      manifiesto.version === 1 &&
      manifiesto.fuente === "bom-cl" &&
      Array.isArray(manifiesto.ediciones) &&
      manifiesto.ediciones.length > 0 &&
      manifiesto.ediciones.length <= MAX_EDICIONES,
    "Manifiesto inválido o fuera del límite de 31",
  );
  const hoy = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santiago" }).format(ahora);
  const numeros = new Set();
  return manifiesto.ediciones
    .map((enlace) => {
      exigir(typeof enlace === "string" && enlace.length <= 120, "Enlace inválido");
      const m = enlace.match(URL_EDICION);
      exigir(m && new URL(enlace).origin === new URL(BOM).origin, "Enlace de edición no oficial");
      const [, d, mes, y, edition] = m;
      const date = y + "-" + mes + "-" + d;
      const t = Date.parse(date);
      exigir(
        Number.isFinite(t) &&
          new Date(t).toISOString().slice(0, 10) === date &&
          date >= "2017-07-03" &&
          date <= hoy,
        "Fecha de edición inválida",
      );
      exigir(!numeros.has(edition), "Edición repetida");
      numeros.add(edition);
      return { date, edition };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.edition.localeCompare(b.edition));
}

function carpeta(ruta) {
  if (!lstatSync(ruta, { throwIfNoEntry: false })) {
    exigir(realpathSync(dirname(ruta)) === dirname(ruta), "Directorio padre enlazado");
    mkdirSync(ruta);
  }
  exigir(
    lstatSync(ruta).isDirectory() && realpathSync(ruta) === ruta,
    "Directorio enlazado o inválido",
  );
}

export async function sembrar(
  directorio,
  manifiesto,
  { read = fetch, ahora = new Date(), esperar = pausa } = {},
) {
  // Validate the whole batch before network access or writes.
  const plan = planificar(manifiesto, ahora);
  const raiz = resolve(directorio);
  carpeta(raiz);
  for (const nombre of ["ediciones", "recientes.json", "pedimentos-utm.json", ".git"]) {
    exigir(
      !lstatSync(join(raiz, nombre), { throwIfNoEntry: false }),
      "Usa un directorio aislado de seed",
    );
  }
  const resultados = [];
  const vistos = new Set();
  for (const pedida of plan) {
    const mes = join(raiz, pedida.date.slice(0, 7));
    carpeta(mes);
    const antes = verificarCopiaEdicion(mes, pedida, ahora);
    let copia = antes;
    if (!copia) {
      // A bounded sequential reader. Six or more years never create a single
      // large index, and one failed edition does not discard other checkpoints.
      try {
        await respaldar(mes, pedida, { read, ahora });
        copia = verificarCopiaEdicion(mes, pedida, ahora);
      } catch {
        resultados.push({ fecha: pedida.date, numero: pedida.edition, estado: "pendiente" });
      } finally {
        await esperar(1000);
      }
    }
    if (!copia) {
      if (!resultados.some((r) => r.numero === pedida.edition))
        resultados.push({ fecha: pedida.date, numero: pedida.edition, estado: "pendiente" });
      continue;
    }
    // Cross-month duplicate within this batch: never mark a contradictory
    // seed as complete. A future global loader must enforce the same CVE key.
    for (const a of copia.avisos) {
      exigir(!vistos.has(a.cve), "CVE repetido entre ediciones del lote");
      vistos.add(a.cve);
    }
    resultados.push({
      fecha: pedida.date,
      numero: pedida.edition,
      estado: antes ? "reanudado" : "capturado",
      avisos: copia.avisos.length,
    });
  }
  const completas = resultados.filter((r) => r.estado !== "pendiente");
  return {
    version: 1,
    fuente: "bom-cl",
    solicitadas: plan.length,
    completas: completas.length,
    pendientes: plan.length - completas.length,
    avisos: completas.reduce((n, r) => n + r.avisos, 0),
    resultados,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [archivo, directorio] = process.argv.slice(2);
    exigir(
      archivo && directorio && process.argv.length === 4,
      "Uso: boletin-seed.mjs MANIFIESTO DIRECTORIO",
    );
    const info = lstatSync(archivo);
    exigir(info.isFile() && info.nlink === 1 && info.size <= 64 * 1024, "Manifiesto inválido");
    const resumen = await sembrar(directorio, JSON.parse(readFileSync(archivo, "utf8")));
    console.log(JSON.stringify(resumen));
    if (resumen.pendientes) process.exitCode = 1;
  } catch {
    // No raw HTML or exception bodies in logs.
    console.error("Seed no validado. Revisar el manifiesto y las copias de edición.");
    process.exitCode = 1;
  }
}
