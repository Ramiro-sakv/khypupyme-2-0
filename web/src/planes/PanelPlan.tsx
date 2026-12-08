// Muestra los planes y el pago de demostración. Cada intento usa una tarjeta de ejemplo y el estado registrado por la API.

import { useState } from "react";
import { change } from "../infraestructura/clienteApi";
import type { components } from "../api/schema";
import { temaRubro } from "../rubros/perfiles/temas";
import type { PerfilNegocio } from "../negocios/modelos";
import { bob, timestamp } from "../operaciones/modelos";
import { Icono } from "../interfaz/Icono";
import { Aviso, Boton, Tarjeta } from "../interfaz/Controles";
import type { PlanStatus } from "./AccesoPlan";
import planPhoto from "../assets/planes-khypupyme.jpg";

type Plan = components["schemas"]["PlanOption"];
type Payment = components["schemas"]["PaymentInfo"];
const outcomes: Record<string, string> = {
  pending: "Pago pendiente", approved: "Pago aprobado", declined: "Tarjeta rechazada",
  cancelled: "Pago cancelado", expired: "Intento vencido", refunded: "Pago reembolsado",
};
const period = (plan: Plan) => plan.months ? plan.months + " meses calendario" : plan.days + " días";
const cardLabel = (card: Payment["card"]) => card.brand + " · •••• " + card.lastFour;
const terminalMessage: Record<string, string> = {
  approved: "El pase se acreditó a este negocio.", declined: "Puedes iniciar otro intento con una tarjeta de demostración distinta.",
  cancelled: "Puedes volver a elegir un pase.", expired: "Genera un intento nuevo para continuar.", refunded: "Se retiró el tiempo restante de este pase.",
};

