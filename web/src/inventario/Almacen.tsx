// Muestra el inventario que devuelve la API y permite consultar fichas, existencias y movimientos.

import { useState } from "react";
import type { components } from "../api/schema";
import { Aviso, Boton, Tarjeta, TablaDatos, CampoSeleccion } from "../interfaz/Controles";
import { desdeUnidadBase, disponibilidadProducto, etiquetaCantidad, etiquetasUnidades } from "../rubros/lotes/medidas";
import type { Serial } from "../rubros/lotes/medidas";
import { estadosSerie, DetalleUnidad } from "../rubros/equipos/HistorialSerie";
import { rubroConMedidas } from "../rubros/perfiles/CamposProducto";
import { FiltroCompatibilidad, vehiculoSinFiltros, etiquetaBusqueda, ResumenEspecialidad, consultaVehiculo } from "../rubros/especialidades/CamposEspecialidad";
import { etiquetaMadera } from "../rubros/maderas/medidas";
import type { UnidadesMadera } from "../rubros/maderas/medidas";
import { useComercio, useDatosComerciales } from "../operaciones/ContextoComercial";
import { EstadoCarga, SinRegistros, Paginacion, FormularioBusqueda } from "../operaciones/ControlesComerciales";
import { bob, etiquetaFecha, nombreComprobante, valorDeVenta } from "../operaciones/modelos";
import type { Page, Product } from "../operaciones/modelos";

type WarehouseItem = components["schemas"]["WarehouseItem"];
type Movement = components["schemas"]["StockMovement"];
const states: Record<string, string> = { available: "Disponible", empty: "Sin stock", unavailable: "No vendible" };

