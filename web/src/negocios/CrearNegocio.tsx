// Asistente para crear un negocio. Separa elegir el rubro, completar su configuración y revisar la ficha antes de enviarla.

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { change } from "../infraestructura/clienteApi";
import { Icono } from "../interfaz/Icono";
import { Aviso, Boton, Tarjeta, CampoSeleccion, CampoTexto } from "../interfaz/Controles";
import { fotoRubro } from "../rubros/perfiles/fotos";
import { familiasRubros, temaRubro } from "../rubros/perfiles/temas";
import { GUIAS_RUBROS } from "../rubros/perfiles/guias";
import type { IdentificadorRubro } from "../rubros/perfiles/temas";
import { apiNegocios } from "./modelos";
import type { PerfilNegocio, IndustryOption } from "./modelos";

type Draft = { name: string; city: string; phone: string; timberUnits: string };

export function AltaNegocio({ industries, onCancel, onCreated }: {
  industries: IndustryOption[];
  onCancel: () => void;
  onCreated: (business: PerfilNegocio) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(1);
  const [industry, setIndustry] = useState<IndustryOption | null>(null);
  const [borrador, setDraft] = useState<Draft>({ name: "", city: "", phone: "", timberUnits: "imperial" });
  const [attemptId, setAttemptId] = useState(() => crypto.randomUUID());
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const theme = temaRubro(industry?.id ?? "");
  const guide = industry ? GUIAS_RUBROS[industry.id as IdentificadorRubro] : null;

  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [step]);

  // Modifica un dato del borrador mediante el nombre de su campo. Los otros valores escritos se conservan.
  function update(field: keyof Draft, valor: string) {
    setDraft((actual) => ({ ...actual, [field]: valor }));
    setAttemptId(crypto.randomUUID());
  }

  // Valida el paso actual. La petición de alta se reserva para el paso que confirma los datos revisados.
  async function submit(evento: FormEvent) {
    evento.preventDefault();
    if (!industry) return;
    if (step < 3) { setStep(step + 1); return; }
    setSending(true);
    setError("");
    try {
      const created = await change<PerfilNegocio>(apiNegocios, "POST", {
        id: attemptId, name: borrador.name, city: borrador.city, phone: borrador.phone, industry: industry.id,
        timberUnits: industry.id === "timber" ? borrador.timberUnits : null,
      });
      onCreated(created);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Comprueba tu conexión.");
    } finally {
      setSending(false);
    }
  }

  const photo = fotoRubro(industry?.id);

  return <div className="business-wizard" style={theme.style}>
    <Tarjeta>
      <ol className="wizard-steps">
        {["Rubro", "Configuración", "Revisión"].map((nombre, index) => (
          <li key={nombre} aria-current={step === index + 1 ? "step" : undefined}>{nombre}</li>
        ))}
      </ol>
      <header className="wizard-heading"><h1 ref={heading} tabIndex={-1}>Crear negocio</h1>
        <p>{step === 1 ? "Elige el rubro. Cada negocio tiene su propia caja, inventario e historial." :
          step === 2 ? "Completa los datos con los que identificarás este negocio." : "Revisa los datos antes de crear el negocio."}</p>
      </header>
      <form className="account-form" onSubmit={(evento) => void submit(evento)}>
        {step === 1 && <div className="wizard-choice">
          <fieldset className="wizard-families">
            <legend>Elige el tipo de negocio</legend>
            {familiasRubros.map(({ label, ids }) => <section key={label} className="wizard-family">
              <h2>{label}</h2>
              <div className="wizard-options">
                {ids.flatMap((id) => industries.filter((option) => option.id === id)).map((option) => {
                  const identity = temaRubro(option.id);
                  return <label className="wizard-option" style={identity.style} key={option.id}>
                    <span className="workspace-business-icon"><Icono name={identity.icon} /></span>
                    <span>{option.name}</span>
                    <input type="radio" name="industry" required checked={industry?.id === option.id} onChange={() => {
                      setIndustry(option);
                      setAttemptId(crypto.randomUUID());
                    }} />
                  </label>;
                })}
              </div>
            </section>)}
          </fieldset>
          <aside className="wizard-preview" aria-live="polite">
            {industry && guide ? <>
              {photo && <img className="wizard-preview-photo" src={photo} alt="" decoding="async" />}
              <span className="workspace-business-icon"><Icono name={theme.icon} /></span>
              <h2>{industry.name}</h2><p>{industry.description}</p>
              <ul>{guide.steps.slice(0, 3).map((stepText) => <li key={stepText}><Icono name="check" />{stepText}</li>)}</ul>
            </> : <p>Selecciona un rubro para ver sus herramientas.</p>}
          </aside>
        </div>}
        {step === 2 && <>
          <CampoTexto label="Nombre del negocio" required maxLength={100} value={borrador.name}
            onChange={(evento) => update("name", evento.target.value)} />
          <CampoTexto label="Ciudad (opcional)" maxLength={80} value={borrador.city}
            onChange={(evento) => update("city", evento.target.value)} />
          <CampoTexto label="Teléfono (opcional)" type="tel" maxLength={32} value={borrador.phone}
            onChange={(evento) => update("phone", evento.target.value)} />
          {industry?.id === "timber" && <CampoSeleccion label="Medidas de madera" value={borrador.timberUnits}
            onChange={(evento) => update("timberUnits", evento.target.value)}>
            <option value="imperial">Pulgadas y pies</option><option value="metric">Métrica</option>
          </CampoSeleccion>}
        </>}
        {step === 3 && <dl className="business-summary">
          <dt>Nombre</dt><dd>{borrador.name}</dd>
          <dt>Rubro fijo</dt><dd>{industry?.name}</dd>
          {borrador.city && <><dt>Ciudad</dt><dd>{borrador.city}</dd></>}
          {borrador.phone && <><dt>Teléfono</dt><dd>{borrador.phone}</dd></>}
          {industry?.id === "timber" && <><dt>Medidas</dt><dd>{borrador.timberUnits === "metric" ? "Métrica" : "Pulgadas y pies"}</dd></>}
          <dt>Moneda</dt><dd>BOB · Bolivianos</dd>
        </dl>}
        {error && <Aviso tone="error">{error}</Aviso>}
        <div className="inline-actions">
          <Boton variant="secondary" disabled={sending}
            onClick={() => step === 1 ? onCancel() : setStep(step - 1)}>{step === 1 ? "Cancelar" : "Atrás"}</Boton>
          <Boton type="submit" icon={step === 3 ? "check" : "arrow"} disabled={sending}>
            {sending ? "Guardando…" : step === 3 ? "Crear negocio" : "Continuar"}
          </Boton>
        </div>
      </form>
    </Tarjeta>
  </div>;
}
