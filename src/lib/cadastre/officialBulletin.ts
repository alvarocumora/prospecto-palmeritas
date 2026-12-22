// Index only. Never infer a point, RUT or court filing date from an index entry.
export const BOM = "https://www.boletinoficialdemineria.cl/";
const types = new Map([
  ["7099", "pedimento"],
  ["7100", "manifestacion"],
  ["7101", "mensura"],
]);

function plain(html: string) {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:nbsp|#160);/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#(\d{1,5});/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&([aeiou])acute;/gi, (_, letter) => (letter + "\u0301").normalize())
    .replace(/&([nN])tilde;/g, (_, letter) => (letter + "\u0303").normalize())
    .replace(/\s+/g, " ")
    .trim();
}

export function parseIndex(html: string, page: URL) {
  const date = page.searchParams.get("date") ?? "";
  const edition = page.searchParams.get("edition") ?? "";
  const iso = date.split("-").reverse().join("-");
  if (
    page.origin !== new URL(BOM).origin ||
    !/^\d{5,6}$/.test(edition) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(iso) ||
    !Number.isFinite(Date.parse(iso)) ||
    new Date(iso).toISOString().slice(0, 10) !== iso
  )
    throw new Error("Edición oficial inválida");

  const section = page.searchParams.get("subseccion") ?? "7099";
  const links = new Set<string>();
  const rows = [];
  let region: string | null = null;
  let provincia: string | null = null;
  let start = 0;
  for (const a of html.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = a[1].replace(/&amp;/gi, "&");
    if (!/subseccion=|\.pdf/i.test(href)) continue;
    const url = new URL(href, page);
    const sub = url.searchParams.get("subseccion");
    if (sub && types.has(sub) && sub !== section && url.origin === page.origin) {
      links.add(sub);
    }
    const match = url.pathname.match(
      /^\/publicaciones\/(\d{4}\/\d{2}\/\d{2})\/(\d+)\/07\/(\d+)\.pdf$/i,
    );
    if (!match) continue;
    const [, pathDate, issue, cve] = match;
    if (
      url.hostname !== "www.diariooficial.interior.gob.cl" ||
      pathDate.replaceAll("/", "-") !== iso ||
      issue !== edition ||
      !types.has(section) ||
      plain(a[2]).match(/CVE\s*[-:]?\s*(\d+)/i)?.[1] !== cve
    )
      throw new Error("PDF no corresponde a la edición o CVE");
    const before = html.slice(start, a.index);
    start = a.index + a[0].length;
    // The official table groups notices by subsection, region and province.
    // Only read heading cells. A name in a notice can itself begin with "REGIÓN".
    for (const cell of before.matchAll(/<td\b([^>]*)>([\s\S]*?)<\/td\s*>/gi)) {
      const attr = cell[1].match(/\sclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      if (!attr) continue;
      const level = (attr[1] ?? attr[2] ?? attr[3]).match(/(?:^|\s)title([345])(?:\s|$)/)?.[1];
      if (!level) continue;
      const text = plain(cell[2]);
      const heading = /^[\p{L}\p{M} .'’–-]{1,120}$/u.test(text) ? text : "";
      if (level === "5") {
        provincia = region ? (heading.match(/^Provincia (?:de|del) (.+)$/i)?.[1] ?? null) : null;
      } else {
        region =
          level === "4" && /^REGI[OÓ]N (?:DE |DEL |METROPOLITANA\b)/i.test(heading)
            ? heading
            : null;
        provincia = null;
      }
    }
    const segments = plain(before.replace(/<\/?(?:tr|li|p|h[1-6]|div)\b[^>]*>/gi, " | "))
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
    const label = segments.reverse().find((s) => /\s+\/\s+/.test(s)) ?? "";
    const parts = label.split(/\s+\/\s+/);
    const named = parts.length === 2 && label.length < 300;
    rows.push({
      source: "bom-cl",
      content_hash: "bom-cl:" + cve,
      publication_number: cve,
      publication_date: iso,
      publication_type: types.get(section)!,
      source_url: "https://www.diariooficial.interior.gob.cl" + url.pathname,
      region,
      provincia,
      concession_name: named ? parts[0] : null,
      holder_name: named ? parts[1] : null,
      raw_payload: { edition, section, cve, label: label.slice(-300) },
    });
  }
  if ((html.match(/CVE\s*-\s*\d+/gi) ?? []).length > rows.length)
    throw new Error("Hay CVE sin PDF reconocido");
  return { links, rows, edition, iso };
}

export function issueUrl(date: string, edition: string) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !/^\d{5,6}$/.test(edition) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date ||
    date < "2017-07-03" ||
    Date.parse(date) > Date.now()
  )
    throw new Error("Fecha o número de edición inválidos");
  const url = new URL(BOM);
  url.searchParams.set("date", date.split("-").reverse().join("-"));
  url.searchParams.set("edition", edition);
  return url;
}

export async function fetchOfficialIndex(read = fetch, issue?: { date: string; edition: string }) {
  const signal = AbortSignal.timeout(25000);
  async function get(url: URL) {
    const response = await read(url, { signal, cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status + " del Boletín");
    const page = new URL(response.url);
    if (
      url.search &&
      ["date", "edition", "subseccion"].some(
        (k) => page.searchParams.get(k) !== url.searchParams.get(k),
      )
    )
      throw new Error("Redirección a otra edición o sección");
    return parseIndex(await response.text(), page);
  }

  const first = await get(issue ? issueUrl(issue.date, issue.edition) : new URL(BOM));
  const rows = [...first.rows];
  for (const section of first.links) {
    const url = new URL(BOM);
    url.searchParams.set("date", first.iso.split("-").reverse().join("-"));
    url.searchParams.set("edition", first.edition);
    url.searchParams.set("subseccion", section);
    const next = await get(url);
    if (!next.rows.length) throw new Error("Sección oficial sin registros legibles");
    rows.push(...next.rows);
  }
  if (!rows.length) throw new Error("Sin CVE reconocidos. Revisar edición y formato oficial.");
  const unique = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    const prev = unique.get(row.content_hash);
    if (
      prev &&
      (prev.publication_type !== row.publication_type ||
        prev.concession_name !== row.concession_name ||
        prev.holder_name !== row.holder_name)
    )
      throw new Error("CVE contradictorio en el índice oficial");
    // Keep only geography shared by every occurrence, even if the CVE appears again.
    if (prev) {
      if (prev.region !== row.region) row.region = null;
      if (!row.region || prev.provincia !== row.provincia) row.provincia = null;
    }
    unique.set(row.content_hash, row);
  }
  return Array.from(unique.values());
}
