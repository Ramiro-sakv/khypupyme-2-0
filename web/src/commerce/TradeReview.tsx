// Presenta los datos revisables antes de confirmar. TradePage mantiene la captura, el borrador y el envío.

import { useState } from "react";
import type { FormEventHandler, RefObject } from "react";
import { Alert, Button, TextField } from "../ui/Primitives";
import { ReviewDock } from "../ui/ReviewDock";
import { ContainerFields } from "../retail/Containers";
import type { useContainerBalances } from "../retail/Containers";
import { CustomerEditor } from "./CustomerEditor";
import { useCommerceData } from "./CommerceContext";
import { LoadFeedback, Pages, PaymentField, SearchForm } from "./CommerceUi";
import { bob, dateLabel } from "./models";
import type { Customer, Page } from "./models";
import { baseUnit, quantityLabel, unitLabels } from "../retail/measures";
import { displayMeasure, faceUnit, lengthUnit, timberVolume } from "../timber/measures";
import type { prepareTradeCart } from "./tradeCart";
import type { TradeDraft, TradeKind } from "./tradeCart";

type CartSummary = Pick<ReturnType<typeof prepareTradeCart>, "timber" | "timberLines" | "lines" | "gross" | "discount">;
type ReviewFields = Pick<TradeDraft, "customer" | "containers" | "discount" | "method" | "note">;

type ReviewProps = {
  kind: TradeKind; operation: string; cartFocus: RefObject<HTMLHeadingElement | null>;
  visible: boolean; description?: string; cart: CartSummary; draft: ReviewFields; workCustomer?: { name: string };
  totalText: string; totalPending: boolean; frozen: boolean; reviewed: boolean; confirmBlocked: boolean;
  availability: { unavailable: boolean; pendingOrMissing: boolean; canRetry: boolean; retry: () => void };
  payment: { creditAllowed: boolean; creditBlocked: boolean; requiresCustomer: boolean; nonCash: boolean; maxDiscount?: number };
  missingService: boolean; quoteDays?: number; balances?: ReturnType<typeof useContainerBalances>;
  containerError?: string; submitError?: string;
  onUpdate: (fields: Partial<ReviewFields>) => void;
  onReview: (reviewed: boolean) => void; onSubmit: FormEventHandler<HTMLFormElement>;
};

