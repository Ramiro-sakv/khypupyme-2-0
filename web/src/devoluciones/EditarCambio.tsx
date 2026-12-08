// Inicia un cambio de talla o color desde la venta original. Reúne devolución y reemplazo para revisar su diferencia de dinero.

import { useRef, useState } from "react";
import { Aviso, Boton, Tarjeta, CampoSeleccion, CampoTexto } from "../interfaz/Controles";
import { PanelRevision } from "../interfaz/PanelRevision";
import { useComercio } from "../operaciones/ContextoComercial";
import { CampoPago, useFormularioComercial } from "../operaciones/ControlesComerciales";
import { AvisoDisponibilidad, useDisponibilidad } from "../inventario/disponibilidad";
import { bob, limiteMonetario } from "../operaciones/modelos";
import type { EntryDocument, Product } from "../operaciones/modelos";
import { describirLinea, cantidadRestante } from "../rubros/lotes/medidas";
import { MatrizVariantes } from "../rubros/variantes/MatrizVariantes";

export function EditarCambio({ document, close }: { document: EntryDocument; close: () => void }) {
  const eligible = document.lines.filter((linea) => linea.details?.apparel && cantidadRestante(linea) > 0);
  const [lineId, setLineId] = useState(eligible[0]?.lineId);
  const [cantidad, setQuantity] = useState("1");
  const [replacement, setReplacement] = useState<Product>();
  const [metodo, setMethod] = useState(document.method && document.method !== "credit" ? document.method : "cash");
  const [nota, setNote] = useState("");
  const [reviewed, setReviewed] = useState("");
  const [version, setVersion] = useState(0);
  function reviseStock() { setReviewed(""); setVersion((anterior) => anterior + 1); }
  const titulo = useRef<HTMLHeadingElement>(null);
  const { showDocument } = useComercio();
  const formulario = useFormularioComercial();
  const original = eligible.find((linea) => linea.lineId === lineId);
  const count = Number(cantidad);
  const valid = !!original && Number.isInteger(count) && count > 0 && count <= cantidadRestante(original);
  const byPair = original?.details?.specialty?.countUnit === "pair";
  // Consulta la disponibilidad para las unidades del reemplazo que se eligió. Cambiar la variante o cantidad obliga a revisar el saldo otra vez.
  const existencias = useDisponibilidad(valid && replacement ? [{ productId: replacement.id, quantity: count }] : [], false, false, version);
  const replacementStock = existencias.checks?.[0];
  if (!original?.details?.apparel) return null;
  const refund = valid ? porcion(original.subtotalMinor, original.returnedQuantity, count, original.quantity) : null;
  const total = valid && replacement && replacement.priceMinor * count <= limiteMonetario ? replacement.priceMinor * count : null;
  const debt = Math.min(refund ?? 0, document.debtBalanceMinor);
  // Calcula cuánto queda por cobrar o devolver después de considerar lo que corresponde a la devolución y el saldo pendiente del fiado.
  const difference = total === null || refund === null ? null : total - (refund - debt);
  const sufficient = !!replacementStock && !replacementStock.reason && replacementStock.available >= count;
  const key = JSON.stringify([lineId, count, replacement?.id, replacement?.priceMinor, difference, metodo]);
  const totalText = difference === null ? "Pendiente" : difference === 0 ? "Sin diferencia" :
    (difference > 0 ? "A cobrar " : "A devolver ") + bob(Math.abs(difference));

  return <Tarjeta className="store-line">
    <div className="page-heading"><h2 ref={titulo} tabIndex={-1}>Cambio desde {document.number}</h2><Boton variant="plain" onClick={close}>Cancelar cambio</Boton></div>
    <CampoSeleccion label="Variante devuelta" value={lineId} onChange={(evento) => { setLineId(evento.target.value); setReplacement(undefined); setQuantity("1"); reviseStock(); }}>
      {eligible.map((linea) => <option key={linea.lineId} value={linea.lineId}>{describirLinea(linea)}</option>)}
    </CampoSeleccion>
    <CampoTexto label={original.details.specialty?.countUnit === "pair" ? "Pares para cambiar" : "Piezas para cambiar"} type="number" min={1} max={cantidadRestante(original)} value={cantidad} step={1}
      onChange={(evento) => { setQuantity(evento.target.value); reviseStock(); }} />
    <h3>Elige la talla y el color de reemplazo</h3>
    <MatrizVariantes key={original.lineId} model={original.details.apparel.model} excluded={original.productId}
      disabled={formulario.blocked} requireStock choose={(producto) => { setReplacement(producto); reviseStock(); }} />
    {replacement?.apparel && <p>Talla {replacement.apparel.size} · {replacement.apparel.color} ·
      {" "}<AvisoDisponibilidad row={replacementStock} countUnit={byPair ? "pares" : undefined} /></p>}
    {existencias.error && <Aviso tone="error">{existencias.error} <Boton variant="secondary" onClick={existencias.retry}>Reintentar disponibilidad</Boton></Aviso>}
    <PanelRevision total={totalText} cartFocus={titulo} operation="cambio">
      <form className="account-form" onSubmit={(evento) => {
        evento.preventDefault();
        if (difference === null || !sufficient || reviewed !== key || !replacement) return;
        void formulario.submit(() => ({ kind: "exchange", sourceId: document.id, method: metodo, note: nota, amountMinor: difference,
          lines: [{ productId: original.productId, originalLineId: original.lineId, quantity: count }],
          exchangeLines: [{ productId: replacement.id, quantity: count, unitMinor: replacement.priceMinor }],
        }), (resultado) => showDocument(resultado.entityId));
      }}>
        {refund !== null && <p>Crédito del producto devuelto · {bob(refund)}</p>}
        {debt > 0 && <p>Aplicado al fiado · {bob(debt)}</p>}
        {total !== null && <p>Reemplazo · {bob(total)}</p>}
        <CampoTexto label="Motivo del cambio" required maxLength={240} value={nota} onChange={(evento) => setNote(evento.target.value)} />
        <CampoPago value={metodo} onChange={setMethod} />
        {formulario.error && <Aviso tone="error">{formulario.error}{!byPair && <Boton variant="secondary" onClick={existencias.retry}>Volver a consultar existencias</Boton>}</Aviso>}
        <label className="trade-check"><input type="checkbox" disabled={difference === null || !sufficient} checked={reviewed === key}
          onChange={(evento) => setReviewed(evento.target.checked ? key : "")} />He revisado la diferencia</label>
        <Boton type="submit" disabled={difference === null || !sufficient || reviewed !== key || formulario.blocked}>Confirmar cambio</Boton>
      </form>
    </PanelRevision>
  </Tarjeta>;
}

// Calcula la parte del importe original que corresponde a la cantidad devuelta. Tiene en cuenta devoluciones previas para conservar los centavos.
function porcion(importe: number, before: number, count: number, total: number) {
  const divisor = BigInt(total);
  const at = (index: number) => (2n * BigInt(importe) * BigInt(index) + divisor) / (2n * divisor);
  return Number(at(before + count) - at(before));
}
