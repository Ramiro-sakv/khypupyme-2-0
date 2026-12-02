// Presenta el informe con curvas o barras y cifras por periodo, de modo que se pueda ver el efecto de ventas, gastos y compras en fechas concretas.

import { useState } from "react";
import { Icon } from "../ui/Icon";
import { Alert, Button, Card, DataTable, EmptyState } from "../ui/Primitives";
import { bob, dateLabel, reportResult } from "./models";
import type { Report } from "./models";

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

const values = (day: Day) => metrics.map(({ key }) => key === "resultMinor" ? reportResult(day) : day[key]);

// Agrupa los días que devuelve la API en intervalos de visualización. Así se pueden comparar semanas o meses usando las mismas cifras de origen.
function groupDays(days: Day[], period: "day" | "week" | "month") {
  const buckets = new Map<string, Group>();
  for (const day of days) {
    const date = new Date(day.date + "T00:00:00Z");
    if (period === "week") date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
    const key = date.toISOString().slice(0, period === "month" ? 7 : 10);
    const prior = buckets.get(key);
    const amounts = values(day);
    if (prior) {
      prior.amount = prior.amount.map((amount, index) => amount + amounts[index]);
      prior.until = day.date;
    } else buckets.set(key, { date: day.date, until: day.date, amount: amounts });
  }
  return [...buckets.values()];
}

// Redondea los límites a intervalos uniformes. El cero queda en una marca, separado de los extremos.
function scaleFor(amounts: number[]) {
  const lowest = Math.min(0, ...amounts);
  const highest = Math.max(0, ...amounts);
  const ideal = Math.max(1, (highest - lowest) / 4);
  const power = 10 ** Math.floor(Math.log10(ideal));
  const step = Math.ceil(([1, 2, 2.5, 5, 10].find((size) => size * power >= ideal) ?? 10) * power);
  const min = Math.floor(lowest / step) * step;
  const max = Math.ceil(highest / step) * step;
  const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, index) => min + index * step);
  return { ticks, percent: (amount: number) => (amount - min) / (max - min || 1) * 100 };
}

// Las curvas llegan a los importes reales sin sobrepasar los puntos adyacentes.
function curvePath(groups: Group[], index: number, percent: (amount: number) => number) {
  return groups.map((row, position) => {
    const x = position + .5;
    const y = 100 - percent(row.amount[index]);
    if (position === 0) return "M " + x + " " + y;
    const previousY = 100 - percent(groups[position - 1].amount[index]);
    return "C " + position + " " + previousY + ", " + position + " " + y + ", " + x + " " + y;
  }).join(" ");
}

