// Coordina Almacén, Catálogo y las fichas que se abren desde esas vistas. Distingue cómo se presentan y editan las existencias y los productos.

import { useState } from "react";
import { DetalleExistencias } from "./PanelInventario";
import { CabeceraOperacion } from "../operaciones/EncabezadoOperacion";
import { ValoracionInventario, Almacen, MovimientosInventario, SeriesAlmacen } from "./Almacen";
import { EditarProducto } from "../catalogo/EditarProducto";
import { CrearVariantes } from "../rubros/variantes/CrearVariantes";
import { Boton, Tarjeta, TablaDatos, CampoSeleccion, CampoTexto } from "../interfaz/Controles";
import { useComercio, useDatosComerciales } from "../operaciones/ContextoComercial";
import { EstadoCarga, SinRegistros, FormularioOperacion, Paginacion, FormularioBusqueda, useFormularioComercial } from "../operaciones/ControlesComerciales";
import { bob, valorDeVenta } from "../operaciones/modelos";
import type { Page, Product } from "../operaciones/modelos";
import { TablaMedidas } from "../rubros/maderas/CamposMadera";
import { etiquetaMadera } from "../rubros/maderas/medidas";
import type { Dimensions, StockRow, UnidadesMadera } from "../rubros/maderas/medidas";
import { rubroConMedidas } from "../rubros/perfiles/CamposProducto";
import { TablaLotes } from "../rubros/lotes/TablaLotes";
import { MatrizVariantes } from "../rubros/variantes/MatrizVariantes";
import { desdeUnidadBase, disponibilidadProducto, etiquetasUnidades } from "../rubros/lotes/medidas";
import type { Lot } from "../rubros/lotes/medidas";
import { CorregirLote } from "../rubros/lotes/CorregirLote";
import { AbrirBolsas } from "../rubros/materiales/AbrirCemento";
import { FiltroCompatibilidad, vehiculoSinFiltros, etiquetaBusqueda, ResumenEspecialidad, consultaVehiculo } from "../rubros/especialidades/CamposEspecialidad";

