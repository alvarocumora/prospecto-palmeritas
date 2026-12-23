/** Isolated UI fixture: real explorer + production stylesheet; synthetic records, no live server function. */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { createServer } from "vite";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

const fixture = {
  country: "CL",
  code: "FIXTURE-01",
  name: "Mina Norte (prueba)",
  holder: "Titular ficticio",
  holderTaxId: null,
  areaHa: 100,
  status: "Constituida",
  statusNormalized: "active",
  type: "Explotación",
  commodity: "Cobre",
  expiresAt: null,
  location: "Los Vilos",
  source: "SERNAGEOMIN",
  sourceUrl: null,
};

export async function withGlobalCadastreFixture(fn) {
  // Keep transient entry points alongside (not inside) src so the actual CSS can scan the app.
  const directory = await fs.mkdtemp(path.join(repoRoot, ".cadastre-qa-"));
  let server;
  try {
    const records = [
      fixture,
      {
        ...fixture,
        code: "FIXTURE-02",
        name: "Mina Sur (prueba)",
        holder: null,
        areaHa: null,
        status: null,
        statusNormalized: "unknown",
        type: null,
        commodity: null,
        location: null,
      },
    ];
    await Promise.all([
      fs.writeFile(
        path.join(directory, "index.html"),
        `<!doctype html><html lang="es">
        <head><meta name="viewport" content="width=device-width, initial-scale=1"></head>
        <body><div id="root"></div><script type="module" src="./main.jsx"></script></body></html>`,
      ),
      fs.writeFile(
        path.join(directory, "main.jsx"),
        `
        import { createRoot } from "react-dom/client";
        import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
        import { LocaleProvider } from "@/features/marketing/i18n";
        import { GlobalCadastreSearch } from "@/features/catastro-public/GlobalCadastreSearch";
        import "@/styles.css";
        createRoot(document.getElementById("root")).render(
          <QueryClientProvider client={new QueryClient()}>
            <LocaleProvider>
              <div data-theme="im-light" className="min-h-screen bg-background text-foreground">
                <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
                  <h1 className="text-3xl font-bold text-center mb-2">Catastro global</h1>
                  <p className="text-center text-sm text-muted-foreground mb-8">Datos ficticios · prueba visual</p>
                  <GlobalCadastreSearch />
                </main>
              </div>
            </LocaleProvider>
          </QueryClientProvider>
        );`,
      ),
      fs.writeFile(
        path.join(directory, "search.js"),
        `export async function searchGlobalCadastre() {
        return ${JSON.stringify({ country: "CL", institution: "SERNAGEOMIN", total: 2, results: records })};
      }`,
      ),
      fs.writeFile(path.join(directory, "start.js"), "export const useServerFn = (fn) => fn;"),
      fs.writeFile(
        path.join(directory, "router.jsx"),
        `
        export function Link({ to, params, className, children }) {
          return <a className={className} href={to.replace("$code", params.code)}>{children}</a>;
        }`,
      ),
    ]);
    server = await createServer({
      configFile: false,
      root: repoRoot,
      cacheDir: path.join(directory, ".vite"),
      plugins: [tailwindcss()],
      esbuild: { jsx: "automatic" },
      resolve: {
        alias: [
          { find: "@/lib/cadastre.functions", replacement: path.join(directory, "search.js") },
          { find: "@tanstack/react-start", replacement: path.join(directory, "start.js") },
          { find: "@tanstack/react-router", replacement: path.join(directory, "router.jsx") },
          { find: "@", replacement: path.join(repoRoot, "src") },
        ],
      },
      optimizeDeps: { entries: [path.join(directory, "index.html")] },
      server: { host: "127.0.0.1", port: 4187, strictPort: false },
      logLevel: "warn",
    });
    await server.listen();
    const address = server.httpServer.address();
    if (!address || typeof address === "string") throw new Error("Fixture server did not start");
    await fn(`http://127.0.0.1:${address.port}/${path.basename(directory)}/index.html`);
  } finally {
    await server?.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
}
