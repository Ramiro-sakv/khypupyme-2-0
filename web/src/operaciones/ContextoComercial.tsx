// Provee a las pantallas el contexto comercial del negocio. Gestiona los envíos confirmados y las solicitudes cuyo resultado necesita consultarse.

import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ErrorApi, change, get } from "../infraestructura/clienteApi";
import { Aviso, Boton } from "../interfaz/Controles";
import { rutaComercial, nombreComprobante } from "./modelos";
import type { CommandInput, CommandResult } from "./modelos";
import { retirarSolicitud, consultarSolicitudPendiente, reservarSolicitud } from "./almacenLocal";
import type { MarcaBorrador, SolicitudPendiente } from "./almacenLocal";
import { ConfirmarIdentidad } from "../seguridad/ConfirmarIdentidad";
import { efectoCorreccion, requiereConfirmarIdentidad } from "../seguridad/correcciones";

type Confirmation = { result: CommandResult; draft?: MarcaBorrador };
type Approval = { record: SolicitudPendiente; resolve: () => void; reject: (error: Error) => void };
type Workspace = {
  path: string; scope: string; businessId: string; practice?: boolean; revision: number; ready: boolean; busy: boolean; pending?: SolicitudPendiente;
  readOnly: boolean;
  staffRole?: string;
  confirmation?: Confirmation;
  execute: (command: CommandInput, draft?: MarcaBorrador) => Promise<CommandResult>;
  showDocument: (id: string) => void;
};
const Context = createContext<Workspace | null>(null);

