// Identifica si la interfaz corre en el navegador, Android o Windows. Reúne las diferencias de llamadas y archivos de cada plataforma.

import { registerPlugin } from "@capacitor/core";
import { invoke } from "@tauri-apps/api/core";

const platform = import.meta.env.VITE_KHYPU_NATIVE;
export const esAplicacionNativa = platform === "android" || platform === "windows";
// La versión instalada necesita el origen indicado al compilar. En web, las rutas relativas se resuelven con el mismo sitio que sirve la pantalla.
export const origenApi = esAplicacionNativa ? String(import.meta.env.VITE_KHYPU_API_ORIGIN) : "";
export const urlApi = (ruta: string) => origenApi + ruta;
export const identificadorCliente = "khypupyme2-" + platform;
export const uriRetorno = platform === "android" ? "bo.khypupyme.piloto:/oauth/callback" : "http://127.0.0.1:43823/callback";

export function base64(bytes: Uint8Array) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}

type Secret = "token" | "handshake";
const android = registerPlugin<{
  start(input: { url: string }): Promise<void>;
  callback(): Promise<{ value?: string }>;
  load(input: { name: Secret }): Promise<{ value?: string }>;
  save(input: { name: Secret; value: string }): Promise<void>;
  clear(input: { name: Secret }): Promise<void>;
  saveFile(input: { name: string; content: string }): Promise<void>;
  printReceipt(input: { title: string; html: string }): Promise<void>;
}>("PilotBridge");

// Agrupa las llamadas al adaptador nativo para abrir el navegador y recuperar o conservar datos de sesión.
export const puenteNativo = {
  start: (url: string) => platform === "android" ? android.start({ url }) : invoke<void>("native_start", { url }),
  callback: async () => platform === "android" ? (await android.callback()).value : invoke<string | null>("native_callback"),
  load: async (nombre: Secret) => platform === "android" ? (await android.load({ name: nombre })).value : invoke<string | null>("native_load", { name: nombre }),
  save: (nombre: Secret, valor: string) => platform === "android" ? android.save({ name: nombre, value: valor }) : invoke<void>("native_save", { name: nombre, value: valor }),
  clear: (nombre: Secret) => platform === "android" ? android.clear({ name: nombre }) : invoke<void>("native_clear", { name: nombre }),
};

// Usa el diálogo nativo de cada plataforma para que la persona elija impresora, tamaño y copias.
export async function abrirImpresion(titulo: string, contenido: string, estilos: string) {
  if (platform === "windows") {
    await invoke<void>("native_print_receipt");
  } else if (platform === "android") {
    const html = '<!doctype html><html lang="es"><head><meta charset="utf-8">' +
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">' +
      '<style>' + estilos + '</style></head><body class="impresion-nativa">' + contenido + '</body></html>';
    await android.printReceipt({ title: titulo, html });
  } else {
    window.print();
  }
}

// Usa la forma de guardar que ofrece cada plataforma. El contenido del archivo ya fue preparado por el código que llama a esta función.
export async function descargarArchivo(blob: Blob, nombre: string) {
  if (!esAplicacionNativa) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = nombre;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const content = base64(new Uint8Array(await blob.arrayBuffer()));
  try {
    if (platform === "android") await android.saveFile({ name: nombre, content });
    else await invoke("native_save_file", { name: nombre, content });
  } catch { throw new Error("No se pudo guardar el archivo. Elige otra ubicación e inténtalo de nuevo."); }
}
