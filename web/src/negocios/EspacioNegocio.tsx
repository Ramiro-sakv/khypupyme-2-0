// Conecta la navegación con las pantallas del negocio activo. Aquí se decide qué vista se muestra y qué contexto recibe.

import { lazy, Suspense, use, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ComponentType, MouseEvent, ReactNode } from "react";
import { Icono } from "../interfaz/Icono";
import { get } from "../infraestructura/clienteApi";
import { apiNegocios } from "./modelos";
import type { components } from "../api/schema";
import type { NombreIcono } from "../interfaz/Icono";
import { ProveedorComercial, useDatosComerciales } from "../operaciones/ContextoComercial";
import { EstadoCarga } from "../operaciones/ControlesComerciales";
import type { TipoOperacion } from "../operaciones/PantallaOperacion";
import { bob, timestamp } from "../operaciones/modelos";
import type { AccessSnapshot } from "../planes/AccesoPlan";
import type { CashStatus, EntryDocument, Product, Report } from "../operaciones/modelos";
import { InicioNegocio } from "./InicioNegocio";
import { OperacionesRubro } from "../rubros/perfiles/OperacionesRubro";
import { TareasInicio } from "./TareasInicio";
import { operacionesPara } from "../rubros/perfiles/recorridos";
import { GUIAS_RUBROS } from "../rubros/perfiles/guias";
import { temaRubro, admiteEntregas } from "../rubros/perfiles/temas";
import type { IdentificadorRubro } from "../rubros/perfiles/temas";
import type { PerfilNegocio, OperatingPolicy } from "./modelos";
import { GuiaPractica } from "../rubros/maderas/PracticaMaderas";
import type { ControlesPractica } from "../rubros/maderas/PracticaMaderas";
import { unidadesDe } from "../rubros/maderas/medidas";
import { Aviso, Boton, Tarjeta } from "../interfaz/Controles";
import { DetalleTrabajo, ListaTrabajos } from "../servicios/PantallasTrabajo";
import { puedeCobrarTrabajo, navegacionTrabajos } from "../servicios/trabajos";
import type { Work } from "../servicios/trabajos";
import { rubroConEquipos, rubroConVariantes } from "../rubros/perfiles/CamposProducto";

const tradeViews = new Set(["ventas", "compras", "cotizaciones", "entradas"]);
const [PantallaOperacion, loadTradePage] = prepararPagina(() => import("../operaciones/PantallaOperacion").then((pagina) => pagina.PantallaOperacion));
const [PantallaCatalogo, loadCatalogPage] = prepararPagina(() => import("../inventario/PantallaInventario").then((pagina) => pagina.PantallaCatalogo));
const PantallaClientes = lazy(() => import("../clientes/PantallaClientes").then((pagina) => ({ default: pagina.PantallaClientes })));
const [PantallaCaja, loadCashPage] = prepararPagina(() => import("../caja/PantallaCaja").then((pagina) => pagina.PantallaCaja));
const PantallaGastos = lazy(() => import("../gastos/PantallaGastos").then((pagina) => ({ default: pagina.PantallaGastos })));
const PantallaFiados = lazy(() => import("../fiados/PantallaFiados").then((pagina) => ({ default: pagina.PantallaFiados })));
const PantallaComprobantes = lazy(() => import("../comprobantes/Comprobantes").then((pagina) => ({ default: pagina.PantallaComprobantes })));
const PantallaHistorial = lazy(() => import("../comprobantes/Comprobantes").then((pagina) => ({ default: pagina.PantallaHistorial })));
const PantallaInformes = lazy(() => import("../informes/PantallaInformes").then((pagina) => ({ default: pagina.PantallaInformes })));
const ConfigurarNegocio = lazy(() => import("./ConfigurarNegocio").then((pagina) => ({ default: pagina.ConfigurarNegocio })));
const AyudaNegocio = lazy(() => import("./AyudaNegocio").then((pagina) => ({ default: pagina.AyudaNegocio })));
const HistorialSerie = lazy(() => import("../rubros/equipos/HistorialSerie").then((pagina) => ({ default: pagina.HistorialSerie })));
const PantallaEnvases = lazy(() => import("../rubros/envases/Envases").then((pagina) => ({ default: pagina.PantallaEnvases })));
const PantallaEntregas = lazy(() => import("../entregas/EntregasMuebles").then((pagina) => ({ default: pagina.PantallaEntregas })));

