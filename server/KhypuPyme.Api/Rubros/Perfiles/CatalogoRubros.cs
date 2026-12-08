// Este catálogo reúne los identificadores y etiquetas de los rubros.
// El identificador se conserva en PostgreSQL y permite usar la misma actividad en validaciones, navegación y formularios.
namespace KhypuPyme.Api.Businesses;

internal static class CatalogoRubros
{
    public static readonly IndustryOption[] All =
    [
        new("convenience", "Tienda de barrio / 24 horas", "Recepción por caja y venta rápida por unidad."),
        new("grocery", "Abarrotes y minimercado", "Presentaciones, productos por peso y vencimientos."),
        new("beverages", "Bebidas y distribuidora", "Cajas, sueltos y control de envases."),
        new("clothing", "Ropa y accesorios", "Inventario por talla y color."),
        new("footwear", "Calzado", "Catálogo de pares, tallas y variantes."),
        new("furniture", "Muebles y decoración", "Piezas terminadas, cotizaciones y entregas."),
        new("cosmetics", "Cosméticos y cuidado personal", "Presentaciones, tonos, lotes y vencimientos."),
        new("timber", "Maderas y barraca", "Especies, medidas y precios por pie tablar o metro cúbico."),
        new("ceramics", "Cerámicas y revestimientos", "Cobertura por caja, tono y calibre."),
        new("cement", "Cementos y aglomerantes", "Venta por bolsas y control de granel."),
        new("hardware", "Ferretería y herramientas", "Referencias, estantes y reposición."),
        new("appliances", "Electrodomésticos", "Números de serie y garantías."),
        new("electronics", "Electrónica y accesorios", "Accesorios y equipos identificados."),
        new("spareParts", "Repuestos y accesorios de vehículos", "Referencias y compatibilidad."),
        new("stationery", "Librería y papelería", "Artículos y servicios de impresión."),
        new("pets", "Productos para mascotas", "Alimentos envasados o por peso."),
        new("beauty", "Peluquería y belleza", "Citas, duración y atención directa."),
        new("cleaning", "Limpieza y mantenimiento", "Órdenes de trabajo y materiales."),
        new("professional", "Servicios profesionales", "Entregables, presupuesto y fecha."),
        new("repair", "Taller y reparación", "Recepción, diagnóstico y reparación."),
        new("crafts", "Artesanía y productos terminados", "Piezas listas y encargos personalizados."),
    ];
}
