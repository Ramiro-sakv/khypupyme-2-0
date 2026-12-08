// Reúne controles de búsqueda, paginación, pago y formularios comerciales. Así Caja, Ventas y Catálogo comparten el mismo manejo de interacción.

import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Aviso, Boton, Tarjeta, EstadoVacio, CampoSeleccion, CampoTexto } from "../interfaz/Controles";
import { useComercio } from "./ContextoComercial";
import { methods } from "./modelos";
import type { CommandInput, CommandResult } from "./modelos";
import type { MarcaBorrador } from "./almacenLocal";

export function CabeceraComercial({ title: titulo, children }: { title: string; children?: ReactNode }) {
  return <div className="page-heading commerce-heading">
    <h1 tabIndex={-1}>{titulo}</h1>{children}
  </div>;
}

export function EstadoCarga({ error, reload }: { error?: string; reload: () => void }) {
  return error ? <><Aviso tone="error">{error}</Aviso><Boton variant="secondary" onClick={reload}>Reintentar</Boton></>
    : <p role="status">Consultando registros…</p>;
}

export function SinRegistros({ children = "Aquí aparecerán las operaciones confirmadas." }: { children?: ReactNode }) {
  return <EstadoVacio icon="document" title="Todavía no hay registros">{children}</EstadoVacio>;
}

// Usa hasMore de la respuesta para saber si hay otra página. Es suficiente para navegar sin calcular el total de filas en la interfaz.
export function Paginacion({ index, hasMore, onChange }: { index: number; hasMore?: boolean; onChange: (page: number) => void }) {
  if (index === 1 && !hasMore) return null;
  return <nav className="inline-actions pagination" aria-label="Páginas del listado">
    <Boton variant="secondary" disabled={index <= 1} onClick={() => onChange(index - 1)}>Anterior</Boton>
    <span>Página {index}</span>
    <Boton variant="secondary" disabled={!hasMore} onClick={() => onChange(index + 1)}>Siguiente</Boton>
  </nav>;
}

// Algunas pantallas consultan mientras se escribe y otras esperan el envío. La opción instant mantiene ambos recorridos con el mismo campo.
export function FormularioBusqueda({ label, onSearch, instant = false }: { label: string; onSearch: (query: string) => void; instant?: boolean }) {
  const [valor, setValue] = useState("");
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return <form className="inline-actions commerce-search" onSubmit={(evento) => {
    evento.preventDefault();
    window.clearTimeout(timer.current);
    onSearch(valor.trim());
  }}>
    <CampoTexto label={label} value={valor} type="search" maxLength={80} onChange={(evento) => {
      const siguiente = evento.target.value;
      setValue(siguiente);
      window.clearTimeout(timer.current);
      const term = siguiente.trim();
      if (instant && term.length !== 1) timer.current = window.setTimeout(() => onSearch(term), 300);
    }} />
    <Boton type="submit" variant="secondary" icon="search">Buscar</Boton>
  </form>;
}

export function CampoPago({ value: valor, onChange, credit = false, cash = true, disabled }: {
  value: string; onChange: (value: string) => void; credit?: boolean; cash?: boolean; disabled?: boolean;
}) {
  return <CampoSeleccion label="Forma de pago" value={valor} disabled={disabled} onChange={(evento) => onChange(evento.target.value)}>
    {!valor && <option value="" disabled>Elige la forma de pago</option>}
    {Object.entries(methods).filter(([key]) => (credit || key !== "credit") && (cash || key !== "cash"))
      .map(([key, nombre]) => <option key={key} value={key}>{nombre}</option>)}
  </CampoSeleccion>;
}

// Conecta el formulario con el contexto del negocio y reúne el estado de envío, mensajes y resultado.
export function useFormularioComercial(allowReadOnly = false) {
  const workspace = useComercio();
  const [error, setError] = useState("");
  const [processing, setProcessing] = useState(false);

  async function submit(
    prepare: () => CommandInput | Promise<CommandInput>,
    complete: (result: CommandResult) => void | Promise<void>,
    stamp?: () => Promise<MarcaBorrador | undefined>,
  ) {
    setError("");
    setProcessing(true);
    try {
      // Prepara los datos y asegura el borrador antes de enviar el comando.
      // complete recibe el resultado confirmado y abre el comprobante si la pantalla lo pide.
      await complete(await workspace.execute(await prepare(), await stamp?.()));
    } catch (failure) {
      // Muestra el mensaje de validación o de red en el formulario.
      setError(failure instanceof Error ? failure.message : "No se pudo completar la operación.");
    } finally {
      setProcessing(false);
    }
  }

  // Desactiva los envíos mientras hay una operación en curso o pendiente.
  return {
    error,
    submit,
    processing,
    blocked: processing || workspace.busy || !!workspace.pending || !workspace.ready ||
      (workspace.readOnly && !allowReadOnly)
  };
}

// Recibe la captura de cada operación y sus estados de error o bloqueo para compartir el mismo pie de formulario.
export function FormularioOperacion({ title: titulo, onClose, children, error, blocked, action = "Guardar", onSubmit }: {
  title: string; onClose?: () => void; children: ReactNode; error: string; blocked: boolean; action?: string;
  onSubmit: (event: FormEvent) => void;
}) {
  return <Tarjeta className="commerce-editor">
    <h2>{titulo}</h2>
    <form className="account-form" onSubmit={onSubmit}>
      {children}
      {error && <Aviso tone="error">{error}</Aviso>}
      <div className="inline-actions">
        {onClose && <Boton variant="secondary" onClick={onClose}>Cancelar</Boton>}
        <Boton type="submit" icon="check" disabled={blocked}>{action}</Boton>
      </div>
    </form>
  </Tarjeta>;
}
