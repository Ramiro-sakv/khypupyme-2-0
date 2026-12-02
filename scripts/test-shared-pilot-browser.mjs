import { confirmIdentityByEmail } from "./test-security-fixture.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const origin = "http://127.0.0.1:5283";
const measure = { lengthMicros: 3_048_000_000, thicknessMicros: 50_800_000, widthMicros: 152_400_000 };

export async function checkSharedPilot({ email, password, createBusiness, seed }) {
  const wood = await createBusiness("Sicomoro · Piloto", "timber");
  const shop = await createBusiness("Tienda · Piloto", "convenience");
  const woodCash = await seed(wood, { kind: "open-cash", amountMinor: 100000 });
  const plank = await seed(wood, { kind: "product", name: "Roble de prueba",
    timberProduct: { species: "Roble", superShortMinor: 800, shortMinor: 900, longMinor: 1000 } });
  const timber = (quantity, unitMinor) => ({ productId: plank.entityId, quantity, unitMinor, timber: measure });
  await seed(wood, { kind: "purchase", method: "cash", lines: [timber(2, 5000)] });
  const groceries = await seed(shop, { kind: "product", name: "Jugo de prueba", code: "JU-PR", amountMinor: 500,
    retailProduct: { unit: "piece", boxSize: 1, reorder: 5, trackLots: false } });
  const measured = (quantity, unitMinor) => ({ productId: groceries.entityId, quantity: 1, unitMinor, measure: { unit: "piece", quantity } });
  await seed(shop, { kind: "purchase", method: "transfer", lines: [measured("3", 200)] });
  const { chromium } = await import(pathToFileURL(process.env.KHYPU_TEST_PLAYWRIGHT).href);
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const pc = await desktop.newPage();
    const phone = await mobile.newPage();
    const errors = [];
    for (const page of [pc, phone]) {
      page.setDefaultTimeout(10000);
      page.on("pageerror", (error) => errors.push(error.message));
    }
    for (const context of [desktop, mobile]) {
      const login = await context.request.post(origin + "/api/v1/auth/login", {
        headers: await csrf(context), data: { email, password },
      });
      assert.equal(login.status(), 204);
    }

    await open(pc, wood, "caja");
    await pc.getByText("Efectivo esperado", { exact: true }).waitFor();
    await open(phone, wood, "ventas");
    await phone.getByRole("button", { name: /Roble de prueba/ }).click();
    await phone.getByRole("button", { name: "Elegir medida disponible" }).click();
    await phone.getByRole("button", { name: /^Elegir 2/ }).click();
    await phone.getByRole("button", { name: "Revisar venta", exact: true }).click();
    await phone.getByRole("dialog").getByRole("checkbox").check();
    await phone.getByRole("button", { name: "Confirmar venta", exact: true }).click();
    await phone.getByRole("heading", { name: "Venta confirmada", exact: true }).waitFor();
    const downloadEvent = phone.waitForEvent("download");
    await phone.getByRole("button", { name: "Guardar PDF", exact: true }).click();
    const download = await downloadEvent;
    assert.equal((await readFile(await download.path())).subarray(0, 4).toString(), "%PDF");

    const staleClose = await command(desktop, wood, { kind: "close-cash", sourceId: woodCash.entityId,
      amountMinor: 90000, expectedCashMinor: 90000, note: "Conteo antes de la venta" });
    assert.equal(staleClose.status(), 409);
    await pc.getByRole("button", { name: "Actualizar cifras", exact: true }).click();
    await pc.locator(".cash-status-panel dd").first().filter({ hasText: /1\.000,00/ }).waitFor();
    const concurrent = await Promise.all([desktop, mobile].map((context) =>
      command(context, wood, { kind: "sale", method: "cash", lines: [timber(1, 1000)] })));
    assert.deepEqual(concurrent.map((response) => response.status()).sort(), [200, 409]);
    const current = await get(desktop, wood + "/cash");
    assert.equal(current.session.expectedMinor, 110000);
    assert.deepEqual((await get(mobile, wood + "/cash")).session, current.session);
    await open(pc, wood, "inicio");
    await pc.getByRole("button", { name: /Roble de prueba.*2/ }).click();
    await pc.getByRole("dialog").getByText("Sin stock · 0 piezas", { exact: true }).waitFor();
    await pc.keyboard.press("Escape");
    await open(pc, wood, "inicio");
    await pc.getByRole("button", { name: "Cerrar y conciliar Caja", exact: true }).click();
    await pc.getByLabel("Efectivo contado (Bs)").fill("1099");
    await pc.getByLabel("Motivo de la diferencia").fill("Falta Bs 1 en el conteo de prueba");
    await pc.getByRole("button", { name: "Confirmar cierre", exact: true }).click();
    const approval = pc.getByRole("dialog", { name: "Autorizar corrección" });
    await approval.getByLabel("Motivo de la corrección").fill("Cierre de la prueba en dos dispositivos");
    await confirmIdentityByEmail(approval);
    await pc.getByText("Efectivo contado", { exact: true }).waitFor();
    assert.equal((await get(mobile, wood + "/cash")).session.countedMinor, 109900);

    const sale = await command(mobile, shop, { kind: "sale", method: "qr", lines: [measured("1", 500)] });
    assert.equal(sale.status(), 200, await sale.text());
    await open(pc, shop, "inicio");
    await pc.getByRole("button", { name: /Fichas por reponer/ }).click();
    await pc.getByRole("row", { name: /Jugo de prueba/ }).waitFor();
    assert.equal(await pc.getByLabel("Atención en almacén").inputValue(), "reorder");
    for (const context of [desktop, mobile]) {
      const day = await get(context, shop + "/cash/day");
      assert.deepEqual(day.payments.sort((a, b) => a.method.localeCompare(b.method)), [
        { method: "qr", inMinor: 500, outMinor: 0 }, { method: "transfer", inMinor: 0, outMinor: 600 },
      ]);
      assert.equal(day.result.purchasesMinor, 600);
      assert.equal(day.result.resultMinor, 300);
    }
    await open(phone, shop, "caja");
    const qr = phone.getByRole("row").filter({ has: phone.getByRole("rowheader", { name: "QR", exact: true }) });
    await qr.getByText(/5,00/).first().waitFor();
    await checkReportChart(phone, shop);
    assert.deepEqual(errors, []);
    console.log("Piloto PC y móvil emulado: sesiones independientes, PDF, cierre obsoleto rechazado, última tabla disputada, tareas abiertas y QR/transferencia conciliados.");
  } finally {
    await browser.close();
  }
}

