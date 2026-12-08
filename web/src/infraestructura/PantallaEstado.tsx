// Muestra el estado de la API y de PostgreSQL por separado. Sirve para distinguir si responde el servidor y si puede usar el esquema de la base.

import { useEffect, useState } from "react";
import type { paths } from "../api/schema";

type HealthPath = "/api/v1/health/api" | "/api/v1/health/database";
type HealthResponse = paths[HealthPath]["get"]["responses"][200]["content"]["application/json"];
type Check = "loading" | "available" | "unavailable" | "not-configured" | "schema-not-ready";

const services: ReadonlyArray<{ path: HealthPath; name: string; description: string }> = [
  { path: "/api/v1/health/api", name: "Servidor", description: "Conexión con la API de KhypuPyme." },
  { path: "/api/v1/health/database", name: "PostgreSQL", description: "Conexión y esquema de la base de datos." },
];

const labels: Record<Check, string> = {
  loading: "Comprobando",
  available: "Disponible",
  unavailable: "Sin conexión",
  "not-configured": "Falta configurar",
  "schema-not-ready": "Esquema pendiente",
};

// Interpreta el estado HTTP y el campo status del JSON. Un 503 puede indicar que falta configurar la conexión o preparar el esquema.
async function check(ruta: HealthPath, signal: AbortSignal): Promise<Check> {
  try {
    const respuesta = await fetch(urlApi(ruta), { signal, cache: "no-store" });
    if (!respuesta.ok && respuesta.status !== 503) return "unavailable";

    const cuerpo: HealthResponse = await respuesta.json();
    if (respuesta.ok && cuerpo.status === "available") return "available";
    if (respuesta.status === 503 && cuerpo.status === "not-configured") return "not-configured";
    if (respuesta.status === 503 && cuerpo.status === "schema-not-ready") return "schema-not-ready";
    return "unavailable";
  } catch {
    return "unavailable";
  }
}

export function PantallaEstado() {
  const [checks, setChecks] = useState<Partial<Record<HealthPath, Check>>>({});
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // El tiempo límite permite mostrar el fallo en vez de dejar el indicador pendiente indefinidamente. Al salir de la vista también se cancela la consulta.
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);

    for (const { path: ruta } of services) {
      void check(ruta, signal).then((resultado) => {
        if (!controller.signal.aborted) setChecks((actual) => ({ ...actual, [ruta]: resultado }));
      });
    }

    return () => controller.abort();
  }, [revision]);

  return (
    <main className="status-page">
      <header className="brand">
        <span aria-hidden="true" className="brand-mark">K</span>
        <span>KhypuPyme 2.0</span>
      </header>
      <section className="status-card" aria-labelledby="status-heading">
        <div className="status-heading">
          <div>
            <h1 id="status-heading">Estado local</h1>
            <p>Comprueba que el servidor y la base estén disponibles.</p>
          </div>
          <button type="button" onClick={() => {
            setChecks({});
            setRevision((actual) => actual + 1);
          }}>
            Actualizar
          </button>
        </div>

        <ul aria-live="polite" className="services">
          {services.map(({ path: ruta, name: nombre, description: descripcion }) => {
            const state = checks[ruta] ?? "loading";
            return (
              <li key={ruta}>
                <div>
                  <h2>{nombre}</h2>
                  <p>{descripcion}</p>
                </div>
                <span className="service-state" data-state={state}>{labels[state]}</span>
              </li>
            );
          })}
        </ul>
        {checks["/api/v1/health/database"] === "not-configured" && (
          <p className="help">Inicia la API con el script de arranque local para cargar su conexión.</p>
        )}
        {checks["/api/v1/health/database"] === "schema-not-ready" && (
          <p className="help">Aplica las migraciones a la base local y vuelve a comprobar.</p>
        )}
      </section>
    </main>
  );
}
import { urlApi } from "./instalacion/plataforma";
