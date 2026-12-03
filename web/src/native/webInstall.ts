// Escucha la invitación del navegador desde el arranque, antes de que se abra Configuración.
import { useSyncExternalStore } from "react";
import { isNative } from "./platform";

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const displayMode = window.matchMedia("(display-mode: standalone)");
const listeners = new Set<() => void>();
let installedThisVisit = false;
let prompt: InstallPrompt | undefined;

function notify() {
  for (const listener of listeners) listener();
}

if (!isNative) {
  window.addEventListener("beforeinstallprompt", (event) => {
    const eligible = event as InstallPrompt;
    eligible.preventDefault();
    prompt = eligible;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    installedThisVisit = true;
    prompt = undefined;
    notify();
  });
  displayMode.addEventListener("change", notify);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function installState() {
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone;
  if (isNative || installedThisVisit || displayMode.matches || standalone) return "installed";
  return prompt ? "prompt" : "manual";
}

export function useInstallState() {
  return useSyncExternalStore(subscribe, installState);
}

export async function installWebApp() {
  const pending = prompt;
  if (!pending) return false;
  prompt = undefined;
  notify();
  await pending.prompt();
  return (await pending.userChoice).outcome === "accepted";
}
