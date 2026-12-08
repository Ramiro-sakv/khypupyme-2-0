// Busca unidades por serie y consulta su recorrido de compra, venta, garantía e inspección.

import { useState } from "react";
import type { components } from "../../api/schema";
import { Aviso, Boton, Tarjeta, TablaDatos, CampoSeleccion, CampoTexto } from "../../interfaz/Controles";
import { useComercio, useDatosComerciales } from "../../operaciones/ContextoComercial";
import { CabeceraComercial, EstadoCarga, SinRegistros, FormularioOperacion, Paginacion, FormularioBusqueda, useFormularioComercial } from "../../operaciones/ControlesComerciales";
import { etiquetaFecha, nombreComprobante } from "../../operaciones/modelos";
import type { Page } from "../../operaciones/modelos";
import type { Serial } from "../lotes/medidas";

type UnitHistory = components["schemas"]["UnitHistory"];
export const estadosSerie: Record<string, string> = { available: "Disponible", sold: "Vendido", inspection: "En inspección", discarded: "Dado de baja" };
const movements: Record<string, string> = { released: "Inspección · volvió a existencias", discarded: "Inspección · baja",
  "warranty-open": "Reclamo de garantía abierto", "warranty-resolved": "Reclamo de garantía resuelto" };

export function HistorialSerie({ initial, filter }: { initial?: string; filter?: string }) {
  const [serial, setSerial] = useState(initial ?? "");
  const [state, setState] = useState(filter ?? "");
  const [search, setSearch] = useState("");
  const [pagina, setPage] = useState(1);
  const respuesta = useDatosComerciales<Page<Serial>>("/serials?" + new URLSearchParams({ search, page: String(pagina), ...(state ? { state } : {}) }));

  return <div className="commerce-stack"><CabeceraComercial title="Series, garantías e inspección" />
    {serial && <DetalleUnidad key={serial} serial={serial} close={() => setSerial("")} />}
    <Tarjeta>
      <FormularioBusqueda label="Buscar número de serie" onSearch={(valor) => { setSearch(valor); setPage(1); }} />
      <CampoSeleccion label="Estado de la unidad" value={state} onChange={(evento) => { setState(evento.target.value); setPage(1); }}>
        <option value="">Todos</option>
        {Object.entries(estadosSerie).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
      </CampoSeleccion>
      {!respuesta.data ? <EstadoCarga {...respuesta} /> : respuesta.data.items.length === 0 ? <SinRegistros>Recibe equipos con su número de serie desde Compras.</SinRegistros> :
        <TablaDatos caption="Equipos registrados" columns={["Serie", "Producto", "Estado", "Garantía declarada", "Acción"]}
          rows={respuesta.data.items.map((unidad) => ({ id: unidad.serial, cells: [
            unidad.serial, unidad.productName, estadosSerie[unidad.state],
            unidad.warrantyUntil ? etiquetaFecha(unidad.warrantyUntil) : "—",
            <Boton variant="secondary" onClick={() => setSerial(unidad.serial)}>Ver historial</Boton>,
          ] }))} />}
      <Paginacion index={pagina} hasMore={respuesta.data?.hasMore} onChange={setPage} />
    </Tarjeta>
  </div>;
}

// Muestra la ficha de la unidad y sus eventos confirmados para distinguir lo que pasó a ese equipo concreto.
export function DetalleUnidad({ serial, close }: { serial: string; close: () => void }) {
  const data = useDatosComerciales<UnitHistory>("/serial?" + new URLSearchParams({ serial }));
  const { showDocument, readOnly } = useComercio();
  const [inspection, setInspection] = useState(false);
  const [claim, setClaim] = useState<{ saleId: string; code: "open" | "resolved" }>();
  return <Tarjeta className="commerce-stack">
    <div className="page-heading"><h2>Serie {serial}</h2><Boton variant="plain" onClick={close}>Cerrar historial de la unidad</Boton></div>
    {!data.data ? <EstadoCarga {...data} /> : <>
      <p>{data.data.unit.productName} · {estadosSerie[data.data.unit.state]}</p>
      {data.data.unit.warrantyUntil && <p>Garantía declarada hasta {etiquetaFecha(data.data.unit.warrantyUntil)}</p>}
      {data.data.unit.state === "inspection" && <>
        <Aviso>La unidad está apartada hasta registrar el resultado de la inspección.</Aviso>
        {!readOnly && (inspection ? <EditarInspeccion serial={serial} close={() => setInspection(false)} /> :
          <Boton onClick={() => setInspection(true)}>Resolver inspección</Boton>)}
      </>}
      {claim && <EditarGarantia serial={serial} {...claim} close={() => setClaim(undefined)} />}
      <TablaDatos caption="Movimientos de la unidad" columns={["Fecha", "Operación", "Detalle", "Comprobante"]}
        rows={data.data.movements.map((movement) => ({ id: movement.entryId, cells: [
          etiquetaFecha(movement.date), movements[movement.kind] ?? nombreComprobante(movement.kind),
          [movement.note, movement.kind === "sale" && movement.warrantyUntil ? "Garantía hasta " + etiquetaFecha(movement.warrantyUntil) : ""].filter(Boolean).join(" · "),
          <div className="inline-actions">
            <Boton variant="secondary" onClick={() => showDocument(movement.entryId)}>{movement.number}</Boton>
            {!readOnly && movement.kind === "sale" && (() => {
              const last = data.data?.movements.find((elemento) => elemento.sourceId === movement.entryId && elemento.kind.startsWith("warranty-"));
              const codigo = last?.kind === "warranty-open" ? "resolved" : "open";
              return <Boton variant="plain" onClick={() => setClaim({ saleId: movement.entryId, code: codigo })}>
                {codigo === "open" ? "Registrar reclamo" : "Resolver reclamo"}
              </Boton>;
            })()}
          </div>,
        ] }))} />
    </>}
  </Tarjeta>;
}

// Registra el cambio del caso de garantía con la referencia de la unidad y la venta.
function EditarGarantia({ serial, saleId, code: codigo, close }: { serial: string; saleId: string; code: "open" | "resolved"; close: () => void }) {
  const [nota, setNote] = useState("");
  const formulario = useFormularioComercial();
  return <FormularioOperacion title={codigo === "open" ? "Registrar reclamo de garantía" : "Resolver reclamo de garantía"}
    action={codigo === "open" ? "Registrar reclamo" : "Guardar resolución"} error={formulario.error} blocked={formulario.blocked} onClose={close} onSubmit={(evento) => {
      evento.preventDefault();
      void formulario.submit(() => ({ kind: "warranty", serial, sourceId: saleId, code: codigo, note: nota }), close);
    }}>
    <CampoTexto label={codigo === "open" ? "Motivo del reclamo" : "Resolución"} required maxLength={240} value={nota}
      onChange={(evento) => setNote(evento.target.value)} />
  </FormularioOperacion>;
}

// Captura el resultado que se exige para decidir el estado que tendrá el equipo después de la inspección.
function EditarInspeccion({ serial, close }: { serial: string; close: () => void }) {
  const [resultado, setResult] = useState("available");
  const [nota, setNote] = useState("");
  const formulario = useFormularioComercial();
  return <FormularioOperacion title="Resultado de la inspección" error={formulario.error} blocked={formulario.blocked} onClose={close} onSubmit={(evento) => {
    evento.preventDefault();
    void formulario.submit(() => ({ kind: "inspection", serial, release: resultado === "available", note: nota }), close);
  }}>
    <CampoSeleccion label="Resultado" value={resultado} onChange={(evento) => setResult(evento.target.value)}><option value="available">Volver a existencias</option>
      <option value="discarded">Dar de baja por daño</option></CampoSeleccion>
    <CampoTexto label="Motivo de la decisión" required maxLength={240} value={nota} onChange={(evento) => setNote(evento.target.value)} />
  </FormularioOperacion>;
}
