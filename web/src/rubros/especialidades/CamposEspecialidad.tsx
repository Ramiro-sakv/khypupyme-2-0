// Añade controles de ferretería, repuestos, calzado, electrónica e impresión a fichas y búsquedas compartidas.

import { useState } from "react";
import type { components } from "../../api/schema";
import { Boton, TablaDatos, CampoSeleccion, CampoTexto } from "../../interfaz/Controles";
import type { Product } from "../../operaciones/modelos";
import { textoEspecialidad } from "./detalles";

type Schema = components["schemas"];
type Fitment = Schema["VehicleFitment"];
export type FormularioEspecialidad = {
  reference: string; measure: string; shelf: string; brand: string; model: string;
  equivalents: string; compatibility: Fitment[]; paperSize: string; color: string;
};
export type FiltroVehiculo = { vehicleBrand: string; vehicleModel: string; year: string };
export const vehiculoSinFiltros: FiltroVehiculo = { vehicleBrand: "", vehicleModel: "", year: "" };

export function especialidadInicial(producto?: Product): FormularioEspecialidad {
  const detail = producto?.specialty?.detail;
  const parts = producto?.specialty?.parts;
  return { reference: detail?.reference ?? "", measure: detail?.measure ?? "", shelf: detail?.shelf ?? "",
    brand: detail?.brand ?? "", model: detail?.model ?? "", equivalents: parts?.equivalents.join("\n") ?? "",
    compatibility: parts?.compatibility ?? [], paperSize: producto?.specialty?.printing?.paperSize ?? "A4",
    color: producto?.specialty?.printing?.color ?? "bw" };
}

// Convierte los datos del editor en el formato de ficha que corresponde a la actividad.
export function comandoEspecialidad(industry: string | undefined, printing: boolean, fields: FormularioEspecialidad) {
  const detail = ["hardware", "electronics", "spareParts"].includes(industry ?? "");
  return {
    detailProduct: detail ? { reference: fields.reference, measure: fields.measure, shelf: fields.shelf, brand: fields.brand, model: fields.model } : undefined,
    partsProduct: industry === "spareParts" ? { equivalents: fields.equivalents.split(/[\n;]+/).map((fila) => fila.trim()).filter(Boolean),
      compatibility: fields.compatibility } : undefined,
    printingProduct: printing ? { paperSize: fields.paperSize, color: fields.color } : undefined,
  };
}

export function CamposEspecialidad({ industry, printing, edits, fields, update }: {
  industry?: string; printing: boolean; edits: boolean; fields: FormularioEspecialidad; update: (value: FormularioEspecialidad) => void;
}) {
  function fitment(index: number, valor: Partial<Fitment>) {
    update({ ...fields, compatibility: fields.compatibility.map((fila, position) => position === index ? { ...fila, ...valor } : fila) });
  }
  return <>
    {["hardware", "electronics", "spareParts"].includes(industry ?? "") && <div className="store-fields">
      <CampoTexto label="Referencia del fabricante" maxLength={80} value={fields.reference} onChange={(evento) => update({ ...fields, reference: evento.target.value })} />
      {industry !== "electronics" && <CampoTexto label="Medida o especificación" maxLength={80} value={fields.measure}
        onChange={(evento) => update({ ...fields, measure: evento.target.value })} />}
      {industry === "hardware" && <CampoTexto label="Estante o ubicación" maxLength={60} value={fields.shelf}
        onChange={(evento) => update({ ...fields, shelf: evento.target.value })} />}
      {industry === "electronics" && <>
        <CampoTexto label="Marca del equipo o accesorio" maxLength={80} value={fields.brand} onChange={(evento) => update({ ...fields, brand: evento.target.value })} />
        <CampoTexto label="Modelo del equipo o accesorio" maxLength={80} value={fields.model} onChange={(evento) => update({ ...fields, model: evento.target.value })} />
      </>}
    </div>}
    {industry === "spareParts" && <>
      <label className="timber-widths"><span>Referencias equivalentes</span>
        <textarea rows={3} value={fields.equivalents} onChange={(evento) => update({ ...fields, equivalents: evento.target.value })}
          placeholder="Una referencia por línea" />
      </label>
      <h3>Compatibilidad declarada por el negocio</h3>
      {fields.compatibility.map((fila, index) => <div className="fitment-row" key={index}>
        <div className="store-fields">
          <CampoTexto label="Marca del vehículo" required maxLength={80} value={fila.brand}
            onChange={(evento) => fitment(index, { brand: evento.target.value })} />
          <CampoTexto label="Modelo del vehículo" required maxLength={80} value={fila.model}
            onChange={(evento) => fitment(index, { model: evento.target.value })} />
          <CampoTexto label="Desde el año" type="number" min={1900} max={2200} required value={fila.fromYear}
            onChange={(evento) => fitment(index, { fromYear: Number(evento.target.value) })} />
          <CampoTexto label="Hasta el año" type="number" min={fila.fromYear} max={2200} required value={fila.toYear}
            onChange={(evento) => fitment(index, { toYear: Number(evento.target.value) })} />
        </div>
        <label className="trade-check"><input type="checkbox" checked={fila.confirmed} onChange={(evento) => fitment(index, { confirmed: evento.target.checked })} />
          Compatibilidad confirmada por el negocio</label>
        <Boton variant="plain" onClick={() => update({ ...fields, compatibility: fields.compatibility.filter((_, position) => position !== index) })}>Quitar compatibilidad</Boton>
      </div>)}
      <Boton variant="secondary" disabled={fields.compatibility.length >= 30} onClick={() => update({ ...fields,
        compatibility: [...fields.compatibility, { brand: "", model: "", fromYear: 2000, toYear: 2026, confirmed: false }] })}>Añadir compatibilidad</Boton>
      {fields.compatibility.length === 0 && <p>Compatibilidad por confirmar.</p>}
    </>}
    {printing && <>
      <CampoSeleccion label="Color de impresión" value={fields.color} disabled={edits} onChange={(evento) => update({ ...fields, color: evento.target.value })}>
        <option value="bw">Blanco y negro</option><option value="color">Color</option>
      </CampoSeleccion>
      <CampoTexto label="Tamaño de papel" required maxLength={40} value={fields.paperSize} disabled={edits}
        onChange={(evento) => update({ ...fields, paperSize: evento.target.value })} />
    </>}
  </>;
}

