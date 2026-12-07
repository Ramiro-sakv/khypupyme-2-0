// Conecta la navegación con las pantallas del negocio activo. Aquí se decide qué vista se muestra y qué contexto recibe.

import { lazy, Suspense, use, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ComponentType, MouseEvent, ReactNode } from "react";
import { Icon } from "../ui/Icon";
import { get } from "../api/client";
import { businessApi } from "./models";
import type { components } from "../api/schema";
import type { IconName } from "../ui/Icon";
import { CommerceProvider, useCommerceData } from "../commerce/CommerceContext";
import { LoadFeedback } from "../commerce/CommerceUi";
import type { TradeKind } from "../commerce/TradePage";
import { bob, timestamp } from "../commerce/models";
import type { AccessSnapshot } from "../billing/PlanGate";
import type { CashStatus, EntryDocument, Product, Report } from "../commerce/models";
import { BusinessHome } from "./BusinessHome";
import { IndustryOperations } from "./IndustryOperations";
import { HomeTasks } from "./HomeTasks";
import { operationsFor } from "./industryWorkflows";
import { INDUSTRY_GUIDES } from "./industryGuides";
import { industryTheme, usesDeliveries } from "./industryThemes";
import type { IndustryId } from "./industryThemes";
import type { BusinessProfile, OperatingPolicy } from "./models";
import { PracticeGuide } from "../timber/TimberPractice";
import type { PracticeControls } from "../timber/TimberPractice";
import { unitsOf } from "../timber/measures";
import { Alert, Button, Card } from "../ui/Primitives";
import { WorkDetail, WorkList } from "../services/WorkPages";
import { canBillWork, workNavigation } from "../services/work";
import type { Work } from "../services/work";
import { equipmentIndustry, variantIndustry } from "../retail/ProductFields";

const tradeViews = new Set(["ventas", "compras", "cotizaciones", "entradas"]);
const [TradePage, loadTradePage] = preparePage(() => import("../commerce/TradePage").then((page) => page.TradePage));
const [CatalogPage, loadCatalogPage] = preparePage(() => import("../commerce/CatalogPage").then((page) => page.CatalogPage));
const CustomersPage = lazy(() => import("../commerce/CustomersPage").then((page) => ({ default: page.CustomersPage })));
const [CashPage, loadCashPage] = preparePage(() => import("../commerce/CashPage").then((page) => page.CashPage));
const ExpensesPage = lazy(() => import("../commerce/ExpensesPage").then((page) => ({ default: page.ExpensesPage })));
const ReceivablesPage = lazy(() => import("../commerce/ReceivablesPage").then((page) => ({ default: page.ReceivablesPage })));
const DocumentPage = lazy(() => import("../commerce/Documents").then((page) => ({ default: page.DocumentPage })));
const HistoryPage = lazy(() => import("../commerce/Documents").then((page) => ({ default: page.HistoryPage })));
const ReportsPage = lazy(() => import("../commerce/ReportsPage").then((page) => ({ default: page.ReportsPage })));
const BusinessSettings = lazy(() => import("./BusinessSettings").then((page) => ({ default: page.BusinessSettings })));
const BusinessHelp = lazy(() => import("./BusinessHelp").then((page) => ({ default: page.BusinessHelp })));
const SerialHistory = lazy(() => import("../retail/SerialHistory").then((page) => ({ default: page.SerialHistory })));
const ContainersPage = lazy(() => import("../retail/Containers").then((page) => ({ default: page.ContainersPage })));
const DeliveriesPage = lazy(() => import("../retail/FurnitureDeliveries").then((page) => ({ default: page.DeliveriesPage })));

function preparePage<Props extends object>(importPage: () => Promise<ComponentType<Props>>) {
  type RenderPage = (props: Props) => ReactNode;
  let loaded: RenderPage | undefined;
  let pending: Promise<RenderPage> | undefined;
  function load() {
    pending ??= importPage().then((Page) => {
      loaded = (props) => <Page {...props} />;
      return loaded;
    }, (error: unknown) => {
      pending = undefined;
      throw error;
    });
    return pending;
  }
  function PreparedPage(props: Props) {
    // Si el código ya llegó, monta la pantalla en el mismo render y evita mostrar la espera de Suspense.
    const render = loaded ?? use(load());
    return render(props);
  }
  return [PreparedPage, load] as const;
}

