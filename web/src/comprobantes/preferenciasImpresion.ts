// Las preferencias pertenecen a esta caja. Los importes y el contenido se leen del comprobante confirmado.
export const formatosImpresion = {
  "rollo-58": "Rollo de 58 mm",
  "rollo-69-5": "Rollo de 69,5 mm",
  "rollo-76": "Rollo de 76 mm",
  "rollo-80": "Rollo de 80 mm",
  a4: "Hoja A4",
} as const;
export type FormatoImpresion = keyof typeof formatosImpresion;
export type PreferenciasImpresion = { formato: FormatoImpresion; copiaNegocio: boolean };

const clave = (ambito: string) => "khypupyme:impresion:v1:" + ambito;

export function esFormatoImpresion(valor: unknown): valor is FormatoImpresion {
  return typeof valor === "string" && Object.hasOwn(formatosImpresion, valor);
}

export function leerPreferenciasImpresion(ambito: string): PreferenciasImpresion {
  try {
    const datos = JSON.parse(localStorage.getItem(clave(ambito)) ?? "null") as Partial<PreferenciasImpresion> | null;
    if (esFormatoImpresion(datos?.formato)) {
      return { formato: datos.formato, copiaNegocio: datos.copiaNegocio === true };
    }
  } catch {
    // Permite imprimir con la configuración predeterminada si el navegador bloquea el almacenamiento.
  }
  return { formato: "rollo-76", copiaNegocio: false };
}

export function guardarPreferenciasImpresion(ambito: string, preferencias: PreferenciasImpresion) {
  localStorage.setItem(clave(ambito), JSON.stringify(preferencias));
}
