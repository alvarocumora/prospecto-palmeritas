import type { consultarArchivoBoletin } from "./boletinArchivo.server";
import type { mapBoletinAviso } from "./boletinAvisos";

type Aviso = ReturnType<typeof mapBoletinAviso>;
type Consulta = Parameters<typeof consultarArchivoBoletin>[0];
type Archivo = Awaited<ReturnType<typeof consultarArchivoBoletin>>;
type Base = {
  avisos: Aviso[];
  truncado: boolean;
  actualizado: string | null;
  ultimaPublicacion: string | null;
};

function clave(aviso: Aviso) {
  return aviso.cve && aviso.fecha ? aviso.fecha + ":" + aviso.cve : null;
}

/** Complete the recent tail, including the last known DB edition. Historical
 * requests with zero DB rows can also use the archive; populated older ranges
 * retain the DB's enriched projection and can be queried explicitly by archive. */
export async function complementarBoletin(
  q: Consulta,
  base: Base,
  consultar: (consulta: Consulta) => Promise<Archivo>,
) {
  const respuestaBase = {
    avisos: base.avisos,
    truncado: base.truncado,
    actualizado: base.actualizado,
    fuente: "base",
    cobertura: "base",
    ultimaPublicacionBase: base.ultimaPublicacion,
    actualizadoBase: base.actualizado,
  };
  if (
    q.tipo === "otro" ||
    (base.avisos.length && base.ultimaPublicacion && q.hasta < base.ultimaPublicacion)
  )
    return { ...respuestaBase, respaldo: "no-necesario" };

  const desde =
    base.avisos.length && base.ultimaPublicacion && base.ultimaPublicacion > q.desde
      ? base.ultimaPublicacion
      : q.desde;
  try {
    // Both sources use the same filters and limit, and the DB wins on duplicate CVEs.
    const archivo = await consultar({ ...q, desde });
    const existentes = new Set(base.avisos.map(clave).filter((k) => k !== null));
    const nuevos = archivo.avisos.filter((a) => {
      const k = clave(a);
      return k === null || !existentes.has(k);
    });
    const avisos = [...base.avisos, ...nuevos].sort(
      (a, b) =>
        (b.fecha ?? "").localeCompare(a.fecha ?? "") || (a.cve ?? "").localeCompare(b.cve ?? ""),
    );
    return {
      ...respuestaBase,
      avisos: avisos.slice(0, q.limite),
      truncado: base.truncado || archivo.truncado || avisos.length > q.limite,
      actualizado:
        !base.ultimaPublicacion || archivo.actualizado > base.ultimaPublicacion
          ? archivo.actualizado
          : base.actualizado,
      fuente: nuevos.length ? (base.avisos.length ? "mixta" : "archivo") : "base",
      cobertura: "base-y-ediciones-archivadas",
      respaldo: "consultado",
      actualizadoArchivo: archivo.actualizado,
      edicionesArchivadas: archivo.edicionesArchivadas,
    };
  } catch {
    // A healthy DB response remains useful if the archive cannot be checked.
    return { ...respuestaBase, respaldo: "no-disponible" };
  }
}
