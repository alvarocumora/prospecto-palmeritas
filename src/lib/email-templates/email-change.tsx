import * as React from "react";
import { Link, Text } from "@react-email/components";
import { AuthLayout, authStyles as s } from "./_auth-layout";

interface EmailChangeEmailProps {
  siteName: string;
  // oldEmail es la dirección actual (HookData.OldEmail); se muestra como origen del cambio.
  oldEmail: string;
  email: string;
  newEmail: string;
  confirmationUrl: string;
}

export const EmailChangeEmail = ({
  siteName,
  oldEmail,
  newEmail,
  confirmationUrl,
}: EmailChangeEmailProps) => (
  <AuthLayout
    preview={`Confirma el cambio de correo en ${siteName}`}
    title="Confirma el cambio de correo"
    actionUrl={confirmationUrl}
    actionLabel="Confirmar cambio"
    footer="Si no solicitaste este cambio, protege tu cuenta de inmediato."
  >
    <Text style={s.text}>
      Solicitaste cambiar el correo de {siteName} de{" "}
      <Link href={`mailto:${oldEmail}`} style={s.link}>
        {oldEmail}
      </Link>{" "}
      a{" "}
      <Link href={`mailto:${newEmail}`} style={s.link}>
        {newEmail}
      </Link>
      .
    </Text>
  </AuthLayout>
);

export default EmailChangeEmail;
