// Revisión registral: contrato de los dos contenidos que maneja la función.
//
//  - `ClientReview`   : lo único que puede leer quien abre el link /review/$token.
//  - `InternalReview` : catastro completo y notas de trabajo; solo super admin.
//
// Viven en tablas distintas y ambos esquemas son estrictos: si un campo interno
// se cuela en el contenido del cliente, la carga falla en vez de publicarlo.
import { z } from "zod";
import { generateSignToken } from "@/lib/documents/signing";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha AAAA-MM-DD");
const text = (max: number) => z.string().trim().min(1).max(max);

const position = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const ring = z.array(position).min(4);
const geometry = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("Polygon"), coordinates: z.array(ring).min(1) }),
  z.strictObject({
    type: z.literal("MultiPolygon"),
    coordinates: z.array(z.array(ring).min(1)).min(1),
  }),
]);

/** Cómo se relaciona cada grupo de concesiones con el proyecto revisado. */
export const GROUP_ROLES = ["project", "related", "overlap", "adjacent"] as const;

const group = z.strictObject({
  key: text(40),
  holder: text(160),
  label: text(120),
  type: z.enum(["Exploitation", "Exploration"]),
  status: z.enum(["Granted", "In process"]),
  role: z.enum(GROUP_ROLES),
  filed: isoDate.optional(),
  note: text(600).optional(),
  /** Punto donde se rotula el grupo en el plano. */
  labelAt: position.optional(),
  /** Con esto el rótulo sale al costado y una línea lo une a este punto. */
  labelTo: position.optional(),
});

const concession = z.strictObject({
  name: text(80),
  id: text(40).optional(),
  group: text(40),
  hectares: z.number().positive(),
  expires: z
    .string()
    .regex(/^\d{4}-\d{2}(-\d{2})?$/)
    .optional(),
  /** Número corto que se rotula dentro del polígono. */
  tag: text(6).optional(),
  /** Sin geometría: se lista, pero no se dibuja. */
  geometry: geometry.nullable(),
  note: text(400).optional(),
});

const TONES = ["former", "open", "project", "other", "neutral"] as const;

const timeline = z.strictObject({
  title: text(120),
  intro: text(600).optional(),
  from: isoDate,
  to: isoDate,
  bands: z
    .array(
      z.strictObject({
        from: isoDate,
        to: isoDate,
        tone: z.enum(TONES),
        label: text(60).optional(),
      }),
    )
    .max(6),
  events: z
    .array(
      z.strictObject({
        /** Sin fecha: hecho que el registro todavía no muestra. */
        date: isoDate.nullable(),
        label: text(60),
        text: text(300),
        tone: z.enum(TONES),
      }),
    )
    .min(1)
    .max(16),
});

const project = z
  .strictObject({
    key: text(40),
    name: text(80),
    place: text(120),
    finding: text(200),
    body: z.array(text(900)).min(1).max(6),
    groups: z.array(group).min(1).max(20),
    concessions: z.array(concession).min(1).max(200),
    timeline: timeline.optional(),
    toVerify: z.array(z.strictObject({ title: text(120), text: text(600) })).max(12),
  })
  .superRefine((p, ctx) => {
    const keys = new Set(p.groups.map((g) => g.key));
    p.concessions.forEach((c, i) => {
      if (!keys.has(c.group))
        ctx.addIssue({
          code: "custom",
          path: ["concessions", i, "group"],
          message: `El grupo ${c.group} no existe`,
        });
    });
    if (!p.concessions.some((c) => c.geometry))
      ctx.addIssue({
        code: "custom",
        path: ["concessions"],
        message: "Falta al menos un polígono",
      });
  });

const source = z.strictObject({
  name: text(160),
  readOn: isoDate,
  updatedOn: isoDate,
  relief: text(160).optional(),
});

