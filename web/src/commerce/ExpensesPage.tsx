import { useState } from "react";
import { TextField } from "../ui/Primitives";
import { useCommerce } from "./CommerceContext";
import { CommerceHeading, OperationForm, PaymentField, useCommercialForm } from "./CommerceUi";
import { EntryList } from "./Documents";
import { parseMoney } from "./models";

// Permite consultar y registrar gastos separados de las compras de mercadería.
export function ExpensesPage() {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [method, setMethod] = useState("cash");
  const form = useCommercialForm();
  const { showDocument } = useCommerce();
  return <div className="commerce-stack">
    <CommerceHeading title="Gastos" />
    <OperationForm title="Registrar gasto operativo" error={form.error} blocked={form.blocked} action="Confirmar gasto"
      onSubmit={(event) => {
        event.preventDefault();
        void form.submit(() => {
          const amountMinor = parseMoney(amount);
          if (!amountMinor) throw new Error("Indica un importe mayor a cero con hasta dos decimales.");
          return { kind: "expense", amountMinor, note, method };
        }, (result) => { setAmount(""); setNote(""); showDocument(result.entityId); });
      }}>
      <TextField label="Concepto del gasto" value={note} required maxLength={240} onChange={(event) => setNote(event.target.value)} />
      <TextField label="Importe (Bs)" value={amount} required inputMode="decimal" onChange={(event) => setAmount(event.target.value)} />
      <PaymentField value={method} onChange={setMethod} />
    </OperationForm>
    <EntryList kind="expenses" caption="Gastos y anulaciones" />
  </div>;
}
