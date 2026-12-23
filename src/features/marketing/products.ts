import catastro from "@/assets/feature-catastro.jpg";
import faena from "@/assets/hero-mining.jpg";

export const products = {
  veta: {
    name: "Veta",
    title: "Veta · Geología y catastro móvil | GeoCapitals",
    status: "App móvil de exploración",
    description:
      "Consulta concesiones en el mapa, registra estaciones geológicas con GPS y comparte la libreta de terreno con tu equipo.",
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
        "Organiza las estaciones por proyecto. En la libreta compartida, el equipo puede consultar las observaciones y fotos de cada punto.",
      ],
    ],
  },
  faena: {
    name: "Veta Faena",
    title: "Veta Faena · Piloto en preparación | GeoCapitals",
    status: "MVP en preparación · Piloto por validar",
    description:
      "Estamos definiendo una app móvil para que productores y equipos de faena puedan registrar la actividad de cada turno y dar seguimiento a los hallazgos. Aún no está disponible.",
    image: faena,
    heading: "Cómo sería un turno con Veta Faena",
    steps: [
      [
        "Inicio del turno",
        "La propuesta es identificar al equipo y revisar las tareas que dejó pendientes el turno anterior.",
      ],
      [
        "Actividad y producción",
        "Durante la jornada, el equipo anotaría qué labores realizó, en qué frente trabajó y cuánto produjo.",
      ],
      [
        "Hallazgos y seguimiento",
        "Al cierre, cada hallazgo quedaría asociado a una acción y a un responsable para que el siguiente turno pueda revisar su avance.",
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
