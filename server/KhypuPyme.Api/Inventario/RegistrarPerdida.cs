using KhypuPyme.Api.Comprobantes;
using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Retail;
using KhypuPyme.Api.Timber;
using static KhypuPyme.Api.Commerce.ReglasComerciales;
using static KhypuPyme.Api.Commerce.PrepararLineas;

namespace KhypuPyme.Api.Inventario;

internal sealed class RegistrarPerdida(TransaccionComercial work)
{
    private readonly InventarioMaderas inventory = new(work);
    private readonly InventarioMinorista retail = new(work);

    // Registra una salida de mercadería por pérdida y conserva su costo para que aparezca en el resultado del negocio.
    public async Task<Guid> RegistrarAsync()
    {
        var inputs = Lines(work.Command.Lines);
        var asiento = await work.PrepararComprobanteAsync("MER");
        asiento.Note = Text(work.Command.Note, 240, "el motivo de la salida", true);
        foreach (var linea in inputs)
        {
            var producto = await work.ConsultarProductoAsync(linea.ProductId);
            if (linea.Tile is not null) throw new ErrorComercial("La cobertura se calcula en ventas y cotizaciones.");
            if (producto.IsService) throw new ErrorComercial("El servicio no tiene existencias que dar de baja.");
            if (producto.WarrantyMonths is not null)
                throw new ErrorComercial("La baja de un equipo se resuelve por su serie desde Inspección.");
            if (producto.PrintingSize is not null || linea.Printing is not null)
                throw new ErrorComercial("La impresión se registra como servicio desde la venta.");
            if (PerfilesVentaMinorista.Retail(producto) is { } profile)
            {
                var medida = linea.Measure ?? throw new ErrorComercial("Indica la cantidad y la unidad de la salida.");
                var importe = MedidasMinoristas.Convert(medida, profile, false).Base;
                var loss = await retail.RetirarAsync(producto, medida, importe, loss: true);
                asiento.LossesMinor += loss.Cost;
                asiento.Lines.Add(CrearInstantanea(asiento, new LineaPreparada(producto, 1, 0, 0, null, medida, importe), loss.Cost, loss.Cost,
                    new(medida, importe, loss.Lots)));
                continue;
            }
            if (linea.Measure is not null || linea.Serials is not null)
                throw new ErrorComercial("La ficha no admite esas unidades de control.");
            var dimension = InventarioMaderas.Check(producto, linea.Timber);
            var costo = await inventory.RetirarAsync(producto, dimension, linea.Quantity);
            asiento.LossesMinor += costo;
            asiento.Lines.Add(CrearInstantanea(asiento, new LineaPreparada(producto, linea.Quantity, 0, 0, dimension), costo, costo));
        }
        asiento.TotalMinor = Total(asiento.Lines.Select(x => x.CostMinor));
        return asiento.Id;
    }
}
