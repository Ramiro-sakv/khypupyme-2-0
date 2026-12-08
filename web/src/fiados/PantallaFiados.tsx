import { useState } from "react";
import { Boton, Tarjeta, TablaDatos, CampoTexto } from "../interfaz/Controles";
import { useComercio, useDatosComerciales } from "../operaciones/ContextoComercial";
import { CabeceraComercial, EstadoCarga, SinRegistros, FormularioOperacion, Paginacion, CampoPago, FormularioBusqueda, useFormularioComercial } from "../operaciones/ControlesComerciales";
import { bob, leerImporte } from "../operaciones/modelos";
import type { Customer, Page, Receivable } from "../operaciones/modelos";

// Muestra deudas del negocio y abre los recorridos para registrar o cobrar un fiado.
export function PantallaFiados({ allowManual = true }: { allowManual?: boolean }) {
  const [paid, setPaid] = useState(false);
  const [index, setIndex] = useState(1);
  const [charging, setCharging] = useState<Receivable>();
  const [creating, setCreating] = useState(false);
  const [voiding, setVoiding] = useState<Receivable>();
  const data = useDatosComerciales<Page<Receivable>>("/debts?" + new URLSearchParams({ paid: String(paid), page: String(index) }));
  const { showDocument, readOnly } = useComercio();
  return <div className="commerce-stack">
    <CabeceraComercial title="Fiados">{!readOnly && allowManual && <Boton icon="plus" onClick={() => {
      setCreating(true); setCharging(undefined); setVoiding(undefined);
    }}>Registrar fiado manual</Boton>}</CabeceraComercial>
    {creating && <RegistrarFiadoManual onClose={() => setCreating(false)} />}
    {voiding && <RegistrarFiadoManual key={voiding.saleId} existing={voiding} onClose={() => setVoiding(undefined)} />}
    {charging && <RegistrarCobro key={charging.saleId} debt={charging} close={() => setCharging(undefined)} />}
    <Tarjeta>
      <label className="trade-check"><input type="checkbox" checked={paid} onChange={(evento) => {
        setPaid(evento.target.checked); setIndex(1); setCharging(undefined); setVoiding(undefined);
      }} />Ver fiados saldados y anulados</label>
      {!data.data ? <EstadoCarga {...data} /> : data.data.items.length === 0 ? <SinRegistros /> :
        <TablaDatos caption={paid ? "Saldados y anulados" : "Saldos pendientes"} columns={["Cliente", "Importe original", "Saldo", "Acciones"]}
          rows={data.data.items.map((debt) => ({ id: debt.saleId, cells: [
            <div>{debt.customerName}<small className="record-secondary">{debt.number}{debt.voided ? " · Anulado" : ""}</small></div>,
            bob(debt.originalMinor), bob(debt.balanceMinor), <div className="inline-actions">
              <Boton variant="secondary" onClick={() => showDocument(debt.saleId)}>{debt.manual ? "Ver fiado" : "Ver venta"}</Boton>
              {!readOnly && debt.balanceMinor > 0 && <>
                <Boton onClick={() => { setCharging(debt); setCreating(false); setVoiding(undefined); }}>Cobrar saldo</Boton>
                {allowManual && debt.manual && <Boton variant="plain" onClick={() => { setVoiding(debt); setCharging(undefined); setCreating(false); }}>Anular fiado</Boton>}
              </>}
            </div>,
          ] }))} />}
      <Paginacion index={index} hasMore={data.data?.hasMore} onChange={setIndex} />
    </Tarjeta>
  </div>;
}

function RegistrarFiadoManual({ existing, onClose }: { existing?: Receivable; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const [pagina, setPage] = useState(1);
  const [cliente, setCustomer] = useState<Customer>();
  const [importe, setAmount] = useState("");
  const [nota, setNote] = useState("");
  const { showDocument } = useComercio();
  const customers = useDatosComerciales<Page<Customer>>(existing ? null : "/customers?" + new URLSearchParams({ search, page: String(pagina) }));
  const formulario = useFormularioComercial();
  return <>
    {!existing && <Tarjeta>
      <FormularioBusqueda label="Buscar cliente del fiado" onSearch={(valor) => { setSearch(valor); setPage(1); }} />
      {!customers.data ? <EstadoCarga {...customers} /> : customers.data.items.length === 0 ? <p>Sin clientes en esta búsqueda.</p> :
        <div className="inline-actions">{customers.data.items.map((elemento) => <Boton key={elemento.id} variant="secondary"
          aria-pressed={cliente?.id === elemento.id} onClick={() => setCustomer(elemento)}>{elemento.name}</Boton>)}</div>}
      <Paginacion index={pagina} hasMore={customers.data?.hasMore} onChange={setPage} />
    </Tarjeta>}
    <FormularioOperacion title={existing ? "Anular " + existing.number : "Registrar fiado sin venta"} onClose={onClose}
      error={formulario.error} blocked={formulario.blocked || (!existing && !cliente)} action={existing ? "Confirmar anulación" : "Confirmar fiado"}
      onSubmit={(evento) => {
        evento.preventDefault();
        void formulario.submit(() => {
          if (existing) return { kind: "void-debt", sourceId: existing.saleId, note: nota };
          const parsed = leerImporte(importe);
          if (!parsed || !cliente) throw new Error("Elige un cliente y un importe positivo. [400]");
          return { kind: "manual-debt", customerId: cliente.id, amountMinor: parsed, note: nota };
        }, (resultado) => { onClose(); showDocument(resultado.entityId); });
      }}>
      <p>{existing ? existing.customerName + " · Se anulará el saldo de " + bob(existing.balanceMinor) :
        cliente ? "Cliente · " + cliente.name : "Selecciona un cliente registrado."}</p>
      {!existing && <CampoTexto label="Importe (Bs)" inputMode="decimal" required value={importe} onChange={(evento) => setAmount(evento.target.value)} />}
      <CampoTexto label={existing ? "Motivo de anulación" : "Concepto del fiado"} required maxLength={240} value={nota}
        onChange={(evento) => setNote(evento.target.value)} />
    </FormularioOperacion>
  </>;
}

// Prepara el cobro del saldo mostrado. La API comprueba el importe vigente antes de cerrar la deuda.
function RegistrarCobro({ debt, close }: { debt: Receivable; close: () => void }) {
  const [metodo, setMethod] = useState("cash");
  const { showDocument } = useComercio();
  const formulario = useFormularioComercial();
  return <FormularioOperacion title={"Cobrar a " + debt.customerName} onClose={close} error={formulario.error} blocked={formulario.blocked}
    action="Confirmar cobro completo" onSubmit={(evento) => {
      evento.preventDefault();
      void formulario.submit(() => ({ kind: "collect", sourceId: debt.saleId, amountMinor: debt.balanceMinor, method: metodo }),
        (resultado) => { close(); showDocument(resultado.entityId); });
    }}>
    <p>Saldo a cobrar <strong>{bob(debt.balanceMinor)}</strong> · {debt.number}</p>
    <CampoPago value={metodo} onChange={setMethod} />
  </FormularioOperacion>;
}
