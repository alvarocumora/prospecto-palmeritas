/**
 * GeoCapitals public customer journeys in Chromium.
 *
 * Runs public journeys against the REAL TanStack server under test, plus a clearly
 * identified isolated UI fixture for the external-source explorer. Does not use privileged credentials, issue tickets, accept contracts or submit KYC.
 * Failures write screenshots and diagnostics to the GitHub Actions artifact.
 *
 * Local:
 *   npm run dev -- --host 127.0.0.1 --port 4173
 *   E2E_BASE_URL=http://127.0.0.1:4173 node scripts/qa/customerJourneysChromium.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { chromium } from "playwright";
import { withGlobalCadastreFixture } from "./globalCadastreFixture.mjs";
import { verifyMarketingConversion } from "./marketingConversion.mjs";

const root = process.env.E2E_BASE_URL || "http://127.0.0.1:4173";
const output = process.env.E2E_OUTPUT || "artifacts/chromium-customer-journeys";
const results = [];
let failures = 0;
const browser = await chromium.launch({ headless: true });

await fs.mkdir(output, { recursive: true });

const sanitize = (value) => value.replace(/[^a-z0-9-]+/gi, "-").slice(0, 100);
async function snapshot(page, label) {
  const file = path.join(output, sanitize(label) + ".png");
  await page.screenshot({
    path: file,
    fullPage: true,
    animations: "disabled",
    timeout: 15000,
  });
  return file;
}
async function scenario(page, label, fn) {
  const started = performance.now();
  try {
    await fn();
    results.push({
      label,
      result: "passed",
      durationMs: Math.round(performance.now() - started),
    });
    console.log("PASS", label);
  } catch (error) {
    failures++;
    const message = String(error?.stack || error).slice(0, 2500);
    results.push({ label, result: "failed", error: message, url: page.url() });
    console.error("FAIL", label, message);
    try {
      await snapshot(page, "failure-" + label);
    } catch {
      /* record failure even if screenshot fails */
    }
  }
}
function contextFor(width) {
  return browser.newContext({
    viewport: { width, height: width < 500 ? 844 : 900 },
    deviceScaleFactor: 1,
    colorScheme: "light",
    reducedMotion: "reduce",
    isMobile: width < 500,
    hasTouch: width < 500,
    locale: "es-CL",
  });
}
async function startAt(page, route) {
  const response = await page.goto(root + route, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  assert.ok(response && response.status() < 500, "server response must be < 500");
  await page.locator("body").waitFor({ state: "visible" });
}
for (const width of [390, 1440]) {
  const context = await contextFor(width);
  const page = await context.newPage();
  const events = [];
  page.on("pageerror", (err) =>
    events.push({ type: "pageerror", message: err.message.slice(0, 400) }),
  );
  page.on("console", (msg) => {
    if (msg.type() === "error") events.push({ type: "console", message: msg.text().slice(0, 400) });
  });
  const prefix = width === 390 ? "mobile" : "desktop";

  await scenario(page, prefix + "-landing-shows-entry-points", async () => {
    await startAt(page, "/");
    await page
      .getByRole("heading", { level: 1, name: /El territorio,/i })
      .waitFor({ timeout: 15000 });
    const hero = page.getByRole("link", {
      name: /Ver proyectos en explotación/i,
    });
    assert.ok(await hero.count(), "investment CTA must be discoverable");
    const cadastre = page.getByRole("link", {
      name: "Explorar catastro en vivo",
      exact: true,
    });
    assert.equal(new URL(await cadastre.getAttribute("href"), root).pathname, "/catastro/mapa");
    const apps = page.getByRole("region", {
      name: /Dos apps. Una visión minera./i,
    });
    assert.equal(
      new URL(
        await apps.getByRole("link", { name: "Conocer Veta Catastro" }).getAttribute("href"),
        root,
      ).pathname,
      "/veta",
    );
    assert.equal(
      new URL(
        await apps.getByRole("link", { name: "Conocer Veta Field" }).getAttribute("href"),
        root,
      ).pathname,
      "/faena",
    );
    assert.ok(await apps.getByText(/pruebas mediante TestFlight/).isVisible());
    assert.equal(
      await apps
        .locator(
          'a[href*="apps.apple.com"], a[href*="play.google.com"], a[href*="testflight.apple.com"]',
        )
        .count(),
      0,
    );
    const mapPreview = page.getByRole("figure", { name: "Vista previa cartográfica del catastro" });
    const initial = mapPreview.getByRole("img", {
      name: /Contornos catastrales archivados de Cholqui/,
    });
    await initial.evaluate((img) => img.decode());
    const box = await initial.boundingBox();
    const viewport = page.viewportSize();
    assert.ok(box && viewport, "map image and viewport must exist");
    const visible = Math.max(0, Math.min(box.y + box.height, viewport.height) - Math.max(box.y, 0));
    assert.ok(
      visible >= viewport.height * 0.55,
      `map fills ${Math.round((visible / viewport.height) * 100)}% of first fold`,
    );
    for (const entry of [cadastre, hero]) {
      const bounds = await entry.boundingBox();
      assert.ok(
        bounds && bounds.y >= 0 && bounds.y + bounds.height <= viewport.height,
        "primary actions are above the fold",
      );
    }
    assert.ok(await mapPreview.getByText(/MUESTRA CATASTRAL ARCHIVADA/).isVisible());
    await mapPreview.getByRole("button", { name: "Los Verdes", exact: true }).click();
    await mapPreview
      .getByRole("img", { name: /Contornos catastrales archivados de Los Verdes/ })
      .waitFor();
    const area = new URL(
      await mapPreview.getByRole("link", { name: "Abrir esta zona" }).getAttribute("href"),
      root,
    );
    assert.equal(area.pathname, "/catastro/mapa");
    assert.equal(area.searchParams.get("lat"), "-32.032");
    const cholqui = mapPreview.getByRole("button", { name: "Cholqui", exact: true });
    await cholqui.focus();
    await cholqui.press("Enter");
    await mapPreview
      .getByRole("img", { name: /Contornos catastrales archivados de Cholqui/ })
      .waitFor();
    assert.equal(await cholqui.getAttribute("aria-pressed"), "true");
    for (const name of ["Veta Catastro", "Veta Field"]) {
      const logo = apps.getByRole("img", { name: "Logo oficial de " + name });
      await logo.scrollIntoViewIfNeeded();
      await logo.evaluate((img) => img.decode());
      assert.ok(await logo.evaluate((img) => img.complete && img.naturalWidth > 0));
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    // Reduced-motion must not instantiate the heavyweight map preview automatically.
    assert.equal(await page.locator("canvas").count(), 0);
    const sat = page.getByRole("link", { name: /Imágenes satelitales/i }).first();
    assert.equal(new URL(await sat.getAttribute("href"), root).pathname, "/satelital");
    const analysis = page.getByRole("link", { name: /Análisis de datos/i }).first();
    assert.equal(new URL(await analysis.getAttribute("href"), root).pathname, "/terminal");
    await page.screenshot({
      path: path.join(output, prefix + "-atlas-fallback-viewport.png"),
      fullPage: false,
      animations: "disabled",
    });
    await snapshot(page, prefix + "-landing");
  });

  await scenario(page, prefix + "-landing-interactive-archive", async () => {
    const preview = page.getByRole("figure", { name: "Vista previa cartográfica del catastro" });
    await preview.getByRole("button", { name: "Activar mapa interactivo", exact: true }).click();
    await Promise.race([
      preview
        .getByRole("region", { name: "Mapa interactivo de contornos archivados" })
        .waitFor({ timeout: 25000 }),
      preview
        .getByText(/Mapa interactivo no disponible; vista de archivo/)
        .waitFor({ timeout: 25000 }),
    ]);
    assert.ok(await preview.getByText(/MUESTRA CATASTRAL ARCHIVADA/).isVisible());
    await page.evaluate(() => window.scrollTo(0, 0));
    if (
      await preview
        .getByRole("region", { name: "Mapa interactivo de contornos archivados" })
        .isVisible()
    ) {
      const zoom = await preview.locator(".maplibregl-ctrl-top-right").boundingBox();
      const header = await page.locator("header").first().boundingBox();
      const attribution = await preview.locator(".maplibregl-ctrl-attrib").boundingBox();
      const legend = await preview.locator("figcaption").boundingBox();
      assert.ok(
        zoom && header && zoom.y >= header.y + header.height,
        "map zoom controls must not overlap floating navigation",
      );
      assert.ok(
        attribution && legend && attribution.y + attribution.height <= legend.y + 1,
        "map attribution must not overlap archive legend",
      );
    }
    await page.screenshot({
      path: path.join(output, prefix + "-atlas-interactive-viewport.png"),
      fullPage: false,
      animations: "disabled",
    });
    await snapshot(page, prefix + "-landing-interactive-archive");
    await preview.getByRole("button", { name: "Vista estática", exact: true }).click();
    assert.equal(await preview.locator("canvas").count(), 0);
  });

  await scenario(page, prefix + "-investment-project-selection", async () => {
    // Follow the actual visitor CTA instead of reloading /#invertir and aborting active SSR requests.
    await page.getByRole("link", { name: /Ver proyectos en explotación/i }).click();
    await page.locator("section#invertir").scrollIntoViewIfNeeded();
    const selection = page.getByRole("button", {
      name: /Seleccionar Los Verdes/i,
    });
    await selection.waitFor({ timeout: 15000 });
    await selection.click();
    assert.equal(await selection.getAttribute("aria-pressed"), "true");
    const card = page.locator("section#invertir article").filter({ has: selection });
    assert.equal(
      await card.locator("button a, a button").count(),
      0,
      "no nested interactive controls",
    );
    assert.ok(await card.getByRole("link", { name: /Ver ficha y visor 3D/i }).isVisible());
    await snapshot(page, prefix + "-investment-choice");
  });

  await scenario(page, prefix + "-public-project-terminal", async () => {
    const card = page.locator("section#invertir article").filter({
      has: page.getByRole("button", { name: /Seleccionar Los Verdes/i }),
    });
    // SPA navigation can outlive Playwright click's internal load wait on geospatial pages.
    await card
      .getByRole("link", { name: /Ver ficha y visor 3D/i })
      .click({ timeout: 15000, noWaitAfter: true });
    await page.waitForURL(/\/terminal\/losverdes/, { timeout: 20000 });
    await page.getByRole("heading", { level: 1, name: /Los Verdes/i }).waitFor({ timeout: 20000 });
    assert.ok(
      await page.getByRole("link", { name: "Inicio", exact: true }).isVisible(),
      "breadcrumb to landing",
    );
    const tabs = page.getByRole("navigation", {
      name: "Secciones del proyecto",
    });
    await tabs.getByRole("link", { name: /Satelital|Análisis satelital/i }).click();
    await page.waitForURL(/tab=satelital/, { timeout: 20000 });
    await snapshot(page, prefix + "-satellite-tab");
  });

  await scenario(page, prefix + "-project-map-perspective", async () => {
    const tabs = page.getByRole("navigation", {
      name: "Secciones del proyecto",
    });
    await tabs.getByRole("link", { name: "Geología y evidencias" }).click();
    await page.waitForURL(/tab=mapa/, { timeout: 20000 });
    const perspective = page.getByRole("button", { name: /Perspectiva/i }).first();
    await perspective.waitFor({ timeout: 20000 });
    await perspective.click({ noWaitAfter: true });
    await page.waitForURL(/view=3d/, { timeout: 20000 });
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll("button")].some(
          (button) =>
            button.textContent?.includes("Perspectiva") &&
            button.getAttribute("aria-pressed") === "true",
        ),
      undefined,
      { timeout: 8000 },
    );
    assert.equal(await perspective.getAttribute("aria-pressed"), "true");
    await snapshot(page, prefix + "-perspective");
  });

  await scenario(page, prefix + "-guest-cannot-access-portfolio", async () => {
    await startAt(page, "/dashboard/investments");
    await page.waitForURL(/\/auth(?:\?|$)/, { timeout: 12000 });
    assert.equal(new URL(page.url()).pathname, "/auth");
    assert.equal(new URL(page.url()).searchParams.get("next"), "/dashboard/investments");
    await snapshot(page, prefix + "-auth-gate");
  });

  await scenario(page, prefix + "-investor-registration-context", async () => {
    const next = "/terminal/cholqui?tab=simulador&amount=15000&currency=USD&instrument=equity";
    await startAt(page, "/auth?intent=investor&mode=signup&next=" + encodeURIComponent(next));
    await page.getByRole("heading", { name: "Crea tu cuenta" }).waitFor({ timeout: 15000 });
    assert.ok(await page.getByText("Accede para retomar tu simulación de inversión.").isVisible());
    assert.ok(await page.getByRole("button", { name: "Crear cuenta", exact: true }).isVisible());
    await snapshot(page, prefix + "-investor-registration");
    await page.getByRole("button", { name: "Inicia sesión", exact: true }).click();
    await page.getByRole("heading", { name: "Inicia sesión" }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get("next"), next);
  });

  await scenario(page, prefix + "-prospecting-customer-entry", async () => {
    // /catastro redirects straight to /catastro/mapa (2026-11-16); test the real entry point.
    await startAt(page, "/catastro");
    await page.waitForURL(/\/catastro\/mapa(?:\?|$)/, { timeout: 15000 });
    const search = page.getByPlaceholder(/Nombre, rol, comuna, CVE/i);
    await search.waitFor({ timeout: 15000 });
    assert.ok(await search.isVisible(), "professionals must find concession search without login");
    await page.locator("canvas, [role=alert]").first().waitFor({ timeout: 30000 });
    await search.fill("Codelco");
    await page.getByRole("button", { name: "Filtros", exact: true }).click();
    const commune = page.getByRole("textbox", { name: "Comuna", exact: true });
    await commune.fill("Calama");
    await commune.press("Escape");
    await search.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Leyenda", exact: true }).click();
    await page.getByText("Explotación constituida", { exact: true }).waitFor();
    await page.getByRole("button", { name: /Buscar y filtrar/ }).click();
    assert.equal(await search.inputValue(), "Codelco");
    assert.equal(await commune.inputValue(), "Calama");
    await page.getByRole("button", { name: "Filtros", exact: true }).click();
    assert.ok(await page.getByRole("button", { name: "Buscar", exact: true }).isEnabled());
    // Avoid executing live search or modifying customer data in smoke checks.
    await snapshot(page, prefix + "-prospecting");
  });

  await scenario(page, prefix + "-global-cadastre-explorer-fixture", async () => {
    await withGlobalCadastreFixture(async (fixtureUrl) => {
      await page.goto(fixtureUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
      const search = page.getByRole("textbox", { name: "Buscar" });
      await search.fill("Mina");
      await page.getByRole("button", { name: "Buscar", exact: true }).click();
      const detail = page.getByRole("article", { name: "Concesión seleccionada" });
      await detail.getByRole("heading", { name: "Mina Norte (prueba)" }).waitFor();
      assert.equal(
        await detail.getByRole("link", { name: "Ver ficha" }).getAttribute("href"),
        "/catastro/c/FIXTURE-01",
      );
      assert.ok(await detail.getByText("Titular ficticio").isVisible());
      assert.equal(await page.getByRole("table").count(), 0, "explorer is the default");
      const assertNoPageOverflow = async () => {
        const dimensions = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        assert.ok(dimensions.scrollWidth <= dimensions.clientWidth + 2, JSON.stringify(dimensions));
      };
      await assertNoPageOverflow();
      await snapshot(page, prefix + "-global-cadastre-explorer-fixture");
      await page.getByRole("button", { name: /Mina Sur/ }).click();
      await detail.getByRole("heading", { name: "Mina Sur (prueba)" }).waitFor();
      assert.ok(await detail.getByText("No informado").isVisible());
      assert.equal(
        await detail.getByRole("link", { name: "Ver ficha" }).getAttribute("href"),
        "/catastro/c/FIXTURE-02",
      );
      await page.getByRole("button", { name: "Tabla", exact: true }).click();
      assert.equal(await page.getByRole("row").count(), 3);
      await assertNoPageOverflow();
      await snapshot(page, prefix + "-global-cadastre-table-fixture");
      await page.getByRole("button", { name: "Explorar", exact: true }).click();
      await detail.getByRole("heading", { name: "Mina Sur (prueba)" }).waitFor();
    });
  });

  await verifyMarketingConversion({ page, root, prefix, scenario, snapshot, startAt });

  await scenario(page, prefix + "-pwa-identity-multi-role", async () => {
    const response = await page.request.get(root + "/manifest.webmanifest");
    assert.equal(response.status(), 200);
    const manifest = await response.json();
    assert.equal(manifest.start_url, "/dashboard");
    assert.ok((manifest.name || "").includes("GeoCapitals"));
    assert.notEqual(manifest.orientation, "portrait");
    const urls = new Set(manifest.shortcuts.map((item) => item.url));
    assert.ok(urls.has("/dashboard/investments") && urls.has("/proyectos"));
  });

  await scenario(page, prefix + "-no-horizontal-overflow", async () => {
    await startAt(page, "/");
    await page
      .getByRole("heading", { level: 1, name: /El territorio,/i })
      .waitFor({ timeout: 15000 });
    const info = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    assert.ok(info.scrollWidth <= info.clientWidth + 2, JSON.stringify(info));
    if (width === 1440) {
      // Live desktop audit reproduced header overflow at 1348 CSS px.
      await page.setViewportSize({ width: 1348, height: 900 });
      const mid = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      assert.ok(mid.scrollWidth <= mid.clientWidth + 2, JSON.stringify(mid));
      assert.ok(await page.getByRole("button", { name: "Abrir menú" }).isVisible());
      await snapshot(page, prefix + "-landing-1348");
    }
  });

  await fs.writeFile(
    path.join(output, prefix + "-console-events.json"),
    JSON.stringify(events, null, 2),
  );
  await context.close();
}
await browser.close();
await fs.writeFile(
  path.join(output, "results.json"),
  JSON.stringify({ baseUrl: root, failures, results }, null, 2),
);
console.log(
  JSON.stringify({
    failures,
    passed: results.length - failures,
    total: results.length,
  }),
);
if (failures) process.exitCode = 1;
