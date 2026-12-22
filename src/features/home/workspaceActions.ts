import {
  Briefcase,
  Compass,
  FileSignature,
  FolderKanban,
  Handshake,
  LineChart,
  Map as MapIcon,
  PackageSearch,
  ShieldCheck,
  Users,
} from "lucide-react";
import { createContext } from "react";
import type { LucideIcon } from "lucide-react";
import type { ModuleKey } from "@/hooks/useMyModules";
import { moduleForRoute } from "@/lib/modules";
import type { useWorkspaceAccess } from "@/hooks/useWorkspaceAccess";
import type { AccessRole } from "@/lib/access/workspaceAccess";

export type Action = { short: string; to: string; label: string; detail: string; icon: LucideIcon };

const BY_ROLE: Record<AccessRole, Action[]> = {
  admin: [
    {
      to: "/dashboard/expediente",
      short: "Expediente",
      label: "Expediente maestro",
      detail: "Revisa los antecedentes pendientes de cada proyecto.",
      icon: FolderKanban,
    },
    {
      to: "/dashboard/trades",
      short: "Mesa",
      label: "Mesa de operaciones",
      detail: "Consulta operaciones y controles pendientes.",
      icon: Handshake,
    },
    {
      to: "/dashboard/approvals",
      short: "Revisar",
      label: "Aprobaciones",
      detail: "Revisa lo que espera tu visto bueno.",
      icon: ShieldCheck,
    },
    {
      to: "/dashboard/clientes",
      short: "Clientes",
      label: "Clientes y proveedores",
      detail: "Contrapartes, KYC y bandeja de proveedores.",
      icon: Users,
    },
  ],
  catastro: [
    {
      to: "/catastro/mapa",
      short: "Catastro",
      label: "Mapa de concesiones",
      detail: "Concesiones, patentes y alertas del boletín.",
      icon: MapIcon,
    },
    {
      to: "/dashboard/projects",
      short: "Proyectos",
      label: "Proyectos",
      detail: "Abre el mapa y las campañas de tu equipo.",
      icon: Compass,
    },
    {
      to: "/dashboard/ni43101",
      short: "Informes",
      label: "Informes técnicos",
      detail: "Revisa la estructura y los datos del informe.",
      icon: FileSignature,
    },
  ],
  trade: [
    {
      to: "/dashboard/trades",
      short: "Mesa",
      label: "Mis operaciones",
      detail: "Avanza cada pedido por su etapa comercial.",
      icon: Handshake,
    },
    {
      to: "/dashboard/sourcing",
      short: "Pedidos",
      label: "Requerimientos y RFQ",
      detail: "Demanda de compradores y tus cotizaciones.",
      icon: PackageSearch,
    },
    {
      to: "/dashboard/documentos",
      short: "Firmas",
      label: "Documentos y firmas",
      detail: "NDA, LOI, ICPO y SPA listos para enviar.",
      icon: FileSignature,
    },
  ],
  capital: [
    {
      to: "/dashboard/deals",
      short: "Negocios",
      label: "Oportunidades",
      detail: "Proyectos disponibles y estado de cada negocio.",
      icon: Briefcase,
    },
    {
      to: "/dashboard/investments",
      short: "Portafolio",
      label: "Mi portafolio",
      detail: "Posiciones y seguimiento de tus inversiones.",
      icon: LineChart,
    },
  ],
};

export const WorkspaceActions = createContext<Action[]>([]);

export function workspaceActions(
  access: Pick<ReturnType<typeof useWorkspaceAccess>, "roles" | "canPath" | "ready">,
  selected: ModuleKey | "all",
) {
  if (!access.ready) return [];
  const seen = new Set<string>();
  const actions = access.roles
    .flatMap((role) => BY_ROLE[role])
    .filter(({ to }) => {
      if (seen.has(to) || !access.canPath(to).allowed) return false;
      seen.add(to);
      return true;
    });
  if (selected === "all") return actions;
  return [
    ...actions.filter(({ to }) => moduleForRoute(to) === selected),
    ...actions.filter(({ to }) => moduleForRoute(to) === "core"),
  ];
}