const workspaceViews = [
  "inicio", "ayuda", "ventas", "compras", "cotizaciones", "catalogo", "entradas", "clientes", "caja", "fiados", "gastos", "historial", "documentos", "informes", "configuracion", "series", "envases", "entregas", "trabajos", "plan",
] as const;
export type WorkspaceView = typeof workspaceViews[number];
export type BusinessView = WorkspaceView | "negocios" | "crear";

const frequentViews = ["ventas", "catalogo", "caja"] as const;

function prepareScreen(view: string) {
  const load = tradeViews.has(view) ? loadTradePage : view === "catalogo" ? loadCatalogPage : view === "caja" ? loadCashPage : undefined;
  // Adelanta solo el código de la pantalla. Cada sección consulta datos al abrirse.
  if (load) void load().catch(() => undefined);
}

prepareScreen(new URLSearchParams(window.location.search).get("vista") ?? "");

// Comprueba el nombre llegado desde la URL contra las vistas conocidas antes de utilizarlo como una pantalla válida.
export function isWorkspaceView(value: string | null): value is WorkspaceView {
  return workspaceViews.some((view) => view === value);
}

type Navigation = { id: WorkspaceView | "negocios"; name: string; icon: IconName; mobile?: boolean; group?: string };
const navigation: Navigation[] = [
  { id: "inicio", name: "Inicio", icon: "home", mobile: true, group: "Tu negocio" },
  { id: "ayuda", name: "Ayuda", icon: "help" },
  { id: "ventas", name: "Ventas", icon: "cart", mobile: true, group: "Operaciones" },
  { id: "cotizaciones", name: "Cotizaciones", icon: "document" },
  { id: "catalogo", name: "Inventario", icon: "grid", mobile: true },
  { id: "compras", name: "Compras", icon: "parcel" },
  { id: "caja", name: "Caja", icon: "cash", mobile: true },
  { id: "clientes", name: "Clientes", icon: "users", group: "Gestión" },
  { id: "fiados", name: "Fiados", icon: "calendar" },
  { id: "gastos", name: "Gastos", icon: "cash" },
  { id: "informes", name: "Informes", icon: "chart", group: "Análisis y archivo" },
  { id: "historial", name: "Historial", icon: "archive" },
  { id: "documentos", name: "Documentos", icon: "document" },
  { id: "configuracion", name: "Configuración", icon: "settings" },
  { id: "negocios", name: "Mis negocios", icon: "shops" },
];
const shortcuts: Record<string, WorkspaceView> = { KeyI: "inicio", KeyV: "ventas", KeyC: "compras", KeyA: "ayuda" };
const staffViews: Record<string, readonly BusinessView[]> = {
  cashier: ["inicio", "ventas", "caja", "fiados", "historial", "documentos", "negocios"],
  warehouse: ["inicio", "compras", "catalogo", "historial", "documentos", "negocios"],
};

type WorkspaceProps = {
  accountId: string; business: BusinessProfile; industry: string; view: WorkspaceView; workId: string;
  navigate: (view: BusinessView, replace?: boolean, workId?: string) => void; onSave: (profile: BusinessProfile) => void;
  practice?: PracticeControls; practiceEntry?: ReactNode;
  access: AccessSnapshot;
  accountControls: ReactNode;
  onRemoved: (message: string) => void;
};

