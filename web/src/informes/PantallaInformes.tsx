// Consulta un periodo y presenta las cifras comerciales devueltas por la API. La exportación usa los datos del informe que se está viendo.

import { useState } from "react";
import { GraficoInforme } from "./GraficoInforme";
import { Aviso, Boton, Tarjeta, CampoTexto } from "../interfaz/Controles";
import { useDatosComerciales } from "../operaciones/ContextoComercial";
import { CabeceraComercial, EstadoCarga } from "../operaciones/ControlesComerciales";
import { bob, etiquetaFecha, resultadoInforme } from "../operaciones/modelos";
import type { Report } from "../operaciones/modelos";

export function PantallaInformes({ business: negocio, practice }: { business: string; practice: boolean }) {
  const [saving, setSaving] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [errorPeriodo, setErrorPeriodo] = useState("");
  const [period, setPeriod] = useState("");
  const data = useDatosComerciales<Report>("/report?" + period);
  const report = data.data;
  return <div className="commerce-stack">
    <CabeceraComercial title="Informes">{report && <Boton variant="secondary" icon="document" disabled={saving} onClick={async () => {
      setSaving(true);
      setPdfError("");
      try { await (await import("../comprobantes/pdf")).descargarInforme(report, negocio, practice); }
      catch { setPdfError("No se pudo guardar el PDF del informe. Vuelve a intentar."); }
      finally { setSaving(false); }
    }}>{saving ? "Preparando PDF…" : "Guardar informe PDF"}</Boton>}</CabeceraComercial>
    {pdfError && <Aviso tone="error">{pdfError}</Aviso>}
    <Tarjeta>
      <form className="inline-actions report-range" onSubmit={(evento) => {
        evento.preventDefault();
        if (from && to) {
          const dias = (Date.parse(to) - Date.parse(from)) / 86_400_000;
          if (dias < 0 || dias >= 366) {
            setErrorPeriodo(dias < 0
              ? "La fecha inicial debe ser igual o anterior a la fecha final."
              : "Elige hasta 366 días, contando ambas fechas.");
            return;
          }
        }
        setErrorPeriodo("");
        const parameters = new URLSearchParams();
        if (from) parameters.set("from", from);
        if (to) parameters.set("to", to);
        setPeriod(parameters.toString());
        data.reload();
      }}>
        <CampoTexto label="Desde" type="date" value={from} onChange={(evento) => { setFrom(evento.target.value); setErrorPeriodo(""); }} />
        <CampoTexto label="Hasta" type="date" value={to} onChange={(evento) => { setTo(evento.target.value); setErrorPeriodo(""); }} />
        <Boton type="submit">Consultar periodo</Boton>
      </form>
      {errorPeriodo && <Aviso tone="error">{errorPeriodo}</Aviso>}
      {report && <p>{etiquetaFecha(report.from)} al {etiquetaFecha(report.to)} · Hora de Bolivia</p>}
    </Tarjeta>
    {!report ? <EstadoCarga {...data} /> : <>
      <div className="report-totals">
        {([
          ["Ventas netas", report.totals.salesMinor], ["Costo de lo vendido", report.totals.costMinor],
          ["Gastos operativos", report.totals.expensesMinor], ["Pérdidas de inventario", report.totals.lossesMinor],
          ["Resultado estimado", resultadoInforme(report.totals)], ["Compras de mercadería", report.totals.purchasesMinor],
          ["Inventario a costo actual", report.stockValueMinor], ["Fiados pendientes actuales", report.receivablesMinor],
        ] as const).map(([titulo, importe]) => <Tarjeta key={titulo}><h2>{titulo}</h2><p className="trade-total">{bob(importe)}</p></Tarjeta>)}
      </div>
      <p>Una compra añade mercadería al inventario y reduce Caja cuando se paga en efectivo. El resultado descuenta el costo de lo vendido, los gastos operativos y las pérdidas.</p>
      <GraficoInforme days={report.days} />
    </>}
  </div>;
}