export function TradeReview({
  kind, operation, cartFocus, visible, description, cart, draft, workCustomer, totalText, totalPending,
  frozen, reviewed, confirmBlocked, availability, payment, missingService, quoteDays, balances,
  containerError, submitError, onUpdate, onReview, onSubmit,
}: ReviewProps) {
  const stockIn = kind === "stock-in";
  const isPurchase = kind === "purchase" || stockIn;
  const quote = kind === "quote";

  return <ReviewDock cartFocus={cartFocus} total={totalText} operation={operation} visible={visible} description={description}>
    <ReviewItems cart={cart} isPurchase={isPurchase} total={totalText} />
    {workCustomer ? <p>Cliente del trabajo · <strong>{workCustomer.name}</strong></p> : !isPurchase && <Buyer selected={draft.customer} disabled={frozen}
      onChange={(customer) => onUpdate({ customer })} />}
    <form className="account-form" onSubmit={onSubmit}>
      {balances && <details className="buyer"><summary>Envases entregados y devueltos</summary>
        <ContainerFields balances={balances} draft={draft.containers ?? {}} customer={draft.customer?.id} disabled={frozen}
          update={(draft) => onUpdate({ containers: draft })} />
      </details>}
      {!isPurchase && <TextField label="Descuento total (Bs)" inputMode="decimal" value={draft.discount} disabled={frozen}
        onChange={(event) => onUpdate({ discount: event.target.value })} />}
      {!quote && !stockIn && <PaymentField cash={!payment.nonCash} value={payment.creditBlocked || (payment.nonCash && draft.method === "cash") ? "" : draft.method} credit={kind === "sale" && payment.creditAllowed} disabled={frozen}
        onChange={(method) => { if (!frozen) onUpdate({ method }); }} />}
      <TextField label={stockIn ? "Motivo de la entrada" : "Referencia (opcional)"} required={stockIn} maxLength={240} value={draft.note} disabled={frozen}
        onChange={(event) => onUpdate({ note: event.target.value })} />
      {totalPending && <Alert>Revisa las cantidades, importes y el descuento antes de confirmar.</Alert>}
      {availability.unavailable && <Alert>Verifica disponibilidad y precios de las líneas en el carrito.</Alert>}
      {quote && availability.pendingOrMissing && <Alert>Hay existencias pendientes de verificar o con faltantes. Se revisarán al convertir la cotización en venta.</Alert>}
      {payment.maxDiscount !== undefined && <Alert tone="error">El negocio permite un descuento máximo del {payment.maxDiscount}%.</Alert>}
      {payment.creditBlocked && <Alert tone="error">Los fiados nuevos están desactivados. Elige otra forma de pago.</Alert>}
      {quote && quoteDays !== undefined && <p className="muted">Vigencia desde la emisión · {quoteDays} días</p>}
      {payment.requiresCustomer && <Alert>El fiado requiere un cliente registrado y un importe positivo.</Alert>}
      {missingService && <Alert>Añade el servicio del trabajo antes de confirmar.</Alert>}
      {containerError && <Alert tone="error">{containerError}</Alert>}
      {submitError && <Alert tone="error">{submitError}</Alert>}
      {availability.canRetry &&
        <Button variant="secondary" onClick={availability.retry}>Volver a consultar existencias</Button>}
      <label className="trade-check">
        <input type="checkbox" checked={reviewed} disabled={frozen || totalPending}
          onChange={(event) => onReview(event.target.checked)} />
        He revisado el importe de {totalText}
      </label>
      <Button type="submit" icon="check" disabled={confirmBlocked}>Confirmar {operation}</Button>
    </form>
  </ReviewDock>;
}

