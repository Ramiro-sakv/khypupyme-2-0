// Interpreta las medidas de madera y calcula su volumen. La entrada puede estar en métrica o en pies y pulgadas, pero la clave de stock usa una medida común.

import type { components } from "../../api/schema";

type Schema = components["schemas"];
export type Dimensions = Schema["TimberDimensions"];
export type Rates = Schema["TimberPrices"];
export type StockRow = Schema["TimberStockInfo"];
export type UnidadesMadera = "imperial" | "metric";
export type Capture = {
  units: UnidadesMadera; length: string; thickness: string; widths: string;
  selection?: { timber: Dimensions; quantity: string };
};

const mm = 1_000_000n;
const inch = 25_400_000n;
const foot = 304_800_000n;
const boardFoot = 2_359_737_216n * 10n ** 15n;
const cubicMetre = 10n ** 27n;
const quantityFormat = new Intl.NumberFormat("es-BO", { maximumFractionDigits: 2 });
const dimensionFormat = new Intl.NumberFormat("es-BO", { maximumFractionDigits: 6, useGrouping: false });

export const unidadesDe = (valor?: string | null): UnidadesMadera => valor === "metric" ? "metric" : "imperial";
export const unidadVolumen = (unidades: UnidadesMadera) => unidades === "metric" ? "m³" : "pies tablares";
export const claveMedida = (d: Dimensions) => [d.lengthMicros, d.thicknessMicros, d.widthMicros].join(":");
export const unidadLargo = (unidades: UnidadesMadera) => unidades === "metric" ? "mm" : "pies";
export const unidadAnchoEspesor = (unidades: UnidadesMadera) => unidades === "metric" ? "mm" : "pulgadas";

// Interpreta decimales y fracciones como dos enteros. Así 1 1/2 se puede convertir sin introducir error de coma flotante.
function fraccion(raw: string): [bigint, bigint] {
  const valor = raw.trim();
  const decimal = /^(\d{1,5})(?:[.,](\d{1,6}))?$/.exec(valor) ?? /^()(?:[.,](\d{1,6}))$/.exec(valor);
  if (decimal) {
    const decimals = decimal[2] ?? "";
    return [BigInt((decimal[1] || "0") + decimals), 10n ** BigInt(decimals.length)];
  }
  const mixed = /^(?:(\d{1,5})\s+)?(\d{1,5})\s*\/\s*(2|4|8|16)$/.exec(valor);
  if (!mixed) throw new Error("Usa un número o una fracción como 1 1/2.");
  const denominator = BigInt(mixed[3]);
  return [BigInt(mixed[1] ?? 0) * denominator + BigInt(mixed[2]), denominator];
}

// Convierte la captura a millonésimas de milímetro. El ancho comercial imperial toma pulgadas enteras hacia abajo. El espesor conserva sus fracciones.
export function dimension(raw: string, unidades: UnidadesMadera, axis: "length" | "face" | "width") {
  const [numerator, denominator] = fraccion(raw);
  const commercial = unidades === "imperial" && axis === "width";
  const factor = unidades === "metric" ? mm : axis === "length" ? foot : inch;
  const escalar = commercial ? (numerator / denominator) * factor : numerator * factor / denominator;
  if (escalar <= 0n || escalar > 10_000n * mm)
    throw new Error(commercial ? "El ancho comercial debe ser de al menos una pulgada y hasta 10.000 mm." : "La medida debe ser mayor que cero y de hasta 10.000 mm.");
  if (!commercial && numerator * factor % denominator !== 0n)
    throw new Error("Reduce los decimales para que la medida se pueda guardar exactamente.");
  if (axis === "length" && (escalar % foot !== 0n || escalar / foot > 20n))
    throw new Error("Indica un largo equivalente a 1–20 pies enteros.");
  return { value: Number(escalar), normalized: commercial && numerator % denominator !== 0n };
}

function piezas(valor: string) {
  if (!/^\d{1,7}$/.test(valor) || Number(valor) < 1 || Number(valor) > 1_000_000)
    throw new Error("Las piezas deben ser un número entero entre 1 y 1.000.000.");
  return Number(valor);
}