export function ProveedorComercial({ accountId, businessId, businessName, children, showDocument, practice, onConfirmed, readOnly = false, staffRole }: {
  accountId: string; businessId: string; children: ReactNode; showDocument: (id: string) => void;
  businessName: string;
  practice?: boolean; onConfirmed?: (result: CommandResult) => void;
  readOnly?: boolean;
  staffRole?: string;
}) {
  const ruta = rutaComercial(businessId, practice);
  const scope = accountId + ":" + businessId;
  const [pending, setPending] = useState<SolicitudPendiente>();
  const [ready, setReady] = useState(false);
  const [procesando, setBusy] = useState(false);
  const [acknowledging, setAcknowledging] = useState(false);
  const [revision, setRevision] = useState(0);
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [notice, setNotice] = useState("");
  const [estado, setStatus] = useState<"unknown" | "missing">("unknown");
  const [obtenerAprobacion, setApproval] = useState<Approval>();

  useEffect(() => {
    let active = true;
    async function read() {
      try {
        const stored = await consultarSolicitudPendiente(scope);
        if (active) { setPending(stored); setReady(true); }
      } catch {
        if (active) setNotice("El navegador no permite guardar solicitudes de forma local.");
      }
    }
    void read();
    window.addEventListener("focus", read);
    return () => { active = false; window.removeEventListener("focus", read); };
  }, [scope]);

  // El servidor ya confirmó la transacción. Las lecturas pueden actualizarse mientras se registra que llegó el resultado.
  function finish(registro: SolicitudPendiente, resultado: CommandResult) {
    if (resultado.operationId !== registro.command.operationId || resultado.kind !== registro.command.kind)
      throw new Error("La respuesta no coincide con la solicitud. Consulta su estado.");
    setRevision((actual) => actual + 1);
    setAcknowledging(true);
    void acknowledge(registro, resultado);
    return resultado;
  }

  async function acknowledge(registro: SolicitudPendiente, resultado: CommandResult) {
    try {
      // Conserva el intento original hasta que el servidor acuse recibo y se pueda retirar el borrador vinculado.
      await change(ruta + "/commands/" + resultado.operationId + "/ack", "POST");
      await retirarSolicitud(registro, true);
      setPending((actual) => actual?.command.operationId === resultado.operationId ? undefined : actual);
      setConfirmation({ result: resultado, draft: registro.draft });
      onConfirmed?.(resultado);
    } catch {
      setNotice("La operación se guardó. Pulsa Consultar estado para terminar de cerrar el registro.");
    } finally {
      setAcknowledging(false);
    }
  }

  async function send(registro: SolicitudPendiente) {
    let resultado: CommandResult;
    try {
      // Envía la solicitud original, incluido el identificador que ya quedó guardado.
      resultado = await change<CommandResult>(ruta + "/commands", "POST", registro.command);
    } catch (error) {
      // Un rechazo definitivo libera la solicitud. El borrador queda disponible para corregirlo.
      if (error instanceof ErrorApi && [400, 401, 403, 404, 409, 422, 429].includes(error.status)) {
        await retirarSolicitud(registro, false);
        setPending(undefined);
        throw error;
      }
      // Si se pierde la respuesta, el servidor podría haber confirmado la venta.
      setStatus("unknown");
      throw new Error("No se pudo confirmar la respuesta. Consulta la solicitud antes de reintentar.", { cause: error });
    }
    try { return finish(registro, resultado); }
    catch {
      setStatus("unknown");
      throw new Error("El servidor respondió. Consulta la solicitud para terminar de revisar su resultado.");
    }
  }

  // Abre la confirmación de identidad para las correcciones que la necesitan. La comprobación de permisos se completa en el servidor.
  async function authorize(registro: SolicitudPendiente) {
    if (!practice && await requiereConfirmarIdentidad(registro.command, ruta))
      await new Promise<void>((resolve, reject) => setApproval({ record: registro, resolve, reject }));
  }

  async function execute(entrada: CommandInput, borrador?: MarcaBorrador) {
    if (readOnly && entrada.kind !== "close-cash") throw new Error("Activa un plan para registrar operaciones nuevas.");
    if (!ready) throw new Error("Espera a que se abra el registro local.");

    // Este ID identifica un intento de venta. Se reutiliza si hay que consultar o reenviar la solicitud.
    const registro = {
      scope,
      command: { ...entrada, operationId: crypto.randomUUID() },
      draft: borrador
    };

    setBusy(true);
    setNotice("");
    try {
      // Antes de hacer otro envío, hay que resolver el que esté pendiente para este negocio.
      const existing = await consultarSolicitudPendiente(scope);
      if (existing) {
        setPending(existing);
        throw new Error("Resuelve primero la solicitud pendiente de este negocio.");
      }
      await authorize(registro);
      // Reserva el intento en el navegador antes de comunicarlo a la API.
      const claimed = await reservarSolicitud(registro);
      setPending(claimed);
      setStatus("unknown");
      // Otra pestaña pudo reservar una solicitud durante la revisión.
      if (claimed.command.operationId !== registro.command.operationId)
        throw new Error("Resuelve primero la solicitud pendiente de este negocio.");
      return await send(registro);
    }
    finally { setBusy(false); }
  }

  // Consulta el resultado en el servidor. Si el servidor responde que todavía no tiene ese registro, se habilita la opción de reintentar.
  async function inspect(registro: SolicitudPendiente) {
    setBusy(true);
    setNotice("");
    setStatus("unknown");
    try {
      const resultado = await get<CommandResult>(ruta + "/commands/" + registro.command.operationId);
      finish(registro, resultado);
      setNotice(nombreComprobante(resultado.kind) + " confirmada.");
    } catch (error) {
      if (error instanceof ErrorApi && error.status === 404) {
        setStatus("missing");
        setNotice("El servidor aún no registra esa operación. Puedes reintentar la misma solicitud.");
      } else setNotice("No se pudo consultar la solicitud. Comprueba tu conexión e inténtalo de nuevo.");
    } finally { setBusy(false); }
  }

  // Comprueba que siga pendiente ese intento y reenvía la misma solicitud. El servidor puede reconocerla por su identificador.
  async function retry(registro: SolicitudPendiente) {
    setBusy(true);
    try {
      const latest = await consultarSolicitudPendiente(scope);
      if (latest?.command.operationId !== registro.command.operationId) {
        setPending(latest);
        setNotice("La solicitud local cambió. Actualiza su estado antes de continuar.");
        return;
      }
      await authorize(registro);
      const resultado = await send(registro);
      setNotice(nombreComprobante(resultado.kind) + " confirmada.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "No se pudo reintentar."); }
    finally { setBusy(false); }
  }

  return <Context.Provider value={{ path: ruta, scope, businessId, practice, revision, ready, busy: procesando, pending, confirmation, execute, showDocument, readOnly, staffRole }}>
    {obtenerAprobacion && <ConfirmarIdentidad key={obtenerAprobacion.record.command.operationId} title={obtenerAprobacion.record.command.kind === "configure-business" ? "Autorizar reglas del negocio" : "Autorizar corrección"}
      effect={efectoCorreccion(businessName, obtenerAprobacion.record.command)}
      request={{ id: obtenerAprobacion.record.command.operationId, purpose: "correction", businessId,
        command: obtenerAprobacion.record.command, reason: obtenerAprobacion.record.command.note }}
      done={() => { obtenerAprobacion.resolve(); setApproval(undefined); }}
      cancel={() => { obtenerAprobacion.reject(new Error("La corrección se canceló.")); setApproval(undefined); }} />}
    {pending && <div className="pending-box">
      <strong>{acknowledging ? "Operación guardada. Cerrando el registro…" :
        procesando ? "Consultando operación…" : "Solicitud pendiente de " + nombreComprobante(pending.command.kind).toLowerCase()}</strong>
      <span>{pending.command.operationId}</span>
      <div className="inline-actions">
        <Boton variant="secondary" disabled={procesando || acknowledging} onClick={() => void inspect(pending)}>Consultar estado</Boton>
        {estado === "missing" && <Boton disabled={procesando || acknowledging} onClick={() => void retry(pending)}>Reintentar solicitud</Boton>}
      </div>
    </div>}
    {notice && <Aviso>{notice}</Aviso>}
    {children}
  </Context.Provider>;
}

export function useComercio() {
  const valor = useContext(Context);
  if (!valor) throw new Error("La pantalla requiere un negocio activo.");
  return valor;
}

// Vincula cada lectura a la ruta y a la revisión del negocio. Al confirmar una operación, las consultas pueden actualizar sus datos.
export function useDatosComerciales<T>(relative: string | null) {
  const { path: ruta, revision } = useComercio();
  const resource = relative === null ? null : ruta + relative;
  const [refresh, setRefresh] = useState(0);
  const key = resource + "@" + revision + ":" + refresh;
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    if (resource === null) return;
    const abort = new AbortController();
    void get<T>(resource, abort.signal).then((data) => {
      if (!abort.signal.aborted) setState({ key, data });
    }).catch((error: unknown) => {
      if (!abort.signal.aborted) setState({ key, error: error instanceof Error ? error.message : "No se pudo consultar." });
    });
    return () => abort.abort();
  }, [key, resource]);
  return { ...(state?.key === key ? state : {}), reload: () => setRefresh((valor) => valor + 1) };
}
