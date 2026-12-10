// Centraliza las peticiones HTTP de React a KhypuPyme. Las pantallas reciben datos o un error con estado HTTP desde esta capa.

import { urlApi, esAplicacionNativa } from "./instalacion/plataforma";
import { cerrarSesionNativa, tokenNativo } from "./instalacion/sesion";

const auth = "/api/v1/auth";

// El estado permite diferenciar errores como una sesión vencida, una operación rechazada y un fallo de conexión.
export class ErrorApi extends Error {
  constructor(readonly status: number, mensaje: string) {
    super(mensaje.endsWith("[" + status + "]") ? mensaje : mensaje + " [" + status + "]");
  }
}

// Una petición web usa la sesión del navegador. En Android y Windows el cliente añade el token obtenido por el flujo nativo.
async function read<T>(ruta: string, init?: RequestInit, decodificar = (respuesta: Response) => respuesta.json() as Promise<T>): Promise<T> {
  const headers = new Headers(init?.headers);
  const nativeSession = esAplicacionNativa && ruta === auth + "/session";
  const emptySession = { email: null, accountId: null, googleConfigured: false, googleLinked: false, localMailbox: false };
  if (esAplicacionNativa) {
    const token = await tokenNativo();
    if (!token && nativeSession) return emptySession as T;
    if (!token) throw new ErrorApi(401, "Ingresa de nuevo para continuar.");
    headers.set("Authorization", "Bearer " + token);
  }
  const respuesta = await fetch(urlApi(nativeSession ? auth + "/native-session" : ruta), {
    ...init, headers, cache: "no-store", credentials: esAplicacionNativa ? "omit" : "same-origin",
    ...(esAplicacionNativa && { redirect: "error" }),
  }).catch((failure: unknown) => {
    if (init?.signal?.aborted || !(failure instanceof TypeError)) throw failure;
    throw new ErrorApi(503, "No se pudo conectar con KhypuPyme. Comprueba la conexión e inténtalo de nuevo.");
  });
  if (nativeSession && respuesta.status === 401) {
    await cerrarSesionNativa(false);
    return emptySession as T;
  }
  // Si la API explica el fallo en detail, se presenta ese mensaje. El estado HTTP sigue disponible para que la pantalla pueda decidir qué hacer.
  if (!respuesta.ok) {
    const problem = await respuesta.json().catch(() => null) as { detail?: string } | null;
    throw new ErrorApi(respuesta.status, problem?.detail ?? ({
      401: "Ingresa de nuevo para continuar.",
      404: "No se encontró el negocio.",
      429: "Espera antes de volver a intentar.",
      503: "El servicio no está disponible. Comprueba la conexión y vuelve a consultar.",
    }[respuesta.status] ?? "No se pudo completar la solicitud. Vuelve a intentar."));
  }
  if (respuesta.status === 204) return undefined as T;
  return await decodificar(respuesta);
}

// Usa la lectura compartida para las rutas que consultan datos. El tipo T describe la respuesta que espera el código de esa pantalla.
export function get<T>(ruta: string, signal?: AbortSignal): Promise<T> {
  return read<T>(ruta, { signal });
}

// Conserva los permisos y la sesión del cliente también al descargar un respaldo.
export function descargarRecurso(ruta: string, signal?: AbortSignal): Promise<Blob> {
  return read(ruta, { signal }, (respuesta) => respuesta.blob());
}

// Prepara las peticiones que modifican datos y adjunta el token de la sesión web.
export async function change<T>(ruta: string, metodo: "POST" | "PUT" | "DELETE", contenido?: unknown, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  // La sesión web envía un token de protección. La aplicación instalada usa su token de acceso.
  if (!esAplicacionNativa) headers["X-CSRF-TOKEN"] = (await get<{ token: string }>(auth + "/csrf", signal)).token;
  // read envía la petición HTTP y convierte los errores de la API en mensajes de pantalla.
  return read<T>(ruta, {
    method: metodo,
    headers,
    signal,
    // JSON es el formato que la API usa para recibir el comando.
    ...(contenido !== undefined && { body: JSON.stringify(contenido) }),
  });
}

// Inicia la vinculación por formulario porque la API continuará el flujo redirigiendo el navegador. El formulario lleva el token de protección de la sesión web.
export async function vincularGoogle() {
  const { token } = await get<{ token: string }>(auth + "/csrf");
  const formulario = document.createElement("form");
  formulario.method = "POST";
  formulario.action = auth + "/google/link";
  const entrada = document.createElement("input");
  entrada.name = "__RequestVerificationToken";
  entrada.value = token;
  entrada.type = "hidden";
  formulario.append(entrada);
  document.body.append(formulario);
  formulario.submit();
}
