// Traduce los grupos de madera del carrito a líneas para la API, con una cantidad por medida e importes según la operación.

import { limiteMonetario, leerImporte } from "../../operaciones/modelos";
import type { CommandLine, Product } from "../../operaciones/modelos";
import { capturarMadera, volumenExacto, claveMedida, importeMadera, tarifaMadera } from "./medidas";
import type { Capture, Dimensions, Rates } from "./medidas";

export type LineaMadera = { id: string; timber: Capture; rates?: Rates; cost: string; timberCostUnit?: "board-foot"; manualPrice?: string };
export type OrdenAnchos = { timber: Dimensions; quantity: number; charged: number; subtotal: number | null };

// La clave combina producto y dimensiones para no confundir dos especies con una medida igual.
export const claveExistencia = (id: string, timber: Dimensions) => id + ":" + claveMedida(timber);

// Cada grupo se interpreta y se valora antes de preparar el comando. La compra puede usar costo por pieza o por pie tablar según el borrador y la línea.
export function prepararMadera(lineas: LineaMadera[], products: Record<string, Product> | undefined, purchase: boolean) {
  const combined = new Map<string, CommandLine & { timber: Dimensions; unitMinor: number }>();
  let problem = "";
  const captured = lineas.map((linea) => {
    const capture = capturarMadera(linea.timber);
    const rates = linea.rates ?? products?.[linea.id]?.timber;
    const manual = !purchase && !!linea.manualPrice?.trim();
    const override = manual ? leerImporte(linea.manualPrice!) : null;
    const widths = capture.rows.map((fila) => {
      const unidad = purchase ? leerImporte(linea.cost) : manual ? override : rates ? tarifaMadera(rates, fila.timber) : null;
      const key = claveExistencia(linea.id, fila.timber);
      const anterior = combined.get(key);
      const cantidad = (anterior?.quantity ?? 0) + fila.quantity;
      const actual = products?.[linea.id]?.timber;
      if (!purchase && !manual && unidad !== null && actual && tarifaMadera(actual, fila.timber) !== unidad)
        problem ||= "Cambiaron las tarifas de " + products?.[linea.id].name + ". Actualízalas y vuelve a revisar.";
      if (anterior && (anterior.unitMinor !== unidad || Boolean(anterior.timberRateManual) !== manual || anterior.timberCostUnit !== (purchase ? linea.timberCostUnit : undefined)))
        problem ||= "Usa la misma tarifa para todas las piezas de una medida en este comprobante.";
      if (cantidad > 1_000_000) problem ||= "Una medida supera 1.000.000 de piezas.";
      if (unidad !== null) combined.set(key, { productId: linea.id, timber: fila.timber, quantity: cantidad, unitMinor: unidad, timberRateManual: manual || undefined,
        timberCostUnit: purchase ? linea.timberCostUnit : undefined });
      return { ...fila, unit: unidad, key };
    });
    return { ...capture, error: capture.error || (manual && override === null ? "Introduce una tarifa válida con hasta dos decimales." : ""), widths };
  });
  const commands = [...combined.values()];
  const ordered = [...commands].sort((left, right) => left.timber.widthMicros - right.timber.widthMicros);
  const cumulative = new Map<string, { volume: bigint; rounded: number }>();
  const subtotals = new Map<string, number>();
  let gross = 0;
  for (const fila of ordered) {
    const group = [fila.productId, fila.timber.lengthMicros, fila.timber.thicknessMicros, fila.unitMinor, fila.timberCostUnit].join(":");
    const anterior = cumulative.get(group);
    const volumen = (anterior?.volume ?? 0n) + volumenExacto(fila.timber, fila.quantity);
    const rounded = importeMadera(volumen, fila.unitMinor);
    const subtotal = purchase && !fila.timberCostUnit ? fila.quantity * fila.unitMinor : rounded - (anterior?.rounded ?? 0);
    cumulative.set(group, { volume: volumen, rounded });
    subtotals.set(claveExistencia(fila.productId, fila.timber), subtotal);
    gross += subtotal;
  }
  const allocated = new Map<string, number>();
  const groups = captured.map(({ widths, ...capture }) => {
    const filas = widths.map(({ timber, quantity: cantidad, unit: unidad, key }): OrdenAnchos => {
      if (unidad === null) return { timber, quantity: cantidad, charged: 0, subtotal: null };
      const already = allocated.get(key) ?? 0;
      const importe = BigInt(subtotals.get(key) ?? 0);
      const all = BigInt(combined.get(key)!.quantity);
      const share = (piezas: number) => (2n * importe * BigInt(piezas) + all) / (2n * all);
      allocated.set(key, already + cantidad);
      return { timber, quantity: cantidad, charged: unidad, subtotal: Number(share(already + cantidad) - share(already)) };
    });
    const total = filas.length && filas.every((fila) => fila.subtotal !== null)
      ? filas.reduce((sum, fila) => sum + (fila.subtotal ?? 0), 0) : null;
    return { ...capture, rows: filas, total };
  });
  if (combined.size > 100 || gross > limiteMonetario) problem ||= "Divide la operación. Se admiten hasta 100 medidas y un importe máximo de Bs 10.000.000.000.";
  return { groups, gross, problem, commands, requested: combined };
}
