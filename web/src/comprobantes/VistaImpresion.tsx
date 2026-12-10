import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Aviso, Boton } from "../interfaz/Controles";
import { abrirImpresion } from "../infraestructura/instalacion/plataforma";
import { bob, esComprobanteOperativo, etiquetaFecha, etiquetaFormaPago, importeComprobante, nombreComprobante } from "../operaciones/modelos";
import type { EntryDocument } from "../operaciones/modelos";
import { cantidadLinea, describirLinea, tarifaLinea } from "../rubros/lotes/medidas";
import { maderaDeComprobante, unidadDeComprobante } from "../rubros/maderas/medidas";
import { CamposDeImpresion } from "./ConfigurarImpresion";
import { leerPreferenciasImpresion } from "./preferenciasImpresion";
import type { FormatoImpresion } from "./preferenciasImpresion";
import "./impresion.css";
import estilosImpresion from "./impresion.css?inline";

function ComprobanteImpreso({ registro, formato, copia }: {
  registro: EntryDocument; formato: FormatoImpresion; copia?: "Cliente" | "Negocio";
}) {
  const importe = importeComprobante(registro);
  const transferencia = registro.kind === "open-cement";
  const deCompra = registro.kind === "purchase";
  const admiteFirma = ["repair-receipt", "work-receipt", "delivery-receipt"].includes(registro.kind);

  return <article className={`comprobante-impreso formato-${formato}`} aria-label={copia ? "Copia para " + copia.toLowerCase() : "Comprobante impreso"}>
    <header className="impreso-cabecera">
      <strong>{registro.businessName}</strong>
      <span>{deCompra ? "Recepción de mercadería" : nombreComprobante(registro.kind)}</span>
      <b>{registro.number}</b>
      <span>Comprobante no fiscal</span>
      {copia && <span>{copia === "Negocio" ? "COPIA PARA EL NEGOCIO" : "COPIA PARA EL CLIENTE"}</span>}
      {registro.practice && <b>PRÁCTICA — DATOS FICTICIOS</b>}
    </header>
    <p>{etiquetaFecha(registro.date)}</p>
    {registro.expiresOn && <p>Vigente hasta {etiquetaFecha(registro.expiresOn)}</p>}
    {registro.customerName && <p>{registro.customerName}</p>}
    {registro.method && <p>Pago · {etiquetaFormaPago(registro.method)}</p>}
    {registro.sourceNumber && <p>Operación de origen · {registro.sourceNumber}</p>}
    {registro.work && <p>Trabajo · {registro.work.title}</p>}
    {registro.note && <p className="impreso-nota">{registro.note}</p>}

    {registro.lines.length > 0 && <ul className="impreso-lineas">
      {registro.lines.map((linea) => {
        const detalle = describirLinea(linea);
        const cantidad = linea.timber ? linea.quantity + (linea.quantity === 1 ? " pieza" : " piezas") : cantidadLinea(linea);
        return <li key={linea.lineId}>
          <b>{linea.name}</b>
          {linea.code && <div>{linea.code}</div>}
          {linea.timber && <div>{maderaDeComprobante(registro, linea)}</div>}
          {detalle && <div>{detalle}</div>}
          <div className="impreso-importes">
            <span>{cantidad}{!transferencia && " · " + bob(linea.unitMinor) + unidadDeComprobante(registro, linea) + tarifaLinea(linea)}</span>
            <b>{bob(linea.subtotalMinor)}</b>
          </div>
        </li>;
      })}
    </ul>}
    {registro.containers.length > 0 && <div className="impreso-envases">
      <b>Envases</b>
      <ul>
        {registro.containers.map((envase) => <li key={envase.name}>{envase.name} · {[
          envase.added ? `Ingresaron ${envase.added}` : "",
          envase.delivered ? `Entregados ${envase.delivered}` : "",
          envase.returned ? `Devueltos ${envase.returned}` : "",
          envase.customerBalance != null ? `Saldo del cliente ${envase.customerBalance}` : "",
        ].filter(Boolean).join(" · ")}</li>)}
      </ul>
    </div>}
    <div className="impreso-resumen">
      {registro.discountMinor !== 0 && <p className="impreso-importes"><span>Descuento</span><span>{bob(registro.discountMinor)}</span></p>}
      {!esComprobanteOperativo(registro.kind) && <p className="impreso-importes impreso-total"><b>{importe.label}</b><b>{bob(importe.minor)}</b></p>}
      {registro.debtDeltaMinor !== 0 && <p>Movimiento del fiado · {bob(registro.debtDeltaMinor)}</p>}
      {copia === "Negocio" && registro.cashDeltaMinor !== 0 && <p>Movimiento de Caja · {bob(registro.cashDeltaMinor)}</p>}
    </div>
    {admiteFirma && <p className="impreso-firma">Firma y nombre de quien recibe</p>}
  </article>;
}

export function VistaImpresion({ registro, ambito, cerrar }: {
  registro: EntryDocument; ambito: string; cerrar: () => void;
}) {
  const [preferencias, cambiar] = useState(() => leerPreferenciasImpresion(ambito));
  const [error, cambiarError] = useState("");
  const [procesando, cambiarProceso] = useState(false);
  const dialogo = useRef<HTMLDialogElement>(null);
  const papel = useRef<HTMLDivElement>(null);
  const titulo = useId();

  useEffect(() => {
    const panel = dialogo.current;
    if (panel && !panel.open) panel.showModal();
  }, []);

  async function imprimir() {
    if (!papel.current || procesando) return;
    cambiarError("");
    cambiarProceso(true);
    try {
      await abrirImpresion(registro.number, papel.current.outerHTML, estilosImpresion);
    } catch {
      cambiarError("No se pudo abrir el diálogo de impresión. Puedes volver a intentar o guardar el PDF.");
    } finally {
      cambiarProceso(false);
    }
  }

  return createPortal(<dialog className="panel-impresion" aria-labelledby={titulo} ref={dialogo} onClose={cerrar}>
    <header className="impresion-controles">
      <div className="impresion-cabecera">
        <h2 id={titulo}>Vista previa de impresión</h2>
        <Boton variant="secondary" icon="close" onClick={() => dialogo.current?.close()}>Cerrar</Boton>
      </div>
      <div className="impresion-ajustes">
        <CamposDeImpresion preferencias={preferencias} cambiar={cambiar} />
        <Boton icon="print" onClick={() => void imprimir()} disabled={procesando}>{procesando ? "Abriendo…" : "Imprimir"}</Boton>
      </div>
      {error && <Aviso tone="error">{error}</Aviso>}
    </header>
    <div className="papel-comprobante" aria-label="Páginas para imprimir" ref={papel}>
      <ComprobanteImpreso registro={registro} formato={preferencias.formato} copia={preferencias.copiaNegocio ? "Cliente" : undefined} />
      {preferencias.copiaNegocio && <ComprobanteImpreso registro={registro} formato={preferencias.formato} copia="Negocio" />}
    </div>
  </dialog>, window.document.body);
}
