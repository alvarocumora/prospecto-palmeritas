import { createFileRoute, Link } from "@tanstack/react-router";
import { MarketingPage } from "@/features/marketing/MarketingShell";

export const Route = createFileRoute("/legal/privacidad")({
  head: () => ({
    meta: [
      { title: "Política de privacidad — Geocapitals" },
      {
        name: "description",
        content:
          "Política de tratamiento de datos personales conforme a la Ley 21.719 (Chile) y GDPR. Derechos ARCO+P, retención, subprocesadores y contacto del DPO.",
      },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <MarketingPage
      eyebrow="Legal · Ley 21.719 Chile"
      title="Política de privacidad"
      intro="Versión vigente: 2026-11-01. Responsable: Geocapitals SpA. Contacto DPO: privacy@geocapitals.com."
    >
      <article className="prose prose-sm max-w-3xl text-content-subtle space-y-4">
        <h2 className="text-content">1. Responsable y DPO</h2>
        <p>
          Geocapitals SpA (Santiago, Chile) es responsable del tratamiento. El Delegado de
          Protección de Datos puede ser contactado en{" "}
          <a className="text-accent-brand" href="mailto:privacy@geocapitals.com">
            privacy@geocapitals.com
          </a>
          .
        </p>

        <h2 className="text-content">2. Datos que tratamos</h2>
        <p>
          Identificación (nombre, RUT/ID fiscal, email, teléfono), organización, país, ticket
          objetivo, commodities de interés, estándares aceptados (NI 43-101, JORC), documentos
          técnicos y comerciales, IP y user-agent (hasheados en formularios públicos), bitácora de
          consentimientos y auditoría operativa.
        </p>

        <h2 className="text-content">3. Base legal y finalidad</h2>
        <ul>
          <li>
            <strong>Ejecución de contrato</strong>: onboarding, matching, firma electrónica,
            trazabilidad de operaciones.
          </li>
          <li>
            <strong>Obligación legal</strong>: KYC/AML, tributaria, prevención de fraude.
          </li>
          <li>
            <strong>Interés legítimo</strong>: seguridad, prevención de abuso, mejora del servicio.
          </li>
          <li>
            <strong>Consentimiento</strong>: comunicaciones comerciales, inclusión en dataroom
            compartido con terceros bajo NDA.
          </li>
        </ul>

        <h2 className="text-content">4. Retención</h2>
        <ul>
          <li>
            Cuenta y operaciones: mientras exista relación + 5 años (obligaciones tributarias).
          </li>
          <li>Consentimientos: 5 años tras revocación (prueba de licitud).</li>
          <li>Bitácora de correos y hits de formularios: 180 días.</li>
          <li>Bitácora de auditoría: 365 días.</li>
        </ul>

        <h2 className="text-content">5. Compartición</h2>
        <p>
          Datos del inversionista se comparten con titulares mineros sólo tras NDA firmado y
          consentimiento explícito. Nunca vendemos datos personales.
        </p>

        <h2 className="text-content">6. Subprocesadores</h2>
        <ul>
          <li>Supabase (base de datos, autenticación y almacenamiento — UE/US).</li>
          <li>Cloudflare (edge, DNS, protección — Global).</li>
          <li>Resend (correo transaccional — US).</li>
          <li>Lovable AI Gateway (extracción documental — US).</li>
        </ul>

        <h2 className="text-content">7. Derechos ARCO+P (Ley 21.719)</h2>
        <p>
          Puedes ejercer tus derechos de Acceso, Rectificación, Cancelación, Oposición y
          Portabilidad. Respondemos dentro de 30 días hábiles.
        </p>
        <ul>
          <li>
            Usuarios autenticados:{" "}
            <Link to="/panel/privacidad" className="text-accent-brand">
              panel de privacidad
            </Link>{" "}
            (exporta tu JSON y crea solicitudes).
          </li>
          <li>
            No autenticados:{" "}
            <a className="text-accent-brand" href="mailto:privacy@geocapitals.com">
              privacy@geocapitals.com
            </a>
            .
          </li>
          <li>
            Reclamos ante la Agencia de Protección de Datos Personales (Chile) una vez esté
            operativa.
          </li>
        </ul>

        <h2 className="text-content">8. Seguridad</h2>
        <p>
          Cifrado en tránsito (TLS 1.2+) y en reposo, RLS por fila en PostgreSQL, roles mínimos,
          bitácora inmutable de firmas electrónicas y hashes SHA-256 en documentos verificables.
        </p>

        <h2 className="text-content">9. Cambios</h2>
        <p>Publicamos versiones fechadas. La versión activa se registra en cada consentimiento.</p>

        <section
          id="veta-field"
          className="scroll-mt-24 border-t pt-8 space-y-4"
          aria-labelledby="veta-field-title"
        >
          <h2 id="veta-field-title" className="text-content">
            Veta Field · Aviso de privacidad de la aplicación móvil
          </h2>
          <p>
            Publicado el 22 de diciembre de 2026. Esta sección describe Veta Field 1.0, la
            aplicación móvil de operación minera, y complementa la política general de Geocapitals.
            En caso de diferencia sobre el uso de datos en Veta Field, prevalece esta sección
            específica.
          </p>
          <h3 className="text-content">Datos y finalidad</h3>
          <p>
            La bitácora funciona sin cuenta y guarda el trabajo en el dispositivo. Si eliges iniciar
            sesión y vincular un proyecto, el servicio de autenticación procesa el correo
            electrónico y la contraseña y asigna un identificador de cuenta. Para sincronizar la
            bitácora con el equipo, el servicio recibe los registros que introduces: turnos,
            producción, hallazgos, acciones, inventario, nombres de responsables, coordenadas
            adjuntas y demás datos operativos. Las fotos de hallazgos se transmiten cuando eliges
            compartirlas con el proyecto. Estos datos se utilizan para autenticación, operación,
            sincronización y trazabilidad, no para publicidad.
          </p>
          <h3 className="text-content">Permisos, mapas y terceros</h3>
          <p>
            La ubicación se solicita en primer plano para las funciones de terreno que activas;
            puedes denegar o revocar el permiso en los ajustes del teléfono. La cámara se utiliza
            para escanear códigos QR y el selector de fotos permite adjuntar imágenes. La aplicación
            utiliza notificaciones locales. El mapa satelital consulta Esri, que recibe la zona
            consultada y la dirección IP necesaria para servir las imágenes. Las cotizaciones de
            referencia consultan mindicador.cl y gold-api.com; estos servicios reciben la consulta y
            la dirección IP, sin que la app les envíe tu cuenta. Al abrir un enlace externo de
            Google Maps, se pueden incluir coordenadas y ese servicio aplica sus propias
            condiciones. La infraestructura de Veta aloja las cuentas y registros sincronizados. El
            proyecto está diseñado para restringir el acceso a los miembros autorizados.
          </p>
          <h3 className="text-content">Control y eliminación</h3>
          <p>
            Puedes cerrar sesión desde Cuenta y administrar los permisos del teléfono. La opción de
            eliminar cuenta está disponible en Cuenta; elimina tu cuenta de Veta y los proyectos que
            creaste, junto con sus bitácoras. Los registros compartidos con un proyecto ajeno pueden
            estar sujetos a los requisitos operativos y de conservación de ese proyecto. Solicita
            acceso, corrección, eliminación o información sobre la conservación de tus datos
            escribiendo a{" "}
            <a className="text-accent-brand" href="mailto:info@geocapitals.com">
              info@geocapitals.com
            </a>
            . La desinstalación no es una solicitud de eliminación de datos sincronizados.
          </p>
          <div lang="en" className="space-y-4 border-t pt-6">
            <h2 className="text-content">Veta Field · Mobile app privacy notice</h2>
            <p>
              22 December 2026. This notice applies to Veta Field 1.0, the mining operations mobile
              app operated by Geocapitals, and supplements the general Geocapitals privacy policy
              above. This app-specific notice controls where the descriptions differ.
            </p>
            <h3 className="text-content">Information and purpose</h3>
            <p>
              The field log can work without an account and stores work on the device. When you sign
              in and connect a project, the authentication service processes your email and password
              and assigns an account identifier. To synchronize the log with your project team, the
              service receives records you enter, such as shifts, production, findings, actions,
              inventory, responsible persons' names, attached coordinates and operational details.
              Finding photos are transmitted when you choose to share them with the project. The
              information is used for authentication, operations, synchronization and traceability,
              not advertising.
            </p>
            <h3 className="text-content">Permissions, mapping and third parties</h3>
            <p>
              Location is requested in the foreground for field functions you activate; device
              settings let you deny or revoke permission. The camera scans QR codes, and the photo
              picker lets you attach images. Notifications are local. Esri supplies satellite maps
              and receives the queried area and network IP address to deliver imagery. Reference
              prices are requested from mindicador.cl and gold-api.com; those services receive the
              request and IP address, but the app does not send them your account. External Google
              Maps links can include coordinates and are subject to that service's own terms. Veta
              infrastructure hosts accounts and synchronized records. Project access is designed to
              be limited to authorized members.
            </p>
            <h3 className="text-content">Your controls and deletion</h3>
            <p>
              You can sign out in Account and manage device permissions in settings. Account also
              offers account deletion, which deletes your Veta account and projects you created
              together with their logs. Records shared with another person's project may be subject
              to that project's operational and retention requirements. Contact{" "}
              <a className="text-accent-brand" href="mailto:info@geocapitals.com">
                info@geocapitals.com
              </a>{" "}
              for access, correction, deletion, or information about retention. Uninstalling the app
              does not itself request deletion of synchronized records.
            </p>
          </div>
        </section>

        <p className="text-xs">
          <Link to="/legal/terminos" className="text-accent-brand">
            Términos de servicio
          </Link>
        </p>
      </article>
    </MarketingPage>
  );
}
