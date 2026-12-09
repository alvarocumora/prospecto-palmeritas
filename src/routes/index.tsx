import { createFileRoute } from "@tanstack/react-router";
import { MarketingLanding } from "@/features/marketing/MarketingLanding";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      {
        title: "Geocapitals · Inversión minera con colateral y catastro profesional",
      },
      {
        name: "description",
        content:
          "Invierte en cobre chileno en explotación desde USD 15.000, o en nuestro programa con parcela en garantía desde $15 MM. Catastro de concesiones mineras en vivo, gratis.",
      },
      {
        property: "og:title",
        content: "Geocapitals · Inversión minera con colateral y catastro profesional",
      },
      {
        property: "og:description",
        content:
          "Cobre chileno en explotación desde USD 15.000, programa con parcela en garantía y catastro de concesiones en vivo.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MarketingLanding,
});
