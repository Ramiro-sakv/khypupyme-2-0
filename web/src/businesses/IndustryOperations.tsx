// Presenta accesos frecuentes del rubro, como abrir el lector o registrar mercadería.
import { Button } from "../ui/Primitives";
import { Icon } from "../ui/Icon";
import type { BusinessView } from "./BusinessWorkspace";
import { operationsFor } from "./industryWorkflows";

export function IndustryOperations({ industry, open }: { industry: string; open: (view: BusinessView, focus?: string) => void }) {
  const operations = operationsFor(industry);
  if (!operations) return null;
  return <section className="industry-operations" aria-label={operations.title}>
    <header className="industry-operations-heading"><h2>{operations.title}</h2>
      <Button variant="plain" icon="help" onClick={() => open("ayuda")}>Guía del rubro</Button></header>
    <div className="industry-action-grid">
      {operations.actions.map(([view, label, detail, icon, focus]) => <button key={label} type="button"
        className="industry-action" onClick={() => open(view, focus)}>
        <span className="ui-icon-surface"><Icon name={icon} /></span>
        <span><strong>{label}</strong><small>{detail}</small></span><Icon name="arrow" />
      </button>)}
    </div>
  </section>;
}
