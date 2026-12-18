import * as React from "react";
import { Link, Text } from "@react-email/components";
import { AuthLayout, authStyles as s } from "./_auth-layout";

interface InviteEmailProps {
  siteName: string;
  siteUrl: string;
  confirmationUrl: string;
}

export const InviteEmail = ({ siteName, siteUrl, confirmationUrl }: InviteEmailProps) => (
  <AuthLayout
    preview={`Te invitaron a ${siteName}`}
    title="Tienes una invitación"
    actionUrl={confirmationUrl}
    actionLabel="Aceptar invitación"
    footer="Si no esperabas esta invitación, puedes ignorar este mensaje."
  >
    <Text style={s.text}>
      Te invitaron a unirte a{" "}
      <Link href={siteUrl} style={s.link}>
        <strong>{siteName}</strong>
      </Link>
      . Acepta la invitación para crear tu cuenta.
    </Text>
  </AuthLayout>
);

export default InviteEmail;
