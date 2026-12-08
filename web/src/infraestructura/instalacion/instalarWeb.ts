// Escucha la invitación del navegador desde el arranque, antes de que se abra Configuración.
import { useSyncExternalStore } from "react";
import { esAplicacionNativa } from "./plataforma";

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const displayMode = window.matchMedia("(display-mode: standalone)");
const listeners = new Set<() => void>();
let installedThisVisit = false;
let prompt: InstallPrompt | undefined;

function notificar() {
  for (const listener of listeners) listener();
}

if (!esAplicacionNativa) {
  window.addEventListener("beforeinstallprompt", (evento) => {
    const eligible = evento as InstallPrompt;
    eligible.preventDefault();
    prompt = eligible;
    notificar();
  });
  window.addEventListener("appinstalled", () => {
    installedThisVisit = true;
    prompt = undefined;
    notificar();
  });
  displayMode.addEventListener("change", notificar);
}

function suscribir(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function estadoInstalacion() {
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone;
  if (esAplicacionNativa || installedThisVisit || displayMode.matches || standalone) return "installed";
  return prompt ? "prompt" : "manual";
}

export function useEstadoInstalacion() {
  return useSyncExternalStore(suscribir, estadoInstalacion);
}

export async function instalarAplicacionWeb() {
  const pending = prompt;
  if (!pending) return false;
  prompt = undefined;
  notificar();
  await pending.prompt();
  return (await pending.userChoice).outcome === "accepted";
}
