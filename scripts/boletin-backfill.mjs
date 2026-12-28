// Complete missing official editions once; never re-download already archived editions.
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { consolidarArchivo } from "./boletin-archivo.mjs";
import { capturarCatalogo, leerCatalogo } from "./boletin-catalogo.mjs";

const MAX_EDICIONES = 31;
const MAX_DIAS = 90;

export function leerInventario(ruta) {
  const csv = readFileSync(ruta, "utf8");
  const sello = JSON.parse(
    readFileSync(new URL("./motor_boletin/inventario.json", import.meta.url), "utf8"),
  );
  if (basename(ruta) === sello.archivo) {
    const filas = csv.trimEnd().split(/\r?\n/);
    if (
      createHash("sha256").update(csv).digest("hex") !== sello.sha256 ||
      filas.length !== sello.ediciones + 1 ||
      !filas.at(-1).startsWith(sello.corte + ",")
    )
      throw new Error("Inventario oficial alterado");
  }
  return csv;
}

function priorizar(csv, catalogo, mes, ahora, rotar) {
  if (mes && !/^\d{4}-(?:0[1-9]|1[0-2])$/.test(mes)) throw new Error("Mes inválido");
  const oficial = leerCatalogo(csv, ahora);
  const guardadas = new Map(catalogo.ediciones.map((e) => [e.numero, e.fecha]));
  const meses = new Map();
  for (const e of oficial) {
    const previa = guardadas.get(e.edition);
    if (previa && previa !== e.date) throw new Error("Edición archivada conflictiva");
    const m = e.date.slice(0, 7);
    if (!meses.has(m)) meses.set(m, { total: 0, pendientes: [] });
    meses.get(m).total++;
    if (!previa) meses.get(m).pendientes.push(e);
  }
  // Prioritize newest substantially incomplete month. A few persistent source
  // failures do not block the rest of the history (explicit month can retry).
  const elegibles = [...meses]
    .reverse()
    .filter(([m, e]) => (!mes || mes === m) && e.pendientes.length);
  let elegido = elegibles.find(([, e]) => e.pendientes.length * 2 >= e.total) ?? elegibles[0];
  // One scheduled run each day walks a stable calendar of months, including
  // completed ones. Persistent source failures cannot monopolize every run.
  if (rotar && !mes && elegibles.length) {
    const calendario = [...meses];
    const inicio = Math.floor(ahora.getTime() / 86400000) % calendario.length;
    for (let i = 0; i < calendario.length; i++) {
      const candidato = calendario[(inicio + i) % calendario.length];
      if (candidato[1].pendientes.length) {
        elegido = candidato;
        break;
      }
    }
  }
  const pendientes = elegido?.[1].pendientes.slice(0, MAX_EDICIONES) ?? [];
  const faltantes = [...meses.values()].reduce((n, e) => n + e.pendientes.length, 0);
  const plan = {
    mes: elegido?.[0] ?? null,
    pendientes,
    cobertura: {
      inventario: oficial.length,
      archivadas: oficial.length - faltantes,
      pendientes: faltantes,
      hasta: oficial.at(-1).date,
    },
  };
  return { plan, meses };
}

// Conservar la selección mensual y la cobertura usadas por el resumen de Actions.
export function seleccionarPendientes(csv, catalogo, mes, ahora = new Date(), rotar = false) {
  return priorizar(csv, catalogo, mes, ahora, rotar).plan;
}

export function planificarLote(csv, catalogo, mes, ahora = new Date(), rotar = false) {
  const { plan, meses } = priorizar(csv, catalogo, mes, ahora, rotar);
  if (mes || !plan.pendientes.length || plan.pendientes.length === MAX_EDICIONES) return plan;

  // Incluir siempre el mes prioritario (también el de la rotación). De las ventanas
  // admisibles, tomar la de más pendientes y, si empatan, la más reciente.
  const todas = [...meses.values()].flatMap((m) => m.pendientes);
  const dias = todas.map((e) => Date.parse(e.date) / 86400000);
  const primero = todas.indexOf(plan.pendientes[0]);
  const ultimo = primero + plan.pendientes.length - 1;
  let inicio = primero;
  let fin = ultimo;
  let i = 0;
  for (let j = ultimo; j < todas.length; j++) {
    while (j - i >= MAX_EDICIONES || dias[j] - dias[i] >= MAX_DIAS) i++;
    if (i > primero) break;
    if (j - i >= fin - inicio) {
      inicio = i;
      fin = j;
    }
  }
  const pendientes = todas.slice(inicio, fin + 1);
  const desde = pendientes[0].date.slice(0, 7);
  const hasta = pendientes.at(-1).date.slice(0, 7);
  return { ...plan, mes: desde === hasta ? desde : desde + " a " + hasta, pendientes };
}

export async function capturarLote({ pendientes }, destino, opciones = {}) {
  if (!pendientes.length || pendientes.length > MAX_EDICIONES) throw new Error("Lote inválido");
  const csv = "fecha,edicion\n" + pendientes.map((p) => p.date + "," + p.edition).join("\n") + "\n";
  const r = await capturarCatalogo(
    csv,
    pendientes[0].date,
    pendientes.at(-1).date,
    destino,
    opciones,
  );
  // Si un mes entero falla antes del primer guardado, la carpeta mensual queda
  // vacía. Permitir consolidar los demás meses sin inventar ninguna edición.
  if (r.completas && r.pendientes) {
    const fallos = r.resultados.filter((e) => e.estado === "pendiente");
    for (const mes of new Set(fallos.map((e) => e.fecha.slice(0, 7)))) {
      const ruta = resolve(destino, mes);
      if (realpathSync(ruta) !== ruta) throw new Error("Carpeta mensual enlazada");
      const dir = join(ruta, "ediciones");
      if (!lstatSync(dir, { throwIfNoEntry: false })) mkdirSync(dir);
    }
  }
  return r;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [csvPath, datos, destino, mes] = process.argv.slice(2);
    if (!csvPath || !datos || !destino || process.argv.length > 6)
      throw new Error("Argumentos inválidos");
    const csv = leerInventario(csvPath);
    // Verify the actual archived copies before trusting the catalog's coverage.
    consolidarArchivo(datos);
    const catalogo = JSON.parse(readFileSync(join(datos, "catalogo.json"), "utf8"));
    const plan = planificarLote(csv, catalogo, mes, new Date(), process.env.ROTAR === "true");
    if (!plan.pendientes.length) {
      console.log(
        JSON.stringify({
          mes: plan.mes,
          solicitadas: 0,
          completas: 0,
          pendientes: 0,
          avisos: 0,
          cobertura: plan.cobertura,
        }),
      );
    } else {
      const r = await capturarLote(plan, destino);
      // Even if some remain pending, publish the validated subset; a separate
      // reporting step keeps incomplete retrieval visible.
      console.log(JSON.stringify({ ...r, mes: plan.mes, cobertura: plan.cobertura }));
    }
  } catch {
    console.error("No se validó el lote de backfill; no publicar.");
    process.exitCode = 1;
  }
}
