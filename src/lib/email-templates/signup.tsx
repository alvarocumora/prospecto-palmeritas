import * as React from "react";
import { Link, Text } from "@react-email/components";
import { AuthLayout, authStyles as s } from "./_auth-layout";

interface SignupEmailProps {
  siteName: string;
  siteUrl: string;
  recipient: string;
  confirmationUrl: string;
}

export const SignupEmail = ({
  siteName,
  siteUrl,
  recipient,
  confirmationUrl,
}: SignupEmailProps) => (
  <AuthLayout
    preview={`Confirma tu correo en ${siteName}`}
    title="Confirma tu correo"
    actionUrl={confirmationUrl}
    actionLabel="Confirmar correo"
    footer="Si no creaste esta cuenta, puedes ignorar este mensaje."
  >
    <Text style={s.text}>
      Gracias por registrarte en{" "}
      <Link href={siteUrl} style={s.link}>
        <strong>{siteName}</strong>
      </Link>
      . Confirma que{" "}
      <Link href={`mailto:${recipient}`} style={s.link}>
        {recipient}
      </Link>{" "}
      es tu dirección para activar la cuenta.
    </Text>
  </AuthLayout>
);

export default SignupEmail;
