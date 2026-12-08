import { useState } from "react";
import { Aviso, Boton, CampoTexto, Tarjeta } from "../interfaz/Controles";
import { change, descargarRecurso } from "../infraestructura/clienteApi";
import { base64, descargarArchivo } from "../infraestructura/instalacion/plataforma";
import { useComercio, useDatosComerciales } from "../operaciones/ContextoComercial";

type FacturaProveedor = { formato: "pdf" | "xml"; bytes: number; registradoEn: string };
const maximoBytes = 2 * 1024 * 1024;

export function FacturasProveedor({ compra, numero }: { compra: string; numero: string }) {
  const { path, readOnly } = useComercio();
  const recurso = "/purchases/" + compra + "/supplier-files";
  const archivos = useDatosComerciales<FacturaProveedor[]>(recurso);
  const [seleccion, cambiarSeleccion] = useState<File>();
  const [ocupado, cambiarOcupado] = useState(false);
  const [mensaje, cambiarMensaje] = useState("");
  const [error, cambiarError] = useState("");

  async function adjuntar(archivo: File) {
    const formato = archivo.name.split(".").at(-1)?.toLowerCase();
    cambiarMensaje("");
    cambiarError("");
    if ((formato !== "pdf" && formato !== "xml") || archivo.size === 0 || archivo.size > maximoBytes) {
      cambiarError("Selecciona un archivo PDF o XML de hasta 2 MB.");
      return false;
    }
    cambiarOcupado(true);
    try {
      await change(path + recurso + "/" + formato, "PUT", { contenido: base64(new Uint8Array(await archivo.arrayBuffer())) });
      archivos.reload();
      cambiarSeleccion(undefined);
      cambiarMensaje("Factura del proveedor guardada con esta compra.");
      return true;
    } catch (fallo) {
      cambiarError(fallo instanceof Error ? fallo.message : "No se pudo guardar el archivo.");
      return false;
    } finally {
      cambiarOcupado(false);
    }
  }

  async function descargar(formato: FacturaProveedor["formato"]) {
    cambiarError("");
    cambiarOcupado(true);
    try {
      const blob = await descargarRecurso(path + recurso + "/" + formato);
      await descargarArchivo(blob, numero + "-factura-proveedor." + formato);
    } catch (fallo) {
      cambiarError(fallo instanceof Error ? fallo.message : "No se pudo descargar el archivo.");
    } finally {
      cambiarOcupado(false);
    }
  }

  return <Tarjeta>
    <h2>Factura del proveedor</h2>
    {archivos.error ? <Aviso tone="error">{archivos.error}</Aviso> :
      archivos.data?.length ? <div className="inline-actions">
        {archivos.data.map(({ formato }) => <Boton key={formato} icon="document" variant="secondary" disabled={ocupado}
          onClick={() => void descargar(formato)}>Descargar {formato.toUpperCase()} del proveedor</Boton>)}
      </div> : <p>{archivos.data ? "Esta compra aún no tiene un archivo del proveedor." : "Consultando archivos de la compra…"}</p>}
    {!readOnly && archivos.data && archivos.data.length < 2 && <form className="account-form" onSubmit={(evento) => {
      evento.preventDefault();
      if (!seleccion || ocupado) return;
      const formulario = evento.currentTarget;
      void adjuntar(seleccion).then((guardado) => { if (guardado) formulario.reset(); });
    }}>
      <CampoTexto label="Archivo del proveedor" hint="Un archivo por formato. PDF o XML de hasta 2 MB."
        type="file" accept=".pdf,.xml,application/pdf,application/xml,text/xml" disabled={ocupado}
        onChange={(evento) => cambiarSeleccion(evento.currentTarget.files?.[0])} />
      <Boton type="submit" variant="secondary" disabled={!seleccion || ocupado}>{ocupado ? "Procesando…" : "Adjuntar factura del proveedor"}</Boton>
    </form>}
    {mensaje && <Aviso tone="success">{mensaje}</Aviso>}
    {error && <Aviso tone="error">{error}</Aviso>}
  </Tarjeta>;
}
