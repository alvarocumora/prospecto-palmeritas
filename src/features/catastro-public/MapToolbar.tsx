import {
  ChevronUp,
  LocateFixed,
  Map as MapIcon,
  Route,
  Satellite,
  Search,
  Wrench,
} from "lucide-react";
import type { Ref } from "react";
import { cn } from "@/lib/utils";

type Base = "satelite" | "calles";

type Props = {
  searchOpen: boolean;
  toolsOpen: boolean;
  filtersActive: boolean;
  searchButton: Ref<HTMLButtonElement>;
  toolsButton: Ref<HTMLButtonElement>;
  toggleSearch: () => void;
  toggleTools: () => void;
  basemap: Base;
  setBasemap: (base: Base) => void;
  showLabels: boolean;
  toggleLabels: () => void;
  locate: () => void;
};

const group = "flex rounded-lg border border-hairline bg-surface shadow-md";
const control =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md text-sm font-medium text-content hover:bg-accent-brand-subtle/20 focus-visible:outline-2 focus-visible:outline-im-cobalt-deep aria-pressed:bg-im-cobalt-deep aria-pressed:text-white aria-expanded:bg-accent-brand-subtle/30";

export function MapToolbar(props: Props) {
  const labels = props.showLabels ? "Ocultar rutas y ciudades" : "Mostrar rutas y ciudades";
  return (
    <div
      role="group"
      aria-label="Controles del mapa"
      className="pointer-events-none absolute inset-x-2 top-2 z-[501] flex justify-between gap-1 print:hidden [&>div]:pointer-events-auto"
    >
      <div className={group}>
        <button
          type="button"
          ref={props.searchButton}
          aria-expanded={props.searchOpen}
          aria-controls="catastro-search"
          onClick={props.toggleSearch}
          className={cn(control, "relative px-2 sm:px-4")}
        >
          {props.searchOpen ? <ChevronUp className="size-5" /> : <Search className="size-5" />}
          <span className="max-[440px]:sr-only">
            {props.searchOpen ? "Ocultar panel" : "Buscar y filtrar"}
          </span>
          {props.filtersActive && (
            <span className="size-2 rounded-full bg-im-cobalt-deep absolute top-1 right-1">
              <span className="sr-only">Filtros activos</span>
            </span>
          )}
        </button>
        <button
          type="button"
          ref={props.toolsButton}
          aria-expanded={props.toolsOpen}
          onClick={props.toggleTools}
          aria-label="Herramientas catastrales"
          title="Herramientas catastrales"
          className={cn(control, "sm:px-4")}
        >
          <Wrench className="size-4" />
          <span className="hidden sm:inline">Herramientas</span>
        </button>
      </div>
      <div className={group}>
        {(["satelite", "calles"] as const).map((base) => {
          const Icon = base === "satelite" ? Satellite : MapIcon;
          const label = base === "satelite" ? "Satélite" : "Calles";
          return (
            <button
              type="button"
              key={base}
              title={label}
              aria-label={label}
              aria-pressed={props.basemap === base}
              onClick={() => props.setBasemap(base)}
              className={cn(control, "lg:px-3")}
            >
              <Icon className="size-4" />
              <span className="hidden lg:inline">{label}</span>
            </button>
          );
        })}
        <button
          type="button"
          title={labels}
          aria-label={labels}
          aria-pressed={props.showLabels}
          onClick={props.toggleLabels}
          className={control}
        >
          <Route className="size-4" />
        </button>
        <button
          type="button"
          title="Mi ubicación"
          aria-label="Mi ubicación"
          onClick={props.locate}
          className={control}
        >
          <LocateFixed className="size-4" />
        </button>
      </div>
    </div>
  );
}