export function Almacen({ industry, focus, open, openBags }: {
  industry?: string; focus?: string; open: (product: Product) => void; openBags?: (product: Product) => void;
}) {
  const { staffRole } = useComercio();
  const [pagina, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [estado, setStatus] = useState(focus && Object.hasOwn(states, focus) ? focus : "");
  const measured = rubroConMedidas(industry);
  const [attention, setAttention] = useState(measured && focus && ["reorder", "expiring", "expired", "held"].includes(focus) ? focus : "");
  const [vehicle, setVehicle] = useState(vehiculoSinFiltros);
  const searchTitle = industry === "cosmetics" ? "Buscar por marca, presentación o tono" :
    ["hardware", "spareParts"].includes(industry ?? "") ? etiquetaBusqueda(industry) : "Buscar en Almacén por nombre o código";
  const resultado = useDatosComerciales<Page<WarehouseItem>>("/warehouse?" + new URLSearchParams({ search, page: String(pagina),
    ...(estado && { status: estado }), ...(attention && { attention }), ...(industry === "spareParts" ? consultaVehiculo(vehicle) : {}) }));

  return <Tarjeta className="inventory-table">
    <h2>Almacén</h2>
    {!staffRole && <p className="muted">El valor a costo cubre la existencia registrada. El valor de venta estima lo que se cobraría por el saldo vendible a precio de catálogo.</p>}
    <div className="inventory-controls">
      <FormularioBusqueda instant label={searchTitle} onSearch={(consulta) => { setSearch(consulta); setPage(1); }} />
      <CampoSeleccion label="Disponibilidad" value={estado} onChange={(evento) => { setStatus(evento.target.value); setPage(1); }}>
        <option value="">Todos los estados</option>
        {Object.entries(states).map(([id, nombre]) => <option value={id} key={id}>{nombre}</option>)}
      </CampoSeleccion>
      {measured && <CampoSeleccion label="Atención en almacén" value={attention}
        onChange={(evento) => { setAttention(evento.target.value); setPage(1); }}>
        <option value="">Todos</option><option value="reorder">Reposición</option><option value="expiring">Próximo a vencer</option>
        <option value="expired">Lotes vencidos</option><option value="held">Lotes apartados</option>
      </CampoSeleccion>}
    </div>
    {industry === "spareParts" && <FiltroCompatibilidad onChange={(filter) => { setVehicle(filter); setPage(1); }} />}
    {!resultado.data ? <EstadoCarga {...resultado} /> : !resultado.data.items.length ? <SinRegistros>No hay productos que coincidan con esta búsqueda.</SinRegistros> :
      <TablaDatos caption="Existencias del almacén" columns={["Producto", "Estado", "Saldo vendible", ...(!staffRole ? ["Valor a costo", "Valor de venta estimado"] : []), "Acción"]}
        rows={resultado.data.items.map(({ product: producto, status: estado }) => ({ id: producto.id, cells: [
          <div>{producto.name}<small className="record-secondary">{producto.code}{producto.timber && " · " + producto.timber.species}
            {producto.apparel && " · " + [producto.apparel.model, producto.apparel.size, producto.apparel.color].join(" · ")}</small>
            {producto.cosmetic && <small className="record-secondary">{[producto.cosmetic.brand, producto.cosmetic.presentation, producto.cosmetic.tone].filter(Boolean).join(" · ")}</small>}
            {producto.cosmetic?.afterOpeningMonths && <small className="record-secondary">{producto.cosmetic.afterOpeningMonths} meses tras apertura</small>}
            <ResumenEspecialidad product={producto} />
            {industry === "spareParts" && !producto.specialty?.parts && <small>Compatibilidad por confirmar</small>}
          </div>,
          <span className="status-chip" data-state={estado === "available" ? "open" : estado}>{states[estado]}</span>,
          estado !== "available" ? "—" : <div>{disponibilidadProducto(producto)}
            {producto.retail?.unit === "piece" && producto.retail.boxSize > 1 &&
              <small className="record-secondary">Caja de {producto.retail.boxSize} unidades</small>}</div>,
          ...(!staffRole ? [bob(producto.valueMinor), valorDeVenta(producto.estimatedSaleMinor)] : []),
          <div className="inline-actions">
            <Boton variant="secondary" onClick={() => open(producto)}>Ver existencias</Boton>
            {openBags && estado === "available" && producto.specialty?.material?.cement?.bulkProductId &&
              <Boton variant="secondary" onClick={() => openBags(producto)}>Abrir bolsas</Boton>}
          </div>,
        ] }))} />}
    <Paginacion index={pagina} hasMore={resultado.data?.hasMore} onChange={setPage} />
  </Tarjeta>;
}

export function ValoracionInventario({ product: producto }: { product: Product }) {
  const { data, error } = useDatosComerciales<Product>("/products/" + producto.id);
  const actual = data ?? producto;
  return <Tarjeta>
    <h2>Valor de las existencias</h2>
    <dl className="amount-breakdown">
      <div><dt>Valor a costo</dt><dd>{bob(actual.valueMinor)}</dd></div>
      <div><dt>Valor de venta estimado</dt><dd>{valorDeVenta(actual.estimatedSaleMinor)}</dd></div>
    </dl>
    <p className="muted">Estimado sobre el saldo vendible al precio de catálogo, antes de descuentos.</p>
    {actual.timber && <>
      <h3>Tarifas por pie tablar</h3>
      <dl className="amount-breakdown">
        <div><dt>Supercorta · 1–2 pies</dt><dd>{bob(actual.timber.superShortMinor)}</dd></div>
        <div><dt>Corta · 3–6 pies</dt><dd>{bob(actual.timber.shortMinor)}</dd></div>
        <div><dt>Larga · 7–20 pies</dt><dd>{bob(actual.timber.longMinor)}</dd></div>
      </dl>
    </>}
    {error && <Aviso tone="error">No se pudo actualizar la valoración de la ficha.</Aviso>}
  </Tarjeta>;
}

// Busca las operaciones confirmadas que movieron este producto. El número del comprobante permite seguir el origen de cada cambio.
export function MovimientosInventario({ product: producto, units: unidades }: { product: Product; units: UnidadesMadera }) {
  const [pagina, setPage] = useState(1);
  const { showDocument } = useComercio();
  const resultado = useDatosComerciales<Page<Movement>>("/warehouse/" + producto.id + "/movements?page=" + pagina);
  const blocked = producto.retail && producto.measuredStock != null && producto.sellableStock != null &&
    producto.measuredStock > producto.sellableStock;
  return <Tarjeta>
    {blocked && <Aviso>Parte del saldo físico está vencida o apartada. Consulta el estado de cada lote.</Aviso>}
    <h2>Movimientos de {producto.name}</h2>
    {!resultado.data ? <EstadoCarga {...resultado} /> : !resultado.data.items.length ? <SinRegistros>No hay movimientos registrados para este producto.</SinRegistros> :
      <TablaDatos caption="Historial del producto" columns={["Fecha", "Operación", "Cantidad", "Motivo o referencia", "Comprobante"]}
        rows={resultado.data.items.map((fila, index) => ({
          id: fila.entryId + "-" + index, cells: [
            etiquetaFecha(fila.date), nombreComprobante(fila.kind),
            <div>{fila.details?.baseQuantity != null && producto.retail ?
              etiquetaCantidad(desdeUnidadBase(fila.details.baseQuantity, producto.retail.unit)) + " " + etiquetasUnidades[producto.retail.unit] : fila.quantity}
              {fila.timber && <small className="record-secondary">{etiquetaMadera(fila.timber, unidades)}</small>}
              {fila.details?.serial && <small className="record-secondary">{fila.details.serial}</small>}
              {fila.kind === "open-cement" && <small className="record-secondary">
                {fila.details?.direction === "bulk-entry" ? "Entrada a granel" : "Salida de bolsas"}
              </small>}
              {fila.kind === "return" && fila.restocked === false && <small className="record-secondary">Sin reingreso a stock</small>}
            </div>,
            fila.note || "—", <Boton variant="secondary" onClick={() => showDocument(fila.entryId)}>{fila.number}</Boton>,
          ],
        }))} />}
    <Paginacion index={pagina} hasMore={resultado.data?.hasMore} onChange={setPage} />
  </Tarjeta>;
}

// Consulta unidades por serie para distinguir el saldo del modelo y el estado de cada equipo físico.
export function SeriesAlmacen({ product: producto, allowHistory = true }: { product: Product; allowHistory?: boolean }) {
  const [pagina, setPage] = useState(1);
  const [serial, setSerial] = useState("");
  const [state, setState] = useState("");
  const resultado = useDatosComerciales<Page<Serial>>("/serials?" + new URLSearchParams({ product: producto.id, page: String(pagina), ...(state && { state }) }));
  return <Tarjeta>
    <h2>Unidades por número de serie</h2>
    {serial && <DetalleUnidad key={serial} serial={serial} close={() => setSerial("")} />}
    <CampoSeleccion label="Estado de la unidad" value={state} onChange={(evento) => { setState(evento.target.value); setPage(1); }}>
      <option value="">Todos</option>
      {Object.entries(estadosSerie).map(([id, nombre]) => <option value={id} key={id}>{nombre}</option>)}
    </CampoSeleccion>
    {!resultado.data ? <EstadoCarga {...resultado} /> : !resultado.data.items.length ? <SinRegistros>No hay números de serie para este estado.</SinRegistros> :
      <TablaDatos caption={"Series de " + producto.name} columns={["Serie", "Estado", "Garantía", ...(allowHistory ? ["Acción"] : [])]}
        rows={resultado.data.items.map((elemento) => ({ id: elemento.serial, cells: [elemento.serial, estadosSerie[elemento.state],
          elemento.warrantyUntil ? etiquetaFecha(elemento.warrantyUntil) : "—",
          ...(allowHistory ? [<Boton variant="secondary" onClick={() => setSerial(elemento.serial)}>Ver historial</Boton>] : []),
        ] }))} />}
    <Paginacion index={pagina} hasMore={resultado.data?.hasMore} onChange={setPage} />
  </Tarjeta>;
}
