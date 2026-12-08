// Consulta el acceso del negocio y decide cuándo se muestra el panel de planes. Proporciona a las pantallas el estado de lectura de la licencia.

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { get } from "../infraestructura/clienteApi";
import type { components } from "../api/schema";
import { apiNegocios } from "../negocios/modelos";
import type { PerfilNegocio } from "../negocios/modelos";
import { PanelPlan } from "./PanelPlan";

export type PlanStatus = components["schemas"]["PlanStatus"];
export type AccessSnapshot = { readOnly: boolean; until: string | null };

export function AccesoPlan({ business: negocio, forced, onEnter, back, children }: {
  business: PerfilNegocio; forced: boolean; onEnter: () => void; back: () => void;
  children: (access: AccessSnapshot) => ReactNode;
}) {
  const ruta = apiNegocios + "/" + negocio.id + "/plan";
  const [estado, setStatus] = useState<PlanStatus>();
  const [error, setError] = useState("");
  const [entered, setEntered] = useState(false);
  const [stay, setStay] = useState(false);
  const [revision, setRevision] = useState(0);
  const reload = () => setRevision((valor) => valor + 1);

  useEffect(() => {
    let activeRequest: AbortController | undefined;
    // Recarga el estado de licencia para actualizar el acceso a partir de los datos que devuelve el servidor.
    function load() {
      activeRequest?.abort();
      const controller = new AbortController();
      activeRequest = controller;
      void get<PlanStatus>(ruta, controller.signal).then((resultado) => {
        if (controller.signal.aborted) return;
        setStatus(resultado);
        setError("");
        if (resultado.active) setEntered(true);
      }).catch((failure: unknown) => {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "No se pudo consultar el plan.");
      });
    }
    load();
    const timer = window.setInterval(load, 45_000);
    window.addEventListener("focus", load);
    return () => {
      activeRequest?.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [ruta, revision]);

  const active = !!estado?.active && !error;
  if (!forced && !stay && (active || entered)) return children({ readOnly: !active, until: estado?.accessUntil ?? null });

  return <PanelPlan business={negocio} path={ruta} status={estado} error={error} reload={reload} back={back}
    changed={() => { setStay(true); reload(); }} enter={() => { setEntered(true); setStay(false); onEnter(); }} />;
}
