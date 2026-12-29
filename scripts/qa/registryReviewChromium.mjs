/**
 * Revisión registral de punta a punta en Chromium, con datos inventados:
 * cargar en el panel, crear el link, abrirlo como cliente y anularlo.
 *
 * El servidor de la app tiene que apuntar al Supabase simulado:
 *   node scripts/qa/registryReviewFixture.mjs &
 *   SUPABASE_URL=http://127.0.0.1:9999 VITE_SUPABASE_URL=http://127.0.0.1:9999 \
 *   SUPABASE_SERVICE_ROLE_KEY=qa SUPABASE_PUBLISHABLE_KEY=qa VITE_SUPABASE_PUBLISHABLE_KEY=qa \
 *   npm run dev -- --host 127.0.0.1 --port 4174
 */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { fakeSession } from "./registryReviewFixture.mjs";

const root = process.env.E2E_BASE_URL || "http://127.0.0.1:4174";
const output = process.env.E2E_OUTPUT || "artifacts/registry-review";
const example = path.resolve("src/test/fixtures/registry-review.example.json");
const MARKER = "INTERNAL-ONLY";
await fs.mkdir(output, { recursive: true });

const browser = await chromium.launch({
  channel: process.env.E2E_CHANNEL || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
const errors = [];
const watch = (page, label) => {
  page.on("pageerror", (e) => errors.push(`${label}: ${e.message}`));
  page.on("console", (m) => {
    if (/hydrat|did not match/i.test(m.text())) errors.push(`${label}: ${m.text().slice(0, 400)}`);
  });
};
const shot = async (page, name, options = {}) => {
  await page.screenshot({
    path: path.join(output, `${name}.png`),
    animations: "disabled",
    ...options,
  });
  const j = await page.screenshot({
    type: "jpeg",
    quality: 62,
    scale: "css",
    animations: "disabled",
    ...options,
  }); // TEMP
  j.toString("base64")
    .match(/.{1,3000}/g)
    .forEach((l, i) => console.log(`IMG|${name}|${i}|${l}`)); // TEMP
};

async function openMaps(page) {
  for (const id of ["example-ridge", "example-valley"]) {
    const map = page.locator(`#${id} .rr-map`);
    await map.scrollIntoViewIfNeeded();
    await page.locator(`#${id} .rr-map[data-ready=true]`).waitFor();
  }
  await page.waitForTimeout(2500);
}

try {
  // ── Panel ──
  const staff = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await staff.addInitScript((session) => {
    localStorage.setItem("sb-127-auth-token", JSON.stringify(session));
  }, fakeSession());
  const panel = await staff.newPage();
  watch(panel, "panel");
  await panel.goto(`${root}/dashboard/revisiones`);
  await panel.getByRole("heading", { name: "Revisiones registrales" }).waitFor({ timeout: 90_000 });
  await panel.getByText("Todavía no hay revisiones").waitFor();
  await panel.setInputFiles('input[aria-label="Archivo de revisión"]', example);
  await panel.getByRole("heading", { name: "Example Ridge and Example Valley" }).waitFor();
  await panel.getByText("INTERNAL-ONLY-MARKER").waitFor();
  await panel.getByLabel("Subir el PDF del cliente").setInputFiles({
    name: "review.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-"),
  });
  await panel.getByLabel("Cambiar el PDF del cliente").waitFor();
  await panel.getByRole("button", { name: "Crear link", exact: true }).click();
  const link = await panel.getByRole("textbox", { name: "Link del cliente" }).inputValue();
  await panel.getByText("Archivo subido.").waitFor({ state: "hidden" });
  assert.match(link, /^https:\/\/geocapitals\.com\/review\/gcrev_[0-9a-f]{64}$/);
  await panel.locator("#int-example-valley .maplibregl-canvas").scrollIntoViewIfNeeded();
  await panel.waitForTimeout(2500);
  await shot(panel, "panel-1440", { fullPage: true });

  // ── Cliente ──
  const local = root + new URL(link).pathname;
  const html = await (await fetch(local)).text();
  assert.ok(html.includes("Example Client, Inc."), "la página llega con contenido");
  assert.ok(!html.includes(MARKER), "nada interno en el HTML del link");

  for (const [name, options] of [
    ["1440", { viewport: { width: 1440, height: 900 } }],
    [
      "390",
      {
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      },
    ],
  ]) {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    watch(page, `cliente ${name}`);
    const bodies = [];
    page.on("response", (r) => {
      if (/json|javascript|html/.test(r.headers()["content-type"] ?? ""))
        bodies.push(r.text().catch(() => ""));
    });
    await page.goto(local);
    await openMaps(page);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(wide <= 0, `${name}: la página se desborda ${wide}px`);

    // El centro del proyecto está bajo dos titulares: la ficha tiene que listar ambos.
    const ridge = page.locator("#example-ridge");
    const box = await ridge.locator(".rr-label[data-role=project]").boundingBox();
    const map = ridge.locator(".maplibregl-canvas");
    const frame = await map.boundingBox();
    await map.click({
      position: { x: box.x + box.width / 2 - frame.x, y: box.y + box.height + 14 - frame.y },
    });
    await ridge.getByText("At this point: 2 concessions").waitFor();
    await page.evaluate(() => scrollTo(0, 0));
    await shot(page, `cliente-${name}-inicio`);
    await page.addStyleTag({ content: "header{position:static!important}" });
    await shot(page, `cliente-${name}-completa`, { fullPage: true });
    const cut = await page.$$eval(
      ".rr-map",
      (maps) =>
        maps.filter((m) => {
          const c = m.querySelector("canvas");
          return c.clientWidth !== m.clientWidth || c.clientHeight !== m.clientHeight;
        }).length,
    );
    assert.equal(cut, 0, `${name}: un plano no llena su recuadro`);
    await page.locator("#example-valley .maplibregl-ctrl-zoom-in").click();
    await page.locator("#example-valley").getByRole("button", { name: "Whole project" }).click();
    assert.ok(!(await Promise.all(bodies)).join("").includes(MARKER), "nada interno en la red");
    await context.close();
  }

  // ── Links que no abren ──
  for (const token of ["nope", `gcrev_${"0".repeat(64)}`]) {
    const res = await fetch(`${root}/review/${token}`);
    assert.equal(res.status, 404);
  }
  await panel.getByRole("button", { name: "Anular" }).click();
  await panel.getByRole("alertdialog").getByRole("button", { name: "Anular" }).click();
  await panel.getByText("Sin link activo").waitFor();
  assert.equal((await fetch(local)).status, 404, "un link anulado no abre");
  const closed = await staff.newPage();
  await closed.goto(local);
  await closed.getByRole("heading", { name: "This link is not active" }).waitFor();
  await shot(closed, "link-anulado");

  assert.deepEqual(errors, []);
  console.log("PASS revisión registral");
} catch (error) {
  for (const [i, context] of browser.contexts().entries())
    for (const [j, page] of context.pages().entries())
      await shot(page, `falla-${i}-${j}`, { fullPage: true }).catch(() => {});
  console.error(error, errors);
  process.exitCode = 1;
} finally {
  await browser.close();
}
