// Presenta accesos frecuentes del rubro, como abrir el lector o registrar mercadería.
import { Boton } from "../../interfaz/Controles";
import { Icono } from "../../interfaz/Icono";
import type { VistaArea } from "../../negocios/EspacioNegocio";
import { operacionesPara } from "./recorridos";

export function OperacionesRubro({ industry, open }: { industry: string; open: (view: VistaArea, focus?: string) => void }) {
  const operations = operacionesPara(industry);
  if (!operations) return null;
  return <section className="industry-operations" aria-label={operations.title}>
    <header className="industry-operations-heading"><h2>{operations.title}</h2>
      <Boton variant="plain" icon="help" onClick={() => open("ayuda")}>Guía del rubro</Boton></header>
    <div className="industry-action-grid">
      {operations.actions.map(([view, label, detail, icon, focus]) => <button key={label} type="button"
        className="industry-action" onClick={() => open(view, focus)}>
        <span className="ui-icon-surface"><Icono name={icon} /></span>
        <span><strong>{label}</strong><small>{detail}</small></span><Icono name="arrow" />
      </button>)}
    </div>
  </section>;
}
