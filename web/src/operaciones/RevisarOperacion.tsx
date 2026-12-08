// Presenta los datos revisables antes de confirmar. PantallaOperacion mantiene la captura, el borrador y el envío.

import { useState } from "react";
import type { FormEventHandler, RefObject } from "react";
import { Aviso, Boton, CampoTexto } from "../interfaz/Controles";
import { PanelRevision } from "../interfaz/PanelRevision";
import { CamposEnvases } from "../rubros/envases/Envases";
import type { useSaldoEnvases } from "../rubros/envases/Envases";
import { EditarCliente } from "../clientes/EditarCliente";
import { useDatosComerciales } from "./ContextoComercial";
import { EstadoCarga, Paginacion, CampoPago, FormularioBusqueda } from "./ControlesComerciales";
import { bob, etiquetaFecha } from "./modelos";
import type { Customer, Page } from "./modelos";
import { unidadBase, etiquetaCantidad, etiquetasUnidades } from "../rubros/lotes/medidas";
import { mostrarMedida, unidadAnchoEspesor, unidadLargo, volumenMadera } from "../rubros/maderas/medidas";
import type { prepararCarrito } from "./carrito";
import type { BorradorOperacion, TipoOperacion } from "./carrito";

type CartSummary = Pick<ReturnType<typeof prepararCarrito>, "timber" | "timberLines" | "lines" | "gross" | "discount">;
type ReviewFields = Pick<BorradorOperacion, "customer" | "containers" | "discount" | "method" | "note">;

type ReviewProps = {
  kind: TipoOperacion; operation: string; cartFocus: RefObject<HTMLHeadingElement | null>;
  visible: boolean; description?: string; cart: CartSummary; draft: ReviewFields; workCustomer?: { name: string };
  totalText: string; totalPending: boolean; frozen: boolean; reviewed: boolean; confirmBlocked: boolean;
  availability: { unavailable: boolean; pendingOrMissing: boolean; canRetry: boolean; retry: () => void };
  payment: { creditAllowed: boolean; creditBlocked: boolean; requiresCustomer: boolean; nonCash: boolean; maxDiscount?: number };
  missingService: boolean; quoteDays?: number; balances?: ReturnType<typeof useSaldoEnvases>;
  containerError?: string; submitError?: string;
  onUpdate: (fields: Partial<ReviewFields>) => void;
  onReview: (reviewed: boolean) => void; onSubmit: FormEventHandler<HTMLFormElement>;
};

