// Presenta el informe con curvas o barras y cifras por periodo, de modo que se pueda ver el efecto de ventas, gastos y compras en fechas concretas.

import { useState } from "react";
import { Icono } from "../interfaz/Icono";
import { Aviso, Boton, Tarjeta, TablaDatos, EstadoVacio } from "../interfaz/Controles";
import { bob, etiquetaFecha, resultadoInforme } from "../operaciones/modelos";
import type { Report } from "../operaciones/modelos";

type Day = Report["days"][number];
type Group = { date: string; until: string; amount: number[] };
type ChartMode = "curve" | "bars";
const metrics = [
  { label: "Ventas netas", key: "salesMinor", color: "sales" },
  { label: "Gastos operativos", key: "expensesMinor", color: "expenses" },
  { label: "Compras de mercadería", key: "purchasesMinor", color: "purchases" },
  { label: "Costo de lo vendido", key: "costMinor" },
  { label: "Pérdidas de inventario", key: "lossesMinor" },
  { label: "Resultado estimado", key: "resultMinor" },
] as const;
const graphSeries = [
  { ...metrics[0], index: 0 },
  { ...metrics[1], index: 1 },
  { ...metrics[2], index: 2 },
] as const;
type Series = typeof graphSeries[number];

const shortDate = new Intl.DateTimeFormat("es-BO", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
const compact = new Intl.NumberFormat("es-BO", { notation: "compact", maximumFractionDigits: 2 });

const valores = (day: Day) => metrics.map(({ key }) => key === "resultMinor" ? resultadoInforme(day) : day[key]);

// Agrupa los días que devuelve la API en intervalos de visualización. Así se pueden comparar semanas o meses usando las mismas cifras de origen.
function agruparDias(days: Day[], period: "day" | "week" | "month") {
  const buckets = new Map<string, Group>();
  for (const day of days) {
    const fecha = new Date(day.date + "T00:00:00Z");
    if (period === "week") fecha.setUTCDate(fecha.getUTCDate() - (fecha.getUTCDay() + 6) % 7);
    const key = fecha.toISOString().slice(0, period === "month" ? 7 : 10);
    const prior = buckets.get(key);
    const amounts = valores(day);
    if (prior) {
      prior.amount = prior.amount.map((importe, index) => importe + amounts[index]);
      prior.until = day.date;
    } else buckets.set(key, { date: day.date, until: day.date, amount: amounts });
  }
  return [...buckets.values()];
}

// Redondea los límites a intervalos uniformes. El cero queda en una marca, separado de los extremos.
function calcularEscala(amounts: number[]) {
  const lowest = Math.min(0, ...amounts);
  const highest = Math.max(0, ...amounts);
  const ideal = Math.max(1, (highest - lowest) / 4);
  const power = 10 ** Math.floor(Math.log10(ideal));
  const step = Math.ceil(([1, 2, 2.5, 5, 10].find((size) => size * power >= ideal) ?? 10) * power);
  const min = Math.floor(lowest / step) * step;
  const max = Math.ceil(highest / step) * step;
  const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, index) => min + index * step);
  return { ticks, percent: (importe: number) => (importe - min) / (max - min || 1) * 100 };
}

// Las curvas llegan a los importes reales sin sobrepasar los puntos adyacentes.
function trazadoCurva(groups: Group[], index: number, percent: (amount: number) => number) {
  return groups.map((fila, position) => {
    const x = position + .5;
    const y = 100 - percent(fila.amount[index]);
    if (position === 0) return "M " + x + " " + y;
    const previousY = 100 - percent(groups[position - 1].amount[index]);
    return "C " + position + " " + previousY + ", " + position + " " + y + ", " + x + " " + y;
  }).join(" ");
}

