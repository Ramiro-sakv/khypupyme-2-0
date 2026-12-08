// Pantalla compartida por compras, ventas, cotizaciones y entradas manuales. Organiza la captura, el cálculo del carrito y el envío al servidor.

import { useEffect, useRef, useState } from "react";
import { get } from "../infraestructura/clienteApi";
import { Aviso, Boton, Tarjeta, TablaDatos, EstadoVacio, CampoTexto } from "../interfaz/Controles";
import { Icono } from "../interfaz/Icono";
import type { FormEvent } from "react";
import { CatalogoOperacion } from "../catalogo/CatalogoOperacion";
import { ResumenOperacion } from "./RevisarOperacion";
import { prepararCarrito } from "./carrito";
import type { BorradorOperacion, TipoOperacion, LineaOperacion } from "./carrito";
import { CabeceraOperacion } from "./EncabezadoOperacion";
import { PantallaHistorial } from "../comprobantes/Comprobantes";
import type { OperatingPolicy } from "../negocios/modelos";
import { useComercio } from "./ContextoComercial";
import { CabeceraComercial, EstadoCarga, useFormularioComercial } from "./ControlesComerciales";
import { bob, importeEditable } from "./modelos";
import type { CommandLine, EntryDocument, Product } from "./modelos";
import { useBorrador } from "./usarBorrador";
import { CapturarMadera } from "../rubros/maderas/CamposMadera";
import { mostrarMedida, tarifaMadera, unidadesDe } from "../rubros/maderas/medidas";
import type { UnidadesMadera } from "../rubros/maderas/medidas";
import { claveExistencia } from "../rubros/maderas/operaciones";
import { AvisoDisponibilidad, useDisponibilidad } from "../inventario/disponibilidad";
import { CapturarPresentacion } from "../rubros/lotes/CapturarPresentacion";
import { ElegirSerie } from "../rubros/equipos/ElegirSerie";
import { equivalencia } from "../rubros/lotes/equivalencia";
import { etiquetasUnidades } from "../rubros/lotes/medidas";
import { prepararMovimientosEnvases, useSaldoEnvases } from "../rubros/envases/Envases";
import { ElegirLoteMascotas } from "../rubros/lotes/LotesMascotas";
import { ResumenEspecialidad } from "../rubros/especialidades/CamposEspecialidad";
import { CamposImpresion } from "../rubros/impresion/CamposImpresion";
import { CamposCeramica } from "../rubros/materiales/CamposMateriales";
import type { Work } from "../servicios/trabajos";

export type { TipoOperacion } from "./carrito";

// Estos valores son el punto de partida de un carrito nuevo. Si ya existe un borrador para ese contexto, useDraft restaura sus datos.
function borradorVacio(metodo = "cash"): BorradorOperacion { return { lines: [], discount: "0", method: metodo, note: "" }; }
const titles: Record<TipoOperacion, string> = { sale: "Venta nueva", purchase: "Compra nueva", quote: "Cotización nueva", "stock-in": "Entrada manual de inventario" };
const label: Record<TipoOperacion, string> = { sale: "venta", purchase: "compra", quote: "cotización", "stock-in": "entrada" };

