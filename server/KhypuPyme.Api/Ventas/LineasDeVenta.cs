using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Retail;
using KhypuPyme.Api.Timber;
using static KhypuPyme.Api.Commerce.ReglasComerciales;
using static KhypuPyme.Api.Commerce.PrepararLineas;

namespace KhypuPyme.Api.Ventas;

// Las ventas y los reemplazos de un cambio registran la salida y su detalle con las mismas reglas.
internal sealed class LineasDeVenta(TransaccionComercial work)
{
    private readonly InventarioMaderas inventory = new(work);
    private readonly InventarioMinorista retail = new(work);
    private readonly InventarioEquipos equipment = new(work);

    public async Task AgregarAsync(Entry entry, LineaPreparada row, long net, bool quote, string? direction = null)
    {
        if (row.Printing is { } printing)
        {
            // Una impresión guarda las caras y la tarifa en el detalle.
            entry.Lines.Add(CrearInstantanea(entry, row, net, 0, new(Printing: printing, RateUnit: "face")));
        }
        else if (row.Product.IsService)
        {
            // Un servicio aporta al importe del comprobante y tiene costo de inventario cero.
            entry.Lines.Add(CrearInstantanea(entry, row, net, 0, new(IsService: true)));
        }
        else if (!quote && row.Serials is { Length: > 0 } serials)
        {
            for (var i = 0; i < serials.Length; i++)
            {
                // Cada equipo aporta su costo y conserva serie y garantía en su propia línea.
                var unidad = await equipment.VenderAsync(row.Product, serials[i], entry);
                entry.CostMinor += unidad.CostMinor;
                entry.Lines.Add(CrearInstantanea(entry, row with { Quantity = 1 }, Share(net, i, i + 1, serials.Length), unidad.CostMinor,
                    new(Serial: unidad.Serial, WarrantyUntil: unidad.WarrantyUntil, Direction: direction)));
            }
        }
        else if (row.Measure is { } medida)
        {
            // Descuenta la cantidad base y guarda los lotes que realmente se consumieron.
            var take = quote ? (Cost: 0L, Lots: Array.Empty<LotAllocation>()) :
                await retail.RetirarAsync(row.Product, medida, row.BaseQuantity!.Value);
            entry.CostMinor += take.Cost;
            entry.Lines.Add(CrearInstantanea(entry, row, net, take.Cost,
                new(medida, row.BaseQuantity, take.Lots, Direction: direction, RateUnit: row.Product.RetailUnit, Tile: row.Tile)));
        }
        else
        {
            // En madera, la salida corresponde al largo, espesor y ancho exactos de la fila.
            var costo = quote ? 0 : await inventory.RetirarAsync(row.Product, row.Timber, row.Quantity);
            entry.CostMinor += costo;
            var variant = PerfilesVentaMinorista.Apparel(row.Product);
            if (quote && row.Product.WarrantyMonths is not null) direction = "choose-series";
            // Guarda la variante o la tarifa original si hay datos específicos del rubro.
            entry.Lines.Add(CrearInstantanea(
                entry, row, net, costo,
                variant is null && direction is null && row.TimberCatalogMinor is null
                    ? null
                    : new(Apparel: variant, Direction: direction, TimberCatalogMinor: row.TimberCatalogMinor)));
        }
    }
}
