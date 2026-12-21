import { productHead } from "@/features/marketing/products";
import { createFileRoute } from "@tanstack/react-router";
import { VetaPage } from "@/features/marketing/ProductPages";

export const Route = createFileRoute("/veta")({
  head: () => productHead("veta"),
  component: VetaPage,
});
