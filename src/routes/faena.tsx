import { productHead } from "@/features/marketing/products";
import { createFileRoute } from "@tanstack/react-router";
import { FaenaPage } from "@/features/marketing/ProductPages";

export const Route = createFileRoute("/faena")({
  head: () => productHead("faena"),
  component: FaenaPage,
});