export function ResumenOperacion({
  kind, operation: operacion, cartFocus, visible, description: descripcion, cart, draft: borrador, workCustomer, totalText, totalPending,
  frozen, reviewed, confirmBlocked, availability, payment, missingService, quoteDays, balances,
  containerError, submitError, onUpdate, onReview, onSubmit,
}: ReviewProps) {
  const stockIn = kind === "stock-in";
  const isPurchase = kind === "purchase" || stockIn;
  const cotizacion = kind === "quote";

  return <PanelRevision cartFocus={cartFocus} total={totalText} operation={operacion} visible={visible} description={descripcion}>
    <DetalleRevision cart={cart} isPurchase={isPurchase} total={totalText} />
    {workCustomer ? <p>Cliente del trabajo · <strong>{workCustomer.name}</strong></p> : !isPurchase && <ElegirComprador selected={borrador.customer} disabled={frozen}
      onChange={(cliente) => onUpdate({ customer: cliente })} />}
    <form className="account-form" onSubmit={onSubmit}>
      {balances && <details className="buyer"><summary>Envases entregados y devueltos</summary>
        <CamposEnvases balances={balances} draft={borrador.containers ?? {}} customer={borrador.customer?.id} disabled={frozen}
          update={(borrador) => onUpdate({ containers: borrador })} />
      </details>}
      {!isPurchase && <CampoTexto label="Descuento total (Bs)" inputMode="decimal" value={borrador.discount} disabled={frozen}
        onChange={(evento) => onUpdate({ discount: evento.target.value })} />}
      {!cotizacion && !stockIn && <CampoPago cash={!payment.nonCash} value={payment.creditBlocked || (payment.nonCash && borrador.method === "cash") ? "" : borrador.method} credit={kind === "sale" && payment.creditAllowed} disabled={frozen}
        onChange={(metodo) => { if (!frozen) onUpdate({ method: metodo }); }} />}
      <CampoTexto label={stockIn ? "Motivo de la entrada" : "Referencia (opcional)"} required={stockIn} maxLength={240} value={borrador.note} disabled={frozen}
        onChange={(evento) => onUpdate({ note: evento.target.value })} />
      {totalPending && <Aviso>Revisa las cantidades, importes y el descuento antes de confirmar.</Aviso>}
      {availability.unavailable && <Aviso>Verifica disponibilidad y precios de las líneas en el carrito.</Aviso>}
      {cotizacion && availability.pendingOrMissing && <Aviso>Hay existencias pendientes de verificar o con faltantes. Se revisarán al convertir la cotización en venta.</Aviso>}
      {payment.maxDiscount !== undefined && <Aviso tone="error">El negocio permite un descuento máximo del {payment.maxDiscount}%.</Aviso>}
      {payment.creditBlocked && <Aviso tone="error">Los fiados nuevos están desactivados. Elige otra forma de pago.</Aviso>}
      {cotizacion && quoteDays !== undefined && <p className="muted">Vigencia desde la emisión · {quoteDays} días</p>}
      {payment.requiresCustomer && <Aviso>El fiado requiere un cliente registrado y un importe positivo.</Aviso>}
      {missingService && <Aviso>Añade el servicio del trabajo antes de confirmar.</Aviso>}
      {containerError && <Aviso tone="error">{containerError}</Aviso>}
      {submitError && <Aviso tone="error">{submitError}</Aviso>}
      {availability.canRetry &&
        <Boton variant="secondary" onClick={availability.retry}>Volver a consultar existencias</Boton>}
      <label className="trade-check">
        <input type="checkbox" checked={reviewed} disabled={frozen || totalPending}
          onChange={(evento) => onReview(evento.target.checked)} />
        He revisado el importe de {totalText}
      </label>
      <Boton type="submit" icon="check" disabled={confirmBlocked}>Confirmar {operacion}</Boton>
    </form>
  </PanelRevision>;
}

