import { temas, sistemas, mensajeField, pilotoField, soporteField } from "@/lib/vfAdminModel";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { submitContactMessage } from "@/lib/contactMessages.functions";
import { ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { BrandButton } from "@/components/brand";

type Role = "owner" | "investor" | "qp" | "other";

const ROLES: { v: Role; label: string }[] = [
  { v: "owner", label: "Dueño de proyecto" },
  { v: "investor", label: "Inversionista / Fondo" },
  { v: "qp", label: "QP / Consultor" },
  { v: "other", label: "Otro" },
];

export function ContactForm({
  source = "landing",
  compact = false,
  defaultRole = "owner",
  defaultMessage = "",
}: {
  source?: string;
  compact?: boolean;
  defaultRole?: Role;
  defaultMessage?: string;
}) {
  const field = source === pilotoField;
  const catastro = source === "veta-catastro-piloto";
  const [otroMensaje, guardarBorrador] = useState("");
  const [soporte, cambiar] = useState(false);
  const [tema, setTema] = useState<string>(temas[0]);
  const [sistema, setSistema] = useState<string>("Sin identificar");
  const [version, setVersion] = useState("");
  const submit = useServerFn(submitContactMessage);
  const [form, setForm] = useState({
    name: "",
    email: "",
    organization: "",
    role: defaultRole as Role,
    message: defaultMessage,
  });
  const mut = useMutation({
    mutationFn: () =>
      submit({
        data:
          soporte && field
            ? {
                ...form,
                source: soporteField,
                role: "other",
                message: mensajeField(tema, sistema, version, form.message),
              }
            : { ...form, source },
      }),
  });

  if (mut.isSuccess) {
    return (
      <div className="rounded-xl border border-hairline bg-white p-6 flex items-start gap-3">
        <CheckCircle2 className="w-6 h-6 text-emerald-500 shrink-0" />
        <div>
          <div className="font-display text-lg text-content">Mensaje recibido</div>
          <p className="text-sm text-content-subtle mt-1">
            {field || catastro
              ? "El equipo de GeoCapitals revisará tu mensaje."
              : "Nuestro equipo te responde en menos de 24 horas hábiles."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        mut.mutate();
      }}
      className="rounded-xl border border-hairline bg-white p-5 md:p-6 space-y-4"
    >
      {field && (
        <Field label="Motivo de contacto">
          <select
            aria-label="Motivo de contacto"
            className="brand-input"
            disabled={mut.isPending}
            value={soporte ? "soporte" : "piloto"}
            onChange={(e) => {
              const activo = e.target.value === "soporte";
              guardarBorrador(form.message);
              cambiar(activo);
              setForm({
                ...form,
                message: otroMensaje,
              });
            }}
          >
            <option value="piloto">Solicitar acceso al piloto</option>
            <option value="soporte">Reportar un problema</option>
          </select>
        </Field>
      )}
      <div className={compact ? "grid sm:grid-cols-2 gap-3" : "grid sm:grid-cols-2 gap-4"}>
        <Field label="Nombre">
          <input
            required
            minLength={2}
            maxLength={200}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="brand-input"
            placeholder="Tu nombre"
          />
        </Field>
        <Field label="Email">
          <input
            required
            type="email"
            maxLength={320}
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="brand-input"
            placeholder="tu@empresa.com"
          />
        </Field>
        <Field label="Organización">
          <input
            maxLength={200}
            value={form.organization}
            onChange={(e) => setForm({ ...form, organization: e.target.value })}
            className="brand-input"
            placeholder="(opcional)"
          />
        </Field>
        {!soporte && (
          <Field label="Perfil">
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value as Role })}
              className="brand-input"
            >
              {ROLES.map((r) => (
                <option key={r.v} value={r.v}>
                  {r.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        {soporte && (
          <>
            <Field label="Problema">
              <select
                className="brand-input"
                value={tema}
                onChange={(e) => setTema(e.target.value)}
              >
                {temas.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="Sistema">
              <select
                className="brand-input"
                value={sistema}
                onChange={(e) => setSistema(e.target.value)}
              >
                {sistemas.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="Versión de la app">
              <input
                className="brand-input"
                maxLength={32}
                value={version}
                placeholder="Opcional"
                onChange={(e) => setVersion(e.target.value.replace(/·/g, ""))}
              />
            </Field>
          </>
        )}
      </div>
      {soporte && (
        <p className="text-sm text-content-subtle">
          Describe qué pasó y cuándo. Omite contraseñas, coordenadas y datos de producción. El
          equipo de GeoCapitals recibirá tu reporte y correo.
        </p>
      )}
      <Field label="Mensaje">
        <textarea
          aria-label="Mensaje"
          required
          minLength={5}
          maxLength={soporte ? 3850 : 4000}
          rows={compact ? 3 : 5}
          value={form.message}
          onChange={(e) => setForm({ ...form, message: e.target.value })}
          className="brand-input resize-y"
          placeholder={
            soporte
              ? "¿Qué estabas haciendo cuando ocurrió?"
              : "Cuéntanos sobre tu proyecto o necesidad."
          }
        />
      </Field>

      {mut.isError && (
        <div className="text-sm text-red-600">
          {(mut.error as Error)?.message ?? "Error al enviar."}
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] font-mono text-content-subtle">
          {catastro || field
            ? "Usaremos tus datos para responder esta consulta."
            : "Tus datos se procesan bajo NDA implícito."}
        </p>
        <BrandButton type="submit" size="sm" disabled={mut.isPending}>
          {mut.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <ArrowRight className="w-4 h-4" />
          )}
          Enviar mensaje
        </BrandButton>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[11px] font-mono uppercase tracking-wider text-content-subtle block mb-1.5">
        {label}
      </span>
      {children}
    </label>
  );
}
