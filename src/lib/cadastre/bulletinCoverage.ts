// Only national counters cross the network. Coordinates and the selected commune stay local.
const endpoint =
  "https://raw.githubusercontent.com/alvarocumora/prospecto-palmeritas/refs/heads/data/boletin-cl/cobertura.json";

export type BulletinCoverage = {
  actualizado: string;
  corte_inventario: string;
  inventariadas: number;
  cotejadas: number;
  faltantes: number;
  adicionales: number;
  avisos: number;
  pendientes: number;
  sin_territorio: number;
  por_comuna: Record<string, number>;
};

function record(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

function count(x: unknown): x is number {
  return typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
}

function date(x: unknown, now: number): x is string {
  return (
    typeof x === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(x) &&
    x >= "2017-07-03" &&
    Date.parse(x) <= now &&
    new Date(x).toISOString().slice(0, 10) === x
  );
}

export function parseCoverage(raw: unknown, now = Date.now()): BulletinCoverage | null {
  if (
    !record(raw) ||
    raw.version !== 1 ||
    raw.fuente !== "bom-cl-cobertura" ||
    raw.disponibilidad_acreditada !== false
  )
    return null;
  const {
    actualizado,
    corte_inventario,
    inventariadas,
    cotejadas,
    faltantes,
    adicionales,
    avisos,
    pendientes,
    sin_territorio,
    por_comuna,
  } = raw;
  if (
    !date(actualizado, now) ||
    !date(corte_inventario, now) ||
    !count(inventariadas) ||
    !count(cotejadas) ||
    !count(faltantes) ||
    !count(adicionales) ||
    !count(avisos) ||
    !count(pendientes) ||
    !count(sin_territorio) ||
    !record(por_comuna) ||
    inventariadas === 0 ||
    cotejadas + faltantes !== inventariadas ||
    avisos < cotejadas + adicionales ||
    pendientes > avisos ||
    sin_territorio > pendientes
  )
    return null;
  const comunas: Record<string, number> = Object.create(null);
  let total = 0;
  for (const [name, value] of Object.entries(por_comuna)) {
    if (!name.trim() || name.length > 100 || !count(value) || value > pendientes - sin_territorio)
      return null;
    comunas[name] = value;
    total += value;
  }
  if (total < pendientes - sin_territorio) return null;
  return {
    actualizado,
    corte_inventario,
    inventariadas,
    cotejadas,
    faltantes,
    adicionales,
    avisos,
    pendientes,
    sin_territorio,
    por_comuna: comunas,
  };
}

export async function readCoverage(signal: AbortSignal) {
  const result = await fetch(endpoint, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
  });
  if (!result.ok) throw new Error("Cobertura no disponible");
  const body = await result.text();
  if (body.length > 65536) throw new Error("Resumen demasiado extenso");
  const parsed = parseCoverage(JSON.parse(body));
  if (!parsed) throw new Error("Resumen de cobertura inconsistente");
  return parsed;
}
