const sensitive = new Set(["return", "exchange", "void-expense", "void-debt", "cash-adjust", "stock-in", "stock-loss", "inspection",
  "hold-lot", "release-lot", "discard-lot", "open-cement"]);

export async function authorizeFixture(base, path, method, body, headers, password, request) {
  const business = method === "POST" && /^\/api\/v1\/businesses\/([a-f0-9-]+)\/commerce\/commands$/.exec(path);
  if (!business || !body?.operationId) return;
  if (!(sensitive.has(body.kind) || (["product", "customer"].includes(body.kind) && body.entityId))) {
    if (body.kind !== "close-cash") return;
    const { session } = await request(path.replace(/\/commands$/, "/cash"), 200);
    if (!session || session.id !== body.sourceId || session.closedAt || session.expectedMinor === body.amountMinor) return;
  }
  const approval = await fetch(base + "/api/v1/security/proof", { method: "POST", headers, body: JSON.stringify({
    id: body.operationId, businessId: business[1], purpose: "correction", command: body, reason: "Regresión de prueba", password,
  }) });
  // La ejecución verifica el error esperado de cada prueba, incluso al intentar reutilizar el ID en otro ámbito.
  await approval.arrayBuffer();
}
import { readdirSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";


export function readSecurityCode(email, purpose = "security-identity") {
  const mailbox = process.env.Email__MailboxPath;
  for (const name of readdirSync(mailbox).filter((file) => file.endsWith(".json"))) {
    const path = join(mailbox, name);
    const message = JSON.parse(readFileSync(path, "utf8"));
    if (message.email === email && message.purpose === purpose) {
      unlinkSync(path);
      return message.code;
    }
  }
  throw new Error("El buzón de prueba no recibió el código de identidad.");
}

export async function confirmIdentityByEmail(dialog) {
  const page = dialog.page();
  const session = await (await page.request.get(new URL("/api/v1/auth/session", page.url()).href)).json();
  const send = dialog.getByRole("button", { name: "Enviarme un código de identidad", exact: true });
  await send.click();
  const code = dialog.getByLabel("Código de identidad");
  await code.waitFor();
  await code.fill(readSecurityCode(session.email));
  await dialog.getByRole("button", { name: "Confirmar identidad", exact: true }).click();
}
