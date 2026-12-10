import { confirmIdentityByEmail } from "../fixtures/security.mjs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

export async function checkBrowser(cookies, businesses, password) {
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
    const button = (name) => page.getByRole("button", { name });
    const dialog = page.getByRole("dialog");

    async function open(id, view = "inicio") {
      const { token } = await (await context.request.get(base + "/api/v1/auth/csrf")).json();
      const selection = await context.request.put(base + "/api/v1/businesses/" + id + "/selection", { headers: { "X-CSRF-TOKEN": token } });
      assert.equal(selection.status(), 204);
      await page.goto(base + "/?vista=" + view);
    }

    async function revisarTicket(...datos) {
      await button("Imprimir comprobante").click();
      const vista = page.getByRole("dialog", { name: "Vista previa de impresión" });
      const texto = await vista.locator(".comprobante-impreso").innerText();
      for (const dato of ["Comprobante no fiscal", ...datos])
        assert.ok(texto.includes(dato), `El comprobante debe mostrar ${dato}. Texto: ${texto}`);
      await vista.getByRole("button", { name: "Cerrar", exact: true }).click();
      await vista.waitFor({ state: "hidden" });
    }

    await open(businesses.store);
    await page.getByRole("heading", { name: "Tareas de hoy" }).waitFor();
    await button(/Lotes por vencer/).waitFor();
    await button("Venta rápida con lector").click();
    const scanner = page.getByRole("textbox", { name: "Código o lector" });
    await scanner.fill("BEB-24");
    await scanner.press("Enter");
    await page.getByText("Soda añadido.").waitFor();
    assert.equal(await scanner.evaluate((field) => field === document.activeElement), true);
    await page.getByRole("textbox", { name: "Cantidad", exact: true }).fill("44");
    await page.getByText(/Pedido 44 · Disponible 43 unidades · Faltan 1/).waitFor();
    await button(/^Revisar (venta|compra|cotización|entrada|cambio)$/).click();
    assert.equal(await dialog.getByRole("button", { name: "Confirmar venta" }).isDisabled(), true);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await page.waitForFunction(() => /^(Carrito|Revisar )/.test(document.activeElement?.textContent?.trim() ?? ""));
    await page.getByRole("textbox", { name: "Cantidad", exact: true }).fill("1");
    await button(/^Revisar venta$/).click();
    await dialog.getByLabel("Forma de pago").selectOption("qr");
    await dialog.getByRole("checkbox").check();
    const confirmar = dialog.getByRole("button", { name: "Confirmar venta" });
    await confirmar.click();
    await page.getByRole("heading", { name: "Venta confirmada" }).waitFor();
    await revisarTicket("Soda", "5,00");

    await open(businesses.clothes);
    await page.getByRole("heading", { name: "Tallas, colores y cambios" }).waitFor();
    await button("Buscar venta para un cambio").click();
    await button("Ver detalle").click();
    await button("Iniciar cambio").click();
    const unavailable = button(/Talla L, Azul, 0 disponibles/);
    await unavailable.waitFor();
    assert.equal(await unavailable.isDisabled(), true);
    await button(/Talla M, Negro, 2 disponibles/).click();
    await button(/^Revisar (venta|compra|cotización|entrada|cambio)$/).click();
    assert.match(await dialog.innerText(), /10,00/);
    await dialog.getByLabel("Motivo del cambio").fill("Prueba de cambio en móvil");
    await dialog.getByLabel("Forma de pago").selectOption("qr");
    await dialog.getByRole("checkbox").check();
    await dialog.getByRole("button", { name: "Confirmar cambio" }).click();
    const identity = page.getByRole("dialog", { name: "Autorizar corrección" });
    await confirmIdentityByEmail(identity);
    await page.getByRole("heading", { name: "Cambio de prenda confirmado" }).waitFor();
    await revisarTicket("Talla M", "Negro", "Operación de origen · VEN-", "10,00");

    await open(businesses.appliances);
    await page.getByRole("heading", { name: "Tareas de hoy" }).waitFor();
    await button("Recibir equipos por serie").click();
    await button(/Refrigerador/).click();
    await page.getByLabel("Series recibidas").fill("EQ-030\nEQ-031");
    await page.getByLabel("Costo por equipo (Bs)").fill("1000");
    await page.getByText(/Subtotal ·.*2\.000,00/).waitFor();
    await open(businesses.appliances, "ventas");
    await button(/Refrigerador/).click();
    await page.getByLabel("EQ-002", { exact: true }).check();
    await button(/^Revisar (venta|compra|cotización|entrada|cambio)$/).click();
    await dialog.getByLabel("Forma de pago").selectOption("qr");
    await dialog.getByRole("checkbox").check();
    await dialog.getByRole("button", { name: "Confirmar venta" }).click();
    await page.getByRole("heading", { name: "Venta confirmada" }).waitFor();
    await revisarTicket("Serie EQ-002", "Garantía declarada hasta");
    await button("Historial de la serie").click();
    await page.getByRole("heading", { name: "Serie EQ-002", exact: true }).waitFor();
    await page.getByText(/Garantía declarada hasta/).waitFor();
    assert.deepEqual(errors, []);
    console.log("Edge a 360 px: lector, cambio y venta por serie, con sus comprobantes, historial y garantía.");
  } finally {
    await browser.close();
  }
}
