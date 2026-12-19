export function bulletinId(term: string) {
  return /^CVE[\s-]*(\d{5,10})$/i.exec(term.trim())?.[1];
}

export function statusClass(status: string | null) {
  const s = (status ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
  if (/ELIMIN|CADUC|EXTING/.test(s)) return "bg-red-100 text-red-900";
  if (s.includes("TRAMITE")) return "bg-amber-100 text-amber-900";
  if (s === "CONSTITUIDA") return "bg-emerald-100 text-emerald-900";
  return "bg-muted text-muted-foreground";
}

export function cleanTerm(term: string) {
  return term
    .replace(/[^\p{L}\p{N} /-]/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function rolParts(term: string) {
  return /^(\d{1,12})-([\dkK])$/.exec(term.trim().replaceAll(".", ""));
}

export function completeFeatures<T>(payload: {
  features?: T[];
  error?: unknown;
  exceededTransferLimit?: boolean;
  properties?: { exceededTransferLimit?: boolean };
}) {
  if (
    payload.error ||
    !Array.isArray(payload.features) ||
    payload.exceededTransferLimit ||
    payload.properties?.exceededTransferLimit ||
    payload.features.length >= 2000
  )
    throw new Error("Vista incompleta");
  return payload.features;
}
