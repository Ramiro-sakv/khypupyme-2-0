// Prepara citas y órdenes de trabajo con los campos de cada actividad. Una orden existente recupera sus datos para que puedan revisarse al editar.

import { useState } from "react";
import { useDatosComerciales } from "../operaciones/ContextoComercial";
import { EstadoCarga, FormularioOperacion, Paginacion, useFormularioComercial } from "../operaciones/ControlesComerciales";
import { bob, importeEditable, leerImporte } from "../operaciones/modelos";
import type { Customer, Page, Product } from "../operaciones/modelos";
import { Boton, CampoTexto } from "../interfaz/Controles";
import { horaDelDia, etiquetasDetalle, hoyEnBolivia, navegacionTrabajos } from "./trabajos";
import type { Work, DetalleDelTrabajo } from "./trabajos";

const fieldsByIndustry: Record<string, readonly (keyof DetalleDelTrabajo)[]> = {
  cleaning: ["tasks", "plannedMaterials", "usedMaterials", "billableMaterials", "internalMaterials"],
  professional: ["deliverables"],
  repair: ["equipment", "accessories", "fault", "diagnosis"],
  crafts: ["specifications"],
};
const requiredFields = new Set<keyof DetalleDelTrabajo>(["tasks", "deliverables", "equipment", "fault", "specifications"]);
const fieldLimit: Partial<Record<keyof DetalleDelTrabajo, number>> = { equipment: 160, accessories: 240, fault: 500 };

export function EditarTrabajo({ industry, record: registro, initialDay, close, onSaved }: {
  industry: string; record?: Work; initialDay?: string; close: () => void; onSaved: (id: string) => void;
}) {
  const formulario = useFormularioComercial();
  const appointment = industry === "beauty";
  const [cliente, setCustomer] = useState(registro ? { id: registro.customerId, name: registro.customerName } : undefined);
  const [service, setService] = useState(registro?.serviceId ?? "");
  const [titulo, setTitle] = useState(registro?.title ?? "");
  const [day, setDay] = useState(registro?.day ?? initialDay ?? hoyEnBolivia());
  const [start, setStart] = useState(registro?.startMinute != null ? horaDelDia(registro.startMinute) : "09:00");
  const [duration, setDuration] = useState(String(registro?.duration ?? 30));
  const [budget, setBudget] = useState(registro?.budgetMinor == null ? "" : importeEditable(registro.budgetMinor));
  const [address, setAddress] = useState(registro?.address ?? "");
  const [details, setDetails] = useState<DetalleDelTrabajo>(registro?.details ?? {});
  const currentService = useDatosComerciales<Product>(service ? "/products/" + service : null);
  const budgetLocked = !!registro && !["received", "diagnosed", "scheduled"].includes(registro.state);
  const earliest = registro && registro.day < hoyEnBolivia() ? registro.day : hoyEnBolivia();
  return <FormularioOperacion title={registro ? (appointment ? "Reprogramar cita" : "Editar orden") : navegacionTrabajos[industry].create}
    error={formulario.error} action={registro ? "Guardar cambios" : "Guardar registro"} blocked={formulario.blocked} onClose={close} onSubmit={(evento) => {
      evento.preventDefault();
      void formulario.submit(() => {
        if (!cliente) throw Error("Elige un cliente registrado.");
        if (appointment && !service) throw Error("Elige el servicio de la cita.");
        const [hours, minutes] = start.split(":").map(Number);
        const importe = budget.trim() ? leerImporte(budget) : null;
        if (budget.trim() && importe === null) throw Error("Indica el presupuesto en Bs con hasta dos decimales.");
        return { kind: "save-work", customerId: cliente.id, workLink: registro ? { id: registro.id, revision: registro.revision } : undefined,
          work: { title: titulo, day, serviceId: service || undefined, budgetMinor: appointment ? undefined : importe, address,
            startMinute: appointment ? hours * 60 + minutes : undefined, duration: appointment ? Number(duration) : undefined, details } };
      }, ({ entityId }) => onSaved(entityId));
    }}>
    <CampoTexto label={appointment ? "Nombre de la cita" : "Nombre del trabajo"} value={titulo} required maxLength={100}
      onChange={(evento) => setTitle(evento.target.value)} />
    {registro?.receiptId ? <p>Cliente de la recepción · {cliente?.name}</p> : <ElegirOpcion<Customer> label="Cliente" resource="/customers"
      selected={cliente?.name} choose={(elemento) => setCustomer({ id: elemento.id, name: elemento.name })} />}
    <ElegirOpcion<Product> label={appointment ? "Servicio de la cita" : "Servicio a cobrar (opcional)"} resource="/products"
      filters={{ active: "true", service: "true" }} selected={currentService.data?.name}
      choose={(elemento) => { setService(elemento.id); if (!titulo.trim()) setTitle(elemento.name); }}
      display={(elemento) => elemento.name + " · " + bob(elemento.priceMinor)} clear={!appointment && service ? () => setService("") : undefined} />
    <div className="store-fields">
      <CampoTexto type="date" label={appointment ? "Fecha de la cita" : "Fecha comprometida"} value={day} required min={earliest}
        onChange={(evento) => setDay(evento.target.value)} />
      {appointment ? <>
        <CampoTexto type="time" label="Hora de inicio" value={start} required onChange={(evento) => setStart(evento.target.value)} />
        <CampoTexto type="number" label="Duración (minutos)" min={5} max={720} step={1} required value={duration}
          onChange={(evento) => setDuration(evento.target.value)} />
      </> : <CampoTexto label="Presupuesto (Bs)" inputMode="decimal" value={budget} disabled={budgetLocked}
        onChange={(evento) => setBudget(evento.target.value)} />}
    </div>
    {industry === "cleaning" && <CampoTexto label="Dirección del trabajo" required maxLength={240} value={address}
      onChange={(evento) => setAddress(evento.target.value)} />}
    {fieldsByIndustry[industry]?.map((field) => <label className="timber-widths" key={field}>
      <span>{etiquetasDetalle[field]}</span>
      <textarea value={details[field] ?? ""} rows={fieldsByIndustry[industry].length > 2 ? 2 : 3} required={requiredFields.has(field)}
        disabled={!!registro?.receiptId && ["equipment", "accessories", "fault"].includes(field)} maxLength={fieldLimit[field] ?? 600}
        onChange={(evento) => setDetails({ ...details, [field]: evento.target.value })} />
    </label>)}
  </FormularioOperacion>;
}

