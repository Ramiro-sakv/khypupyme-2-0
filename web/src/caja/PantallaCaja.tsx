// Consulta la Caja del negocio y reúne los formularios de apertura, movimientos y cierre.

import { useEffect, useRef, useState } from "react";
import type { components } from "../api/schema";
import { CabeceraOperacion } from "../operaciones/EncabezadoOperacion";
import { Aviso, Boton, Tarjeta, TablaDatos, CampoSeleccion, CampoTexto } from "../interfaz/Controles";
import { useComercio, useDatosComerciales } from "../operaciones/ContextoComercial";
import { EstadoCarga, SinRegistros, FormularioOperacion, Paginacion, useFormularioComercial } from "../operaciones/ControlesComerciales";
import { ListaOperaciones } from "../comprobantes/Comprobantes";
import { bob, etiquetaFecha, etiquetaFormaPago, leerImporte, resultadoInforme, timestamp } from "../operaciones/modelos";
import type { CashStatus, Page } from "../operaciones/modelos";

export function PantallaCaja({ allowAdjustments = true, focus }: { allowAdjustments?: boolean; focus?: string }) {
  const { readOnly, showDocument, staffRole } = useComercio();
  const cash = useDatosComerciales<CashStatus>("/cash");
  const day = useDatosComerciales<components["schemas"]["CashDay"]>(staffRole ? null : "/cash/day");
  const closePanel = useRef<HTMLDetailsElement>(null);
  const session = cash.data?.session;
  const opened = session && !session.closedAt;
  const needsCount = focus === "cierre" && !!opened;
  useEffect(() => {
    if (needsCount && closePanel.current) closePanel.current.querySelector("summary")?.focus();
  }, [needsCount]);
  return <div className="commerce-stack">
    <CabeceraOperacion area="cash" title="Caja" description="Revisa los cobros del día, concilia el efectivo y consulta las sesiones anteriores.">
      <Boton variant="secondary" onClick={() => { cash.reload(); day.reload(); }}>Actualizar cifras</Boton>
    </CabeceraOperacion>
    {!cash.data ? <EstadoCarga {...cash} /> : <>
      <div className="cash-workbench">
        <Tarjeta className="cash-status-panel">
          <div className="page-heading">
            <h2>Estado de la sesión</h2>
            <span className="status-chip" data-state={opened ? "open" : "closed"}>{opened ? "Caja abierta" : "Caja cerrada"}</span>
          </div>
          {session ? <>
            <p>{session.closedAt ? "Último cierre · " + timestamp(session.closedAt) : "Abierta desde " + timestamp(session.openedAt)}</p>
            <dl className="cash-metrics">
              <div><dt>Efectivo esperado</dt><dd>{bob(session.expectedMinor)}</dd></div>
              <div><dt>Fondo inicial</dt><dd>{bob(session.openingMinor)}</dd></div>
              {session.countedMinor != null && <>
                <div><dt>Efectivo contado</dt><dd>{bob(session.countedMinor)}</dd></div>
                <div><dt>Diferencia</dt><dd>{bob(session.countedMinor - session.expectedMinor)}</dd></div>
              </>}
            </dl>
          </> : <p>Aún no hay sesiones. Abre Caja antes de registrar un cobro en efectivo.</p>}
        </Tarjeta>
        <div className="cash-actions">
          {opened ? <>
            <details className="trade-help" key={session.id} ref={closePanel} open={needsCount || undefined}>
              <summary>Cerrar y conciliar caja</summary>
              <EditarCaja key={session.expectedMinor} session={session} allowDifference={!staffRole} />
            </details>
            {!readOnly && allowAdjustments && <details className="trade-help">
              <summary>Aporte o retiro de efectivo</summary>
              <AjusteCaja session={session.id} onDone={showDocument} />
            </details>}
          </> : !readOnly && <EditarCaja session={null} />}
        </div>
      </div>
      {!staffRole && <><CajaDia day={day} /><MovimientosCaja current={session ?? null} /></>}
    </>}
  </div>;
}

const paymentMethods = ["cash", "qr", "transfer"] as const;
function CajaDia({ day }: { day: ReturnType<typeof useDatosComerciales<components["schemas"]["CashDay"]>> }) {
  return <Tarjeta className="cash-day">
    <h2>Cierre del día</h2>
    {!day.data ? <EstadoCarga {...day} /> : <>
      <p>{etiquetaFecha(day.data.date)} · Hora de Bolivia</p>
      <TablaDatos caption="Dinero registrado por medio de pago" columns={["Medio", "Entradas", "Salidas", "Neto"]}
        rows={paymentMethods.map((metodo) => {
          const payment = day.data!.payments.find((fila) => fila.method === metodo);
          const inflow = payment?.inMinor ?? 0;
          const outflow = payment?.outMinor ?? 0;
          return { id: metodo, cells: [etiquetaFormaPago(metodo), bob(inflow), bob(outflow), bob(inflow - outflow)] };
        })} />
      <p>El fondo inicial se ve en la sesión de Caja. Los fiados ingresan a este resumen al cobrarse.</p>
      <dl className="cash-metrics">
        <div><dt>Compras de mercadería</dt><dd>{bob(day.data.result.purchasesMinor)}</dd></div>
        <div><dt>Gastos operativos netos</dt><dd>{bob(day.data.result.expensesMinor)}</dd></div>
        <div><dt>Resultado estimado</dt><dd>{bob(resultadoInforme(day.data.result))}</dd></div>
      </dl>
    </>}
  </Tarjeta>;
}

type CashSession = NonNullable<CashStatus["session"]>;

