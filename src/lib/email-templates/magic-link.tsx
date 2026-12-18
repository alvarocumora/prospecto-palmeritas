import * as React from "react";
import { Text } from "@react-email/components";
import { AuthLayout, authStyles as s } from "./_auth-layout";

interface MagicLinkEmailProps {
  siteName: string;
  confirmationUrl: string;
}

export const MagicLinkEmail = ({ siteName, confirmationUrl }: MagicLinkEmailProps) => (
  <AuthLayout
    preview={`Tu enlace de acceso a ${siteName}`}
    title="Tu enlace de acceso"
    actionUrl={confirmationUrl}
    actionLabel="Ingresar"
    footer="Si no solicitaste este enlace, puedes ignorar este mensaje."
  >
    <Text style={s.text}>Usa este enlace para ingresar a {siteName}. Caduca en poco tiempo.</Text>
  </AuthLayout>
);

export default MagicLinkEmail;
