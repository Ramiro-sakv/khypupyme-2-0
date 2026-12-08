// Controles de madera. Permite consultar el saldo por medida o escribir un grupo de largos, espesores y anchos desde el carrito.

import { useState } from "react";
import { Aviso, Boton, Tarjeta, TablaDatos, CampoSeleccion, CampoTexto } from "../../interfaz/Controles";
import { get } from "../../infraestructura/clienteApi";
import { useComercio, useDatosComerciales } from "../../operaciones/ContextoComercial";
import { EstadoCarga, SinRegistros, Paginacion } from "../../operaciones/ControlesComerciales";
import { bob } from "../../operaciones/modelos";
import type { Page, Product } from "../../operaciones/modelos";
import { dimension, mostrarMedida, unidadAnchoEspesor, unidadLargo, etiquetaMadera, volumenMadera, unidadVolumen } from "./medidas";
import type { Capture, Dimensions, StockRow, UnidadesMadera } from "./medidas";

// Usa los filtros visibles para consultar las medidas almacenadas. La pantalla puede ofrecer elegir una fila para la operación actual.
export function TablaMedidas({ product: producto, units: unidades, pick, detailed = false, showCosts = true }: {
  product: Pick<Product, "id" | "name">; units: UnidadesMadera; pick?: (row: StockRow) => void; detailed?: boolean; showCosts?: boolean;
}) {
  const { revision } = useComercio();
  const [filters, setFilters] = useState({ length: "", thickness: "", width: "", category: "" });
  const [consulta, setQuery] = useState("");
  const [error, setError] = useState("");
  const { length: largo, thickness: espesor, width: ancho, category } = filters;
  return <>
    {detailed && <form className="history-toolbar" onSubmit={(evento) => {
      evento.preventDefault();
      setError("");
      const opciones = new URLSearchParams();
      try {
        if (largo.trim()) opciones.set("length", String(dimension(largo, unidades, "length").value));
        if (espesor.trim()) opciones.set("thickness", String(dimension(espesor, unidades, "face").value));
        if (ancho.trim()) opciones.set("width", String(dimension(ancho, unidades, "face").value));
        if (category) opciones.set("category", category);
        setQuery(opciones.toString());
      } catch (failure) { setError((failure instanceof Error ? failure.message : "Revisa las medidas.") + " [400]"); }
    }}>
      <CampoSeleccion label="Categoría de largo" value={category} onChange={(evento) => setFilters({ ...filters, category: evento.target.value })}>
        <option value="">Todas</option><option value="super-short">Supercorta · 1–2 pies</option>
        <option value="short">Corta · 3–6 pies</option><option value="long">Larga · 7–20 pies</option>
      </CampoSeleccion>
      <CampoTexto label={"Largo exacto (" + unidadLargo(unidades) + ")"} value={largo} onChange={(evento) => setFilters({ ...filters, length: evento.target.value })} />
      <CampoTexto label={"Espesor (" + unidadAnchoEspesor(unidades) + ")"} value={espesor} onChange={(evento) => setFilters({ ...filters, thickness: evento.target.value })} />
      <CampoTexto label={"Ancho (" + unidadAnchoEspesor(unidades) + ")"} value={ancho} onChange={(evento) => setFilters({ ...filters, width: evento.target.value })} />
      <Boton type="submit" variant="secondary" icon="search">Filtrar medidas</Boton>
    </form>}
    {error && <Aviso tone="error">{error}</Aviso>}
    <FilasMadera key={[producto.id, unidades, consulta, revision].join(":")} product={producto} units={unidades} query={consulta} pick={pick} detailed={detailed} showCosts={showCosts} />
  </>;
}

