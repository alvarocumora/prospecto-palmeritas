import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useRef, type ReactNode } from "react";
import { LogOut, X } from "lucide-react";
import { Logo } from "@/components/Logo";
import { cn } from "@/lib/utils";
import type { RailItem } from "./CommandRail";

export function MobileDrawer({
  moduleSwitcher,
  open,
  onClose,
  items,
  userName,
  roleLabel,
  onSignOut,
}: {
  moduleSwitcher: ReactNode;
  open: boolean;
  onClose: () => void;
  items: RailItem[];
  userName: string;
  roleLabel?: string | null;
  onSignOut: () => void;
}) {
  const groups = items.reduce<Record<string, RailItem[]>>((acc, it) => {
    const g = it.group ?? "—";
    (acc[g] ??= []).push(it);
    return acc;
  }, {});
  const location = useLocation();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    dialog.showModal();
    const desktop = window.matchMedia("(min-width: 768px)");
    const closeOnDesktop = () => {
      if (desktop.matches) dialog.close();
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => {
      desktop.removeEventListener("change", closeOnDesktop);
      dialog.close();
    };
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label="Menú principal"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 m-0 max-h-none max-w-none h-dvh w-full bg-transparent p-0 text-content backdrop:bg-black/40"
    >
      <aside className="relative w-72 max-w-[85%] h-full bg-bg-panel border-r border-border flex flex-col animate-fade-up">
        <div className="h-12 flex items-center justify-between px-3 border-b border-border">
          <Logo size={14} textClassName="text-[11px]" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar menú"
            className="size-11 grid place-items-center text-content-muted hover:text-foreground"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <nav aria-label="Secciones" className="flex-1 overflow-y-auto py-2">
          {moduleSwitcher}
          {Object.entries(groups).map(([group, list]) => (
            <div key={group} className="mb-2">
              {group !== "—" && (
                <div className="px-3 pt-1 pb-1 text-[10px] font-mono uppercase tracking-[0.12em] text-content-muted">
                  {group}
                </div>
              )}
              {list.map((it) => {
                const active = it.exact
                  ? location.pathname === it.to
                  : location.pathname === it.to || location.pathname.startsWith(it.to + "/");
                return (
                  <Link
                    key={it.to}
                    to={it.to}
                    onClick={onClose}
                    activeOptions={{ exact: it.exact, includeSearch: false }}
                    className={cn(
                      "flex items-center gap-2.5 min-h-11 mx-1 px-3 rounded-[2px] font-mono text-[12px] transition-colors",
                      active
                        ? "bg-accent-brand-subtle/25 text-content font-semibold border-l-2 border-im-cobalt-deep"
                        : "text-content-muted hover:bg-bg-elevated",
                    )}
                  >
                    {it.icon}
                    <span className="flex-1 truncate">{it.label}</span>
                    {it.badge && it.badge > 0 ? (
                      <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-[2px] bg-signal-amber/20 text-signal-amber text-[9px] font-bold tabular-nums border border-signal-amber/40">
                        {it.badge > 99 ? "99+" : it.badge}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="border-t border-border p-3 flex items-center gap-2">
          <div className="w-7 h-7 rounded-[2px] bg-accent-brand-subtle/25 text-content font-semibold inline-flex items-center justify-center text-[11px] font-mono font-bold border border-im-cobalt-deep/30">
            {(userName || "?")[0].toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-mono truncate">{userName}</div>
            {roleLabel && (
              <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-content-muted">
                Rol: {roleLabel}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onSignOut}
            aria-label="Cerrar sesión"
            className="size-11 grid place-items-center text-content-muted hover:text-signal-red"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>
    </dialog>
  );
}
