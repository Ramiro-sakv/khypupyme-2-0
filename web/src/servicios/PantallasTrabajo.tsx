// Lista y abre citas y órdenes. Desde el detalle se puede seguir su estado, abrir la constancia o iniciar el cobro.

import { useState } from "react";
import { useComercio, useDatosComerciales } from "../operaciones/ContextoComercial";
import { CabeceraComercial, EstadoCarga, SinRegistros, FormularioOperacion, Paginacion, FormularioBusqueda, useFormularioComercial } from "../operaciones/ControlesComerciales";
import { bob, etiquetaFecha } from "../operaciones/modelos";
import type { Page } from "../operaciones/modelos";
import { Aviso, Boton, Tarjeta, TablaDatos, CampoSeleccion, CampoTexto } from "../interfaz/Controles";
import { EditarTrabajo } from "./EditarTrabajo";
import { puedeCobrarTrabajo, horaDelDia, clavesDetalle, etiquetasDetalle, hoyEnBolivia, navegacionTrabajos, estadoTrabajo } from "./trabajos";
import type { Work } from "./trabajos";

const workFilters = {
  today: "De hoy", upcoming: "Próximos siete días", overdue: "Atrasados", billable: "Listos para cobrar",
  "waiting-parts": "En espera de repuestos", cancelled: "Citas canceladas",
};

