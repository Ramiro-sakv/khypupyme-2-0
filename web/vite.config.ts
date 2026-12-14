// Configura Vite para servir y compilar React en desarrollo.

import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(() => {
  // El archivo local permite cambiar el puerto de desarrollo conservando la dirección de la web y sus borradores.
  const { KHYPU_DEV_API_PORT } = loadEnv("development", fileURLToPath(new URL(".", import.meta.url)), "KHYPU_");
  const api = "http://127.0.0.1:" + (KHYPU_DEV_API_PORT || "5182");
  // Comparte la conexión entre el servidor de desarrollo y la vista previa local. strictPort evita arrancar en un puerto distinto sin avisar.
  const localServer = {
    host: "127.0.0.1",
    port: 5282,
    strictPort: true,
    proxy: { "/api": api, "/connect": api, "/signin-google": api },
  };

  return { plugins: [react()], server: localServer, preview: localServer };
});