// Reutiliza la búsqueda y selección para campos con registros relacionados, como el cliente o la ficha de servicio.
function ElegirOpcion<T extends { id: string; name: string }>({ label, resource, filters, selected: seleccionado, choose, display, clear }: {
  label: string; resource: string; filters?: Record<string, string>; selected?: string;
  choose: (item: T) => void; display?: (item: T) => string; clear?: () => void;
}) {
  const [search, setSearch] = useState("");
  const [pagina, setPage] = useState(1);
  const resultado = useDatosComerciales<Page<T>>(resource + "?" + new URLSearchParams({ ...filters, search, page: String(pagina) }));
  return <details className="buyer">
    <summary>{label}{seleccionado && " · " + seleccionado}</summary>
    <CampoTexto label={"Buscar " + label.toLowerCase()} type="search" value={search} maxLength={80}
      onChange={(evento) => { setSearch(evento.target.value); setPage(1); }} />
    {clear && <Boton variant="plain" onClick={clear}>Quitar servicio</Boton>}
    {!resultado.data ? <EstadoCarga {...resultado} /> : resultado.data.items.length === 0 ? <p>Agrega el registro en {resource === "/customers" ? "Clientes" : "Catálogo"}.</p> :
      <div className="buyer-options">{resultado.data.items.map((elemento) => <Boton variant="secondary" key={elemento.id}
        onClick={(evento) => { choose(elemento); const panel = evento.currentTarget.closest("details"); if (panel) panel.open = false; }}>
        {display ? display(elemento) : elemento.name}</Boton>)}</div>}
    <Paginacion index={pagina} hasMore={resultado.data?.hasMore} onChange={setPage} />
  </details>;
}
