// Muestra ayuda por rubro, ejemplos y accesos al recorrido correspondiente.

import { AyudaRapida } from "./AyudaRapida";
import { useState } from "react";
import { Icono } from "../interfaz/Icono";
import { Aviso, Boton, Tarjeta, CampoTexto } from "../interfaz/Controles";
import { unidadAnchoEspesor, unidadLargo, volumenMadera, unidadVolumen, dimension } from "../rubros/maderas/medidas";
import type { UnidadesMadera } from "../rubros/maderas/medidas";
import { calcularCobertura } from "../rubros/materiales/CamposMateriales";
import { GUIAS_RUBROS } from "../rubros/perfiles/guias";
import type { IdentificadorRubro } from "../rubros/perfiles/temas";
import type { VistaArea } from "./EspacioNegocio";

type Navigate = (view: VistaArea, focus?: string) => void;
const stockFlow: VistaArea[] = ["catalogo", "compras", "ventas", "catalogo"];
const flows: Partial<Record<IdentificadorRubro, VistaArea[]>> = {
  timber: ["catalogo", "compras", "cotizaciones", "ventas"],
  beverages: ["compras", "envases", "ventas", "envases"],
  clothing: ["catalogo", "compras", "ventas", "historial"],
  footwear: ["catalogo", "compras", "ventas", "historial"],
  furniture: ["catalogo", "cotizaciones", "ventas", "entregas"],
  appliances: ["catalogo", "compras", "ventas", "series"],
  electronics: ["catalogo", "compras", "ventas", "series"],
  ceramics: ["catalogo", "cotizaciones", "ventas", "catalogo"],
  cement: ["catalogo", "compras", "catalogo", "ventas"],
};
const serviceFlow: VistaArea[] = ["catalogo", "trabajos", "trabajos", "trabajos"];
const services = new Set(["beauty", "cleaning", "professional", "repair", "crafts"]);

export function AyudaNegocio({ industry, units: unidades, navigate, readOnly }: {
  industry: string; units: UnidadesMadera; navigate: Navigate; readOnly: boolean;
}) {
  const guide = GUIAS_RUBROS[industry as IdentificadorRubro];
  const steps = flows[industry as IdentificadorRubro] ?? (services.has(industry) ? serviceFlow : stockFlow);
  if (!guide) return null;
  return <div className="commerce-stack">
    <header className="workspace-feature-heading">
      <span className="workspace-business-icon"><Icono name="help" /></span>
      <div><h1 tabIndex={-1}>Ayuda</h1><p>{guide.title}</p></div>
    </header>
    <AyudaRapida navegar={navigate} />
    <Tarjeta className="help-guide">
      <h2>Cómo trabajar en este rubro</h2>
      <ol>
        <li><Boton variant="plain" onClick={() => navigate("caja")}>Revisar caja si usarás efectivo</Boton></li>
        {guide.steps.map((step, index) => {
          const view = steps[index] ?? "informes";
          return <li key={step}>{readOnly && ["compras", "ventas", "cotizaciones"].includes(view)
            ? step : <Boton variant="plain" onClick={() => navigate(view)}>{step}</Boton>}</li>;
        })}
      </ol>
      <div className="guide-example"><strong>Ejemplo</strong><p>{guide.example}</p></div>
      <p>{guide.caution}</p>
    </Tarjeta>
    {["timber", "ceramics", "cement"].includes(industry) && <CalculadoraRubro key={industry + unidades} industry={industry} units={unidades} />}
    <Tarjeta className="help-shortcuts">
      <h2>Atajos de teclado</h2>
      <ul>
        <li><kbd>Alt + Mayús + I</kbd> Inicio</li>
        <li><kbd>Alt + Mayús + V</kbd> Ventas</li>
        <li><kbd>Alt + Mayús + C</kbd> Compras</li>
        <li><kbd>Alt + Mayús + A</kbd> Ayuda</li>
        <li><kbd>Esc</kbd> Cerrar o minimizar el panel abierto</li>
      </ul>
    </Tarjeta>
  </div>;
}

