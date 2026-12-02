// Ofrece cerrar sesiones y solicitar la baja de cuenta. Cuando una acción termina la sesión, actualiza el acceso de la interfaz.

import { useId, useState } from "react";
import { change } from "../api/client";
import { Alert, Button, Card } from "../ui/Primitives";
import { IdentityDialog, securityPath } from "./IdentityDialog";
import { pendingForAccount } from "../commerce/storage";

export function AccountProtection({ accountId, ended }: { accountId: string; ended: (notice: string) => void }) {
  const [visible, setVisible] = useState(false);
  const [reviewingDeletion, setReviewingDeletion] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const deletionNotice = useId();
  const [proof, setProof] = useState<{ id: string; purpose: "delete-account" | "revoke-sessions" }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function complete() {
    if (!proof) return;
    const { id, purpose } = proof;
    setProof(undefined);
    setError("");
    setBusy(true);
    try {
      if (purpose === "delete-account" && await pendingForAccount(accountId))
        throw new Error("Consulta las solicitudes pendientes de tus negocios antes de solicitar la baja.");
      await change(securityPath + "/account/" + (purpose === "delete-account" ? "request-deletion" : "revoke"), "POST", { id });
      ended(purpose === "delete-account" ? "Solicitud de eliminación registrada. Se cerraron tus sesiones." : "Se cerraron todas las sesiones.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo completar la solicitud.");
    } finally { setBusy(false); }
  }

  function closeDeletionNotice() {
    setReviewingDeletion(false);
    setAcknowledged(false);
  }

  if (!visible) return <Button variant="secondary" onClick={() => setVisible(true)}>Seguridad de cuenta</Button>;
  return <>
    <Card>
      <h2>Seguridad de cuenta</h2>
      <p>Administra tus sesiones y la baja de tu cuenta.</p>
      <div className="inline-actions">
        <Button variant="plain" disabled={busy} onClick={() => { closeDeletionNotice(); setVisible(false); }}>Cerrar panel</Button>
        <Button variant="secondary" disabled={busy} onClick={() => setProof({ id: crypto.randomUUID(), purpose: "revoke-sessions" })}>
          Cerrar todas las sesiones</Button>
        <Button variant="secondary" disabled={busy} aria-expanded={reviewingDeletion} aria-controls={deletionNotice}
          onClick={() => reviewingDeletion ? closeDeletionNotice() : setReviewingDeletion(true)}>
          Revisar baja de cuenta</Button>
      </div>
      <section id={deletionNotice} hidden={!reviewingDeletion} className="account-deletion-notice"
        aria-labelledby={deletionNotice + "-title"}>
        <h3 id={deletionNotice + "-title"}>Qué perderás al solicitar la baja</h3>
        <ul>
          <li>Se cerrarán tus sesiones en el navegador, Android y Windows. Perderás el acceso a todos tus negocios, sus ventas, inventario, Caja y comprobantes.</li>
          <li>La solicitud suspende el acceso de inmediato. Los registros se conservan al registrar la solicitud. La aplicación no ofrece una opción para revertir la baja desde tu cuenta.</li>
          <li>Antes de continuar, exporta los registros de cada negocio y guarda los PDF que necesites. Podrás consultar los archivos guardados fuera de la app.</li>
        </ul>
        <label className="trade-check">
          <input type="checkbox" checked={acknowledged} disabled={busy} onChange={(event) => setAcknowledged(event.target.checked)} />
          Entiendo que perderé el acceso a mis negocios y registros.
        </label>
        <div className="inline-actions">
          <Button variant="secondary" disabled={busy} onClick={closeDeletionNotice}>Conservar mi cuenta</Button>
          <Button disabled={busy || !acknowledged} onClick={() => setProof({ id: crypto.randomUUID(), purpose: "delete-account" })}>
            Continuar con la solicitud
          </Button>
        </div>
      </section>
      {error && <Alert tone="error">{error}</Alert>}
    </Card>
    {proof && <IdentityDialog request={proof} title="Confirma tu identidad"
      effect={proof.purpose === "delete-account" ? "Al confirmar tu identidad se registrará la solicitud, se cerrarán todas tus sesiones y perderás el acceso a tus negocios." :
        "Se cerrarán las sesiones web y las sesiones de las aplicaciones instaladas."}
      done={() => void complete()} cancel={() => setProof(undefined)} />}
  </>;
}
