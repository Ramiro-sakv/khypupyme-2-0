// Coordina el ingreso de las aplicaciones instaladas. El usuario autoriza en el navegador y el cliente completa el ingreso tras recibir el regreso.

import { urlApi, base64, puenteNativo, identificadorCliente, uriRetorno } from "./plataforma";

type Grant = { access_token: string; refresh_token: string; expires_in: number };
type Handshake = { verifier: string; state: string; expires: number };
let access: { value: string; expires: number } | null = null;
let obtaining: Promise<string | null> | null = null;

const base64Url = (bytes: Uint8Array) => base64(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const random = () => base64Url(crypto.getRandomValues(new Uint8Array(32)));

async function post(ruta: string, data: Record<string, string>) {
  return fetch(urlApi(ruta), {
    method: "POST", body: new URLSearchParams({ client_id: identificadorCliente, ...data }),
    cache: "no-store", credentials: "omit", redirect: "error",
  });
}

// Envía los datos de autorización a la API y conserva la sesión a través de la capa nativa.
async function exchange(fields: Record<string, string>) {
  const respuesta = await post("/connect/token", fields);
  if (!respuesta.ok) {
    if (respuesta.status === 400 || respuesta.status === 401) return null;
    throw new Error("No se pudo consultar la sesión del piloto. Vuelve a intentar.");
  }
  const grant = await respuesta.json() as Grant;
  if (!grant.refresh_token || !grant.access_token) throw new Error("El servicio no devolvió una sesión completa.");
  await puenteNativo.save("token", grant.refresh_token);
  access = { value: grant.access_token, expires: Date.now() + Math.max(grant.expires_in - 20, 0) * 1000 };
  return access.value;
}

async function leerRetorno() {
  const raw = await puenteNativo.load("handshake");
  return raw ? JSON.parse(raw) as Handshake : null;
}

// Comprueba el resultado de la vuelta del navegador antes de intercambiar el código por tokens.
async function complete(handshake: Handshake) {
  const callback = await puenteNativo.callback();
  if (!callback) return null;
  const url = new URL(callback);
  if (url.href.split(/[?#]/, 1)[0] !== uriRetorno || url.searchParams.get("state") !== handshake.state) return null;
  await puenteNativo.clear("handshake");
  const codigo = url.searchParams.get("code");
  if (!codigo) throw new Error("El navegador no autorizó el ingreso. Vuelve a abrirlo desde la aplicación.");
  const token = await exchange({ grant_type: "authorization_code", code: codigo, code_verifier: handshake.verifier, redirect_uri: uriRetorno });
  if (!token) throw new Error("El regreso del navegador ya venció. Vuelve a iniciar sesión.");
  return token;
}

// Entrega a las peticiones un token de acceso. Cuando hace falta, el flujo intenta renovar la sesión con el servidor.
export function tokenNativo() {
  if (access && access.expires > Date.now()) return Promise.resolve(access.value);
  obtaining ??= (async () => {
    const refresh = await puenteNativo.load("token");
    if (!refresh) {
      const handshake = await leerRetorno();
      return handshake && handshake.expires > Date.now() ? complete(handshake) : null;
    }
    const token = await exchange({ grant_type: "refresh_token", refresh_token: refresh });
    if (!token) await puenteNativo.clear("token");
    return token;
  })().finally(() => { obtaining = null; });
  return obtaining;
}

// Prepara la vuelta con PKCE y un estado asociado al intento. Esos datos permiten comprobar que el regreso corresponde al ingreso iniciado.
export async function ingresarEnAplicacionNativa() {
  const saved = await leerRetorno();
  if (saved && saved.expires > Date.now() && await complete(saved)) return;

  const handshake = { state: random(), verifier: random(), expires: Date.now() + 300_000 };
  const challenge = base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(handshake.verifier))));
  const consulta = new URLSearchParams({
    client_id: identificadorCliente, redirect_uri: uriRetorno,
    response_type: "code", scope: "offline_access khypupyme_api",
    code_challenge: challenge, code_challenge_method: "S256", state: handshake.state, prompt: "login",
  });
  await puenteNativo.save("handshake", JSON.stringify(handshake));
  try { await puenteNativo.start(urlApi("/connect/authorize?" + consulta)); }
  catch { throw new Error("No se pudo abrir el navegador. Cierra otra ventana de ingreso si sigue abierta y vuelve a intentar."); }
  while (Date.now() < handshake.expires) {
    await new Promise((resolve) => window.setTimeout(resolve, 700));
    if (await complete(handshake)) return;
  }
  await puenteNativo.clear("handshake");
  throw new Error("Se agotó el tiempo para regresar del navegador. Puedes volver a intentar.");
}

// Limpia el acceso del dispositivo y, cuando corresponde, solicita al servidor la revocación de la sesión.
export async function cerrarSesionNativa(revoke = true) {
  const refresh = await puenteNativo.load("token");
  const actual = access?.value;
  access = null;
  await puenteNativo.clear("token");
  await puenteNativo.clear("handshake");
  if (revoke) await Promise.allSettled([
    ...(refresh ? [post("/connect/revoke", { token: refresh, token_type_hint: "refresh_token" })] : []),
    ...(actual ? [post("/connect/revoke", { token: actual, token_type_hint: "access_token" })] : []),
  ]);
}
