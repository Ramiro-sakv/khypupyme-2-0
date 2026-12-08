// Registra apartados, liberaciones y bajas de una partida. El motivo permite seguir por qué cambió su estado o su disponibilidad.

import { useState } from "react";
import type { Product } from "../../operaciones/modelos";
import { useComercio } from "../../operaciones/ContextoComercial";
import { FormularioOperacion, useFormularioComercial } from "../../operaciones/ControlesComerciales";
import { CampoSeleccion, CampoTexto } from "../../interfaz/Controles";
import { desdeUnidadBase, etiquetaCantidad, etiquetasUnidades } from "./medidas";
import type { Lot } from "./medidas";

export function CorregirLote({ product: producto, lot, close }: { product: Product; lot: Lot; close: () => void }) {
  const [kind, setKind] = useState(lot.held ? "release-lot" : lot.sellable ? "hold-lot" : "discard-lot");
  const [nota, setNote] = useState("");
  const { showDocument } = useComercio();
  const formulario = useFormularioComercial();
  const unidad = producto.retail!.unit;
  return <FormularioOperacion title={"Gestionar lote " + lot.lot} onClose={close} error={formulario.error} blocked={formulario.blocked}
    action="Confirmar cambio de lote" onSubmit={(evento) => {
      evento.preventDefault();
      void formulario.submit(() => ({ kind, entityId: producto.id, code: lot.lot, note: nota }), (resultado) => showDocument(resultado.entityId));
    }}>
    <p>{producto.name} · {etiquetaCantidad(desdeUnidadBase(lot.quantity, unidad))} {etiquetasUnidades[unidad]}</p>
    <CampoSeleccion label="Acción sobre el lote" value={kind} onChange={(evento) => setKind(evento.target.value)}>
      {lot.sellable && <option value="hold-lot">Apartar de la venta</option>}
      {lot.held && <option value="release-lot">Liberar para la venta</option>}
      <option value="discard-lot">Dar de baja todas las existencias del lote</option>
    </CampoSeleccion>
    <CampoTexto label="Motivo de la corrección" required maxLength={240} value={nota} onChange={(evento) => setNote(evento.target.value)} />
  </FormularioOperacion>;
}
