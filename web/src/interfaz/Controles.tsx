// Componentes de interfaz compartidos por los formularios. Tenerlos aquí mantiene consistentes etiquetas, estados y controles.

import { useId } from "react";
import type { ButtonHTMLAttributes, ComponentPropsWithRef, ReactNode, SelectHTMLAttributes } from "react";
import { Icono } from "./Icono";
import type { NombreIcono } from "./Icono";

type FieldDetails = { label: string; hint?: string; error?: string };

// Cada campo reúne la etiqueta, el elemento de captura y los textos de ayuda o error que le corresponden.
function MarcoCampo({ id, label, hint, error, children }: FieldDetails & { id: string; children: ReactNode }) {
  return <div className="ui-field">
    <label htmlFor={id}>{label}</label>
    {children}
    {hint && <small id={id + "-hint"}>{hint}</small>}
    {error && <small id={id + "-error"} className="ui-field-error">{error}</small>}
  </div>;
}

// Reúne los identificadores de ayuda y error. aria-describedby permite que un lector de pantalla anuncie el contexto junto al campo.
function describirComando(id: string, hint?: string, error?: string) {
  return [hint && id + "-hint", error && id + "-error"].filter(Boolean).join(" ") || undefined;
}

export function CampoTexto({ id, label, hint, error, ...props }: ComponentPropsWithRef<"input"> & FieldDetails) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  return <MarcoCampo id={fieldId} label={label} hint={hint} error={error}>
    <input {...props} id={fieldId} aria-invalid={Boolean(error) || undefined} aria-describedby={describirComando(fieldId, hint, error)} />
  </MarcoCampo>;
}

export function CampoSeleccion({ id, label, hint, error, ...props }: SelectHTMLAttributes<HTMLSelectElement> & FieldDetails) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  return <MarcoCampo id={fieldId} label={label} hint={hint} error={error}>
    <select {...props} id={fieldId} aria-invalid={Boolean(error) || undefined} aria-describedby={describirComando(fieldId, hint, error)} />
  </MarcoCampo>;
}

// Usa type button por defecto para que un control auxiliar dentro de un formulario no lo envíe por accidente.
export function Boton({ children, variant = "primary", icon, className, type = "button", ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "plain"; icon?: NombreIcono }) {
  return <button {...props} type={type} className={["ui-button", "ui-button--" + variant, className].filter(Boolean).join(" ")}>
    {icon && <Icono name={icon} />}{children}
  </button>;
}

export function Aviso({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "error" | "success" }) {
  return <p className={"ui-alert ui-alert--" + tone} role={tone === "error" ? "alert" : "status"}>{children}</p>;
}

export function Tarjeta({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={["ui-card", className].filter(Boolean).join(" ")}>{children}</section>;
}

export function EstadoVacio({ icon, title: titulo, children }: { icon: NombreIcono; title: string; children: ReactNode }) {
  return <div className="ui-empty">
    <span className="ui-icon-surface"><Icono name={icon} /></span>
    <strong>{titulo}</strong>
    <p>{children}</p>
  </div>;
}

// Mantiene el título y los encabezados de columna en la estructura de tabla, para poder relacionar cada valor con su columna.
export function TablaDatos({ caption, columns, rows: filas }: {
  caption: string;
  columns: readonly string[];
  rows: readonly { id: string; cells: readonly ReactNode[] }[];
}) {
  return <div className="ui-table-scroll" role="region" aria-label={caption} tabIndex={0}>
    <table className="ui-table">
      <caption>{caption}</caption>
      <thead><tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
      <tbody>{filas.map((fila) => <tr key={fila.id}>{fila.cells.map((cell, index) =>
        index === 0 ? <th key={columns[index]} scope="row">{cell}</th> : <td key={columns[index]}>{cell}</td>
      )}</tr>)}</tbody>
    </table>
  </div>;
}