async function checkReportChart(page, scope) {
  const report = await get(page.context(), scope + "/report");
  const dates = report.days.map((day, index) => ({
    ...day,
    salesMinor: index === 2 ? 170_000 : index === 3 ? -1500 : 0,
    expensesMinor: index === 2 ? 3_500_000 : 0,
    purchasesMinor: index === 2 ? 8_520_000 : 0,
  }));
  await page.route("**" + scope + "/report*", (route) => route.fulfill({ json: { ...report, days: dates } }));
  await open(page, scope, "informes");
  const chart = page.locator(".report-chart");
  const curves = chart.getByRole("button", { name: "Líneas curvas" });
  assert.equal(await curves.getAttribute("aria-pressed"), "true");
  await chart.getByLabel("Mostrar compras de mercadería").check();
  assert.equal(await chart.locator(".report-curves path").count(), 3);
  await chart.getByRole("button", { name: "Barras", exact: true }).click();
  assert.ok(await chart.locator(".report-bar").count());
  assert.equal(await chart.locator(".report-curves").count(), 0);
  await curves.click();
  await chart.getByLabel("Mostrar gastos operativos").uncheck();
  await chart.getByLabel("Mostrar compras de mercadería").uncheck();
  assert.equal(await chart.locator(".report-curves path").count(), 1);
  await chart.locator(".report-bar-group").nth(3).focus();
  await chart.getByRole("region", { name: "Importes seleccionados" }).getByText(/-.*15,00/).first().waitFor();
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const axis = await chart.locator(".report-axis span").evaluateAll((labels) =>
      labels.map((label) => label.getBoundingClientRect()).sort((a, b) => a.top - b.top)
        .every((bounds, index, ordered) => index === 0 || bounds.top >= ordered[index - 1].bottom));
    assert.equal(axis, true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  await chart.getByText("Ver cifras completas por día").click();
  await chart.getByRole("region", { name: "Cifras diarias en bolivianos" }).waitFor();
  console.log("Curvas, barras, filtros, devolución negativa y etiquetas sin superposición a 360, 768 y 1440 px.");
}

async function csrf(context) {
  return { "X-CSRF-TOKEN": (await get(context, "/api/v1/auth/csrf")).token };
}

async function get(context, path) {
  const response = await context.request.get(origin + path);
  assert.equal(response.status(), 200, path);
  return response.json();
}

async function open(page, scope, view) {
  const context = page.context();
  const response = await context.request.put(origin + scope.replace(/\/commerce$/, "/selection"), { headers: await csrf(context) });
  assert.equal(response.status(), 204);
  await page.goto(origin + "/?vista=" + view);
}

async function command(context, scope, fields) {
  return context.request.post(origin + scope + "/commands", {
    headers: await csrf(context), data: { operationId: randomUUID(), ...fields },
  });
}
