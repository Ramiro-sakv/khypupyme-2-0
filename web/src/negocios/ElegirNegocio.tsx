// Lista los negocios de la cuenta. Destaca la última selección y permite buscar o avanzar por páginas.

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { get } from "../infraestructura/clienteApi";
import { Icono } from "../interfaz/Icono";
import { Aviso, Boton, Tarjeta, EstadoVacio, CampoTexto } from "../interfaz/Controles";
import { fotoRubro } from "../rubros/perfiles/fotos";
import { temaRubro } from "../rubros/perfiles/temas";
import { apiNegocios } from "./modelos";
import type { FichaNegocio, ListaNegocios, PerfilNegocio, IndustryOption } from "./modelos";
import { BajasPendientes } from "../seguridad/BajaNegocio";

export function SelectorNegocio({ industries, last, select, create, accountId }: {
  industries: IndustryOption[];
  last?: PerfilNegocio | null;
  select: (id: string) => Promise<void>;
  create: () => void;
  accountId: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [consulta, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [pagina, setPage] = useState(1);
  const [data, setData] = useState<ListaNegocios | null>(null);
  const [error, setError] = useState("");
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const abort = new AbortController();
    const opciones = new URLSearchParams({ page: String(pagina), search });
    void get<ListaNegocios>(apiNegocios + "?" + opciones, abort.signal)
      .then((resultado) => { if (!abort.signal.aborted) setData(resultado); })
      .catch((failure: unknown) => {
        if (!abort.signal.aborted) setError(failure instanceof Error ? failure.message : "No se pudo cargar la lista.");
      });
    return () => abort.abort();
  }, [pagina, search, refresh]);

  // Envía el texto como criterio de búsqueda y reinicia la página para que el primer resultado quede visible.
  function find(evento: FormEvent) {
    evento.preventDefault();
    setSearch(consulta.trim());
    setPage(1);
    recargarLista();
  }

  function recargarLista() {
    setData(null);
    setError("");
    setRefresh((valor) => valor + 1);
  }

  // Marca la siguiente página solicitada. La lista se obtiene del servidor con la búsqueda actual.
  function goToPage(siguiente: number) {
    setData(null);
    setError("");
    setPage(siguiente);
  }

  // Espera que la selección sea aceptada antes de cambiar de espacio. El identificador de una tarjeta por sí solo no acredita acceso.
  async function open(elemento: Pick<FichaNegocio, "id">) {
    setOpeningId(elemento.id);
    setError("");
    try { await select(elemento.id); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "No se pudo abrir ese negocio."); }
    finally { setOpeningId(null); }
  }

  const previousTheme = last ? temaRubro(last.industry) : null;
  const previousPhoto = fotoRubro(last?.industry);

  return <div className="business-picker">
    <div className="page-heading picker-heading">
      <div><h1 ref={heading} tabIndex={-1}>Mis negocios</h1><p>Abre el negocio en el que vas a trabajar.</p></div>
      <Boton icon="plus" disabled={openingId !== null} onClick={create}>Crear negocio</Boton>
    </div>
    <BajasPendientes accountId={accountId} />
    {last && previousTheme && !search && pagina === 1 && <button type="button" className="picker-recent"
      style={previousTheme.style} onClick={() => void open(last)} disabled={openingId !== null}>
      <span className="workspace-business-icon"><Icono name={previousTheme.icon} /></span>
      <span><small>Último negocio utilizado</small><strong>{last.name}</strong>
        <span>{industries.find((option) => option.id === last.industry)?.name}</span></span>
      {previousPhoto && <img className="picker-recent-photo" src={previousPhoto} alt="" decoding="async" />}
      <Icono name="arrow" />
    </button>}
    <Tarjeta className="picker-panel">
      <form className="inline-actions search-form" onSubmit={find}>
        <CampoTexto label="Buscar negocio" type="search" maxLength={80} placeholder="Nombre del negocio"
          value={consulta} onChange={(evento) => setQuery(evento.target.value)} />
        <Boton variant="secondary" icon="search" type="submit" disabled={openingId !== null}>Buscar</Boton>
      </form>
      {error && <Aviso tone="error">{error}</Aviso>}
      {error && !data && <Boton variant="secondary" onClick={recargarLista}>Reintentar búsqueda</Boton>}
      {!data && !error && <Aviso>Cargando negocios…</Aviso>}
      {data?.items.length === 0 && <EstadoVacio icon="shops" title={search ? "Sin coincidencias" : "Todavía no tienes negocios"}>
        {search ? "Prueba con otro nombre." : "Cuando crees un negocio aparecerá aquí."}
      </EstadoVacio>}
      {data && data.items.length > 0 && <ul className="business-picker-list">
        {data.items.filter((elemento) => search || pagina !== 1 || elemento.id !== last?.id).map((elemento) => {
          const theme = temaRubro(elemento.industry);
          return <li key={elemento.id} style={theme.style}>
            <button className="picker-business" type="button" disabled={openingId !== null}
              onClick={() => void open(elemento)}>
              <span className="picker-card-top"><span className="workspace-business-icon"><Icono name={theme.icon} /></span>
              </span>
              <strong>{elemento.name}</strong>
              <span className="picker-industry">{industries.find((option) => option.id === elemento.industry)?.name ?? elemento.industry}</span>
              <span className="picker-card-link">{openingId === elemento.id ? "Abriendo…" : "Abrir negocio"}<Icono name="arrow" /></span>
            </button>
          </li>;
        })}
      </ul>}
      {(pagina > 1 || data?.hasMore) && <nav className="inline-actions pagination" aria-label="Páginas de negocios">
        <Boton variant="secondary" disabled={pagina === 1 || openingId !== null} onClick={() => goToPage(pagina - 1)}>Anterior</Boton>
        <span aria-live="polite">Página {pagina}</span>
        <Boton variant="secondary" disabled={!data?.hasMore || openingId !== null} onClick={() => goToPage(pagina + 1)}>Siguiente</Boton>
      </nav>}
    </Tarjeta>
  </div>;
}