// Usa los subtotales del carrito, incluidos los centavos asignados a cada medida.
function DetalleRevision({ cart, isPurchase, total }: { cart: CartSummary; isPurchase: boolean; total: string }) {
  const timberRows = cart.timber.groups.flatMap((group) => group.rows);
  const timberPieces = timberRows.reduce((sum, fila) => sum + fila.quantity, 0);

  return <section className="review-items" aria-label="Resumen de artículos">
    <dl className="amount-breakdown">
      <div><dt>Artículos y grupos</dt><dd>{cart.lines.length + cart.timberLines.length}</dd></div>
      {cart.timberLines.length > 0 && <>
        <div><dt>Piezas de madera capturadas</dt><dd>{etiquetaCantidad(timberPieces)}</dd></div>
        <div><dt>Pies tablares</dt><dd>{volumenMadera(timberRows, "imperial")}</dd></div>
      </>}
      {!!cart.discount && <><div><dt>Importe antes del descuento</dt><dd>{bob(cart.gross)}</dd></div>
        <div><dt>Descuento</dt><dd>{bob(cart.discount)}</dd></div></>}
      <div><dt>Total</dt><dd>{total}</dd></div>
    </dl>
    <ul className="review-item-list">
      {cart.timberLines.map((linea, index) => {
        const group = cart.timber.groups[index];
        const first = group.rows[0];
        const unidades = linea.timber.units;
        const unidad = isPurchase && !linea.timberCostUnit ? "pieza" : "pie tablar";
        return <li key={linea.key ?? linea.id}>
          <div className="review-item-heading"><strong>{linea.name}</strong>
            <span>{group.total === null ? "Pendiente" : bob(group.total)}</span></div>
          {first ? <>
            <small>Largo {mostrarMedida(first.timber.lengthMicros, unidades, "length")} {unidadLargo(unidades)} · Espesor {mostrarMedida(first.timber.thicknessMicros, unidades, "face")} {unidadAnchoEspesor(unidades)}</small>
            <small>Anchos ({unidadAnchoEspesor(unidades)}) · {group.rows.map((fila) => mostrarMedida(fila.timber.widthMicros, unidades, "face") + " × " + fila.quantity).join(" · ")}</small>
            <small>{etiquetaCantidad(group.rows.reduce((sum, fila) => sum + fila.quantity, 0))} piezas · {volumenMadera(group.rows, "imperial")} pies tablares
              {group.total !== null && " · " + bob(first.charged) + " / " + unidad}</small>
          </> : <small>Completa las medidas del grupo.</small>}
        </li>;
      })}
      {cart.lines.map(({ line: linea, product: producto, measure, quantity: cantidad, requested: solicitado, unitMinor, subtotal, serials, printing, tileRequest }) => {
        const variant = producto?.apparel;
        const countUnit = producto?.equipment ? "equipos" : producto?.isService ? "servicios" :
          producto?.specialty?.countUnit === "pair" ? "pares" : "unidades";
        const rateUnit = measure && etiquetasUnidades[isPurchase ? measure.unit : producto?.retail?.unit ?? measure.unit];
        return <li key={linea.key ?? linea.id}>
          <div className="review-item-heading"><strong>{linea.name}</strong>
            <span>{subtotal === null ? "Pendiente" : bob(subtotal)}</span></div>
          <small>{printing ? printing.job.copies + " copias · " + printing.faces + " caras impresas · " + printing.sheets + " hojas" :
            measure ? (measure.quantity || "Pendiente") + " " + etiquetasUnidades[measure.unit] +
              (measure.loose ? " + " + measure.loose + " unidades sueltas" : "") :
              cantidad > 0 ? etiquetaCantidad(cantidad) + " " + countUnit : "Cantidad pendiente"}
            {unitMinor !== null && " · " + bob(unitMinor) + (rateUnit ? " / " + rateUnit : " por cada " + (printing ? "cara" : "unidad"))}</small>
          {measure && solicitado !== undefined && etiquetasUnidades[measure.unit] !== unidadBase(measure.unit) &&
            <small>Equivalencia en inventario · {etiquetaCantidad(solicitado)} {unidadBase(measure.unit)}</small>}
          {(measure?.lot || measure?.expiresOn) && <small>{[measure.lot && "Lote " + measure.lot,
            measure.expiresOn && "Vence el " + etiquetaFecha(measure.expiresOn)].filter(Boolean).join(" · ")}</small>}
          {variant && <small>Talla {variant.size} · {variant.color}</small>}
          {tileRequest && (tileRequest.tone || tileRequest.caliber) &&
            <small>{[tileRequest.tone && "Tono " + tileRequest.tone, tileRequest.caliber && "Calibre " + tileRequest.caliber].filter(Boolean).join(" · ")}</small>}
          {!!serials?.length && <small>Series · {serials.join(", ")}</small>}
        </li>;
      })}
    </ul>
  </section>;
}

// Permite elegir cliente durante la revisión, de modo que se pueda volver al carrito con el cliente elegido y la captura intacta.
function ElegirComprador({ selected: seleccionado, disabled, onChange }: {
  selected?: BorradorOperacion["customer"]; disabled: boolean; onChange: (customer: BorradorOperacion["customer"]) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [search, setSearch] = useState("");
  const [pagina, setPage] = useState(1);
  const { data, error, reload } = useDatosComerciales<Page<Customer>>("/customers?" + new URLSearchParams({ search, page: String(pagina) }));
  return <div className="buyer">
    <div className="page-heading">
      <strong>{seleccionado?.name ?? "Cliente ocasional"}</strong>
      <Boton variant="secondary" icon="plus" disabled={disabled} onClick={() => setEditing(!editing)}>Nuevo cliente</Boton>
    </div>
    {editing && <EditarCliente onClose={() => setEditing(false)} onSaved={(cliente) => {
      onChange({ id: cliente.id, name: cliente.name }); setEditing(false);
    }} />}
    <details><summary>Elegir cliente registrado</summary>
      <FormularioBusqueda label="Buscar cliente por nombre o código" onSearch={(consulta) => { setSearch(consulta); setPage(1); }} />
      <Boton variant="plain" disabled={disabled} onClick={() => onChange(undefined)}>Cliente ocasional</Boton>
      {!data && <EstadoCarga error={error} reload={reload} />}
      {data?.items.length === 0 && <p>Sin clientes en esta búsqueda.</p>}
      <div className="buyer-options">{data?.items.map((cliente) => <Boton key={cliente.id} variant="secondary" disabled={disabled}
        onClick={() => onChange({ id: cliente.id, name: cliente.name })}>{cliente.name}</Boton>)}</div>
      <Paginacion index={pagina} hasMore={data?.hasMore} onChange={setPage} />
    </details>
  </div>;
}