export function BusinessWorkspace({ accountId, business, industry, view, workId, navigate, onSave, practice, practiceEntry, access, accountControls, onRemoved }: WorkspaceProps) {
  const theme = industryTheme(business.industry);
  const staff = business.role ?? undefined;
  const permitted = staff ? staffViews[staff] ?? ["inicio", "negocios"] : undefined;
  const more = useRef<HTMLDetailsElement>(null);
  const [document, setDocument] = useState<{ id: string; origin: WorkspaceView; work: string }>();
  const [quote, setQuote] = useState<EntryDocument>();
  const [historyKind, setHistoryKind] = useState("");
  const [tradeArchive, setTradeArchive] = useState<TradeKind>();
  const [focus, setFocus] = useState("");
  const [settingsError, setSettingsError] = useState("");
  const documentId = document?.origin === view && document.work === workId ? document.id : undefined;
  const units = business.industry === "timber" ? unitsOf(business.timberUnits) : undefined;
  const works = workNavigation[business.industry];
  const extra: Navigation | undefined = works ? { id: "trabajos", name: works.title, icon: "calendar" } :
    equipmentIndustry(business.industry) ? { id: "series", name: "Series y garantías", icon: "appliance" } :
    business.industry === "beverages" ? { id: "envases", name: "Envases", icon: "parcel" } : undefined;
  const delivery = usesDeliveries(business.industry);
  const extras: Navigation[] = extra ? [extra] : [];
  if (delivery) extras.push({ id: "entregas", name: "Entregas", icon: "parcel" });
  const menu = permitted ? navigation.filter((item) => permitted.includes(item.id)) :
    practice ? navigation.filter((item) => item.id !== "negocios" && item.id !== "configuracion") :
      navigation.flatMap((item) => item.id === "clientes" ? [...extras, item] : [item]);
  const [online, setOnline] = useState(() => navigator.onLine);
  const guide = INDUSTRY_GUIDES[business.industry as IndustryId];
  const operational = !documentId && ["ventas", "compras", "catalogo", "caja"].includes(view);

  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (!online || connection?.saveData || connection?.effectiveType?.includes("2g")) return;
    const id = window.setTimeout(() => {
      const allowed = staff ? staffViews[staff] ?? [] : frequentViews;
      for (const next of frequentViews)
        if (allowed.includes(next) && !(access.readOnly && tradeViews.has(next))) prepareScreen(next);
      if (staff === "warehouse" && !access.readOnly) prepareScreen("compras");
    }, 350);
    return () => window.clearTimeout(id);
  }, [access.readOnly, online, staff]);

  useEffect(() => {
    if (more.current) more.current.open = false;
  }, [view, business.id, documentId, workId, focus]);

  useEffect(() => {
    const refresh = () => setOnline(navigator.onLine);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    return () => {
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
    };
  }, []);

  // Recibe la vista y un objetivo opcional. Un atajo puede abrir la pantalla y dirigir el foco a la tarea que se quiere empezar.
  function go(next: BusinessView, target = "", work = "") {
    if (permitted && !permitted.includes(next)) return;
    prepareScreen(next);
    setDocument(undefined);
    setTradeArchive(undefined);
    setFocus(target);
    if (next !== "historial") setHistoryKind("");
    else if (target === "sales") setHistoryKind("sale");
    navigate(next, false, work);
  }
  // Lee otra vez los ajustes del servidor cuando cambia una preferencia que otras pantallas necesitan.
  async function refreshSettings() {
    setSettingsError("");
    try { onSave(await get<BusinessProfile>(businessApi + "/" + business.id)); }
    catch { setSettingsError("No se pudo cargar la última configuración. Vuelve a consultarla."); }
  }
  // Guarda el identificador que se quiere consultar al pasar a Documentos para abrir ese comprobante concreto.
  function openDocument(id: string) {
    setDocument({ id, origin: view, work: workId });
    window.scrollTo(0, 0);
  }
  function link(item: Navigation) {
    function follow(event: MouseEvent<HTMLAnchorElement>) {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (more.current) more.current.open = false;
      go(item.id);
    }
    const shortcut = Object.entries(shortcuts).find(([, target]) => target === item.id)?.[0].at(-1);
    const prepare = () => {
      if (!(access.readOnly && tradeViews.has(item.id))) prepareScreen(item.id);
    };
    return <a href={"?vista=" + item.id} aria-current={view === item.id ? "page" : undefined}
      aria-keyshortcuts={shortcut ? "Alt+Shift+" + shortcut : undefined}
      onPointerEnter={prepare} onFocus={prepare} onClick={follow}>
      <Icon name={item.icon} /><span>{item.name}</span>
    </a>;
  }
  // Las compras, ventas y cotizaciones pueden compartir pantalla. El tipo de operación determina qué formulario y reglas se aplican.
  function trade(kind: TradeKind) {
    return <TradePage key={kind} kind={kind} units={units} industry={business.industry} policy={practice ? undefined : business.policy} scan={focus === "scan"} proposal={kind === "sale" ? quote : undefined}
      onOpenCatalog={() => go("catalogo")} showHistory={tradeArchive === kind} setShowHistory={(visible) => setTradeArchive(visible ? kind : undefined)}
      dismissProposal={() => setQuote(undefined)} onHistory={() => { setHistoryKind(kind); go("historial"); }}
      onStockBack={kind === "stock-in" ? () => go("catalogo") : undefined} />;
  }
  // Selecciona la pantalla que corresponde a la ruta actual y le pasa las acciones y datos del negocio activo.
  function renderView() {
    if (permitted && !permitted.includes(view))
      return <Card><Alert>Tu puesto no tiene acceso a esta pantalla.</Alert>
        <Button variant="secondary" onClick={() => go("inicio")}>Volver a Inicio</Button></Card>;
    if (documentId) return <DocumentPage key={documentId} id={documentId} back={() => setDocument(undefined)}
      deliveries={delivery && !practice}
      openWork={works ? (id) => go("trabajos", "", id) : undefined}
      openSerial={equipmentIndustry(business.industry) ? (serial) => go("series", "serial:" + serial) : undefined}
      convert={(source) => { setQuote(source); go("ventas"); }} />;
    if (access.readOnly && tradeViews.has(view))
      return <Card><Alert>Activa un plan para registrar esta operación. Los borradores se conservan.</Alert>
        <Button variant="secondary" onClick={() => go("historial")}>Ver historial</Button></Card>;
    switch (view) {
      case "inicio": return staff ? <Card>
        <h1 tabIndex={-1}>{business.name}</h1>
        <p>{staff === "cashier" ? "Cajero · Ventas, Caja y cobros de fiados" : "Encargado de Almacén · Compras y existencias"}</p>
        <div className="inline-actions">
          {staff === "cashier" ? <>
            <Button disabled={access.readOnly} onClick={() => go("ventas")}>Registrar venta</Button>
            <Button variant="secondary" onClick={() => go("caja")}>Ver Caja</Button>
            <Button variant="secondary" onClick={() => go("fiados")}>Cobrar fiados</Button>
          </> : <>
            <Button disabled={access.readOnly} onClick={() => go("compras")}>Registrar compra</Button>
            <Button variant="secondary" onClick={() => go("catalogo")}>Consultar existencias</Button>
          </>}
        </div>
      </Card> : <CommercialHome business={business} industry={industry} icon={theme.icon} navigate={go}
        readOnly={access.readOnly}
        openSalesHistory={() => { setHistoryKind("sale"); go("historial"); }} />;
      case "ayuda": return <BusinessHelp industry={business.industry} units={units ?? "imperial"} navigate={go} readOnly={access.readOnly} />;
      case "catalogo": return <CatalogPage key={focus} units={units} industry={business.industry} focus={focus}
        onPurchase={!access.readOnly && !practice ? () => go("compras") : undefined}
        lotAlertDays={business.policy?.lotAlertDays}
        onStockIn={!access.readOnly && !practice && !staff ? () => go("entradas") : undefined} />;
      case "entradas": return !practice ? trade("stock-in") : <Alert>Realiza la compra del ejercicio desde Compras.</Alert>;
      case "clientes": return <CustomersPage />;
      case "ventas": return works && workId && !staff ? <WorkSale key={workId} id={workId} industry={business.industry} policy={business.policy}
        back={() => go("trabajos", "", workId)} /> : trade("sale");
      case "compras": return trade("purchase");
      case "cotizaciones": return trade("quote");
      case "caja": return <CashPage key={focus} allowAdjustments={!practice && !staff} focus={focus} />;
      case "gastos": return <ExpensesPage />;
      case "fiados": return <ReceivablesPage allowManual={!practice && !staff && (business.policy?.allowNewCredit ?? true)} />;
      case "historial": return <HistoryPage key={historyKind} initialKind={historyKind} allowExport={!practice && !staff} />;
      case "documentos": return <HistoryPage key="documents" initialKind="" documents allowExport={!practice && !staff} />;
      case "series": return equipmentIndustry(business.industry) ? <SerialHistory key={focus} initial={focus.startsWith("serial:") ? focus.slice(7) : undefined}
        filter={focus === "inspection" ? focus : undefined} /> : <Alert>Esta vista pertenece al rubro de Electrodomésticos.</Alert>;
      case "envases": return business.industry === "beverages" ? <ContainersPage key={focus} initial={focus} /> : <Alert>Esta vista pertenece al rubro de Bebidas.</Alert>;
      case "entregas": return delivery && !practice ? <DeliveriesPage key={focus} initial={focus} /> : <Alert>Esta vista corresponde a rubros con entregas.</Alert>;
      case "trabajos": return !works ? <Alert>Esta vista corresponde a negocios con agenda u órdenes.</Alert> : workId ?
        <WorkDetail id={workId} back={() => go("trabajos")} openInventory={() => go("catalogo")}
          charge={(id) => { setQuote(undefined); go("ventas", "", id); }} /> :
        <WorkList key={focus} industry={business.industry} focus={focus} open={(id) => go("trabajos", "", id)} />;
      case "informes": return <ReportsPage business={business.name} practice={!!practice} />;
      case "configuracion": return practice ? <Alert>Para cambiar la configuración, pausa la práctica y vuelve al negocio.</Alert> :
        <BusinessSettings profile={business} industry={industry} openPlan={() => go("plan")} onRemoved={onRemoved}
          accountControls={accountControls} navigate={go} settingsError={settingsError} refreshSettings={refreshSettings} />;
      case "plan": return null;
    }
  }

  return <div className="workspace" style={theme.style} onKeyDown={(event) => {
    const next = shortcuts[event.code];
    if (!next || practice || event.defaultPrevented || event.repeat || !event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey ||
      !(event.target instanceof Element) || event.target.closest("input, select, textarea, [contenteditable], dialog") ||
      (access.readOnly && (next === "ventas" || next === "compras"))) return;
    event.preventDefault();
    go(next);
  }}>
    <nav className="workspace-nav" aria-label="Navegación del negocio">
      <div className="workspace-nav-business">
        <span className="workspace-business-icon"><Icon name={theme.icon} /></span>
        <div><strong>{business.name}</strong><span>{industry}</span></div>
      </div>
      <a className="workspace-skip" href="#business-main">Ir al contenido</a>
      <ul>{menu.flatMap((item) => [
        item.group && <li key={item.group} className="workspace-nav-group">{item.group}</li>,
        <li key={item.id} className={item.mobile ? undefined : "desktop-nav-item"}>{link(item)}</li>,
      ])}
        <li className="mobile-nav-more"><details ref={more} onKeyDown={(event) => {
          if (event.key === "Escape" && more.current?.open) {
            more.current.open = false;
            more.current.querySelector("summary")?.focus();
          }
        }}>
          <summary><Icon name="grid" />Más</summary>
          <ul>{menu.filter((item) => !item.mobile).map((item) => <li key={item.id}>{link(item)}</li>)}</ul>
        </details></li>
      </ul>
    </nav>
    <div className="workspace-content" id="business-main" tabIndex={-1}>
      <div className={"workspace-masthead" + (operational ? " workspace-masthead--compact" : "")}>
        {(view !== "inicio" || documentId) && <div className="card-title">
          <span className="workspace-business-icon"><Icon name={theme.icon} /></span>
          <div><strong>{business.name}</strong><p>{industry}</p></div>
        </div>}
        <span className="workspace-connection" data-online={online}>{online ? "Red disponible" : "Sin conexión"}</span>
      </div>
      {practice && <Alert>PRÁCTICA — DATOS FICTICIOS</Alert>}
      {!practice && (access.readOnly || view === "inicio") && <Card className="license-strip">
        <div><strong>{access.readOnly ? "Modo de consulta" : "Plan vigente"}</strong>
          <p>{access.readOnly ? "Puedes consultar el historial, descargar tus datos y cerrar una caja abierta." :
            access.until ? "Vence el " + timestamp(access.until) : "Acceso comercial activo."}</p></div>
        {!staff && <Button variant="secondary" onClick={() => go("plan")}>Plan del negocio</Button>}
      </Card>}
      {!documentId && guide && view === "cotizaciones" && <aside className="workspace-industry-banner">
        <Icon name={theme.icon} /><div><strong>{industry}</strong><p>{guide.title}</p></div>
        <Button variant="plain" onClick={() => go("ayuda")}>Ver guía</Button>
      </aside>}
      {practiceEntry}
      <CommerceProvider accountId={accountId} businessId={business.id} businessName={business.name} practice={!!practice} readOnly={access.readOnly} staffRole={staff}
        onConfirmed={(result) => {
          if (result.kind === "configure-business") void refreshSettings();
          practice?.refresh();
        }} showDocument={openDocument}>
        <Suspense fallback={<p role="status">Cargando pantalla…</p>}>
          <WorkspaceScreen focusKey={JSON.stringify([view, business.id, documentId, workId, focus])}>
            {renderView()}
          </WorkspaceScreen>
        </Suspense>
      </CommerceProvider>
    </div>
    {practice && <PracticeGuide controls={practice} view={view} navigate={go} />}
  </div>;
}

