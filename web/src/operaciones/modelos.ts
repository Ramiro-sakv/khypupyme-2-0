// Tipos comerciales y funciones compartidas de formato. La API trabaja con centavos y la interfaz presenta los importes en bolivianos.

import type { components } from "../api/schema";
import { apiNegocios } from "../negocios/modelos";

type Schema = components["schemas"];
export type Command = Schema["CommerceCommand"];
export type CommandInput = Omit<Command, "operationId">;
export type CommandResult = Schema["CommandResult"];
export type CommandLine = Schema["CommandLine"];
export type Product = Schema["ProductInfo"];
export type Customer = Schema["CustomerInfo"];
export type CashStatus = Schema["CashStatus"];
export type EntryInfo = Schema["EntryInfo"];
export type EntryDocument = Schema["EntryDocument"];
export type Receivable = Schema["ReceivableInfo"];
export type Report = Schema["CommerceReport"];
// Calcula el resultado con las cifras operativas. Las compras se muestran como valor de mercadería adquirida y se registran separadas del costo de lo vendido.
export const resultadoInforme = (day: Report["totals"]) =>
  day.resultMinor ?? day.salesMinor - day.costMinor - day.expensesMinor - day.lossesMinor;
export type Page<T> = { items: T[]; hasMore: boolean };

// El negocio de práctica usa otra ruta. Elegirla aquí permite reutilizar las pantallas del negocio habitual con su espacio de ejercicio.
export const rutaComercial = (id: string, practice?: boolean) => apiNegocios + "/" + id + (practice ? "/practice-commerce" : "/commerce");
export const limiteMonetario = 1_000_000_000_000;
const currency = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
export const bob = (minor: number) => currency.format(minor / 100);
// El estimado de existencias puede superar el rango exacto de JavaScript. Conserva los centavos al formatear.
export function valorDeVenta(minor?: string | null) {
  if (minor == null) return "—";
  const importe = BigInt(minor);
  const cents = (importe % 100n).toString().padStart(2, "0");
  return currency.formatToParts(importe / 100n).map(({ type, value: valor }) => type === "fraction" ? cents : valor).join("");
}
export const importeEditable = (minor: number) => (minor / 100).toFixed(2);
// Convierte la captura a centavos. Por ejemplo, Bs 15.000,00 se muestra con formato local, pero el valor que viaja después de capturar el importe son 1500000 centavos.
export function leerImporte(texto: string): number | null {
  const match = /^(\d{1,11})(?:[.,](\d{1,2}))?$/.exec(texto.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents <= limiteMonetario ? cents : null;
}

export const methods = {
  cash: "Efectivo", qr: "QR", transfer: "Transferencia", credit: "Fiado",
} as const;
export type Method = keyof typeof methods;
export const etiquetaFormaPago = (metodo: string | null) => metodo ? methods[metodo as Method] ?? metodo : "—";

const documentNames: Record<string, string> = {
  "configure-business": "Configuración del negocio",
  "save-work": "Registro de agenda u orden", "advance-work": "Actualización de estado", "repair-receipt": "Constancia de recepción",
  "work-receipt": "Constancia de trabajo", "delivery-receipt": "Constancia de despacho",
  "open-cement": "Apertura de bolsas",
  sale: "Venta", purchase: "Compra", quote: "Cotización", return: "Devolución", expense: "Gasto",
  "void-expense": "Anulación de gasto", collect: "Cobro de fiado", "stock-loss": "Pérdida de inventario",
  "open-cash": "Apertura de caja", "close-cash": "Cierre de caja",
  "cash-adjust": "Ajuste de caja", "stock-in": "Entrada manual de inventario",
  "manual-debt": "Fiado manual", "void-debt": "Anulación de fiado manual",
  "prepare-delivery": "Entrega preparada", "cancel-delivery": "Entrega cancelada",
  warranty: "Reclamo de garantía",
  exchange: "Cambio de prenda", inspection: "Inspección",
  containers: "Movimiento de envases", "container-stock": "Entrada de envases",
  "hold-lot": "Lote apartado", "release-lot": "Lote liberado", "discard-lot": "Baja de lote",
};
export const nombreComprobante = (kind: string) => documentNames[kind] ?? kind;
export const esComprobanteOperativo = (kind: string) => ["repair-receipt", "work-receipt", "delivery-receipt"].includes(kind);
export function importeComprobante(document: EntryDocument) {
  if (document.kind === "open-cement") return { label: "Valor transferido", minor: document.lines[0]?.subtotalMinor ?? 0 };
  return { label: document.kind === "exchange" ? "Diferencia cobrada (+) o devuelta (−)" : "Total confirmado", minor: document.totalMinor };
}
export const etiquetaFecha = (day: string) => new Intl.DateTimeFormat("es-BO", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
}).format(new Date(day + "T00:00:00Z"));
// Usa el huso de Bolivia al mostrar el instante, para que el usuario lea la fecha que corresponde a su jornada de trabajo.
export const timestamp = (instant: string) => new Intl.DateTimeFormat("es-BO", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/La_Paz",
}).format(new Date(instant));