function prepararPagina<Props extends object>(importPage: () => Promise<ComponentType<Props>>) {
  type RenderPage = (props: Props) => ReactNode;
  let cargado: RenderPage | undefined;
  let pending: Promise<RenderPage> | undefined;
  function load() {
    pending ??= importPage().then((Page) => {
      cargado = (props) => <Page {...props} />;
      return cargado;
    }, (error: unknown) => {
      pending = undefined;
      throw error;
    });
    return pending;
  }
  function PreparedPage(props: Props) {
    // Si el código ya llegó, monta la pantalla en el mismo render y evita mostrar la espera de Suspense.
    const render = cargado ?? use(load());
    return render(props);
  }
  return [PreparedPage, load] as const;
}

const workspaceViews = [
  "inicio", "ayuda", "ventas", "compras", "cotizaciones", "catalogo", "entradas", "clientes", "caja", "fiados", "gastos", "historial", "documentos", "informes", "configuracion", "series", "envases", "entregas", "trabajos", "plan",
] as const;
export type VistaNegocio = typeof workspaceViews[number];
export type VistaArea = VistaNegocio | "negocios" | "crear";

const frequentViews = ["ventas", "catalogo", "caja"] as const;

function prepararPantalla(view: string) {
  const load = tradeViews.has(view) ? loadTradePage : view === "catalogo" ? loadCatalogPage : view === "caja" ? loadCashPage : undefined;
  // Adelanta solo el código de la pantalla. Cada sección consulta datos al abrirse.
  if (load) void load().catch(() => undefined);
}

prepararPantalla(new URLSearchParams(window.location.search).get("vista") ?? "");

// Comprueba el nombre llegado desde la URL contra las vistas conocidas antes de utilizarlo como una pantalla válida.
export function esVistaNegocio(valor: string | null): valor is VistaNegocio {
  return workspaceViews.some((view) => view === valor);
}

type Navigation = { id: VistaNegocio | "negocios"; name: string; icon: NombreIcono; mobile?: boolean; group?: string };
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
const shortcuts: Record<string, VistaNegocio> = { KeyI: "inicio", KeyV: "ventas", KeyC: "compras", KeyA: "ayuda" };
const staffViews: Record<string, readonly VistaArea[]> = {
  cashier: ["inicio", "ventas", "caja", "fiados", "historial", "documentos", "negocios"],
  warehouse: ["inicio", "compras", "catalogo", "historial", "documentos", "negocios"],
};

type WorkspaceProps = {
  accountId: string; business: PerfilNegocio; industry: string; view: VistaNegocio; workId: string;
  navigate: (view: VistaArea, replace?: boolean, workId?: string) => void; onSave: (profile: PerfilNegocio) => void;
  practice?: ControlesPractica; practiceEntry?: ReactNode;
  access: AccessSnapshot;
  accountControls: ReactNode;
  onRemoved: (message: string) => void;
};

