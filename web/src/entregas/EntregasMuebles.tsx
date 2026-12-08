// Gestiona entregas y retiros vinculados a una operación registrada. La vista muestra el estado del despacho que devuelve el servidor.

import { useState } from "react";
import type { components } from "../api/schema";
import { useComercio, useDatosComerciales } from "../operaciones/ContextoComercial";
import { CabeceraComercial, EstadoCarga, FormularioOperacion, Paginacion, FormularioBusqueda, useFormularioComercial } from "../operaciones/ControlesComerciales";
import { etiquetaFecha } from "../operaciones/modelos";
import type { EntryDocument, Page } from "../operaciones/modelos";
import { Aviso, Boton, Tarjeta, TablaDatos, CampoSeleccion, CampoTexto } from "../interfaz/Controles";

type Delivery = components["schemas"]["DeliveryInfo"];
const modeLabel = (modo: string) => modo === "pickup" ? "Retiro" : "Entrega";
const statusLabel = (fila: Delivery) => fila.cancelledOn ? "Cancelada" : fila.completedOn ? "Completada" : fila.preparedOn ? "Preparada" : "Programada";
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/La_Paz" }).format(new Date());

const deliveryFilters = { pending: "Pendientes", today: "Para hoy", overdue: "Atrasadas", prepared: "Preparadas",
  completed: "Completadas", cancelled: "Canceladas" };

export function PantallaEntregas({ initial }: { initial?: string }) {
  const { showDocument } = useComercio();
  const [pagina, setPage] = useState(1);
  const [filter, setFilter] = useState(initial && Object.hasOwn(deliveryFilters, initial) ? initial : "");
  const [modo, setMode] = useState("");
  const [search, setSearch] = useState("");
  const resultado = useDatosComerciales<Page<Delivery>>("/deliveries?" + new URLSearchParams({ page: String(pagina), filter, mode: modo, search }));
  return <div className="commerce-stack">
    <CabeceraComercial title="Retiros y entregas" />
    <Tarjeta>
      <div className="inventory-controls">
        <FormularioBusqueda label="Buscar venta, cliente o dirección" onSearch={(valor) => { setSearch(valor); setPage(1); }} />
        <CampoSeleccion label="Estado del despacho" value={filter} onChange={(evento) => { setFilter(evento.target.value); setPage(1); }}>
          <option value="">Todos</option>
          {Object.entries(deliveryFilters).map(([valor, label]) => <option key={valor} value={valor}>{label}</option>)}
        </CampoSeleccion>
        <CampoSeleccion label="Modalidad" value={modo} onChange={(evento) => { setMode(evento.target.value); setPage(1); }}>
          <option value="">Todas</option><option value="pickup">Retiro</option><option value="delivery">Entrega</option>
        </CampoSeleccion>
      </div>
      {resultado.data ? <TablaDatos caption="Retiros y entregas" columns={["Venta", "Cliente", "Modalidad", "Fecha", "Estado", "Acción"]}
        rows={resultado.data.items.map((fila) => ({ id: fila.saleId, cells: [fila.number, fila.customerName ?? "—", modeLabel(fila.mode),
          <>{etiquetaFecha(fila.day)}{fila.address && <small className="record-secondary">{fila.address}</small>}</>,
          statusLabel(fila), <Boton variant="secondary" onClick={() => showDocument(fila.saleId)}>Abrir venta</Boton>] }))} />
        : <EstadoCarga {...resultado} />}
      {resultado.data?.items.length === 0 && <p>{filter || modo || search ? "No hay despachos que coincidan con estos filtros." : "Programa el retiro o la entrega desde una venta confirmada."}</p>}
      <Paginacion index={pagina} hasMore={resultado.data?.hasMore} onChange={setPage} />
    </Tarjeta>
  </div>;
}

