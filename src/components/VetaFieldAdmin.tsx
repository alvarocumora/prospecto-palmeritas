import { ProyectosVeta } from "./ProyectosVeta";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw, Smartphone } from "lucide-react";
import { listContactMessages, type ContactMessageRow } from "@/lib/adminInbox.functions";
import { detalleField, pilotoField, soporteField } from "@/lib/vfAdminModel";
import { useAuth } from "@/hooks/useAuth";

export function VetaFieldAdmin() {
  const { user } = useAuth();
  const leer = useServerFn(listContactMessages);
  const consulta = useQuery({
    queryKey: ["veta-field-admin", user?.id],
    enabled: !!user,
    queryFn: () => leer({ data: { status: "all", field: true } }),
    retry: false,
    gcTime: 0,
  });
  return (
    <section className="space-y-5">
      {user && consulta.isSuccess && <ProyectosVeta key={user.id} />}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl">Veta Field · Atención del piloto</h2>
          <p className="text-sm text-muted-foreground">
            Últimos 200 mensajes de /faena. Los datos de la app los declara cada contacto.
          </p>
        </div>
        <button
          type="button"
          className="inline-flex items-center gap-2 text-sm rounded-lg border border-border px-3 py-2"
          disabled={consulta.isFetching}
          onClick={() => void consulta.refetch()}
        >
          <RefreshCw size={15} />
          Actualizar
        </button>
      </header>
      {consulta.isError ? (
        <p role="alert">No se pudo consultar la bandeja. Revisa tus permisos y la conexión.</p>
      ) : !consulta.data ? (
        <p role="status">Consultando solicitudes…</p>
      ) : (
        <BandejaField filas={consulta.data} />
      )}
    </section>
  );
}

export function BandejaField({ filas }: { filas: ContactMessageRow[] }) {
  const [buscar, setBuscar] = useState("");
  const [estado, setEstado] = useState("todos");
  const [tipo, setTipo] = useState("todos");
  const casos = filas
    .filter((f) => [soporteField, pilotoField].includes(f.source))
    .map((f) => ({ ...f, ...detalleField(f.source, f.message) }));
  const visibles = casos.filter(
    (f) =>
      (tipo === "todos" || tipo === f.tipo) &&
      (estado === "todos" || estado === f.status) &&
      [f.name, f.email, f.organization, f.sistema, f.version, f.tema]
        .join(" ")
        .toLowerCase()
        .includes(buscar.toLowerCase().trim()),
  );
  const abiertos = casos.filter((f) => f.status === "new");
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Contactos únicos", new Set(casos.map((f) => f.email.trim().toLowerCase())).size],
          ["Pilotos pendientes", abiertos.filter((f) => f.tipo === "Piloto").length],
          ["Incidencias nuevas", abiertos.filter((f) => f.tipo === "Soporte").length],
          ["Mensajes atendidos", casos.filter((f) => f.status === "handled").length],
        ].map(([titulo, n]) => (
          <div key={titulo} className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">{titulo}</p>
            <strong className="block mt-2 font-mono tabular-nums text-2xl">{n}</strong>
          </div>
        ))}
      </div>
      <div className="flex gap-3 rounded-lg bg-muted/40 p-4 text-sm">
        <Smartphone className="shrink-0 text-gold" size={18} />
        <div>
          <strong>Estado de dispositivos · Sin telemetría</strong>
          <p className="mt-1 text-muted-foreground">
            La web no recibe actividad en vivo, última sincronización ni errores automáticos. Para
            investigar, pide al usuario revisar Cuenta → Diagnóstico de terreno si su versión lo
            incluye.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          className="min-w-0 flex-auto border border-border rounded-lg bg-background p-2 text-sm"
          aria-label="Buscar en Veta Field"
          placeholder="Contacto, empresa, problema o versión"
          value={buscar}
          onChange={(e) => setBuscar(e.target.value)}
        />
        <select
          className="rounded-lg border border-border bg-background p-2 text-sm"
          aria-label="Tipo de mensaje"
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
        >
          <option value="todos">Todos los tipos</option>
          <option>Piloto</option>
          <option>Soporte</option>
        </select>
        <select
          className="rounded-lg border border-border bg-background p-2 text-sm"
          aria-label="Estado del mensaje"
          value={estado}
          onChange={(e) => setEstado(e.target.value)}
        >
          <option value="todos">Todos los estados</option>
          <option value="new">Nuevos</option>
          <option value="handled">Atendidos</option>
        </select>
      </div>
      <div className="divide-y divide-border rounded-xl border border-border">
        {!visibles.length && (
          <p className="p-6 text-muted-foreground">
            {casos.length
              ? "Sin resultados para estos filtros."
              : "Aún no llegaron solicitudes de Veta Field."}
          </p>
        )}
        {visibles.map((f) => (
          <details key={f.id} className="p-4 text-sm">
            <summary className="cursor-pointer">
              <span className={f.status === "new" ? "text-gold" : "text-muted-foreground"}>
                {f.status === "new" ? "Nuevo" : "Atendido"}
              </span>{" "}
              · <strong>{f.tema}</strong> · {f.name} {f.organization && " · " + f.organization}
              <span className="block mt-1 text-xs text-muted-foreground">
                {[new Date(f.created_at).toLocaleString("es-CL"), f.sistema, f.version]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </summary>
            <p className="mt-3 break-words text-muted-foreground">{f.email}</p>
            <p className="mt-2 break-words whitespace-pre-wrap">{f.mensaje}</p>
          </details>
        ))}
      </div>
    </>
  );
}
