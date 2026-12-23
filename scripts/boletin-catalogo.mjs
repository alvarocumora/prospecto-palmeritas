// Inventario observado en el calendario oficial, sin inferir días sin edición.
import { lstatSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as pausa } from "node:timers/promises";
import { planificar, sembrar } from "./boletin-seed.mjs";
import { verificarCopiaEdicion } from "./boletin-respaldo.mjs";

const BOM = "https://www.boletinoficialdemineria.cl/";
const DIA = 86400000;
const MAX_DIAS = 90;
const MAX_INTENTOS = 3;

function exigir(ok, mensaje) {
  if (!ok) throw new Error(mensaje);
}

function fechaValida(fecha) {
  const t = Date.parse(fecha);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(fecha) &&
    Number.isFinite(t) &&
    new Date(t).toISOString().slice(0, 10) === fecha
  );
}

const manifiesto = (ediciones) => ({ version: 1, fuente: "bom-cl", ediciones });

export function leerCatalogo(csv, ahora = new Date()) {
  exigir(typeof csv === "string" && csv.length <= 200000, "Catálogo inválido");
  const filas = csv.trimEnd().split(/\r?\n/);
  exigir(filas.shift() === "fecha,edicion" && filas.length > 0, "Cabecera inválida");
  const vistos = new Set();
  let anterior = "";
  const pares = filas.map((fila) => {
    const m = fila.match(/^(\d{4}-\d{2}-\d{2}),(\d{5,6})$/);
    exigir(m, "Fila de catálogo inválida");
    const [, date, edition] = m;
    exigir(
      fechaValida(date) && date >= anterior && !vistos.has(edition),
      "Orden o edición repetida",
    );
    anterior = date;
    vistos.add(edition);
    const enlace = BOM + "?date=" + date.split("-").reverse().join("-") + "&edition=" + edition;
    return { date, edition, enlace };
  });
  // Reuse the strict official URL / date checks even outside the selected range.
  for (let i = 0; i < pares.length; i += 31)
    planificar(manifiesto(pares.slice(i, i + 31).map((p) => p.enlace)), ahora);
  return pares;
}

export function lotesCatalogo(csv, desde, hasta, ahora = new Date()) {
  const catalogo = leerCatalogo(csv, ahora);
  exigir(fechaValida(desde) && fechaValida(hasta) && desde <= hasta, "Rango inválido");
  exigir(
    desde >= catalogo[0].date && hasta <= catalogo.at(-1).date,
    "Rango fuera del catálogo observado",
  );
  const seleccionadas = catalogo.filter((p) => p.date >= desde && p.date <= hasta);
  const lotes = [];
  let mes = "";
  for (const p of seleccionadas) {
    if (p.date.slice(0, 7) !== mes || lotes.at(-1).ediciones.length === 31) {
      mes = p.date.slice(0, 7);
      lotes.push(manifiesto([]));
    }
    lotes.at(-1).ediciones.push(p.enlace);
  }
  return { desde, hasta, ediciones: seleccionadas.length, lotes };
}

export async function capturarCatalogo(csv, desde, hasta, directorio, opciones = {}) {
  const ahora = opciones.ahora ?? new Date();
  const plan = lotesCatalogo(csv, desde, hasta, ahora);
  exigir(
    (Date.parse(hasta) - Date.parse(desde)) / DIA + 1 <= MAX_DIAS,
    "Captura limitada a 90 días",
  );
  exigir(plan.ediciones > 0, "No hay ediciones observadas en el rango");
  const resultados = [];
  const vistos = new Set();
  for (const lote of plan.lotes) {
    let resumen = await sembrar(directorio, lote, { ...opciones, ahora });
    const porEdicion = new Map(resumen.resultados.map((r) => [r.numero, r]));
    // The initial read is complete; only retry unresolved editions, at most twice.
    // A deterministic parser/checkpoint failure remains pending, never an empty issue.
    for (let intento = 2; intento <= MAX_INTENTOS && resumen.pendientes; intento++) {
      const pendientes = new Set(
        resumen.resultados.filter((r) => r.estado === "pendiente").map((r) => r.numero),
      );
      await (opciones.esperar ?? pausa)(1000 * intento);
      const reintento = manifiesto(
        lote.ediciones.filter((enlace) =>
          pendientes.has(new URL(enlace).searchParams.get("edition")),
        ),
      );
      resumen = await sembrar(directorio, reintento, { ...opciones, ahora });
      for (const r of resumen.resultados) porEdicion.set(r.numero, r);
    }
    for (const r of porEdicion.values()) {
      if (r.estado !== "pendiente") {
        const copia = verificarCopiaEdicion(
          join(resolve(directorio), r.fecha.slice(0, 7)),
          { date: r.fecha, edition: r.numero },
          ahora,
        );
        exigir(copia && copia.avisos.length === r.avisos, "Checkpoint inconsistente");
        for (const a of copia.avisos) {
          exigir(!vistos.has(a.cve), "CVE repetido entre lotes");
          vistos.add(a.cve);
        }
      }
      resultados.push(r);
    }
  }
  const completas = resultados.filter((r) => r.estado !== "pendiente").length;
  return {
    version: 1,
    fuente: "bom-cl",
    desde,
    hasta,
    solicitadas: plan.ediciones,
    completas,
    pendientes: plan.ediciones - completas,
    avisos: vistos.size,
    resultados,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [modo, archivo, desde, hasta, directorio] = process.argv.slice(2);
    exigir(
      (modo === "plan" && process.argv.length === 6) ||
        (modo === "capturar" && process.argv.length === 7),
      "Uso: boletin-catalogo.mjs plan|capturar CSV DESDE HASTA [DIRECTORIO]",
    );
    const info = lstatSync(archivo);
    exigir(info.isFile() && info.nlink === 1 && info.size <= 200000, "Catálogo inválido");
    const csv = readFileSync(archivo, "utf8");
    const r =
      modo === "plan"
        ? lotesCatalogo(csv, desde, hasta)
        : await capturarCatalogo(csv, desde, hasta, directorio);
    console.log(JSON.stringify(r));
    if (r.pendientes) process.exitCode = 1;
  } catch {
    console.error("Catálogo o captura no validado; revisar rango, archivo y checkpoints.");
    process.exitCode = 1;
  }
}
