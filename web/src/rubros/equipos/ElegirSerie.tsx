import { useState } from "react";
import { Boton, Tarjeta } from "../../interfaz/Controles";
import { useDatosComerciales } from "../../operaciones/ContextoComercial";
import { EstadoCarga, Paginacion, FormularioBusqueda } from "../../operaciones/ControlesComerciales";
import type { Page } from "../../operaciones/modelos";
import type { Serial } from "../lotes/medidas";

// Ofrece unidades concretas que pueden seleccionarse. Una venta por serie identifica el equipo junto con el modelo.
export function ElegirSerie({ productId, selected: seleccionado, choose, disabled }: {
  productId: string; selected: string[]; choose: (serials: string[]) => void; disabled: boolean;
}) {
  const [pagina, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const consulta = useDatosComerciales<Page<Serial>>("/serials?" + new URLSearchParams({ product: productId, state: "available", search, page: String(pagina) }));
  return <Tarjeta className="serial-picker">
    <FormularioBusqueda label="Buscar serie disponible" onSearch={(valor) => { setSearch(valor); setPage(1); }} />
    {seleccionado.length > 0 && <div className="inline-actions">{seleccionado.map((serial) =>
      <Boton key={serial} variant="secondary" disabled={disabled} onClick={() => choose(seleccionado.filter((elemento) => elemento !== serial))}>
        Quitar {serial}
      </Boton>)}</div>}
    {!consulta.data ? <EstadoCarga {...consulta} /> : consulta.data.items.length === 0 ? <p>No hay series disponibles en esta búsqueda.</p> :
      <div className="store-series">{consulta.data.items.map((unidad) => <label key={unidad.serial} className="trade-check">
        <input type="checkbox" checked={seleccionado.includes(unidad.serial)} disabled={disabled}
          onChange={(evento) => choose(evento.target.checked ? [...seleccionado, unidad.serial] : seleccionado.filter((elemento) => elemento !== unidad.serial))} />
        {unidad.serial}
      </label>)}</div>}
    <Paginacion index={pagina} hasMore={consulta.data?.hasMore} onChange={setPage} />
  </Tarjeta>;
}

// Presenta las partidas del producto. Cada rubro puede ofrecer acciones de seguimiento o seleccionar un lote desde la tabla.
