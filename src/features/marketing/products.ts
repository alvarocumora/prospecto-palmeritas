import vetaLogo from "@/assets/veta-catastro-app-icon.png";
import fieldLogo from "@/assets/veta-field-app-icon.png";

export const products = {
  veta: {
    name: "Veta Catastro",
    title: "Veta Catastro · Geología y catastro móvil | GeoCapitals",
    status: "Beta privada de exploración",
    description:
      "Consulta concesiones en el mapa, registra estaciones geológicas con GPS y comparte la libreta de terreno con tu equipo. Disponibilidad pública por confirmar.",
    image: vetaLogo,
    logo: vetaLogo,
    heading: "Del mapa a la libreta de terreno",
    steps: [
      [
        "Prepara la visita",
        "Consulta los vértices de una concesión en el catastro. Importa tus capas, revisa traslapes y mide distancias y rumbos en el mapa.",
      ],
      [
        "Registra una estación",
        "Usa el GPS del teléfono o ingresa las coordenadas a mano. Anota la litología y adjunta fotos de las muestras o del afloramiento.",
      ],
      [
        "Comparte el registro",
        "Organiza las estaciones por proyecto. En la libreta compartida, el equipo puede consultar las observaciones y fotos de cada punto.",
      ],
    ],
  },
  faena: {
    name: "Veta Field",
    title: "Veta Field · Piloto en preparación | GeoCapitals",
    status: "Piloto privado",
    description:
      "Veta Field permite registrar turnos, producción, hallazgos y despachos desde el teléfono. Aún no está disponible para descarga pública.",
    image: fieldLogo,
    logo: fieldLogo,
    heading: "Del turno a la recepción del mineral",
    steps: [
      [
        "Inicio del turno",
        "Identifica al equipo, registra el inicio de turno y revisa las tareas pendientes.",
      ],
      [
        "Actividad y producción",
        "Registra labores y producción. Consulta la última ubicación reportada de equipos o viajes, no seguimiento GPS continuo.",
      ],
      [
        "Despacho y recepción",
        "Prueba el registro de un despacho y la recepción con QR donde el piloto esté habilitado; los hallazgos y acciones siguen asociados al turno.",
      ],
    ],
  },
};

export type Product = keyof typeof products;

export function productHead(product: Product) {
  const { title, description, image } = products[product];
  const url = "https://geocapitals.com/" + product;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: url },
      { property: "og:image", content: new URL(image, url).href },
    ],
    links: [{ rel: "canonical", href: url }],
  };
}
