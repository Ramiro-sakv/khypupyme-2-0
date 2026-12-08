import { useState } from "react";
import { CampoTexto } from "../interfaz/Controles";
import { FormularioOperacion, useFormularioComercial } from "../operaciones/ControlesComerciales";
import type { Customer } from "../operaciones/modelos";

// Puede usarse desde Clientes o desde una venta. Devuelve el cliente guardado para que el formulario que lo abrió pueda seleccionarlo.
export function EditarCliente({ customer: cliente, onClose, onSaved }: {
  customer?: Customer; onClose: () => void; onSaved: (customer: Customer) => void;
}) {
  const [nombre, setName] = useState(cliente?.name ?? "");
  const [phone, setPhone] = useState(cliente?.phone ?? "");
  const formulario = useFormularioComercial();
  return <FormularioOperacion title={cliente ? "Editar cliente" : "Nuevo cliente"} onClose={onClose}
    error={formulario.error} blocked={formulario.blocked} action="Guardar cliente" onSubmit={(evento) => {
      evento.preventDefault();
      void formulario.submit(() => ({ kind: "customer", entityId: cliente?.id, name: nombre, phone }),
        (resultado) => onSaved({ id: resultado.entityId, name: nombre.trim(), phone: phone.trim() }));
    }}>
    <CampoTexto label="Nombre del cliente" required maxLength={100} value={nombre} onChange={(evento) => setName(evento.target.value)} />
    <CampoTexto label="Teléfono (opcional)" type="tel" maxLength={32} value={phone} onChange={(evento) => setPhone(evento.target.value)} />
  </FormularioOperacion>;
}