export function PanelPlan({ business: negocio, path: ruta, status: estado, error, reload, back, enter, changed }: {
  business: PerfilNegocio; path: string; status?: PlanStatus; error: string; reload: () => void;
  back: () => void; enter: () => void; changed: () => void;
}) {
  const [step, setStep] = useState<"plan" | "review" | "checkout">("plan");
  const [planId, setPlanId] = useState("");
  const [cardId, setCardId] = useState("");
  const [attemptId, setAttemptId] = useState("");
  const [resultado, setResult] = useState<Payment>();
  const [refund, setRefund] = useState("");
  const [trialReview, setTrialReview] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [procesando, setBusy] = useState(false);
  const theme = temaRubro(negocio.industry);
  const plan = estado?.plans.find((option) => option.id === planId);
  const recent = estado?.payments[0];
  // Localiza intentos pendientes para que el usuario pueda continuar uno después de recargar la aplicación.
  const pending = estado?.payments.find((elemento) => elemento.state === "pending");
  const persisted = estado?.payments.find((elemento) => elemento.id === resultado?.id);
  const latest = resultado && (!persisted || (persisted.state === "pending" && resultado.state !== "pending")) ? resultado : persisted ?? recent;
  const actual = pending && (pending.id !== latest?.id || latest?.state === "pending") ? pending : latest;
  const active = !!estado?.active && !error;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setFailure("");
    setMessage("");
    try { await action(); }
    catch (failure) {
      setFailure(failure instanceof Error ? failure.message : "No se pudo confirmar el intento. Consulta el estado antes de repetir.");
      reload();
    } finally { setBusy(false); }
  }

  // Conserva el identificador del intento al enviarlo. Si la respuesta se pierde, se puede recuperar el mismo intento desde el panel.
  function begin() {
    if (!plan || !cardId) return;
    const id = attemptId || crypto.randomUUID();
    setAttemptId(id);
    void run(async () => {
      setResult(await change<Payment>(ruta + "/attempts", "POST", { id, planId, cardId }));
      setStep("plan");
      changed();
    });
  }

  // Pide al servidor pasar el intento a otro estado y actualiza el panel con el resultado devuelto.
  function transition(payment: Payment, action: string) {
    void run(async () => {
      const actualizado = await change<Payment>(ruta + "/attempts/" + payment.id, "POST", { action });
      setResult(actualizado);
      setRefund("");
      changed();
    });
  }

  return <section className="plan-page" style={theme.style}>
    <header className="plan-banner">
      <span className="plan-business-icon"><Icono name={theme.icon} /></span>
      <div><span className="plan-demo">Demostración · Sin cargos</span><h1>Plan de {negocio.name}</h1>
        <p>{active && estado?.accessUntil ? "Acceso vigente hasta " + timestamp(estado.accessUntil) :
          estado?.accessUntil ? "Último vencimiento · " + timestamp(estado.accessUntil) : "Elige el acceso para este negocio."}</p>
      </div>
      <img className="plan-photo" src={planPhoto} alt="" />
    </header>
    <div className="inline-actions plan-navigation">
      <Boton icon="back" variant="secondary" onClick={back}>Volver a mis negocios</Boton>
      <Boton variant="secondary" onClick={enter}>{active ? "Ir al negocio" : "Entrar en modo de consulta"}</Boton>
    </div>
    {error && <Tarjeta><Aviso tone="error">{error}</Aviso><Boton variant="secondary" onClick={reload}>Reintentar</Boton></Tarjeta>}
    {(!estado && !error) && <p role="status">Consultando vigencia y pases…</p>}
    {message && <Aviso tone="success">{message}</Aviso>}
    {failure && <Aviso tone="error">{failure}</Aviso>}
    {estado && !error && <>
      {actual && (actual.state === "pending" || step === "plan") && <Tarjeta className="plan-payment">
        <div className="page-heading"><h2>{outcomes[actual.state]}</h2><strong>{bob(actual.amountMinor)}</strong></div>
        <p>{actual.planName} · {cardLabel(actual.card)}</p>
        {actual.state === "pending" ? <>
          <p>Disponible hasta {timestamp(actual.expiresAt)}. El intento se puede recuperar al volver.</p>
          <div className="inline-actions">
            <Boton disabled={procesando} onClick={() => transition(actual, "confirm")}>Confirmar pago de prueba</Boton>
            <Boton variant="secondary" disabled={procesando} onClick={() => transition(actual, "cancel")}>Cancelar pago</Boton>
            <Boton variant="plain" disabled={procesando} onClick={() => transition(actual, "expire")}>Simular vencimiento</Boton>
          </div>
        </> : <p role="status">{terminalMessage[actual.state]}</p>}
      </Tarjeta>}
      {actual?.state !== "pending" && step === "plan" && <>
        <Tarjeta className="plan-trial">
          <div><h2>Prueba gratuita · 30 días</h2>
            <p>{estado.trialUntil ? "Activada hasta " + timestamp(estado.trialUntil) :
              estado.trialUsed ? "La cuenta ya usó su prueba." :
              !estado.firstBusiness ? "Disponible en el primer negocio de la cuenta." :
              !estado.emailVerified ? "Verifica tu correo para activar la prueba." : active ?
              "Disponible cuando termine tu acceso vigente." : "Una vez por cuenta, con correo verificado."}</p></div>
          <strong>{bob(0)}</strong>
          {estado.firstBusiness && !estado.trialUsed && estado.emailVerified && !active &&
            (trialReview ? <div className="inline-actions"><Boton variant="secondary" disabled={procesando} onClick={() => setTrialReview(false)}>Volver</Boton>
              <Boton disabled={procesando} onClick={() => void run(async () => {
                await change(ruta + "/trial", "POST");
                setTrialReview(false);
                setMessage("Prueba activada por 30 días.");
                changed();
              })}>Confirmar prueba gratuita</Boton></div> :
              <Boton disabled={procesando} onClick={() => setTrialReview(true)}>Activar prueba</Boton>)}
        </Tarjeta>
        <h2>Elige un pase</h2>
        <div className="plan-choices">
          {estado.plans.map((option) => <Tarjeta className={option.id === "1-year" ? "plan-option plan-option--annual" : "plan-option"} key={option.id}>
            <h3>{option.name}</h3>
            <strong className="plan-price">{bob(option.amountMinor)}</strong>
            {option.savingMinor > 0 && <span>Ahorra {bob(option.savingMinor)} frente a pases de 30 días</span>}
            <span>Vigencia estimada hasta {timestamp(option.estimatedEnd)}</span>
            <Boton variant="secondary" disabled={procesando} onClick={() => {
              setPlanId(option.id); setCardId(""); setAttemptId(""); setResult(undefined); setFailure(""); setStep("review");
            }}>Elegir {option.name}</Boton>
          </Tarjeta>)}
        </div>
        <p className="plan-note">Todos los pases habilitan las mismas herramientas. La renovación es manual por negocio.</p>
      </>}
      {actual?.state !== "pending" && plan && step !== "plan" && <Tarjeta className="plan-checkout">
        <div className="page-heading"><h2>{step === "review" ? "Revisar pase" : "Pago con tarjeta de demostración"}</h2>
          <strong>{bob(plan.amountMinor)}</strong></div>
        <dl className="business-summary">
          <dt>Negocio</dt><dd>{negocio.name}</dd><dt>Periodo</dt><dd>{period(plan)}</dd>
          <dt>Vigencia estimada hasta</dt><dd>{timestamp(plan.estimatedEnd)}</dd>
        </dl>
        {step === "checkout" && <fieldset className="demo-cards">
          <legend>Tarjetas de ejemplo</legend>
          {estado.cards.map((card) => <label className="demo-card" key={card.id}>
            <input type="radio" name="demo-card" value={card.id} checked={cardId === card.id}
              disabled={procesando || !!attemptId} onChange={() => setCardId(card.id)} />
            <span><strong>{cardLabel(card)}</strong><small>{card.testResult === "approved" ? "Prueba de aprobación" : "Prueba de rechazo"}</small></span>
          </label>)}
        </fieldset>}
        <div className="inline-actions">
          <Boton variant="secondary" disabled={procesando} onClick={() => {
            setAttemptId(""); setStep(step === "checkout" ? "review" : "plan");
          }}>Volver</Boton>
          {step === "review" ? <Boton onClick={() => setStep("checkout")}>Continuar al pago</Boton> :
            <Boton disabled={procesando || !cardId} onClick={begin}>Preparar pago de prueba</Boton>}
        </div>
      </Tarjeta>}
      {estado.payments.length > 0 && <Tarjeta>
        <h2>Historial de pagos de demostración</h2>
        <ul className="plan-history">
          {estado.payments.map((payment) => <li key={payment.id}>
            <div><strong>{payment.planName} · {bob(payment.amountMinor)}</strong><small>{outcomes[payment.state]} · {cardLabel(payment.card)}</small>
              {payment.accessUntil && payment.state === "approved" && <small>Vigente hasta {timestamp(payment.accessUntil)}</small>}</div>
            {payment.state === "approved" && (refund === payment.id ?
              <div className="inline-actions"><Boton variant="plain" disabled={procesando} onClick={() => setRefund("")}>Volver</Boton>
                <Boton disabled={procesando} onClick={() => transition(payment, "refund")}>Confirmar reembolso de prueba</Boton></div> :
              <Boton variant="secondary" disabled={procesando} onClick={() => setRefund(payment.id)}>Simular reembolso</Boton>)}
          </li>)}
        </ul>
      </Tarjeta>}
    </>}
  </section>;
}