export function PantallaCatalogo({ units: unidades, industry, focus, onStockIn, onPurchase, lotAlertDays = 30 }: {
  units?: UnidadesMadera; industry?: string; focus?: string; onStockIn?: () => void; onPurchase?: () => void; lotAlertDays?: number;
}) {
  const { showDocument, readOnly: licenseReadOnly, practice, staffRole } = useComercio();
  const readOnly = licenseReadOnly || Boolean(staffRole);
  const hasWarehouse = !practice;
  const [taskDismissed, setTaskDismissed] = useState(false);
  const [catalog, setCatalog] = useState(focus === "catalog");
  const [pagina, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [estado, setStatus] = useState("true");
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [variants, setVariants] = useState(false);
  const [loss, setLoss] = useState<{ product: Product; row?: StockRow; lot?: Lot }>();
  const [existencias, setStock] = useState<Product>();
  const [opening, setOpening] = useState<Product>();
  const [correction, setCorrection] = useState<{ product: Product; lot: Lot }>();
  const [filter, setFilter] = useState(focus && ["reorder", "expiring", "expired", "held"].includes(focus) ? focus : "");
  const [vehicle, setVehicle] = useState(vehiculoSinFiltros);
  const data = useDatosComerciales<Page<Product>>(!hasWarehouse || catalog ? "/products?" + new URLSearchParams({ page: String(pagina), search, inventoryValue: "true",
    ...(estado ? { active: estado } : {}), ...(filter ? { attention: filter } : {}), ...(industry === "spareParts" ? consultaVehiculo(vehicle) : {}) }) : null);

  const panelOpen = editing ?? (variants || loss || correction || opening || existencias);
  // Cierra la ficha abierta para volver a la lista con su búsqueda y filtros.
  function closePanel() {
    setEditing(null); setStock(undefined); setVariants(false); setLoss(undefined); setOpening(undefined); setCorrection(undefined);
  }

  return <div className="commerce-stack">
    <CabeceraOperacion area="inventory" title="Inventario" description={unidades
      ? "Busca por especie y consulta las piezas disponibles por largo, espesor y ancho."
      : "Consulta existencias, precios y los movimientos que necesitan atención."}>
      <div className="inline-actions">
        {hasWarehouse && !staffRole && <div className="trade-controls" role="group" aria-label="Sección de inventario">
          <Boton variant="secondary" aria-pressed={!catalog} onClick={() => setCatalog(false)}>Almacén</Boton>
          <Boton variant="secondary" aria-pressed={catalog} onClick={() => setCatalog(true)}>Catálogo</Boton>
        </div>}
        {onStockIn && <Boton variant="secondary" icon="parcel" onClick={onStockIn}>Entrada manual</Boton>}
        {!readOnly && (industry === "clothing" || industry === "footwear") && <Boton variant="secondary" icon="clothing" onClick={() => {
          setEditing(null); setStock(undefined); setLoss(undefined); setVariants(true);
        }}>Crear variantes juntas</Boton>}
        {!readOnly && <Boton icon="plus" onClick={() => { setVariants(false); setLoss(undefined); setStock(undefined); setEditing("new"); }}>Nuevo producto</Boton>}
      </div>
    </CabeceraOperacion>
    {!!unidades && focus?.startsWith("measure:") && !taskDismissed && <DetalleMedida target={focus} units={unidades}
      close={() => setTaskDismissed(true)} onPurchase={onPurchase} />}
    {panelOpen && <DetalleExistencias title={existencias ? existencias.name : "Gestión de productos"} onDismiss={closePanel}>
    {variants && <CrearVariantes close={closePanel} automatic={industry === "clothing"} />}
    {editing && <EditarProducto key={editing === "new" ? "new" : editing.id}
      product={editing === "new" ? undefined : editing} timberIndustry={unidades !== undefined} industry={industry} onClose={() => setEditing(null)} />}
    {loss && <EditarPerdida key={loss.product.id + (loss.lot?.lot ?? "")} product={loss.product} timber={loss.row?.timber} available={loss.row?.stock} lot={loss.lot}
      onClose={() => setLoss(undefined)} onDone={showDocument} />}
    {correction && <CorregirLote key={correction.product.id + ":" + correction.lot.lot} product={correction.product} lot={correction.lot}
      close={() => setCorrection(undefined)} />}
    {opening && <AbrirBolsas key={opening.id} product={opening} close={() => setOpening(undefined)} />}
    {existencias && !loss && !correction && !staffRole && <ValoracionInventario product={existencias} />}
    {existencias?.timber && unidades && !loss && <Tarjeta>
      <div className="page-heading"><div><h2>{existencias.name}</h2><p>{existencias.timber?.species} · {existencias.code}</p></div>
        <Boton variant="secondary" onClick={() => setStock(undefined)}>Cerrar existencias</Boton></div>
      <p>Total del producto · {existencias.stock} piezas</p>
      <TablaMedidas key={existencias.id} product={existencias} units={unidades} detailed showCosts={!staffRole} />
      {existencias.active && !readOnly && <details><summary>Seleccionar medida para registrar una pérdida</summary>
        <TablaMedidas key={existencias.id + ":loss"} product={existencias} units={unidades} pick={(fila) => setLoss({ product: existencias, row: fila })} />
      </details>}
    </Tarjeta>}
    {existencias && !loss && !correction && (existencias.apparel || existencias.retail?.trackLots) && <Tarjeta>
      <div className="page-heading"><h2>{existencias.apparel?.model ?? existencias.name}</h2><Boton variant="secondary" onClick={() => setStock(undefined)}>Cerrar existencias</Boton></div>
      {existencias.apparel && <MatrizVariantes key={existencias.apparel.model} model={existencias.apparel.model} />}
      {existencias.cosmetic?.afterOpeningMonths && <p>Duración tras apertura · {existencias.cosmetic.afterOpeningMonths} meses</p>}
      {existencias.retail?.trackLots && <TablaLotes key={existencias.id} product={existencias}
        choose={!readOnly && existencias.active && industry !== "cosmetics" && industry !== "convenience" ? (lot) => setLoss({ product: existencias, lot }) : undefined}
        actions={!readOnly && existencias.active && (industry === "cosmetics" || industry === "convenience") ? (lot) => <Boton variant="secondary" onClick={() => setCorrection({ product: existencias, lot })}>Gestionar lote</Boton> : undefined} />}
    </Tarjeta>}
    {existencias && !loss && !correction && hasWarehouse && <>
      {existencias.equipment && <SeriesAlmacen product={existencias} allowHistory={!staffRole} />}
      {!staffRole && <MovimientosInventario key={existencias.id} product={existencias} units={unidades ?? "imperial"} />}
    </>}
    </DetalleExistencias>}
    {hasWarehouse && !catalog ? <Almacen industry={industry} focus={focus} open={setStock}
      openBags={!readOnly && industry === "cement" ? setOpening : undefined} /> :
    <Tarjeta className="inventory-table">
      <div className="inventory-toolbar"><h2>Productos y existencias</h2></div>
      <div className="inventory-controls">
      <FormularioBusqueda instant label={industry === "cosmetics" ? "Buscar por marca, presentación o tono" : etiquetaBusqueda(industry)}
        onSearch={(valor) => { setSearch(valor); setPage(1); }} />
      <CampoSeleccion label="Estado del producto" value={estado} onChange={(evento) => { setStatus(evento.target.value); setPage(1); }}>
        <option value="true">Activos</option><option value="false">Archivados</option><option value="">Todos</option>
      </CampoSeleccion>
      {rubroConMedidas(industry) && <CampoSeleccion label="Ver existencias" value={filter} onChange={(evento) => { setFilter(evento.target.value); setPage(1); }}>
        <option value="">Todo el catálogo</option><option value="reorder">Reposición</option><option value="expiring">Lotes que vencen en {lotAlertDays} días</option>
        {industry === "cosmetics" && <option value="held">Lotes apartados</option>}
      </CampoSeleccion>}
      </div>
      {industry === "spareParts" && <FiltroCompatibilidad onChange={(filter) => { setVehicle(filter); setPage(1); }} />}
      {!data.data ? <EstadoCarga {...data} /> : data.data.items.length === 0 ? <SinRegistros>
        {search || filter || estado === "false" ? "Cambia los filtros para ver otros productos." : "Crea un producto para registrar sus compras y ventas."}
      </SinRegistros> :
        <TablaDatos caption="Existencias por producto" columns={["Producto", "Disponible", "Precio", "Valor a costo", "Valor de venta estimado", "Acciones"]}
          rows={data.data.items.map((producto) => ({ id: producto.id, cells: [
            <div>{producto.name}<small className="record-secondary">{producto.timber?.species && producto.timber.species + " · "}
              {producto.code}{!producto.active && " · Archivado"}</small>
              {producto.apparel && <small className="record-secondary">{producto.apparel.model} · {producto.apparel.size} · {producto.apparel.color}</small>}
              {producto.cosmetic && <small className="record-secondary">{[producto.cosmetic.brand, producto.cosmetic.presentation, producto.cosmetic.tone].filter(Boolean).join(" · ")}</small>}
              {producto.cosmetic?.afterOpeningMonths && <small className="record-secondary">{producto.cosmetic.afterOpeningMonths} meses tras apertura</small>}
              <ResumenEspecialidad product={producto} />
              {industry === "spareParts" && !producto.specialty?.parts && <small>Compatibilidad por confirmar</small>}</div>,
            <strong className="inventory-quantity">{disponibilidadProducto(producto)}</strong>, producto.timber ? <div className="timber-rates">
              <span>1–2 pies · {bob(producto.timber.superShortMinor)}</span>
              <span>3–6 pies · {bob(producto.timber.shortMinor)}</span>
              <span>7–20 pies · {bob(producto.timber.longMinor)}</span>
              <small>Por pie tablar</small>
            </div> : bob(producto.priceMinor) + (producto.retail ? " / " + etiquetasUnidades[producto.retail.unit] :
              producto.specialty?.printing ? " / cara impresa" : producto.specialty?.countUnit === "pair" ? " / par" : ""), bob(producto.valueMinor), valorDeVenta(producto.estimatedSaleMinor),
            <div className="inline-actions">
              {!producto.specialty?.material?.cement?.isBulk &&
                <Boton variant="secondary" onClick={() => { setLoss(undefined); setStock(undefined); setEditing(producto); }}>Editar</Boton>}
              {producto.active && producto.specialty?.material?.cement?.bulkProductId &&
                <Boton variant="secondary" onClick={() => { setEditing(null); setOpening(producto); }}>Abrir bolsas</Boton>}
              {producto.timber && unidades && <Boton variant="secondary" onClick={() => { setEditing(null); setLoss(undefined); setStock(producto); }}>Ver medidas</Boton>}
              {(producto.apparel || producto.retail?.trackLots) && <Boton variant="secondary" onClick={() => {
                setEditing(null); setLoss(undefined); setStock(producto);
              }}>{producto.apparel ? "Ver matriz" : "Ver lotes"}</Boton>}
              {!producto.timber && !producto.equipment && !producto.retail?.trackLots && (producto.measuredStock ?? producto.stock) > 0 &&
                <Boton variant="plain" onClick={() => { setEditing(null); setStock(undefined); setLoss({ product: producto }); }}>Registrar pérdida</Boton>}
            </div>,
          ] }))} />}
      <Paginacion index={pagina} hasMore={data.data?.hasMore} onChange={setPage} />
    </Tarjeta>}
  </div>;
}

// Un pendiente llega a la medida exacta y vuelve a consultar el stock, incluso si ya se repuso desde otro dispositivo.
function DetalleMedida({ target, units: unidades, close, onPurchase }: {
  target: string; units: UnidadesMadera; close: () => void; onPurchase?: () => void;
}) {
  const [, id, largo, espesor, ancho] = target.split(":");
  const size = { lengthMicros: Number(largo), thicknessMicros: Number(espesor), widthMicros: Number(ancho) };
  const existencias = useDatosComerciales<Page<StockRow>>("/timber-stock/" + id + "?" +
    new URLSearchParams({ length: largo, thickness: espesor, width: ancho, includeEmpty: "true" }));
  const producto = useDatosComerciales<Product>("/products/" + id);
  const fila = existencias.data?.items[0];
  return <DetalleExistencias title={producto.data?.name ?? "Existencias por medida"} onDismiss={close}>
    <Tarjeta>
      <h2>Medida seleccionada</h2>
      <p>{etiquetaMadera(size, unidades)}</p>
      {!fila ? existencias.data ? <SinRegistros>La medida ya no figura en Almacén.</SinRegistros> : <EstadoCarga {...existencias} /> :
        <p><strong>{fila.stock === 0 ? "Sin stock · 0 piezas" : fila.stock + (fila.stock === 1 ? " pieza disponible" : " piezas disponibles")}</strong></p>}
      {onPurchase && producto.data?.active && <Boton icon="parcel" onClick={onPurchase}>Ir a Compras</Boton>}
    </Tarjeta>
  </DetalleExistencias>;
}

// El rubro define qué datos adicionales necesita la ficha, como las tarifas de madera, series, lotes o variantes.
function EditarPerdida({ product: producto, timber, available: disponible, lot, onClose, onDone }: {
  product: Product; timber?: Dimensions; available?: number; lot?: Lot; onClose: () => void; onDone: (id: string) => void;
}) {
  const [qty, setQty] = useState("1");
  const [nota, setNote] = useState("");
  const formulario = useFormularioComercial();
  return <FormularioOperacion title={"Registrar pérdida de " + producto.name} onClose={onClose}
    error={formulario.error} blocked={formulario.blocked} action="Confirmar salida"
    onSubmit={(evento) => {
      evento.preventDefault();
      void formulario.submit(() => ({ kind: "stock-loss", note: nota, lines: [{ productId: producto.id, quantity: producto.retail ? 1 : Number(qty), timber,
        measure: producto.retail ? { unit: producto.retail.unit, quantity: qty.trim(), lot: lot?.lot } : undefined }] }),
        (resultado) => { onClose(); onDone(resultado.entityId); });
    }}>
    {lot && <p>Lote {lot.lot}</p>}
    <CampoTexto label={producto.retail ? "Cantidad perdida (" + etiquetasUnidades[producto.retail.unit] + ")" : "Piezas perdidas"} type="number"
      min={producto.retail && producto.retail.unit !== "piece" ? 0.001 : 1}
      max={producto.retail ? desdeUnidadBase(lot?.quantity ?? producto.measuredStock ?? 0, producto.retail.unit) : disponible ?? producto.stock}
      step={producto.retail && producto.retail.unit !== "piece" ? 0.001 : 1} required value={qty}
      onChange={(evento) => setQty(evento.target.value)} />
    <CampoTexto label="Motivo" required maxLength={240} value={nota} onChange={(evento) => setNote(evento.target.value)} />
  </FormularioOperacion>;
}
