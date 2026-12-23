export const temas = [
  "Sincronización",
  "Mapa y GPS",
  "Acceso",
  "Despachos",
  "Cierre inesperado",
  "Otro",
] as const;
export const sistemas = ["iOS", "Android", "Web", "Sin identificar"] as const;
export const pilotoField = "veta-faena-piloto";
export const soporteField = "veta-field-soporte";

export function mensajeField(tema: string, sistema: string, version: string, mensaje: string) {
  return (
    ["Veta Field", tema, sistema, version.trim() || "Sin versión"].join(" · ") +
    "\n" +
    mensaje.trim()
  );
}

export function detalleField(source: string, message: string) {
  if (source === pilotoField)
    return {
      tipo: "Piloto",
      tema: "Solicitud de acceso",
      sistema: "",
      version: "",
      mensaje: message,
    };
  const fin = message.indexOf("\n");
  const [marca, tema, sistema, version, ...extra] = message.slice(0, fin).split(" · ");
  if (
    fin < 0 ||
    marca !== "Veta Field" ||
    extra.length ||
    !temas.some((t) => t === tema) ||
    !sistemas.some((s) => s === sistema) ||
    !version ||
    version.length > 32
  )
    return { tipo: "Soporte", tema: "Sin clasificar", sistema: "", version: "", mensaje: message };
  return { tipo: "Soporte", tema, sistema, version, mensaje: message.slice(fin + 1) };
}
