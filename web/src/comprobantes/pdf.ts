// Convierte datos ya registrados en documentos PDF para guardar o compartir. Carga la biblioteca y sus fuentes cuando el usuario solicita un archivo.

import type { Content, TableCell, TDocumentDefinitions } from "pdfmake/interfaces";
import type { EntryDocument, Report } from "../operaciones/modelos";
import { bob, etiquetaFecha, importeComprobante, nombreComprobante, esComprobanteOperativo, etiquetaFormaPago, resultadoInforme } from "../operaciones/modelos";
import { maderaDeComprobante, unidadDeComprobante } from "../rubros/maderas/medidas";
import { describirLinea, cantidadLinea, tarifaLinea } from "../rubros/lotes/medidas";
import { descargarArchivo, esAplicacionNativa } from "../infraestructura/instalacion/plataforma";

// Arma el comprobante con las líneas, medidas y totales que devolvió la API. El precio impreso sigue el registro de la operación.
function construirComprobante(registro: EntryDocument): TDocumentDefinitions {
  const heading = nombreComprobante(registro.kind);
  const transfer = registro.kind === "open-cement";
  const content: Content[] = [
    { text: registro.businessName, style: "brand" },
    { text: heading + " · " + registro.number, style: "title" },
    { text: "Comprobante no fiscal", color: "#466058", margin: [0, 0, 0, 9] },
    { text: etiquetaFecha(registro.date) + (registro.expiresOn ? " · Vigente hasta " + etiquetaFecha(registro.expiresOn) : "") },
  ];
  if (registro.practice) content.push({ text: "PRÁCTICA — DATOS FICTICIOS", bold: true, color: "#784622", margin: [0, 5, 0, 0] });
  if (registro.customerName) content.push({ text: registro.customerName });
  if (registro.method) content.push({ text: "Forma de pago · " + etiquetaFormaPago(registro.method) });
  if (registro.sourceNumber) content.push({ text: "Operación de origen · " + registro.sourceNumber });
  if (registro.note) content.push({ text: registro.note, margin: [0, 5, 0, 0] });

  if (registro.lines.length > 0) {
    const contenido: TableCell[][] = [
      (transfer ? ["Producto", "Cantidad", "Valor"] : ["Producto", "Cantidad", "Importe unitario", "Subtotal"])
        .map((texto) => ({ text: texto, bold: true, fillColor: "#e7f1eb" })),
      ...registro.lines.map((linea) => [
        { stack: [{ text: linea.name }, { text: linea.code, color: "#466058", fontSize: 9 },
          ...(linea.timber ? [{ text: maderaDeComprobante(registro, linea), color: "#466058", fontSize: 9 }] : []),
          ...(linea.details?.timberCatalogMinor != null ? [{ text: "Tarifa de catálogo: " + bob(linea.details.timberCatalogMinor) + " por pie tablar", fontSize: 8 }] : []),
          ...(linea.details ? [{ text: describirLinea(linea), color: "#466058", fontSize: 9 }] : [])] },
        { text: cantidadLinea(linea), alignment: "right" as const },
        ...(transfer ? [] : [{ text: bob(linea.unitMinor) + unidadDeComprobante(registro, linea) + tarifaLinea(linea), alignment: "right" as const }]),
        { text: bob(linea.subtotalMinor), alignment: "right" as const },
      ]),
    ];
    content.push({ table: { headerRows: 1, widths: transfer ? ["*", 70, 75] : ["*", 40, 81, 75], body: contenido },
      layout: "lightHorizontalLines", margin: [0, 14, 0, 14] });
  }
  if (registro.containers.length > 0) content.push({ table: { headerRows: 1, widths: ["*", 55, 60, 60, 75],
    body: [["Envase", "Entrada", "Entregados", "Devueltos", "Saldo cliente"].map((titulo) => ({ text: titulo, bold: true, fillColor: "#e7f1eb" })),
      ...registro.containers.map((fila) => [fila.name, String(fila.added), String(fila.delivered), String(fila.returned), String(fila.customerBalance ?? "—")])] },
    layout: "lightHorizontalLines", margin: [0, 6, 0, 10] });
  if (registro.discountMinor) content.push({ text: "Descuento · " + bob(registro.discountMinor), alignment: "right" });
  const importe = importeComprobante(registro);
  if (!esComprobanteOperativo(registro.kind)) content.push({ text: importe.label + " · " + bob(importe.minor), style: "total" });
  if (registro.cashDeltaMinor) content.push({ text: "Movimiento de caja · " + bob(registro.cashDeltaMinor), alignment: "right" });
  if (registro.debtDeltaMinor) content.push({ text: "Movimiento del fiado · " + bob(registro.debtDeltaMinor), alignment: "right" });

  return {
    pageSize: "A4", pageMargins: [40, 40, 40, 42],
    info: { title: registro.number + " · " + heading, author: registro.businessName },
    defaultStyle: { fontSize: 10, color: "#172a24" },
    styles: {
      brand: { fontSize: 18, bold: true, color: "#12483d", margin: [0, 0, 0, 5] },
      title: { fontSize: 14, bold: true },
      total: { fontSize: 14, bold: true, color: "#12483d", alignment: "right", margin: [0, 7, 0, 6] },
    },
    footer: (pagina, pages) => ({
      text: "KhypuPyme · " + registro.number + " · Página " + pagina + " de " + pages,
      color: "#466058", fontSize: 9, alignment: "center", margin: [0, 12, 0, 0],
    }),
    content,
  };
}

