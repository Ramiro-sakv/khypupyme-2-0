import { useState } from "react";
import { AyudaOperacion } from "../negocios/AyudaNegocio";
import { disponibilidadProducto } from "../rubros/lotes/medidas";
import { FiltroCompatibilidad, vehiculoSinFiltros, etiquetaBusqueda, consultaVehiculo } from "../rubros/especialidades/CamposEspecialidad";
import { LectorCodigo } from "./LectorCodigo";
import { MatrizVariantes } from "../rubros/variantes/MatrizVariantes";
import { Icono } from "../interfaz/Icono";
import { Boton, Tarjeta } from "../interfaz/Controles";
import { useDatosComerciales } from "../operaciones/ContextoComercial";
import { EstadoCarga, SinRegistros, Paginacion, FormularioBusqueda } from "../operaciones/ControlesComerciales";
import { bob } from "../operaciones/modelos";
import type { Page, Product } from "../operaciones/modelos";

type TradeCatalogProps = {
  industry?: string;
  isPurchase: boolean;
  stockIn: boolean;
  frozen: boolean;
  scan?: boolean;
  hasItems: boolean;
  add: (product: Product) => void;
  canAdd: (product: Product) => boolean;
  focusCart: () => void;
  onOpenCatalog?: () => void;
};

// La búsqueda y la selección de variantes se mantienen mientras el editor esté abierto.
export function CatalogoOperacion({ industry, isPurchase, stockIn, frozen, scan, hasItems, add, canAdd, focusCart, onOpenCatalog }: TradeCatalogProps) {
  const [pagina, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [selectedModel, setSelectedModel] = useState("");
  const [vehicle, setVehicle] = useState(vehiculoSinFiltros);
  const products = useDatosComerciales<Page<Product>>("/products?" + new URLSearchParams({ active: "true", search, page: String(pagina),
    ...(isPurchase ? { service: "false" } : {}),
    ...(industry === "spareParts" ? consultaVehiculo(vehicle) : {}) }));

  return <Tarjeta className="trade-catalog">
    <div className="page-heading">
      <h2 className="trade-catalog-heading">{industry === "timber" ? "Madera y medidas" : "Productos"}</h2>
      {hasItems && <Boton variant="plain" icon="cart" onClick={focusCart}>
        Ir al carrito
      </Boton>}
    </div>
    <FormularioBusqueda instant label={etiquetaBusqueda(industry)}
      onSearch={(consulta) => { setSearch(consulta); setPage(1); setSelectedModel(""); }} />
    <LectorCodigo add={add} disabled={frozen} focus={scan}
      accepts={(producto) => !isPurchase || (!producto.isService && !producto.specialty?.printing && !producto.specialty?.material?.cement?.isBulk)} />
    {industry === "spareParts" && <FiltroCompatibilidad onChange={(filter) => { setVehicle(filter); setPage(1); }} />}
    {!stockIn && <AyudaOperacion industry={industry} />}
    {!products.data ? <EstadoCarga {...products} /> : products.data.items.length === 0 ? <>
      <SinRegistros>{search ? "Prueba otro nombre, especie o código." : "Crea un producto en Inventario para añadirlo aquí."}</SinRegistros>
      {!search && onOpenCatalog && <Boton variant="secondary" icon="grid" onClick={onOpenCatalog}>Ir a inventario</Boton>}
    </> :
      <ul className="trade-products trade-product-grid">
        {products.data.items.filter((producto, index, all) => (!isPurchase || (!producto.specialty?.printing && !producto.specialty?.material?.cement?.isBulk)) && (!producto.apparel ||
          all.findIndex((elemento) => elemento.apparel?.model.toUpperCase() === producto.apparel?.model.toUpperCase()) === index))
          .map((producto) => <li key={producto.id}>
          <button type="button" className="trade-product" disabled={frozen || !canAdd(producto)}
            onClick={() => producto.apparel ? setSelectedModel(producto.apparel.model) : add(producto)}>
            <div className="trade-product-name"><strong>{producto.apparel?.model ?? producto.name}</strong><Icono name="plus" /></div>
            {producto.apparel ? <span>Elegir talla y color</span> : <>
              <span>{producto.timber?.species && producto.timber.species + " · "}{producto.code}</span>
              <span className="trade-stock">{!producto.isService && (producto.retail ? !producto.sellableStock : !producto.stock) ? "Sin stock" : disponibilidadProducto(producto) + (producto.specialty?.printing || producto.isService ? "" : " disponibles")}{producto.timber ? " por medidas" : ""}</span>
              {(producto.timber
                ? <span className="trade-price timber-rates">
                  <span>1–2 pies · {bob(producto.timber.superShortMinor)}</span>
                  <span>3–6 pies · {bob(producto.timber.shortMinor)}</span>
                  <span>7–20 pies · {bob(producto.timber.longMinor)}</span>
                  <small>Por pie tablar</small>
                </span>
                : !isPurchase && <span className="trade-price">{bob(producto.priceMinor)}</span>)}
            </>}
          </button>
        </li>)}
      </ul>}
    <Paginacion index={pagina} hasMore={products.data?.hasMore} onChange={setPage} />
    {isPurchase && products.data?.items.some((producto) => producto.specialty?.printing) && <p>Los servicios de impresión se cobran desde Ventas.</p>}
    {selectedModel && <MatrizVariantes model={selectedModel} choose={add} disabled={frozen} />}
  </Tarjeta>;
}