export const clientReviewSchema = z.strictObject({
  title: text(120),
  preparedFor: text(160),
  attention: text(160).optional(),
  date: isoDate,
  intro: text(900),
  source,
  projects: z.array(project).min(1).max(6),
  upcoming: timeline.optional(),
  read: text(900),
  notSeen: text(900),
  disclaimer: text(400),
});

export const internalReviewSchema = z.strictObject({
  source,
  projects: z.array(project).min(1).max(6),
  notes: z.array(z.strictObject({ title: text(160), text: text(2000) })).max(40),
  tables: z
    .array(
      z.strictObject({
        title: text(160),
        note: text(1000).optional(),
        columns: z.array(text(80)).min(1).max(14),
        rows: z
          .array(z.array(z.union([z.string().max(600), z.number(), z.null()])).max(14))
          .max(300),
      }),
    )
    .max(8),
});

export type ClientReview = z.infer<typeof clientReviewSchema>;
export type InternalReview = z.infer<typeof internalReviewSchema>;
export type ReviewProject = z.infer<typeof project>;
export type ReviewGroup = ReviewProject["groups"][number];
export type ReviewConcession = ReviewProject["concessions"][number];
export type ReviewTimeline = z.infer<typeof timeline>;

/** Archivo único que se carga desde el panel. */
export const reviewPackageSchema = z.strictObject({
  format: z.literal("geocapitals-registry-review/1"),
  client: clientReviewSchema,
  internal: internalReviewSchema,
});

// ── Token del link ───────────────────────────────────────────────────────────

export const REVIEW_TOKEN_PREFIX = "gcrev_";

export function generateReviewToken(): string {
  return REVIEW_TOKEN_PREFIX + generateSignToken().split("_")[1];
}
export function isReviewTokenFormat(token: string): boolean {
  return new RegExp(`^${REVIEW_TOKEN_PREFIX}[0-9a-f]{64}$`).test(token);
}
export function reviewTokenPrefix(token: string): string {
  return token.slice(0, REVIEW_TOKEN_PREFIX.length + 6);
}

export type LinkState = "none" | "active" | "expired" | "revoked";
export function linkState(
  row: { token_hash: string | null; expires_at: string | null; revoked_at: string | null },
  now = new Date(),
): LinkState {
  if (row.revoked_at) return "revoked";
  if (!row.token_hash) return "none";
  // Sin vencimiento no hay link vigente: se cierra, no se abre.
  if (!row.expires_at || new Date(row.expires_at) <= now) return "expired";
  return "active";
}

// ── Cálculos de presentación ─────────────────────────────────────────────────

export function groupConcessions(p: ReviewProject, key: string): ReviewConcession[] {
  return p.concessions.filter((c) => c.group === key);
}
export function hectares(list: ReviewConcession[]): number {
  return Math.round(list.reduce((sum, c) => sum + c.hectares, 0) * 100) / 100;
}

type Bounds = [[number, number], [number, number]];
export function projectBounds(p: ReviewProject, roles?: readonly ReviewGroup["role"][]): Bounds {
  const allowed = new Set(
    p.groups.filter((g) => !roles || roles.includes(g.role)).map((g) => g.key),
  );
  const points = p.concessions
    .filter((c) => c.geometry && allowed.has(c.group))
    .flatMap((c) => ringsOf(c).flat());
  const xs = points.map((q) => q[0]);
  const ys = points.map((q) => q[1]);
  return [
    [Math.min(...xs), Math.min(...ys)],
    [Math.max(...xs), Math.max(...ys)],
  ];
}
export function ringsOf(c: ReviewConcession): [number, number][][] {
  if (!c.geometry) return [];
  return c.geometry.type === "Polygon" ? c.geometry.coordinates : c.geometry.coordinates.flat();
}

/** Fechas ISO sin pasar por la zona horaria del navegador. */
export function formatDate(iso: string, locale: "en" | "es" = "en"): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "es-CL", {
    year: "numeric",
    month: "long",
    ...(d ? { day: "numeric" as const } : {}),
    timeZone: "UTC",
  }).format(Date.UTC(y, m - 1, d || 1));
}