export async function descargarComprobante(registro: EntryDocument) {
  const file = registro.number.replace(/[^a-zA-Z0-9_-]/g, "_") + ".pdf";
  await guardarPdf(construirComprobante(registro), file);
}

// Usa el mismo informe que se muestra en pantalla. Cuando el contexto es de práctica, la salida también queda identificada como tal.
export async function descargarInforme(report: Report, negocio: string, practice: boolean) {
  const columns = ["Fecha", "Ventas", "Compras", "Costo vendido", "Gastos", "Pérdidas", "Resultado"];
  const filas = report.days.map((day) => [etiquetaFecha(day.date), ...[day.salesMinor, day.purchasesMinor, day.costMinor,
    day.expensesMinor, day.lossesMinor, resultadoInforme(day)].map(bob)]);
  const totals = report.totals;
  await guardarPdf({
    pageSize: "A4", pageOrientation: "landscape", pageMargins: [34, 34, 34, 36],
    defaultStyle: { fontSize: 9, color: "#172a24" },
    content: [
      { text: negocio, fontSize: 20, bold: true, color: "#12483d" },
      { text: "Informe de resultados · No fiscal", fontSize: 14, margin: [0, 3, 0, 4] },
      { text: etiquetaFecha(report.from) + " al " + etiquetaFecha(report.to) + " · BOB", margin: [0, 0, 0, 10] },
      ...(practice ? [{ text: "PRÁCTICA — DATOS FICTICIOS", bold: true, color: "#784622" }] : []),
      { text: "Resultado estimado: " + bob(resultadoInforme(totals)) + " · Compras: " + bob(totals.purchasesMinor), bold: true, margin: [0, 0, 0, 10] },
      { table: { headerRows: 1, widths: ["*", 93, 93, 93, 93, 93, 93],
        body: [columns.map((texto) => ({ text: texto, bold: true, fillColor: "#e7f1eb" })), ...filas] }, layout: "lightHorizontalLines" },
    ],
    footer: (pagina, pages) => ({ text: "KhypuPyme · Página " + pagina + " de " + pages, alignment: "center", margin: [0, 10, 0, 0] }),
  }, "informe-" + report.from + "-" + report.to + ".pdf");
}

// Carga el generador aquí para que usar la aplicación no requiera descargar las fuentes de PDF desde el arranque.
async function guardarPdf(definition: TDocumentDefinitions, file: string) {
  const [{ default: pdfMake }, { default: fonts }] = await Promise.all([
    import("pdfmake/build/pdfmake"), import("pdfmake/build/vfs_fonts"),
  ]);
  const pdf = pdfMake.createPdf(definition, undefined, undefined, fonts as unknown as Record<string, string>);
  if (!esAplicacionNativa) pdf.download(file);
  else {
    const blob = await new Promise<Blob>((resolve) => pdf.getBlob(resolve));
    await descargarArchivo(blob, file);
  }
}
