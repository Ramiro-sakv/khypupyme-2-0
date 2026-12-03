// Presenta los pendientes confirmados y abre el destino donde se atienden.
import { useState } from "react";
import { useCommerceData } from "../commerce/CommerceContext";
import { Pages } from "../commerce/CommerceUi";
import type { Page } from "../commerce/models";
import type { components } from "../api/schema";
import { measuredIndustry, equipmentIndustry } from "../retail/ProductFields";
import { workNavigation } from "../services/work";
import { Alert, Button, Card } from "../ui/Primitives";
import type { BusinessView } from "./BusinessWorkspace";
import { usesDeliveries } from "./industryThemes";
import { measureKey, timberLabel, unitsOf } from "../timber/measures";

type Link = (view: BusinessView, focus?: string) => void;
type Metric = { label: string; count?: number; view: BusinessView; focus?: string; warning?: boolean };

export function HomeTasks({ industry, open, opened, lotDays = 30, timberUnits }: {
  industry: string; open: Link; opened: boolean; lotDays?: number; timberUnits?: string | null;
}) {
  const [page, setPage] = useState(1);
  const hasLots = measuredIndustry(industry);
  const hasEquipment = equipmentIndustry(industry);
  const hasWork = !!workNavigation[industry];
  const hasDelivery = usesDeliveries(industry);
  const inventory = useCommerceData<components["schemas"]["StoreAttention"]>(hasLots || hasEquipment ? "/attention" : null);
  const work = useCommerceData<components["schemas"]["WorkAttention"]>(hasWork ? "/work-attention" : null);
  const deliveries = useCommerceData<components["schemas"]["DeliveryAttention"]>(hasDelivery ? "/delivery-attention" : null);
  const containers = useCommerceData<components["schemas"]["ContainerInfo"][]>(industry === "beverages" ? "/containers" : null);

  const timber = useCommerceData<Page<components["schemas"]["TimberShortage"]>>(industry === "timber" ? "/timber-shortages?page=" + page : null);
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
    metrics.push({ label: workNavigation[industry].today, count: work.data?.today, view: "trabajos", focus: "today" },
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
    count: containers.data?.reduce((total, row) => total + row.borrowed, 0), view: "envases", focus: "pending" });
  const queries = [{ enabled: hasLots || hasEquipment, query: inventory }, { enabled: hasWork, query: work },
    { enabled: hasDelivery, query: deliveries }, { enabled: industry === "beverages", query: containers },
    { enabled: industry === "timber", query: timber }].filter(({ enabled }) => enabled);
  const failed = queries.filter(({ query }) => query.error);
  const loading = queries.some(({ query }) => !query.error && !query.data);
  const tasks = metrics.filter((metric) => metric.view === "caja" || !!metric.count);


  return <Card className="home-tasks">
    <h2>Tareas de hoy</h2>
    {!!tasks.length && <ul className="industry-indicators" aria-label="Pendientes del negocio">
      {tasks.map(({ label, count, view, focus, warning }) => <li key={label}>
        <button type="button" onClick={() => open(view, focus)} data-warning={warning || undefined}>
          {count != null && <strong>{count}</strong>}<span>{label}</span>
        </button>
      </li>)}
    </ul>}
    {!!timber.data?.items.length && <>
      <h3>Medidas agotadas</h3>
      <ul className="home-measures">
        {timber.data.items.map(({ productId, name, code, timber: size }) => <li key={productId + ":" + measureKey(size)}>
          <Button variant="secondary" onClick={() => open("catalogo", "measure:" + productId + ":" + measureKey(size))}>
            <span><strong>{name}</strong><small>{code} · {timberLabel(size, unitsOf(timberUnits))}</small></span>
          </Button>
        </li>)}
      </ul>
      <Pages index={page} hasMore={timber.data.hasMore} onChange={setPage} />
    </>}
    {loading && <p role="status">Consultando pendientes…</p>}
    {!loading && !failed.length && !tasks.length && !timber.data?.items.length && <p>No hay tareas pendientes registradas.</p>}
    {!!failed.length && <div className="inline-actions">
      <Alert tone="error">Algunos pendientes no se pudieron consultar.</Alert>
      <Button variant="secondary" onClick={() => failed.forEach(({ query }) => query.reload())}>Reintentar pendientes</Button>
    </div>}
  </Card>;
}
