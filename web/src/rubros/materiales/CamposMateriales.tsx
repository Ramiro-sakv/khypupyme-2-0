// Contiene la captura de datos de muebles, cerámica y cemento. La pantalla de cerámicas también calcula la cobertura que necesita la venta.

import type { components } from "../../api/schema";
import type { Product } from "../../operaciones/modelos";
import { importeEditable, leerImporte } from "../../operaciones/modelos";
import { CampoSeleccion, CampoTexto } from "../../interfaz/Controles";
import { etiquetaCantidad } from "../lotes/medidas";

type Schema = components["schemas"];
export type TileRequest = Schema["TileRequest"];
type Fields = { width: string; depth: string; height: string; boxArea: string; tone: string; caliber: string;
  bagKg: string; bulk: boolean; bulkPrice: string };

export function materialesIniciales(producto?: Product): Fields {
  const material = producto?.specialty?.material;
  return { width: String(material?.furniture?.widthCm ?? ""), depth: String(material?.furniture?.depthCm ?? ""),
    height: String(material?.furniture?.heightCm ?? ""), boxArea: String(material?.tile?.boxArea ?? ""),
    tone: material?.tile?.tone ?? "", caliber: material?.tile?.caliber ?? "", bagKg: String(material?.cement?.bagKg ?? ""),
    bulk: !!material?.cement?.bulkProductId,
    bulkPrice: material?.cement?.bulkPriceMinor == null ? "" : importeEditable(material.cement.bulkPriceMinor) };
}

// Incluye detalles de materiales de acuerdo con el rubro y el tipo de ficha. Así los campos ajenos a la ficha no se envían en el comando.
export function comandoMaterial(industry: string | undefined, kind: string, fields: Fields) {
  const precio = fields.bulk ? leerImporte(fields.bulkPrice) : null;
  if (kind === "cement" && fields.bulk && precio === null) throw new Error("Indica el precio de venta por kg.");
  const { width: ancho, depth, height } = fields;
  return {
    furnitureProduct: industry === "furniture" && (ancho || depth || height) ?
      { widthCm: Number(ancho), depthCm: Number(depth), heightCm: Number(height) } : undefined,
    tileProduct: kind === "ceramics" ? { boxArea: Number(fields.boxArea), tone: fields.tone, caliber: fields.caliber } : undefined,
    cementProduct: kind === "cement" ? { bagKg: Number(fields.bagKg), bulkPriceMinor: precio } : undefined,
  };
}

export function CamposMaterial({ industry, kind, fields, update, product: producto }: {
  industry?: string; kind: string; fields: Fields; update: (value: Fields) => void; product?: Product;
}) {
  const configured = producto?.specialty?.material;
  return <>
    {industry === "furniture" && <div className="store-fields">
      <CampoTexto label="Ancho (cm)" type="number" min={0.001} max={100000} step={0.001} required={!!(fields.depth || fields.height)}
        value={fields.width} onChange={(evento) => update({ ...fields, width: evento.target.value })} />
      <CampoTexto label="Fondo (cm)" type="number" min={0.001} max={100000} step={0.001} required={!!(fields.width || fields.height)}
        value={fields.depth} onChange={(evento) => update({ ...fields, depth: evento.target.value })} />
      <CampoTexto label="Alto (cm)" type="number" min={0.001} max={100000} step={0.001} required={!!(fields.width || fields.depth)}
        value={fields.height} onChange={(evento) => update({ ...fields, height: evento.target.value })} />
    </div>}
    {kind === "ceramics" && <div className="store-fields">
      <CampoTexto label="Cobertura por caja (m²)" type="number" min={0.001} max={100000} step={0.001} required
        disabled={!!configured?.tile} value={fields.boxArea} onChange={(evento) => update({ ...fields, boxArea: evento.target.value })} />
      <CampoTexto label="Tono" value={fields.tone} maxLength={60} disabled={!!configured?.tile}
        onChange={(evento) => update({ ...fields, tone: evento.target.value })} />
      <CampoTexto label="Calibre" value={fields.caliber} maxLength={60} disabled={!!configured?.tile}
        onChange={(evento) => update({ ...fields, caliber: evento.target.value })} />
    </div>}
    {kind === "cement" && <>
      <CampoTexto label="Peso por bolsa (kg)" type="number" required min={0.001} max={100000} step={0.001} disabled={!!configured?.cement}
        value={fields.bagKg} onChange={(evento) => update({ ...fields, bagKg: evento.target.value })} />
      <label className="trade-check"><input type="checkbox" checked={fields.bulk} disabled={!!configured?.cement?.bulkProductId}
        onChange={(evento) => update({ ...fields, bulk: evento.target.checked })} />Habilitar venta a granel</label>
      {fields.bulk && <CampoTexto label="Precio por kg a granel (Bs)" inputMode="decimal" required value={fields.bulkPrice}
        onChange={(evento) => update({ ...fields, bulkPrice: evento.target.value })} />}
    </>}
  </>;
}