// Usa los subtotales del carrito, incluidos los centavos asignados a cada medida.
function ReviewItems({ cart, isPurchase, total }: { cart: CartSummary; isPurchase: boolean; total: string }) {
  const timberRows = cart.timber.groups.flatMap((group) => group.rows);
  const timberPieces = timberRows.reduce((sum, row) => sum + row.quantity, 0);

  return <section className="review-items" aria-label="Resumen de artículos">
    <dl className="amount-breakdown">
      <div><dt>Artículos y grupos</dt><dd>{cart.lines.length + cart.timberLines.length}</dd></div>
      {cart.timberLines.length > 0 && <>
        <div><dt>Piezas de madera capturadas</dt><dd>{quantityLabel(timberPieces)}</dd></div>
        <div><dt>Pies tablares</dt><dd>{timberVolume(timberRows, "imperial")}</dd></div>
      </>}
      {!!cart.discount && <><div><dt>Importe antes del descuento</dt><dd>{bob(cart.gross)}</dd></div>
        <div><dt>Descuento</dt><dd>{bob(cart.discount)}</dd></div></>}
      <div><dt>Total</dt><dd>{total}</dd></div>
    </dl>
    <ul className="review-item-list">
      {cart.timberLines.map((line, index) => {
        const group = cart.timber.groups[index];
        const first = group.rows[0];
        const units = line.timber.units;
        const unit = isPurchase && !line.timberCostUnit ? "pieza" : "pie tablar";
        return <li key={line.key ?? line.id}>
          <div className="review-item-heading"><strong>{line.name}</strong>
            <span>{group.total === null ? "Pendiente" : bob(group.total)}</span></div>
          {first ? <>
            <small>Largo {displayMeasure(first.timber.lengthMicros, units, "length")} {lengthUnit(units)} · Espesor {displayMeasure(first.timber.thicknessMicros, units, "face")} {faceUnit(units)}</small>
            <small>Anchos ({faceUnit(units)}) · {group.rows.map((row) => displayMeasure(row.timber.widthMicros, units, "face") + " × " + row.quantity).join(" · ")}</small>
            <small>{quantityLabel(group.rows.reduce((sum, row) => sum + row.quantity, 0))} piezas · {timberVolume(group.rows, "imperial")} pies tablares
              {group.total !== null && " · " + bob(first.charged) + " / " + unit}</small>
          </> : <small>Completa las medidas del grupo.</small>}
        </li>;
      })}
      {cart.lines.map(({ line, product, measure, quantity, requested, unitMinor, subtotal, serials, printing, tileRequest }) => {
        const variant = product?.apparel;
        const countUnit = product?.equipment ? "equipos" : product?.isService ? "servicios" :
          product?.specialty?.countUnit === "pair" ? "pares" : "unidades";
        const rateUnit = measure && unitLabels[isPurchase ? measure.unit : product?.retail?.unit ?? measure.unit];
        return <li key={line.key ?? line.id}>
          <div className="review-item-heading"><strong>{line.name}</strong>
            <span>{subtotal === null ? "Pendiente" : bob(subtotal)}</span></div>
          <small>{printing ? printing.job.copies + " copias · " + printing.faces + " caras impresas · " + printing.sheets + " hojas" :
            measure ? (measure.quantity || "Pendiente") + " " + unitLabels[measure.unit] +
              (measure.loose ? " + " + measure.loose + " unidades sueltas" : "") :
              quantity > 0 ? quantityLabel(quantity) + " " + countUnit : "Cantidad pendiente"}
            {unitMinor !== null && " · " + bob(unitMinor) + (rateUnit ? " / " + rateUnit : " por cada " + (printing ? "cara" : "unidad"))}</small>
          {measure && requested !== undefined && unitLabels[measure.unit] !== baseUnit(measure.unit) &&
            <small>Equivalencia en inventario · {quantityLabel(requested)} {baseUnit(measure.unit)}</small>}
          {(measure?.lot || measure?.expiresOn) && <small>{[measure.lot && "Lote " + measure.lot,
            measure.expiresOn && "Vence el " + dateLabel(measure.expiresOn)].filter(Boolean).join(" · ")}</small>}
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
function Buyer({ selected, disabled, onChange }: {
  selected?: TradeDraft["customer"]; disabled: boolean; onChange: (customer: TradeDraft["customer"]) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const { data, error, reload } = useCommerceData<Page<Customer>>("/customers?" + new URLSearchParams({ search, page: String(page) }));
  return <div className="buyer">
    <div className="page-heading">
      <strong>{selected?.name ?? "Cliente ocasional"}</strong>
      <Button variant="secondary" icon="plus" disabled={disabled} onClick={() => setEditing(!editing)}>Nuevo cliente</Button>
    </div>
    {editing && <CustomerEditor onClose={() => setEditing(false)} onSaved={(customer) => {
      onChange({ id: customer.id, name: customer.name }); setEditing(false);
    }} />}
    <details><summary>Elegir cliente registrado</summary>
      <SearchForm label="Buscar cliente por nombre o código" onSearch={(query) => { setSearch(query); setPage(1); }} />
      <Button variant="plain" disabled={disabled} onClick={() => onChange(undefined)}>Cliente ocasional</Button>
      {!data && <LoadFeedback error={error} reload={reload} />}
      {data?.items.length === 0 && <p>Sin clientes en esta búsqueda.</p>}
      <div className="buyer-options">{data?.items.map((customer) => <Button key={customer.id} variant="secondary" disabled={disabled}
        onClick={() => onChange({ id: customer.id, name: customer.name })}>{customer.name}</Button>)}</div>
      <Pages index={page} hasMore={data?.hasMore} onChange={setPage} />
    </details>
  </div>;
}
