import { Aviso, Boton, TablaDatos } from "../../interfaz/Controles";
import { useDatosComerciales } from "../../operaciones/ContextoComercial";
import { EstadoCarga } from "../../operaciones/ControlesComerciales";
import { bob } from "../../operaciones/modelos";
import type { Product } from "../../operaciones/modelos";

// Organiza tallas y colores del modelo. En un cambio puede exigir saldo y excluir la variante que se está devolviendo.
export function MatrizVariantes({ model, choose, disabled, excluded, requireStock }: {
  model: string; choose?: (product: Product) => void; disabled?: boolean; excluded?: string; requireStock?: boolean;
}) {
  const consulta = useDatosComerciales<Product[]>("/variants?" + new URLSearchParams({ model }));
  const variants = consulta.data;
  if (!variants) return <EstadoCarga {...consulta} />;
  const matrix = new Map<string, Product>();
  for (const producto of variants) {
    if (producto.apparel) matrix.set(producto.apparel.size.toUpperCase() + "\u001f" + producto.apparel.color.toUpperCase(), producto);
  }
  const choices = (field: "size" | "color") => [...new Map(variants.flatMap((producto) => producto.apparel ?
    [[producto.apparel[field].toUpperCase(), producto.apparel[field]] as const] : [])).values()];
  const colors = choices("color");
  const sizes = choices("size");
  if (!matrix.size) return <Aviso>No hay variantes activas para este modelo.</Aviso>;
  return <TablaDatos caption={model + " · disponibilidad por talla y color"} columns={["Talla", ...colors]}
    rows={sizes.map((size) => ({ id: size, cells: [size, ...colors.map((color) => {
      const producto = matrix.get(size.toUpperCase() + "\u001f" + color.toUpperCase());
      if (!producto) return <span aria-label="No registrado">—</span>;
      if (!choose) return producto.stock === 0 ? "Sin stock" : producto.stock + " disp.";
      return <Boton variant="secondary" aria-label={"Talla " + size + ", " + color + ", " + producto.stock +
        (producto.specialty?.countUnit === "pair" ? " pares disponibles" : " disponibles")}
        disabled={disabled || producto.id === excluded || requireStock && producto.stock === 0}
        onClick={() => choose(producto)}>{producto.stock ? producto.stock + (producto.specialty?.countUnit === "pair" ? " pares" : " disp.") : "Sin stock"} · {bob(producto.priceMinor)}</Boton>;
    })] }))} />;
}