export function EspacioNegocio({ accountId, business: negocio, industry, view, workId, navigate, onSave, practice, practiceEntry, access, accountControls, onRemoved }: WorkspaceProps) {
  const theme = temaRubro(negocio.industry);
  const staff = negocio.role ?? undefined;
  const permitted = staff ? staffViews[staff] ?? ["inicio", "negocios"] : undefined;
  const more = useRef<HTMLDetailsElement>(null);
  const [document, setDocument] = useState<{ id: string; origin: VistaNegocio; work: string }>();
  const [cotizacion, setQuote] = useState<EntryDocument>();
  const [historyKind, setHistoryKind] = useState("");
  const [tradeArchive, setTradeArchive] = useState<TipoOperacion>();
  const [focus, setFocus] = useState("");
  const [settingsError, setSettingsError] = useState("");
  const documentId = document?.origin === view && document.work === workId ? document.id : undefined;
  const unidades = negocio.industry === "timber" ? unidadesDe(negocio.timberUnits) : undefined;
  const works = navegacionTrabajos[negocio.industry];
  const extra: Navigation | undefined = works ? { id: "trabajos", name: works.title, icon: "calendar" } :
    rubroConEquipos(negocio.industry) ? { id: "series", name: "Series y garantías", icon: "appliance" } :
    negocio.industry === "beverages" ? { id: "envases", name: "Envases", icon: "parcel" } : undefined;
  const delivery = admiteEntregas(negocio.industry);
  const extras: Navigation[] = extra ? [extra] : [];
  if (delivery) extras.push({ id: "entregas", name: "Entregas", icon: "parcel" });
  const menu = permitted ? navigation.filter((elemento) => permitted.includes(elemento.id)) :
    practice ? navigation.filter((elemento) => elemento.id !== "negocios" && elemento.id !== "configuracion") :
      navigation.flatMap((elemento) => elemento.id === "clientes" ? [...extras, elemento] : [elemento]);
  const [online, setOnline] = useState(() => navigator.onLine);
  const guide = GUIAS_RUBROS[negocio.industry as IdentificadorRubro];
  const operational = !documentId && ["ventas", "compras", "catalogo", "caja"].includes(view);

  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (!online || connection?.saveData || connection?.effectiveType?.includes("2g")) return;
    const id = window.setTimeout(() => {
      const allowed = staff ? staffViews[staff] ?? [] : frequentViews;
      for (const siguiente of frequentViews)
        if (allowed.includes(siguiente) && !(access.readOnly && tradeViews.has(siguiente))) prepararPantalla(siguiente);
      if (staff === "warehouse" && !access.readOnly) prepararPantalla("compras");
    }, 350);
    return () => window.clearTimeout(id);
  }, [access.readOnly, online, staff]);

  useEffect(() => {
    if (more.current) more.current.open = false;
  }, [view, negocio.id, documentId, workId, focus]);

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
  function go(siguiente: VistaArea, target = "", work = "") {
    if (permitted && !permitted.includes(siguiente)) return;
    prepararPantalla(siguiente);
    setDocument(undefined);
    setTradeArchive(undefined);
    setFocus(target);
    if (siguiente !== "historial") setHistoryKind("");
    else if (target === "sales") setHistoryKind("sale");
    navigate(siguiente, false, work);
  }
  // Lee otra vez los ajustes del servidor cuando cambia una preferencia que otras pantallas necesitan.
  async function refreshSettings() {
    setSettingsError("");
    try { onSave(await get<PerfilNegocio>(apiNegocios + "/" + negocio.id)); }
    catch { setSettingsError("No se pudo cargar la última configuración. Vuelve a consultarla."); }
  }
  // Guarda el identificador que se quiere consultar al pasar a Documentos para abrir ese comprobante concreto.
  function openDocument(id: string) {
    setDocument({ id, origin: view, work: workId });
    window.scrollTo(0, 0);
  }
  function link(elemento: Navigation) {
    function follow(evento: MouseEvent<HTMLAnchorElement>) {
      if (evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return;
      evento.preventDefault();
      if (more.current) more.current.open = false;
      go(elemento.id);
    }
    const shortcut = Object.entries(shortcuts).find(([, target]) => target === elemento.id)?.[0].at(-1);
    const prepare = () => {
      if (!(access.readOnly && tradeViews.has(elemento.id))) prepararPantalla(elemento.id);
    };
    return <a href={"?vista=" + elemento.id} aria-current={view === elemento.id ? "page" : undefined}
      aria-keyshortcuts={shortcut ? "Alt+Shift+" + shortcut : undefined}
      onPointerEnter={prepare} onFocus={prepare} onClick={follow}>
      <Icono name={elemento.icon} /><span>{elemento.name}</span>
    </a>;
  }
  // Las compras, ventas y cotizaciones pueden compartir pantalla. El tipo de operación determina qué formulario y reglas se aplican.
  function trade(kind: TipoOperacion) {
    return <PantallaOperacion key={kind} kind={kind} units={unidades} industry={negocio.industry} policy={practice ? undefined : negocio.policy} scan={focus === "scan"} proposal={kind === "sale" ? cotizacion : undefined}
      onOpenCatalog={() => go("catalogo")} showHistory={tradeArchive === kind} setShowHistory={(visible) => setTradeArchive(visible ? kind : undefined)}
      dismissProposal={() => setQuote(undefined)} onHistory={() => { setHistoryKind(kind); go("historial"); }}
      onStockBack={kind === "stock-in" ? () => go("catalogo") : undefined} />;
  }
  // Selecciona la pantalla que corresponde a la ruta actual y le pasa las acciones y datos del negocio activo.
  function renderView() {
    if (permitted && !permitted.includes(view))
      return <Tarjeta><Aviso>Tu puesto no tiene acceso a esta pantalla.</Aviso>
        <Boton variant="secondary" onClick={() => go("inicio")}>Volver a Inicio</Boton></Tarjeta>;
    if (documentId) return <PantallaComprobantes key={documentId} id={documentId} back={() => setDocument(undefined)}
      deliveries={delivery && !practice}
      openWork={works ? (id) => go("trabajos", "", id) : undefined}
      openSerial={rubroConEquipos(negocio.industry) ? (serial) => go("series", "serial:" + serial) : undefined}
      convert={(source) => { setQuote(source); go("ventas"); }} />;
    if (access.readOnly && tradeViews.has(view))
      return <Tarjeta><Aviso>Activa un plan para registrar esta operación. Los borradores se conservan.</Aviso>
        <Boton variant="secondary" onClick={() => go("historial")}>Ver historial</Boton></Tarjeta>;
    switch (view) {
      case "inicio": return staff ? <Tarjeta>
        <h1 tabIndex={-1}>{negocio.name}</h1>
        <p>{staff === "cashier" ? "Cajero · Ventas, Caja y cobros de fiados" : "Encargado de Almacén · Compras y existencias"}</p>
        <div className="inline-actions">
          {staff === "cashier" ? <>
            <Boton disabled={access.readOnly} onClick={() => go("ventas")}>Registrar venta</Boton>
            <Boton variant="secondary" onClick={() => go("caja")}>Ver Caja</Boton>
            <Boton variant="secondary" onClick={() => go("fiados")}>Cobrar fiados</Boton>
          </> : <>
            <Boton disabled={access.readOnly} onClick={() => go("compras")}>Registrar compra</Boton>
            <Boton variant="secondary" onClick={() => go("catalogo")}>Consultar existencias</Boton>
          </>}
        </div>
      </Tarjeta> : <ResumenComercial business={negocio} industry={industry} icon={theme.icon} navigate={go}
        readOnly={access.readOnly}
        openSalesHistory={() => { setHistoryKind("sale"); go("historial"); }} />;
      case "ayuda": return <AyudaNegocio industry={negocio.industry} units={unidades ?? "imperial"} navigate={go} readOnly={access.readOnly} />;
      case "catalogo": return <PantallaCatalogo key={focus} units={unidades} industry={negocio.industry} focus={focus}
        onPurchase={!access.readOnly && !practice ? () => go("compras") : undefined}
        lotAlertDays={negocio.policy?.lotAlertDays}
        onStockIn={!access.readOnly && !practice && !staff ? () => go("entradas") : undefined} />;
      case "entradas": return !practice ? trade("stock-in") : <Aviso>Realiza la compra del ejercicio desde Compras.</Aviso>;
      case "clientes": return <PantallaClientes />;
      case "ventas": return works && workId && !staff ? <CobrarTrabajo key={workId} id={workId} industry={negocio.industry} policy={negocio.policy}
        back={() => go("trabajos", "", workId)} /> : trade("sale");
      case "compras": return trade("purchase");
      case "cotizaciones": return trade("quote");
      case "caja": return <PantallaCaja key={focus} allowAdjustments={!practice && !staff} focus={focus} />;
      case "gastos": return <PantallaGastos />;
      case "fiados": return <PantallaFiados allowManual={!practice && !staff && (negocio.policy?.allowNewCredit ?? true)} />;
      case "historial": return <PantallaHistorial key={historyKind} initialKind={historyKind} allowExport={!practice && !staff} />;
      case "documentos": return <PantallaHistorial key="documents" initialKind="" documents allowExport={!practice && !staff} />;
      case "series": return rubroConEquipos(negocio.industry) ? <HistorialSerie key={focus} initial={focus.startsWith("serial:") ? focus.slice(7) : undefined}
        filter={focus === "inspection" ? focus : undefined} /> : <Aviso>Esta vista pertenece al rubro de Electrodomésticos.</Aviso>;
      case "envases": return negocio.industry === "beverages" ? <PantallaEnvases key={focus} initial={focus} /> : <Aviso>Esta vista pertenece al rubro de Bebidas.</Aviso>;
      case "entregas": return delivery && !practice ? <PantallaEntregas key={focus} initial={focus} /> : <Aviso>Esta vista corresponde a rubros con entregas.</Aviso>;
      case "trabajos": return !works ? <Aviso>Esta vista corresponde a negocios con agenda u órdenes.</Aviso> : workId ?
        <DetalleTrabajo id={workId} back={() => go("trabajos")} openInventory={() => go("catalogo")}
          charge={(id) => { setQuote(undefined); go("ventas", "", id); }} /> :
        <ListaTrabajos key={focus} industry={negocio.industry} focus={focus} open={(id) => go("trabajos", "", id)} />;
      case "informes": return <PantallaInformes business={negocio.name} practice={!!practice} />;
      case "configuracion": return practice ? <Aviso>Para cambiar la configuración, pausa la práctica y vuelve al negocio.</Aviso> :
        <ConfigurarNegocio profile={negocio} industry={industry} openPlan={() => go("plan")} onRemoved={onRemoved}
          accountControls={accountControls} navigate={go} settingsError={settingsError} refreshSettings={refreshSettings} />;
      case "plan": return null;
    }
  }

  return <div className="workspace" style={theme.style} onKeyDown={(evento) => {
    const siguiente = shortcuts[evento.code];
    if (!siguiente || practice || evento.defaultPrevented || evento.repeat || !evento.altKey || !evento.shiftKey || evento.ctrlKey || evento.metaKey ||
      !(evento.target instanceof Element) || evento.target.closest("input, select, textarea, [contenteditable], dialog") ||
      (access.readOnly && (siguiente === "ventas" || siguiente === "compras"))) return;
    evento.preventDefault();
    go(siguiente);
  }}>
    <nav className="workspace-nav" aria-label="Navegación del negocio">
      <div className="workspace-nav-business">
        <span className="workspace-business-icon"><Icono name={theme.icon} /></span>
        <div><strong>{negocio.name}</strong><span>{industry}</span></div>
      </div>
      <a className="workspace-skip" href="#business-main">Ir al contenido</a>
      <ul>{menu.flatMap((elemento) => [
        elemento.group && <li key={elemento.group} className="workspace-nav-group">{elemento.group}</li>,
        <li key={elemento.id} className={elemento.mobile ? undefined : "desktop-nav-item"}>{link(elemento)}</li>,
      ])}
        <li className="mobile-nav-more"><details ref={more} onKeyDown={(evento) => {
          if (evento.key === "Escape" && more.current?.open) {
            more.current.open = false;
            more.current.querySelector("summary")?.focus();
          }
        }}>
          <summary><Icono name="grid" />Más</summary>
          <ul>{menu.filter((elemento) => !elemento.mobile).map((elemento) => <li key={elemento.id}>{link(elemento)}</li>)}</ul>
        </details></li>
      </ul>
    </nav>
    <div className="workspace-content" id="business-main" tabIndex={-1}>
      <div className={"workspace-masthead" + (operational ? " workspace-masthead--compact" : "")}>
        {(view !== "inicio" || documentId) && <div className="card-title">
          <span className="workspace-business-icon"><Icono name={theme.icon} /></span>
          <div><strong>{negocio.name}</strong><p>{industry}</p></div>
        </div>}
        <span className="workspace-connection" data-online={online}>{online ? "Red disponible" : "Sin conexión"}</span>
      </div>
      {practice && <Aviso>PRÁCTICA — DATOS FICTICIOS</Aviso>}
      {!practice && (access.readOnly || view === "inicio") && <Tarjeta className="license-strip">
        <div><strong>{access.readOnly ? "Modo de consulta" : "Plan vigente"}</strong>
          <p>{access.readOnly ? "Puedes consultar el historial, descargar tus datos y cerrar una caja abierta." :
            access.until ? "Vence el " + timestamp(access.until) : "Acceso comercial activo."}</p></div>
        {!staff && <Boton variant="secondary" onClick={() => go("plan")}>Plan del negocio</Boton>}
      </Tarjeta>}
      {!documentId && guide && view === "cotizaciones" && <aside className="workspace-industry-banner">
        <Icono name={theme.icon} /><div><strong>{industry}</strong><p>{guide.title}</p></div>
        <Boton variant="plain" onClick={() => go("ayuda")}>Ver guía</Boton>
      </aside>}
      {practiceEntry}
      <ProveedorComercial accountId={accountId} businessId={negocio.id} businessName={negocio.name} practice={!!practice} readOnly={access.readOnly} staffRole={staff}
        onConfirmed={(resultado) => {
          if (resultado.kind === "configure-business") void refreshSettings();
          practice?.refresh();
        }} showDocument={openDocument}>
        <Suspense fallback={<p role="status">Cargando pantalla…</p>}>
          <PantallaArea focusKey={JSON.stringify([view, negocio.id, documentId, workId, focus])}>
            {renderView()}
          </PantallaArea>
        </Suspense>
      </ProveedorComercial>
    </div>
    {practice && <GuiaPractica controls={practice} view={view} navigate={go} />}
  </div>;
}

