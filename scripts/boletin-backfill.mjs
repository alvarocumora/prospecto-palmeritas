// Complete missing official editions once; never re-download already archived editions.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { consolidarArchivo } from "./boletin-archivo.mjs";
import { capturarCatalogo, leerCatalogo } from "./boletin-catalogo.mjs";

export function seleccionarPendientes(csv, catalogo, mes, ahora = new Date(), rotar = false) {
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
  const pendientes = elegido?.[1].pendientes.slice(0, 31) ?? [];
  const faltantes = [...meses.values()].reduce((n, e) => n + e.pendientes.length, 0);
  return {
    mes: elegido?.[0] ?? null,
    pendientes,
    cobertura: {
      inventario: oficial.length,
      archivadas: oficial.length - faltantes,
      pendientes: faltantes,
      hasta: oficial.at(-1).date,
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [csvPath, datos, destino, mes] = process.argv.slice(2);
    if (!csvPath || !datos || !destino || process.argv.length > 6)
      throw new Error("Argumentos inválidos");
    // Verify the actual archived copies before trusting the catalog's coverage.
    consolidarArchivo(datos);
    const catalogo = JSON.parse(readFileSync(join(datos, "catalogo.json"), "utf8"));
    const csv = readFileSync(csvPath, "utf8");
    const plan = seleccionarPendientes(
      csv,
      catalogo,
      mes,
      new Date(),
      process.env.ROTAR === "true",
    );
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
      const faltantes =
        "fecha,edicion\n" + plan.pendientes.map((p) => p.date + "," + p.edition).join("\n") + "\n";
      const r = await capturarCatalogo(
        faltantes,
        plan.pendientes[0].date,
        plan.pendientes.at(-1).date,
        destino,
      );
      // Even if some remain pending, publish the validated subset; a separate
      // reporting step keeps incomplete retrieval visible.
      console.log(JSON.stringify({ ...r, mes: plan.mes, cobertura: plan.cobertura }));
    }
  } catch {
    console.error("No se validó el lote de backfill; no publicar.");
    process.exitCode = 1;
  }
}
