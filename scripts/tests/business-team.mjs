import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { activateBusiness } from "./fixtures/billing.mjs";
import { readSecurityCode } from "./fixtures/security.mjs";

const base = "http://127.0.0.1:5183";
const auth = "/api/v1/auth";
const businesses = "/api/v1/businesses";
const security = "/api/v1/security";
const password = "Contraseña ficticia del equipo 2026!";
const suffix = randomUUID();
const addresses = ["dueno", "caja", "almacen"].map((prefix) => prefix + "-" + suffix + "@example.test");
const { owner: databasePassword } = JSON.parse(readFileSync(0, "utf8"));

function client() {
  const jar = new Map();
  return async function request(path, expected, method = "GET", body) {
    const headers = new Headers();
    if (method !== "GET") {
      headers.set("X-CSRF-TOKEN", (await request(auth + "/csrf", 200)).token);
      headers.set("Content-Type", "application/json");
    }
    headers.set("Cookie", [...jar].map(([name, value]) => name + "=" + value).join("; "));
    const response = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const header of response.headers.getSetCookie()) {
      const pair = header.split(";")[0];
      const index = pair.indexOf("=");
      jar.set(pair.slice(0, index), pair.slice(index + 1));
    }
    const data = response.headers.get("content-type")?.includes("json") ? await response.json() : null;
    assert.equal(response.status, expected, method + " " + path + (data?.detail ? " · " + data.detail : ""));
    return data;
  };
}

const [owner, cashier, warehouse] = addresses.map(client);
const shop = businesses + "/" + randomUUID();
const other = businesses + "/" + randomUUID();
const scope = shop + "/commerce";
const send = (request, kind, body = {}, expected = 200, operationId = randomUUID()) =>
  request(scope + "/commands", expected, "POST", { operationId, kind, ...body });

try {
  for (const [index, request] of [owner, cashier, warehouse].entries()) {
    const email = addresses[index];
    await request(auth + "/register/code", 204, "POST", { email });
    await request(auth + "/register", 204, "POST", { email, password, code: readSecurityCode(email, "registration") });
    await request(auth + "/login", 204, "POST", { email, password });
  }
  for (const [path, name] of [[shop, "Negocio con equipo"], [other, "Negocio separado"]])
    await owner(businesses, 200, "POST", { id: path.split("/").at(-1), name, industry: "grocery" });
  await activateBusiness(owner, shop);
  const product = (await send(owner, "product", { name: "Artículo QA", code: "EQUIPO-QA", amountMinor: 1000 })).entityId;
  const opening = await send(owner, "open-cash", { amountMinor: 10000 });
  const purchase = await send(owner, "purchase", { method: "cash", lines: [{ productId: product, quantity: 5, unitMinor: 200 }] });
  assert.equal((await cashier(shop, 404)), null);
  await owner(shop + "/team", 204, "PUT", { email: addresses[1], role: "cashier" });
  await owner(shop + "/team", 204, "PUT", { email: addresses[2], role: "warehouse" });
  await owner(other + "/team", 204, "PUT", { email: addresses[1], role: "warehouse" });
  const respaldo = "/purchases/" + purchase.entityId + "/supplier-files";
  const factura = { contenido: Buffer.from("<facturaDePrueba/>").toString("base64") };
  await owner(scope + respaldo + "/xml", 204, "PUT", factura);
  assert.equal((await owner(scope + respaldo, 200))[0].formato, "xml");
  await owner(other + "/commerce" + respaldo + "/xml", 404);
  await cashier(scope + respaldo + "/xml", 403);
  await warehouse(scope + respaldo, 403);
  await warehouse(scope + respaldo + "/xml", 404, "PUT", factura);
  assert.equal((await owner(shop + "/team", 200)).length, 2);
  assert.equal((await cashier(shop, 200)).role, "cashier");
  assert.equal((await cashier(other, 200)).role, "warehouse");
  await cashier(shop + "/selection", 204, "PUT");
  assert.equal((await cashier(businesses + "/last", 200)).business.id, shop.split("/").at(-1));
  assert.equal((await cashier(businesses, 200)).items.length, 2);
  await warehouse(other, 404);
  await cashier(shop + "/team", 404);
  await cashier(shop + "/settings", 404, "PUT", { businessId: shop.split("/").at(-1), city: "Prueba" });
  await cashier(shop + "/plan", 404);
  for (const path of ["/report", "/export", "/audit", "/cash/day"])
    await cashier(scope + path, 403);
  await cashier(scope + "/documents/" + purchase.entityId, 404);
  assert.equal((await cashier(scope + "/products/" + product, 200)).valueMinor, 0);
  assert.equal((await cashier(scope + "/products?inventoryValue=true", 200)).items[0].estimatedSaleMinor, null);
  assert.equal((await warehouse(scope + "/warehouse", 200)).items[0].product.valueMinor, 0);

  const saleInput = { method: "cash", lines: [{ productId: product, quantity: 1, unitMinor: 1000 }] };
  await send(cashier, "sale", { ...saleInput, discountMinor: 101 }, 400);
  const operationId = randomUUID();
  const sold = await send(cashier, "sale", saleInput, 200, operationId);
  assert.deepEqual(await send(cashier, "sale", saleInput, 200, operationId), sold);
  assert.equal((await cashier(scope + "/documents/" + sold.entityId, 200)).lines[0].costMinor, 0);
  assert.deepEqual((await cashier(scope + "/history", 200)).items.map((item) => item.id), [sold.entityId]);
  await send(cashier, "return", { sourceId: sold.entityId, note: "Acción del dueño" }, 403);
  await send(cashier, "close-cash", { sourceId: opening.entityId, amountMinor: 9900 }, 403);
  await send(warehouse, "sale", saleInput, 403);
  await send(warehouse, "purchase", { method: "cash", lines: saleInput.lines }, 403);
  await send(warehouse, "purchase", { method: "transfer", lines: [{ ...saleInput.lines[0], quantity: 3, unitMinor: 250 }] });
  assert.equal((await owner(scope + "/products/" + product, 200)).stock, 7);
  assert.equal((await owner(scope + "/cash", 200)).session.expectedMinor, 10000);
  assert.deepEqual((await owner(shop + "/team/activity", 200)).items.map((item) => item.email).sort(), addresses.slice(1).sort());
  const assigned = (await owner(shop + "/team", 200)).find((item) => item.email === addresses[1]);
  await owner(shop + "/team/" + assigned.accountId, 204, "DELETE");
  await cashier(shop, 404);
  await cashier(scope + "/history", 404);
  await send(cashier, "sale", saleInput, 404);
  assert.equal((await cashier(businesses + "/last", 200)).business, null);
  assert.equal((await owner(shop + "/team/activity", 200)).items.length, 2);
  console.log("Puestos por negocio, permisos en la API, registro del actor, ventas, compras y revocación comprobados.");

  const proof = { id: randomUUID(), purpose: "revoke-sessions" };
  await owner(security + "/proof", 200, "POST", { ...proof, sendCode: true });
  await owner(security + "/proof", 429, "POST", { ...proof, sendCode: true });
  const code = readSecurityCode(addresses[0]);
  const incorrect = code === "00000" ? "11111" : "00000";
  await owner(security + "/proof", 400, "POST", { ...proof, code: incorrect });
  assert.equal((await owner(security + "/proof", 200, "POST", { ...proof, code })).stage, "approved");
  await owner(security + "/account/revoke", 204, "POST", { id: proof.id });
  await owner(auth + "/login", 204, "POST", { email: addresses[0], password });
  await owner(security + "/proof", 409, "POST", { ...proof, code });
  if (process.env.KHYPU_TEST_PLAYWRIGHT) {
    await checkBrowser();
    console.log("Ajuste de caja en Edge con código pegado y sin campo de contraseña.");
  }
  console.log("Código del buzón, rechazo de código incorrecto, espera para reenvío y consumo comprobados.");
} finally {
  const emails = addresses.map((value) => "upper('" + value + "')").join(",");
  const cleanup = 'DELETE FROM khypupyme."AspNetUsers" WHERE "NormalizedEmail" IN (' + emails +
    '); DELETE FROM khypupyme.email_challenges WHERE "Email" IN (' + emails + ");";
  execFileSync(process.env.KHYPU_TEST_PSQL, ["-X", "-w", "-h", "127.0.0.1", "-p", process.env.KHYPU_TEST_PG_PORT ?? "5432", "-U", "khypupyme2_test_owner", "-d",
    "khypupyme2_test", "-v", "ON_ERROR_STOP=1", "-c", cleanup],
  { env: { ...process.env, PGPASSWORD: databasePassword }, stdio: ["ignore", "ignore", "pipe"] });
}

