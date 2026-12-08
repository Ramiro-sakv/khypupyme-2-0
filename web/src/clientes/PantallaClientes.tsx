import { useState } from "react";
import { Boton, Tarjeta, TablaDatos } from "../interfaz/Controles";
import { useDatosComerciales } from "../operaciones/ContextoComercial";
import { CabeceraComercial, EstadoCarga, SinRegistros, Paginacion, FormularioBusqueda } from "../operaciones/ControlesComerciales";
import { EditarCliente } from "./EditarCliente";
import type { Customer, Page } from "../operaciones/modelos";

export function PantallaClientes() {
  const [pagina, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Customer | "new" | null>(null);
  const data = useDatosComerciales<Page<Customer>>("/customers?" + new URLSearchParams({ search, page: String(pagina) }));

  return <div className="commerce-stack">
    <CabeceraComercial title="Clientes"><Boton icon="plus" onClick={() => setEditing("new")}>Nuevo cliente</Boton></CabeceraComercial>
    {editing && <EditarCliente key={editing === "new" ? "new" : editing.id} customer={editing === "new" ? undefined : editing}
      onClose={() => setEditing(null)} onSaved={() => setEditing(null)} />}
    <Tarjeta>
      <FormularioBusqueda label="Buscar por nombre, código o teléfono" onSearch={(valor) => { setSearch(valor); setPage(1); }} />
      {!data.data ? <EstadoCarga {...data} /> : data.data.items.length === 0 ? <SinRegistros>Los clientes registrados aparecerán aquí.</SinRegistros> :
        <TablaDatos caption="Clientes registrados" columns={["Cliente", "Código", "Teléfono", "Acción"]}
          rows={data.data.items.map((cliente) => ({ id: cliente.id, cells: [
            cliente.name, cliente.code ?? "—", cliente.phone || "—", <Boton variant="secondary" onClick={() => setEditing(cliente)}>Editar</Boton>,
          ] }))} />}
      <Paginacion index={pagina} hasMore={data.data?.hasMore} onChange={setPage} />
    </Tarjeta>
  </div>;
}
