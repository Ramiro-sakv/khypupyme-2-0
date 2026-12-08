// Presenta los pendientes confirmados y abre el destino donde se atienden.
import { useState } from "react";
import { useDatosComerciales } from "../operaciones/ContextoComercial";
import { Paginacion } from "../operaciones/ControlesComerciales";
import type { Page } from "../operaciones/modelos";
import type { components } from "../api/schema";
import { rubroConMedidas, rubroConEquipos } from "../rubros/perfiles/CamposProducto";
import { navegacionTrabajos } from "../servicios/trabajos";
import { Aviso, Boton, Tarjeta } from "../interfaz/Controles";
import type { VistaArea } from "./EspacioNegocio";
import { admiteEntregas } from "../rubros/perfiles/temas";
import { claveMedida, etiquetaMadera, unidadesDe } from "../rubros/maderas/medidas";

type Link = (view: VistaArea, focus?: string) => void;
type Metric = { label: string; count?: number; view: VistaArea; focus?: string; warning?: boolean };

export function TareasInicio({ industry, open, opened, lotDays = 30, timberUnits }: {
  industry: string; open: Link; opened: boolean; lotDays?: number; timberUnits?: string | null;
}) {
  const [pagina, setPage] = useState(1);
  const hasLots = rubroConMedidas(industry);
  const hasEquipment = rubroConEquipos(industry);
  const hasWork = !!navegacionTrabajos[industry];
  const hasDelivery = admiteEntregas(industry);
  const inventory = useDatosComerciales<components["schemas"]["StoreAttention"]>(hasLots || hasEquipment ? "/attention" : null);
  const work = useDatosComerciales<components["schemas"]["WorkAttention"]>(hasWork ? "/work-attention" : null);
  const deliveries = useDatosComerciales<components["schemas"]["DeliveryAttention"]>(hasDelivery ? "/delivery-attention" : null);
  const containers = useDatosComerciales<components["schemas"]["ContainerInfo"][]>(industry === "beverages" ? "/containers" : null);

  const timber = useDatosComerciales<Page<components["schemas"]["TimberShortage"]>>(industry === "timber" ? "/timber-shortages?page=" + pagina : null);
  const metrics: Metric[] = [];
  if (opened) metrics.push({ label: "Cerrar y conciliar Caja", view: "caja", focus: "cierre" });
  if (hasLots) {
    metrics.push({ label: "Fichas por reponer", count: inventory.data?.reorder, view: "catalogo", focus: "reorder" },
      { label: "Lotes por vencer en " + lotDays + " días", count: inventory.data?.expiring, view: "catalogo", focus: "expiring" });
    if (["convenience", "grocery", "cosmetics", "pets"].includes(industry)) {
      metrics.push({ label: "Lotes vencidos", count: inventory.data?.expired, view: "catalogo", focus: "expired", warning: true });
    }
    if (industry === "cosmetics" || industry === "convenience") metrics.push({ label: "Lotes apartados", count: inventory.data?.held, view: "catalogo", focus: "held" });
  }
  if (hasEquipment) metrics.push({ label: "Equipos en inspección", count: inventory.data?.inspections, view: "series", focus: "inspection" });
  if (hasWork) {
    metrics.push({ label: navegacionTrabajos[industry].today, count: work.data?.today, view: "trabajos", focus: "today" },
      { label: "Listos para cobrar", count: work.data?.readyToCharge, view: "trabajos", focus: "billable" });
    if (industry !== "beauty") metrics.push({ label: "Atrasados", count: work.data?.overdue, view: "trabajos", focus: "overdue", warning: true });
    if (industry === "repair") metrics.push({ label: "En espera de repuestos", count: work.data?.waitingParts, view: "trabajos", focus: "waiting-parts" });
    else metrics.push({ label: "Próximos siete días", count: work.data?.upcoming, view: "trabajos", focus: "upcoming" });
  }
  if (hasDelivery) {
    metrics.push({ label: "Retiros o entregas de hoy", count: deliveries.data?.today, view: "entregas", focus: "today" },
      { label: "Despachos atrasados", count: deliveries.data?.overdue, view: "entregas", focus: "overdue", warning: true });
  }
  if (industry === "beverages") metrics.push({ label: "Envases por recuperar",
    count: containers.data?.reduce((total, fila) => total + fila.borrowed, 0), view: "envases", focus: "pending" });
  const queries = [{ enabled: hasLots || hasEquipment, query: inventory }, { enabled: hasWork, query: work },
    { enabled: hasDelivery, query: deliveries }, { enabled: industry === "beverages", query: containers },
    { enabled: industry === "timber", query: timber }].filter(({ enabled }) => enabled);
  const failed = queries.filter(({ query: consulta }) => consulta.error);
  const loading = queries.some(({ query: consulta }) => !consulta.error && !consulta.data);
  const tasks = metrics.filter((metric) => metric.view === "caja" || !!metric.count);


  return <Tarjeta className="home-tasks">
    <h2>Tareas de hoy</h2>
    {!!tasks.length && <ul className="industry-indicators" aria-label="Pendientes del negocio">
      {tasks.map(({ label, count, view, focus, warning: advertencia }) => <li key={label}>
        <button type="button" onClick={() => open(view, focus)} data-warning={advertencia || undefined}>
          {count != null && <strong>{count}</strong>}<span>{label}</span>
        </button>
      </li>)}
    </ul>}
    {!!timber.data?.items.length && <>
      <h3>Medidas agotadas</h3>
      <ul className="home-measures">
        {timber.data.items.map(({ productId, name: nombre, code: codigo, timber: size }) => <li key={productId + ":" + claveMedida(size)}>
          <Boton variant="secondary" onClick={() => open("catalogo", "measure:" + productId + ":" + claveMedida(size))}>
            <span><strong>{nombre}</strong><small>{codigo} · {etiquetaMadera(size, unidadesDe(timberUnits))}</small></span>
          </Boton>
        </li>)}
      </ul>
      <Paginacion index={pagina} hasMore={timber.data.hasMore} onChange={setPage} />
    </>}
    {loading && <p role="status">Consultando pendientes…</p>}
    {!loading && !failed.length && !tasks.length && !timber.data?.items.length && <p>No hay tareas pendientes registradas.</p>}
    {!!failed.length && <div className="inline-actions">
      <Aviso tone="error">Algunos pendientes no se pudieron consultar.</Aviso>
      <Boton variant="secondary" onClick={() => failed.forEach(({ query: consulta }) => consulta.reload())}>Reintentar pendientes</Boton>
    </div>}
  </Tarjeta>;
}