async function checkBrowser() {
  const { chromium } = await import(pathToFileURL(process.env.KHYPU_TEST_PLAYWRIGHT).href);
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const origin = "http://127.0.0.1:5283";
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const token = async () => ({ "X-CSRF-TOKEN": (await (await page.request.get(origin + auth + "/csrf")).json()).token });
    const login = async (email) => assert.equal((await page.request.post(origin + auth + "/login",
      { headers: await token(), data: { email, password } })).status(), 204);
    await login(addresses[0]);
    assert.equal((await page.request.put(origin + shop + "/selection", { headers: await token() })).status(), 204);
    await page.goto(origin + "/?vista=configuracion");
    await page.getByRole("heading", { name: "Equipo del negocio", exact: true }).waitFor();
    await page.getByRole("rowheader", { name: addresses[2], exact: true }).first().waitFor();
    await page.goto(origin + "/?vista=caja");
    await page.getByText("Aporte o retiro de efectivo", { exact: true }).click();
    await page.getByLabel("Importe (Bs)", { exact: true }).fill("1");
    await page.getByLabel("Motivo", { exact: true }).fill("Prueba de confirmación por código");
    await page.getByRole("button", { name: "Confirmar ajuste", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Autorizar corrección", exact: true });
    await dialog.getByLabel("Motivo de la corrección").fill("Prueba de navegador");
    assert.equal(await dialog.locator('input[type="password"]').count(), 0);
    await dialog.getByRole("button", { name: "Enviarme un código de identidad", exact: true }).click();
    const input = dialog.getByLabel("Código de identidad");
    await input.waitFor();
    const code = readSecurityCode(addresses[0]);
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    await page.evaluate((text) => navigator.clipboard.writeText(text), code);
    await input.press("Control+v");
    assert.equal((await input.inputValue()) === code, true, "El navegador debe permitir pegar el código.");
    await dialog.getByRole("button", { name: "Confirmar identidad", exact: true }).click();
    await page.getByRole("heading", { name: /confirmad[oa]/ }).waitFor();
    assert.equal((await owner(scope + "/cash", 200)).session.expectedMinor, 10100);
  } finally { await browser.close(); }
}
