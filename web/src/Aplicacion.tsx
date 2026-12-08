// Elige la pantalla inicial y coordina la sesión. Con una cuenta autenticada, abre el selector o el último negocio autorizado.

import { useEffect, useState } from "react";
import type { components } from "./api/schema";
import { change, get, vincularGoogle } from "./infraestructura/clienteApi";
import { PantallaAcceso } from "./cuentas/PantallaAcceso";
import { PantallaNegocios } from "./negocios/PantallaNegocios";
import { PantallaEstado } from "./infraestructura/PantallaEstado";
import { Aviso, Boton } from "./interfaz/Controles";
import { ProtegerCuenta } from "./seguridad/ProtegerCuenta";
import { esAplicacionNativa } from "./infraestructura/instalacion/plataforma";
import { ingresarEnAplicacionNativa, cerrarSesionNativa } from "./infraestructura/instalacion/sesion";

type Session = components["schemas"]["SessionInfo"];
const auth = "/api/v1/auth";
const consulta = new URLSearchParams(location.search);
const target = consulta.get("returnTo");
const returnTo = target?.startsWith("/connect/authorize?") ? target : null;
const googleNotice = ({
  "link-required": "Ya existe una cuenta con ese correo. Ingresa con tu contraseña y luego vincula Google.",
  "google-failed": "No se pudo completar el ingreso con Google.",
  "google-linked": "Google quedó vinculado a tu cuenta.",
} as Record<string, string>)[consulta.get("auth") ?? ""] ?? "";

export function Aplicacion() {
  if (consulta.get("view") === "status") return <PantallaEstado />;
  return <AplicacionCuenta />;
}

// La sesión se consulta a la API. Con esa respuesta se decide si mostrar el ingreso o el espacio de una cuenta.
function AplicacionCuenta() {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [acting, setActing] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const abort = new AbortController();
    void get<Session>(auth + "/session", abort.signal).then((resultado) => {
      if (!abort.signal.aborted) {
        // Si el ingreso empezó en un cliente instalado, continúa la autorización tras comprobar la sesión.
        if (resultado.email && returnTo) {
          location.assign(returnTo);
          return;
        }
        setSession(resultado);
        setLoading(false);
      }
    }).catch(() => {
      if (!abort.signal.aborted) {
        setError("No se pudo consultar la sesión. Comprueba que el servidor esté disponible.");
        setLoading(false);
      }
    });
    return () => abort.abort();
  }, [revision]);

  // Después de iniciar o cerrar sesión se pide al servidor su estado. Así React actualiza la pantalla a partir de la sesión real.
  async function refreshSession() {
    setSession(await get<Session>(auth + "/session"));
  }

  // Organiza las acciones de sesión y los mensajes al usuario en un solo lugar.
  async function accountAction(action: () => Promise<void>) {
    setActing(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo completar la solicitud.");
    } finally {
      setActing(false);
    }
  }

  const accountControls = session?.email && <section className="account-controls" aria-labelledby="account-controls-title">
    <div>
      <h2 id="account-controls-title">Tu cuenta</h2>
      <p>{session.email}</p>
    </div>
    {session.accountId && <ProtegerCuenta accountId={session.accountId} ended={(message) => {
      if (esAplicacionNativa) void cerrarSesionNativa(false).catch(() => setError("No se pudo limpiar la sesión guardada."));
      setNotice(message);
      setSession({ ...session, email: null, accountId: null, googleLinked: false });
      history.replaceState(null, "", "/");
    }} />}
    <div className="inline-actions">
      {!esAplicacionNativa && session.googleConfigured && !session.googleLinked && <Boton variant="secondary"
        disabled={acting} onClick={() => void accountAction(vincularGoogle)}>Vincular Google</Boton>}
      <Boton variant="secondary" disabled={acting} onClick={() => void accountAction(async () => {
        if (esAplicacionNativa) await cerrarSesionNativa();
        else await change(auth + "/logout", "POST");
        setSession({ ...session, email: null, accountId: null, googleLinked: false });
        history.replaceState(null, "", "/");
      })}>Cerrar sesión</Boton>
    </div>
  </section>;

  return <main className="app-shell">
    {session?.localMailbox && <div className="environment-strip">Entorno local · Pagos de demostración</div>}
    <header className="app-header">
      <div className="brand"><span className="brand-mark" aria-hidden="true">K</span><strong>KhypuPyme 2.0</strong></div>
      <a href="/?view=status">Estado del servicio</a>
    </header>
    {loading && <p role="status">Consultando sesión…</p>}
    {error && <Aviso tone="error">{error}</Aviso>}
    {notice && <Aviso>{notice}</Aviso>}
    {!loading && !session && <Boton onClick={() => {
      setError(""); setLoading(true); setRevision((valor) => valor + 1);
    }}>Reintentar</Boton>}
    {!loading && session && (session.email ? (
      <>
        {googleNotice && <Aviso>{googleNotice}</Aviso>}
        {session.accountId ? <PantallaNegocios key={session.accountId} accountId={session.accountId} accountControls={accountControls} />
          : <>{accountControls}<Aviso tone="error">Reinicia la API local para cargar las operaciones comerciales.</Aviso></>}
      </>
    ) : esAplicacionNativa ? (
      <section className="session-bar">
        <div><strong>Ingresar al piloto privado</strong>
          <p>Usa tu cuenta invitada en el navegador y vuelve a KhypuPyme.</p></div>
        <Boton disabled={acting} onClick={() => void accountAction(async () => {
          await ingresarEnAplicacionNativa();
          await refreshSession();
        })}>{acting ? "Esperando al navegador…" : "Ingresar con el navegador"}</Boton>
      </section>
    ) : (
      <PantallaAcceso google={session.googleConfigured} localMailbox={session.localMailbox} notice={googleNotice} returnTo={returnTo} onSignIn={refreshSession} />
    ))}
  </main>;
}
