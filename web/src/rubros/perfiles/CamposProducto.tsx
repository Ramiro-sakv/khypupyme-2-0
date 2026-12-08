// Define los campos comerciales de la ficha según el rubro y prepara los datos para el alta o la edición.

import { CampoSeleccion, CampoTexto } from "../../interfaz/Controles";
import type { Product } from "../../operaciones/modelos";
import { etiquetasUnidades } from "../lotes/medidas";

type Fields = { kind: string; unit: string; box: string; reorder: string; tracked: boolean; model: string; size: string; color: string;
  warranty: string; brand: string; presentation: string; tone: string; roll: string; afterOpeningMonths: string };
const kinds = { convenience: "Tienda por unidad, peso o volumen", grocery: "Abarrotes por presentación o medida",
  beverages: "Bebidas por caja y sueltos", cosmetics: "Cosmético con lotes", pets: "Producto envasado o fraccionado",
  clothing: "Variante por talla y color", footwear: "Par por talla y color",
  appliances: "Equipo por número de serie", electronics: "Equipo por número de serie", hardware: "Piezas, cajas o metros",
  stationery: "Servicio de impresión", ceramics: "Cerámica por cajas y piezas", cement: "Cemento por bolsas y lote" };

export const rubroConVariantes = (industry?: string) => industry === "clothing" || industry === "footwear";
export const rubroConEquipos = (industry?: string) => industry === "appliances" || industry === "electronics";

export function rubroConMedidas(industry?: string) {
  return industry === "convenience" || industry === "grocery" || industry === "beverages" || industry === "cosmetics" ||
    industry === "pets" || industry === "hardware" || industry === "ceramics" || industry === "cement";
}

export function rubroMinorista(industry?: string): industry is keyof typeof kinds {
  return rubroConMedidas(industry) || rubroConVariantes(industry) || rubroConEquipos(industry) || industry === "stationery";
}

// Toma los datos de una ficha existente al editar. En un alta comienza con valores que encajan en el rubro.
export function camposInicialesProducto(industry?: string, producto?: Product): Fields {
  const kind = producto ? producto.retail ? industry ?? "convenience" : producto.apparel ? industry ?? "clothing" :
    producto.equipment ? industry ?? "appliances" : producto.specialty?.printing ? "stationery" : "simple" : industry ?? "simple";
  return { kind, unit: producto?.retail?.unit ?? "piece", box: String(producto?.retail?.boxSize ?? (industry === "ceramics" ? 6 : 1)),
    reorder: String(producto?.retail?.reorder ?? 0), tracked: producto?.retail?.trackLots ?? (industry === "cosmetics" || industry === "cement"),
    model: producto?.apparel?.model ?? "", size: producto?.apparel?.size ?? "", color: producto?.apparel?.color ?? "",
    warranty: String(producto?.equipment?.warrantyMonths ?? 12), brand: producto?.cosmetic?.brand ?? "",
    presentation: producto?.cosmetic?.presentation ?? "", tone: producto?.cosmetic?.tone ?? "", roll: String(producto?.retail?.rollLength ?? 50),
    afterOpeningMonths: producto?.cosmetic?.afterOpeningMonths?.toString() ?? "" };
}

// Prepara la parte especializada del comando con los valores capturados por el editor de catálogo.
export function comandoFichaProducto(fields: Fields) {
  return {
    retailProduct: rubroConMedidas(fields.kind) ? { unit: fields.unit, boxSize: fields.unit === "piece" ? Number(fields.box) : 1,
      trackLots: fields.tracked || requiereLotes(fields), reorder: Number(fields.reorder),
      rollLength: fields.unit === "m" ? Number(fields.roll) : undefined } : undefined,
    cosmeticProduct: fields.kind === "cosmetics" ? { brand: fields.brand, presentation: fields.presentation, tone: fields.tone,
      afterOpeningMonths: Number(fields.afterOpeningMonths) } : undefined,
    apparelProduct: rubroConVariantes(fields.kind) ? { model: fields.model, size: fields.size, color: fields.color } : undefined,
    equipmentProduct: rubroConEquipos(fields.kind) ? { warrantyMonths: Number(fields.warranty) } : undefined,
  };
}

