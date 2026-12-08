// Permite abrir bolsas de un lote para transferir su contenido a granel. El servidor conserva el vínculo con el lote y controla la cantidad.

import { useState } from "react";
import { useComercio, useDatosComerciales } from "../../operaciones/ContextoComercial";
import { EstadoCarga, FormularioOperacion, Paginacion, useFormularioComercial } from "../../operaciones/ControlesComerciales";
import { bob, etiquetaFecha } from "../../operaciones/modelos";
import type { Page, Product } from "../../operaciones/modelos";
import { Boton, Tarjeta, TablaDatos, CampoTexto } from "../../interfaz/Controles";
import { etiquetaCantidad } from "../lotes/medidas";
import type { Lot } from "../lotes/medidas";

export function AbrirBolsas({ product: producto, close }: { product: Product; close: () => void }) {
  const [pagina, setPage] = useState(1);
  const [seleccionado, setSelected] = useState<string>();
  const resultado = useDatosComerciales<Page<Lot>>("/lots/" + producto.id + "?sellable=true&page=" + pagina);
  const lot = resultado.data?.items.find((elemento) => elemento.lot === seleccionado);
  return <Tarjeta>
    <div className="page-heading"><h2>Abrir bolsas · {producto.name}</h2>
      <Boton variant="secondary" onClick={close}>Cerrar apertura</Boton></div>
    {resultado.data ? <TablaDatos caption="Lotes de bolsas disponibles" columns={["Lote", "Vence", "Bolsas", "Valor", "Acción"]}
      rows={resultado.data.items.map((elemento) => ({ id: elemento.lot, cells: [elemento.lot, elemento.expiresOn ? etiquetaFecha(elemento.expiresOn) : "—",
        elemento.quantity, bob(elemento.valueMinor), <Boton variant="secondary" onClick={() => setSelected(elemento.lot)}>Elegir {elemento.lot}</Boton>] }))} />
      : <EstadoCarga {...resultado} />}
    {resultado.data?.items.length === 0 && <p>Registra una compra de bolsas para abrir un lote vendible.</p>}
    <Paginacion index={pagina} hasMore={resultado.data?.hasMore} onChange={(valor) => { setSelected(undefined); setPage(valor); }} />
    {lot && <LoteAbierto key={lot.lot} product={producto} lot={lot} close={() => setSelected(undefined)} />}
  </Tarjeta>;
}

// Prepara la cantidad de bolsas que se van a abrir. El saldo del lote que se ve aquí orienta la captura y se vuelve a validar al confirmar.
function LoteAbierto({ product: producto, lot, close }: { product: Product; lot: Lot; close: () => void }) {
  const { showDocument } = useComercio();
  const formulario = useFormularioComercial();
  const [cantidad, setQuantity] = useState("1");
  const bags = /^\d+$/.test(cantidad) ? Number(cantidad) : 0;
  const kg = bags * (producto.specialty?.material?.cement?.bagKg ?? 0);
  const valid = bags > 0 && bags <= lot.quantity && kg <= 1_000_000;
  const denominator = BigInt(lot.quantity);
  const costo = valid ? Number((BigInt(lot.valueMinor) * BigInt(bags) * 2n + denominator) / (2n * denominator)) : 0;

  return <FormularioOperacion title={"Lote " + lot.lot} action="Confirmar apertura" error={formulario.error}
    blocked={formulario.blocked || !valid} onClose={close} onSubmit={(evento) => {
      evento.preventDefault();
      if (!valid) return;
      void formulario.submit(() => ({ kind: "open-cement", entityId: producto.id, code: lot.lot, stockQuantity: bags, amountMinor: costo }),
        (resultado) => showDocument(resultado.entityId));
    }}>
    <CampoTexto label="Bolsas a abrir" type="number" min={1} max={lot.quantity} step={1} required value={cantidad}
      onChange={(evento) => setQuantity(evento.target.value)} />
    {valid && <p>{etiquetaCantidad(kg)} kg a granel · {bob(costo)} de valor transferido</p>}
  </FormularioOperacion>;
}