// Abre el seguimiento dentro del comprobante. Un mismo despacho se puede consultar desde la venta que lo originó.
export function PanelEntrega({ document }: { document: EntryDocument }) {
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [nota, setNote] = useState("");
  const { readOnly, showDocument } = useComercio();
  const formulario = useFormularioComercial();
  const delivery = document.delivery;
  return <Tarjeta>
    <h2>Retiro o entrega</h2>
    {delivery && <p>{modeLabel(delivery.mode)} · {etiquetaFecha(delivery.day)}{delivery.address && " · " + delivery.address}
      {" · " + statusLabel(delivery)}{delivery.completedOn && " el " + etiquetaFecha(delivery.completedOn)}</p>}
    {!readOnly && delivery && !delivery.cancelledOn && <Boton variant="plain" disabled={formulario.blocked || editing || cancelling}
      onClick={() => void formulario.submit(() => ({ kind: "delivery-receipt", sourceId: document.id }), (resultado) => showDocument(resultado.entityId))}>
      Emitir constancia de despacho
    </Boton>}
    {!readOnly && !cancelling && !delivery?.cancelledOn && !delivery?.completedOn && <div className="inline-actions">
      <Boton variant="secondary" disabled={editing} onClick={() => setEditing(true)}>
        {delivery ? "Reprogramar" : "Programar retiro o entrega"}
      </Boton>
      {delivery && !editing && <Boton disabled={formulario.blocked}
        onClick={() => void formulario.submit(() => ({ kind: "complete-delivery", sourceId: document.id }), () => undefined)}>
        {delivery.mode === "pickup" ? "Completar retiro" : "Completar entrega"}
      </Boton>}
      {delivery && !editing && !delivery.preparedOn && <Boton variant="secondary" disabled={formulario.blocked}
        onClick={() => void formulario.submit(() => ({ kind: "prepare-delivery", sourceId: document.id }), () => undefined)}>Marcar preparada</Boton>}
      {delivery && !editing && <Boton variant="plain" disabled={formulario.blocked} onClick={() => setCancelling(true)}>Cancelar entrega</Boton>}
    </div>}
    {formulario.error && <Aviso tone="error">{formulario.error}</Aviso>}
    {editing && <EditarEntrega document={document} close={() => setEditing(false)} />}
    {cancelling && <FormularioOperacion title="Cancelar entrega" action="Confirmar cancelación"
      error={formulario.error} blocked={formulario.blocked} onClose={() => setCancelling(false)} onSubmit={(evento) => {
        evento.preventDefault();
        void formulario.submit(() => ({ kind: "cancel-delivery", sourceId: document.id, note: nota }), () => setCancelling(false));
      }}>
      <p>La venta y su movimiento de existencias siguen confirmados.</p>
      <CampoTexto label="Motivo de cancelación" required maxLength={240} value={nota} onChange={(evento) => setNote(evento.target.value)} />
    </FormularioOperacion>}
  </Tarjeta>;
}

// Captura los datos del retiro o la entrega y conserva la referencia al documento al guardar.
function EditarEntrega({ document, close }: { document: EntryDocument; close: () => void }) {
  const [modo, setMode] = useState(document.delivery?.mode ?? "pickup");
  const [day, setDay] = useState(document.delivery?.day ?? today);
  const [address, setAddress] = useState(document.delivery?.address ?? "");
  const formulario = useFormularioComercial();
  return <FormularioOperacion title="Programación" action="Guardar programación" error={formulario.error} blocked={formulario.blocked}
    onClose={close} onSubmit={(evento) => {
      evento.preventDefault();
      void formulario.submit(() => ({ kind: "schedule-delivery", sourceId: document.id, delivery: { mode: modo, day,
        address: modo === "delivery" ? address : undefined } }), close);
    }}>
    <CampoSeleccion label="Modalidad" value={modo} onChange={(evento) => setMode(evento.target.value)}>
      <option value="pickup">Retiro en tienda</option><option value="delivery">Entrega a domicilio</option>
    </CampoSeleccion>
    <CampoTexto label="Fecha programada" type="date" value={day} min={today()} required onChange={(evento) => setDay(evento.target.value)} />
    {modo === "delivery" && <CampoTexto label="Dirección de entrega" required maxLength={240} value={address}
      onChange={(evento) => setAddress(evento.target.value)} />}
  </FormularioOperacion>;
}
