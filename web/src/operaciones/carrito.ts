// Prepara líneas, importes y datos para consultar existencias a partir de una captura.
// El resultado depende de los datos recibidos y puede calcularse sin abrir la pantalla.

import { limiteMonetario, leerImporte } from "./modelos";
import type { Product } from "./modelos";
import type { LineaDisponibilidad } from "../inventario/disponibilidad";
import { prepararMadera } from "../rubros/maderas/operaciones";
import type { Capture, Rates } from "../rubros/maderas/medidas";
import type { BorradorEnvases } from "../rubros/envases/Envases";
import { previsualizarMedida, extraerSeries } from "../rubros/lotes/medidas";
import type { Measure } from "../rubros/lotes/medidas";
import { calcularCobertura } from "../rubros/materiales/CamposMateriales";
import type { TileRequest } from "../rubros/materiales/CamposMateriales";
import { previsualizarImpresion } from "../rubros/impresion/CamposImpresion";
import type { BorradorImpresion } from "../rubros/impresion/CamposImpresion";

export type TipoOperacion = "sale" | "purchase" | "quote" | "stock-in";
export type LineaOperacion = {
  id: string; key?: string; name: string; quantity: string; priceMinor: number; cost: string;
  timberCostUnit?: "board-foot"; timber?: Capture; rates?: Rates; manualPrice?: string;
  measure?: Omit<Measure, "quantity">; series?: string; printing?: BorradorImpresion; tile?: TileRequest;
};

export type BorradorOperacion = {
  lines: LineaOperacion[]; customer?: { id: string; name: string }; discount: string; note: string; method: string; quote?: string;
  containers?: BorradorEnvases;
};

const emptyTile: TileRequest = { area: null, waste: null, tone: null, caliber: null };

