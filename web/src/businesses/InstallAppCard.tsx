import { useState } from "react";
import { installWebApp, useInstallState } from "../native/webInstall";
import { Alert, Button, Card } from "../ui/Primitives";

export function InstallAppCard() {
  const state = useInstallState();
  const [waiting, setWaiting] = useState(false);
  const [notice, setNotice] = useState("");
  const [manual, setManual] = useState(false);

  async function install() {
    setNotice("");
    setWaiting(true);
    try {
      if (await installWebApp()) setNotice("El navegador aceptó la instalación. Busca KhypuPyme 2.0 en tu dispositivo.");
      else setManual(true);
    } catch {
      setManual(true);
    } finally {
      setWaiting(false);
    }
  }

  return <Card>
    <h2>Instalar KhypuPyme</h2>
    {state === "installed" ? <p>Ya puedes abrir KhypuPyme en una ventana propia desde tu dispositivo.</p> : <>
      <p>Instala la versión web para abrirla desde tu escritorio o pantalla de inicio. Tu sesión usa el servidor de KhypuPyme.</p>
      <div className="inline-actions commerce-top">
        {state === "prompt" && <Button onClick={() => void install()} disabled={waiting}>Instalar aplicación</Button>}
        <Button variant="secondary" aria-expanded={manual} onClick={() => setManual(!manual)}>
          {manual ? "Ocultar instrucciones" : "Ver cómo instalar"}
        </Button>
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
    {notice && <Alert tone="success">{notice}</Alert>}
  </Card>;
}
