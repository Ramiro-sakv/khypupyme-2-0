// Reúne protección del negocio, auditoría y recuperación de bajas en curso. Muestra los requisitos que hay que resolver antes de iniciar una baja.

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ErrorApi, change, get } from "../infraestructura/clienteApi";
import type { components } from "../api/schema";
import type { PerfilNegocio } from "../negocios/modelos";
import { useComercio, useDatosComerciales } from "../operaciones/ContextoComercial";
import { EstadoCarga, Paginacion } from "../operaciones/ControlesComerciales";
import { ExportarRegistros } from "../comprobantes/ExportarRegistros";
import { nombreComprobante, timestamp } from "../operaciones/modelos";
import type { CommandResult, Page } from "../operaciones/modelos";
import { limpiarAmbitoPractica, bloquearPorBaja, desbloquearPorBaja, bajaBloqueada } from "../operaciones/almacenLocal";
import { Aviso, Boton, Tarjeta, CampoTexto } from "../interfaz/Controles";
import { ConfirmarIdentidad, rutaSeguridad } from "./ConfirmarIdentidad";

type Job = components["schemas"]["BusinessDeletionInfo"];
type Audit = components["schemas"]["AuditInfo"];
const jobsPath = rutaSeguridad + "/businesses";

export function ProtegerNegocio({ profile, onRemoved }: { profile: PerfilNegocio; onRemoved: (message: string) => void }) {
  const [removal, setRemoval] = useState(false);
  const [audit, setAudit] = useState(false);
  return <>
    <Tarjeta>
      <h2>Registros y seguridad</h2>
      <div className="inline-actions"><ExportarRegistros /><Boton variant="secondary" onClick={() => setAudit(!audit)}>
        {audit ? "Ocultar auditoría" : "Ver auditoría"}</Boton></div>
      {audit && <ListaAuditoria />}
    </Tarjeta>
    <Tarjeta>
      <h2>Eliminar negocio</h2>
      <p>El borrado definitivo incluye inventario, clientes, operaciones, comprobantes y la práctica de este negocio.</p>
      {!removal && <Boton variant="secondary" onClick={() => setRemoval(true)}>Eliminar {profile.name}</Boton>}
      {removal && <FormularioBaja profile={profile} hide={() => setRemoval(false)} onRemoved={onRemoved} />}
    </Tarjeta>
  </>;
}

// Conserva el paso y la confirmación del flujo. La operación debe corresponder al negocio cuyo nombre se muestra.
function FormularioBaja({ profile, hide, onRemoved }: { profile: PerfilNegocio; hide: () => void; onRemoved: (message: string) => void }) {
  const workspace = useComercio();
  const ruta = jobsPath + "/" + profile.id;
  const [id, setId] = useState(() => crypto.randomUUID());
  const [nombre, setName] = useState("");
  const [codigo, setCode] = useState("");
  const [verified, setVerified] = useState(false);
  const [prompt, setPrompt] = useState(false);
  const [sent, setSent] = useState(false);
  const [procesando, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [frozen, setFrozen] = useState(false);
  // Consulta si faltan reconocer resultados comerciales. La baja no debe empezar mientras todavía se tenga que resolver una operación incierta.
  const pending = useDatosComerciales<CommandResult[]>(workspace.pending ? null : "/unconfirmed");
  const blocked = !workspace.ready || !!workspace.pending || !pending.data || pending.data.length > 0 || workspace.busy;

  useEffect(() => {
    let actual = true;
    void bajaBloqueada(workspace.scope).then((valor) => { if (actual) setFrozen(valor); }).catch(() => undefined);
    return () => { actual = false; };
  }, [workspace.scope]);

  async function run(action: () => Promise<void>) {
    setError("");
    setBusy(true);
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "No se pudo completar la solicitud."); }
    finally { setBusy(false); }
  }

  async function confirm() {
    const sandbox = localStorage.getItem("khypupyme2-practice:" + workspace.scope);
    const practiceScope = sandbox && workspace.scope.split(":")[0] + ":" + sandbox;
    await bloquearPorBaja(workspace.scope);
    setFrozen(true);
    try { if (practiceScope) await bloquearPorBaja(practiceScope); }
    catch (failure) { await desbloquearPorBaja(workspace.scope); setFrozen(false); throw failure; }
    try { await change<Job>(ruta + "/confirm", "POST", { id, name: nombre, code: codigo }); }
    catch (failure) {
      if (failure instanceof ErrorApi && failure.status < 500) {
        await desbloquearPorBaja(workspace.scope);
        if (practiceScope) await desbloquearPorBaja(practiceScope);
        setFrozen(false);
        throw failure;
      }
      const found = await get<Job>(ruta).catch(() => undefined);
      if (!found) throw new Error("La confirmación quedó sin respuesta. Consulta el estado o vuelve a confirmar antes de continuar.", { cause: failure });
    }
    try {
      const resultado = await change<Job>(ruta + "/resume", "POST");
      if (resultado.state !== "completed") throw new Error("Limpieza pendiente.");
      await limpiarNegociosEliminados(workspace.scope.split(":")[0], resultado);
      onRemoved("Negocio eliminado.");
    } catch {
      onRemoved("El borrado quedó pendiente. Puedes reanudarlo desde Mis negocios.");
    }
  }

  function submit(evento: FormEvent) {
    evento.preventDefault();
    if (procesando || blocked || nombre !== profile.name) return;
    if (!verified) { setPrompt(true); return; }
    if (!sent) void run(async () => { await change(ruta + "/code", "POST", { id, name: nombre }); setSent(true); });
    else void run(confirm);
  }

  return <>
    {workspace.pending && <Aviso>Consulta primero la solicitud pendiente en la parte superior.</Aviso>}
    {pending.error && <EstadoCarga {...pending} />}
    {!!pending.data?.length && <div><p>Operaciones que quedaron por revisar</p><ul>
      {pending.data.map((elemento) => <li key={elemento.operationId}>{nombreComprobante(elemento.kind)} · {elemento.entityId}
        <Boton variant="plain" disabled={procesando || !!workspace.pending} onClick={() => void run(async () => {
          const resultado = await get<CommandResult>(workspace.path + "/commands/" + elemento.operationId);
          if (resultado.entityId !== elemento.entityId || resultado.operationId !== elemento.operationId) throw new Error("El resultado no coincide.");
          await change(workspace.path + "/commands/" + elemento.operationId + "/ack", "POST");
          pending.reload();
        })}>Marcar resultado revisado</Boton></li>)}
    </ul></div>}
    {error && <Aviso tone="error">{error}</Aviso>}
    <form className="account-form" onSubmit={submit}>
      <CampoTexto label="Nombre exacto del negocio" required maxLength={100} value={nombre} readOnly={verified}
        onChange={(evento) => setName(evento.target.value)} />
      {sent && <CampoTexto label="Código de eliminación" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{5}"
        maxLength={5} value={codigo} onChange={(evento) => setCode(evento.target.value)} />}
      <div className="inline-actions">
        <Boton type="submit" disabled={procesando || blocked || nombre !== profile.name}>{sent ? "Confirmar borrado definitivo" :
          verified ? "Enviar código de eliminación" : "Confirmar identidad para borrar"}</Boton>
        {(sent || verified || frozen) && <Boton variant="plain" disabled={procesando} onClick={() => void run(async () => {
          const found = await get<Job>(ruta).catch((failure: unknown) => {
            if (failure instanceof ErrorApi && failure.status === 404) return undefined;
            throw failure;
          });
          if (found) { onRemoved("Consulta la limpieza desde Mis negocios."); return; }
          await desbloquearPorBaja(workspace.scope);
          const sandbox = localStorage.getItem("khypupyme2-practice:" + workspace.scope);
          if (sandbox) await desbloquearPorBaja(workspace.scope.split(":")[0] + ":" + sandbox);
          setFrozen(false); setId(crypto.randomUUID()); setVerified(false); setSent(false); setCode("");
        })}>{frozen ? "Consultar estado del borrado" : "Solicitar una confirmación nueva"}</Boton>}
        <Boton variant="secondary" disabled={procesando} onClick={hide}>Cerrar</Boton>
      </div>
    </form>
    {prompt && <ConfirmarIdentidad title="Confirma tu identidad" effect={"Eliminar " + profile.name + " · Se enviará un código a tu correo."}
      request={{ id, purpose: "delete-business", businessId: profile.id, name: nombre }}
      done={() => { setPrompt(false); setVerified(true); }} cancel={() => setPrompt(false)} />}
  </>;
}

