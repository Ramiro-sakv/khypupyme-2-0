// Controla la práctica de madera y su guía. Renderiza las pantallas habituales con el negocio de práctica que devuelve la API.

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { change, get } from "../../infraestructura/clienteApi";
import type { components } from "../../api/schema";
import { apiNegocios } from "../../negocios/modelos";
import type { PerfilNegocio } from "../../negocios/modelos";
import type { VistaNegocio } from "../../negocios/EspacioNegocio";
import { limpiarAmbitoPractica } from "../../operaciones/almacenLocal";
import { Aviso, Boton, Tarjeta } from "../../interfaz/Controles";

type Status = components["schemas"]["PracticeStatus"];
type Session = components["schemas"]["PracticeInfo"];
export type ControlesPractica = { session: Session; refresh: () => void; act: (action: string) => Promise<void>; busy: boolean; error: string };
const steps: { title: string; instruction: string; view: VistaNegocio }[] = [
  { title: "Abre la caja de práctica", instruction: "En Caja, registra un fondo inicial. Puedes usar Bs 1.000 si harás la compra en efectivo.", view: "caja" },
  { title: "Crea un producto de madera", instruction: "En Catálogo, puedes usar Tabla seca, especie Pino, código MAD-01 y Bs 10 por pie tablar en cada tramo.", view: "catalogo" },
  { title: "Registra una compra", instruction: "Elige tu madera. Prueba con espesor 2″, largo 10′ y anchos 10x6. Indica un costo de Bs 5 por pie tablar y revisa el pago.", view: "compras" },
  { title: "Vende madera", instruction: "Puedes elegir una medida disponible y vender dos piezas. Con las medidas y tarifa sugeridas, el total será Bs 200.", view: "ventas" },
  { title: "Devuelve una pieza", instruction: "En el detalle de la venta, abre Registrar devolución. Elige las piezas y marca si regresan al inventario. Si cerraste el detalle, búscalo en Historial.", view: "historial" },
  { title: "Consulta los resultados", instruction: "En Informes, compara ventas, costo y compras. Confirma la lectura desde la guía cuando termines.", view: "informes" },
  { title: "Cierra la caja", instruction: "Revisa el efectivo esperado e indica cuánto contaste. Si hay una diferencia, indica el motivo.", view: "caja" },
];

