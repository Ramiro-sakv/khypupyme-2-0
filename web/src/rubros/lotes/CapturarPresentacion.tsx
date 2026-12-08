import { CampoSeleccion, CampoTexto } from "../../interfaz/Controles";
import type { Product } from "../../operaciones/modelos";
import { unidadesMinoristas, etiquetasUnidades } from "./medidas";
import type { Measure } from "./medidas";

// Muestra la cantidad y presentación admitidas. Por ejemplo, comprar por rollo y vender por metro requiere distinguir esas unidades.
export function CapturarPresentacion({ profile, quantity: cantidad, measure, buying, mixed, boxSale, bag, lockedQuantity, disabled, onQuantity, onMeasure }: {
  profile: NonNullable<Product["retail"]>; quantity: string; measure: Omit<Measure, "quantity">; buying: boolean; mixed?: boolean; disabled: boolean;
  boxSale?: boolean; bag?: boolean; lockedQuantity?: boolean;
  onQuantity: (quantity: string) => void; onMeasure: (measure: Omit<Measure, "quantity">) => void;
}) {
  return <div className="store-fields">
    <CampoTexto label={bag ? "Bolsas" : (mixed || boxSale) && measure.unit === "box" ? "Cajas" : "Cantidad"}
      inputMode="decimal" value={cantidad} disabled={disabled} readOnly={lockedQuantity}
      onChange={(evento) => onQuantity(evento.target.value)} />
    <CampoSeleccion label="Unidad" value={measure.unit} disabled={disabled} onChange={(evento) => onMeasure({ ...measure, unit: evento.target.value, loose: undefined })}>
      {unidadesMinoristas(profile, buying, mixed, boxSale).map((unidad) => <option value={unidad} key={unidad}>
        {unidad === "box" && mixed ? "Cajas y sueltos" : unidad === "piece" && bag ? "bolsa" : unidad === "piece" && boxSale ? "pieza" : etiquetasUnidades[unidad]}</option>)}
    </CampoSeleccion>
    {mixed && measure.unit === "box" && <CampoTexto label="Unidades sueltas" type="number" min={0} max={1_000_000}
      step={1} value={measure.loose ?? 0} disabled={disabled} onChange={(evento) => onMeasure({ ...measure, loose: Number(evento.target.value) })} />}
    {buying && profile.trackLots && <>
      <CampoTexto label="Código del lote" maxLength={60} value={measure.lot ?? ""} disabled={disabled}
        onChange={(evento) => onMeasure({ ...measure, lot: evento.target.value })} />
      <CampoTexto label="Vencimiento del lote (opcional)" type="date" value={measure.expiresOn ?? ""} disabled={disabled}
        onChange={(evento) => onMeasure({ ...measure, expiresOn: evento.target.value || undefined })} />
    </>}
  </div>;
}