// Cuando cambia la pantalla, dirige el foco al área de trabajo para que el teclado siga el cambio de vista.
function PantallaArea({ focusKey, children }: { focusKey: string; children: ReactNode }) {
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    (content.current?.querySelector<HTMLElement>("[data-entry-focus]") ?? content.current?.querySelector("h1"))?.focus({ preventScroll: true });
  }, [focusKey]);
  return <div ref={content}>{children}</div>;
}

// Prepara el cobro desde una orden o cita. La venta conserva la referencia al trabajo que la originó.
function CobrarTrabajo({ id, industry, policy, back }: { id: string; industry: string; policy?: OperatingPolicy; back: () => void }) {
  const source = useDatosComerciales<Work>("/work/" + id);
  const serviceId = source.data?.serviceId;
  const service = useDatosComerciales<Product>(serviceId ? "/products/" + serviceId : null);
  if (!source.data || (serviceId && !service.data && !source.data.saleId))
    return <Tarjeta><EstadoCarga {...(!source.data ? source : service)} /><Boton variant="secondary" onClick={back}>Volver al trabajo</Boton></Tarjeta>;
  if (!puedeCobrarTrabajo(source.data)) return <Tarjeta><Aviso>{source.data.saleId ? "Este trabajo ya tiene una venta vinculada." :
    "Marca la cita como atendida o la orden como lista antes de cobrar."}</Aviso>
    <Boton variant="secondary" onClick={back}>Volver al trabajo</Boton></Tarjeta>;
  return <PantallaOperacion kind="sale" industry={industry} policy={policy} dismissProposal={back} onHistory={back} work={source.data}
    workService={service.data} onWorkBack={back} />;
}