export function PracticaMaderas({ business: negocio, accountId, home, onExit, render }: {
  business: PerfilNegocio; accountId: string; home: boolean; onExit: () => void;
  render: (active: PerfilNegocio, control?: ControlesPractica, entry?: ReactNode) => ReactNode;
}) {
  const ruta = apiNegocios + "/" + negocio.id + "/practice";
  const key = "khypupyme2-practice:" + accountId + ":" + negocio.id;
  const [enter, setEnter] = useState(() => sessionStorage.getItem(key) === "inside");
  const [estado, setStatus] = useState<Status>();
  const [revision, setRevision] = useState(0);
  const [procesando, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const session = estado?.session;

  useEffect(() => {
    if (procesando) return;
    const abort = new AbortController();
    async function read() {
      try {
        const resultado = await get<Status>(ruta, abort.signal);
        if (abort.signal.aborted) return;
        setStatus(resultado);
        const anterior = localStorage.getItem(key);
        if (anterior && resultado.session?.sandboxId !== anterior) {
          await limpiarAmbitoPractica(accountId + ":" + anterior);
          localStorage.removeItem(key);
          if (resultado.session?.state === "completed" || resultado.session?.state === "abandoned")
            setNotice("Práctica eliminada.");
        }
      } catch (failure) {
        if (!abort.signal.aborted) setError(failure instanceof Error ? failure.message : "No se pudo consultar la práctica.");
      }
    }
    void read();
    window.addEventListener("focus", read);
    return () => { abort.abort(); window.removeEventListener("focus", read); };
  }, [ruta, key, accountId, revision, procesando]);

  // Envía el paso pedido al servidor. Su respuesta determina si la práctica continúa, se pausa o está lista para cerrarse.
  async function act(action: string) {
    if (procesando) return;
    setBusy(true);
    setError("");
    setNotice("");
    let reconcile = false;
    try {
      const resultado = await change<Status>(ruta, "POST", { action, revision: session?.revision ?? null });
      setStatus(resultado);
      if ((action === "start" || action === "resume") && resultado.session?.sandboxId && resultado.session.state === "active") {
        localStorage.setItem(key, resultado.session.sandboxId);
        sessionStorage.setItem(key, "inside");
        setEnter(true);
      }
      if (action === "pause" || action === "finish" || action === "abandon") {
        sessionStorage.removeItem(key);
        setEnter(false);
        onExit();
      }
      if (!resultado.session?.sandboxId) {
        const sandbox = localStorage.getItem(key) ?? session?.sandboxId;
        if (sandbox) await limpiarAmbitoPractica(accountId + ":" + sandbox);
        localStorage.removeItem(key);
        setNotice("Práctica eliminada.");
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se confirmó la acción. Actualiza el estado antes de repetirla.");
      reconcile = true;
    } finally {
      setBusy(false);
      if (reconcile) setRevision((valor) => valor + 1);
    }
  }

  function open() {
    if (session?.sandboxId && session.state === "active") {
      localStorage.setItem(key, session.sandboxId);
      sessionStorage.setItem(key, "inside");
      setEnter(true);
    } else void act(session?.state === "paused" ? "resume" : "start");
  }

  if (enter && !estado && !error) return <Aviso>Consultando el avance de la práctica…</Aviso>;
  if (enter && session?.state === "active" && session.sandboxId) {
    return render({ ...negocio, id: session.sandboxId, city: "", phone: "", timberUnits: session.timberUnits,
      name: negocio.name.slice(0, 88) + " · práctica" },
      { session, refresh: () => setRevision((valor) => valor + 1), act, busy: procesando, error });
  }

  return render(negocio, undefined, <>
    {notice && <Aviso>{notice}</Aviso>}
    {error && <Aviso tone="error">{error} <Boton variant="secondary" onClick={() => { setError(""); setRevision((valor) => valor + 1); }}>Actualizar práctica</Boton></Aviso>}
    {home && estado && <Tarjeta className="practice-entry">
      <div><h2>Aprender usando la aplicación</h2>
        <p>{session?.sandboxId ? session.step + " de " + steps.length + " pasos confirmados" :
          session?.state === "completed" ? "Práctica completada" : "Practica con tu propia caja, inventario y venta ficticios."}</p></div>
      <Boton variant="secondary" onClick={open} disabled={procesando}>{session?.sandboxId ? "Reanudar práctica" : "Iniciar práctica"}</Boton>
    </Tarjeta>}
  </>);
}

type Position = { x: number; y: number };
const margin = 8;

// Muestra las instrucciones asociadas al paso actual y permite usar acciones reales de la pantalla en el espacio de práctica.
export function GuiaPractica({ controls, view, navigate }: {
  controls: ControlesPractica; view: VistaNegocio; navigate: (view: VistaNegocio) => void;
}) {
  const { session, act, busy: procesando, error } = controls;
  const [position, setPosition] = useState<Position>();
  const [minimizedStep, setMinimizedStep] = useState<number>();
  const minimized = minimizedStep === session.step;
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const pointer = useRef<{ x: number; y: number }>(null);
  const step = steps[session.step];

  // Limita la posición al espacio visible para que la guía pueda seguir abriéndose y moviéndose en pantallas estrechas.
  function clamp(valor: Position): Position {
    const bounds = panel.current?.getBoundingClientRect();
    return {
      x: Math.max(margin, Math.min(valor.x, innerWidth - (bounds?.width ?? 0) - margin)),
      y: Math.max(margin, Math.min(valor.y, innerHeight - (bounds?.height ?? 0) - margin)),
    };
  }

  useEffect(() => {
    const resize = () => setPosition((valor) => valor ? clamp(valor) : valor);
    const observer = new ResizeObserver(resize);
    if (panel.current) observer.observe(panel.current);
    window.addEventListener("resize", resize);
    return () => { observer.disconnect(); window.removeEventListener("resize", resize); };
  }, []);

  return <aside ref={panel} className="practice-guide" data-minimized={minimized || undefined} aria-label="Guía de la práctica"
    style={position && { left: position.x, top: position.y, right: "auto", bottom: "auto" }}>
    <div className="practice-guide-header">
      <button type="button" className="practice-move" aria-label="Mover guía con las flechas del teclado"
        onPointerDown={(evento) => {
          if (evento.button !== 0) return;
          const bounds = panel.current?.getBoundingClientRect();
          if (!bounds) return;
          pointer.current = { x: evento.clientX - bounds.left, y: evento.clientY - bounds.top };
          evento.currentTarget.setPointerCapture(evento.pointerId);
        }}
        onPointerMove={(evento) => {
          if (pointer.current) setPosition(clamp({ x: evento.clientX - pointer.current.x, y: evento.clientY - pointer.current.y }));
        }}
        onLostPointerCapture={() => { pointer.current = null; }}
        onKeyDown={(evento) => {
          const delta: Record<string, Position> = {
            ArrowUp: { x: 0, y: -20 }, ArrowDown: { x: 0, y: 20 }, ArrowLeft: { x: -20, y: 0 }, ArrowRight: { x: 20, y: 0 },
          };
          if (!delta[evento.key]) return;
          evento.preventDefault();
          const bounds = panel.current?.getBoundingClientRect();
          if (bounds) setPosition(clamp({ x: bounds.left + delta[evento.key].x, y: bounds.top + delta[evento.key].y }));
        }}>Mover guía</button>
      <Boton variant="secondary" aria-expanded={!minimized} onClick={() => setMinimizedStep(minimized ? undefined : session.step)}>
        {minimized ? "Mostrar guía" : "Minimizar"}
      </Boton>
    </div>
    {!minimized && <div className="practice-guide-body">
      <p aria-live="polite">{session.step} de {steps.length} pasos confirmados</p>
      <h2>{step?.title ?? "Termina la práctica"}</h2>
      <p>{session.step === 2 && session.timberUnits === "metric" ?
        "Elige tu madera. Puedes probar con espesor 50,8 mm, largo 3048 mm y anchos 10x152.4. Indica Bs 5 por pie tablar y revisa el pago." :
        step?.instruction ?? "Elimina la caja, las existencias y los movimientos ficticios de este recorrido."}</p>
      {error && <Aviso tone="error">{error} <Boton variant="secondary" onClick={controls.refresh}>Actualizar</Boton></Aviso>}
      <div className="inline-actions">
        {step && view !== step.view && <Boton disabled={procesando} onClick={() => {
          setMinimizedStep(session.step);
          navigate(step.view);
        }}>Ir a {step.view}</Boton>}
        {session.step === 5 && view === "informes" && <Boton disabled={procesando} onClick={() => void act("reports-seen")}>Ya revisé los informes</Boton>}
        {!step && <Boton disabled={procesando} onClick={() => void act("finish")}>Finalizar y eliminar práctica</Boton>}
        <Boton variant="plain" onClick={() => setPosition(undefined)}>Restablecer posición</Boton>
        <Boton variant="secondary" disabled={procesando} onClick={() => void act("pause")}>Pausar</Boton>
        <Boton variant="plain" disabled={procesando} onClick={() => setConfirmAbandon(!confirmAbandon)}>Abandonar</Boton>
      </div>
      {confirmAbandon && <div>
        <p>Se eliminarán las operaciones, los documentos y los borradores de esta práctica.</p>
        <Boton disabled={procesando} onClick={() => void act("abandon")}>Eliminar esta práctica</Boton>
      </div>}
    </div>}
  </aside>;
}
