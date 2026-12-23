import { z } from "zod";
const version = z.string().regex(/^\d{1,4}(\.\d{1,4}){0,3}$/);
const fecha = z.string().datetime({ offset: true });
const reporte = z.object({
  dispositivo: z.string().uuid(),
  recibido: fecha,
  plataforma: z.enum(["ios", "android"]),
  version: version.nullable(),
  ultima_sync: fecha.nullable(),
  pendientes: z.number().int().nonnegative(),
  rechazados: z.number().int().nonnegative(),
  corte: z.boolean(),
  guardado: z.enum(["listo", "guardando", "error"]),
  mapa: z.enum(["tiempo", "imagen"]).nullable(),
  fase: z.enum(["quieto", "sincronizando", "error", "sin_conexion"]),
});
export const estadoField = z.object({
  minimas: z.object({ ios: version.nullable(), android: version.nullable() }),
  reportes: z.array(reporte).max(200),
});
export type EstadoField = z.infer<typeof estadoField>;
export function avisosField(
  f: z.infer<typeof reporte>,
  minimas: EstadoField["minimas"],
  ahora: number,
) {
  const avisos: string[] = [];
  const minima = minimas[f.plataforma];
  if (minima && f.version) {
    const digitos = (valor: string) => valor.split(".").map(Number);
    const v = digitos(f.version),
      m = digitos(minima);
    for (let i = 0; i < 4; i++) {
      const dif = (v[i] ?? 0) - (m[i] ?? 0);
      if (dif < 0) avisos.push("Actualizar a " + minima);
      if (dif) break;
    }
  }
  if (ahora - Date.parse(f.recibido) >= 86400000) avisos.push("Sin reporte hace 24 h o más");
  if (f.guardado === "error") avisos.push("Error al guardar");
  if (f.corte || f.fase === "sin_conexion") avisos.push("Corte de conexión");
  if (f.fase === "error") avisos.push("Error de sincronización");
  if (f.mapa) avisos.push(f.mapa === "tiempo" ? "Mapa sin respuesta" : "Error de imagen");
  if (f.pendientes) avisos.push("En cola · " + f.pendientes);
  if (f.rechazados) avisos.push("Rechazados · " + f.rechazados);
  return avisos;
}
