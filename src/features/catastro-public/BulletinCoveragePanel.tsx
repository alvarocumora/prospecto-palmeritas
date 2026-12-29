import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { readCoverage } from "@/lib/cadastre/bulletinCoverage";

const n = new Intl.NumberFormat("es-CL");
const day = (iso: string) => iso.split("-").reverse().join("/");

export function BulletinCoveragePanel({ compact = false }: { compact?: boolean }) {
  const [commune, select] = useState("");
  const { data, isError, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["bom-national-coverage"],
    queryFn: ({ signal }) => readCoverage(signal),
    staleTime: 15 * 60000,
    refetchInterval: 30 * 60000,
    retry: 1,
  });
  const stale = data && (Date.now() - Date.parse(data.actualizado) > 7 * 86400000 || isError);
  const validCommune = commune && data && Object.hasOwn(data.por_comuna, commune);
  const heading = "Boletín de Chile · Disponibilidad sin confirmar";
  const body = (
    <div className="mt-2 space-y-2 text-xs leading-relaxed" aria-live="polite">
      {data ? (
        <>
          {stale && (
            <strong className="block">Copia anterior. Verifica las ediciones recientes.</strong>
          )}
          <p>
            <strong>
              {n.format(data.cotejadas)} de {n.format(data.inventariadas)} ediciones cotejadas
            </strong>{" "}
            al {day(data.corte_inventario)}. Faltan {n.format(data.faltantes)}. Otras{" "}
            {n.format(data.adicionales)} quedan fuera del inventario.
          </p>
          <p>
            Archivo al {day(data.actualizado)} · {n.format(data.pendientes)} de{" "}
            {n.format(data.avisos)} avisos pendientes de ubicación o revisión.
          </p>
          <label className="block">
            Avisos por revisar en la comuna
            <select
              className="mt-1 block min-h-10 w-full rounded-md border bg-background px-2 text-foreground"
              value={validCommune ? commune : ""}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">Elegir comuna con avisos pendientes</option>
              {Object.keys(data.por_comuna)
                .sort((a, b) => a.localeCompare(b, "es"))
                .map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
            </select>
          </label>
          {validCommune && (
            <p>
              <strong>
                {commune} · {n.format(data.por_comuna[commune])} avisos por revisar.
              </strong>{" "}
              Un aviso puede corresponder a varias comunas. La cifra no acredita un cruce.
            </p>
          )}
          <p>
            Hay además {n.format(data.sin_territorio)} avisos sin territorio definido que deben
            considerarse en cualquier comuna.
          </p>
        </>
      ) : (
        <p>
          {isLoading
            ? "Consultando la cobertura nacional…"
            : "No se pudo verificar la cobertura nacional del Boletín."}
        </p>
      )}
      <p>
        Falta el inventario anterior al 3 de julio de 2017. Una comuna ausente, un mapa vacío o una
        solicitud aún sin publicar impiden descartar derechos anteriores.
      </p>
      {(stale || isError) && (
        <button
          type="button"
          className="min-h-10 underline"
          disabled={isRefetching}
          onClick={() => void refetch()}
        >
          Actualizar cobertura
        </button>
      )}
    </div>
  );
  const style = "min-w-0 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-foreground";
  return compact ? (
    <details className={style}>
      <summary className="cursor-pointer text-xs font-semibold">{heading}</summary>
      {body}
    </details>
  ) : (
    <section className={style}>
      <h2 className="text-sm font-semibold">{heading}</h2>
      {body}
    </section>
  );
}
