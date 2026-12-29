import type { ReviewConcession, ReviewGroup } from "@/lib/registryReview/content";

export type Lang = "en" | "es";

export const COPY = {
  en: {
    locale: "en-US",
    holders: "Holders on record",
    hint: "Select a concession on the map or in the list to see its record.",
    here: "At this point",
    id: "National ID",
    holder: "Holder",
    area: "Area",
    expires: "Expires",
    noExpiry: "No expiry date in the cadastre",
    indefinite: "Indefinite while the annual fee is paid",
    filed: "Filed",
    verify: "To be verified",
    notDrawn: "Not drawn",
    reset: "Whole project",
    mapLabel: (name: string) => `Map of the concessions at ${name}`,
    concessions: (n: number) => (n === 1 ? "1 concession" : `${n} concessions`),
    source: (name: string, updated: string, read: string) =>
      `${name}, last updated ${updated}, read ${read}.`,
    mapError: "The map could not be loaded. The list beside it has the same concessions.",
    type: { Exploitation: "Exploitation", Exploration: "Exploration" },
    status: { Granted: "granted", "In process": "in process" },
  },
  es: {
    locale: "es-CL",
    holders: "Titulares inscritos",
    hint: "Elige una concesión en el plano o en la lista para ver su ficha.",
    here: "En este punto",
    id: "Rol nacional",
    holder: "Titular",
    area: "Superficie",
    expires: "Vence",
    noExpiry: "El catastro no trae vencimiento",
    indefinite: "Indefinida mientras se pague la patente",
    filed: "Presentada",
    verify: "Por verificar",
    notDrawn: "Sin dibujar",
    reset: "Ver todo",
    mapLabel: (name: string) => `Plano de las concesiones de ${name}`,
    concessions: (n: number) => (n === 1 ? "1 concesión" : `${n} concesiones`),
    source: (name: string, updated: string, read: string) =>
      `${name}, actualizado al ${updated}, leído el ${read}.`,
    mapError: "No se pudo cargar el plano. La lista trae las mismas concesiones.",
    type: { Exploitation: "Explotación", Exploration: "Exploración" },
    status: { Granted: "constituida", "In process": "en trámite" },
  },
} as const;

export const ha = (n: number, lang: Lang) =>
  `${n.toLocaleString(COPY[lang].locale, { maximumFractionDigits: 2 })} ha`;

export const kind = (g: ReviewGroup, lang: Lang) =>
  `${COPY[lang].type[g.type]}, ${COPY[lang].status[g.status]}`;

export const expiryNote = (g: ReviewGroup, c: ReviewConcession, lang: Lang) =>
  c.expires
    ? null
    : g.type === "Exploitation" && g.status === "Granted"
      ? COPY[lang].indefinite
      : COPY[lang].noExpiry;