export function GraficoInforme({ days = [], title: titulo = "Ventas y gastos", error, loading, action }: {
  days?: Day[]; title?: string; error?: string; loading?: boolean; action?: () => void;
}) {
  const [modo, setMode] = useState<ChartMode>("curve");
  const [visibility, setVisibility] = useState({ sales: true, expenses: true, purchases: false });
  const [seleccionado, setSelected] = useState("");
  const period = days.length <= 31 ? "day" : days.length <= 180 ? "week" : "month";
  const groups = agruparDias(days, period);
  const series = graphSeries.filter(({ color }) => visibility[color]);
  const active = (group: Group) => series.some(({ index }) => group.amount[index] !== 0);
  const selectedGroup = groups.find((fila) => fila.date === seleccionado) ?? groups.findLast(active);
  const periodLabel = period === "day" ? "diaria" : period === "week" ? "semanal" : "mensual";
  const label = (fila: Group) => fila.date === fila.until ? etiquetaFecha(fila.date) : etiquetaFecha(fila.date) + " – " + etiquetaFecha(fila.until);
  return <Tarjeta className="report-chart">
    <div className="page-heading">
      <div className="card-title"><span className="ui-icon-surface"><Icono name="chart" /></span>
        <div><h2>{titulo}</h2><p>Importes en BOB · Agrupación {periodLabel}</p></div>
      </div>
      {action && <Boton variant="plain" icon="arrow" onClick={action}>Ver informes</Boton>}
    </div>
    {error ? <Aviso tone="error">{error}</Aviso> : loading ? <p role="status">Consultando movimientos…</p> : <>
      <div className="report-chart-options">
        <div className="chart-mode" role="group" aria-label="Tipo de gráfica">
          <Boton variant="secondary" aria-pressed={modo === "curve"} onClick={() => setMode("curve")}>Líneas curvas</Boton>
          <Boton variant="secondary" aria-pressed={modo === "bars"} onClick={() => setMode("bars")}>Barras</Boton>
        </div>
        <fieldset className="chart-key">
          <legend>Series visibles</legend>
          {graphSeries.map(({ key, color, label }) => <label key={key} data-series={color}>
            <input type="checkbox" aria-label={"Mostrar " + label.toLowerCase()} checked={visibility[color]}
              onChange={(evento) => {
                const checked = evento.target.checked;
                setVisibility((prior) => ({ ...prior, [color]: checked }));
              }} />
            <span>{label}</span>
          </label>)}
        </fieldset>
      </div>
      {groups.some(active) ? <>
        <TrazarInforme mode={modo} groups={groups} series={series} selected={selectedGroup} label={label} onSelect={setSelected} />
        {selectedGroup && <section className="report-selection" aria-label="Importes seleccionados">
          <h3>{label(selectedGroup)}</h3>
          <dl>{metrics.map((elemento, index) => <div key={elemento.key}><dt>{elemento.label}</dt><dd>{bob(selectedGroup.amount[index])}</dd></div>)}</dl>
        </section>}
      </> : <EstadoVacio icon="chart" title={series.length ? "Sin movimientos en las series seleccionadas" : "Selecciona una serie"}>
        {series.length ? "Los importes aparecen al confirmar operaciones del periodo." : "Elige ventas, gastos o compras para ver sus importes."}
      </EstadoVacio>}
      {days.length > 0 && <details className="chart-details">
        <summary>Ver cifras completas por día</summary>
        <TablaDatos caption="Cifras diarias en bolivianos" columns={["Fecha", ...metrics.map((elemento) => elemento.label)]}
          rows={days.map((day) => ({ id: day.date, cells: [etiquetaFecha(day.date), ...valores(day).map(bob)] }))} />
      </details>}
    </>}
  </Tarjeta>;
}

function TrazarInforme({ mode: modo, groups, series, selected: seleccionado, label, onSelect }: {
  mode: ChartMode; groups: Group[]; series: Series[]; selected?: Group; label: (row: Group) => string; onSelect: (date: string) => void;
}) {
  const { ticks, percent } = calcularEscala(groups.flatMap((fila) => series.map(({ index }) => fila.amount[index])));
  const origin = percent(0);
  return <div className="report-plot" data-short-period={groups.length <= 7 || undefined}
    aria-label={modo === "curve" ? "Gráfica de líneas curvas" : "Gráfica de barras"} role="group">
    <div className="report-axis" aria-hidden="true">
      {ticks.map((tick) => <span key={tick} style={{ bottom: percent(tick) + "%" }}>{compact.format(tick / 100)}</span>)}
    </div>
    <div className="report-plot-scroll">
      <div className="report-columns">
        <div className="report-grid" aria-hidden="true">
          {ticks.map((tick) => <span key={tick} data-zero={tick === 0 || undefined} style={{ bottom: percent(tick) + "%" }} />)}
        </div>
        {modo === "curve" && <svg className="report-curves" viewBox={"0 0 " + groups.length + " 100"} preserveAspectRatio="none"
          aria-hidden="true" focusable="false">
          {series.map(({ key, color, index }) => <path key={key} data-series={color} d={trazadoCurva(groups, index, percent)}
            vectorEffect="non-scaling-stroke" />)}
        </svg>}
        {groups.map((fila) => <button type="button" className="report-bar-group" key={fila.date}
          aria-label={label(fila)} aria-pressed={seleccionado === fila} onClick={() => onSelect(fila.date)} onFocus={() => onSelect(fila.date)}>
          <span className="report-bar-area" aria-hidden="true">
            {series.map(({ key, index, color }) => {
              const position = percent(fila.amount[index]);
              if (modo === "curve") return <span key={key} data-series={color} className="report-point"
                style={{ bottom: position + "%" }} />;
              return <span className="report-bar-track" key={key}><span data-series={color} className="report-bar"
                style={{ height: Math.abs(position - origin) + "%", bottom: Math.min(position, origin) + "%" }} /></span>;
            })}
          </span>
          <span className="report-bar-date">{shortDate.format(new Date(fila.date + "T00:00:00Z"))}</span>
        </button>)}
      </div>
    </div>
  </div>;
}
