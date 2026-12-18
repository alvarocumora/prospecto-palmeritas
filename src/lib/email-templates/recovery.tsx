import * as React from "react";
import { Text } from "@react-email/components";
import { AuthLayout, authStyles as s } from "./_auth-layout";

interface RecoveryEmailProps {
  siteName: string;
  confirmationUrl: string;
}

export const RecoveryEmail = ({ siteName, confirmationUrl }: RecoveryEmailProps) => (
  <AuthLayout
    preview={`Restablece tu contraseña de ${siteName}`}
    title="Restablece tu contraseña"
    actionUrl={confirmationUrl}
    actionLabel="Crear nueva contraseña"
    footer="Si no solicitaste este cambio, ignora este mensaje: tu contraseña no cambiará."
  >
    <Text style={s.text}>
      Recibimos una solicitud para restablecer tu contraseña de {siteName}.
    </Text>
  </AuthLayout>
);

export default RecoveryEmail;