export function BajasPendientes({ accountId }: { accountId: string }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [procesando, setBusy] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    void get<Job[]>(jobsPath, abort.signal).then(setJobs).catch((failure: unknown) => {
      if (!abort.signal.aborted) setError(failure instanceof Error ? failure.message : "No se pudo consultar el borrado.");
    });
    return () => abort.abort();
  }, []);

  // Continúa el trabajo registrado cuando una baja se interrumpió. La API mantiene el avance y valida de nuevo el acceso.
  async function resume(job: Job) {
    setBusy(true);
    setError("");
    try {
      const done = await change<Job>(jobsPath + "/" + job.businessId + "/resume", "POST");
      if (done.state !== "completed") throw new Error("La limpieza sigue pendiente.");
      await limpiarNegociosEliminados(accountId, done);
      setJobs((valor) => valor.filter((elemento) => elemento.businessId !== job.businessId));
      setNotice("Negocio eliminado.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "La limpieza sigue pendiente."); }
    finally { setBusy(false); }
  }

  if (!jobs.length && !error && !notice) return null;
  return <Tarjeta><h2>Limpieza de negocios</h2>
    {jobs.map((job) => <div className="inline-actions" key={job.businessId}><p>{job.name} · Borrado pendiente</p>
      <Boton disabled={procesando} onClick={() => void resume(job)}>Reanudar eliminación</Boton></div>)}
    {notice && <Aviso tone="success">{notice}</Aviso>}
    {error && <Aviso tone="error">{error}</Aviso>}
  </Tarjeta>;
}

async function limpiarNegociosEliminados(accountId: string, job: Job) {
  const scope = accountId + ":" + job.businessId;
  await limpiarAmbitoPractica(scope);
  if (job.sandboxId) await limpiarAmbitoPractica(accountId + ":" + job.sandboxId);
  const practice = "khypupyme2-practice:" + scope;
  localStorage.removeItem(practice);
  sessionStorage.removeItem(practice);
}

// Consulta el historial de correcciones para mostrar qué acción se hizo y el motivo que quedó registrado.
function ListaAuditoria() {
  const [pagina, setPage] = useState(1);
  const resultado = useDatosComerciales<Page<Audit>>("/audit?page=" + pagina);
  return <section><h3>Auditoría de correcciones</h3>
    {!resultado.data && <EstadoCarga {...resultado} />}
    {resultado.data?.items.length === 0 && <p>Todavía no hay correcciones registradas.</p>}
    <ul className="plan-history">{resultado.data?.items.map((elemento) => <li key={elemento.operationId}>
      <div><strong>{nombreComprobante(elemento.kind)}</strong><small>{timestamp(elemento.at)} · {elemento.reason}</small>
        <small>Registro {elemento.entityId} · Titular {elemento.accountId}</small></div>
    </li>)}</ul>
    <Paginacion index={pagina} hasMore={resultado.data?.hasMore} onChange={setPage} />
  </section>;
}
