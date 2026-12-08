// Panel que abre el detalle de inventario conservando la lista disponible detrás. Centraliza el cierre y la presentación del diálogo.


import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import { Boton } from "../interfaz/Controles";

export function DetalleExistencias({ title: titulo, children, onDismiss }: { title: string; children: ReactNode; onDismiss: () => void }) {
  const id = useId();
  const panel = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = panel.current;
    const opener = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  return <dialog className="inventory-drawer" ref={panel} aria-labelledby={id}
    onCancel={(evento) => { evento.preventDefault(); onDismiss(); }}>
    <div className="inventory-drawer-header">
      <strong id={id}>{titulo}</strong>
      <Boton icon="close" variant="secondary" onClick={onDismiss}>Cerrar panel</Boton>
    </div>
    <div className="inventory-drawer-content">{children}</div>
  </dialog>;
}
