import { useState } from "react";
import { Button, Card, TextField } from "../ui/Primitives";
import type { BusinessView } from "./BusinessWorkspace";

type Respuesta = {
  pregunta: string;
  pasos: string;
  palabras: string;
  acceso?: { vista: BusinessView; texto: string };
};

const respuestas: Respuesta[] = [
  {
    pregunta: "¿Dónde veo cuánto efectivo debería haber?",
    pasos: "Abre Caja y revisa la sesión abierta. Efectivo esperado reúne el fondo inicial y los movimientos en efectivo registrados. Compara esa cifra con el dinero contado antes de cerrar.",
    palabras: "saldo plata dinero cierre sesión apertura arqueo",
    acceso: { vista: "caja", texto: "Ir a Caja" },
  },
  {
    pregunta: "¿Cómo compruebo si queda un producto?",
    pasos: "Entra a Inventario y abre Almacén. Busca por nombre o código y abre las existencias. Revisa la medida, variante, lote o serie que corresponde a tu operación.",
    palabras: "stock saldo inventario madera vencimiento medida sin stock",
    acceso: { vista: "catalogo", texto: "Ir a Inventario" },
  },
  {
    pregunta: "¿Qué hago si la compra o venta quedó pendiente?",
    pasos: "Vuelve a la operación y consulta el estado de la solicitud pendiente. Si ya aparece confirmada, recupera el comprobante. Usa el reintento de esa misma solicitud cuando corresponda.",
    palabras: "conexión sin internet error red confirmar reintentar caída",
    acceso: { vista: "historial", texto: "Ir a Historial" },
  },
  {
    pregunta: "¿Cómo encuentro o guardo un comprobante?",
    pasos: "Entra a Documentos y abre la operación. Allí puedes revisar las cantidades y los importes y guardar su PDF.",
    palabras: "descargar pdf recibo venta compra",
    acceso: { vista: "documentos", texto: "Ir a Documentos" },
  },
  {
    pregunta: "¿Dónde registro una devolución?",
    pasos: "Abre el comprobante de la venta original y elige Registrar devolución si está disponible. Revisa las líneas, los importes y el motivo antes de confirmar.",
    palabras: "reembolso reclamo devolver cambio historial",
    acceso: { vista: "documentos", texto: "Buscar la venta original" },
  },
  {
    pregunta: "¿Por qué no veo el código de ingreso?",
    pasos: "Confirma la dirección escrita y revisa Spam. Si el código venció, pide uno nuevo desde la pantalla de acceso. El piloto usa el correo invitado por el titular.",
    palabras: "correo email gmail código registro recuperar contraseña iniciar sesión",
  },
];

function normalizar(texto: string) {
  return texto.toLocaleLowerCase("es").normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ");
}

const palabrasPuente = new Set(["el", "la", "los", "las", "de", "mi", "que", "como", "donde", "en", "un", "una", "ver", "veo"]);

export function AyudaRapida({ navegar }: { navegar: (vista: BusinessView) => void }) {
  const [consulta, cambiarConsulta] = useState("");
  const palabras = normalizar(consulta).trim().split(/\s+/u).filter((palabra) => palabra && !palabrasPuente.has(palabra));
  const visibles = respuestas.filter(({ pregunta, pasos, palabras: etiquetas }) => {
    const contenido = normalizar([pregunta, pasos, etiquetas].join(" "));
    return palabras.every((palabra) => contenido.includes(palabra));
  });

  return <Card className="help-guide">
    <h2>Ayuda rápida</h2>
    <TextField label="Buscar una respuesta" type="search" maxLength={100}
      placeholder="Caja, inventario o comprobantes" value={consulta}
      onChange={(evento) => cambiarConsulta(evento.target.value)} />
    <p role="status" className="muted">{visibles.length === 0
      ? "No encontramos una respuesta para esa búsqueda."
      : visibles.length === 1 ? "1 respuesta" : `${visibles.length} respuestas`}</p>
    {visibles.map(({ pregunta, pasos, acceso }) => <details key={pregunta} className="trade-help">
      <summary>{pregunta}</summary>
      <p>{pasos}</p>
      {acceso && <Button variant="plain" onClick={() => navegar(acceso.vista)}>{acceso.texto}</Button>}
    </details>)}
    <details className="trade-help">
      <summary>Preparar una consulta para el responsable del negocio</summary>
      <p>Indica qué pantalla usabas, qué intentaste y la referencia del error si aparece. Omite contraseñas, códigos de ingreso y datos de pago.</p>
    </details>
  </Card>;
}
