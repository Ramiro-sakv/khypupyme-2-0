// Ofrece cerrar sesiones y solicitar la baja de cuenta. Cuando una acción termina la sesión, actualiza el acceso de la interfaz.

import { useId, useState } from "react";
import { change } from "../infraestructura/clienteApi";
import { Aviso, Boton, Tarjeta } from "../interfaz/Controles";
import { ConfirmarIdentidad, rutaSeguridad } from "./ConfirmarIdentidad";
import { pendientesPorCuenta } from "../operaciones/almacenLocal";

export function ProtegerCuenta({ accountId, ended }: { accountId: string; ended: (notice: string) => void }) {
  const [visible, setVisible] = useState(false);
  const [reviewingDeletion, setReviewingDeletion] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const deletionNotice = useId();
  const [proof, setProof] = useState<{ id: string; purpose: "delete-account" | "revoke-sessions" }>();
  const [error, setError] = useState("");
  const [procesando, setBusy] = useState(false);

  async function complete() {
    if (!proof) return;
    const { id, purpose } = proof;
    setProof(undefined);
    setError("");
    setBusy(true);
    try {
      if (purpose === "delete-account" && await pendientesPorCuenta(accountId))
        throw new Error("Consulta las solicitudes pendientes de tus negocios antes de solicitar la baja.");
      await change(rutaSeguridad + "/account/" + (purpose === "delete-account" ? "request-deletion" : "revoke"), "POST", { id });
      ended(purpose === "delete-account" ? "Solicitud de eliminación registrada. Se cerraron tus sesiones." : "Se cerraron todas las sesiones.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo completar la solicitud.");
    } finally { setBusy(false); }
  }

  function closeDeletionNotice() {
    setReviewingDeletion(false);
    setAcknowledged(false);
  }

  if (!visible) return <Boton variant="secondary" onClick={() => setVisible(true)}>Seguridad de cuenta</Boton>;
  return <>
    <Tarjeta>
      <h2>Seguridad de cuenta</h2>
      <p>Administra tus sesiones y la baja de tu cuenta.</p>
      <div className="inline-actions">
        <Boton variant="plain" disabled={procesando} onClick={() => { closeDeletionNotice(); setVisible(false); }}>Cerrar panel</Boton>
        <Boton variant="secondary" disabled={procesando} onClick={() => setProof({ id: crypto.randomUUID(), purpose: "revoke-sessions" })}>
          Cerrar todas las sesiones</Boton>
        <Boton variant="secondary" disabled={procesando} aria-expanded={reviewingDeletion} aria-controls={deletionNotice}
          onClick={() => reviewingDeletion ? closeDeletionNotice() : setReviewingDeletion(true)}>
          Revisar baja de cuenta</Boton>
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
          <input type="checkbox" checked={acknowledged} disabled={procesando} onChange={(evento) => setAcknowledged(evento.target.checked)} />
          Entiendo que perderé el acceso a mis negocios y registros.
        </label>
        <div className="inline-actions">
          <Boton variant="secondary" disabled={procesando} onClick={closeDeletionNotice}>Conservar mi cuenta</Boton>
          <Boton disabled={procesando || !acknowledged} onClick={() => setProof({ id: crypto.randomUUID(), purpose: "delete-account" })}>
            Continuar con la solicitud
          </Boton>
        </div>
      </section>
      {error && <Aviso tone="error">{error}</Aviso>}
    </Tarjeta>
    {proof && <ConfirmarIdentidad request={proof} title="Confirma tu identidad"
      effect={proof.purpose === "delete-account" ? "Al confirmar tu identidad se registrará la solicitud, se cerrarán todas tus sesiones y perderás el acceso a tus negocios." :
        "Se cerrarán las sesiones web y las sesiones de las aplicaciones instaladas."}
      done={() => void complete()} cancel={() => setProof(undefined)} />}
  </>;
}
