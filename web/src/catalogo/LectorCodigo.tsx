import { useRef, useState } from "react";
import { ErrorApi, get } from "../infraestructura/clienteApi";
import { Boton, CampoTexto } from "../interfaz/Controles";
import { useComercio } from "../operaciones/ContextoComercial";
import type { Product } from "../operaciones/modelos";

// Recibe el lector como teclado. Refuerza el flujo de escanear o escribir un código y usar Enter para añadir el producto.
export function LectorCodigo({ add, disabled, focus, accepts }: {
  add: (product: Product) => void; disabled: boolean; focus?: boolean; accepts: (product: Product) => boolean;
}) {
  const { path: ruta } = useComercio();
  const field = useRef<HTMLInputElement>(null);
  const [codigo, setCode] = useState("");
  const [procesando, setBusy] = useState(false);
  const [estado, setStatus] = useState("");
  const [error, setError] = useState("");
  return <form className="barcode-field" onSubmit={async (evento) => {
    evento.preventDefault();
    if (disabled || procesando) return;
    if (!codigo.trim()) {
      setError("Escribe o escanea el código del producto. [400]");
      setStatus("");
      field.current?.focus();
      return;
    }
    setBusy(true); setError(""); setStatus("");
    try {
      const producto = await get<Product>(ruta + "/products/code?" + new URLSearchParams({ code: codigo.trim() }));
      if (!accepts(producto)) {
        setError("Este producto no se puede añadir a esta operación. [400]");
        return;
      }
      add(producto); setCode(""); setStatus(producto.name + " añadido.");
    } catch (error) {
      setError(error instanceof ErrorApi && error.status === 404 ? "No hay un producto activo con ese código. [404]" :
        error instanceof Error ? error.message : "No se pudo consultar el código.");
    } finally { setBusy(false); field.current?.focus(); }
  }}>
    <CampoTexto ref={field} data-entry-focus={focus || undefined} label="Código o lector"
      hint="Escanea el código o escríbelo y pulsa Enter." error={error || undefined}
      value={codigo} maxLength={40} disabled={disabled} onChange={(evento) => { setCode(evento.target.value); setError(""); setStatus(""); }} />
    <Boton type="submit" icon="barcode" disabled={disabled || procesando}>{procesando ? "Buscando…" : "Añadir por código"}</Boton>
    {estado && <small role="status">{estado}</small>}
  </form>;
}
