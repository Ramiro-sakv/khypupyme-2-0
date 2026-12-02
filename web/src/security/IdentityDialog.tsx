// Solicita al titular confirmar su identidad para una acción protegida. El detalle visible ayuda a revisar el efecto antes de autorizarlo.

import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { change, get } from "../api/client";
import type { components } from "../api/schema";
import { Alert, Button, TextField } from "../ui/Primitives";

type Methods = components["schemas"]["SecurityMethods"];
type Reply = components["schemas"]["ProofResult"];
// Define el contexto de la acción. La contraseña y el código pertenecen a la captura del diálogo y se incluyen solo cuando se solicitan.
export type ProofRequest = Omit<components["schemas"]["ProofInput"], "password" | "code" | "sendCode">;
export const securityPath = "/api/v1/security";

export function IdentityDialog({ request, title, effect, done, cancel }: {
  request: ProofRequest; title: string; effect: string; done: () => void; cancel: () => void;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [methods, setMethods] = useState<Methods>();
  const [reason, setReason] = useState(request.reason ?? "");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    panel.current?.showModal();
    const controller = new AbortController();
    void get<Methods>(securityPath + "/methods", controller.signal).then(setMethods).catch((failure: unknown) => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "No se pudo consultar cómo confirmar tu identidad.");
    });
    return () => controller.abort();
  }, []);

  // La pantalla envía la confirmación al servidor y continúa la acción solo según el resultado de esa comprobación.
  async function confirm(sendCode: boolean) {
    if (!methods?.email || busy) return;
    setBusy(true);
    setError("");
    try {
      const input = { ...request, reason: request.purpose === "correction" ? reason : undefined,
        ...(sendCode ? { sendCode: true } : { code }) };
      const result = await change<Reply>(securityPath + "/proof", "POST", input);
      setCode("");
      if (result.stage === "approved") done();
      else setSent(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo confirmar tu identidad.");
    } finally { setBusy(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    void confirm(!sent);
  }

  return <dialog ref={panel} className="review-dialog security-dialog" aria-labelledby={titleId}
    onCancel={(event) => { event.preventDefault(); if (!busy) cancel(); }}>
    <div className="review-heading"><h2 id={titleId}>{title}</h2></div>
    <div className="review-content">
      <p>{effect}</p>
      <form className="account-form" autoComplete="off" onSubmit={submit}>
        {request.purpose === "correction" && <TextField label="Motivo de la corrección" required maxLength={240} value={reason}
          readOnly={sent} onChange={(event) => setReason(event.target.value)} />}
        {sent && ["localhost", "127.0.0.1"].includes(window.location.hostname) &&
          <p className="muted">En desarrollo, el mensaje aparece en el buzón local de KhypuPyme.</p>}
        {sent && <TextField label="Código de identidad" hint="Escribe o pega los cinco dígitos del mensaje." inputMode="numeric" autoComplete="off"
          required pattern="[0-9]{5}" value={code} onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, ""))} maxLength={5} />}
        {methods && !methods.email && <Alert tone="error">El correo de verificación todavía requiere configuración.</Alert>}
        {error && <Alert tone="error">{error}</Alert>}
        <div className="inline-actions"><Button variant="secondary" disabled={busy} onClick={cancel}>Cancelar</Button>
          {sent && <Button variant="secondary" disabled={busy} onClick={() => void confirm(true)}>Reenviar código</Button>}
          <Button type="submit" disabled={busy || !methods?.email}>
            {sent ? "Confirmar identidad" : "Enviarme un código de identidad"}</Button></div>
      </form>
    </div>
  </dialog>;
}
