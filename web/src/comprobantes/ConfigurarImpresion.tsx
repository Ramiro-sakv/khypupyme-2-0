import { useState } from "react";
import { Aviso, Boton, CampoSeleccion, Tarjeta } from "../interfaz/Controles";
import { esFormatoImpresion, formatosImpresion, guardarPreferenciasImpresion, leerPreferenciasImpresion } from "./preferenciasImpresion";
import type { PreferenciasImpresion } from "./preferenciasImpresion";

export function CamposDeImpresion({ preferencias, cambiar }: {
  preferencias: PreferenciasImpresion;
  cambiar: (preferencias: PreferenciasImpresion) => void;
}) {
  return <>
    <CampoSeleccion label="Formato de papel" value={preferencias.formato} onChange={(evento) => {
      const formato = evento.currentTarget.value;
      if (esFormatoImpresion(formato)) cambiar({ ...preferencias, formato });
    }}>
      {Object.entries(formatosImpresion).map(([valor, etiqueta]) => <option key={valor} value={valor}>{etiqueta}</option>)}
    </CampoSeleccion>
    <label className="trade-check">
      <input type="checkbox" checked={preferencias.copiaNegocio}
        onChange={(evento) => cambiar({ ...preferencias, copiaNegocio: evento.currentTarget.checked })} />
      Añadir copia para el negocio
    </label>
  </>;
}

export function ConfigurarImpresion({ ambito }: { ambito: string }) {
  const [preferencias, cambiar] = useState(() => leerPreferenciasImpresion(ambito));
  const [estado, cambiarEstado] = useState<"guardado" | "error">();
  return <Tarjeta>
    <h2>Impresión de comprobantes</h2>
    <p>Estos ajustes se guardan en este dispositivo. Elige la impresora y el mismo tamaño de papel en el diálogo del sistema.</p>
    <form className="account-form" onSubmit={(evento) => {
      evento.preventDefault();
      try {
        guardarPreferenciasImpresion(ambito, preferencias);
        cambiarEstado("guardado");
      } catch {
        cambiarEstado("error");
      }
    }}>
      <CamposDeImpresion preferencias={preferencias} cambiar={(nuevas) => {
        cambiar(nuevas);
        cambiarEstado(undefined);
      }} />
      {estado === "guardado" && <Aviso tone="success">Preferencias de impresión guardadas en este dispositivo.</Aviso>}
      {estado === "error" && <Aviso tone="error">El dispositivo no permitió guardar las preferencias.</Aviso>}
      <Boton type="submit" variant="secondary">Guardar preferencias de impresión</Boton>
    </form>
  </Tarjeta>;
}
