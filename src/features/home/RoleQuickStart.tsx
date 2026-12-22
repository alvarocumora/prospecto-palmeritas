import { useContext } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { BrandButton, Eyebrow } from "@/components/brand";
import { WorkspaceActions } from "./workspaceActions";

export function RoleQuickStart({ name }: { name: string }) {
  const [primary, ...others] = useContext(WorkspaceActions);
  return (
    <header className="rounded-xl border border-hairline bg-surface-elevated overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-5 bg-gradient-to-r from-accent-brand-subtle/30 to-transparent px-5 py-6 md:px-7 md:py-8">
        <div className="min-w-0">
          <Eyebrow className="text-im-cobalt-deep">Inicio</Eyebrow>
          <h1 className="font-serif mt-2 text-3xl md:text-4xl text-content break-words">
            Hola{name ? `, ${name}` : ""}.
          </h1>
          {primary && <p className="mt-2 text-sm text-content-muted">{primary.detail}</p>}
        </div>
        {primary && (
          <BrandButton asChild className="w-full sm:w-auto bg-im-cobalt-deep hover:bg-content">
            <Link to={primary.to}>
              {primary.label}
              <ArrowRight aria-hidden="true" />
            </Link>
          </BrandButton>
        )}
      </div>
      {others.length > 0 && (
        <nav
          aria-label="Accesos rápidos"
          className="flex flex-wrap gap-x-5 border-t border-hairline px-5 py-1 md:px-7"
        >
          {others.slice(0, 3).map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="inline-flex items-center gap-2 min-h-11 text-sm text-content hover:text-im-cobalt-deep focus-visible:outline-2 focus-visible:outline-accent-brand"
            >
              <Icon className="size-4 text-im-cobalt-deep" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
