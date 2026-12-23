import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, cleanup, waitFor } from "@testing-library/react";
import { ProyectosVeta } from "./ProyectosVeta";
import { conectarField, AccesoVeta } from "@/lib/vetaField";

const uid = "ee124629-ba71-40aa-a906-0d08d11b0796";
const id = "df3086ca-b6b5-47ab-945f-f48b68b29b0c";
const otro = "b1789319-3041-4b7a-abf1-e042a1c171a3";
const sesion = {
  access_token: "token-de-prueba",
  refresh_token: "descartar",
  expires_in: 3600,
  user: { id: uid },
};
const lista = [
  { rol: "dueno", proyectos: { id, nombre: "Norte", pais: "cl" } },
  { rol: "lector", proyectos: { id: otro, nombre: "Sur", pais: "cl" } },
];
const personas = [{ user_id: uid, correo: "demo@example.org", rol: "dueno" }];
const uso = { usuarios: 1, faenas: 1, equipos: 4, despachos: 5, fotos_bytes: 1572864 };
const plan = {
  activo: true,
  plan: "free",
  estado: "activo",
  reinicio: "2027-01-01T00:00:00Z",
  uso,
  limites: { usuarios: 1, faenas: 1, equipos: 5, despachos: 5, fotos_mib: 100 },
};
const respuesta = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
function red() {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(respuesta(sesion))
    .mockResolvedValueOnce(respuesta(lista));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
async function conectar() {
  render(<ProyectosVeta />);
  fireEvent.change(screen.getByLabelText("Correo de Veta"), {
    target: { value: "demo@example.org" },
  });
  fireEvent.change(screen.getByLabelText("Clave de Veta"), { target: { value: "ficticia" } });
  fireEvent.click(screen.getByText("Conectar Veta"));
  return screen.findByLabelText("Proyecto de Veta");
}
it("usa solo la sesión individual y borra los miembros al desconectar", async () => {
  const fetch = red()
    .mockResolvedValueOnce(respuesta(personas))
    .mockResolvedValueOnce(respuesta(plan))
    .mockResolvedValueOnce(respuesta({}, 404))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  const selector = await conectar();
  fireEvent.change(selector, { target: { value: id } });
  expect(await screen.findByText("demo@example.org")).toBeVisible();
  expect(screen.getByText("1,5 / 100")).toBeVisible();
  expect(screen.getByText(/Diagnóstico no disponible/)).toBeVisible();
  expect(screen.getByText("Cerca del límite")).toBeVisible();
  expect(fetch.mock.calls[0][1].headers.Authorization).toBeUndefined();
  expect(fetch.mock.calls[1][0]).toContain("user_id=eq." + uid);
  for (const [url, init] of fetch.mock.calls.slice(1)) {
    expect(new URL(url).hostname).toMatch(/\.lovable\.cloud$/);
    expect(init.headers.Authorization).toBe("Bearer token-de-prueba");
    expect(init.credentials).toBe("omit");
    expect(init.body || "").not.toContain("ficticia");
  }
  fireEvent.click(screen.getByText("Desconectar Veta"));
  expect(screen.queryByText("demo@example.org")).toBeNull();
  expect(fetch.mock.calls.at(-1)?.[0]).toContain("/logout?scope=local");
});
it("no deja que una respuesta anterior sustituya al nuevo proyecto", async () => {
  let soltar!: (r: Response) => void;
  red()
    .mockImplementationOnce(
      () =>
        new Promise<Response>((r) => {
          soltar = r;
        }),
    )
    .mockResolvedValueOnce(respuesta(plan))
    .mockResolvedValueOnce(
      respuesta([{ ...personas[0], correo: "sur@example.org", rol: "lector" }]),
    )
    .mockResolvedValueOnce(respuesta({}, 503));
  const selector = await conectar();
  fireEvent.change(selector, { target: { value: id } });
  fireEvent.change(selector, { target: { value: otro } });
  expect(await screen.findByText("sur@example.org")).toBeVisible();
  soltar(respuesta(personas));
  await waitFor(() => expect(screen.getByText("No se pudo consultar el plan.")).toBeVisible());
  expect(screen.queryByText("demo@example.org")).toBeNull();
});
it("al perder la membresía retira los datos", async () => {
  red().mockResolvedValueOnce(respuesta([])).mockResolvedValueOnce(respuesta(plan));
  fireEvent.change(await conectar(), { target: { value: id } });
  expect(await screen.findByRole("alert")).toHaveTextContent("verificar el acceso");
  expect(screen.queryByLabelText("Proyecto de Veta")).toBeNull();
  expect(screen.queryByText(/Plan free/)).toBeNull();
});
it("vence en 15 minutos aunque Veta devuelva una sesión más larga", async () => {
  vi.useFakeTimers();
  const fetch = red();
  const signal = new AbortController().signal;
  const ses = await conectarField("a@b.cl", "ficticia", signal);
  vi.advanceTimersByTime(900001);
  await expect(ses.listar(signal)).rejects.toBeInstanceOf(AccesoVeta);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("muestra la última señal recibida al dueño sin inferir desconexión actual", async () => {
  const fetch = red()
    .mockResolvedValueOnce(respuesta(personas))
    .mockResolvedValueOnce(respuesta(plan))
    .mockResolvedValueOnce(
      respuesta({
        minimas: { ios: "1.2", android: null },
        reportes: [
          {
            dispositivo: otro,
            recibido: new Date().toISOString(),
            plataforma: "ios",
            version: "1.0",
            ultima_sync: null,
            pendientes: 2,
            rechazados: 0,
            guardado: "listo",
            mapa: null,
            corte: false,
            fase: "quieto",
          },
        ],
      }),
    );
  fireEvent.change(await conectar(), { target: { value: id } });
  expect(await screen.findByText(/Actualizar a 1.2.*En cola · 2/)).toBeVisible();
  expect(fetch.mock.calls.at(-1)?.[0]).toContain("/rpc/diagnosticos_field");
});
it("un lector no solicita diagnósticos", async () => {
  const fetch = red()
    .mockResolvedValueOnce(respuesta([{ ...personas[0], rol: "lector" }]))
    .mockResolvedValueOnce(respuesta(plan));
  fireEvent.change(await conectar(), { target: { value: otro } });
  await screen.findByText("demo@example.org");
  expect(fetch.mock.calls.some(([url]) => url.includes("/diagnosticos_field"))).toBe(false);
  expect(screen.queryByText("Diagnóstico de dispositivos")).toBeNull();
});
