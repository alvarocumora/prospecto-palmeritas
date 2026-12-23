/**
 * Read-only conversion QA. Uses the real public routes and never sends contact
 * messages, requests meetings, issues investment tickets or opens app schemes.
 * The mock sender assertions live in ProductPages.test.tsx.
 */
import assert from "node:assert/strict";

export async function verifyMarketingConversion({
  page,
  root,
  prefix,
  scenario,
  snapshot,
  startAt,
}) {
  for (const product of [
    { path: "/veta", name: "Veta Catastro", title: "Prueba Veta Catastro en terreno" },
    { path: "/faena", name: "Veta Field", title: "Acceso y soporte del piloto" },
  ]) {
    await scenario(page, prefix + "-conversion-" + product.path.slice(1), async () => {
      await startAt(page, product.path);
      await page.getByRole("heading", { level: 1, name: product.name, exact: true }).waitFor();
      assert.ok(await page.getByText(/TestFlight por invitación/).isVisible());
      const icon = page.getByRole("img", { name: "Logo oficial de " + product.name });
      await icon.evaluate((img) => img.decode());
      assert.ok(await icon.evaluate((img) => img.complete && img.naturalWidth > 0));
      const services = page.getByRole("navigation", { name: "Servicios GeoCapitals" });
      assert.equal(
        new URL(
          await services
            .getByRole("link", { name: "Catastro web", exact: true })
            .getAttribute("href"),
          root,
        ).pathname,
        "/catastro/mapa",
      );
      assert.equal(
        new URL(
          await services.getByRole("link", { name: "Inversiones" }).getAttribute("href"),
          root,
        ).pathname,
        "/inversion/terminal",
      );
      const cta = page.getByRole("link", { name: "Solicitar acceso al piloto", exact: true });
      assert.equal(await cta.getAttribute("href"), "#piloto");
      assert.equal(
        await page
          .locator(
            'a[href*="apps.apple.com"], a[href*="play.google.com"], a[href*="testflight.apple.com"]',
          )
          .count(),
        0,
      );
      if (product.path === "/veta") {
        assert.equal(
          await page.getByRole("link", { name: /Abrir Veta en mi teléfono/ }).getAttribute("href"),
          "p62694717221643de913019e7018fdbc3://",
        );
      }
      if (product.path === "/faena") {
        assert.equal(
          await page
            .getByRole("link", { name: "Abrir Veta Field en mi teléfono" })
            .getAttribute("href"),
          "p238564150f1447c5a3d9f3439c755cfd://",
        );
        assert.ok(await page.getByText(/Esquema ilustrativo de funciones/).isVisible());
      }
      await cta.click();
      const form = page.getByRole("region", { name: product.title, exact: true });
      assert.equal(await form.getAttribute("id"), "piloto");
      await form.getByLabel("Nombre", { exact: true }).waitFor();
      assert.ok(await form.getByLabel("Email", { exact: true }).isVisible());
      assert.ok(await form.getByRole("textbox", { name: "Mensaje", exact: true }).isVisible());
      assert.ok(await form.getByRole("button", { name: "Enviar mensaje" }).isVisible());
      if (product.path === "/faena") {
        assert.equal(
          await form
            .getByRole("combobox", { name: "Motivo de contacto", exact: true })
            .inputValue(),
          "piloto",
        );
        assert.ok(
          await form.getByRole("link", { name: /Aviso de privacidad de Veta Field/ }).isVisible(),
        );
      }
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      assert.ok(scrollWidth <= clientWidth + 2, "product route must not overflow");
      // Return to page top so the sticky navigation is not painted halfway through the screenshot.
      await page.evaluate(() => window.scrollTo(0, 0));
      // No form data (even synthetic data) is sent.
      await snapshot(page, prefix + "-conversion-" + product.path.slice(1));
    });
  }
  await scenario(page, prefix + "-conversion-investor", async () => {
    await startAt(page, "/");
    await page.getByRole("link", { name: /Ver proyectos en explotación/i }).click();
    const section = page.locator("#invertir");
    await section.getByRole("heading", { name: /Conoce el activo antes de invertir/i }).waitFor();
    assert.ok(await section.getByText(/no producción verificada/).isVisible());
    const projects = section.getByRole("article");
    assert.equal(await projects.count(), 2);
    for (const card of await projects.all()) {
      await card.scrollIntoViewIfNeeded();
      assert.ok(await card.getByRole("link", { name: /Ver ficha y visor 3D/ }).isVisible());
      const href = await card
        .getByRole("link", { name: /Antecedentes y data room/ })
        .getAttribute("href");
      assert.equal(new URL(href, root).searchParams.get("tab"), "dataroom");
      assert.ok(await card.getByRole("button", { name: /Consultar inversión/ }).isVisible());
      // The local thumbnail must actually load, and its archived provenance must be visible.
      assert.ok(await card.getByText(/registro catastral archivado/).isVisible());
      const thumbnail = card.getByRole("img", { name: /Contornos catastrales archivados/ });
      await thumbnail.scrollIntoViewIfNeeded();
      await thumbnail.evaluate((img) => img.decode());
      assert.ok(await thumbnail.evaluate((img) => img.complete && img.naturalWidth > 0));
    }
    const deck = page.getByRole("region", { name: "Vista previa del deck de inversión" });
    assert.ok(await deck.getByRole("link", { name: /Ver deck de inversión/ }).isVisible());
    for (const archive of await deck.locator("img[data-archive]").all()) {
      await archive.scrollIntoViewIfNeeded();
      await archive.evaluate((img) => img.decode());
      assert.ok(await archive.evaluate((img) => img.complete && img.naturalWidth > 0));
    }
    assert.equal(await deck.locator("img[data-archive]").count(), 2);
    await page.evaluate(() => window.scrollTo(0, 0));
    await snapshot(page, prefix + "-conversion-investor");
  });
}