// Cuando cambia la pantalla, dirige el foco al área de trabajo para que el teclado siga el cambio de vista.
function WorkspaceScreen({ focusKey, children }: { focusKey: string; children: ReactNode }) {
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    (content.current?.querySelector<HTMLElement>("[data-entry-focus]") ?? content.current?.querySelector("h1"))?.focus({ preventScroll: true });
  }, [focusKey]);
  return <div ref={content}>{children}</div>;
}

// Prepara el cobro desde una orden o cita. La venta conserva la referencia al trabajo que la originó.
function WorkSale({ id, industry, policy, back }: { id: string; industry: string; policy?: OperatingPolicy; back: () => void }) {
  const source = useCommerceData<Work>("/work/" + id);
  const serviceId = source.data?.serviceId;
  const service = useCommerceData<Product>(serviceId ? "/products/" + serviceId : null);
  if (!source.data || (serviceId && !service.data && !source.data.saleId))
    return <Card><LoadFeedback {...(!source.data ? source : service)} /><Button variant="secondary" onClick={back}>Volver al trabajo</Button></Card>;
  if (!canBillWork(source.data)) return <Card><Alert>{source.data.saleId ? "Este trabajo ya tiene una venta vinculada." :
    "Marca la cita como atendida o la orden como lista antes de cobrar."}</Alert>
    <Button variant="secondary" onClick={back}>Volver al trabajo</Button></Card>;
  return <TradePage kind="sale" industry={industry} policy={policy} dismissProposal={back} onHistory={back} work={source.data}
    workService={service.data} onWorkBack={back} />;
}

