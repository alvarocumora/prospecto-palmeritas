import { estadoField, type EstadoField } from "./diagnosticoVeta";
import { z } from "zod";
// Identificadores públicos compartidos con Veta Field. La autorización la da la sesión personal.
const VETA_URL = "https://c--6f0103b5-b7ba-4c7c-aae3-2b03113bcbe2-prod.lovable.cloud";
const VETA_CLAVE_PUBLICA = "sb_publishable_sr5F99Wz-akUCkultdxdlg_R2zPLlL_";

const rol = z.enum(["dueno", "editor", "lector"]);
const proyectos = z.array(
  z.object({
    rol,
    proyectos: z.object({ id: z.string().uuid(), nombre: z.string(), pais: z.string() }).nullable(),
  }),
);
const miembros = z.array(
  z.object({ user_id: z.string().uuid(), correo: z.string().nullable(), rol }),
);
const cantidad = z.number().int().nonnegative();
const recursos = { usuarios: cantidad, faenas: cantidad, equipos: cantidad, despachos: cantidad };
const plan = z.discriminatedUnion("activo", [
  z.object({ activo: z.literal(false) }),
  z.object({
    activo: z.literal(true),
    plan: z.string(),
    estado: z.string(),
    reinicio: z.string(),
    uso: z.object({ ...recursos, fotos_bytes: cantidad }),
    limites: z.object({
      usuarios: cantidad.nullable(),
      faenas: cantidad.nullable(),
      equipos: cantidad.nullable(),
      despachos: cantidad.nullable(),
      fotos_mib: cantidad.nullable(),
    }),
  }),
]);
export type ProyectoField = { id: string; nombre: string; pais: string; rol: z.infer<typeof rol> };
export type DetalleProyecto = {
  diagnostico?: EstadoField | null;
  personas: z.infer<typeof miembros>;
  consumo: z.infer<typeof plan> | null;
};
export const rolesField = { dueno: "Dueño", editor: "Editor", lector: "Lector" };
export class AccesoVeta extends Error {}

async function solicitar(ruta: string, signal: AbortSignal, token?: string, body?: unknown) {
  const timeout = new AbortController();
  const cancelar = () => timeout.abort();
  if (signal.aborted) throw new Error("Cancelada");
  signal.addEventListener("abort", cancelar, { once: true });
  const reloj = setTimeout(cancelar, 15000);
  try {
    const res = await fetch(VETA_URL + ruta, {
      method: body ? "POST" : "GET",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      redirect: "error",
      headers: {
        apikey: VETA_CLAVE_PUBLICA,
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: timeout.signal,
    });
    if (res.status === 401 || res.status === 403) throw new AccesoVeta();
    if (!res.ok) throw new Error("Consulta no disponible");
    return res.status === 204 ? null : await res.json();
  } finally {
    clearTimeout(reloj);
    signal.removeEventListener("abort", cancelar);
  }
}

export async function conectarField(email: string, password: string, signal: AbortSignal) {
  const { access_token, user, expires_in } = z
    .object({
      access_token: z.string().min(1),
      user: z.object({ id: z.string().uuid() }),
      expires_in: z.number().positive(),
    })
    .parse(
      await solicitar("/auth/v1/token?grant_type=password", signal, undefined, {
        email: email.trim(),
        password,
      }),
    );
  return sesionField(user.id, access_token, expires_in);
}

function sesionField(uid: string, token: string, segundos: number) {
  const caduca = Date.now() + Math.min(900, segundos) * 1000;
  const verificar = () => {
    if (!token || Date.now() >= caduca) throw new AccesoVeta();
  };
  return {
    caduca,
    cerrar() {
      const actual = token;
      token = "";
      if (actual)
        void solicitar(
          "/auth/v1/logout?scope=local",
          new AbortController().signal,
          actual,
          {},
        ).catch(() => {});
    },
    async listar(signal: AbortSignal) {
      verificar();
      const filas = proyectos.parse(
        await solicitar(
          "/rest/v1/proyecto_miembros?select=rol,proyectos(id,nombre,pais)&user_id=eq." +
            encodeURIComponent(uid),
          signal,
          token,
        ),
      );
      return filas
        .flatMap((f) => (f.proyectos ? [{ ...f.proyectos, rol: f.rol }] : []))
        .sort((a, b) => a.nombre.localeCompare(b.nombre));
    },
    async consultar(id: string, signal: AbortSignal): Promise<DetalleProyecto> {
      verificar();
      const body = { _proyecto: z.string().uuid().parse(id) };
      const [personas, consumo] = await Promise.all([
        solicitar("/rest/v1/rpc/miembros_de", signal, token, body).then((v) => miembros.parse(v)),
        solicitar("/rest/v1/rpc/plan_field", signal, token, body)
          .then((v) => plan.parse(v))
          .catch((e) => {
            if (e instanceof AccesoVeta || signal.aborted) throw e;
            return null;
          }),
      ]);
      verificar();
      if (!personas.some((p) => p.user_id === uid)) throw new AccesoVeta();
      if (personas.find((p) => p.user_id === uid)?.rol !== "dueno") return { personas, consumo };
      const diagnostico = await solicitar("/rest/v1/rpc/diagnosticos_field", signal, token, body)
        .then((v) => estadoField.parse(v))
        .catch((e) => {
          if (e instanceof AccesoVeta || signal.aborted) throw e;
          return null;
        });
      verificar();
      return { personas, consumo, diagnostico };
    },
  };
}
export type SesionField = Awaited<ReturnType<typeof conectarField>>;
