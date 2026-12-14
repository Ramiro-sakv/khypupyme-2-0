import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";

const origen = "http://127.0.0.1:5182";
const rutaAcceso = "/api/v1/auth";
const rutaNegocios = "/api/v1/businesses";
const correo = process.env.KHYPU_DEMO_EMAIL;
const contrasena = process.env.KHYPU_DEMO_PASSWORD;
const buzon = join(process.env.LOCALAPPDATA, "KhypuPyme2.0", "mailbox");
const cookiesSesion = new Map();

async function activarPlanDeEjemplo(rutaNegocio) {
  const intento = await solicitar(rutaNegocio + "/plan/attempts", 200, "POST",
    { id: randomUUID(), planId: "30-days", cardId: "demo-visa" });
  const resultado = await solicitar(rutaNegocio + "/plan/attempts/" + intento.id, 200, "POST", { action: "confirm" });
  if (resultado.state !== "approved") throw new Error("No se pudo activar el plan de demostración.");
}

if (!correo || !/^recorridos-[a-z0-9]+@khypupyme\.test$/.test(correo) || !contrasena || contrasena.length < 12) {
  throw new Error("Usa una cuenta nueva recorridos-…@khypupyme.test y una contraseña local de al menos doce caracteres.");
}

async function solicitar(ruta, esperado, metodo = "GET", cuerpo) {
  const cabeceras = new Headers();
  if (metodo !== "GET") {
    cabeceras.set("X-CSRF-TOKEN", (await solicitar(rutaAcceso + "/csrf", 200)).token);
    cabeceras.set("Content-Type", "application/json");
  }
  if (cookiesSesion.size) cabeceras.set("Cookie", [...cookiesSesion].map(([key, value]) => key + "=" + value).join("; "));
  const respuesta = await fetch(origen + ruta, {
    method: metodo, headers: cabeceras, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo), redirect: "error",
  });
  for (const cookieSesion of respuesta.headers.getSetCookie()) {
    const par = cookieSesion.split(";")[0];
    const indiceIgual = par.indexOf("=");
    cookiesSesion.set(par.slice(0, indiceIgual), par.slice(indiceIgual + 1));
  }
  const resultado = respuesta.headers.get("content-type")?.includes("json") ? await respuesta.json() : null;
  if (respuesta.status !== esperado) throw new Error(metodo + " " + ruta + " respondió " + respuesta.status + " · " + (resultado?.detail ?? ""));
  return resultado;
}

function codigoRegistro() {
  for (const archivo of readdirSync(buzon).filter((name) => name.endsWith(".json"))) {
    const ruta = join(buzon, archivo);
    const mensaje = JSON.parse(readFileSync(ruta, "utf8"));
    if (mensaje.email !== correo || mensaje.purpose !== "registration") continue;
    unlinkSync(ruta);
    return mensaje.code;
  }
  throw new Error("El buzón local no recibió el código de la cuenta de ejemplo.");
}

const fecha = (desplazamiento) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/La_Paz" }).format(Date.now() + desplazamiento * 86_400_000);
const lineaComercial = (productId, quantity, unitMinor, detalles) => ({ productId, quantity, unitMinor, ...detalles });
const lineaMedida = (productId, quantity, unit, unitMinor, lot, expiresOn) =>
  lineaComercial(productId, 1, unitMinor, { measure: { quantity: String(quantity), unit, lot, expiresOn } });
const fichaMinorista = (unit, boxSize, reorder, trackLots = false, rollLength) =>
  ({ retailProduct: { unit, boxSize, reorder, trackLots, rollLength } });

function operaciones(id) {
  const ambito = rutaNegocios + "/" + id + "/commerce";
  const consultar = (ruta) => solicitar(ambito + ruta, 200);
  async function enviar(kind, datos) {
    const operationId = randomUUID();
    const resultado = await solicitar(ambito + "/commands", 200, "POST", { operationId, kind, ...datos });
    await solicitar(ambito + "/commands/" + operationId + "/ack", 204, "POST");
    return resultado.entityId;
  }
  let consecutivoProducto = 0;
  const crearProducto = (name, amountMinor, campos) => enviar("product", { name, code: "DEMO-" + (++consecutivoProducto), amountMinor, ...campos });
  const comprar = (...lines) => enviar("purchase", { method: "transfer", lines });
  const vender = (...lines) => enviar("sale", { method: "qr", lines });
  const crearCliente = () => enviar("customer", { name: "Cliente de ejemplo" });
  const work = (customerId, title, campos) => enviar("save-work", { customerId, work: { title, day: fecha(0), ...campos } });
  const crearServicio = (name, amountMinor) => crearProducto(name, amountMinor, { serviceProduct: true });
  async function avanzarTrabajo(workId, workState, note) {
    const guardado = await consultar("/work/" + workId);
    return enviar("advance-work", { workState, workLink: { id: workId, revision: guardado.revision }, note });
  }
  return { consultar, crearProducto, comprar, vender, enviar, crearCliente, work, crearServicio, avanzarTrabajo };
}

