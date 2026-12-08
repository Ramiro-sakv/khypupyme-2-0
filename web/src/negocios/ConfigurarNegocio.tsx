// Agrupa la ficha, preferencias, cuenta y opciones del negocio activo. Cada bloque llama a la acción que le corresponde.

import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { change } from "../infraestructura/clienteApi";
import { Aviso, Boton, Tarjeta, TablaDatos, CampoSeleccion, CampoTexto } from "../interfaz/Controles";
import { apiNegocios } from "./modelos";
import type { PerfilNegocio } from "./modelos";
import { ProtegerNegocio } from "../seguridad/BajaNegocio";
import { ConfigurarOperacion, ConfigurarRubro } from "./ReglasNegocio";
import type { VistaArea } from "./EspacioNegocio";
import { TarjetaInstalacion } from "../infraestructura/instalacion/InstalarAplicacion";
import { PanelEquipo } from "../equipo/PanelEquipo";
import { ConfigurarImpresion } from "../comprobantes/ConfigurarImpresion";

export function ConfigurarNegocio({ profile, industry, openPlan, onRemoved, accountControls, navigate, settingsError, refreshSettings }: {
  profile: PerfilNegocio;
  industry: string;
  openPlan: () => void;
  onRemoved: (message: string) => void;
  accountControls: ReactNode;
  navigate: (view: VistaArea, focus?: string) => void;
  settingsError: string;
  refreshSettings: () => Promise<void>;
}) {
  const [city, setCity] = useState(profile.city ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [unidades, setUnits] = useState(profile.timberUnits ?? "imperial");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [procesando, setBusy] = useState(false);

  // Envía los cambios de la ficha al servidor y espera su resultado antes de considerar guardados los datos.
  async function save(evento: FormEvent) {
    evento.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const ajustes = { city: city.trim(), phone: phone.trim(), timberUnits: profile.industry === "timber" ? unidades : null };
    try {
      await change(apiNegocios + "/" + profile.id + "/settings", "PUT", { businessId: profile.id, ...ajustes });
      await refreshSettings();
      setMessage("Configuración guardada.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo guardar la configuración.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="settings-view">
    <div className="view-heading"><h1 tabIndex={-1}>Configuración</h1><p>{profile.name}</p></div>
    <Boton variant="secondary" onClick={openPlan}>Plan del negocio</Boton>
    <div className="settings-grid">
      <Tarjeta>
        <TablaDatos caption="Identificación del negocio" columns={["Dato", "Valor"]} rows={[
          { id: "name", cells: ["Nombre", profile.name] },
          { id: "industry", cells: ["Rubro fijo", industry] },
          { id: "currency", cells: ["Moneda", "BOB · Bolivianos"] },
          { id: "timezone", cells: ["Zona horaria", "Bolivia"] },
        ]} />
      </Tarjeta>
      <Tarjeta>
        <h2>Preferencias</h2>
        <form className="account-form" onSubmit={(evento) => void save(evento)}>
          <CampoTexto label="Ciudad" value={city} maxLength={80} onChange={(evento) => setCity(evento.target.value)} />
          <CampoTexto label="Teléfono" type="tel" value={phone} maxLength={32} onChange={(evento) => setPhone(evento.target.value)} />
          {profile.industry === "timber" && <CampoSeleccion label="Medidas de madera" value={unidades}
            onChange={(evento) => setUnits(evento.target.value)}>
            <option value="imperial">Pulgadas y pies</option><option value="metric">Métrica</option>
          </CampoSeleccion>}
          {error && <Aviso tone="error">{error}</Aviso>}
          {message && <Aviso tone="success">{message}</Aviso>}
          <Boton type="submit" icon="check" disabled={procesando}>{procesando ? "Guardando…" : "Guardar configuración"}</Boton>
        </form>
      </Tarjeta>
    </div>
    <div className="settings-grid">
      {profile.policy ? <ConfigurarOperacion key={profile.policy.revision} profile={profile} refresh={refreshSettings} error={settingsError} /> :
        <Tarjeta><h2>Reglas de operación</h2><Aviso>Esta versión del servidor aún no admite estas preferencias.</Aviso></Tarjeta>}
      <ConfigurarRubro industry={profile.industry} navigate={navigate} />
    </div>
    <ConfigurarImpresion key={profile.id} ambito={profile.id} />
    <PanelEquipo business={profile.id} />
    <TarjetaInstalacion />
    <Tarjeta>{accountControls}</Tarjeta>
    <ProtegerNegocio profile={profile} onRemoved={onRemoved} />
  </div>;
}
