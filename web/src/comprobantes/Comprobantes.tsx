// Muestra el historial y los comprobantes registrados. Un documento puede abrir acciones vinculadas, como convertir una cotización o devolver una venta.

import { lazy, useState } from "react";
import { Aviso, Boton, Tarjeta, TablaDatos, CampoSeleccion, CampoTexto } from "../interfaz/Controles";
import { useComercio, useDatosComerciales } from "../operaciones/ContextoComercial";
import { CabeceraComercial, EstadoCarga, SinRegistros, FormularioOperacion, Paginacion, CampoPago, useFormularioComercial } from "../operaciones/ControlesComerciales";
import { bob, etiquetaFecha, importeComprobante, nombreComprobante, esComprobanteOperativo, etiquetaFormaPago } from "../operaciones/modelos";
import type { EntryDocument, EntryInfo, Page } from "../operaciones/modelos";
import { maderaDeComprobante, unidadDeComprobante } from "../rubros/maderas/medidas";
import { describirLinea, cantidadLinea, tarifaLinea, cantidadRestante, unidadDevolucion, etiquetasUnidades } from "../rubros/lotes/medidas";
import { EditarCambio } from "../devoluciones/EditarCambio";
import { ExportarRegistros } from "./ExportarRegistros";
import { VistaImpresion } from "./VistaImpresion";
import { FacturasProveedor } from "./FacturasProveedor";

const PanelEntrega = lazy(() => import("../entregas/EntregasMuebles").then((pagina) => ({ default: pagina.PanelEntrega })));

const historyKinds = ["sale", "purchase", "quote", "return", "expense", "void-expense", "cash-adjust", "stock-in", "manual-debt", "void-debt",
  "stock-loss", "open-cash", "close-cash", "collect", "exchange", "inspection",
  "containers", "container-stock", "hold-lot", "release-lot", "discard-lot", "open-cement", "repair-receipt", "work-receipt", "delivery-receipt", "warranty", "prepare-delivery", "cancel-delivery"];
const documentKinds = ["sale", "purchase", "quote", "return", "exchange", "collect", "close-cash", "repair-receipt", "work-receipt", "delivery-receipt",
  "cash-adjust", "stock-in", "manual-debt", "void-debt", "warranty", "prepare-delivery", "cancel-delivery"];
type EntryFilters = { from: string; to: string; search: string };
const emptyFilters: EntryFilters = { from: "", to: "", search: "" };

