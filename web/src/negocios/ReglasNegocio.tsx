// Edita reglas del negocio como el medio de pago sugerido o los avisos de lotes. Sus valores afectan las condiciones que se ofrecen en formularios.

import { useState } from "react";
import { useComercio } from "../operaciones/ContextoComercial";
import { useFormularioComercial } from "../operaciones/ControlesComerciales";
import { rubroConMedidas } from "../rubros/perfiles/CamposProducto";
import { Aviso, Boton, Tarjeta, CampoSeleccion, CampoTexto } from "../interfaz/Controles";
import type { VistaArea } from "./EspacioNegocio";
import { operacionesPara } from "../rubros/perfiles/recorridos";
import { GUIAS_RUBROS } from "../rubros/perfiles/guias";
import type { IdentificadorRubro } from "../rubros/perfiles/temas";
import type { PerfilNegocio } from "./modelos";

export function ConfigurarOperacion({ profile, refresh, error }: {
  profile: PerfilNegocio; refresh: () => Promise<void>; error: string;
}) {
  const { policy } = profile;
  const [payment, setPayment] = useState(policy.defaultPayment);
  const [discount, setDiscount] = useState(String(policy.maxDiscountPercent));
  const [quoteDays, setQuoteDays] = useState(String(policy.quoteDays));
  const [lotDays, setLotDays] = useState(String(policy.lotAlertDays));
  const [credit, setCredit] = useState(policy.allowNewCredit);
  const [checking, setChecking] = useState(false);
  const formulario = useFormularioComercial();
  const { confirmation } = useComercio();
  const lots = rubroConMedidas(profile.industry);
  const changed = payment !== policy.defaultPayment || Number(discount) !== policy.maxDiscountPercent ||
    Number(quoteDays) !== policy.quoteDays || Number(lotDays) !== policy.lotAlertDays || credit !== policy.allowNewCredit;
  const blocked = formulario.blocked || checking;
  return <Tarjeta>
    <h2>Reglas de operación</h2>
    <p className="muted">Los cambios requieren confirmar tu identidad e indicar un motivo.</p>
    <form className="account-form" onSubmit={(evento) => {
      evento.preventDefault();
      if (blocked || !changed) return;
      void formulario.submit(() => ({
        kind: "configure-business",
        policy: { revision: policy.revision, defaultPayment: payment, maxDiscountPercent: Number(discount),
          quoteDays: Number(quoteDays), lotAlertDays: Number(lotDays), allowNewCredit: credit },
      }), () => undefined);
    }}>
      <CampoSeleccion label="Forma de pago inicial" value={payment} disabled={blocked}
        hint="Se propone al iniciar una compra o una venta." onChange={(evento) => setPayment(evento.target.value)}>
        <option value="cash">Efectivo</option><option value="qr">QR</option><option value="transfer">Transferencia</option>
      </CampoSeleccion>
      <CampoTexto label="Descuento máximo (%)" type="number" required min={0} max={100} step={1} value={discount} disabled={blocked}
        hint="Se aplica a ventas y cotizaciones nuevas." onChange={(evento) => setDiscount(evento.target.value)} />
      <CampoTexto label="Vigencia de nuevas cotizaciones (días)" type="number" required min={1} max={90} step={1}
        value={quoteDays} disabled={blocked} onChange={(evento) => setQuoteDays(evento.target.value)} />
      <CampoSeleccion label="Fiados nuevos" value={credit ? "enabled" : "disabled"} disabled={blocked}
        hint="Los saldos ya registrados se pueden seguir cobrando." onChange={(evento) => setCredit(evento.target.value === "enabled")}>
        <option value="enabled">Permitir</option><option value="disabled">Desactivar</option>
      </CampoSeleccion>
      {lots && <CampoTexto label="Avisar vencimientos con anticipación (días)" type="number" required min={1} max={90} step={1}
        value={lotDays} disabled={blocked} hint="Plazo de los avisos en Inicio e Inventario." onChange={(evento) => setLotDays(evento.target.value)} />}
      {formulario.error && <Aviso tone="error">{formulario.error}</Aviso>}
      {error && <Aviso tone="error">{error}</Aviso>}
      {!changed && !error && confirmation?.result.kind === "configure-business" && <Aviso tone="success">Reglas guardadas.</Aviso>}
      <div className="inline-actions">
        <Boton type="submit" icon="check" disabled={blocked || !changed}>{formulario.processing ? "Guardando…" : "Revisar y guardar reglas"}</Boton>
        <Boton variant="secondary" disabled={formulario.processing || checking} onClick={() => {
          setChecking(true);
          void refresh().finally(() => setChecking(false));
        }}>{checking ? "Consultando…" : "Consultar reglas guardadas"}</Boton>
      </div>
    </form>
  </Tarjeta>;
}

type IndustryShortcut = readonly [VistaArea, string, string?];
const coreShortcuts: Partial<Record<IdentificadorRubro, readonly IndustryShortcut[]>> = {
  timber: [["catalogo", "Existencias por medida"], ["cotizaciones", "Cotizar por pies tablares"]],
  convenience: [["ventas", "Venta con lector", "scan"], ["catalogo", "Reposición", "reorder"]],
  clothing: [["catalogo", "Modelos y variantes"], ["historial", "Buscar venta para cambio", "sales"]],
  appliances: [["series", "Series, garantía e inspección"], ["compras", "Recibir equipos"]],
};

// Agrupa accesos a controles especializados según el rubro del negocio.
export function ConfigurarRubro({ industry, navigate }: {
  industry: string; navigate: (view: VistaArea, focus?: string) => void;
}) {
  const id = industry as IdentificadorRubro;
  const guide = GUIAS_RUBROS[id];
  if (!guide) return null;
  const links: readonly IndustryShortcut[] = operacionesPara(id)?.actions.map(([view, label, , , focus]) => [view, label, focus]) ?? coreShortcuts[id] ?? [];
  return <Tarjeta>
    <h2>{guide.title}</h2>
    <ol className="industry-settings-steps">{guide.steps.map((step) => <li key={step}>{step}</li>)}</ol>
    <div className="inline-actions">
      {links.map(([view, label, focus]) =>
        <Boton key={label} variant="secondary" onClick={() => navigate(view, focus)}>{label}</Boton>)}
      <Boton variant="plain" onClick={() => navigate("ayuda")}>Guía del rubro</Boton>
    </div>
  </Tarjeta>;
}
