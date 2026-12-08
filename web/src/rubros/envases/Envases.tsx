// Controla cantidades de envases prestados y devueltos por cliente, desde la venta o como movimiento de envases.

import { useState } from "react";
import type { components } from "../../api/schema";
import { useComercio, useDatosComerciales } from "../../operaciones/ContextoComercial";
import { CabeceraComercial, EstadoCarga, FormularioOperacion, Paginacion, FormularioBusqueda, useFormularioComercial } from "../../operaciones/ControlesComerciales";
import type { Customer, Page } from "../../operaciones/modelos";
import { Aviso, Boton, Tarjeta, TablaDatos, CampoSeleccion, CampoTexto } from "../../interfaz/Controles";

type Schema = components["schemas"];
type ContainerInfo = Schema["ContainerInfo"];
type ContainerInput = Schema["ContainerInput"];
type ContainerObligation = Schema["ContainerObligation"];
export type BorradorEnvases = Record<string, { delivered: string; returned: string }>;
const empty = { delivered: "", returned: "" };

// Consulta balances según el cliente seleccionado cuando el flujo lo requiere. Se usa su saldo registrado como punto de partida.
export function useSaldoEnvases(enabled: boolean, cliente?: string) {
  return useDatosComerciales<ContainerInfo[]>(enabled ? "/containers" +
    (cliente ? "?" + new URLSearchParams({ customer: cliente }) : "") : null);
}

// Transforma la captura en cantidades enteras. Advierte si se quieren devolver más envases de los que correspondían al saldo previo.
export function prepararMovimientosEnvases(borrador: BorradorEnvases, filas: ContainerInfo[] | undefined, cliente?: string) {
  const moves: ContainerInput[] = [];
  for (const [typeId, importe] of Object.entries(borrador)) {
    const valores = [importe.delivered.trim(), importe.returned.trim()];
    if (valores.some((valor) => valor !== "" && (!/^\d{1,7}$/.test(valor) || Number(valor) > 1_000_000)))
      return { moves, error: "Indica cantidades enteras de envases, entre 0 y 1.000.000." };
    const [delivered, returned] = valores.map(Number);
    if (delivered === 0 && returned === 0) continue;
    if (!cliente) return { moves, error: "Elige un cliente registrado para estos envases." };
    if (!filas) return { moves, error: "Consulta el saldo del cliente antes de confirmar." };
    const fila = filas.find((elemento) => elemento.typeId === typeId);
    if (!fila) return { moves, error: "Ese tipo de envase ya no está disponible." };
    if (returned > fila.customerBalance)
      return { moves, error: fila.name + ": el cliente tenía " + fila.customerBalance + " y quieres devolver " + returned + "." };
    if (delivered > fila.available + returned)
      return { moves, error: fila.name + ": quedan " + (fila.available + returned) + " disponibles tras las devoluciones." };
    moves.push({ typeId, delivered, returned });
  }
  return { moves, error: moves.length > 20 ? "Divide el registro en hasta 20 tipos de envases." : "" };
}

// Permite capturar entregas y devoluciones por cada tipo de envase, manteniendo las cantidades ligadas al cliente de la operación.
export function CamposEnvases({ balances, draft: borrador, update, disabled, customer: cliente }: {
  balances: ReturnType<typeof useSaldoEnvases>; draft: BorradorEnvases; update: (value: BorradorEnvases) => void;
  disabled: boolean; customer?: string;
}) {
  if (!cliente) return <p>Elige un cliente registrado para entregar o recibir envases.</p>;
  if (!balances.data) return <EstadoCarga {...balances} />;
  if (!balances.data.length) return <p>Registra primero los tipos de envase desde Envases.</p>;
  return <div className="commerce-stack">
    {balances.data.map((fila) => {
      const importe = borrador[fila.typeId] ?? empty;
      const final = fila.customerBalance - Number(importe.returned) + Number(importe.delivered);
      return <div key={fila.typeId} className="container-row">
        <strong>{fila.name}</strong>
        <p>{fila.available} disponibles · saldo previo del cliente {fila.customerBalance}</p>
        <div className="store-fields">
          <CampoTexto label={"Entregados de " + fila.name} inputMode="numeric" value={importe.delivered} disabled={disabled}
            onChange={(evento) => update({ ...borrador, [fila.typeId]: { ...importe, delivered: evento.target.value } })} />
          <CampoTexto label={"Devueltos de " + fila.name} inputMode="numeric" value={importe.returned} disabled={disabled}
            onChange={(evento) => update({ ...borrador, [fila.typeId]: { ...importe, returned: evento.target.value } })} />
        </div>
        {Number.isInteger(final) && final >= 0 && Number(importe.returned) <= fila.customerBalance && <small>Saldo del cliente después del movimiento · {final}</small>}
      </div>;
    })}
  </div>;
}

