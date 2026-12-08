// Solicita al servidor la exportación comercial del negocio abierto. Guarda el resultado como archivo para consulta o respaldo de registros.

import { useState } from "react";
import { get } from "../infraestructura/clienteApi";
import { descargarArchivo } from "../infraestructura/instalacion/plataforma";
import { Aviso, Boton } from "../interfaz/Controles";
import { useComercio } from "../operaciones/ContextoComercial";

export function ExportarRegistros() {
  const { path: ruta } = useComercio();
  const [procesando, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Solicita primero los datos del negocio y solo entonces ofrece el archivo mediante el mecanismo de descarga de la plataforma.
  async function save() {
    setBusy(true);
    setError("");
    try {
      const data = await get<{ business: { id: string } }>(ruta + "/export");
      await descargarArchivo(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), "khypupyme-" + data.business.id + ".json");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudieron exportar los registros.");
    } finally { setBusy(false); }
  }
  return <div><Boton variant="secondary" icon="document" disabled={procesando} onClick={() => void save()}>
    {procesando ? "Preparando exportación…" : "Descargar mis datos"}</Boton>{error && <Aviso tone="error">{error}</Aviso>}</div>;
}
