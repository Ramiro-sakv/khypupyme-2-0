import { useState } from "react";
import type { ReactNode } from "react";
import { Boton, TablaDatos } from "../../interfaz/Controles";
import { useDatosComerciales } from "../../operaciones/ContextoComercial";
import { EstadoCarga, Paginacion } from "../../operaciones/ControlesComerciales";
import { etiquetaFecha } from "../../operaciones/modelos";
import type { Page, Product } from "../../operaciones/modelos";
import { desdeUnidadBase, etiquetaCantidad, etiquetasUnidades } from "./medidas";
import type { Lot } from "./medidas";

export function TablaLotes({ product: producto, choose, actions: acciones }: { product: Product; choose?: (lot: Lot) => void;
  actions?: (lot: Lot) => ReactNode }) {
  const [pagina, setPage] = useState(1);
  const consulta = useDatosComerciales<Page<Lot>>("/lots/" + producto.id + "?page=" + pagina);
  if (!producto.retail) return null;
  const unidad = producto.retail.unit;
  return <>
    {!consulta.data ? <EstadoCarga {...consulta} /> : <TablaDatos caption={"Lotes de " + producto.name}
      columns={["Lote", "Vencimiento", "Existencia (" + etiquetasUnidades[unidad] + ")", "Estado", ...(choose || acciones ? ["Acción"] : [])]}
      rows={consulta.data.items.map((lot) => ({ id: lot.lot, cells: [
        lot.lot, lot.expiresOn ? etiquetaFecha(lot.expiresOn) : "Sin fecha", etiquetaCantidad(desdeUnidadBase(lot.quantity, unidad)),
        lot.held ? "Apartado" : lot.sellable ? "Vendible" : "Vencido",
        ...(acciones ? [acciones(lot)] : choose ? [<Boton variant="secondary" onClick={() => choose(lot)}>Registrar pérdida</Boton>] : []),
      ] }))} />}
    <Paginacion index={pagina} hasMore={consulta.data?.hasMore} onChange={setPage} />
  </>;
}
