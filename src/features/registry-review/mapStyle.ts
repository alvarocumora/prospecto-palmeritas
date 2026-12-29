import type { ReviewGroup } from "@/lib/registryReview/content";

// Superficie de excepción (`data-surface="canvas"`): MapLibre no lee variables CSS
// ni oklch, así que los colores del plano viven aquí y la leyenda usa los mismos.
export const MAP = {
  ground: "#DDB95A",
  shade: "#4B4258",
  light: "#F8E8B4",
  ink: "#1A1A2E",
  project: "#2B4ACB",
  pale: "#FBF6E6",
} as const;

export type Mark = {
  fill: string;
  fillOpacity: number;
  line: string;
  width: number;
  dash?: [number, number];
  /** Borde claro bajo la línea, para que se lea también sobre el azul. */
  halo?: boolean;
};

/** El proyecto va en azul lleno; lo que se superpone, en línea cortada encima. */
export function markFor(group: Pick<ReviewGroup, "role" | "status">): Mark {
  const granted = group.status === "Granted";
  switch (group.role) {
    case "project":
      return granted
        ? { fill: MAP.project, fillOpacity: 0.88, line: MAP.pale, width: 1.2 }
        : { fill: MAP.project, fillOpacity: 0.3, line: MAP.project, width: 1.8 };
    case "related":
      return granted
        ? { fill: MAP.ink, fillOpacity: 0.55, line: MAP.pale, width: 1.2 }
        : { fill: MAP.ink, fillOpacity: 0.12, line: MAP.ink, width: 1.2 };
    case "overlap":
      return {
        fill: MAP.pale,
        fillOpacity: 0.001,
        line: MAP.ink,
        width: 1.5,
        dash: [4, 2.5],
        halo: true,
      };
    case "adjacent":
      return { fill: MAP.pale, fillOpacity: 0.22, line: MAP.ink, width: 1 };
  }
}

/** Orden de dibujo: lo superpuesto queda arriba para que no lo tape el proyecto. */
export const DRAW_ORDER: ReviewGroup["role"][] = ["adjacent", "related", "project", "overlap"];
