import catastro from "@/assets/feature-catastro.jpg";
import faena from "@/assets/hero-mining.jpg";

export const products = {
  veta: {
    name: "Veta Catastro",
    title: "Veta Catastro · Geología y catastro móvil | GeoCapitals",
    status: "Beta en TestFlight · acceso por invitación",
    description:
      "Consulta concesiones en el mapa, registra estaciones geológicas con GPS y organiza la libreta de terreno. El acceso se coordina durante el piloto; la disponibilidad pública está por confirmar.",
    image: catastro,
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
        "Organiza las estaciones por proyecto. Reúne las observaciones y fotos de cada punto de terreno.",
      ],
    ],
  },
  faena: {
    name: "Veta Field",
    title: "Veta Field · Operación y despacho en faena | GeoCapitals",
    status: "Beta en TestFlight · piloto por validar",
    description:
      "App móvil en pruebas para registrar turnos, producción, hallazgos y despacho. Estamos validando el piloto con equipos de faena. Aún no está disponible públicamente.",
    image: faena,
    heading: "Un turno en Veta Field",
    steps: [
      [
        "Inicio del turno",
        "El piloto contempla identificar al equipo y revisar las tareas que dejó pendientes el turno anterior.",
      ],
      [
        "Actividad y producción",
        "El equipo registra labores, frente, producción y despachos asociados al turno durante la prueba.",
      ],
      [
        "Hallazgos y seguimiento",
        "El piloto contempla hallazgos, responsables y recepción con QR en planta. El mapa muestra posiciones reportadas, no seguimiento GPS continuo.",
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
