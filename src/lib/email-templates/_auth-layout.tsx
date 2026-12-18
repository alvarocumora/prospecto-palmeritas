/* eslint-disable react-refresh/only-export-components */
import * as React from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Link,
  Preview,
  Text,
} from "@react-email/components";

// Paleta Mineral Capital: fondo blanco, navy y cobre.
const navy = "#14213d";
const copper = "#b56a3b";

export const authStyles = {
  main: { backgroundColor: "#ffffff", fontFamily: 'Georgia, "Times New Roman", serif' },
  container: {
    padding: "32px 28px",
    maxWidth: "560px",
    margin: "0 auto",
    borderTop: `3px solid ${copper}`,
  },
  brand: {
    fontFamily: "Arial, sans-serif",
    fontSize: "12px",
    letterSpacing: "0.14em",
    textTransform: "uppercase" as const,
    color: copper,
    margin: "0 0 18px",
  },
  h1: { fontSize: "24px", fontWeight: "normal" as const, color: navy, margin: "0 0 18px" },
  text: {
    fontFamily: "Arial, sans-serif",
    fontSize: "14px",
    color: "#3b4252",
    lineHeight: "1.6",
    margin: "0 0 20px",
  },
  link: { color: navy, textDecoration: "underline" },
  button: {
    backgroundColor: navy,
    color: "#ffffff",
    fontFamily: "Arial, sans-serif",
    fontSize: "14px",
    borderRadius: "4px",
    padding: "12px 22px",
    textDecoration: "none",
  },
  fallback: {
    fontFamily: "Arial, sans-serif",
    fontSize: "12px",
    color: "#6b7280",
    lineHeight: "1.5",
    margin: "24px 0 0",
    wordBreak: "break-all" as const,
  },
  code: {
    fontFamily: "Courier, monospace",
    fontSize: "26px",
    letterSpacing: "0.2em",
    color: navy,
    margin: "0 0 24px",
  },
  footer: {
    fontFamily: "Arial, sans-serif",
    fontSize: "12px",
    color: "#9ca3af",
    margin: "28px 0 0",
  },
};

export const AuthLayout = ({
  preview,
  title,
  children,
  actionUrl,
  actionLabel,
  footer,
}: {
  preview: string;
  title: string;
  children: React.ReactNode;
  actionUrl?: string;
  actionLabel?: string;
  footer: string;
}) => (
  <Html lang="es" dir="ltr">
    <Head />
    <Preview>{preview}</Preview>
    <Body style={authStyles.main}>
      <Container style={authStyles.container}>
        <Text style={authStyles.brand}>Geocapitals</Text>
        <Heading style={authStyles.h1}>{title}</Heading>
        {children}
        {actionUrl && actionLabel ? (
          <>
            <Button style={authStyles.button} href={actionUrl}>
              {actionLabel}
            </Button>
            <Text style={authStyles.fallback}>
              Si el botón no funciona, copia este enlace en tu navegador:
              <br />
              <Link href={actionUrl} style={authStyles.link}>
                {actionUrl}
              </Link>
            </Text>
          </>
        ) : null}
        <Text style={authStyles.footer}>{footer}</Text>
      </Container>
    </Body>
  </Html>
);