export function ReportChart({ days = [], title = "Ventas y gastos", error, loading, action }: {
  days?: Day[]; title?: string; error?: string; loading?: boolean; action?: () => void;
}) {
  const [mode, setMode] = useState<ChartMode>("curve");
  const [visibility, setVisibility] = useState({ sales: true, expenses: true, purchases: false });
  const [selected, setSelected] = useState("");
  const period = days.length <= 31 ? "day" : days.length <= 180 ? "week" : "month";
  const groups = groupDays(days, period);
  const series = graphSeries.filter(({ color }) => visibility[color]);
  const active = (group: Group) => series.some(({ index }) => group.amount[index] !== 0);
  const selectedGroup = groups.find((row) => row.date === selected) ?? groups.findLast(active);
  const periodLabel = period === "day" ? "diaria" : period === "week" ? "semanal" : "mensual";
  const label = (row: Group) => row.date === row.until ? dateLabel(row.date) : dateLabel(row.date) + " – " + dateLabel(row.until);
  return <Card className="report-chart">
    <div className="page-heading">
      <div className="card-title"><span className="ui-icon-surface"><Icon name="chart" /></span>
        <div><h2>{title}</h2><p>Importes en BOB · Agrupación {periodLabel}</p></div>
      </div>
      {action && <Button variant="plain" icon="arrow" onClick={action}>Ver informes</Button>}
    </div>
    {error ? <Alert tone="error">{error}</Alert> : loading ? <p role="status">Consultando movimientos…</p> : <>
      <div className="report-chart-options">
        <div className="chart-mode" role="group" aria-label="Tipo de gráfica">
          <Button variant="secondary" aria-pressed={mode === "curve"} onClick={() => setMode("curve")}>Líneas curvas</Button>
          <Button variant="secondary" aria-pressed={mode === "bars"} onClick={() => setMode("bars")}>Barras</Button>
        </div>
        <fieldset className="chart-key">
          <legend>Series visibles</legend>
          {graphSeries.map(({ key, color, label }) => <label key={key} data-series={color}>
            <input type="checkbox" aria-label={"Mostrar " + label.toLowerCase()} checked={visibility[color]}
              onChange={(event) => {
                const checked = event.target.checked;
                setVisibility((prior) => ({ ...prior, [color]: checked }));
              }} />
            <span>{label}</span>
          </label>)}
        </fieldset>
      </div>
      {groups.some(active) ? <>
        <ReportPlot mode={mode} groups={groups} series={series} selected={selectedGroup} label={label} onSelect={setSelected} />
        {selectedGroup && <section className="report-selection" aria-label="Importes seleccionados">
          <h3>{label(selectedGroup)}</h3>
          <dl>{metrics.map((item, index) => <div key={item.key}><dt>{item.label}</dt><dd>{bob(selectedGroup.amount[index])}</dd></div>)}</dl>
        </section>}
      </> : <EmptyState icon="chart" title={series.length ? "Sin movimientos en las series seleccionadas" : "Selecciona una serie"}>
        {series.length ? "Los importes aparecen al confirmar operaciones del periodo." : "Elige ventas, gastos o compras para ver sus importes."}
      </EmptyState>}
      {days.length > 0 && <details className="chart-details">
        <summary>Ver cifras completas por día</summary>
        <DataTable caption="Cifras diarias en bolivianos" columns={["Fecha", ...metrics.map((item) => item.label)]}
          rows={days.map((day) => ({ id: day.date, cells: [dateLabel(day.date), ...values(day).map(bob)] }))} />
      </details>}
    </>}
  </Card>;
}

function ReportPlot({ mode, groups, series, selected, label, onSelect }: {
  mode: ChartMode; groups: Group[]; series: Series[]; selected?: Group; label: (row: Group) => string; onSelect: (date: string) => void;
}) {
  const { ticks, percent } = scaleFor(groups.flatMap((row) => series.map(({ index }) => row.amount[index])));
  const origin = percent(0);
  return <div className="report-plot" data-short-period={groups.length <= 7 || undefined}
    aria-label={mode === "curve" ? "Gráfica de líneas curvas" : "Gráfica de barras"} role="group">
    <div className="report-axis" aria-hidden="true">
      {ticks.map((tick) => <span key={tick} style={{ bottom: percent(tick) + "%" }}>{compact.format(tick / 100)}</span>)}
    </div>
    <div className="report-plot-scroll">
      <div className="report-columns">
        <div className="report-grid" aria-hidden="true">
          {ticks.map((tick) => <span key={tick} data-zero={tick === 0 || undefined} style={{ bottom: percent(tick) + "%" }} />)}
        </div>
        {mode === "curve" && <svg className="report-curves" viewBox={"0 0 " + groups.length + " 100"} preserveAspectRatio="none"
          aria-hidden="true" focusable="false">
          {series.map(({ key, color, index }) => <path key={key} data-series={color} d={curvePath(groups, index, percent)}
            vectorEffect="non-scaling-stroke" />)}
        </svg>}
        {groups.map((row) => <button type="button" className="report-bar-group" key={row.date}
          aria-label={label(row)} aria-pressed={selected === row} onClick={() => onSelect(row.date)} onFocus={() => onSelect(row.date)}>
          <span className="report-bar-area" aria-hidden="true">
            {series.map(({ key, index, color }) => {
              const position = percent(row.amount[index]);
              if (mode === "curve") return <span key={key} data-series={color} className="report-point"
                style={{ bottom: position + "%" }} />;
              return <span className="report-bar-track" key={key}><span data-series={color} className="report-bar"
                style={{ height: Math.abs(position - origin) + "%", bottom: Math.min(position, origin) + "%" }} /></span>;
            })}
          </span>
          <span className="report-bar-date">{shortDate.format(new Date(row.date + "T00:00:00Z"))}</span>
        </button>)}
      </div>
    </div>
  </div>;
}
