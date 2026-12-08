// Permite registrar varias tallas y colores juntos. Las fichas se envían en un alta común y el servidor conserva un identificador y código por variante.

import { useState } from "react";
import { Boton, CampoTexto } from "../../interfaz/Controles";
import { FormularioOperacion, useFormularioComercial } from "../../operaciones/ControlesComerciales";
import { leerImporte } from "../../operaciones/modelos";

type Row = { id: string; code: string; size: string; color: string; amount: string };
const blank = (): Row => ({ id: crypto.randomUUID(), code: "", size: "", color: "", amount: "" });

export function CrearVariantes({ close, automatic = false }: { close: () => void; automatic?: boolean }) {
  const [nombre, setName] = useState("");
  const [model, setModel] = useState("");
  const [filas, setRows] = useState(() => [blank(), blank()]);
  const formulario = useFormularioComercial();
  function edit(id: string, field: Exclude<keyof Row, "id">, valor: string) {
    setRows((items) => items.map((fila) => fila.id === id ? { ...fila, [field]: valor } : fila));
  }
  return <FormularioOperacion title="Crear variantes de un modelo" action="Guardar variantes" onClose={close}
    error={formulario.error} blocked={formulario.blocked} onSubmit={(evento) => {
      evento.preventDefault();
      void formulario.submit(() => ({
        kind: "variants", name: nombre, code: model, variants: filas.map(({ id, code: codigo, size, color, amount: importe }) => {
          const amountMinor = leerImporte(importe);
          if (amountMinor === null) throw new Error("Cada variante necesita un precio válido. [400]");
          return { id, code: codigo, size, color, amountMinor };
        }),
      }), close);
    }}>
    <div className="wizard-options">
      <CampoTexto label="Nombre del producto" required maxLength={100} value={nombre} onChange={(evento) => setName(evento.target.value)} />
      <CampoTexto label="Modelo" required maxLength={80} value={model} onChange={(evento) => setModel(evento.target.value)} />
    </div>
    {filas.map((fila, index) => <fieldset className="variant-entry" key={fila.id}>
      <legend>Variante {index + 1}</legend>
      <div className="wizard-options">
        <CampoTexto label="Código" value={fila.code} required={!automatic} hint={automatic ? "Opcional. Se genera si queda vacío." : undefined} maxLength={40} onChange={(evento) => edit(fila.id, "code", evento.target.value)} />
        <CampoTexto label="Talla" value={fila.size} required maxLength={24} onChange={(evento) => edit(fila.id, "size", evento.target.value)} />
        <CampoTexto label="Color" value={fila.color} required maxLength={40} onChange={(evento) => edit(fila.id, "color", evento.target.value)} />
        <CampoTexto label="Precio (Bs)" value={fila.amount} inputMode="decimal" required onChange={(evento) => edit(fila.id, "amount", evento.target.value)} />
      </div>
      {filas.length > 1 && <Boton variant="plain" onClick={() => setRows((items) => items.filter((elemento) => elemento.id !== fila.id))}>Quitar variante</Boton>}
    </fieldset>)}
    <Boton variant="secondary" icon="plus" disabled={filas.length >= 20}
      onClick={() => setRows((items) => [...items, blank()])}>Añadir otra variante</Boton>
  </FormularioOperacion>;
}