// Presenta las filas con la preferencia de unidades del negocio. Una selección conserva las dimensiones internas del registro.
function FilasMadera({ product: producto, units: unidades, pick, detailed, query: consulta, showCosts }: {
  product: Pick<Product, "id" | "name">; units: UnidadesMadera; pick?: (row: StockRow) => void; detailed: boolean; query: string; showCosts: boolean;
}) {
  const { path: ruta } = useComercio();
  const [pagina, setPage] = useState(1);
  const endpoint = "/timber-stock/" + producto.id + "?" + (consulta ? consulta + "&" : "") + "page=";
  const data = useDatosComerciales<Page<StockRow>>(endpoint + (detailed ? 1 : pagina));
  const [more, setMore] = useState<Page<StockRow>>();
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const items = [...new Map([...(data.data?.items ?? []), ...(more?.items ?? [])].map((fila) => [JSON.stringify(fila.timber), fila])).values()];
  async function loadMore() {
    if (loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const respuesta = await get<Page<StockRow>>(ruta + endpoint + (pagina + 1));
      setMore({ items: [...(more?.items ?? []), ...respuesta.items], hasMore: respuesta.hasMore });
      setPage(pagina + 1);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "No se pudieron cargar más medidas."); }
    finally { setLoadingMore(false); }
  }
  return <>
    {!data.data ? <EstadoCarga {...data} /> : data.data.items.length === 0 ?
      <SinRegistros>No hay existencias por medida para {producto.name}.</SinRegistros> :
      <TablaDatos caption={"Existencias de " + producto.name}
        columns={["Largo (" + unidadLargo(unidades) + ")", "Espesor (" + unidadAnchoEspesor(unidades) + ")",
          "Ancho (" + unidadAnchoEspesor(unidades) + ")", "Piezas", unidades === "metric" ? "m³" : "Pies tablares", ...(pick ? ["Acción"] : showCosts ? ["Valor"] : [])]}
        rows={items.map((fila) => ({ id: JSON.stringify(fila.timber), cells: [
          mostrarMedida(fila.timber.lengthMicros, unidades, "length"), mostrarMedida(fila.timber.thicknessMicros, unidades, "face"),
          mostrarMedida(fila.timber.widthMicros, unidades, "face"), fila.stock,
          volumenMadera([{ timber: fila.timber, quantity: fila.stock }], unidades),
          ...(pick ? [<Boton variant="secondary" onClick={() => pick(fila)}>Elegir {etiquetaMadera(fila.timber, unidades)}</Boton>] : showCosts ? [bob(fila.valueMinor)] : []),
        ] }))} />}
    {detailed ? <>
      {items.length > 0 && <p>{items.length} combinaciones cargadas</p>}
      {error && <Aviso tone="error">{error}</Aviso>}
      {(more?.hasMore ?? data.data?.hasMore) && <Boton variant="secondary" onClick={() => void loadMore()} disabled={loadingMore}>
        {loadingMore ? "Cargando…" : "Cargar más"}
      </Boton>}
    </> : <Paginacion index={pagina} hasMore={data.data?.hasMore} onChange={setPage} />}
  </>;
}

export type VistaPreviaMadera = { timber: Dimensions; quantity: number; subtotal: number | null;
  requested: number; available?: number };