export function FiltroCompatibilidad({ onChange }: { onChange: (value: FiltroVehiculo) => void }) {
  const [formulario, setForm] = useState(vehiculoSinFiltros);
  return <form className="compatibility-filter" onSubmit={(evento) => { evento.preventDefault(); onChange(formulario); }}>
    <div className="store-fields">
      <CampoTexto label="Filtrar marca de vehículo" maxLength={80} value={formulario.vehicleBrand} onChange={(evento) => setForm({ ...formulario, vehicleBrand: evento.target.value })} />
      <CampoTexto label="Filtrar modelo de vehículo" maxLength={80} value={formulario.vehicleModel} onChange={(evento) => setForm({ ...formulario, vehicleModel: evento.target.value })} />
      <CampoTexto label="Año del vehículo" type="number" min={1900} max={2200} value={formulario.year} onChange={(evento) => setForm({ ...formulario, year: evento.target.value })} />
    </div>
    <div className="inline-actions"><Boton type="submit" variant="secondary">Filtrar compatibilidad</Boton>
      <Boton variant="plain" onClick={() => { setForm(vehiculoSinFiltros); onChange(vehiculoSinFiltros); }}>Quitar filtro</Boton></div>
  </form>;
}

// Convierte el filtro de compatibilidad en parámetros para enviarlo a la API. De esa forma la búsqueda se filtra antes de mostrar una página de resultados.
export function consultaVehiculo(filter: FiltroVehiculo) {
  return Object.fromEntries(Object.entries(filter).map(([key, valor]) => [key, valor.trim()]).filter(([, valor]) => valor !== ""));
}

export function etiquetaBusqueda(industry?: string) {
  switch (industry) {
    case "clothing": case "footwear": return "Buscar por modelo o código";
    case "hardware": return "Buscar por código, medida o referencia";
    case "spareParts": return "Buscar por referencia original o equivalente";
    case "electronics": return "Buscar por marca, modelo o código";
    case "cosmetics": return "Buscar por producto, marca, presentación o tono";
    default: return "Buscar por nombre, especie o código";
  }
}

// Muestra los atributos guardados que ayudan a identificar una ficha o advertir que falta información de compatibilidad.
export function ResumenEspecialidad({ product: producto }: { product: Product }) {
  const parts = producto.specialty?.parts;
  return <>
    <small className="record-secondary">{textoEspecialidad(producto.specialty)}</small>
    {parts && parts.compatibility.length > 0 && <details className="compatibility-details"><summary>Compatibilidad declarada</summary>
      <TablaDatos caption={"Vehículos de " + producto.code} columns={["Marca", "Modelo", "Años", "Estado"]}
        rows={parts.compatibility.map((fila, index) => ({ id: String(index), cells: [fila.brand, fila.model, fila.fromYear + "–" + fila.toYear,
          fila.confirmed ? "Confirmada por el negocio" : "Por confirmar"] }))} />
    </details>}
  </>;
}
