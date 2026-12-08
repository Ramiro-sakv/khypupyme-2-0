// Relaciona comandos comerciales con la revisión de identidad y una descripción de lo que se va a autorizar.

import { get } from "../infraestructura/clienteApi";
import { bob, nombreComprobante } from "../operaciones/modelos";
import type { CashStatus, Command } from "../operaciones/modelos";

const protectedKinds = new Set(["return", "exchange", "void-expense", "void-debt", "cash-adjust", "stock-in", "stock-loss", "inspection",
  "hold-lot", "release-lot", "discard-lot", "open-cement", "configure-business"]);

// Determina cuándo abrir el diálogo antes del envío. Algunas acciones necesitan consultar la situación registrada, como un cierre de Caja.
export async function requiereConfirmarIdentidad(command: Command, ruta: string) {
  if (protectedKinds.has(command.kind) || (command.kind === "advance-work" && command.workState === "cancelled") || ((command.kind === "product" || command.kind === "customer") && command.entityId)) return true;
  if (command.kind !== "close-cash") return false;
  const { session } = await get<CashStatus>(ruta + "/cash");
  if (session && !session.closedAt && session.id === command.sourceId &&
    command.expectedCashMinor != null && command.expectedCashMinor !== session.expectedMinor)
    throw new Error("El efectivo esperado cambió. Actualiza las cifras y revisa el conteo antes de cerrar.");
  return !!session && !session.closedAt && session.id === command.sourceId && session.expectedMinor !== command.amountMinor;
}

// Resume el negocio y la acción para que la persona pueda comprobar qué está autorizando.
export function efectoCorreccion(negocio: string, command: Command) {
  const label = command.kind === "product" ? "Edición de ficha de producto" : command.kind === "customer" ? "Edición de cliente" :
    command.kind === "close-cash" ? "Cierre con diferencia de efectivo" :
    command.kind === "advance-work" && command.workState === "cancelled" ? "Cancelación de cita" : nombreComprobante(command.kind);
  const policy = command.policy;
  const detail = policy && [
    "Descuento máximo " + policy.maxDiscountPercent + "%",
    "Cotizaciones de " + policy.quoteDays + " días",
    policy.allowNewCredit ? "Fiados nuevos permitidos" : "Fiados nuevos desactivados",
    "Forma de pago inicial " + (policy.defaultPayment === "cash" ? "Efectivo" : policy.defaultPayment === "qr" ? "QR" : "Transferencia"),
    "Aviso de lotes de " + policy.lotAlertDays + " días",
  ].join(" · ");
  return [negocio, label, detail, command.name, command.code, command.serial,
    (command.sourceId || command.workLink?.id || (command.entityId && !command.name)) && "Registro " + (command.sourceId ?? command.workLink?.id ?? command.entityId),
    command.amountMinor != null && bob(command.amountMinor),
    command.lines?.length && command.lines.length + (command.lines.length === 1 ? " línea afectada" : " líneas afectadas")].filter(Boolean).join(" · ");
}