// Muestra captura y desglose en el mismo grupo. Esto permite comprobar piezas, volumen y subtotal antes de abrir Revisar.
export function CapturarMadera({ name: nombre, species, productId, capture, onChange, onRemove, cost: costo, costUnit, onCost, disabled, purchase, manualPrice, onPrice, onDuplicate, canSetRate = true,
  rows: filas, notices, error, total }: {
  name: string; species: string; productId: string; capture: Capture; onChange: (value: Capture) => void; onRemove: () => void;
  cost: string; costUnit?: "board-foot"; onCost: (value: string) => void; disabled: boolean; purchase: boolean;
  manualPrice: string; canSetRate?: boolean; onPrice: (value: string) => void; onDuplicate?: () => void;
  rows: VistaPreviaMadera[]; notices: string[]; error: string; total: number | null;
}) {
  const [selecting, setSelecting] = useState(false);
  const { units: unidades, selection: seleccion } = capture;
  const costLabel = costUnit === "board-foot" ? "Costo por pie tablar" : "Costo por pieza";
  const piezas = filas.reduce((sum, fila) => sum + fila.quantity, 0);
  const volumen = volumenMadera(filas, unidades);
  function replaceWidth(ancho: number, cantidad: number) {
    if (seleccion) {
      onChange({ ...capture, selection: cantidad ? { ...seleccion, quantity: String(cantidad) } : undefined, widths: "" });
      return;
    }
    const widths = filas.flatMap((fila) => {
      const count = fila.timber.widthMicros === ancho ? cantidad : fila.quantity;
      const measure = mostrarMedida(fila.timber.widthMicros, unidades, "face").replace(",", ".");
      return count ? [count === 1 ? measure : count + "x" + measure] : [];
    }).join(", ");
    onChange({ ...capture, widths });
  }
  return <Tarjeta className="timber-group">
    <div className="page-heading timber-group-heading"><div><h3>{nombre}</h3><p>{species}</p></div>
      <div className="inline-actions">
        {onDuplicate && <Boton variant="secondary" onClick={onDuplicate} disabled={disabled}>Duplicar grupo</Boton>}
        <Boton variant="plain" onClick={onRemove} disabled={disabled}>Quitar grupo</Boton>
      </div>
    </div>
    {seleccion ? <>
      <p>{etiquetaMadera(seleccion.timber, unidades)}</p>
      <CampoTexto label="Piezas de la medida elegida" inputMode="numeric" value={seleccion.quantity}
        disabled={disabled} onChange={(evento) => onChange({ ...capture, selection: { ...seleccion, quantity: evento.target.value } })} />
      <Boton variant="secondary" disabled={disabled} onClick={() => onChange({ ...capture, selection: undefined })}>Escribir otras medidas</Boton>
    </> : <div className="timber-inputs">
      <CampoTexto label={"Largo (" + unidadLargo(unidades) + ")"} value={capture.length} disabled={disabled}
        onChange={(evento) => onChange({ ...capture, length: evento.target.value })} />
      <CampoTexto label={"Espesor (" + unidadAnchoEspesor(unidades) + ")"} value={capture.thickness} disabled={disabled}
        onChange={(evento) => onChange({ ...capture, thickness: evento.target.value })} />
      <label className="field timber-widths"><span>{"Anchos (" + unidadAnchoEspesor(unidades) + ")"}</span>
        <textarea value={capture.widths} disabled={disabled} onChange={(evento) => onChange({ ...capture, widths: evento.target.value })}
          rows={2} placeholder={unidades === "metric" ? "152.4, 2x203.2" : "6, 10, 5, 3 o 5x10, 4x7"} />
        <small>Separa con comas, punto y coma o saltos de línea. Usa punto para decimales.</small>
      </label>
      {capture.widths && <Boton variant="secondary" disabled={disabled} onClick={() => onChange({ ...capture, widths: "" })}>Vaciar anchos</Boton>}
    </div>}
    {purchase ? <CampoTexto label={costLabel + " (Bs)"} value={costo} inputMode="decimal" disabled={disabled}
      onChange={(evento) => onCost(evento.target.value)} /> :
      <div className="timber-price-and-stock">
        {canSetRate && <CampoTexto label="Tarifa pactada por pie tablar (Bs)" hint="Opcional. Si lo dejas vacío se usa la tarifa del catálogo."
          value={manualPrice} inputMode="decimal" disabled={disabled} onChange={(evento) => onPrice(evento.target.value)} />}
        <Boton variant="secondary" disabled={disabled} onClick={() => setSelecting(!selecting)} aria-expanded={selecting}>
          {selecting ? "Ocultar medidas disponibles" : "Elegir medida disponible"}
        </Boton>
        {selecting && !disabled && <TablaMedidas product={{ id: productId, name: nombre }} units={unidades} pick={(fila) => {
          onChange({ ...capture, selection: { timber: fila.timber, quantity: "1" } }); setSelecting(false);
        }} />}
      </div>}
    {error && <p className="trade-issue">{error}</p>}
    {notices.map((notice) => <p key={notice}>{notice}</p>)}
    {filas.length > 0 && <>
      <dl className="cash-metrics timber-metrics">
        <div><dt>Piezas</dt><dd>{piezas}</dd></div>
        <div><dt>{unidadVolumen(unidades)}</dt><dd>{volumen}</dd>
          {unidades === "metric" && <small>{volumenMadera(filas, "imperial")} pies tablares</small>}</div>
        <div><dt>Subtotal</dt><dd>{total === null ? "Pendiente" : bob(total)}</dd></div>
      </dl>
      <TablaDatos caption={"Desglose de " + nombre} columns={["Ancho (" + unidadAnchoEspesor(unidades) + ")", "Piezas",
        unidadVolumen(unidades), "Subtotal", ...(purchase ? [] : ["Disponibilidad"]), "Acción"]}
        rows={filas.map((fila) => ({ id: JSON.stringify(fila.timber), cells: [
          mostrarMedida(fila.timber.widthMicros, unidades, "face"),
          seleccion ? fila.quantity : <CampoTexto label={"Piezas del ancho " + mostrarMedida(fila.timber.widthMicros, unidades, "face")}
            type="number" min={1} max={1_000_000} value={fila.quantity} disabled={disabled}
            onChange={(evento) => {
              if (/^\d+$/.test(evento.target.value) && evento.target.valueAsNumber >= 1 && evento.target.valueAsNumber <= 1_000_000)
                replaceWidth(fila.timber.widthMicros, evento.target.valueAsNumber);
            }} />,
          volumenMadera([fila], unidades),
          fila.subtotal === null ? "Pendiente" : bob(fila.subtotal),
          ...(purchase ? [] : [fila.available === undefined ? "Por comprobar" :
            <span className={fila.requested > fila.available ? "trade-issue" : undefined}>
              {fila.available === 0 && "Sin stock · "}Pedido {fila.requested} · Disponible {fila.available}
              {fila.requested > fila.available ? " · Faltan " + (fila.requested - fila.available) : ""}
            </span>]),
          <Boton variant="plain" disabled={disabled} onClick={() => replaceWidth(fila.timber.widthMicros, 0)}>Quitar ancho</Boton>,
        ] }))} />
      <p className="trade-total">{piezas} piezas · {volumen} {unidadVolumen(unidades)} · {total === null ? "Pendiente" : bob(total)}</p>
      {purchase && total === null && <Aviso>Completa el {costLabel.toLowerCase()}.</Aviso>}
    </>}
  </Tarjeta>;
}