// Presenta una ayuda breve en una operación para que el usuario pueda consultar el formato sin salir del carrito.
export function AyudaOperacion({ industry }: { industry?: string }) {
  const guide = industry && GUIAS_RUBROS[industry as IdentificadorRubro];
  return guide ? <details className="trade-help"><summary>Ayuda para trabajar con este rubro</summary>
    <ol>{guide.steps.map((step) => <li key={step}>{step}</li>)}</ol>
    <p>{guide.caution}</p>
  </details> : null;
}

// Enseña el cálculo con valores de ejemplo. Es una consulta en la pantalla que no agrega movimientos al negocio.
function CalculadoraRubro({ industry, units: unidades }: { industry: string; units: UnidadesMadera }) {
  const wood = industry === "timber";
  const tile = industry === "ceramics";
  const labels = wood ? ["Largo (" + unidadLargo(unidades) + ")", "Ancho (" + unidadAnchoEspesor(unidades) + ")", "Espesor (" + unidadAnchoEspesor(unidades) + ")"] :
    tile ? ["Superficie (m²)", "Cobertura por caja (m²)", "Merma (%)"] : ["Bolsas completas", "Peso por bolsa (kg)"];
  const [valores, setValues] = useState(wood ? unidades === "imperial" ? ["10", "6", "2"] : ["3048", "152.4", "50.8"] :
    tile ? ["12", "1.44", "10"] : ["2", "50"]);
  const [first, second, third] = valores;
  const output = new Intl.NumberFormat("es-BO", { maximumFractionDigits: 2 });
  let resultado = "";
  let error = "";
  try {
    if (wood) {
      const timber = { lengthMicros: dimension(first, unidades, "length").value, widthMicros: dimension(second, unidades, "width").value,
        thicknessMicros: dimension(third, unidades, "face").value };
      resultado = volumenMadera([{ timber, quantity: 1 }], unidades) + " " + unidadVolumen(unidades) + " por pieza";
    } else if (tile) {
      const boxArea = Number(second.replace(",", "."));
      if (!/^\d{1,4}(?:[.,]\d{1,3})?$/.test(second.trim()) || !(boxArea > 0) || Number(third.replace(",", ".")) > 30)
        throw new Error("Indica cobertura positiva y una merma de 0 a 30 %.");
      const preview = calcularCobertura({ boxArea, tone: null, caliber: null },
        { area: first, waste: third, tone: null, caliber: null }, "box", 1);
      if (!preview) throw new Error("Indica superficie y cobertura positivas y una merma de 0 a 30 %.");
      resultado = preview.quantity + " cajas completas · " + output.format(preview.quantity * boxArea) + " m² de cobertura";
    } else {
      const kg = Number(second.replace(",", "."));
      const bags = Number(first);
      if (!/^\d+$/.test(first) || !Number.isSafeInteger(bags) || bags < 1 || bags > 1_000_000 ||
          !Number.isFinite(kg) || kg <= 0 || kg > 1_000_000) throw new Error("Indica bolsas completas y un peso válido.");
      resultado = output.format(bags * kg) + " kg después de abrir las bolsas";
    }
  } catch (failure) { error = failure instanceof Error ? failure.message : "Revisa las medidas."; }
  return <Tarjeta className="industry-calculator">
    <div><h2>{wood ? "Volumen de una tabla" : tile ? "Calcula cajas y merma" : "Peso al abrir bolsas"}</h2>
      <p>Simulador sin guardado</p></div>
    {wood && <svg viewBox="0 0 350 115" role="img" aria-label="Tabla con largo, ancho y espesor">
      <path d="M15 60 282 15 336 41 69 85Zm0 0v17l54 25 267-45V41M69 85v17" fill="#ead2a8" stroke="currentColor" strokeWidth="2" />
      <path d="m91 68 178-29m-149 39 178-29" fill="none" stroke="currentColor" opacity=".35" />
    </svg>}
    <div className="wizard-options">{labels.map((label, index) => <CampoTexto key={label} label={label}
      inputMode="decimal" value={valores[index]} onChange={(evento) =>
        setValues((before) => before.map((valor, position) => position === index ? evento.target.value : valor))} />)}</div>
    {error ? <Aviso tone="error">{error}</Aviso> : <output className="guide-example" aria-live="polite">{resultado}</output>}
  </Tarjeta>;
}