// Reúne caja, informe y accesos rápidos para mostrar en Inicio datos confirmados por el servidor.
function ResumenComercial({ business: negocio, industry, icon, navigate, openSalesHistory, readOnly }: {
  business: PerfilNegocio; industry: string; icon: NombreIcono; navigate: (view: VistaArea, focus?: string) => void;
  openSalesHistory: () => void; readOnly: boolean;
}) {
  const cash = useDatosComerciales<CashStatus>("/cash");
  const report = useDatosComerciales<Report>("/report");
  const setup = useDatosComerciales<components["schemas"]["SetupStatus"]>(readOnly ? null : "/setup");
  const session = cash.data?.session;
  const opened = !!session && !session.closedAt;
  const summary = session
    ? { state: opened ? "open" as const : "closed" as const, label: opened ? "Caja abierta" : "Caja cerrada",
      detail: opened ? "Desde " + timestamp(session.openedAt) + " · Efectivo esperado " + bob(session.expectedMinor) : undefined }
    : cash.data ? { state: "closed" as const, label: "Caja cerrada" } : null;
  const operations = operacionesPara(negocio.industry);
  const workflow = navegacionTrabajos[negocio.industry];
  return <InicioNegocio business={negocio} industry={industry} icon={icon} cash={summary} report={report.data}
    readOnly={readOnly} prioritizeOperations={!!operations}
    tasks={<TareasInicio industry={negocio.industry} open={navigate} opened={opened}
      lotDays={negocio.policy?.lotAlertDays} timberUnits={negocio.timberUnits} />}
    createWork={workflow && { label: workflow.create, run: () => navigate("trabajos", "new") }}
    gettingStarted={setup.data && !setup.data.sold ? setup.data : undefined}
    openHelp={() => navigate("ayuda")}
    cashError={cash.error} reportError={report.error} openCash={() => navigate("caja")}
    openSale={() => navigate("ventas", ["convenience", "grocery"].includes(negocio.industry) ? "scan" : "")}
    openPurchase={() => navigate("compras")} openReports={() => navigate("informes")} openInventory={() => navigate("catalogo")}
    industryPanel={readOnly ? undefined : operations ? <OperacionesRubro industry={negocio.industry} open={navigate} /> :
      rubroConVariantes(negocio.industry) ? <Tarjeta className="industry-home-card">
      <h2>Tallas, colores y cambios</h2><Boton variant="secondary" onClick={() => navigate("catalogo")}>Consultar variantes</Boton>
      <Boton variant="secondary" onClick={openSalesHistory}>Buscar venta para un cambio</Boton>
    </Tarjeta> : undefined} />;
}
