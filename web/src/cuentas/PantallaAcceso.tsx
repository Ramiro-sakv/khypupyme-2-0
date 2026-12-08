// Reúne ingreso, registro y recuperación. Cada modo pide los datos que necesita y envía la solicitud correspondiente a la API.

import { useState } from "react";
import type { FormEvent } from "react";
import { change } from "../infraestructura/clienteApi";
import { Aviso, Boton, CampoTexto } from "../interfaz/Controles";
import shopPhoto from "../assets/comercio-khypupyme.jpg";

type Mode = "login" | "register" | "recover";
const auth = "/api/v1/auth";

export function PantallaAcceso({ google, localMailbox, returnTo, notice, onSignIn }: {
  google: boolean;
  localMailbox: boolean;
  returnTo: string | null;
  notice: string;
  onSignIn: () => Promise<void>;
}) {
  const [modo, setMode] = useState<Mode>("login");
  const [correo, setEmail] = useState("");
  const [contrasena, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [codigo, setCode] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [procesando, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(notice);
  const verified = sentTo !== "" && sentTo === correo.trim();

  // Agrupa el estado de espera y los mensajes de error, de modo que todas las acciones del formulario reaccionen del mismo modo.
  async function run(action: () => Promise<void>) {
    setError("");
    setFeedback("");
    setBusy(true);
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Comprueba tu conexión."); }
    finally { setBusy(false); }
  }

  // Al cambiar de tarea se restablecen datos y mensajes del modo anterior para que un código o aviso quede en el formulario correcto.
  function open(siguiente: Mode) {
    setMode(siguiente);
    setPassword("");
    setShowPassword(false);
    setCode("");
    setSentTo("");
    setError("");
    setFeedback("");
  }

  // El envío tiene distintos pasos según el modo. La API comprueba credenciales o códigos y decide si la cuenta puede ingresar.
  async function submit(evento: FormEvent) {
    evento.preventDefault();
    await run(async () => {
      if (modo === "login") {
        await change(auth + "/login", "POST", { email: correo, password: contrasena });
        if (returnTo) location.assign(returnTo);
        else await onSignIn();
        return;
      }
      if (!verified) {
        await sendCode();
        return;
      }
      await change(auth + "/" + modo, "POST", { email: correo, password: contrasena, code: codigo });
      const success = modo === "register" ? "Cuenta creada. Ya puedes ingresar." : "Contraseña actualizada. Ingresa de nuevo.";
      open("login");
      setFeedback(success);
    });
  }

  // Pedir el código y usarlo son acciones separadas. El servidor emite el código antes de que el usuario lo ingrese.
  async function sendCode() {
    await change(auth + "/" + modo + "/code", "POST", { email: correo });
    setSentTo(correo.trim());
    setCode("");
    setFeedback(localMailbox ? "Si el correo corresponde a esta solicitud, encontrarás el código en el buzón local." :
      "Si el correo corresponde a esta solicitud, recibirás el código por correo. Revisa también la carpeta de spam.");
  }

  const titulo = modo === "login" ? "Ingresa a KhypuPyme" : modo === "register" ? "Crea tu cuenta" : "Recupera tu contraseña";
  return (
    <section className="auth-layout">
      <div className="intro">
        <img src={shopPhoto} alt="" fetchPriority="high" />
        <div className="intro-copy"><h1>Tu negocio, en orden.</h1>
          <p>Ventas, inventario y caja para cada negocio, desde una sola cuenta.</p></div>
      </div>
      <div className="account-card">
        <h2>{titulo}</h2>
        {returnTo && modo === "login" && <p>Ingresa para autorizar la aplicación instalada.</p>}
        {error && <Aviso tone="error">{error}</Aviso>}
        {feedback && <Aviso>{feedback}</Aviso>}
        <form className="account-form" autoComplete="off" onSubmit={(evento) => void submit(evento)}>
          <CampoTexto label="Correo electrónico" type="email" maxLength={256} autoComplete="email" required value={correo}
            onChange={(evento) => setEmail(evento.target.value)} />
          {verified && modo !== "login" && (
            <CampoTexto label="Código de cinco dígitos" inputMode="numeric" pattern="[0-9]{5}" autoComplete="one-time-code" maxLength={5}
              required value={codigo} onChange={(evento) => setCode(evento.target.value)} />
          )}
          {(modo === "login" || verified) && <>
            <CampoTexto label={modo === "recover" ? "Nueva contraseña" : "Contraseña"} type={showPassword ? "text" : "password"}
              autoComplete={modo === "login" ? "off" : "new-password"} minLength={modo === "login" ? undefined : 12}
              maxLength={128} required value={contrasena} onChange={(evento) => setPassword(evento.target.value)} />
            <Boton className="password-toggle" variant="plain" disabled={procesando}
              onClick={() => setShowPassword((actual) => !actual)}>{showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}</Boton>
          </>}
          <Boton type="submit" disabled={procesando}>{procesando ? "Procesando…" :
            modo === "login" ? "Ingresar" : !verified ? "Enviar código" :
              modo === "register" ? "Crear cuenta" : "Guardar contraseña"}</Boton>
          {modo !== "login" && verified && <Boton variant="secondary"
            disabled={procesando} onClick={() => void run(sendCode)}>Reenviar código</Boton>}
        </form>
        {modo === "login" ? (
          <div className="account-actions">
            {google ? <a className="secondary link-button" href={auth + "/google/start" +
              (returnTo ? "?returnTo=" + encodeURIComponent(returnTo) : "")}>Continuar con Google</a>
              : <p className="muted">Continuar con Google estará disponible al configurar Google.</p>}
            <Boton variant="plain" disabled={procesando} onClick={() => open("register")}>Crear cuenta</Boton>
            <Boton variant="plain" disabled={procesando} onClick={() => open("recover")}>Olvidé mi contraseña</Boton>
          </div>
        ) : <Boton variant="plain" disabled={procesando} onClick={() => open("login")}>Volver al ingreso</Boton>}
      </div>
    </section>
  );
}
