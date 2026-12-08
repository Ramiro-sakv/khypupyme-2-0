// Compone el Inicio del negocio con estado de Caja, accesos rápidos e importes recientes. Recibe los resultados del espacio de trabajo para mostrar lo registrado.

import type { ReactNode } from "react";
import { Icono } from "../interfaz/Icono";
import type { NombreIcono } from "../interfaz/Icono";
import { Aviso, Boton } from "../interfaz/Controles";
import { GraficoInforme } from "../informes/GraficoInforme";
import { bob, resultadoInforme } from "../operaciones/modelos";
import type { Report } from "../operaciones/modelos";
import type { PerfilNegocio } from "./modelos";
import { fotoRubro } from "../rubros/perfiles/fotos";

type CashSummary = { state: "open" | "closed"; label: string; detail?: string };
const today = new Intl.DateTimeFormat("es-BO", { day: "numeric", month: "short", year: "numeric", timeZone: "America/La_Paz" });
const saleLabels: Record<string, string> = {
  timber: "Vender madera", convenience: "Venta rápida con lector", grocery: "Venta rápida", beverages: "Vender cajas y unidades",
  appliances: "Vender equipos", electronics: "Vender accesorios y equipos", clothing: "Vender por modelo", footwear: "Vender por talla",
  stationery: "Vender artículos e impresión", beauty: "Atender sin cita", crafts: "Vender piezas listas",
};
const purchaseLabels: Record<string, string> = {
  appliances: "Recibir equipos por serie", electronics: "Recibir equipos por serie", hardware: "Recibir piezas y rollos",
};

export function InicioNegocio({ business: negocio, industry, icon, cash, report, cashError, reportError, openCash, openSale,
  tasks, openPurchase, openInventory, openReports, industryPanel, readOnly, gettingStarted, openHelp, prioritizeOperations, createWork }: {
  business: PerfilNegocio; industry: string; icon: NombreIcono;
  cash: CashSummary | null; report?: Report; cashError?: string; reportError?: string;
  openCash: () => void; openSale: () => void; openPurchase: () => void; openInventory: () => void; openReports: () => void;
  industryPanel?: ReactNode; tasks: ReactNode; readOnly: boolean; prioritizeOperations?: boolean;
  createWork?: { label: string; run: () => void };
  gettingStarted?: { cashStarted: boolean; catalogReady: boolean }; openHelp: () => void;
}) {
  const totals = report?.totals;
  const photo = fotoRubro(negocio.industry);
  return <div className="business-home">
    <header className={photo ? "business-hero business-hero--photo" : "business-hero"}>
      <div className="hero-detail">
        <div className="hero-identity">
          <span className="hero-symbol"><Icono name={icon} /></span>
          <div>
            <p>{today.format(new Date())} · {industry}</p>
            <h1 tabIndex={-1}>{negocio.name}</h1>
            {negocio.city && <p>{negocio.city}</p>}
          </div>
        </div>
        <div className="hero-actions">
          {!readOnly && createWork && <Boton icon="calendar" onClick={createWork.run}>{createWork.label}</Boton>}
          {!readOnly && <Boton variant={createWork ? "secondary" : "primary"} icon="cart" onClick={openSale}>{saleLabels[negocio.industry] ?? "Vender"}</Boton>}
          {negocio.industry === "timber" && <Boton variant="secondary" icon="wood" onClick={openInventory}>Consultar medidas</Boton>}
          {!readOnly && !createWork && <Boton variant="secondary" icon="parcel" onClick={openPurchase}>
            {purchaseLabels[negocio.industry] ?? "Registrar compra"}
          </Boton>}
        </div>
      </div>
      <section className="hero-cash" aria-label="Caja">
        <div className="hero-cash-state">
          <strong className="status-chip" data-state={cash?.state ?? "unknown"}>{cash?.label ?? "Caja"}</strong>
          {cashError ? <Aviso tone="error">{cashError}</Aviso> : <p>
            {cash?.detail ?? (cash ? "Prepara tu fondo si usarás efectivo." : "Consultando la caja…")}
          </p>}
        </div>
        <Boton variant="secondary" icon="cash" onClick={openCash} disabled={!cash && !readOnly}>
          {cash?.state === "closed" && !readOnly ? "Abrir caja" : "Ver caja"}
        </Boton>
      </section>
      {photo && <div className="hero-photo" aria-hidden="true"><img src={photo} alt="" decoding="async" /></div>}
    </header>
    {tasks}
    {prioritizeOperations && industryPanel}
    {totals && <dl className="home-totals">
      {([["Ventas netas", totals.salesMinor], ["Compras de mercadería", totals.purchasesMinor], ["Gastos operativos", totals.expensesMinor],
        ["Resultado estimado", resultadoInforme(totals)]] as const).map(([label, importe]) =>
        <div key={label}><dt>{label}</dt><dd>{bob(importe)}</dd></div>)}
    </dl>}
    {!prioritizeOperations && industryPanel}
    {gettingStarted && <aside className="workspace-industry-banner">
      <Icono name="help" /><div><strong>Primeros pasos</strong><p>{gettingStarted.catalogReady
        ? "El catálogo está listo para tu primera venta."
        : gettingStarted.cashStarted ? "Añade tus productos o servicios al inventario."
          : "Prepara la caja si usarás efectivo y añade productos o servicios."}</p></div>
      <Boton variant="plain" onClick={openHelp}>Abrir ayuda</Boton>
    </aside>}
    <GraficoInforme days={report?.days} title="Últimos siete días" loading={!report && !reportError} error={reportError} action={openReports} />
  </div>;
}
