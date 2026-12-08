// Coordina Mis negocios, el asistente y el espacio de trabajo. La URL recuerda la vista y la API recuerda el último negocio seleccionado.

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { change, get } from "../infraestructura/clienteApi";
import { Aviso, Boton, Tarjeta } from "../interfaz/Controles";
import { SelectorNegocio } from "./ElegirNegocio";
import { AltaNegocio } from "./CrearNegocio";
import { EspacioNegocio, esVistaNegocio } from "./EspacioNegocio";
import type { VistaArea } from "./EspacioNegocio";
import { apiNegocios } from "./modelos";
import type { PerfilNegocio, SeleccionNegocio, IndustryOption } from "./modelos";
import { PracticaMaderas } from "../rubros/maderas/PracticaMaderas";
import type { ControlesPractica } from "../rubros/maderas/PracticaMaderas";
import { AccesoPlan } from "../planes/AccesoPlan";
import type { AccessSnapshot } from "../planes/AccesoPlan";

// Recupera la vista al entrar, recargar o volver atrás. El identificador de trabajo se admite solo para pantallas que lo usan.
function leerRuta(): { view: VistaArea; workId: string } {
  const params = new URLSearchParams(location.search);
  const view = params.get("vista");
  const work = params.get("trabajo") ?? "";
  return { view: view === "negocios" || view === "crear" || esVistaNegocio(view) ? view : "inicio",
    workId: (view === "ventas" || view === "trabajos") &&
      /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(work) ? work : "" };
}

export function PantallaNegocios({ accountId, accountControls }: { accountId: string; accountControls: ReactNode }) {
  const [{ view, workId }, setRoute] = useState(leerRuta);
  const [industries, setIndustries] = useState<IndustryOption[]>([]);
  const [negocio, setBusiness] = useState<PerfilNegocio | null>(null);
  const [opening, setOpening] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [initialRequest, setInitialRequest] = useState(0);

  useEffect(() => {
    function restoreView() { setRoute(leerRuta()); }
    addEventListener("popstate", restoreView);
    return () => removeEventListener("popstate", restoreView);
  }, []);

  useEffect(() => {
    // Cancela peticiones de una carga anterior para que una respuesta tardía no reemplace los datos de la vista actual.
    const controller = new AbortController();
    void Promise.all([get<IndustryOption[]>(apiNegocios + "/industries", controller.signal),
      get<SeleccionNegocio>(apiNegocios + "/last", controller.signal)])
      .then(async ([opciones, last]) => {
        const profile = last.business ? await get<PerfilNegocio>(apiNegocios + "/" + last.business.id, controller.signal) : null;
        if (!controller.signal.aborted) {
          setIndustries(opciones);
          setBusiness(profile);
          setOpening(false);
        }
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          setError(failure instanceof Error ? failure.message : "No se pudieron consultar tus negocios.");
          setOpening(false);
        }
      });
    return () => controller.abort();
  }, [initialRequest]);

  // Actualiza la URL y el estado que dibuja React. Así los botones Atrás y Adelante del navegador pueden volver a una vista anterior.
  function navigate(siguiente: VistaArea, replace = false, targetWork = "") {
    if (view === siguiente && workId === targetWork) return;
    const url = new URL(location.href);
    url.searchParams.set("vista", siguiente);
    if (targetWork) url.searchParams.set("trabajo", targetWork);
    else url.searchParams.delete("trabajo");
    if (replace) history.replaceState(null, "", url);
    else history.pushState(null, "", url);
    setRoute({ view: siguiente, workId: targetWork });
    window.scrollTo(0, 0);
  }

  // Pide al servidor guardar la selección y consulta el perfil autorizado antes de mostrar Inicio.
  async function select(id: string) {
    await change(apiNegocios + "/" + id + "/selection", "PUT");
    setBusiness(await get<PerfilNegocio>(apiNegocios + "/" + id));
    navigate("inicio");
  }

  if (opening) return <Aviso>Consultando tus negocios…</Aviso>;
  if (error) return <Tarjeta>
    <Aviso tone="error">{error}</Aviso>
    <Boton variant="secondary" onClick={() => { setError(""); setOpening(true); setInitialRequest((valor) => valor + 1); }}>
      Reintentar
    </Boton>
    {accountControls}
  </Tarjeta>;
  if (view === "crear") return <AltaNegocio industries={industries} onCancel={() => navigate("negocios", true)}
    onCreated={(created) => { setBusiness(created); navigate("inicio", true); }} />;
  if (view === "negocios" || !negocio) return <>
    {notice && <Aviso>{notice}</Aviso>}
    <SelectorNegocio industries={industries} accountId={accountId}
      last={negocio} select={select} create={() => navigate("crear")} />
    <div className="picker-account">{accountControls}</div>
  </>;

  // La key usa el identificador del negocio activo para que React cree un espacio nuevo al cambiar entre negocios o entre el negocio real y la práctica.
  const renderWorkspace = (access: AccessSnapshot, active: PerfilNegocio, practice?: ControlesPractica, practiceEntry?: ReactNode) =>
    <EspacioNegocio key={active.id} accountId={accountId} business={active} practice={practice} practiceEntry={practiceEntry}
    industry={industries.find((option) => option.id === negocio.industry)?.name ?? negocio.industry}
    view={view} workId={workId} navigate={navigate} access={access} accountControls={accountControls} onRemoved={(message) => {
      setNotice(message); setBusiness(null); navigate("negocios", true);
    }} onSave={(actualizado) => {
      setBusiness((actual) => actual?.id === actualizado.id ? actualizado : actual);
    }} />;
  if (negocio.role) return renderWorkspace({ readOnly: !negocio.canOperate, until: null }, negocio);
  return <AccesoPlan key={negocio.id} business={negocio} forced={view === "plan"}
    back={() => navigate("negocios")} onEnter={() => navigate("inicio", true)}>
    {(access) => negocio.industry === "timber" && !access.readOnly ?
      <PracticaMaderas key={negocio.id} business={negocio} accountId={accountId} home={view === "inicio" || view === "ayuda"}
        onExit={() => navigate("inicio", true)} render={(active, practice, asiento) => renderWorkspace(access, active, practice, asiento)} /> :
      renderWorkspace(access, negocio)}
  </AccesoPlan>;
}
