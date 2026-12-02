import { confirmIdentityByEmail } from "./test-security-fixture.mjs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

export async function checkBrowser(cookies, business, product, readCode) {
  const { chromium } = await import(pathToFileURL(process.env.KHYPU_TEST_PLAYWRIGHT).href);
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const base = "http://127.0.0.1:5283";
    const context = await browser.newContext({ viewport: { width: 360, height: 780 } });
    await context.addCookies([...cookies].map(([name, value]) => ({ name, value, url: base })));
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.setDefaultTimeout(10_000);
    const button = (name) => page.getByRole("button", { name, exact: typeof name === "string" });
    async function open(id, view = "inicio") {
      const { token } = await (await context.request.get(base + "/api/v1/auth/csrf")).json();
      assert.equal((await context.request.put(base + "/api/v1/businesses/" + id + "/selection",
        { headers: { "X-CSRF-TOKEN": token } })).status(), 204);
      await page.goto(base + "/?vista=" + view);
    }

    await open(business, "configuracion");
    await button("Seguridad de cuenta").click();
    await button("Revisar baja de cuenta").click();
    await page.getByRole("heading", { name: "Qué perderás al solicitar la baja" }).waitFor();
    assert.equal(await button("Continuar con la solicitud").isDisabled(), true);
    await page.getByRole("checkbox", { name: /Entiendo que perderé/ }).check();
    await button("Continuar con la solicitud").click();
    const closure = page.getByRole("dialog", { name: "Confirma tu identidad" });
    await closure.getByRole("button", { name: "Enviarme un código de identidad" }).waitFor();
    assert.equal(await closure.locator('input[type="password"]').count(), 0);
    await closure.getByRole("button", { name: "Cancelar", exact: true }).click();
    await button("Conservar mi cuenta").click();

    await page.getByRole("heading", { name: "Instalar KhypuPyme" }).waitFor();
    await button("Ver cómo instalar").click();
    await page.getByText("Añadir a pantalla de inicio", { exact: true }).waitFor();
    const manifest = await (await context.request.get(base + "/manifest.webmanifest")).json();
    assert.equal(manifest.display, "standalone");
    const cdp = await context.newCDPSession(page);
    const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
    assert.deepEqual(installabilityErrors.filter(({ errorId }) => errorId !== "in-incognito"), []);

    for (const view of ["historial", "documentos"]) {
      await open(business, view);
      await button("Buscar").waitFor();
      for (const width of [360, 768, 1440]) {
        await page.setViewportSize({ width, height: 780 });
        assert.equal(await page.locator(".history-filters").evaluate((form) => {
          const bounds = form.getBoundingClientRect();
          const controls = [...form.querySelectorAll("input, select, button")].map((field) => field.getBoundingClientRect());
          return controls.every((control, index) => control.left >= bounds.left && control.right <= bounds.right + 1 &&
            controls.slice(index + 1).every((other) =>
              control.right <= other.left || other.right <= control.left || control.bottom <= other.top || other.bottom <= control.top));
        }), true, view + " a " + width + " px");
      }
      await page.setViewportSize({ width: 360, height: 780 });
      await button("Ver detalle").first().click();
      await button("Guardar PDF").waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    console.log("Baja de cuenta, metadatos de instalación y filtros de Historial y Documentos comprobados en Edge.");

    await open(business, "catalogo");
    await button("Catálogo").click();
    await button("Editar").click();
    await page.getByLabel("Nombre del producto").fill("Edición que se abandona");
    await button("Guardar").click();
    await page.getByRole("dialog", { name: "Autorizar corrección" }).waitFor();
    await page.reload();
    await page.getByRole("row", { name: /Producto del navegador/ }).waitFor();
    assert.equal(await button("Consultar estado").count(), 0);

    await button("Catálogo").click();
    await button("Editar").click();
    await page.getByLabel("Nombre del producto").fill("Ficha protegida");
    await button("Guardar").click();
    const dialog = page.getByRole("dialog", { name: "Autorizar corrección" });
    await dialog.getByText(/Cuenta separada · Edición de ficha/).waitFor();
    await dialog.getByLabel("Motivo de la corrección").fill("Corrección desde móvil");
    const written = page.waitForResponse((response) => response.url().endsWith("/commerce/commands") &&
      response.request().method() === "POST");
    await confirmIdentityByEmail(dialog);
    const response = await written;
    assert.equal(response.status(), 200, await response.text());
    await page.getByRole("row", { name: /Ficha protegida/ }).waitFor();
    const record = await context.request.get(base + "/api/v1/businesses/" + business + "/commerce/products/" + product);
    assert.equal((await record.json()).name, "Ficha protegida");

    await open(business, "configuracion");
    await button("Ver auditoría").click();
    await page.getByText(/Corrección desde móvil/).waitFor();
    await page.getByLabel("Forma de pago inicial").selectOption("qr");
    const cap = page.getByLabel("Descuento máximo (%)");
    await cap.focus();
    await cap.press("Control+a");
    await cap.press("4");
    await cap.press("0");
    await page.getByLabel("Fiados nuevos").selectOption("disabled");
    await button("Revisar y guardar reglas").click();
    const policyDialog = page.getByRole("dialog", { name: "Autorizar reglas del negocio" });
    await policyDialog.getByText(/Descuento máximo 40%/).waitFor();
    await policyDialog.getByLabel("Motivo de la corrección").fill("Reglas actualizadas desde móvil");
    await confirmIdentityByEmail(policyDialog);
    await page.getByText("Reglas guardadas.", { exact: true }).waitFor();
    await page.reload();
    await page.getByLabel("Forma de pago inicial").waitFor();
    assert.equal(await page.getByLabel("Forma de pago inicial").inputValue(), "qr");
    for (const width of [360, 768, 1440]) {
      await page.setViewportSize({ width, height: 780 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    await page.setViewportSize({ width: 360, height: 780 });
    await button("Reposición").waitFor({ state: "hidden" });
    await button("Revisar lotes").waitFor();
    await open(business, "compras");
    await button(/Ficha protegida/).first().click();
    await button(/Revisar compra/).click();
    assert.equal(await page.getByLabel("Forma de pago", { exact: true }).inputValue(), "qr");
    await open(business, "configuracion");

    await button("Eliminar Cuenta separada").click();
    await page.getByLabel("Nombre exacto del negocio").fill("cuenta separada");
    assert.equal(await button("Confirmar identidad para borrar").isDisabled(), true);
    await page.getByLabel("Nombre exacto del negocio").fill("Cuenta separada");
    await button("Confirmar identidad para borrar").click();
    const identity = page.getByRole("dialog", { name: "Confirma tu identidad" });
    await confirmIdentityByEmail(identity);
    await button("Enviar código de eliminación").click();
    await page.getByLabel("Código de eliminación").waitFor();
    await page.getByLabel("Código de eliminación").fill(readCode());
    const resume = "**/api/v1/security/businesses/" + business + "/resume";
    await page.route(resume, (route) => route.abort());
    await button("Confirmar borrado definitivo").click();
    await button("Reanudar eliminación").waitFor();
    await page.reload();
    await page.unroute(resume);
    await button("Reanudar eliminación").click();
    await page.getByText("Negocio eliminado.", { exact: true }).waitFor();
    assert.equal((await context.request.get(base + "/api/v1/businesses/" + business)).status(), 404);
    assert.deepEqual(errors, []);
    console.log("Edge a 360, 768 y 1440 px: reglas protegidas, pago inicial aplicado, edición, auditoría y limpieza reanudable.");
  } finally {
    await browser.close();
  }
}