function escalar(valor: string) {
  const match = /^(\d{1,7})(?:[.,](\d{1,3}))?$/.exec(valor.trim());
  return match ? BigInt(match[1]) * 1000n + BigInt((match[2] ?? "").padEnd(3, "0")) : null;
}

// Parte del área y la merma. Redondea hacia arriba la cantidad de la presentación elegida para que alcance la cobertura prevista.
export function calcularCobertura(profile: Schema["TileProfile"], solicitud: TileRequest, unidad: string, boxSize: number) {
  if (!solicitud.area?.trim()) return null;
  const area = escalar(solicitud.area);
  const waste = escalar(solicitud.waste?.trim() || "0");
  if (!area || area > 1_000_000_000n || waste === null || waste > 100_000n) return null;
  const required = area * (100_000n + waste);
  const denominator = BigInt(Math.round(profile.boxArea * 1000)) * 100_000n;
  if (!denominator) return null;
  const numerator = unidad === "box" ? required : required * BigInt(boxSize);
  const cantidad = Number((numerator + denominator - 1n) / denominator);
  return { quantity: cantidad, required: Number(required) / 100_000_000 };
}

// Reúne área, merma y características de la partida para que el usuario pueda revisar la cobertura y la cantidad a vender.
export function CamposCeramica({ profile, request: solicitud, unit: unidad, boxSize, piezas, disabled, update }: {
  profile: Schema["TileProfile"]; request: TileRequest; unit: string; boxSize: number; piezas: number;
  disabled: boolean; update: (request: TileRequest) => void;
}) {
  const estimate = calcularCobertura(profile, solicitud, unidad, boxSize);
  const coverage = piezas * profile.boxArea / boxSize;
  return <>
    <div className="store-fields">
      <CampoTexto label="Área a cubrir (m²)" inputMode="decimal" value={solicitud.area ?? ""} disabled={disabled}
        onChange={(evento) => update({ ...solicitud, area: evento.target.value })} />
      <CampoTexto label="Merma (%)" inputMode="decimal" value={solicitud.waste ?? ""} disabled={disabled}
        onChange={(evento) => update({ ...solicitud, waste: evento.target.value })} />
      {profile.tone && <CampoSeleccion label="Tono de la cerámica" value={solicitud.tone ?? ""} disabled={disabled}
        onChange={(evento) => update({ ...solicitud, tone: evento.target.value })}>
        <option value="">Elige el tono</option><option value={profile.tone}>{profile.tone}</option>
      </CampoSeleccion>}
      {profile.caliber && <CampoSeleccion label="Calibre de la cerámica" value={solicitud.caliber ?? ""} disabled={disabled}
        onChange={(evento) => update({ ...solicitud, caliber: evento.target.value })}>
        <option value="">Elige el calibre</option><option value={profile.caliber}>{profile.caliber}</option>
      </CampoSeleccion>}
    </div>
    {((profile.tone && !solicitud.tone) || (profile.caliber && !solicitud.caliber)) &&
      <p className="trade-issue">Elige el tono y el calibre que figuran en esta ficha para confirmar.</p>}
    {estimate ? <p>{estimate.quantity} {unidad === "box" ? "cajas" : "piezas"} necesarias · {etiquetaCantidad(estimate.required)} m² con merma</p> :
      (solicitud.area?.trim() || solicitud.waste?.trim()) && <p className="trade-issue">Revisa el área y la merma del 0 al 100 %.</p>}
    {piezas > 0 && <p>Cobertura entregada · {etiquetaCantidad(coverage)} m²
      {estimate && " · " + etiquetaCantidad(Math.max(0, coverage - estimate.required)) + " m² de excedente"}</p>}
  </>;
}
