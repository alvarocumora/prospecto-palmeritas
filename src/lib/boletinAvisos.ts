import { z } from "zod";

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DAYS = 30;
const MAX_DAYS = 120;

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Usa fechas YYYY-MM-DD.")
  .refine((value) => {
    const time = Date.parse(`${value}T00:00:00.000Z`);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
  }, "La fecha no existe.");

function toIsoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function shiftDays(date: string, days: number) {
  return toIsoDate(new Date(Date.parse(`${date}T00:00:00.000Z`) + days * DAY_MS));
}

export function boletinAvisosQuerySchema(now = new Date()) {
  const hasta = toIsoDate(now);
  return z
    .object({
      desde: isoDate.default(shiftDays(hasta, -(DEFAULT_DAYS - 1))),
      hasta: isoDate.default(hasta),
      region: z
        .string()
        .trim()
        .min(1)
        .max(80)
        .regex(/^[\p{L}\p{N}\s'-]+$/u, "La región contiene caracteres no válidos.")
        .optional(),
      tipo: z.enum(["pedimento", "manifestacion", "mensura", "otro"]).optional(),
      limite: z.coerce.number().int().min(1).max(2000).default(500),
      fuente: z.literal("archivo").optional(),
    })
    .superRefine((value, context) => {
      if (value.desde > value.hasta) {
        context.addIssue({ code: "custom", message: "desde no puede ser posterior a hasta." });
        return;
      }
      const days = Math.round(
        (Date.parse(`${value.hasta}T00:00:00.000Z`) - Date.parse(`${value.desde}T00:00:00.000Z`)) /
          DAY_MS,
      );
      if (days >= MAX_DAYS) {
        context.addIssue({ code: "custom", message: "El rango máximo es de 120 días." });
      }
    });
}

export function foldRegion(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es")
    .trim();
}

export function regionMatches(stored: string | null, requested: string) {
  return stored !== null && foldRegion(stored).includes(foldRegion(requested));
}

// LIKE no ignora tildes. El comodín acota la búsqueda en Postgres y el filtro
// exacto sin tildes se completa con regionMatches antes de responder.
export function regionLikePattern(requested: string) {
  return `%${foldRegion(requested).replace(/[aeiou]/g, "_")}%`;
}

export interface BulletinAvisoRow {
  publication_number: string | null;
  publication_date: string | null;
  publication_type: string;
  concession_name: string | null;
  region: string | null;
  provincia: string | null;
  comuna: string | null;
  area_ha: number | null;
  source_url: string | null;
}

export interface BulletinCandidateRow {
  cve: string;
  datum: string;
  zone: number;
  east_m: number;
  north_m: number;
  width_m: number;
  height_m: number;
  area_ha: number;
}

export function mapBoletinAviso(row: BulletinAvisoRow, candidate?: BulletinCandidateRow) {
  return {
    cve: row.publication_number,
    fecha: row.publication_date,
    tipo: row.publication_type,
    nombre: row.concession_name,
    region: row.region,
    provincia: row.provincia,
    comuna: row.comuna,
    ha: row.area_ha,
    pdf: row.source_url,
    candidato: candidate
      ? {
          datum: candidate.datum,
          huso: candidate.zone,
          este: candidate.east_m,
          norte: candidate.north_m,
          ancho: candidate.width_m,
          alto: candidate.height_m,
          ha: candidate.area_ha,
        }
      : null,
  };
}
