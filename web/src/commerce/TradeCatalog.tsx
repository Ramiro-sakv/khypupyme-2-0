import { useState } from "react";
import { TradeHelp } from "../businesses/BusinessHelp";
import { productAvailability } from "../retail/measures";
import { CompatibilityFilter, emptyVehicle, searchLabel, vehicleQuery } from "../retail/SpecialtyFields";
import { BarcodeField, VariantMatrix } from "../retail/TradeFields";
import { Icon } from "../ui/Icon";
import { Button, Card } from "../ui/Primitives";
import { useCommerceData } from "./CommerceContext";
import { LoadFeedback, NoRecords, Pages, SearchForm } from "./CommerceUi";
import { bob } from "./models";
import type { Page, Product } from "./models";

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
export function TradeCatalog({ industry, isPurchase, stockIn, frozen, scan, hasItems, add, canAdd, focusCart, onOpenCatalog }: TradeCatalogProps) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [selectedModel, setSelectedModel] = useState("");
  const [vehicle, setVehicle] = useState(emptyVehicle);
  const products = useCommerceData<Page<Product>>("/products?" + new URLSearchParams({ active: "true", search, page: String(page),
    ...(isPurchase ? { service: "false" } : {}),
    ...(industry === "spareParts" ? vehicleQuery(vehicle) : {}) }));

  return <Card className="trade-catalog">
    <div className="page-heading">
      <h2 className="trade-catalog-heading">{industry === "timber" ? "Madera y medidas" : "Productos"}</h2>
      {hasItems && <Button variant="plain" icon="cart" onClick={focusCart}>
        Ir al carrito
      </Button>}
    </div>
    <SearchForm instant label={searchLabel(industry)}
      onSearch={(query) => { setSearch(query); setPage(1); setSelectedModel(""); }} />
    <BarcodeField add={add} disabled={frozen} focus={scan}
      accepts={(product) => !isPurchase || (!product.isService && !product.specialty?.printing && !product.specialty?.material?.cement?.isBulk)} />
    {industry === "spareParts" && <CompatibilityFilter onChange={(filter) => { setVehicle(filter); setPage(1); }} />}
    {!stockIn && <TradeHelp industry={industry} />}
    {!products.data ? <LoadFeedback {...products} /> : products.data.items.length === 0 ? <>
      <NoRecords>{search ? "Prueba otro nombre, especie o código." : "Crea un producto en Inventario para añadirlo aquí."}</NoRecords>
      {!search && onOpenCatalog && <Button variant="secondary" icon="grid" onClick={onOpenCatalog}>Ir a inventario</Button>}
    </> :
      <ul className="trade-products trade-product-grid">
        {products.data.items.filter((product, index, all) => (!isPurchase || (!product.specialty?.printing && !product.specialty?.material?.cement?.isBulk)) && (!product.apparel ||
          all.findIndex((item) => item.apparel?.model.toUpperCase() === product.apparel?.model.toUpperCase()) === index))
          .map((product) => <li key={product.id}>
          <button type="button" className="trade-product" disabled={frozen || !canAdd(product)}
            onClick={() => product.apparel ? setSelectedModel(product.apparel.model) : add(product)}>
            <div className="trade-product-name"><strong>{product.apparel?.model ?? product.name}</strong><Icon name="plus" /></div>
            {product.apparel ? <span>Elegir talla y color</span> : <>
              <span>{product.timber?.species && product.timber.species + " · "}{product.code}</span>
              <span className="trade-stock">{!product.isService && (product.retail ? !product.sellableStock : !product.stock) ? "Sin stock" : productAvailability(product) + (product.specialty?.printing || product.isService ? "" : " disponibles")}{product.timber ? " por medidas" : ""}</span>
              {(product.timber
                ? <span className="trade-price timber-rates">
                  <span>1–2 pies · {bob(product.timber.superShortMinor)}</span>
                  <span>3–6 pies · {bob(product.timber.shortMinor)}</span>
                  <span>7–20 pies · {bob(product.timber.longMinor)}</span>
                  <small>Por pie tablar</small>
                </span>
                : !isPurchase && <span className="trade-price">{bob(product.priceMinor)}</span>)}
            </>}
          </button>
        </li>)}
      </ul>}
    <Pages index={page} hasMore={products.data?.hasMore} onChange={setPage} />
    {isPurchase && products.data?.items.some((product) => product.specialty?.printing) && <p>Los servicios de impresión se cobran desde Ventas.</p>}
    {selectedModel && <VariantMatrix model={selectedModel} choose={add} disabled={frozen} />}
  </Card>;
}