// Convierte la lista escrita en cantidades por medida. Por ejemplo, 5x10 significa cinco piezas de ancho 10 y se puede sumar a otro grupo del mismo ancho.
export function capturarMadera(capture: Capture) {
  const filas: { timber: Dimensions; quantity: number }[] = [];
  const notices = new Set<string>();
  try {
    // Una medida elegida de Almacén ya está registrada en unidades internas. Se conserva la clave exacta y solo se interpreta la cantidad pedida.
    if (capture.selection) {
      filas.push({ timber: capture.selection.timber, quantity: piezas(capture.selection.quantity) });
    } else {
      if (!capture.length.trim() || !capture.thickness.trim()) throw new Error("Indica el largo y el espesor.");
      const lengthMicros = dimension(capture.length, capture.units, "length").value;
      const thicknessMicros = dimension(capture.thickness, capture.units, "face").value;
      if (!capture.widths.trim()) throw new Error("Indica los anchos de las piezas.");
      const widths = new Map<number, number>();
      for (const texto of capture.widths.trim().split(/[,;\n]/)) {
        const parts = texto.trim().split(/[x×]/i);
        if (parts.length > 2 || parts.some((part) => !part.trim()))
          throw new Error("Completa cada ancho o escribe la cantidad y el ancho, como 5x10.");
        const cantidad = parts.length === 2 ? piezas(parts[0].trim()) : 1;
        const ancho = dimension(parts.at(-1)!, capture.units, "width");
        if (ancho.normalized) notices.add("Se utilizará ancho " + ancho.value / Number(inch) + "″.");
        const accumulated = (widths.get(ancho.value) ?? 0) + cantidad;
        if (accumulated > 1_000_000 || widths.size >= 100 && !widths.has(ancho.value))
          throw new Error("Divide el registro. Se admiten hasta 100 medidas y 1.000.000 de piezas por medida.");
        widths.set(ancho.value, accumulated);
      }
      for (const [widthMicros, cantidad] of widths) filas.push({ timber: { lengthMicros, thicknessMicros, widthMicros }, quantity: cantidad });
    }
    return { rows: filas, notices: [...notices], error: "" };
  } catch (error) {
    return { rows: [], notices: [], error: error instanceof Error ? error.message : "Revisa las medidas." };
  }
}

// La tarifa se decide por largo. Es independiente del espesor, que sí cambia el volumen.
export function tarifaMadera(rates: Rates, dimensions: Dimensions) {
  const feet = dimensions.lengthMicros / Number(foot);
  return feet <= 2 ? rates.superShortMinor : feet <= 6 ? rates.shortMinor : rates.longMinor;
}

// Multiplica las tres medidas y las piezas usando BigInt. Los enteros grandes mantienen exacto el volumen que se usará para calcular importes.
export function volumenExacto(d: Dimensions, cantidad: number) {
  return BigInt(d.lengthMicros) * BigInt(d.thicknessMicros) * BigInt(d.widthMicros) * BigInt(cantidad);
}

const round = (numerator: bigint, denominator: bigint) => (2n * numerator + denominator) / (2n * denominator);

// Aplica la tarifa a la proporción exacta de pie tablar. Se redondea a centavos después de multiplicar.
export function importeMadera(volumen: bigint, minor: number) {
  return Number(round(volumen * BigInt(minor), boardFoot));
}

// Redondea la cantidad solo para mostrarla. El importe se calcula desde el volumen exacto.
export function volumenMadera(filas: { timber: Dimensions; quantity: number }[], unidades: UnidadesMadera) {
  const total = filas.reduce((sum, fila) => sum + volumenExacto(fila.timber, fila.quantity), 0n);
  return quantityFormat.format(Number(round(total * 100n, unidades === "metric" ? cubicMetre : boardFoot)) / 100);
}

export function mostrarMedida(valor: number, unidades: UnidadesMadera, axis: "length" | "face") {
  return dimensionFormat.format(valor / Number(unidades === "metric" ? mm : axis === "length" ? foot : inch));
}

export function etiquetaMadera(d: Dimensions, unidades: UnidadesMadera) {
  const mark = unidades === "metric" ? " mm" : "″";
  return mostrarMedida(d.thicknessMicros, unidades, "face") + mark + " × " +
    mostrarMedida(d.widthMicros, unidades, "face") + mark + " × " +
    mostrarMedida(d.lengthMicros, unidades, "length") + (unidades === "metric" ? " mm" : "′");
}

// Presenta las medidas de la línea guardada con el sistema que corresponde al comprobante.
export function maderaDeComprobante(registro: Schema["EntryDocument"], linea: Schema["DocumentLine"]) {
  if (!linea.timber) return "";
  const unidades = unidadesDe(registro.timberUnits);
  return [linea.species, etiquetaMadera(linea.timber, unidades),
    volumenMadera([{ timber: linea.timber, quantity: linea.quantity }], unidades) + " " + unidadVolumen(unidades)].filter(Boolean).join(" · ");
}

export function unidadDeComprobante(registro: Schema["EntryDocument"], linea: Schema["DocumentLine"]) {
  if (!linea.timber) return "";
  if (registro.kind === "purchase" || registro.kind === "stock-in") return linea.details?.timberCostUnit === "board-foot" ? " / pie tablar" : " / pieza";
  return ["sale", "quote", "return"].includes(registro.kind) ? " / pie tablar" : "";
}
