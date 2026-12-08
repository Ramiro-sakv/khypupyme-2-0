import { useState } from "react";
import { instalarAplicacionWeb, useEstadoInstalacion } from "./instalarWeb";
import { Aviso, Boton, Tarjeta } from "../../interfaz/Controles";

export function TarjetaInstalacion() {
  const state = useEstadoInstalacion();
  const [waiting, setWaiting] = useState(false);
  const [notice, setNotice] = useState("");
  const [manual, setManual] = useState(false);

  async function install() {
    setNotice("");
    setWaiting(true);
    try {
      if (await instalarAplicacionWeb()) setNotice("El navegador aceptó la instalación. Busca KhypuPyme 2.0 en tu dispositivo.");
      else setManual(true);
    } catch {
      setManual(true);
    } finally {
      setWaiting(false);
    }
  }

  return <Tarjeta>
    <h2>Instalar KhypuPyme</h2>
    {state === "installed" ? <p>Ya puedes abrir KhypuPyme en una ventana propia desde tu dispositivo.</p> : <>
      <p>Instala la versión web para abrirla desde tu escritorio o pantalla de inicio. Tu sesión usa el servidor de KhypuPyme.</p>
      <div className="inline-actions commerce-top">
        {state === "prompt" && <Boton onClick={() => void install()} disabled={waiting}>Instalar aplicación</Boton>}
        <Boton variant="secondary" aria-expanded={manual} onClick={() => setManual(!manual)}>
          {manual ? "Ocultar instrucciones" : "Ver cómo instalar"}
        </Boton>
      </div>
      {manual && <div className="install-instructions">
        <ul>
          <li>En Windows, abre el menú de Edge, entra a <strong>Aplicaciones</strong> y elige <strong>Instalar este sitio como una aplicación</strong>.</li>
          <li>En Android, abre el menú de Chrome y selecciona <strong>Instalar aplicación</strong> o <strong>Añadir a la pantalla de inicio</strong>.</li>
          <li>En iPhone, abre Safari y elige <strong>Compartir</strong> y <strong>Añadir a pantalla de inicio</strong>.</li>
        </ul>
        <p>Si usas localhost, abre la app instalada en este mismo equipo mientras el servidor esté encendido.</p>
      </div>}
    </>}
    {notice && <Aviso tone="success">{notice}</Aviso>}
  </Tarjeta>;
}
