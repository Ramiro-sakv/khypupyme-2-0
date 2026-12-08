// Consulta disponibilidad para lo que el usuario prepara en el carrito. La confirmación de la operación realiza otra validación en el servidor.

import { useEffect, useState } from "react";
import { change } from "../infraestructura/clienteApi";
import type { components } from "../api/schema";
import { useComercio } from "../operaciones/ContextoComercial";
import { desdeUnidadBase, etiquetaCantidad, etiquetasUnidades } from "../rubros/lotes/medidas";
type Schema = components["schemas"];
export type LineaDisponibilidad = Schema["StockLine"];
type StockCheck = Schema["StockCheck"];

// Relaciona la respuesta con una versión y una lista concreta del carrito. Cambiar cantidades o medidas exige consultar la nueva disponibilidad.
export function useDisponibilidad(lineas: LineaDisponibilidad[], receiving: boolean, cotizacion: boolean, version: number) {
  // Usa la ruta del negocio actual y su revisión de datos.
  const { path: ruta, revision } = useComercio();
  const [attempt, setAttempt] = useState(0);
  const [resultado, setResult] = useState<{ key: string; checks?: StockCheck[]; error?: string }>();
  // Sin líneas, no hay nada que consultar.
  const cuerpo = lineas.length ? JSON.stringify({ lines: lineas, receiving, quote: cotizacion }) : "";
  // La clave cambia si se edita el carrito, se actualiza el negocio o se pide un reintento.
  const key = JSON.stringify([ruta, revision, attempt, version, cuerpo]);

  useEffect(() => {
    if (!cuerpo) return;
    const abort = new AbortController();
    // Espera brevemente para agrupar cambios rápidos al escribir cantidades.
    const timer = window.setTimeout(() => {
      void change<StockCheck[]>(ruta + "/availability", "POST", JSON.parse(cuerpo), abort.signal).then((checks) => {
        if (!abort.signal.aborted) setResult({ key, checks });
      }).catch((failure: unknown) => {
        if (!abort.signal.aborted) setResult({ key, error: failure instanceof Error ? failure.message : "No se pudo consultar el almacén." });
      });
    }, 180);
    return () => {
      // Cancela la consulta anterior si cambian los datos o se cierra la pantalla.
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [key, ruta, cuerpo]);

  // Presenta el resultado solo si corresponde al carrito actual.
  return {
    checks: resultado?.key === key ? resultado.checks : undefined,
    error: resultado?.key === key ? resultado.error : undefined,
    loading: !!cuerpo && resultado?.key !== key,
    retry: () => setAttempt((valor) => valor + 1)
  };
}

// Presenta pedido, disponible y faltante. Si el servidor indica un motivo, lo muestra junto a la cantidad que se está revisando.
export function AvisoDisponibilidad({ row: fila, unit: unidad, countUnit }: { row?: StockCheck; unit?: string; countUnit?: string }) {
  if (!fila) return <>Disponibilidad por comprobar</>;
  const faltante = Math.max(0, fila.requested - fila.available);
  const importe = (valor: number) => etiquetaCantidad(unidad ? desdeUnidadBase(valor, unidad) : valor);
  const unitLabel = countUnit ?? (unidad === "piece" ? "unidades" : unidad ? etiquetasUnidades[unidad] : "");
  return <span className={faltante ? "trade-issue" : undefined}>
    {fila.available === 0 && "Sin stock · "}{fila.lot && "Lote " + fila.lot + " · "}
    Pedido {importe(fila.requested)} · Disponible {importe(fila.available)}{unitLabel && " " + unitLabel}
    {faltante > 0 && " · Faltan " + importe(faltante)}{fila.reason && " · " + fila.reason}
  </span>;
}
