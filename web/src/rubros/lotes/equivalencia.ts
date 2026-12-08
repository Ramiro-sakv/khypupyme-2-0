import { unidadBase, etiquetaCantidad } from "./medidas";

export function equivalencia(importe: number, unidad: string) {
  return etiquetaCantidad(importe) + " " + (unidad === "piece" && importe !== 1 ? "unidades" : unidadBase(unidad));
}