// Permite seleccionar una sesión y leer sus movimientos. Eso explica qué entradas y salidas componen el efectivo esperado.
function MovimientosCaja({ current: actual }: { current: CashSession | null }) {
  const [pagina, setPage] = useState(1);
  const [seleccionado, setSelected] = useState<CashSession>();
  const details = useRef<HTMLHeadingElement>(null);
  const sessions = useDatosComerciales<Page<CashSession>>("/cash/sessions?page=" + pagina);
  const active = seleccionado?.id === actual?.id ? actual : seleccionado ?? actual;
  return <div className="cash-ledgers">
    <Tarjeta className="cash-history cash-sessions">
      <h2 className="cash-section-title">Sesiones de caja</h2>
      {!sessions.data ? <EstadoCarga {...sessions} /> : sessions.data.items.length === 0 ?
        <SinRegistros>Las sesiones aparecerán aquí después de abrir Caja.</SinRegistros> :
        <TablaDatos caption="Sesiones actuales y anteriores" columns={["Apertura", "Estado", "Esperado", "Acción"]}
          rows={sessions.data.items.map((fila) => ({ id: fila.id, cells: [
            timestamp(fila.openedAt), fila.closedAt ? "Cerrada" : "Abierta", bob(fila.expectedMinor),
            <Boton variant="secondary" aria-label={"Ver movimientos de " + timestamp(fila.openedAt)} aria-pressed={active?.id === fila.id} onClick={() => {
              setSelected(fila);
              details.current?.focus();
            }}>Ver movimientos</Boton>,
          ] }))} />}
      <Paginacion index={pagina} hasMore={sessions.data?.hasMore} onChange={setPage} />
    </Tarjeta>
    {active && <section className="cash-history commerce-stack" aria-label="Detalle de caja">
      <div className="page-heading">
        <div>
          <h2 ref={details} tabIndex={-1} className="cash-ledger-details">Movimientos de la sesión</h2>
          <p>{timestamp(active.openedAt)}{active.closedAt && " · Cerrada " + timestamp(active.closedAt)}</p>
        </div>
        {active.id !== actual?.id && <Boton variant="secondary" onClick={() => {
          setSelected(undefined);
          details.current?.focus();
        }}>Volver a la última sesión</Boton>}
      </div>
      <ListaOperaciones key={active.id} cashSession={active.id} caption="Registro de movimientos de efectivo" />
    </section>}
  </div>;
}

// Captura un movimiento manual con su importe y motivo. El servicio comercial lo registra ligado a la sesión indicada.
function AjusteCaja({ session, onDone }: { session: string; onDone: (id: string) => void }) {
  const [direction, setDirection] = useState("in");
  const [importe, setAmount] = useState("");
  const [nota, setNote] = useState("");
  const formulario = useFormularioComercial();
  return <FormularioOperacion title="Ajustar efectivo" error={formulario.error} blocked={formulario.blocked} action="Confirmar ajuste" onSubmit={(evento) => {
    evento.preventDefault();
    void formulario.submit(() => {
      const parsed = leerImporte(importe);
      if (!parsed) throw new Error("Indica un importe mayor a cero. [400]");
      return { kind: "cash-adjust", sourceId: session, code: direction, amountMinor: parsed, note: nota };
    }, (resultado) => onDone(resultado.entityId));
  }}>
    <CampoSeleccion label="Movimiento de efectivo" value={direction} onChange={(evento) => setDirection(evento.target.value)}>
      <option value="in">Aporte a caja</option><option value="out">Retiro de caja</option>
    </CampoSeleccion>
    <CampoTexto label="Importe (Bs)" required inputMode="decimal" value={importe} onChange={(evento) => setAmount(evento.target.value)} />
    <CampoTexto label="Motivo" required maxLength={240} value={nota} onChange={(evento) => setNote(evento.target.value)} />
  </FormularioOperacion>;
}

// El formulario cambia según haya una sesión abierta. Abrir pide el fondo inicial y cerrar pide el efectivo contado.
function EditarCaja({ session, allowDifference = true }: { session: CashStatus["session"]; allowDifference?: boolean }) {
  const [importe, setAmount] = useState(session ? "" : "0");
  const [nota, setNote] = useState("");
  const formulario = useFormularioComercial(!!session);
  const counted = leerImporte(importe);
  const difference = counted !== null && session ? counted - session.expectedMinor : 0;

  return <FormularioOperacion title={session ? "Cerrar caja" : "Abrir caja"} error={formulario.error} blocked={formulario.blocked || difference !== 0 && !allowDifference}
    action={session ? "Confirmar cierre" : "Confirmar apertura"} onSubmit={(evento) => {
      evento.preventDefault();
      void formulario.submit(() => {
        if (counted === null) throw new Error("Indica un importe con hasta dos decimales.");
        return { kind: session ? "close-cash" : "open-cash", sourceId: session?.id, expectedCashMinor: session?.expectedMinor, amountMinor: counted, note: nota };
      }, () => undefined);
    }}>
    <CampoTexto label={session ? "Efectivo contado (Bs)" : "Fondo inicial (Bs)"} inputMode="decimal" value={importe} required
      onChange={(evento) => setAmount(evento.target.value)} />
    {difference !== 0 && <Aviso>Diferencia de {bob(difference)}. {allowDifference ? "Indica el motivo para cerrar." : "El dueño debe hacer el cierre con diferencia."}</Aviso>}
    <CampoTexto label={difference === 0 ? "Referencia (opcional)" : "Motivo de la diferencia"} required={difference !== 0}
      maxLength={240} value={nota} onChange={(evento) => setNote(evento.target.value)} />
  </FormularioOperacion>;
}
