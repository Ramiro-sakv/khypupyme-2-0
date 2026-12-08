import { useState } from "react";
import { CampoSeleccion, CampoTexto } from "../interfaz/Controles";
import { FormularioOperacion, useFormularioComercial } from "../operaciones/ControlesComerciales";
import { importeEditable, leerImporte } from "../operaciones/modelos";
import type { Product } from "../operaciones/modelos";
import { camposInicialesProducto, rubroConMedidas, CamposProducto, comandoFichaProducto, rubroMinorista } from "../rubros/perfiles/CamposProducto";
import { etiquetasUnidades } from "../rubros/lotes/medidas";
import { materialesIniciales, CamposMaterial, comandoMaterial } from "../rubros/materiales/CamposMateriales";
import { especialidadInicial, CamposEspecialidad, comandoEspecialidad } from "../rubros/especialidades/CamposEspecialidad";
import { navegacionTrabajos } from "../servicios/trabajos";

export function EditarProducto({ product: producto, timberIndustry, industry, onClose }: { product?: Product; timberIndustry: boolean; industry?: string; onClose: () => void }) {
  const [nombre, setName] = useState(producto?.name ?? "");
  const autoCode = ["timber", "convenience", "clothing", "appliances"].includes(industry ?? "");
  const [codigo, setCode] = useState(producto?.code ?? "");
  const [precio, setPrice] = useState(producto ? importeEditable(producto.priceMinor) : "");
  const [active, setActive] = useState(producto?.active ?? true);
  const [isService, setIsService] = useState(producto?.isService ?? false);
  const [timber, setTimber] = useState(producto ? !!producto.timber : timberIndustry);
  const [species, setSpecies] = useState(producto?.timber?.species ?? "");
  const [setup, setSetup] = useState(() => camposInicialesProducto(industry, producto));
  const [specialty, setSpecialty] = useState(() => especialidadInicial(producto));
  const [materials, setMaterials] = useState(() => materialesIniciales(producto));
  const [rates, setRates] = useState((["superShortMinor", "shortMinor", "longMinor"] as const).map((key) => {
    const saved = producto?.timber?.[key];
    return saved === undefined ? "" : importeEditable(saved);
  }));
  const formulario = useFormularioComercial();
  return <FormularioOperacion title={producto ? "Editar producto" : "Nuevo producto"} onClose={onClose}
    error={formulario.error} blocked={formulario.blocked} onSubmit={(evento) => {
      evento.preventDefault();
      void formulario.submit(() => {
        if (timber) {
          const [superShortMinor, shortMinor, longMinor] = rates.map(leerImporte);
          if (superShortMinor === null || shortMinor === null || longMinor === null)
            throw new Error("Indica las tres tarifas con hasta dos decimales.");
          return { kind: "product", entityId: producto?.id, name: nombre, code: codigo, active,
            timberProduct: { species, superShortMinor, shortMinor, longMinor } };
        }
        const amountMinor = leerImporte(precio);
        if (amountMinor === null) throw new Error("Escribe un precio con hasta dos decimales.");
        return { kind: "product", entityId: producto?.id, name: nombre, code: codigo, active, amountMinor, serviceProduct: isService || undefined, ...comandoFichaProducto(setup),
          ...comandoEspecialidad(industry, setup.kind === "stationery", specialty), ...comandoMaterial(industry, setup.kind, materials) };
      }, onClose);
    }}>
    {timberIndustry && !producto && <CampoSeleccion label="Tipo de producto" value={timber ? "timber" : isService ? "service" : "piece"}
      onChange={(evento) => { setTimber(evento.target.value === "timber"); setIsService(evento.target.value === "service"); }}>
      <option value="timber">Madera por medidas</option><option value="piece">Producto por pieza</option>
      <option value="service">Servicio de corte sin existencias</option>
    </CampoSeleccion>}
    {industry && navegacionTrabajos[industry] && <CampoSeleccion label="Tipo de ficha" value={isService ? "service" : "item"} disabled={!!producto}
      onChange={(evento) => setIsService(evento.target.value === "service")}>
      <option value="item">Producto con existencias</option><option value="service">Servicio sin existencias</option>
    </CampoSeleccion>}
    <CampoTexto label={isService ? "Nombre del servicio" : "Nombre del producto"} required maxLength={100} value={nombre}
      onChange={(evento) => setName(evento.target.value)} />
    {timber && <CampoTexto label="Especie" required maxLength={80} value={species} onChange={(evento) => setSpecies(evento.target.value)} />}
    <CampoTexto label="Código" required={!!producto || !autoCode} maxLength={40} value={codigo}
      hint={!producto && autoCode ? "Escanea el código del proveedor o deja el campo vacío para generarlo." : undefined} onChange={(evento) => setCode(evento.target.value)} />
    {rubroMinorista(industry) && <CamposProducto industry={industry} edits={!!producto} fields={setup} setFields={setSetup} />}
    <CamposEspecialidad industry={industry} printing={setup.kind === "stationery"} edits={!!producto} fields={specialty} update={setSpecialty} />
    <CamposMaterial industry={industry} kind={setup.kind} fields={materials} update={setMaterials} product={producto} />
    {timber ? ["Supercorta · 1–2 pies", "Corta · 3–6 pies", "Larga · 7–20 pies"].map((category, index) =>
      <CampoTexto key={category} label={category + " (Bs por pie tablar)"} inputMode="decimal" required value={rates[index]}
        onChange={(evento) => setRates(rates.map((rate, position) => position === index ? evento.target.value : rate))} />) :
      <CampoTexto label={setup.kind === "stationery" ? "Precio por cara impresa (Bs)" : setup.kind === "footwear" ? "Precio por par (Bs)" :
        setup.kind === "cement" ? "Precio por bolsa (Bs)" : setup.kind === "ceramics" ? "Precio por pieza (Bs)" : isService ? "Tarifa del servicio (Bs)" :
        rubroConMedidas(setup.kind) ? "Precio por " + etiquetasUnidades[setup.unit] + " (Bs)" : "Precio unitario (Bs)"}
        inputMode="decimal" required value={precio} onChange={(evento) => setPrice(evento.target.value)} />}
    {producto && <CampoSeleccion label="Estado" value={active ? "active" : "archived"} onChange={(evento) => setActive(evento.target.value === "active")}>
      <option value="active">Activo</option><option value="archived">Archivado</option>
    </CampoSeleccion>}
  </FormularioOperacion>;
}

// Captura una pérdida desde el producto consultado. El servidor verifica su cantidad y escribe el movimiento que la explica.