export function CamposProducto({ industry, edits, fields, setFields }: {
  industry: keyof typeof kinds; edits: boolean; fields: Fields; setFields: (fields: Fields) => void;
}) {
  return <>
    {!edits && <CampoSeleccion label="Control de existencias" value={fields.kind} onChange={(evento) => setFields({ ...fields, kind: evento.target.value })}>
      <option value={industry}>{kinds[industry]}</option><option value="simple">{industry === "electronics" ? "Accesorio por cantidad" : "Producto simple por piezas"}</option>
    </CampoSeleccion>}
    {rubroConMedidas(fields.kind) && <>
      <CampoSeleccion label="Unidad de la tarifa de venta" value={fields.unit} disabled={edits}
        onChange={(evento) => setFields({ ...fields, unit: evento.target.value })}>
        {(fields.kind === "hardware" ? ["piece", "m"] : fields.kind === "ceramics" || fields.kind === "cement" ? ["piece"] : ["piece", "g", "kg", "lb", "ml", "l"])
          .map((unidad) => <option key={unidad} value={unidad}>{fields.kind === "cement" ? "bolsa" : etiquetasUnidades[unidad]}</option>)}
      </CampoSeleccion>
      {fields.unit === "m" && <CampoTexto label="Metros por rollo" type="number" required min={0.001} max={100_000} step={0.001}
        disabled={edits} value={fields.roll} onChange={(evento) => setFields({ ...fields, roll: evento.target.value })} />}
      {fields.unit === "piece" && fields.kind !== "cement" && <CampoTexto label={fields.kind === "ceramics" ? "Piezas por caja" : "Unidades por caja"}
        type="number" required min={fields.kind === "ceramics" ? 2 : 1} max={100_000} value={fields.box} disabled={edits}
        onChange={(evento) => setFields({ ...fields, box: evento.target.value })} />}
      <CampoTexto label={"Mínimo de reposición (" + etiquetasUnidades[fields.unit] + ")"} type="number" min={0} step={fields.unit === "piece" ? 1 : 0.001}
        required value={fields.reorder} onChange={(evento) => setFields({ ...fields, reorder: evento.target.value })} />
      <label className="trade-check"><input type="checkbox" checked={fields.tracked || requiereLotes(fields)} disabled={edits || requiereLotes(fields)}
        onChange={(evento) => setFields({ ...fields, tracked: evento.target.checked })} />Controlar lotes y vencimientos</label>
      {requiereLotes(fields) && <small>Los lotes identifican el origen de cada salida de este producto.</small>}
    </>}
    {fields.kind === "cosmetics" && <div className="store-fields">
      <CampoTexto label="Marca" required maxLength={80} value={fields.brand} onChange={(evento) => setFields({ ...fields, brand: evento.target.value })} />
      <CampoTexto label="Presentación" required maxLength={80} value={fields.presentation} onChange={(evento) => setFields({ ...fields, presentation: evento.target.value })} />
      <CampoTexto label="Tono (opcional)" maxLength={60} value={fields.tone} onChange={(evento) => setFields({ ...fields, tone: evento.target.value })} />
      <CampoTexto label="Duración tras apertura (meses)" hint="Usa el número indicado en el envase. El vencimiento se registra por lote."
        type="number" min={1} max={120} value={fields.afterOpeningMonths}
        onChange={(evento) => setFields({ ...fields, afterOpeningMonths: evento.target.value })} />
    </div>}
    {rubroConVariantes(fields.kind) && <div className="store-fields">
      <CampoTexto label="Modelo" required maxLength={80} value={fields.model} disabled={edits}
        onChange={(evento) => setFields({ ...fields, model: evento.target.value })} />
      <CampoTexto label="Talla" required maxLength={24} value={fields.size} disabled={edits}
        onChange={(evento) => setFields({ ...fields, size: evento.target.value })} />
      <CampoTexto label="Color" required maxLength={40} value={fields.color} disabled={edits}
        onChange={(evento) => setFields({ ...fields, color: evento.target.value })} />
    </div>}
    {rubroConEquipos(fields.kind) && <CampoTexto label="Garantía declarada (meses)" hint="Usa 0 cuando el equipo no tenga garantía."
      type="number" min={0} max={120} required value={fields.warranty}
      onChange={(evento) => setFields({ ...fields, warranty: evento.target.value })} />}
  </>;
}

// Determina en qué clase de ficha se necesita seguimiento de partidas. Esa elección cambia los datos que el editor debe pedir.
function requiereLotes(fields: Fields) {
  return fields.kind === "cosmetics" || fields.kind === "cement" || fields.kind === "pets" && ["g", "kg", "lb"].includes(fields.unit);
}