export function PantallaEnvases({ initial }: { initial?: string }) {
  const { showDocument } = useComercio();
  const [setup, setSetup] = useState<ContainerInfo | "new">();
  const [cliente, setCustomer] = useState<{ id: string; name: string }>();
  const [search, setSearch] = useState("");
  const [pagina, setPage] = useState(1);
  const [borrador, setDraft] = useState<BorradorEnvases>({});
  const balances = useSaldoEnvases(true, cliente?.id);
  const clients = useDatosComerciales<Page<Customer>>("/customers?" + new URLSearchParams({ search, page: String(pagina) }));
  const pending = prepararMovimientosEnvases(borrador, balances.data, cliente?.id);
  const [openObligations, setOpenObligations] = useState(initial === "pending");
  const formulario = useFormularioComercial();

  return <div className="commerce-stack">
    <CabeceraComercial title="Envases retornables"><Boton icon="plus" onClick={() => setSetup("new")}>Nuevo tipo de envase</Boton></CabeceraComercial>
    {setup && <ExistenciasEnvases key={setup === "new" ? "new" : setup.typeId} type={setup === "new" ? undefined : setup} close={() => setSetup(undefined)} />}
    <Tarjeta>
      {balances.data ? <TablaDatos caption="Existencias de envases" columns={["Envase", "Disponibles", "Prestados", "Saldo del cliente", "Acción"]}
        rows={balances.data.map((fila) => ({ id: fila.typeId, cells: [fila.name, fila.available, fila.borrowed, cliente ? fila.customerBalance : "—",
          <Boton variant="secondary" onClick={() => setSetup(fila)}>Añadir existencias</Boton>] }))} /> : <EstadoCarga {...balances} />}
    </Tarjeta>
    <Tarjeta>
      <div className="page-heading">
        <h2>Envases pendientes por cliente</h2>
        <Boton variant="secondary" aria-expanded={openObligations} onClick={() => setOpenObligations(!openObligations)}>
          {openObligations ? "Ocultar pendientes" : "Ver pendientes"}
        </Boton>
      </div>
      {openObligations && <PrestamosEnvases onSelect={(id, nombre) => {
        setCustomer({ id, name: nombre });
        setDraft({});
        document.getElementById("container-movement-client")?.focus();
      }} />}
    </Tarjeta>
    <Tarjeta>
      <FormularioBusqueda label="Buscar cliente por nombre o teléfono" onSearch={(valor) => { setSearch(valor); setPage(1); }} />
      <CampoSeleccion id="container-movement-client" label="Cliente del movimiento" value={cliente?.id ?? ""} onChange={(evento) => {
        const found = clients.data?.items.find((fila) => fila.id === evento.target.value);
        setCustomer(found ? { id: found.id, name: found.name } : undefined); setDraft({});
      }}>
        <option value="">Selecciona un cliente</option>
        {cliente && !clients.data?.items.some((fila) => fila.id === cliente.id) && <option value={cliente.id}>{cliente.name}</option>}
        {clients.data?.items.map((fila) => <option value={fila.id} key={fila.id}>{fila.name}</option>)}
      </CampoSeleccion>
      {!clients.data && <EstadoCarga {...clients} />}
      {clients.data?.items.length === 0 && <p>Crea un cliente desde Clientes para registrar un préstamo o devolución.</p>}
      <Paginacion index={pagina} hasMore={clients.data?.hasMore} onChange={setPage} />
    </Tarjeta>
    <FormularioOperacion title="Movimiento de envases sin venta" action="Confirmar movimiento" blocked={formulario.blocked || !!pending.error || !pending.moves.length}
      error={formulario.error || pending.error} onSubmit={(evento) => {
        evento.preventDefault();
        if (pending.error || !pending.moves.length) return;
        void formulario.submit(() => ({ kind: "containers", customerId: cliente?.id, containers: pending.moves }), (resultado) => showDocument(resultado.entityId));
      }}>
      <Aviso>Este movimiento cambia las cantidades de envases y el saldo del cliente.</Aviso>
      <CamposEnvases balances={balances} draft={borrador} update={setDraft} disabled={formulario.blocked} customer={cliente?.id} />
    </FormularioOperacion>
  </div>;
}

function PrestamosEnvases({ onSelect }: { onSelect: (id: string, name: string) => void }) {
  const [search, setSearch] = useState("");
  const [pagina, setPage] = useState(1);
  const resultado = useDatosComerciales<Page<ContainerObligation>>("/container-obligations?" + new URLSearchParams({ search, page: String(pagina) }));
  return <>
    <FormularioBusqueda label="Buscar pendientes por cliente" onSearch={(valor) => { setSearch(valor); setPage(1); }} />
    {!resultado.data ? <EstadoCarga {...resultado} /> : !resultado.data.items.length ? <p>No hay envases pendientes para esa búsqueda.</p> :
      <TablaDatos caption="Préstamos pendientes" columns={["Cliente", "Envase", "Cantidad por devolver", "Acción"]}
        rows={resultado.data.items.map((fila) => ({ id: fila.customerId + ":" + fila.typeId, cells: [
          fila.customerName, fila.containerName, fila.quantity,
          <Boton variant="secondary" onClick={() => onSelect(fila.customerId, fila.customerName)}>Registrar devolución</Boton>,
        ] }))} />}
    <Paginacion index={pagina} hasMore={resultado.data?.hasMore} onChange={setPage} />
  </>;
}

function ExistenciasEnvases({ type, close }: { type?: ContainerInfo; close: () => void }) {
  const [nombre, setName] = useState("");
  const [cantidad, setQuantity] = useState("");
  const formulario = useFormularioComercial();
  return <FormularioOperacion title={type ? "Entrada de " + type.name : "Nuevo tipo de envase"} onClose={close} error={formulario.error} blocked={formulario.blocked}
    onSubmit={(evento) => {
      evento.preventDefault();
      void formulario.submit(() => ({ kind: "container-stock", entityId: type?.typeId, name: type ? undefined : nombre, stockQuantity: Number(cantidad) }), close);
    }}>
    {!type && <CampoTexto label="Nombre del envase" required maxLength={80} value={nombre} onChange={(evento) => setName(evento.target.value)} />}
    <CampoTexto label="Cantidad que ingresa" type="number" min={1} max={1_000_000} step={1} required value={cantidad}
      onChange={(evento) => setQuantity(evento.target.value)} />
  </FormularioOperacion>;
}
