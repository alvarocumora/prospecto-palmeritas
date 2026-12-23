import { EstadoDispositivos } from "./EstadoDispositivos";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AccesoVeta,
  conectarField,
  rolesField,
  type SesionField,
  type ProyectoField,
  type DetalleProyecto,
} from "@/lib/vetaField";

const control = "rounded-lg border border-border bg-background px-3 py-2 text-sm min-w-0";
const boton = "rounded-lg bg-gold text-black px-4 py-2 font-semibold text-sm disabled:opacity-50";
const recursos = [
  ["usuarios", "Personas"],
  ["faenas", "Faenas activas"],
  ["equipos", "Equipos"],
  ["despachos", "Despachos del mes"],
  ["fotos_mib", "Fotos (MiB)"],
] as const;
export function ResumenVeta({ detalle }: { detalle: DetalleProyecto }) {
  const { personas, consumo } = detalle;
  return (
    <div className="space-y-4">
      {consumo?.activo ? (
        <>
          <p className="font-semibold">
            Plan {consumo.plan} · {consumo.estado.replaceAll("_", " ")}
          </p>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
            {recursos.map(([clave, label]) => {
              const uso =
                clave === "fotos_mib" ? consumo.uso.fotos_bytes / 1048576 : consumo.uso[clave];
              const max = consumo.limites[clave];
              const aviso = max !== null && uso >= max * 0.8;
              return (
                <div key={clave} className="rounded-lg bg-muted/50 p-3">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="mt-2 font-mono tabular-nums">
                    {uso.toLocaleString("es-CL", { maximumFractionDigits: 2 })} /{" "}
                    {max ?? "Sin tope"}
                  </p>
                  {aviso && (
                    <span className="text-xs text-gold">
                      {uso >= max ? "Límite alcanzado" : "Cerca del límite"}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            Reinicio de despachos ·{" "}
            {new Date(consumo.reinicio).toLocaleDateString("es-CL", { timeZone: "UTC" })} UTC. Fotos
            del proyecto con límite informativo.
          </p>
        </>
      ) : (
        <p>{consumo ? "Proyecto sin cuotas activas" : "No se pudo consultar el plan."}</p>
      )}
      <h4 className="font-semibold">Miembros del proyecto · {personas.length}</h4>
      <ul className="divide-y divide-border max-h-72 overflow-y-auto">
        {personas.map((p) => (
          <li key={p.user_id} className="flex justify-between gap-3 py-2 text-sm">
            <span className="break-all">{p.correo || "Correo no disponible"}</span>
            <span>{rolesField[p.rol]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ProyectosVeta() {
  const sesion = useRef<SesionField | null>(null);
  const peticion = useRef<AbortController | null>(null);
  const [lista, setLista] = useState<ProyectoField[] | null>(null);
  const [id, elegir] = useState("");
  const [detalle, setDetalle] = useState<DetalleProyecto>();
  const [aviso, informar] = useState("");
  const [ocupado, cargar] = useState(false);
  const [caduca, limite] = useState(0);
  const limpiar = useCallback(() => {
    peticion.current?.abort();
    sesion.current?.cerrar();
    sesion.current = null;
  }, []);
  const salir = useCallback(
    (mensaje = "") => {
      limpiar();
      limite(0);
      setLista(null);
      elegir("");
      setDetalle(undefined);
      cargar(false);
      informar(mensaje);
    },
    [limpiar],
  );
  useEffect(() => limpiar, [limpiar]);
  useEffect(() => {
    if (!caduca) return;
    const revisar = () => {
      if (Date.now() >= caduca) salir("La sesión de consulta venció. Conecta Veta de nuevo.");
    };
    const timer = setTimeout(revisar, Math.max(0, caduca - Date.now()) + 10);
    document.addEventListener("visibilitychange", revisar);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", revisar);
    };
  }, [caduca, salir]);
  async function consultar(proyecto: string, form?: HTMLFormElement) {
    peticion.current?.abort();
    const controller = new AbortController();
    peticion.current = controller;
    const signal = controller.signal;
    cargar(true);
    informar("");
    setDetalle(undefined);
    elegir(proyecto);
    try {
      if (form) {
        const datos = new FormData(form);
        form.reset();
        const nueva = await conectarField(
          String(datos.get("correo")),
          String(datos.get("clave")),
          signal,
        );
        if (signal.aborted) {
          nueva.cerrar();
          return;
        }
        sesion.current = nueva;
        limite(nueva.caduca);
      }
      const actual = sesion.current;
      if (!actual) throw new AccesoVeta();
      if (proyecto) {
        const info = await actual.consultar(proyecto, signal);
        if (!signal.aborted) setDetalle(info);
      } else {
        const filas = await actual.listar(signal);
        if (!signal.aborted) setLista(filas);
      }
    } catch (e) {
      if (signal.aborted) return;
      if (e instanceof AccesoVeta || !sesion.current)
        salir("No se pudo verificar el acceso a Veta. Revisa sesión, permisos y conexión.");
      else if (form) salir("No se pudieron obtener los proyectos de Veta.");
      else informar("Consulta no disponible. Reintenta con conexión.");
    } finally {
      if (!signal.aborted) cargar(false);
    }
  }
  return (
    <section className="space-y-4 p-4 md:p-6 rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-xl">Proyectos y consumo de Veta</h3>
        {lista && (
          <button className={control} onClick={() => salir()}>
            Desconectar Veta
          </button>
        )}
      </div>
      {!lista ? (
        <>
          <p className="text-sm text-muted-foreground">
            Usa tu cuenta de Veta para consultar tus proyectos. Las credenciales se envían
            directamente a Veta. La sesión de consulta dura hasta 15 minutos y se cierra al salir de
            esta pestaña del panel.
          </p>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void consultar("", e.currentTarget);
            }}
          >
            <input
              className={control + " flex-auto"}
              type="email"
              required
              name="correo"
              aria-label="Correo de Veta"
              placeholder="Correo de Veta"
              autoComplete="off"
              disabled={ocupado}
            />
            <input
              className={control + " flex-auto"}
              type="password"
              name="clave"
              required
              aria-label="Clave de Veta"
              placeholder="Clave de Veta"
              autoComplete="off"
              disabled={ocupado}
            />
            <button className={boton} disabled={ocupado}>
              Conectar Veta
            </button>
          </form>
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <select
              value={id}
              className={control + " flex-auto"}
              aria-label="Proyecto de Veta"
              onChange={(e) => void consultar(e.target.value)}
            >
              <option value="">Elige un proyecto ({lista.length})</option>
              {lista.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre} · {p.pais.toUpperCase()} · {rolesField[p.rol]}
                </option>
              ))}
            </select>
            <button className={control} disabled={ocupado} onClick={() => void consultar(id)}>
              Actualizar consulta
            </button>
          </div>
          {!lista.length && <p>Esta cuenta no tiene proyectos visibles en Veta.</p>}
          {detalle && <ResumenVeta detalle={detalle} />}
          {detalle?.diagnostico !== undefined && <EstadoDispositivos datos={detalle.diagnostico} />}
        </>
      )}
      {ocupado && <p role="status">Consultando Veta…</p>}
      {aviso && <p role="alert">{aviso}</p>}
    </section>
  );
}