export function ListaTrabajos({ industry, focus, open }: { industry: string; focus: string; open: (id: string) => void }) {
  const appointment = industry === "beauty";
  const config = navegacionTrabajos[industry];
  const [day, setDay] = useState(appointment && (!focus || focus === "new") ? hoyEnBolivia() : "");
  const [filter, setFilter] = useState(Object.hasOwn(workFilters, focus) ? focus : "");
  const [search, setSearch] = useState("");
  const [pagina, setPage] = useState(1);
  const [creating, setCreating] = useState(focus === "new");
  const consulta = new URLSearchParams({ page: String(pagina), search });
  if (day) consulta.set("day", day);
  if (filter) consulta.set("filter", filter);
  const resultado = useDatosComerciales<Page<Work>>("/work?" + consulta);
  return <div className="commerce-stack">
    <CabeceraComercial title={config.title}><Boton icon="plus" onClick={() => setCreating(true)} disabled={creating}>
      {config.create}</Boton></CabeceraComercial>
    {creating && <EditarTrabajo industry={industry} initialDay={day >= hoyEnBolivia() ? day : undefined}
      close={() => setCreating(false)} onSaved={open} />}
    <Tarjeta>
      <div className="inventory-controls">
        <FormularioBusqueda label={appointment ? "Buscar cita o cliente" : "Buscar orden, cliente o dirección"}
          onSearch={(valor) => { setSearch(valor); setPage(1); }} />
        <CampoTexto label="Filtrar por fecha" type="date" value={day} onChange={(evento) => { setDay(evento.target.value); setPage(1); }} />
        <CampoSeleccion label="Ver registros" value={filter} onChange={(evento) => { setFilter(evento.target.value); setDay(""); setPage(1); }}>
          <option value="">Todos</option>
          {Object.entries(workFilters).filter(([id]) => (id !== "cancelled" || appointment) &&
            (id !== "waiting-parts" || industry === "repair")).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </CampoSeleccion>
      </div>
      {!resultado.data ? <EstadoCarga {...resultado} /> : resultado.data.items.length === 0 ? <SinRegistros>{search || filter ? "Prueba otra búsqueda o cambia los filtros." : "Elige otra fecha o crea un registro."}</SinRegistros> :
        <TablaDatos caption={config.title} columns={[appointment ? "Cita" : "Trabajo", "Cliente", "Fecha y estado", "Presupuesto", "Acción"]}
          rows={resultado.data.items.map((fila) => ({ id: fila.id, cells: [
            <>{fila.title}{fila.address && <small className="record-secondary">{fila.address}</small>}</>, fila.customerName,
            <>{programar(fila)}<small className="record-secondary">{estadoTrabajo(fila)}{fila.saleId && " · Venta vinculada"}</small></>,
            fila.budgetMinor == null ? "—" : bob(fila.budgetMinor),
            <Boton variant="secondary" onClick={() => open(fila.id)}>Abrir</Boton>,
          ] }))} />}
      <Paginacion index={pagina} hasMore={resultado.data?.hasMore} onChange={setPage} />
    </Tarjeta>
  </div>;
}

function programar(fila: Work) {
  return etiquetaFecha(fila.day) + (fila.startMinute == null ? "" :
    " · " + horaDelDia(fila.startMinute) + " – " + horaDelDia(fila.startMinute + (fila.duration ?? 0)));
}

export function DetalleTrabajo({ id, back, charge, openInventory }: {
  id: string; back: () => void; charge: (id: string) => void; openInventory: () => void;
}) {
  const resultado = useDatosComerciales<Work>("/work/" + id);
  return <div className="commerce-stack">
    <CabeceraComercial title={resultado.data?.title ?? "Detalle de trabajo"}>
      <Boton variant="secondary" icon="back" onClick={back}>Volver al listado</Boton></CabeceraComercial>
    {resultado.data ? <CuerpoDetalleTrabajo key={resultado.data.revision} item={resultado.data} charge={charge} openInventory={openInventory} /> : <EstadoCarga {...resultado} />}
  </div>;
}

// Organiza las acciones visibles a partir del trabajo devuelto por el servidor. Puede abrir la venta vinculada cuando el trabajo ya fue cobrado.
function CuerpoDetalleTrabajo({ item: elemento, charge, openInventory }: { item: Work; charge: (id: string) => void; openInventory: () => void }) {
  const { showDocument } = useComercio();
  const formulario = useFormularioComercial();
  const [editing, setEditing] = useState(false);
  const [noteAction, setNoteAction] = useState<"cancelled" | "waiting-parts">();
  const [nota, setNote] = useState("");
  const link = { id: elemento.id, revision: elemento.revision };
  const appointment = elemento.industry === "beauty";
  const canEdit = !elemento.saleId && !["attended", "no-show", "delivered", "cancelled"].includes(elemento.state);
  const primary = siguientePaso(elemento);
  const service = useDatosComerciales<{ name: string }>(elemento.serviceId ? "/products/" + elemento.serviceId : null);
  return <>
    <Tarjeta>
      <div className="page-heading"><h2>{estadoTrabajo(elemento)}</h2>{elemento.saleId && <strong>Venta vinculada</strong>}</div>
      <dl className="business-summary">
        <dt>Cliente</dt><dd>{elemento.customerName}</dd>
        <dt>{appointment ? "Fecha y hora" : "Fecha comprometida"}</dt><dd>{programar(elemento)}</dd>
        {elemento.duration != null && <><dt>Duración</dt><dd>{elemento.duration} minutos</dd></>}
        {service.data && <><dt>Servicio</dt><dd>{service.data.name}</dd></>}
        {elemento.address && <><dt>Dirección</dt><dd>{elemento.address}</dd></>}
        {elemento.budgetMinor != null && <><dt>Presupuesto</dt><dd>{bob(elemento.budgetMinor)}</dd></>}
        {elemento.deliveredOn && <><dt>Entregado el</dt><dd>{etiquetaFecha(elemento.deliveredOn)}</dd></>}
        {clavesDetalle.map((field) => elemento.details[field] && <div className="work-summary-row" key={field}>
          <dt>{etiquetasDetalle[field]}</dt><dd>{elemento.details[field]}</dd></div>)}
      </dl>
      {elemento.industry === "cleaning" && (elemento.details.billableMaterials || elemento.details.internalMaterials) &&
        <p>Los materiales cobrados figuran en la venta vinculada. Los de consumo interno se registran en Inventario con su motivo.</p>}
      <div className="inline-actions">
        {elemento.industry === "cleaning" && elemento.details.internalMaterials &&
          <Boton variant="secondary" onClick={openInventory}>Ir a Inventario</Boton>}
        {canEdit && <Boton variant="secondary" disabled={editing || noteAction != null || formulario.blocked} onClick={() => setEditing(true)}>
          {appointment ? "Reprogramar cita" : "Editar orden"}</Boton>}
        {primary && <Boton variant="secondary" disabled={editing || noteAction != null || formulario.blocked || primary.blocked}
          onClick={() => void formulario.submit(() => ({ kind: "advance-work", workLink: link, workState: primary.state }), () => undefined)}>
          {primary.label}</Boton>}
        {appointment && elemento.state === "scheduled" && elemento.day <= hoyEnBolivia() &&
          <Boton variant="plain" disabled={editing || noteAction != null || formulario.blocked}
            onClick={() => void formulario.submit(() => ({ kind: "advance-work", workLink: link, workState: "no-show" }), () => undefined)}>
            Registrar inasistencia</Boton>}
        {appointment && elemento.state === "scheduled" && <Boton variant="plain" disabled={editing || noteAction != null || formulario.blocked}
          onClick={() => { setNote(""); setNoteAction("cancelled"); }}>Cancelar cita</Boton>}
        {elemento.industry === "repair" && elemento.state === "working" && <Boton variant="secondary" disabled={editing || noteAction != null || formulario.blocked}
          onClick={() => { setNote(""); setNoteAction("waiting-parts"); }}>Poner en espera de repuesto</Boton>}
        {elemento.industry === "repair" && <Boton variant="secondary" disabled={editing || noteAction != null || formulario.blocked}
          onClick={() => elemento.receiptId ? showDocument(elemento.receiptId) :
            void formulario.submit(() => ({ kind: "repair-receipt", workLink: link }), (resultado) => showDocument(resultado.entityId))}>
          {elemento.receiptId ? "Ver constancia de recepción" : "Emitir constancia de recepción"}</Boton>}
        {!appointment && elemento.industry !== "repair" && <Boton variant="secondary" disabled={editing || noteAction != null || formulario.blocked}
          onClick={() => void formulario.submit(() => ({ kind: "work-receipt", workLink: link }), (resultado) => showDocument(resultado.entityId))}>
          Emitir constancia de trabajo
        </Boton>}
        {elemento.saleId ? <Boton onClick={() => showDocument(elemento.saleId!)}>Ver venta vinculada</Boton> :
          puedeCobrarTrabajo(elemento) && <Boton disabled={editing || noteAction != null || formulario.blocked} onClick={() => charge(elemento.id)}>Cobrar con una venta</Boton>}
      </div>
      {primary?.hint && <p>{primary.hint}</p>}
      {formulario.error && <Aviso tone="error">{formulario.error}</Aviso>}
    </Tarjeta>
    {noteAction && <FormularioOperacion title={noteAction === "cancelled" ? "Cancelar cita" : "Espera de repuesto"}
      action={noteAction === "cancelled" ? "Confirmar cancelación" : "Guardar espera"}
      blocked={formulario.blocked} error={formulario.error} onClose={() => setNoteAction(undefined)} onSubmit={(evento) => {
        evento.preventDefault();
        void formulario.submit(() => ({ kind: "advance-work", workLink: link, workState: noteAction, note: nota }), () => setNoteAction(undefined));
      }}>
      <p>{noteAction === "cancelled" ? "Se libera el horario y la cita queda en el historial." :
        "La orden seguirá abierta y podrás reanudarla cuando llegue el repuesto."}</p>
      <CampoTexto label={noteAction === "cancelled" ? "Motivo de cancelación" : "Repuesto pendiente"}
        value={nota} onChange={(evento) => setNote(evento.target.value)} maxLength={240} required />
    </FormularioOperacion>}
    {editing && <EditarTrabajo industry={elemento.industry} record={elemento} close={() => setEditing(false)} onSaved={() => setEditing(false)} />}
  </>;
}

// Traduce el estado actual en la acción que sigue, como aprobar, reparar o entregar. Las reglas que confirman el cambio siguen en la API.
function siguientePaso(elemento: Work): { state: string; label: string; blocked?: boolean; hint?: string } | undefined {
  switch (elemento.state) {
    case "scheduled":
      if (elemento.industry === "beauty") return elemento.day <= hoyEnBolivia() ? { state: "attended", label: "Marcar atendida" } : undefined;
      if (elemento.industry === "professional") return obtenerAprobacion(elemento);
      return { state: "working", label: "Iniciar trabajo" };
    case "received":
      return { state: "diagnosed", label: "Confirmar diagnóstico", blocked: !elemento.details.diagnosis,
        hint: !elemento.details.diagnosis ? "Guarda el diagnóstico desde Editar orden." : undefined };
    case "diagnosed": return obtenerAprobacion(elemento);
    case "approved": return { state: "working", label: elemento.industry === "repair" ? "Iniciar reparación" : "Iniciar trabajo" };
    case "waiting-parts": return { state: "working", label: "Reanudar reparación" };
    case "working": return { state: "ready", label: "Marcar como listo" };
    case "ready": return { state: "delivered", label: "Confirmar entrega" };
  }
}
function obtenerAprobacion(elemento: Work) {
  return { state: "approved", label: "Confirmar aprobación", blocked: elemento.budgetMinor == null,
    hint: elemento.budgetMinor == null ? "Guarda el presupuesto desde Editar orden." : undefined };
}
