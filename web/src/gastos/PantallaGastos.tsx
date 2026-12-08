import { useState } from "react";
import { CampoTexto } from "../interfaz/Controles";
import { useComercio } from "../operaciones/ContextoComercial";
import { CabeceraComercial, FormularioOperacion, CampoPago, useFormularioComercial } from "../operaciones/ControlesComerciales";
import { ListaOperaciones } from "../comprobantes/Comprobantes";
import { leerImporte } from "../operaciones/modelos";

// Permite consultar y registrar gastos separados de las compras de mercadería.
export function PantallaGastos() {
  const [importe, setAmount] = useState("");
  const [nota, setNote] = useState("");
  const [metodo, setMethod] = useState("cash");
  const formulario = useFormularioComercial();
  const { showDocument } = useComercio();
  return <div className="commerce-stack">
    <CabeceraComercial title="Gastos" />
    <FormularioOperacion title="Registrar gasto operativo" error={formulario.error} blocked={formulario.blocked} action="Confirmar gasto"
      onSubmit={(evento) => {
        evento.preventDefault();
        void formulario.submit(() => {
          const amountMinor = leerImporte(importe);
          if (!amountMinor) throw new Error("Indica un importe mayor a cero con hasta dos decimales.");
          return { kind: "expense", amountMinor, note: nota, method: metodo };
        }, (resultado) => { setAmount(""); setNote(""); showDocument(resultado.entityId); });
      }}>
      <CampoTexto label="Concepto del gasto" value={nota} required maxLength={240} onChange={(evento) => setNote(evento.target.value)} />
      <CampoTexto label="Importe (Bs)" value={importe} required inputMode="decimal" onChange={(evento) => setAmount(evento.target.value)} />
      <CampoPago value={metodo} onChange={setMethod} />
    </FormularioOperacion>
    <ListaOperaciones kind="expenses" caption="Gastos y anulaciones" />
  </div>;
}
