// Proyección local con respuesta perfecta. Nunca hace solicitudes ni modifica el índice.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { leerInventario, planificarLote, seleccionarPendientes } from "../boletin-backfill.mjs";

export function simular(csv, catalogo, inicio, elegir = planificarLote) {
  const ediciones = catalogo.ediciones.slice();
  const lotes = [];
  const turno = new Date(inicio);
  if (
    Number.isNaN(turno.getTime()) ||
    turno.getUTCHours() % 6 !== 4 ||
    turno.getUTCMinutes() !== 31
  )
    throw new Error("Usar un turno de las 04:31, 10:31, 16:31 o 22:31 UTC");
  const vistos = new Set(ediciones.map((e) => e.numero));
  let total;
  for (;;) {
    const p = elegir(csv, { ediciones }, "", turno, turno.getUTCHours() === 16);
    total ??= p.cobertura.pendientes;
    if (!p.pendientes.length) break;
    if (
      p.pendientes.length > 31 ||
      (Date.parse(p.pendientes.at(-1).date) - Date.parse(p.pendientes[0].date)) / 86400000 >= 90
    )
      throw new Error("Lote excesivo");
    for (const e of p.pendientes) {
      if (vistos.has(e.edition)) throw new Error("Se intentó repetir una edición");
      vistos.add(e.edition);
      ediciones.push({ fecha: e.date, numero: e.edition });
    }
    lotes.push({ turno: turno.toISOString(), pendientes: p.pendientes });
    turno.setUTCHours(turno.getUTCHours() + 6);
  }
  if (ediciones.length - catalogo.ediciones.length !== total)
    throw new Error("Quedan ediciones sin plan");
  return lotes;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [inventario, archivo, inicio] = process.argv.slice(2);
  const csv = leerInventario(inventario);
  const catalogo = JSON.parse(readFileSync(archivo, "utf8"));
  const plan = simular(csv, catalogo, inicio);
  const previos = simular(csv, catalogo, inicio, seleccionarPendientes);
  console.error(JSON.stringify({ lotesPrevios: previos.length, lotesPropuestos: plan.length }));
  console.log("lote_simulado,turno_teorico_utc,fecha,edicion");
  for (const [i, lote] of plan.entries()) {
    for (const { date, edition } of lote.pendientes)
      console.log([i + 1, lote.turno, date, edition].join(","));
  }
}