const ejemplos = {
  async grocery({ crearProducto, comprar, vender }) {
    const producto = await crearProducto("Leche entera 1 L", 900, fichaMinorista("piece", 12, 8, true));
    await comprar(lineaMedida(producto, 1, "box", 7200, "L-CERCANO", fecha(4)), lineaMedida(producto, 1, "box", 7200, "L-VENCIDO", fecha(-2)));
    await vender(lineaMedida(producto, 2, "piece", 900));
  },
  async beverages({ crearProducto, comprar, enviar, crearCliente }) {
    const producto = await crearProducto("Gaseosa retornable", 750, fichaMinorista("piece", 12, 12));
    await comprar(lineaMedida(producto, 4, "box", 6000));
    const typeId = await enviar("container-stock", { name: "Botella retornable", stockQuantity: 48 });
    const customerId = await crearCliente();
    await enviar("sale", { method: "qr", customerId, lines: [lineaMedida(producto, 6, "piece", 750)],
      containers: [{ typeId, delivered: 6, returned: 0 }] });
  },
  async cosmetics({ crearProducto, comprar }) {
    const producto = await crearProducto("Labial Rosa 04", 4200, { ...fichaMinorista("piece", 1, 3, true),
      cosmeticProduct: { brand: "Marca de ejemplo", presentation: "3 g", tone: "Rosa 04", afterOpeningMonths: 12 } });
    await comprar(lineaMedida(producto, 8, "piece", 2500, "C-01", fecha(9)));
  },
  async pets({ crearProducto, comprar, vender }) {
    const producto = await crearProducto("Alimento adulto a granel", 1850, fichaMinorista("kg", 1, 3, true));
    await comprar(lineaMedida(producto, 15, "kg", 1250, "BOLSA-A", fecha(40)));
    await vender(lineaMedida(producto, 1.5, "kg", 1850, "BOLSA-A"));
  },
  async footwear({ crearProducto, comprar, vender }) {
    const variant = (size) => ({ apparelProduct: { model: "Andino", size, color: "Negro" } });
    const producto = await crearProducto("Zapato Andino", 15900, variant("40"));
    await crearProducto("Zapato Andino", 15900, variant("41"));
    const other = await crearProducto("Zapato Andino", 15900, variant("42"));
    await comprar(lineaComercial(producto, 3, 8200), lineaComercial(other, 1, 8200));
    await vender(lineaComercial(producto, 1, 15900));
  },
  async electronics({ crearProducto, comprar, vender }) {
    const unit = await crearProducto("Tableta de demostración", 89000, { equipmentProduct: { warrantyMonths: 12 } });
    const accessory = await crearProducto("Cable USB-C", 2500);
    await comprar(lineaComercial(unit, 2, 52000, { serials: ["DEMO-EL-01", "DEMO-EL-02"] }), lineaComercial(accessory, 12, 1250));
    await vender(lineaComercial(unit, 1, 89000, { serials: ["DEMO-EL-01"] }), lineaComercial(accessory, 1, 2500));
  },
  async hardware({ crearProducto, comprar, vender }) {
    const cable = await crearProducto("Cable flexible 4 mm²", 725, { ...fichaMinorista("m", 1, 8, false, 50),
      detailProduct: { reference: "CF-4", measure: "4 mm²", shelf: "A-03" } });
    await comprar(lineaMedida(cable, 2, "roll", 24000));
    await vender(lineaMedida(cable, 12.5, "m", 725));
  },
  async spareParts({ crearProducto, comprar }) {
    const filter = await crearProducto("Filtro de aceite", 6500, { detailProduct: { reference: "OEM-001", measure: "Rosca M20", shelf: "B-04" },
      partsProduct: { equivalents: ["EQ-100"], compatibility: [{ brand: "Toyota", model: "Hilux", fromYear: 2010, toYear: 2015, confirmed: true }] } });
    await comprar(lineaComercial(filter, 5, 3200));
  },
  async stationery({ crearProducto, comprar }) {
    const notebook = await crearProducto("Cuaderno cuadriculado", 1250);
    await comprar(lineaComercial(notebook, 20, 650));
    await crearProducto("Impresión A4 blanco y negro", 50, { printingProduct: { paperSize: "A4", color: "bw" } });
  },
  async furniture({ crearProducto, comprar, vender, enviar }) {
    const desk = await crearProducto("Escritorio 90 cm", 45000, { furnitureProduct: { widthCm: 90, depthCm: 50, heightCm: 75 } });
    await comprar(lineaComercial(desk, 5, 23500));
    const sourceId = await vender(lineaComercial(desk, 1, 45000));
    await enviar("schedule-delivery", { sourceId, delivery: { mode: "pickup", day: fecha(0) } });
    await enviar("prepare-delivery", { sourceId });
  },
  async ceramics({ crearProducto, comprar }) {
    const tile = await crearProducto("Revestimiento Arena", 2150,
      { ...fichaMinorista("piece", 6, 12), tileProduct: { boxArea: 1.44, tone: "Arena", caliber: "C1" } });
    await comprar(lineaMedida(tile, 15, "box", 8400));
  },
  async cement({ crearProducto, comprar }) {
    const producto = await crearProducto("Cemento de demostración 50 kg", 7900,
      { ...fichaMinorista("piece", 1, 3, true), cementProduct: { bagKg: 50, bulkPriceMinor: 200 } });
    await comprar(lineaMedida(producto, 12, "piece", 6200, "LOT-50"));
  },
  async beauty({ crearServicio, work, crearCliente }) {
    const serviceId = await crearServicio("Corte y lavado", 4500);
    const customerId = await crearCliente();
    await work(customerId, "Corte y lavado por la mañana", { serviceId, startMinute: 600, duration: 40 });
    await work(customerId, "Cita de la próxima semana", { day: fecha(3), serviceId, startMinute: 660, duration: 40 });
  },
  async cleaning({ work, crearCliente }) {
    await work(await crearCliente(), "Limpieza de oficina", { address: "Calle de ejemplo 25", budgetMinor: 18000,
      details: { tasks: "Pisos, vidrios y recepción", plannedMaterials: "Dos paños y un limpiador" } });
  },
  async professional({ work, crearCliente, avanzarTrabajo }) {
    const id = await work(await crearCliente(), "Informe de inventario", { day: fecha(3), budgetMinor: 34000,
      details: { deliverables: "Informe y resumen para presentar" } });
    await avanzarTrabajo(id, "approved");
  },
  async repair({ work, crearCliente, avanzarTrabajo }) {
    const id = await work(await crearCliente(), "Revisión de teléfono", { budgetMinor: 12000,
      details: { equipment: "Teléfono de ejemplo", accessories: "Funda", fault: "No retiene carga", diagnosis: "Batería degradada" } });
    await avanzarTrabajo(id, "diagnosed");
    await avanzarTrabajo(id, "approved");
    await avanzarTrabajo(id, "working");
    await avanzarTrabajo(id, "waiting-parts", "Batería del modelo pendiente");
  },
  async crafts({ work, crearCliente, crearProducto, comprar }) {
    const producto = await crearProducto("Canasta terminada", 6500);
    await comprar(lineaComercial(producto, 3, 3800));
    await work(await crearCliente(), "Canasta personalizada", { day: fecha(4), budgetMinor: 8500,
      details: { specifications: "Fibras naturales, mango doble y cinta azul" } });
  },
};

await solicitar(rutaAcceso + "/register/code", 204, "POST", { email: correo });
await solicitar(rutaAcceso + "/register", 204, "POST", { email: correo, code: codigoRegistro(), password: contrasena });
await solicitar(rutaAcceso + "/login", 204, "POST", { email: correo, password: contrasena });
const industries = await solicitar(rutaNegocios + "/industries", 200);
for (const [industry, example] of Object.entries(ejemplos)) {
  const id = randomUUID();
  const name = "Demo · " + industries.find((producto) => producto.id === industry).name;
  await solicitar(rutaNegocios, 200, "POST", { id, industry, name });
  await activarPlanDeEjemplo(rutaNegocios + "/" + id);
  await example(operaciones(id));
  console.log(industry + " preparado");
}
console.log("Ingreso confirmado y " + Object.keys(ejemplos).length + " negocios ficticios preparados.");