export function PantallaHistorial({ initialKind, allowExport, documents = false, fixedTitle }: {
  initialKind: string; allowExport: boolean; documents?: boolean; fixedTitle?: string;
}) {
  const [kind, setKind] = useState(initialKind);
  const [borrador, setDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const effectiveKind = kind || (documents ? "documents" : "");
  return <div className="commerce-stack">
    {fixedTitle ? <h2>{fixedTitle}</h2> :
      <CabeceraComercial title={documents ? "Documentos" : "Historial"}>{allowExport && <ExportarRegistros />}</CabeceraComercial>}
    <Tarjeta className="history-filter">
      <form className="history-filters" onSubmit={(evento) => {
        evento.preventDefault();
        setFilters({ ...borrador, search: borrador.search.trim() });
      }}>
        <div className="history-filter-fields">
          {!fixedTitle && <CampoSeleccion label="Tipo de operación" value={kind} onChange={(evento) => setKind(evento.target.value)}>
            <option value="">Todas</option>
            {(documents ? documentKinds : historyKinds).map((valor) => <option key={valor} value={valor}>{nombreComprobante(valor)}</option>)}
          </CampoSeleccion>}
          <CampoTexto label="Desde" type="date" value={borrador.from} max={borrador.to || undefined}
            onChange={(evento) => setDraft({ ...borrador, from: evento.target.value })} />
          <CampoTexto label="Hasta" type="date" value={borrador.to} min={borrador.from || undefined}
            onChange={(evento) => setDraft({ ...borrador, to: evento.target.value })} />
        </div>
        <div className="history-filter-search">
          <CampoTexto label="Número, cliente o referencia" value={borrador.search} maxLength={80}
            onChange={(evento) => setDraft({ ...borrador, search: evento.target.value })} />
          <Boton type="submit" icon="search">Buscar</Boton>
        </div>
      </form>
    </Tarjeta>
    <ListaOperaciones key={JSON.stringify([effectiveKind, filters])} kind={effectiveKind} filters={filters}
      caption={documents ? "Comprobantes disponibles" : "Operaciones confirmadas"} />
  </div>;
}

// Consulta el historial por los filtros del flujo que lo abrió, por ejemplo por sesión de Caja o por tipo de documento.
export function ListaOperaciones({ kind, cashSession, caption, filters }: {
  kind?: string; cashSession?: string; caption: string; filters?: EntryFilters;
}) {
  const [pagina, setPage] = useState(1);
  const { showDocument } = useComercio();
  const consulta = new URLSearchParams({ page: String(pagina) });
  if (kind) consulta.set("kind", kind);
  if (cashSession) consulta.set("cashSession", cashSession);
  if (filters) for (const [nombre, valor] of Object.entries(filters)) if (valor) consulta.set(nombre, valor);
  const data = useDatosComerciales<Page<EntryInfo>>("/history?" + consulta);
  return <Tarjeta>
    {!data.data ? <EstadoCarga {...data} /> : data.data.items.length === 0 ?
      <SinRegistros>{filters ? "No hay operaciones en esta búsqueda. Prueba con otro número o periodo." : undefined}</SinRegistros> :
      <TablaDatos caption={caption} columns={["Operación", "Fecha", cashSession ? "Movimiento de efectivo" : "Importe", ...(cashSession ? ["Forma de pago"] : []), "Acción"]}
        rows={data.data.items.map((asiento) => ({ id: asiento.id, cells: [
          <div>{asiento.number}<small className="record-secondary">{nombreComprobante(asiento.kind)}
            {asiento.linked && asiento.kind === "expense" ? " · Anulado" : ""}
            {asiento.linked && asiento.kind === "quote" ? " · Convertida" : ""}</small></div>,
          etiquetaFecha(asiento.date), bob(cashSession ? asiento.cashDeltaMinor : asiento.totalMinor),
          ...(cashSession ? [etiquetaFormaPago(asiento.method)] : []),
          <Boton variant="secondary" onClick={() => showDocument(asiento.id)}>Ver detalle</Boton>,
        ] }))} />}
    <Paginacion index={pagina} hasMore={data.data?.hasMore} onChange={setPage} />
  </Tarjeta>;
}

// Usa el identificador del historial para solicitar el detalle confirmado con sus líneas e importes guardados.
export function PantallaComprobantes({ id, back, convert, openSerial, deliveries, openWork }: {
  id: string; back: () => void; convert: (quote: EntryDocument) => void; openSerial?: (serial: string) => void; deliveries?: boolean;
  openWork?: (id: string) => void;
}) {
  const data = useDatosComerciales<EntryDocument>("/documents/" + id);
  const document = data.data;
  const importe = document && importeComprobante(document);
  const { showDocument, businessId, staffRole } = useComercio();
  const [vistaImpresion, cambiarVistaImpresion] = useState(false);
  const [error, setError] = useState("");
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [action, setAction] = useState<"return" | "void" | "exchange" | null>(null);
  // Genera el PDF a partir del detalle existente. Así descargar otra copia reutiliza la operación ya registrada.
  async function guardarPdf() {
    if (!document) return;
    setError("");
    setLoadingPdf(true);
    try { await (await import("./pdf")).descargarComprobante(document); }
    catch { setError("El comprobante sigue guardado. Intenta generar el PDF otra vez."); }
    finally { setLoadingPdf(false); }
  }
  return <div className="commerce-stack">
    <CabeceraComercial title={document ? tituloComprobante(document.kind) : "Detalle de operación"}>
      <Boton variant="secondary" icon="back" onClick={back}>Volver</Boton>
    </CabeceraComercial>
    {!document ? <EstadoCarga {...data} /> : <>
      <Tarjeta className="document-header">
        <div className="page-heading">
          <div><h2>{document.number}</h2><p>{document.businessName} · {etiquetaFecha(document.date)}</p></div>
          <div className="inline-actions">
            <Boton icon="print" aria-haspopup="dialog" onClick={() => cambiarVistaImpresion(true)}>Imprimir comprobante</Boton>
            <Boton variant="secondary" icon="document" onClick={() => void guardarPdf()} disabled={loadingPdf}>{loadingPdf ? "Generando…" : "Guardar PDF"}</Boton>
          </div>
        </div>
        <p>Comprobante no fiscal</p>
        {document.practice && <Aviso>PRÁCTICA — DATOS FICTICIOS</Aviso>}
        {document.customerName && <p>{document.customerName}</p>}
        {document.method && <p>Forma de pago · {etiquetaFormaPago(document.method)}</p>}
        {document.expiresOn && <p>Vigencia hasta {etiquetaFecha(document.expiresOn)}</p>}
        {document.note && <p className="document-note">{document.note}</p>}
        {document.kind === "expense" && document.linked && <Aviso>Gasto anulado</Aviso>}
        {document.kind === "quote" && document.linked && <Aviso>Cotización convertida en venta</Aviso>}
        {error && <Aviso tone="error">{error}</Aviso>}
        <dl className="business-summary document-summary">
          {!!document.discountMinor && <><dt>Descuento</dt><dd>{bob(document.discountMinor)}</dd></>}
          {importe && !esComprobanteOperativo(document.kind) && <><dt>{importe.label}</dt><dd className="trade-total">{bob(importe.minor)}</dd></>}
          {!!document.cashDeltaMinor && <><dt>Movimiento de caja</dt><dd>{bob(document.cashDeltaMinor)}</dd></>}
          {!!document.debtDeltaMinor && <><dt>Movimiento del fiado</dt><dd>{bob(document.debtDeltaMinor)}</dd></>}
        </dl>
        {!staffRole && document.sourceId && <Boton variant="plain" onClick={() => showDocument(document.sourceId!)}>Ver operación de origen</Boton>}
        {document.work && openWork && <Boton variant="plain" onClick={() => openWork(document.work!.id)}>
          Ver cita u orden · {document.work.title}</Boton>}
      </Tarjeta>
      {vistaImpresion && <VistaImpresion registro={document} ambito={businessId} cerrar={() => cambiarVistaImpresion(false)} />}
      {document.lines.length > 0 && <Tarjeta><TablaDatos caption="Productos confirmados"
        columns={document.kind === "open-cement" ? ["Producto", "Cantidad", "Valor"] : ["Producto", "Cantidad", "Importe unitario", "Subtotal"]}
        rows={document.lines.map((linea) => ({ id: linea.lineId, cells: [
          <div>{linea.name}<small className="record-secondary">{linea.code}
            {linea.returnedQuantity > 0 ? " · Devueltas " + linea.returnedQuantity : ""}
            {linea.restocked === false ? " · Sin reintegro" : ""}</small>
            {linea.details && <small className="record-secondary">{describirLinea(linea)}</small>}
            {linea.details?.serial && openSerial && <Boton variant="plain" onClick={() => openSerial(linea.details!.serial!)}>Historial de la serie</Boton>}
            {linea.timber && <small className="record-secondary">{maderaDeComprobante(document, linea)}</small>}</div>,
          cantidadLinea(linea), ...(document.kind === "open-cement" ? [] : [<div>
            {bob(linea.unitMinor) + unidadDeComprobante(document, linea) + tarifaLinea(linea)}
            {linea.details?.timberCatalogMinor != null && <small className="record-secondary">Catálogo · {bob(linea.details.timberCatalogMinor)}/pie tablar</small>}
          </div>]),
          bob(linea.subtotalMinor),
        ] }))} /></Tarjeta>}
      {!staffRole && !document.practice && document.kind === "purchase" && <FacturasProveedor compra={document.id} numero={document.number} />}
      {document.containers.length > 0 && <Tarjeta><TablaDatos caption="Envases" columns={["Tipo", "Entrada", "Entregados", "Devueltos", "Saldo del cliente"]}
        rows={document.containers.map((fila) => ({ id: fila.name, cells: [fila.name, fila.added, fila.delivered, fila.returned, fila.customerBalance ?? "—"] }))} /></Tarjeta>}
      {deliveries && document.kind === "sale" && <PanelEntrega document={document} />}
      {!staffRole && <div className="inline-actions">
        {document.kind === "quote" && !document.linked && <Boton onClick={() => convert(document)}>Preparar venta desde la cotización</Boton>}
        {["sale", "exchange"].includes(document.kind) && document.lines.some((linea) => cantidadRestante(linea) > 0) &&
          <Boton variant="secondary" onClick={() => setAction("return")}>Registrar devolución</Boton>}
        {["sale", "exchange"].includes(document.kind) && document.lines.some((linea) => linea.details?.apparel && cantidadRestante(linea) > 0) &&
          <Boton onClick={() => setAction("exchange")}>Iniciar cambio</Boton>}
        {document.kind === "expense" && !document.linked &&
          <Boton variant="secondary" onClick={() => setAction("void")}>Anular gasto</Boton>}
      </div>}
      {action === "return" && <EditarDevolucion document={document} close={() => setAction(null)} />}
      {action === "exchange" && <EditarCambio document={document} close={() => setAction(null)} />}
      {action === "void" && <EditarAnulacion document={document} close={() => setAction(null)} />}
    </>}
  </div>;
}

function tituloComprobante(kind: string) {
  const nombre = nombreComprobante(kind);
  if (kind === "hold-lot" || kind === "release-lot" || esComprobanteOperativo(kind)) return nombre;
  return nombre + (["exchange", "containers", "expense", "collect", "close-cash"].includes(kind) ? " confirmado" : " confirmada");
}

// Vincula la devolución con líneas de la venta original, para que el servidor pueda verificar lo que queda por devolver.
function EditarDevolucion({ document, close }: { document: EntryDocument; close: () => void }) {
  const [chosen, setChosen] = useState<Record<string, { quantity: string; restock: boolean }>>({});
  const [nota, setNote] = useState("");
  const [metodo, setMethod] = useState(document.method && document.method !== "credit" ? document.method : "cash");
  const { showDocument } = useComercio();
  const formulario = useFormularioComercial();
  return <FormularioOperacion title="Devolución parcial o total" onClose={close} error={formulario.error} blocked={formulario.blocked}
    action="Confirmar devolución" onSubmit={(evento) => {
      evento.preventDefault();
      void formulario.submit(() => {
        const lineas = document.lines.flatMap((linea) => {
          const elemento = chosen[linea.lineId];
          if (!elemento || Number(elemento.quantity.replace(",", ".")) <= 0 || !elemento.quantity) return [];
          const measured = linea.details?.measure;
          return [{ productId: linea.productId, originalLineId: linea.lineId,
            quantity: measured ? 1 : Number(elemento.quantity), restock: elemento.restock,
            measure: measured ? { quantity: elemento.quantity.trim(), unit: unidadDevolucion(measured) } : undefined }];
        });
        if (!lineas.length) throw new Error("Indica al menos una pieza para devolver.");
        return { kind: "return", sourceId: document.id, note: nota, method: metodo, lines: lineas };
      }, (resultado) => showDocument(resultado.entityId));
    }}>
    {document.lines.filter((linea) => cantidadRestante(linea) > 0).map((linea) => {
      const withoutStock = linea.details?.printing || linea.details?.isService;
      const actual = chosen[linea.lineId] ?? { quantity: "0", restock: !withoutStock };
      const remaining = cantidadRestante(linea);
      const measured = linea.details?.measure;
      return <div className="return-line" key={linea.lineId}>
        <CampoTexto label={(linea.details?.printing ? "Caras a devolver de " : linea.details?.specialty?.countUnit === "pair" ? "Pares a devolver de " :
          measured ? "Cantidad a devolver (" + etiquetasUnidades[unidadDevolucion(measured)] + ") de " :
          linea.details?.isService ? "Cantidad a reembolsar de " : "Piezas a devolver de ") +
          linea.name + (linea.timber ? " · " + maderaDeComprobante(document, linea) : linea.details ? " · " + describirLinea(linea) : "")}
          hint={remaining + " disponibles de la venta original"}
          type="number" min={0} max={remaining} step={measured && unidadDevolucion(measured) !== "piece" ? 0.001 : 1} value={actual.quantity}
          onChange={(evento) => setChosen({ ...chosen, [linea.lineId]: { ...actual, quantity: evento.target.value } })} />
        {!withoutStock && <label className="trade-check"><input type="checkbox" checked={actual.restock}
          onChange={(evento) => setChosen({ ...chosen, [linea.lineId]: { ...actual, restock: evento.target.checked } })} />
          {linea.details?.serial ? "Enviar a inspección" : "Reintegrar a existencias"}</label>}
      </div>;
    })}
    {document.method === "credit" && <p>La devolución reduce primero el saldo fiado. Si corresponde, el excedente se reembolsa por el método elegido.</p>}
    <CampoTexto label="Motivo de la devolución" maxLength={240} required value={nota} onChange={(evento) => setNote(evento.target.value)} />
    <CampoPago value={metodo} onChange={setMethod} />
  </FormularioOperacion>;
}

function EditarAnulacion({ document, close }: { document: EntryDocument; close: () => void }) {
  const [nota, setNote] = useState("");
  const { showDocument } = useComercio();
  const formulario = useFormularioComercial();
  return <FormularioOperacion title="Anular gasto" onClose={close} error={formulario.error} blocked={formulario.blocked} action="Confirmar anulación"
    onSubmit={(evento) => {
      evento.preventDefault();
      void formulario.submit(() => ({ kind: "void-expense", sourceId: document.id, note: nota }), (resultado) => showDocument(resultado.entityId));
    }}>
    <p>Se revertirá un gasto de <strong>{bob(document.totalMinor)}</strong> registrado con {etiquetaFormaPago(document.method)}.</p>
    <CampoTexto label="Motivo de anulación" required maxLength={240} value={nota} onChange={(evento) => setNote(evento.target.value)} />
  </FormularioOperacion>;
}
