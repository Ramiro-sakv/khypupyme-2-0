// Convierte entre presentaciones del catálogo y la unidad de stock. También interpreta el detalle comercial que se presenta en historiales y PDF.

import type { components } from "../../api/schema";
import type { EntryDocument, Product } from "../../operaciones/modelos";
import { etiquetaFecha } from "../../operaciones/modelos";
import { textoEspecialidad } from "../especialidades/detalles";

type Schema = components["schemas"];
export type PerfilMinorista = Schema["RetailProfile"];
export type Measure = Schema["RetailInput"];
export type Serial = Schema["SerialInfo"];
export type Lot = Schema["LotInfo"];
export type PendientesTienda = Schema["StoreAttention"];

export const etiquetasUnidades: Readonly<Record<string, string>> = {
  piece: "unidad", box: "caja", g: "g", kg: "kg", lb: "lb", ml: "mL", l: "L", m: "m", roll: "rollo", face: "cara impresa",
};
const factors: Readonly<Record<string, bigint>> = {
  piece: 100_000n, g: 100_000n, kg: 100_000_000n, lb: 45_359_237n, ml: 100_000n, l: 100_000_000n, m: 100_000n,
};
const quantityFormat = new Intl.NumberFormat("es-BO", { maximumFractionDigits: 8 });
export const etiquetaCantidad = (cantidad: number) => quantityFormat.format(cantidad);
export const unidadBase = (unidad: string) => unidad === "m" || unidad === "roll" ? "m" :
  unidad === "piece" || unidad === "box" ? "unidad" : ["ml", "l"].includes(unidad) ? "mL" : "g";
export const desdeUnidadBase = (cantidad: number, unidad: string) => cantidad / (Number(factors[unidad]) / 100_000);

export function unidadesMinoristas(profile: PerfilMinorista, buying: boolean, mixed?: boolean, boxSale?: boolean) {
  if (profile.unit === "piece") return (buying || mixed || boxSale) && profile.boxSize > 1 ? ["box", "piece"] : ["piece"];
  if (profile.unit === "m") return buying ? ["roll", "m"] : ["m"];
  return unidadBase(profile.unit) === "g" ? ["g", "kg", "lb"] : ["ml", "l"];
}

// Calcula el equivalente y, si se dispone del precio, el importe. Dos cajas de 24 representan 48 unidades aunque se capturen como dos cajas.
export function previsualizarMedida(cantidad: string, unidad: string, profile: PerfilMinorista, buying: boolean, minor: number | null,
  loose?: number | null, mixed?: boolean, boxSale?: boolean) {
  const match = /^(\d{1,7})(?:[.,](\d{1,3}))?$/.exec(cantidad.trim());
  if (!match || !unidadesMinoristas(profile, buying, mixed, boxSale).includes(unidad) ||
    loose != null && (!mixed || unidad !== "box" || !Number.isInteger(loose) || loose < 0 || loose > 1_000_000)) return null;
  const milli = BigInt(match[1]) * 1000n + BigInt((match[2] ?? "").padEnd(3, "0"));
  if (milli === 0n && !loose || milli > 1_000_000_000n || (profile.unit === "piece" || unidad === "roll") && milli % 1000n !== 0n) return null;
  const factor = unidad === "box" ? BigInt(profile.boxSize) * factors.piece :
    unidad === "roll" ? BigInt(Math.round((profile.rollLength ?? 0) * 1000)) * 100n : factors[unidad];
  if (!factor) return null;
  const escalar = milli * factor + BigInt(loose ?? 0) * 100_000_000n;
  if (escalar > (profile.unit === "piece" ? 100_000_000_000_000n : 100_000_000_000_000_000n)) return null;
  const denominator = 1000n * (buying ? factor : factors[profile.unit]);
  const numerator = escalar * BigInt(minor ?? 0);
  return { base: Number(escalar) / 100_000_000, subtotal: minor === null ? null : Number((2n * numerator + denominator) / (2n * denominator)) };
}

export function disponibilidadProducto(producto: Product) {
  if (producto.isService) return "Servicio";
  if (producto.specialty?.printing) return "Servicio por cara impresa";
  if (!producto.retail) return producto.stock + (producto.specialty?.countUnit === "pair" ? " pares" : producto.equipment ? " equipos" : " piezas");
  const count = desdeUnidadBase(producto.sellableStock ?? 0, producto.retail.unit);
  if (producto.specialty?.material?.cement && !producto.specialty.material.cement.isBulk)
    return etiquetaCantidad(count) + (count === 1 ? " bolsa" : " bolsas");
  return etiquetaCantidad(count) + " " + (producto.retail.unit === "piece" && count !== 1 ? "unidades" : etiquetasUnidades[producto.retail.unit]);
}

