// Solicita al titular confirmar su identidad para una acción protegida. El detalle visible ayuda a revisar el efecto antes de autorizarlo.

import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { change, get } from "../infraestructura/clienteApi";
import type { components } from "../api/schema";
import { Aviso, Boton, CampoTexto } from "../interfaz/Controles";

type Methods = components["schemas"]["SecurityMethods"];
type Reply = components["schemas"]["ProofResult"];
// Define el contexto de la acción. La contraseña y el código pertenecen a la captura del diálogo y se incluyen solo cuando se solicitan.
export type ProofRequest = Omit<components["schemas"]["ProofInput"], "password" | "code" | "sendCode">;
export const rutaSeguridad = "/api/v1/security";

export function ConfirmarIdentidad({ request: solicitud, title: titulo, effect, done, cancel }: {
  request: ProofRequest; title: string; effect: string; done: () => void; cancel: () => void;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [methods, setMethods] = useState<Methods>();
  const [motivo, setReason] = useState(solicitud.reason ?? "");
  const [codigo, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [procesando, setBusy] = useState(false);

  useEffect(() => {
    panel.current?.showModal();
    const controller = new AbortController();
    void get<Methods>(rutaSeguridad + "/methods", controller.signal).then(setMethods).catch((failure: unknown) => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "No se pudo consultar cómo confirmar tu identidad.");
    });
    return () => controller.abort();
  }, []);

  // La pantalla envía la confirmación al servidor y continúa la acción solo según el resultado de esa comprobación.
  async function confirm(sendCode: boolean) {
    if (!methods?.email || procesando) return;
    setBusy(true);
    setError("");
    try {
      const entrada = { ...solicitud, reason: solicitud.purpose === "correction" ? motivo : undefined,
        ...(sendCode ? { sendCode: true } : { code: codigo }) };
      const resultado = await change<Reply>(rutaSeguridad + "/proof", "POST", entrada);
      setCode("");
      if (resultado.stage === "approved") done();
      else setSent(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo confirmar tu identidad.");
    } finally { setBusy(false); }
  }
  function submit(evento: FormEvent) {
    evento.preventDefault();
    void confirm(!sent);
  }

  return <dialog ref={panel} className="review-dialog security-dialog" aria-labelledby={titleId}
    onCancel={(evento) => { evento.preventDefault(); if (!procesando) cancel(); }}>
    <div className="review-heading"><h2 id={titleId}>{titulo}</h2></div>
    <div className="review-content">
      <p>{effect}</p>
      <form className="account-form" autoComplete="off" onSubmit={submit}>
        {solicitud.purpose === "correction" && <CampoTexto label="Motivo de la corrección" required maxLength={240} value={motivo}
          readOnly={sent} onChange={(evento) => setReason(evento.target.value)} />}
        {sent && ["localhost", "127.0.0.1"].includes(window.location.hostname) &&
          <p className="muted">En desarrollo, el mensaje aparece en el buzón local de KhypuPyme.</p>}
        {sent && <CampoTexto label="Código de identidad" hint="Escribe o pega los cinco dígitos del mensaje." inputMode="numeric" autoComplete="off"
          required pattern="[0-9]{5}" value={codigo} onChange={(evento) => setCode(evento.target.value.replace(/[^0-9]/g, ""))} maxLength={5} />}
        {methods && !methods.email && <Aviso tone="error">El correo de verificación todavía requiere configuración.</Aviso>}
        {error && <Aviso tone="error">{error}</Aviso>}
        <div className="inline-actions"><Boton variant="secondary" disabled={procesando} onClick={cancel}>Cancelar</Boton>
          {sent && <Boton variant="secondary" disabled={procesando} onClick={() => void confirm(true)}>Reenviar código</Boton>}
          <Boton type="submit" disabled={procesando || !methods?.email}>
            {sent ? "Confirmar identidad" : "Enviarme un código de identidad"}</Boton></div>
      </form>
    </div>
  </dialog>;
}
