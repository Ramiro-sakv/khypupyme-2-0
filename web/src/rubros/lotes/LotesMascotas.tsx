// Permite elegir el lote de origen de alimento para mascotas al fraccionarlo. Así el detalle de venta puede conservar la partida de la que salió.

import { useState } from "react";
import { useDatosComerciales } from "../../operaciones/ContextoComercial";
import { EstadoCarga, Paginacion } from "../../operaciones/ControlesComerciales";
import type { Page, Product } from "../../operaciones/modelos";
import { CampoSeleccion } from "../../interfaz/Controles";
import { desdeUnidadBase, etiquetaCantidad, etiquetasUnidades } from "./medidas";
import type { Lot } from "./medidas";

export function ElegirLoteMascotas({ product: producto, lot, disabled, onChange }: { product: Product; lot?: string | null;
  disabled: boolean; onChange: (lot: string | undefined) => void }) {
  const [pagina, setPage] = useState(1);
  const recent = useDatosComerciales<Page<Lot>>("/lots/" + producto.id + "?sellable=true&page=" + pagina);
  const unidad = producto.retail!.unit;
  return <>
    <CampoSeleccion label="Lote de origen" value={lot ?? ""} disabled={disabled}
      onChange={(evento) => onChange(evento.target.value || undefined)}>
      <option value="">Asignar el lote vendible que vence antes</option>
      {lot && !recent.data?.items.some((elemento) => elemento.lot === lot) && <option value={lot}>{lot}</option>}
      {recent.data?.items.map((elemento) => <option key={elemento.lot} value={elemento.lot}>
        {elemento.lot} · {etiquetaCantidad(desdeUnidadBase(elemento.quantity, unidad))} {etiquetasUnidades[unidad]}
      </option>)}
    </CampoSeleccion>
    {!recent.data && <EstadoCarga {...recent} />}
    <Paginacion index={pagina} hasMore={recent.data?.hasMore} onChange={setPage} />
  </>;
}
