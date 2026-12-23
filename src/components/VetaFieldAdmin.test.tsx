import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BandejaField } from "./VetaFieldAdmin";
import { detalleField, soporteField, pilotoField } from "@/lib/vfAdminModel";
vi.mock("@/lib/adminInbox.functions", () => ({ listContactMessages: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: vi.fn() }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: vi.fn() }));
it("separa contactos de soporte y piloto, sin sumar consultas de otros productos", () => {
  const fila = {
    id: "1",
    source: soporteField,
    status: "new",
    email: "a@example.org",
    role: "other",
    name: "Ana",
    organization: null,
    created_at: "2026-12-22T12:00:00Z",
    message: "Veta Field · Mapa y GPS · iOS · 1.2\nPantalla oscura",
  };
  render(
    <BandejaField
      filas={[
        fila,
        { ...fila, id: "2", source: pilotoField, status: "handled" },
        { ...fila, id: "3", source: "landing", name: "Fuera" },
      ]}
    />,
  );
  expect(screen.queryByText(/Fuera/)).toBeNull();
  expect(screen.getByText("Contactos únicos").parentElement?.textContent).toContain("1");
  fireEvent.change(screen.getByLabelText("Buscar en Veta Field"), { target: { value: "iOS" } });
  expect(screen.queryByText("Solicitud de acceso")).toBeNull();
  fireEvent.click(screen.getByText("Mapa y GPS"));
  expect(screen.getByText("Pantalla oscura")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Estado del mensaje"), { target: { value: "handled" } });
  expect(screen.getByText(/Sin resultados/)).toBeVisible();
});
it("conserva mensajes no estructurados sin atribuir metadatos", () => {
  expect(detalleField(soporteField, "texto libre")).toMatchObject({
    mensaje: "texto libre",
    tema: "Sin clasificar",
    version: "",
  });
});
