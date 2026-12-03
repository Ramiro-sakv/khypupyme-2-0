import { useState } from "react";
import { TextField } from "../ui/Primitives";
import { OperationForm, useCommercialForm } from "./CommerceUi";
import type { Customer } from "./models";

// Puede usarse desde Clientes o desde una venta. Devuelve el cliente guardado para que el formulario que lo abrió pueda seleccionarlo.
export function CustomerEditor({ customer, onClose, onSaved }: {
  customer?: Customer; onClose: () => void; onSaved: (customer: Customer) => void;
}) {
  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const form = useCommercialForm();
  return <OperationForm title={customer ? "Editar cliente" : "Nuevo cliente"} onClose={onClose}
    error={form.error} blocked={form.blocked} action="Guardar cliente" onSubmit={(event) => {
      event.preventDefault();
      void form.submit(() => ({ kind: "customer", entityId: customer?.id, name, phone }),
        (result) => onSaved({ id: result.entityId, name: name.trim(), phone: phone.trim() }));
    }}>
    <TextField label="Nombre del cliente" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
    <TextField label="Teléfono (opcional)" type="tel" maxLength={32} value={phone} onChange={(event) => setPhone(event.target.value)} />
  </OperationForm>;
}