export const extraerSeries = (texto: string) => texto.split(/[\r\n;,]+/).map((elemento) => elemento.trim()).filter(Boolean);

// Genera la descripción visible a partir de los detalles guardados, como medida, lote o tipo de impresión.
export function describirLinea(linea: EntryDocument["lines"][number]) {
  const details = linea.details;
  if (!details) return "";
  const variant = details.apparel;
  const printing = details.printing;
  const tile = details.tile;
  const conversion = details.measure && details.baseQuantity != null && etiquetasUnidades[details.measure.unit] !== unidadBase(details.measure.unit) ?
    "Equivale a " + etiquetaCantidad(details.baseQuantity) + " " + unidadBase(details.measure.unit) : "";
  const lot = details.lots?.map((elemento) => elemento.lot + (details.lots!.length > 1 && details.measure ?
    " · " + etiquetaCantidad(elemento.quantity) + " " + unidadBase(details.measure.unit) : "") +
    (elemento.expiresOn ? " (vence " + etiquetaFecha(elemento.expiresOn) + ")" : "")).join(", ");
  return [details.direction === "returned" ? "Devuelto" : details.direction === "replacement" ? "Reemplazo" : "",
    details.direction === "opened-bags" ? "Bolsas abiertas" : details.direction === "bulk-entry" ? "Ingreso a granel" : "",
    variant && [variant.model, "Talla " + variant.size, variant.color].join(" · "),
    details.serial && "Serie " + details.serial,
    details.warrantyUntil && "Garantía declarada hasta " + etiquetaFecha(details.warrantyUntil),
    details.isService && "Servicio",
    printing && [linea.restocked === false && linea.quantity !== printing.faces ? "Trabajo original" : "",
      printing.profile.paperSize, printing.profile.color === "color" ? "Color" : "Blanco y negro",
      printing.job.copies + " copias × " + printing.job.facesPerCopy + " caras", printing.job.duplex ? "Doble cara" : "Una cara",
      printing.faces + " caras impresas", printing.sheets + " hojas"].filter(Boolean).join(" · "),
    textoEspecialidad(details.specialty), tile?.requiredArea != null && etiquetaCantidad(tile.requiredArea) + " m² con merma",
    tile && "Cobertura · " + etiquetaCantidad(tile.deliveredArea) + " m²", conversion, lot && "Lote " + lot].filter(Boolean).join(" · ");
}

export function cantidadLinea(linea: EntryDocument["lines"][number]) {
  const measure = linea.details?.measure;
  if (!measure) return linea.details?.printing ? linea.quantity + " caras" : linea.details?.specialty?.countUnit === "pair" ?
    linea.quantity + (linea.quantity === 1 ? " par" : " pares") : String(linea.quantity);
  if (measure.unit === "box") return measure.quantity + (measure.quantity === "1" ? " caja" : " cajas") +
    (measure.loose ? " + " + measure.loose + (measure.loose === 1 ? " suelta" : " sueltas") : "");
  if (measure.unit === "piece" && linea.details?.specialty?.material?.cement)
    return measure.quantity + (measure.quantity === "1" ? " bolsa" : " bolsas");
  if (measure.unit === "piece" && linea.details?.specialty?.material?.tile)
    return measure.quantity + (measure.quantity === "1" ? " pieza" : " piezas");
  return measure.quantity + " " + etiquetasUnidades[measure.unit];
}
export const tarifaLinea = (linea: EntryDocument["lines"][number]) => linea.details?.rateUnit ?
  " / " + (linea.details.rateUnit === "piece" && linea.details.specialty?.material?.cement ? "bolsa" : etiquetasUnidades[linea.details.rateUnit]) : "";

// Usa lo vendido y lo ya devuelto para orientar cuánto sigue disponible para una devolución del documento.
export function cantidadRestante(linea: EntryDocument["lines"][number]) {
  const details = linea.details;
  if (details?.direction === "returned") return 0;
  const measured = details?.measure;
  if (measured && details?.baseQuantity != null) {
    const factor = Number(factors[unidadDevolucion(measured)]) / 100_000;
    return Math.round((details.baseQuantity - linea.returnedBaseQuantity) / factor * 1000) / 1000;
  }
  return linea.quantity - linea.returnedQuantity;
}

export const unidadDevolucion = (measure: Measure) => measure.unit === "box" ? "piece" : measure.unit === "roll" ? "m" : measure.unit;