// Reúne caja, informe y accesos rápidos para mostrar en Inicio datos confirmados por el servidor.
function CommercialHome({ business, industry, icon, navigate, openSalesHistory, readOnly }: {
  business: BusinessProfile; industry: string; icon: IconName; navigate: (view: BusinessView, focus?: string) => void;
  openSalesHistory: () => void; readOnly: boolean;
}) {
  const cash = useCommerceData<CashStatus>("/cash");
  const report = useCommerceData<Report>("/report");
  const setup = useCommerceData<components["schemas"]["SetupStatus"]>(readOnly ? null : "/setup");
  const session = cash.data?.session;
  const opened = !!session && !session.closedAt;
  const summary = session
    ? { state: opened ? "open" as const : "closed" as const, label: opened ? "Caja abierta" : "Caja cerrada",
      detail: opened ? "Desde " + timestamp(session.openedAt) + " · Efectivo esperado " + bob(session.expectedMinor) : undefined }
    : cash.data ? { state: "closed" as const, label: "Caja cerrada" } : null;
  const operations = operationsFor(business.industry);
  const workflow = workNavigation[business.industry];
  return <BusinessHome business={business} industry={industry} icon={icon} cash={summary} report={report.data}
    readOnly={readOnly} prioritizeOperations={!!operations}
    tasks={<HomeTasks industry={business.industry} open={navigate} opened={opened}
      lotDays={business.policy?.lotAlertDays} timberUnits={business.timberUnits} />}
    createWork={workflow && { label: workflow.create, run: () => navigate("trabajos", "new") }}
    gettingStarted={setup.data && !setup.data.sold ? setup.data : undefined}
    openHelp={() => navigate("ayuda")}
    cashError={cash.error} reportError={report.error} openCash={() => navigate("caja")}
    openSale={() => navigate("ventas", ["convenience", "grocery"].includes(business.industry) ? "scan" : "")}
    openPurchase={() => navigate("compras")} openReports={() => navigate("informes")} openInventory={() => navigate("catalogo")}
    industryPanel={readOnly ? undefined : operations ? <IndustryOperations industry={business.industry} open={navigate} /> :
      variantIndustry(business.industry) ? <Card className="industry-home-card">
      <h2>Tallas, colores y cambios</h2><Button variant="secondary" onClick={() => navigate("catalogo")}>Consultar variantes</Button>
      <Button variant="secondary" onClick={openSalesHistory}>Buscar venta para un cambio</Button>
    </Card> : undefined} />;
}
