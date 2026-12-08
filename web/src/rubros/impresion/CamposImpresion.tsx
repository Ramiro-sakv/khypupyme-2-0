// Captura la cantidad de copias y las caras impresas de un trabajo de librería.

import type { components } from "../../api/schema";
import { CampoSeleccion, CampoTexto } from "../../interfaz/Controles";

export type BorradorImpresion = { copies: string; facesPerCopy: string; duplex: boolean };

// Calcula cuántas caras se cobran. Por ejemplo, diez copias de dos caras representan veinte caras impresas.
export function previsualizarImpresion(borrador?: BorradorImpresion) {
  if (!borrador || !/^\d{1,7}$/.test(borrador.copies) || !/^\d{1,7}$/.test(borrador.facesPerCopy)) return null;
  const copies = Number(borrador.copies);
  const facesPerCopy = Number(borrador.facesPerCopy);
  const faces = copies * facesPerCopy;
  if (copies <= 0 || facesPerCopy <= 0 || faces > 1_000_000) return null;
  const job: components["schemas"]["PrintingInput"] = { copies, facesPerCopy, duplex: borrador.duplex };
  return { job, faces, sheets: copies * (borrador.duplex ? Math.ceil(facesPerCopy / 2) : facesPerCopy) };
}

export function CamposImpresion({ value: valor, update, disabled }: { value: BorradorImpresion; update: (value: BorradorImpresion) => void; disabled: boolean }) {
  const computed = previsualizarImpresion(valor);
  return <>
    <div className="store-fields">
      <CampoTexto label="Número de copias" inputMode="numeric" value={valor.copies} disabled={disabled}
        onChange={(evento) => update({ ...valor, copies: evento.target.value })} />
      <CampoTexto label="Caras por copia" hint="Número de páginas que se imprimen en cada copia." inputMode="numeric"
        value={valor.facesPerCopy} disabled={disabled} onChange={(evento) => update({ ...valor, facesPerCopy: evento.target.value })} />
      <CampoSeleccion label="Modo de impresión" value={valor.duplex ? "duplex" : "single"} disabled={disabled}
        onChange={(evento) => update({ ...valor, duplex: evento.target.value === "duplex" })}>
        <option value="single">Una cara</option><option value="duplex">Doble cara</option>
      </CampoSeleccion>
    </div>
    <p>{computed ? computed.faces + " caras impresas · " + computed.sheets + " hojas" : "Completa las copias y las caras por copia."}</p>
  </>;
}