export function PantallaOperacion({ kind, proposal, dismissProposal, onHistory, units: unidades = "imperial", industry, work, workService, onWorkBack, scan, onStockBack, onOpenCatalog, showHistory = false, setShowHistory, policy }: {
  kind: TipoOperacion; proposal?: EntryDocument; dismissProposal: () => void; onHistory: () => void; units?: UnidadesMadera; industry?: string;
  work?: Work; workService?: Product; onWorkBack?: () => void; scan?: boolean;
  onStockBack?: () => void;
  onOpenCatalog?: () => void;
  showHistory?: boolean;
  policy?: OperatingPolicy;
  setShowHistory?: (visible: boolean) => void;
}) {
  // El espacio de trabajo identifica la cuenta, el negocio y la ruta de su API.
  const workspace = useComercio();
  const warehousePayment = workspace.staffRole === "warehouse" && kind === "purchase";
  const initialDraft = borradorVacio(warehousePayment ? "transfer" : policy?.defaultPayment);
  // La clave separa cada borrador por negocio, tipo de operación y trabajo vinculado.
  const draftKey = workspace.scope + ":" + kind + (work ? ":work:" + work.id : "");
  const { value: valor, update: guardarBorrador, ready, error, flush, reload } = useBorrador(draftKey, work ? { ...initialDraft, note: work.title,
    lines: workService ? [{ id: workService.id, name: workService.name, quantity: "1", priceMinor: workService.priceMinor, cost: "" }] : [] } : initialDraft);
  const [acknowledged, setAcknowledged] = useState("");
  const [stockVersion, setStockVersion] = useState(0);

  // Todos los cambios pasan por esta función para guardar el borrador y mantener la revisión ligada a lo que se va a enviar.
  function update(produce: (draft: BorradorOperacion) => BorradorOperacion) {
    // Si cambia la operación, la persona tiene que revisar otra vez el importe.
    setAcknowledged("");
    guardarBorrador((borrador) => {
      const siguiente = produce(borrador);
      // Una edición de las líneas invalida la comprobación de sus existencias.
      if (siguiente.lines !== borrador.lines) setStockVersion((version) => version + 1);
      return siguiente;
    });
  }

  const cart = useRef<HTMLHeadingElement>(null);
  const stockIn = kind === "stock-in";
  const isPurchase = kind === "purchase" || stockIn;
  // Pide en un solo lote las fichas vigentes de todos los productos del borrador.
  const actual = useProductosVigentes([...new Set(valor.lines.map((linea) => linea.id))].join(","));
  const formulario = useFormularioComercial();
  const confirmation = workspace.confirmation;
  // Mientras se envía o queda pendiente el comando de este borrador, la interfaz protege la captura original para poder consultar ese mismo intento.
  const frozen = formulario.processing || workspace.pending?.draft?.key === draftKey;
  const cotizacion = kind === "quote";
  const mixed = industry === "beverages";
  const withContainers = mixed && kind === "sale";
  const petSale = industry === "pets" && kind === "sale";
  const containerBalances = useSaldoEnvases(withContainers, valor.customer?.id);
  const containers = prepararMovimientosEnvases(valor.containers ?? {}, containerBalances.data, valor.customer?.id);

  useEffect(() => {
    if (confirmation?.draft?.key === draftKey) void reload();
  }, [confirmation, draftKey, reload]);

  const preparedCart = prepararCarrito(valor, actual.data, isPurchase, mixed);
  const { discount, timber, timberLines, lines: lineas, stockLines, invalidSeries, duplicateLots, gross, commercialGroups, limitReached, total, catalogChanged } = preparedCart;
  const stockCheck = useDisponibilidad(stockLines, isPurchase, cotizacion, stockVersion);

  // Una línea queda bloqueada si faltan unidades o la API informa otro impedimento.
  const failedChecks = stockCheck.checks?.filter((fila) => fila.requested > fila.available || !!fila.reason) ?? [];
  // Una comprobación pendiente también impide confirmar la venta.
  const stockBlocked = (stockLines.length > 0 && !stockCheck.checks) || failedChecks.length > 0;
  const stockByMeasure = new Map(stockCheck.checks?.flatMap((fila) => fila.timber
    ? [[claveExistencia(fila.productId, fila.timber), fila.available] as const] : []));
  const stockByProduct = new Map(stockCheck.checks?.flatMap((fila) => !fila.timber && !fila.serial
    ? [[fila.productId + (fila.lot ? ":" + fila.lot : ""), fila] as const] : []));
  // Las cotizaciones pueden guardarse aunque la comprobación de stock dé un aviso.
  const unavailable = catalogChanged || ((kind === "sale" || isPurchase) && stockBlocked);

  // Una venta que nace de un trabajo conserva su cliente. En el resto de operaciones se usa la selección del carrito.
  const customerId = work?.customerId ?? valor.customer?.id;
  const payingOnCredit = kind === "sale" && valor.method === "credit";
  const creditAllowed = policy?.allowNewCredit ?? true;
  const requiresCustomer = payingOnCredit && creditAllowed && (!customerId || total === 0);
  const creditBlocked = payingOnCredit && !creditAllowed;
  const maxDiscount = policy?.maxDiscountPercent ?? 100;
  const discountBlocked = !valor.quote && discount !== null && discount * 100 > gross * maxDiscount;
  const missingService = !!work?.serviceId && !valor.lines.some((linea) => linea.id === work.serviceId && linea.quantity === "1");
  // La casilla de revisión queda ligada a los datos concretos que se van a enviar.
  const reviewKey = JSON.stringify([
    valor.lines, valor.discount, valor.method, customerId, valor.quote, total,
    timber.commands, valor.containers, work?.revision
  ]);
  // Habilitar Confirmar exige importes completos, catálogos y stock vigentes cuando corresponde, reglas del negocio y revisión del importe actual.
  const canSend = total !== null && !unavailable && !requiresCustomer && !creditBlocked &&
    (!warehousePayment || valor.method === "qr" || valor.method === "transfer") &&
    !discountBlocked && !missingService && !error && !containers.error &&
    (!stockIn || !!valor.note.trim()) && acknowledged === reviewKey;
  const totalText = total === null ? "Pendiente" : bob(total);

  // Crea la captura que corresponde a la ficha elegida. Un producto de madera necesita medidas distintas a las de una unidad que se sigue por serie.
  function add(producto: Product, newLot = false) {
    if (isPurchase && (producto.isService || producto.specialty?.material?.cement?.isBulk)) return;
    update((currentDraft) => {
      if (producto.timber) {
        if (currentDraft.lines.length >= 100) return currentDraft;
        return { ...currentDraft, lines: [...currentDraft.lines, { id: producto.id, key: crypto.randomUUID(),
          name: producto.name, quantity: "", priceMinor: producto.priceMinor, cost: "", rates: producto.timber, timberCostUnit: isPurchase ? "board-foot" : undefined,
          timber: { units: unidades, length: "", thickness: "", widths: "" } }] };
      }
      const existing = currentDraft.lines.find((linea) => linea.id === producto.id);
      if (existing && !newLot) {
        if (producto.id === work?.serviceId || producto.equipment && !cotizacion || producto.specialty?.printing) return currentDraft;
        const cantidad = Number(existing.quantity.replace(",", "."));
        return { ...currentDraft, lines: currentDraft.lines.map((linea) => linea === existing
          ? { ...linea, quantity: String(Math.min(1_000_000, Math.round(((cantidad || 0) + 1) * 1000) / 1000)) } : linea) };
      }
      if (currentDraft.lines.length >= 100 ||
        !existing && new Set(currentDraft.lines.filter((linea) => !linea.timber).map((linea) => linea.id)).size >= 20) return currentDraft;
      return { ...currentDraft, lines: [...currentDraft.lines, { id: producto.id, name: producto.name,
        key: newLot ? crypto.randomUUID() : undefined,
        quantity: "1", priceMinor: producto.priceMinor, cost: "",
        measure: producto.retail ? { unit: producto.specialty?.material?.tile || (isPurchase && producto.retail.unit === "piece" && producto.retail.boxSize > 1) ? "box" :
          isPurchase && producto.retail.unit === "m" ? "roll" : producto.retail.unit } : undefined,
        printing: producto.specialty?.printing ? { copies: "1", facesPerCopy: "1", duplex: false } : undefined,
        series: producto.equipment && !cotizacion ? "" : undefined }] };
    });
  }

  // Localiza una línea por su identificador de carrito para cambiar sus campos sin reemplazar las demás líneas.
  function edit(id: string, fields: Partial<LineaOperacion>) {
    update((borrador) => ({ ...borrador, lines: borrador.lines.map((linea) => (linea.key ?? linea.id) === id ? { ...linea, ...fields } : linea) }));
  }
  function remove(id: string) {
    update((borrador) => ({ ...borrador, lines: borrador.lines.filter((linea) => (linea.key ?? linea.id) !== id) }));
  }

  function submit(evento: FormEvent<HTMLFormElement>) {
    // React maneja el formulario para conservar la pantalla y el borrador.
    evento.preventDefault();
    if (!canSend) return;

    // Prepara el comando. El servidor vuelve a validar las líneas y sus importes.
    // flush guarda el borrador antes del envío. El resultado confirmado abre el comprobante.
    void formulario.submit(() => ({
      kind,
      method: cotizacion || stockIn ? undefined : valor.method,
      customerId: isPurchase ? undefined : customerId,
      workLink: work ? { id: work.id, revision: work.revision } : undefined,
      discountMinor: discount ?? undefined,
      sourceId: valor.quote,
      note: valor.note,
      containers: containers.moves.length ? containers.moves : undefined,
      lines: [
        ...lineas.map(({ line: linea, quantity: cantidad, unitMinor, measure, serials, printing, tileRequest }): CommandLine => ({
          productId: linea.id,
          // La cantidad detallada de estos rubros viaja en measure o printing.
          quantity: measure || printing ? 1 : cantidad,
          unitMinor,
          measure,
          serials,
          printing: printing?.job,
          tile: tileRequest
        })),
        ...timber.commands
      ],
    }), (resultado) => workspace.showDocument(resultado.entityId), flush);
  }

  const area = !work && (kind === "sale" || kind === "purchase") ? kind : undefined;
  const historyTitle = kind === "purchase" ? "Historial de compras" : "Historial de ventas";
  const modeTitle = area === "purchase" ? "Registrar compra" : "Registrar venta";
  if (!ready) return <><CabeceraComercial title={titles[kind]} /><EstadoCarga error={error || undefined} reload={() => void reload()} /></>;

  const editor = <div className="trade-pane commerce-stack" hidden={showHistory}>
    {stockIn ? <Aviso>Indica las cantidades, el costo de las existencias y el motivo de la entrada. Este movimiento no registra un pago.</Aviso> : null}
    {valor.lines.length > 0 && <p className="trade-draft-note"><Icono name="document" /> Borrador local · Se registra al confirmar</p>}
    {work && <Aviso>{work.title} · {work.customerName}{work.budgetMinor == null ? "" : " · Presupuesto " + bob(work.budgetMinor)}</Aviso>}
    {workService && !workService.active && <Aviso tone="error">El servicio del trabajo está archivado. Actívalo en Catálogo para cobrar.</Aviso>}
    {missingService && workService && <Tarjeta><Aviso>Falta el servicio del trabajo. Añade una unidad para continuar.</Aviso>
      <Boton disabled={frozen} variant="secondary" onClick={() => valor.lines.some((linea) => linea.id === workService.id)
        ? edit(workService.id, { quantity: "1" }) : add(workService)}>Usar una unidad de {workService.name}</Boton></Tarjeta>}
    {cotizacion && <Aviso>La cotización tiene siete días de vigencia. Al convertirla, la venta verifica precio y existencias.</Aviso>}
    {error && <Aviso tone="error">{error}<br /><Boton variant="secondary" onClick={() => void reload()}>Cargar borrador guardado</Boton></Aviso>}
    {proposal && !frozen && <Tarjeta>
      <h2>Cotización {proposal.number}</h2>
      <p>{valor.lines.length ? "Cargar esta cotización reemplazará los artículos del borrador de venta." : "Carga los artículos para revisar y cobrar la venta."}</p>
      <div className="inline-actions commerce-top">
        <Boton variant="secondary" onClick={dismissProposal}>Omitir</Boton>
        <Boton onClick={() => {
          update(() => ({ ...initialDraft, quote: proposal.id, note: proposal.note, discount: importeEditable(proposal.discountMinor),
            customer: proposal.customerId && proposal.customerName ? { id: proposal.customerId, name: proposal.customerName } : undefined,
            lines: proposal.lines.map((linea) => ({ id: linea.productId, name: linea.name, quantity: linea.details?.measure?.quantity ?? String(linea.quantity),
              priceMinor: linea.unitMinor, cost: "", key: linea.timber ? linea.lineId : undefined,
              measure: linea.details?.measure ? { unit: linea.details.measure.unit, loose: linea.details.measure.loose } : undefined,
              tile: linea.details?.tile?.request,
              printing: linea.details?.printing ? { copies: String(linea.details.printing.job.copies),
                facesPerCopy: String(linea.details.printing.job.facesPerCopy), duplex: linea.details.printing.job.duplex } : undefined,
              series: linea.details?.direction === "choose-series" ? "" : undefined,
              rates: linea.timber ? { species: linea.species ?? "", superShortMinor: linea.unitMinor, shortMinor: linea.unitMinor, longMinor: linea.unitMinor } : undefined,
              manualPrice: linea.timber && linea.details?.timberCatalogMinor != null ? importeEditable(linea.unitMinor) : undefined,
              timber: linea.timber ? { units: unidadesDe(proposal.timberUnits), length: "", thickness: "", widths: "",
                selection: { timber: linea.timber, quantity: String(linea.quantity) } } : undefined })) }));
          dismissProposal();
        }}>Cargar cotización</Boton>
      </div>
    </Tarjeta>}
    <div className="trade-split">
      <CatalogoOperacion industry={industry} isPurchase={isPurchase} stockIn={stockIn} frozen={frozen} scan={scan}
        hasItems={valor.lines.length > 0} add={add} focusCart={() => cart.current?.focus()} onOpenCatalog={onOpenCatalog}
        canAdd={(producto) => producto.timber ? valor.lines.length < 100 :
          !!producto.apparel || commercialGroups < 20 || lineas.some((elemento) => elemento.line.id === producto.id)} />
      <Tarjeta className="trade-cart">
        <div className="page-heading">
          <h2 ref={cart} tabIndex={-1}>Carrito</h2>
          <strong className="trade-total" aria-live="polite">Total de {label[kind]} · {totalText}</strong>
        </div>
        {valor.quote && <div className="inline-actions">
          <p>Venta vinculada a cotización</p>
          <Boton variant="plain" disabled={frozen} onClick={() => update((borrador) => ({ ...borrador, quote: undefined }))}>Quitar vínculo</Boton>
        </div>}
        {valor.lines.length === 0 && <EstadoVacio title="Empieza seleccionando un producto" icon="cart">
          Las cantidades y el importe aparecerán aquí.
        </EstadoVacio>}
        {lineas.some((fila) => !fila.line.measure && !fila.line.printing && fila.line.series === undefined && !fila.product?.equipment) &&
          <TablaDatos caption="Líneas del borrador" columns={["Producto", industry === "footwear" ? "Pares" : "Cantidad", isPurchase ? "Costo unitario" : "Precio unitario", "Subtotal", "Acción"]}
            rows={lineas.filter((fila) => !fila.line.measure && !fila.line.printing && fila.line.series === undefined && !fila.product?.equipment).map(({ line: linea, product: producto, changed, unitMinor, subtotal }) => ({ id: linea.id, cells: [
              <div>{producto?.name ?? linea.name}
                {producto && <ResumenEspecialidad product={producto} />}
                {industry === "spareParts" && !producto?.specialty?.parts && <small>Compatibilidad por confirmar</small>}
                {producto?.apparel && <small className="record-secondary">Talla {producto.apparel.size} · {producto.apparel.color}</small>}
                {producto?.isService && <small className="record-secondary">Servicio</small>}
                {producto && !producto.isService && !isPurchase && <small className="record-secondary">
                  <AvisoDisponibilidad row={stockByProduct.get(linea.id)} countUnit={producto.specialty?.countUnit === "pair" ? "pares" : undefined} />
                </small>}
                {producto && !producto.active && <small className="trade-issue">Producto archivado</small>}
              </div>,
              <CampoTexto label={(producto?.isService ? "Cantidad de " : producto?.specialty?.countUnit === "pair" ? "Pares de " : "Piezas de ") + linea.name}
                type="number" min={1} max={1_000_000} step={1} value={linea.quantity}
                disabled={frozen || linea.id === work?.serviceId} onChange={(evento) => edit(linea.id, { quantity: evento.target.value })} />,
              isPurchase ? <CampoTexto label={"Costo de " + linea.name} inputMode="decimal" value={linea.cost} disabled={frozen}
                onChange={(evento) => edit(linea.id, { cost: evento.target.value })} /> :
                <div>{unitMinor !== null && bob(unitMinor)}
                  {changed && producto && <Boton variant="plain" disabled={frozen}
                    onClick={() => edit(linea.id, { priceMinor: producto.priceMinor })}>Usar precio actualizado</Boton>}</div>,
              subtotal === null ? "Pendiente" : bob(subtotal),
              linea.id !== work?.serviceId && <Boton variant="plain" aria-label={"Quitar " + linea.name} disabled={frozen}
                onClick={() => remove(linea.id)}>Quitar</Boton>,
            ] }))} />}
        {lineas.filter((fila) => fila.line.measure || fila.line.printing || fila.line.series !== undefined || fila.product?.equipment).map(({ line: linea, product: producto, changed,
          requested: solicitado, subtotal, measure, serials, tile, tileRequest }) => {
          const key = linea.key ?? linea.id;
          const unidad = producto?.retail?.unit;
          const bag = !!producto?.specialty?.material?.cement && !producto.specialty.material.cement.isBulk;
          return <Tarjeta className="store-line" key={key}>
            <div className="page-heading"><h3>{linea.name}</h3>
              <Boton variant="plain" onClick={() => remove(key)} disabled={frozen}>Quitar</Boton></div>
            {producto && <ResumenEspecialidad product={producto} />}
            {linea.printing && <CamposImpresion value={linea.printing} disabled={frozen}
              update={(printing) => edit(key, { printing })} />}
            {measure && producto?.retail && <CapturarPresentacion profile={producto.retail} quantity={measure.quantity} measure={measure}
              buying={isPurchase} mixed={mixed} boxSale={!!tile && !isPurchase} bag={bag} lockedQuantity={!!tileRequest?.area?.trim()}
              disabled={frozen} onQuantity={(cantidad) => edit(key, { quantity: cantidad })}
              onMeasure={(asiento) => edit(key, { measure: asiento })} />}
            {tile && tileRequest && measure && producto?.retail && <CamposCeramica profile={tile} request={tileRequest} unit={measure.unit}
              boxSize={producto.retail.boxSize} piezas={solicitado ?? 0} disabled={frozen} update={(asiento) => edit(key, { tile: asiento })} />}
            {petSale && measure && producto?.retail?.trackLots && <ElegirLoteMascotas product={producto} lot={measure.lot} disabled={frozen}
              onChange={(lot) => edit(key, { measure: { ...measure, lot } })} />}
            {serials && isPurchase && <label className="timber-widths"><span>Series recibidas</span>
              <textarea rows={4} value={linea.series} disabled={frozen} onChange={(evento) => edit(key, { series: evento.target.value })}
                placeholder="Una serie por línea" /><small>{serials.length} equipos</small></label>}
            {serials && kind === "sale" && <ElegirSerie productId={linea.id} selected={serials} disabled={frozen}
              choose={(seleccionado) => edit(key, { series: seleccionado.join("\n") })} />}
            {cotizacion && producto?.equipment && <CampoTexto type="number" min={1} max={100} label="Equipos a cotizar" value={linea.quantity}
              disabled={frozen} onChange={(evento) => edit(key, { quantity: evento.target.value })} />}
            {valor.quote && serials && serials.length !== Number(linea.quantity) && <p>Selecciona {linea.quantity} series para convertir la cotización.</p>}
            {measure && solicitado !== undefined && unidad && <p>Equivale a {equivalencia(solicitado, unidad)}</p>}
            {!isPurchase && !serials && solicitado !== undefined && <p><AvisoDisponibilidad
              row={stockByProduct.get(linea.id + (measure?.lot ? ":" + measure.lot.toUpperCase() : ""))}
              unit={unidad} countUnit={bag ? "bolsas" : undefined} /></p>}
            {serials && (stockCheck.checks ?? []).filter((check) => check.productId === linea.id && check.serial &&
              (!isPurchase || check.reason)).map((check) => <p key={check.serial}>
                {check.serial} · {isPurchase ? <span className="trade-issue">{check.reason}</span> : <AvisoDisponibilidad row={check} />}
              </p>)}
            {isPurchase ? <CampoTexto label={"Costo por " + (bag ? "bolsa" : measure ? etiquetasUnidades[measure.unit] : "equipo") + " (Bs)"} value={linea.cost}
              inputMode="decimal" disabled={frozen} onChange={(evento) => edit(key, { cost: evento.target.value })} /> :
              <p>{bob(linea.priceMinor)} por {linea.printing ? "cara impresa" : bag ? "bolsa" : unidad ? etiquetasUnidades[unidad] : "equipo"}</p>}
            {changed && producto && <Boton variant="secondary" onClick={() => edit(key, { priceMinor: producto.priceMinor })}
              disabled={frozen}>Usar precio actualizado</Boton>}
            {isPurchase && producto?.retail?.trackLots && <Boton variant="secondary" disabled={frozen || valor.lines.length >= 100} onClick={() => add(producto, true)}>Añadir otro lote</Boton>}
            <strong className="trade-total">Subtotal · {subtotal === null ? "Pendiente" : bob(subtotal)}</strong>
          </Tarjeta>;
        })}
        {timberLines.map((linea, index) => {
          const group = timber.groups[index];
          const key = linea.key ?? linea.id;
          const currentRates = actual.data?.[linea.id]?.timber;
          const appliedRates = linea.rates ?? currentRates;
          const changed = !isPurchase && !linea.manualPrice?.trim() && currentRates && group.rows.some((fila) => fila.charged !== tarifaMadera(currentRates, fila.timber));
          const example = group.rows[0];
          return <div key={key} className="timber-trade">
            {!isPurchase && example && appliedRates && <p>Tarifa de catálogo · {bob(tarifaMadera(currentRates ?? appliedRates, example.timber))} por pie tablar</p>}
            {changed && <Boton variant="secondary" disabled={frozen} onClick={() => edit(key, { rates: currentRates })}>Usar tarifa actualizada</Boton>}
            <CapturarMadera name={linea.name} species={appliedRates?.species ?? ""} productId={linea.id} capture={linea.timber}
              cost={linea.cost} costUnit={linea.timberCostUnit} onChange={(capture) => edit(key, { timber: capture })} onCost={(costo) => edit(key, { cost: costo })} onRemove={() => remove(key)}
              manualPrice={linea.manualPrice ?? ""} onPrice={(manualPrice) => edit(key, { manualPrice })}
              onDuplicate={valor.lines.length < 100 ? () => update((borrador) => {
                if (borrador.lines.length >= 100) return borrador;
                const capture = linea.timber;
                const picked = capture.selection?.timber;
                const timber = { ...capture, selection: undefined, widths: "",
                  length: picked ? mostrarMedida(picked.lengthMicros, capture.units, "length") : capture.length,
                  thickness: picked ? mostrarMedida(picked.thicknessMicros, capture.units, "face") : capture.thickness };
                return { ...borrador, lines: [...borrador.lines, { ...linea, key: crypto.randomUUID(), timber }] };
              }) : undefined}
              disabled={frozen} purchase={isPurchase} canSetRate={workspace.staffRole !== "cashier"} rows={group.rows.map((fila) => {
                const id = claveExistencia(linea.id, fila.timber);
                return { ...fila, requested: timber.requested.get(id)?.quantity ?? fila.quantity,
                  available: stockByMeasure.get(id) };
              })} notices={group.notices} error={group.error} total={group.total} />
          </div>;
        })}
        {valor.lines.length > 0 && <p>Borrador local · {commercialGroups} de 20 grupos · {lineas.length + timber.commands.length} de 100 líneas</p>}
        {invalidSeries && <Aviso tone="error">Cada serie debe ser distinta. Se admiten hasta 100 por operación.</Aviso>}
        {duplicateLots && <Aviso tone="error">Agrupa la compra de un mismo lote en una línea.</Aviso>}
        {limitReached && <Aviso tone="error">Divide la operación en hasta 20 grupos y 100 líneas.</Aviso>}
        {timber.problem && <Aviso tone="error">{timber.problem}</Aviso>}
        {stockCheck.loading && <p role="status">Consultando existencias del carrito…</p>}
        {stockCheck.error && <Aviso tone="error">{stockCheck.error} <Boton variant="secondary" onClick={stockCheck.retry}>Reintentar disponibilidad</Boton></Aviso>}
        {actual.error && <Aviso tone="error">{actual.error} <Boton variant="secondary" onClick={actual.reload}>Reintentar disponibilidad</Boton></Aviso>}
      </Tarjeta>
    </div>
    {valor.lines.length > 0 && <ResumenOperacion kind={kind} operation={label[kind]} cartFocus={cart} visible={!showHistory}
      description={total === null ? (isPurchase ? "Completa las cantidades y costos pendientes." : "Completa las cantidades e importes pendientes.") :
        stockCheck.loading ? "Consultando existencias…" : unavailable ? "Hay líneas que requieren revisión." : undefined}
      cart={preparedCart} draft={valor} workCustomer={work ? { name: work.customerName } : undefined} totalText={totalText}
      totalPending={total === null} frozen={frozen} reviewed={acknowledged === reviewKey} confirmBlocked={!canSend || formulario.blocked}
      availability={{ unavailable, pendingOrMissing: stockBlocked, canRetry: stockLines.length > 0 && !!(formulario.error || stockCheck.error), retry: stockCheck.retry }}
      payment={{ creditAllowed, creditBlocked, requiresCustomer, nonCash: warehousePayment, maxDiscount: discountBlocked ? maxDiscount : undefined }}
      missingService={missingService} quoteDays={policy?.quoteDays} balances={withContainers ? containerBalances : undefined}
      containerError={containers.error} submitError={formulario.error}
      onUpdate={(fields) => update((borrador) => ({ ...borrador, ...fields }))}
      onReview={(reviewed) => setAcknowledged(reviewed ? reviewKey : "")} onSubmit={submit} />}
  </div>;

  return <div className="commerce-stack">
    {area ? <CabeceraOperacion area={area} title={titles[kind]} description={area === "purchase"
      ? "Recibe mercadería y revisa los costos antes de registrar la compra."
      : "Añade productos por búsqueda o lector y revisa el cobro en el carrito."}>
      <div className="trade-controls" role="group" aria-label="Vista de la operación">
        <Boton variant="secondary" icon={area === "purchase" ? "parcel" : "cart"}
          aria-pressed={!showHistory} onClick={() => setShowHistory?.(false)}>{modeTitle}</Boton>
        <Boton variant="secondary" icon="archive" aria-pressed={showHistory} onClick={() => setShowHistory?.(true)}>{historyTitle}</Boton>
      </div>
    </CabeceraOperacion> : <CabeceraComercial title={work ? "Venta vinculada" : titles[kind]}>
      {work ? <Boton variant="secondary" icon="back" onClick={onWorkBack}>Volver al trabajo</Boton> :
        <div className="inline-actions">
          {onStockBack && <Boton variant="secondary" icon="back" onClick={onStockBack}>Volver a inventario</Boton>}
          <Boton variant="secondary" icon="document" onClick={onHistory}>Ver operaciones</Boton>
        </div>}
    </CabeceraComercial>}
    {area && showHistory && <PantallaHistorial initialKind={area === "sale" ? "sales" : "purchase"} fixedTitle={historyTitle} allowExport={false} />}
    {editor}
  </div>;
}

// Consulta los datos actuales en bloque. Una ficha archivada o un precio actualizado pueden cambiar lo que una operación permite enviar.
function useProductosVigentes(ids: string) {
  const { path: ruta, revision } = useComercio();
  const [refresh, setRefresh] = useState(0);
  const key = [ruta, ids, revision, refresh].join("@");
  const [state, setState] = useState<{ key: string; data?: Record<string, Product>; error?: string }>();
  useEffect(() => {
    if (!ids) return;
    const abort = new AbortController();
    void get<Product[]>(ruta + "/products/batch?" + new URLSearchParams({ ids }), abort.signal)
      .then((filas) => { if (!abort.signal.aborted) setState({ key, data: Object.fromEntries(filas.map((fila) => [fila.id, fila])) }); })
      .catch((error: unknown) => { if (!abort.signal.aborted) setState({ key, error: error instanceof Error ? error.message : "No se pudo verificar existencias." }); });
    return () => abort.abort();
  }, [ids, key, ruta]);
  return { ...(state?.key === key ? state : {}), reload: () => setRefresh((anterior) => anterior + 1) };
}