export function prepararCarrito(valor: BorradorOperacion, products: Record<string, Product> | undefined, isPurchase: boolean, mixed: boolean) {
  // Los importes preparados para la API van en centavos de boliviano.
  const discount = isPurchase ? 0 : leerImporte(valor.discount);
  // En madera, cada grupo puede producir varias líneas, una por medida capturada.
  const timberLines = valor.lines.flatMap((linea) => linea.timber ? [{ ...linea, timber: linea.timber }] : []);
  const timber = prepararMadera(timberLines, products, isPurchase);
  // Transforma lo escrito en datos comerciales. Una línea puede venir de piezas, dimensiones, una lista de series o caras de impresión.
  const lineas = valor.lines.filter((linea) => !linea.timber).map((linea) => {
    const producto = products?.[linea.id];
    const serials = linea.series === undefined ? undefined : extraerSeries(linea.series);
    const printing = previsualizarImpresion(linea.printing);
    const cantidad = printing?.faces ?? serials?.length ?? Number(linea.quantity);
    const tile = producto?.specialty?.material?.tile;
    const tileRequest = !isPurchase && tile ? linea.tile ?? emptyTile : undefined;
    const estimate = tile && tileRequest && linea.measure && producto?.retail ?
      calcularCobertura(tile, tileRequest, linea.measure.unit, producto.retail.boxSize) : null;
    const tileIncomplete = !!tileRequest && ((!estimate && !!(tileRequest.area?.trim() || tileRequest.waste?.trim())) ||
      (tile?.tone ?? "") !== (tileRequest.tone ?? "") || (tile?.caliber ?? "") !== (tileRequest.caliber ?? ""));
    const measure = linea.measure && { ...linea.measure, quantity: estimate ? String(estimate.quantity) : linea.quantity.trim(),
      lot: linea.measure.lot?.trim() || undefined };
    const validQuantity = (serials ? cantidad <= 100 && new Set(serials.map((serial) => serial.toUpperCase())).size === cantidad &&
      serials.every((serial) => serial.length <= 80) && (!valor.quote || cantidad === Number(linea.quantity)) : /^\d+$/.test(linea.quantity)) &&
      cantidad >= 1 && cantidad <= 1_000_000;
    const unitMinor = isPurchase ? leerImporte(linea.cost) : linea.priceMinor;
    const measured = measure && producto?.retail ?
      previsualizarMedida(measure.quantity, measure.unit, producto.retail, isPurchase, unitMinor, measure.loose, mixed, !!tile) : undefined;
    const subtotal = linea.printing ? !isPurchase && printing && unitMinor !== null && printing.faces * unitMinor <= limiteMonetario ? printing.faces * unitMinor : null :
      measure ? tileIncomplete || (isPurchase && producto?.retail?.trackLots && !measure.lot) ? null : measured?.subtotal ?? null :
      validQuantity && unitMinor !== null && cantidad * unitMinor <= limiteMonetario ? cantidad * unitMinor : null;
    const solicitado = linea.printing || producto?.isService ? undefined : measure ? measured?.base : validQuantity ? cantidad : undefined;
    return {
      line: linea, product: producto, quantity: cantidad, unitMinor, subtotal, measure, serials, requested: solicitado, printing, tile, tileRequest, tileIncomplete,
      changed: !isPurchase && producto !== undefined && producto.priceMinor !== linea.priceMinor,
    };
  });
  // La vista previa necesita identificar la cantidad, la medida, el lote o la serie.
  const stockLines: LineaDisponibilidad[] = [
    ...(!isPurchase ? timber.commands.map(({ productId, quantity: cantidad, timber }) => ({ productId, quantity: cantidad, timber })) : []),
    ...lineas.flatMap(({ line: linea, product: producto, serials, measure, quantity: cantidad, requested: solicitado, tileRequest, tileIncomplete }): LineaDisponibilidad[] =>
      producto?.active && (isPurchase ? !!serials?.length : solicitado !== undefined && !tileIncomplete) &&
        (!serials || serials.every((serial) => serial.length <= 80))
        ? [{ productId: linea.id, quantity: measure ? 1 : cantidad, measure, serials, tile: tileRequest }] : []),
  ];
  const scopedSeries = lineas.flatMap((fila) => fila.serials?.map((serial) => serial.toUpperCase()) ?? []);
  const invalidSeries = scopedSeries.length > 100 || new Set(scopedSeries).size !== scopedSeries.length;
  const lotKeys = lineas.flatMap((fila) => fila.measure?.lot ? [fila.line.id + ":" + fila.measure.lot.toUpperCase()] : []);
  const duplicateLots = isPurchase && new Set(lotKeys).size !== lotKeys.length;
  // Suma las líneas normales a los subtotales de madera.
  const gross = lineas.reduce((sum, elemento) => sum + (elemento.subtotal ?? 0), timber.gross);
  const distinctGroups = new Set(timber.commands.map((fila) => [fila.productId, fila.timber.lengthMicros, fila.timber.thicknessMicros].join(":")));
  const commercialGroups = new Set(lineas.map((fila) => fila.line.id)).size + distinctGroups.size;
  const limitReached = commercialGroups > 20 || timber.commands.length + lineas.length > 100;
  // null significa que el importe sigue pendiente de completar o corregir.
  const total = valor.lines.length > 0 &&
    lineas.every((elemento) => elemento.subtotal !== null) &&
    timber.groups.every((group) => group.total !== null) &&
    !limitReached && !timber.problem && !invalidSeries && !duplicateLots &&
    gross <= limiteMonetario && discount !== null && discount <= gross
      ? gross - discount
      : null;

  // Los precios vigentes del catálogo se deben revisar antes de enviar la operación.
  const catalogChanged = !products || lineas.some(({ product: producto, changed }) => !producto?.active || changed) ||
    timberLines.some((linea) => !products[linea.id]?.active || !products[linea.id].timber);

  return { discount, timber, timberLines, lines: lineas, stockLines, invalidSeries, duplicateLots, gross, commercialGroups, limitReached, total, catalogChanged };
}
