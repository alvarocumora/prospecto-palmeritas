import * as React from "react";
import { Text } from "@react-email/components";
import { AuthLayout, authStyles as s } from "./_auth-layout";

interface ReauthenticationEmailProps {
  token: string;
}

export const ReauthenticationEmail = ({ token }: ReauthenticationEmailProps) => (
  <AuthLayout
    preview="Tu código de verificación"
    title="Confirma tu identidad"
    footer="El código caduca en poco tiempo. Si no lo solicitaste, ignora este mensaje."
  >
    <Text style={s.text}>Usa este código para confirmar tu identidad:</Text>
    <Text style={s.code}>{token}</Text>
  </AuthLayout>
);

export default ReauthenticationEmail;
