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
            Aviso para Veta Field 1.1, actualizado el 27 de diciembre de 2026. Geocapitals SpA
            presta este servicio de operación minera. Este aviso complementa la política general y
            prevalece cuando se refiere a datos de Veta Field.
          </p>
          <h3 className="text-content">Qué queda en el teléfono</h3>
          <p>
            Puedes llevar una bitácora local sin crear una cuenta. La foto de portada y las capas
            GeoJSON del catastro y los caminos que importas o pegas se guardan en el dispositivo. No
            se sincronizan con el equipo. Puedes retirar cada capa desde Mapa → Capas.
          </p>
          <h3 className="text-content">Cuenta y proyectos compartidos</h3>
          <p>
            Veta Field usa su propio servicio en Supabase para autenticarte con correo y contraseña,
            asignarte un identificador de cuenta y almacenar los datos compartidos. Al vincular un
            proyecto, los miembros autorizados pueden ver, según su rol, registros como turnos,
            responsables, equipos, lecturas de medidores, producción, hallazgos, acciones,
            inventario, viajes, despachos y coordenadas adjuntas. Los cambios pendientes se
            sincronizan cuando vuelve la conexión. Las fotos de hallazgos se suben cuando eliges
            compartirlas con el proyecto. Usamos estos datos para operar y coordinar la faena,
            mantener la trazabilidad y resolver problemas técnicos. No los usamos para publicidad.
          </p>
          <h3 className="text-content">Ubicación y viajes</h3>
          <p>
            Con tu permiso, la app utiliza la ubicación en primer plano para situar anotaciones u
            ordenar cargas cercanas. En proyectos habilitados, el conductor puede activar la
            posición en vivo para cada viaje. Veta Field vincula la cuenta, el proyecto y el viaje
            con coordenadas precisas, hora, precisión y velocidad cuando están disponibles. El dueño
            y los editores del proyecto pueden consultar el recorrido del viaje en curso.
          </p>
          <p>
            Puedes dejar de compartir durante el viaje. La app pausa las mediciones en segundo plano
            y puede enviar puntos pendientes al recuperar la conexión. La sesión termina al informar
            la llegada o, como máximo, a las 12 horas. El plazo configurado para el recorrido es de
            30 días por defecto y puede variar entre 1 y 90 días. Los recorridos vencidos se limpian
            al iniciar otro seguimiento en el proyecto, por lo que el borrado puede ser posterior.
          </p>
          <h3 className="text-content">Diagnóstico opcional</h3>
          <p>
            En proyectos habilitados puedes activar o detener el envío en Cuenta → Diagnóstico de
            terreno. Con tu autorización, la app envía una muestra al iniciar y cada cinco minutos
            en primer plano. Incluye un código aleatorio de instalación por cuenta y proyecto,
            sistema, versión, estado de guardado y sincronización, conteos de cambios pendientes o
            rechazados y fallos de imagen. No incluye coordenadas ni el contenido de la bitácora. El
            servicio asocia la muestra a tu cuenta. El dueño puede consultar el estado técnico. La
            última muestra deja de mostrarse a los siete días. Cambiar de proyecto o reiniciar la
            app detiene los envíos.
          </p>
          <h3 className="text-content">Permisos y servicios externos</h3>
          <p>
            La cámara permite fotografiar la faena o un hallazgo y escanear códigos QR. También
            puedes seleccionar fotos. Los avisos se programan en el teléfono. En los ajustes del
            dispositivo puedes denegar o revocar los permisos de cámara, ubicación y avisos.
          </p>
          <p>
            Según la vista y la configuración, Esri o Mapbox sirven imágenes y Terrain Tiles en
            Amazon S3 proporciona datos de relieve. Estos servicios reciben la zona solicitada y la
            dirección IP. Las cotizaciones de mindicador.cl y gold-api.com requieren la consulta y
            la IP, sin el identificador de tu cuenta. Al abrir una ruta en Google Maps puedes
            compartir coordenadas con ese servicio, que aplica sus propias condiciones.
          </p>
          <h3 className="text-content">Conservación y eliminación</h3>
          <p>
            En Cuenta → Eliminar cuenta puedes borrar tu cuenta de Veta Field y los proyectos que
            creaste con sus bitácoras. Tu cuenta de Veta Catastro Minero es independiente y no se
            elimina. Los registros compartidos en proyectos de otras personas pueden conservarse
            según las necesidades y obligaciones de esos proyectos. Cerrar sesión o desinstalar la
            app no borra por sí solo los registros sincronizados. Para solicitar acceso, corrección,
            eliminación o información sobre los plazos de conservación, escribe a{" "}
            <a className="text-accent-brand" href="mailto:info@geocapitals.com">
              info@geocapitals.com
            </a>
            .
          </p>
          <div lang="en" className="space-y-4 border-t pt-6">
            <h2 className="text-content">Veta Field · Mobile app privacy notice</h2>
            <p>
              This notice covers Veta Field 1.1 and was updated on December 27, 2026. Geocapitals
              SpA provides this mining operations service. This notice supplements the general
              policy and takes precedence for Veta Field data.
            </p>
            <h3 className="text-content">What stays on your phone</h3>
            <p>
              You can keep a local log without an account. Your cover photo and the GeoJSON mine
              boundaries and roads you import or paste stay on your device. They do not sync with
              your team. You can remove each layer in Mapa → Capas.
            </p>
            <h3 className="text-content">Accounts and shared projects</h3>
            <p>
              Veta Field uses its own Supabase service to authenticate your email and password,
              assign an account ID and store shared data. When you connect a project, authorized
              members can access records according to their roles. These include shifts, staff
              names, equipment, meter readings, production, findings, actions, inventory, trips,
              shipments and attached coordinates. Pending changes sync when connectivity returns.
              Finding photos upload when you choose to share them with the project. We use this
              information to coordinate site operations, maintain records and resolve technical
              issues. We do not use it for advertising.
            </p>
            <h3 className="text-content">Location and trips</h3>
            <p>
              With your permission, the app uses foreground location to place notes on the map or
              sort nearby loads. In eligible projects, drivers can enable live location for each
              trip. Veta Field links the account, project and trip to precise coordinates, time,
              accuracy and speed when available. The project owner and editors can view the route of
              a trip in progress.
            </p>
            <p>
              You can stop sharing during the trip. The app pauses measurements in the background
              and may send queued points when connectivity returns. The session ends when you report
              arrival or after 12 hours at most. Route retention defaults to 30 days and can range
              from 1 to 90 days. Expired routes are cleared when another tracking session starts in
              the project, so deletion may occur later.
            </p>
            <h3 className="text-content">Optional diagnostics</h3>
            <p>
              In eligible projects, you can start or stop sharing in Cuenta → Diagnóstico de
              terreno. With your permission, the app sends a sample immediately and every five
              minutes in the foreground. It includes a random installation ID for your account and
              project, operating system, app version, save and sync status, counts of pending or
              rejected changes and image errors. It excludes coordinates and log content. The
              service associates the sample with your account. The project owner can see technical
              status. The latest sample disappears from the dashboard after seven days. Changing
              projects or restarting the app stops sharing.
            </p>
            <h3 className="text-content">Permissions and external services</h3>
            <p>
              The camera can photograph the site or a finding and scan QR codes. You can also select
              photos. The phone schedules notifications locally. You can deny or revoke camera,
              location and notification permissions in device settings.
            </p>
            <p>
              Depending on the view and configuration, Esri or Mapbox supplies imagery and Terrain
              Tiles on Amazon S3 provides elevation data. These services receive the requested area
              and IP address. Price services mindicador.cl and gold-api.com receive the query and IP
              address without your account ID. Opening directions in Google Maps may share
              coordinates with that service under its own terms.
            </p>
            <h3 className="text-content">Retention and deletion</h3>
            <p>
              Cuenta → Eliminar cuenta deletes your Veta Field account and the projects you created
              together with their logs. Your separate Veta Catastro Minero account is unaffected.
              Records you shared in other owners’ projects may remain subject to the needs and
              obligations of those projects. Signing out or uninstalling the app does not itself
              delete synchronized records. For access, correction, deletion or information about
              retention periods, contact{" "}
              <a className="text-accent-brand" href="mailto:info@geocapitals.com">
                info@geocapitals.com
              </a>
              .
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
