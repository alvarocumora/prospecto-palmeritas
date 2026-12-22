import { useContext } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { LayoutDashboard, Briefcase, Menu, Compass, Wallet, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { WorkspaceActions } from "@/features/home/workspaceActions";

type Slot = { to: string; icon: LucideIcon; short: string; label: string; wallet?: boolean };
const home = { to: "/dashboard", icon: LayoutDashboard, short: "Inicio", label: "Inicio" };
const investorSlots: Slot[] = [
  home,
  { to: "/proyectos", icon: Compass, short: "Explorar", label: "Explorar" },
  { to: "/dashboard/investments", icon: Briefcase, short: "Portafolio", label: "Portafolio" },
  { to: "/dashboard/investments", icon: Wallet, short: "Wallet", label: "Wallet", wallet: true },
];

const itemClass =
  "relative min-w-0 min-h-11 flex-1 flex flex-col gap-0.5 items-center justify-center text-[11px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-brand";

export function MobileBottomNav({
  onMoreClick,
  catastroAlerts = 0,
  variant = "default",
}: {
  onMoreClick: () => void;
  catastroAlerts?: number;
  variant?: "default" | "investor";
}) {
  const location = useLocation();
  const actions = useContext(WorkspaceActions);
  const investor = variant === "investor";
  const slots: Slot[] = investor ? investorSlots : [home, ...actions.slice(0, 3)];
  const path = location.pathname.replace(/\/$/, "");
  const wallet = (location.search as Record<string, unknown>).vista === "wallet";
  return (
    <nav
      aria-label={investor ? "Navegación del inversionista" : "Navegación principal"}
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur border-t border-hairline flex text-content-muted"
      style={{
        height: "calc(60px + env(safe-area-inset-bottom))",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      {slots.map(({ to, short, label, icon: Icon, wallet: walletTab }) => {
        const active =
          (path === to || (to !== home.to && path.startsWith(to + "/"))) &&
          (!investor || to !== "/dashboard/investments" || wallet === !!walletTab);
        const portfolio = investor && to === "/dashboard/investments" && !walletTab;
        return (
          <Link
            key={short}
            to={to}
            search={walletTab ? { vista: "wallet" } : undefined}
            activeOptions={{
              exact: to === home.to || portfolio,
              includeSearch: (portfolio && wallet) || !!walletTab,
            }}
            aria-label={short === label ? label : short + " · " + label}
            className={cn(itemClass, active && "text-im-cobalt-deep font-semibold")}
          >
            {active && <span className="absolute top-0 w-7 h-0.5 rounded-full bg-accent-brand" />}
            <Icon aria-hidden="true" className="size-5" />
            {short}
          </Link>
        );
      })}
      {!investor && (
        <button type="button" className={itemClass} onClick={onMoreClick} aria-haspopup="dialog">
          <Menu className="size-5" aria-hidden="true" />
          Más
          {catastroAlerts > 0 && (
            <span className="absolute top-1 left-1/2 ml-1.5 rounded-full bg-im-cobalt-deep text-accent-brand-contrast px-1 text-[10px]">
              <span className="sr-only">Alertas de catastro: </span>
              {catastroAlerts > 9 ? "9+" : catastroAlerts}
            </span>
          )}
        </button>
      )}
    </nav>
  );
}
