// Prepara líneas, importes y datos para consultar existencias a partir de una captura.
// El resultado depende de los datos recibidos y puede calcularse sin abrir la pantalla.

import { moneyLimit, parseMoney } from "./models";
import type { Product } from "./models";
import type { StockLine } from "./stock";
import { prepareTimber } from "../timber/trade";
import type { Capture, Rates } from "../timber/measures";
import type { ContainerDraft } from "../retail/Containers";
import { measurePreview, seriesFromText } from "../retail/measures";
import type { Measure } from "../retail/measures";
import { tilePreview } from "../retail/MaterialFields";
import type { TileRequest } from "../retail/MaterialFields";
import { previewPrinting } from "../retail/PrintingFields";
import type { PrintDraft } from "../retail/PrintingFields";

export type TradeKind = "sale" | "purchase" | "quote" | "stock-in";
export type TradeLine = {
  id: string; key?: string; name: string; quantity: string; priceMinor: number; cost: string;
  timberCostUnit?: "board-foot"; timber?: Capture; rates?: Rates; manualPrice?: string;
  measure?: Omit<Measure, "quantity">; series?: string; printing?: PrintDraft; tile?: TileRequest;
};

export type TradeDraft = {
  lines: TradeLine[]; customer?: { id: string; name: string }; discount: string; note: string; method: string; quote?: string;
  containers?: ContainerDraft;
};

const emptyTile: TileRequest = { area: null, waste: null, tone: null, caliber: null };

export function prepareTradeCart(value: TradeDraft, products: Record<string, Product> | undefined, isPurchase: boolean, mixed: boolean) {
  // Los importes preparados para la API van en centavos de boliviano.
  const discount = isPurchase ? 0 : parseMoney(value.discount);
  // En madera, cada grupo puede producir varias líneas, una por medida capturada.
  const timberLines = value.lines.flatMap((line) => line.timber ? [{ ...line, timber: line.timber }] : []);
  const timber = prepareTimber(timberLines, products, isPurchase);
  // Transforma lo escrito en datos comerciales. Una línea puede venir de piezas, dimensiones, una lista de series o caras de impresión.
  const lines = value.lines.filter((line) => !line.timber).map((line) => {
    const product = products?.[line.id];
    const serials = line.series === undefined ? undefined : seriesFromText(line.series);
    const printing = previewPrinting(line.printing);
    const quantity = printing?.faces ?? serials?.length ?? Number(line.quantity);
    const tile = product?.specialty?.material?.tile;
    const tileRequest = !isPurchase && tile ? line.tile ?? emptyTile : undefined;
    const estimate = tile && tileRequest && line.measure && product?.retail ?
      tilePreview(tile, tileRequest, line.measure.unit, product.retail.boxSize) : null;
    const tileIncomplete = !!tileRequest && ((!estimate && !!(tileRequest.area?.trim() || tileRequest.waste?.trim())) ||
      (tile?.tone ?? "") !== (tileRequest.tone ?? "") || (tile?.caliber ?? "") !== (tileRequest.caliber ?? ""));
    const measure = line.measure && { ...line.measure, quantity: estimate ? String(estimate.quantity) : line.quantity.trim(),
      lot: line.measure.lot?.trim() || undefined };
    const validQuantity = (serials ? quantity <= 100 && new Set(serials.map((serial) => serial.toUpperCase())).size === quantity &&
      serials.every((serial) => serial.length <= 80) && (!value.quote || quantity === Number(line.quantity)) : /^\d+$/.test(line.quantity)) &&
      quantity >= 1 && quantity <= 1_000_000;
    const unitMinor = isPurchase ? parseMoney(line.cost) : line.priceMinor;
    const measured = measure && product?.retail ?
      measurePreview(measure.quantity, measure.unit, product.retail, isPurchase, unitMinor, measure.loose, mixed, !!tile) : undefined;
    const subtotal = line.printing ? !isPurchase && printing && unitMinor !== null && printing.faces * unitMinor <= moneyLimit ? printing.faces * unitMinor : null :
      measure ? tileIncomplete || (isPurchase && product?.retail?.trackLots && !measure.lot) ? null : measured?.subtotal ?? null :
      validQuantity && unitMinor !== null && quantity * unitMinor <= moneyLimit ? quantity * unitMinor : null;
    const requested = line.printing || product?.isService ? undefined : measure ? measured?.base : validQuantity ? quantity : undefined;
    return {
      line, product, quantity, unitMinor, subtotal, measure, serials, requested, printing, tile, tileRequest, tileIncomplete,
      changed: !isPurchase && product !== undefined && product.priceMinor !== line.priceMinor,
    };
  });
  // La vista previa necesita identificar la cantidad, la medida, el lote o la serie.
  const stockLines: StockLine[] = [
    ...(!isPurchase ? timber.commands.map(({ productId, quantity, timber }) => ({ productId, quantity, timber })) : []),
    ...lines.flatMap(({ line, product, serials, measure, quantity, requested, tileRequest, tileIncomplete }): StockLine[] =>
      product?.active && (isPurchase ? !!serials?.length : requested !== undefined && !tileIncomplete) &&
        (!serials || serials.every((serial) => serial.length <= 80))
        ? [{ productId: line.id, quantity: measure ? 1 : quantity, measure, serials, tile: tileRequest }] : []),
  ];
  const scopedSeries = lines.flatMap((row) => row.serials?.map((serial) => serial.toUpperCase()) ?? []);
  const invalidSeries = scopedSeries.length > 100 || new Set(scopedSeries).size !== scopedSeries.length;
  const lotKeys = lines.flatMap((row) => row.measure?.lot ? [row.line.id + ":" + row.measure.lot.toUpperCase()] : []);
  const duplicateLots = isPurchase && new Set(lotKeys).size !== lotKeys.length;
  // Suma las líneas normales a los subtotales de madera.
  const gross = lines.reduce((sum, item) => sum + (item.subtotal ?? 0), timber.gross);
  const distinctGroups = new Set(timber.commands.map((row) => [row.productId, row.timber.lengthMicros, row.timber.thicknessMicros].join(":")));
  const commercialGroups = new Set(lines.map((row) => row.line.id)).size + distinctGroups.size;
  const limitReached = commercialGroups > 20 || timber.commands.length + lines.length > 100;
  // null significa que el importe sigue pendiente de completar o corregir.
  const total = value.lines.length > 0 &&
    lines.every((item) => item.subtotal !== null) &&
    timber.groups.every((group) => group.total !== null) &&
    !limitReached && !timber.problem && !invalidSeries && !duplicateLots &&
    gross <= moneyLimit && discount !== null && discount <= gross
      ? gross - discount
      : null;

  // Los precios vigentes del catálogo se deben revisar antes de enviar la operación.
  const catalogChanged = !products || lines.some(({ product, changed }) => !product?.active || changed) ||
    timberLines.some((line) => !products[line.id]?.active || !products[line.id].timber);

  return { discount, timber, timberLines, lines, stockLines, invalidSeries, duplicateLots, gross, commercialGroups, limitReached, total, catalogChanged };
}
