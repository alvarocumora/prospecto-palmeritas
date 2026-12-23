import { avisosField, type EstadoField } from "@/lib/diagnosticoVeta";

export function EstadoDispositivos({ datos }: { datos: EstadoField | null }) {
  const ahora = Date.now();
  return (
    <section className="space-y-2 border-t border-border pt-4">
      <h4 className="font-semibold">Diagnóstico de dispositivos</h4>
      {!datos ? (
        <p className="text-sm text-muted-foreground">
          Diagnóstico no disponible. Verifica la conexión y si Veta habilitó el servicio para este
          proyecto.
        </p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Último reporte voluntario de cada instalación, hasta 200. La ausencia de reportes puede
            indicar que la app está cerrada o que se desactivó el envío. La versión se compara solo
            si existe un mínimo configurado.
          </p>
          {!datos.reportes.length && <p>Sin reportes compartidos.</p>}
          <ul className="divide-y divide-border max-h-80 overflow-y-auto">
            {datos.reportes.map((r) => {
              const avisos = avisosField(r, datos.minimas, ahora);
              return (
                <li key={r.dispositivo} className="py-3 text-sm space-y-1">
                  <strong>
                    {r.plataforma === "ios" ? "iOS" : "Android"} · {r.version ?? "Sin versión"} ·
                    Equipo {r.dispositivo.slice(0, 8)}
                  </strong>
                  <p>Recibido · {new Date(r.recibido).toLocaleString("es-CL")}</p>
                  <p>
                    Última sincronización ·{" "}
                    {r.ultima_sync
                      ? new Date(r.ultima_sync).toLocaleString("es-CL")
                      : "Sin registro"}
                  </p>
                  <p className={avisos.length ? "text-gold" : "text-muted-foreground"}>
                    {avisos.join(" / ") || "Sin avisos en el reporte"}
                  </p>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
