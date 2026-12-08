using KhypuPyme.Api.Caja;
using KhypuPyme.Api.Comprobantes;
using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Retail;
using KhypuPyme.Api.Timber;
using static KhypuPyme.Api.Commerce.ReglasComerciales;
using static KhypuPyme.Api.Commerce.PrepararLineas;

namespace KhypuPyme.Api.Compras;

internal sealed class RegistrarCompra(TransaccionComercial work)
{
    private readonly InventarioMaderas inventory = new(work);
    private readonly InventarioMinorista retail = new(work);
    private readonly InventarioEquipos equipment = new(work);

    public Task<Guid> RegistrarAsync() => RecibirAsync(esEntradaManual: false);
    public Task<Guid> RegistrarEntradaAsync() => RecibirAsync(esEntradaManual: true);

    // Una compra y una entrada manual comparten el ingreso de stock. La opción indica si corresponde tratarla como compra o como ajuste.
    private async Task<Guid> RecibirAsync(bool esEntradaManual)
    {
        var filas = await PrepararAsync(work, equipment, useCatalogPrice: false);
        var asiento = await work.PrepararComprobanteAsync(esEntradaManual ? "ENT" : "COM");
        asiento.TotalMinor = Total(filas.Select(x => x.Subtotal));
        if (esEntradaManual)
        {
            asiento.Note = Text(work.Command.Note, 240, "el motivo del ajuste de inventario", true);
            if (work.Command.Method is not null) throw new ErrorComercial("Una entrada manual no admite forma de pago.");
        }
        else
        {
            asiento.Method = Payment(work.Command.Method);
            asiento.PurchasesMinor = asiento.TotalMinor;
        }
        foreach (var fila in filas)
        {
            if (fila.Measure is { } medida)
            {
                var lots = await retail.ComprarAsync(fila.Product, medida, fila.BaseQuantity!.Value, fila.Subtotal);
                asiento.Lines.Add(CrearInstantanea(asiento, fila, fila.Subtotal, fila.Subtotal, new(medida, fila.BaseQuantity, lots, RateUnit: medida.Unit)));
            }
            else if (fila.Serials is { Length: > 0 } serials)
            {
                foreach (var serie in serials)
                {
                    await equipment.ComprarAsync(fila.Product, serie, fila.UnitMinor, asiento);
                    asiento.Lines.Add(CrearInstantanea(asiento, fila with { Quantity = 1 }, fila.UnitMinor, fila.UnitMinor, new(Serial: serie)));
                }
            }
            else
            {
                await inventory.AddAsync(fila.Product, fila.Timber, fila.Quantity, fila.Subtotal);
                asiento.Lines.Add(CrearInstantanea(asiento, fila, fila.Subtotal, fila.Subtotal,
                    fila.TimberCostUnit is null ? null : new(TimberCostUnit: fila.TimberCostUnit)));
            }
        }
        await work.AplicarCajaAsync(asiento, -asiento.TotalMinor);
        return asiento.Id;
    }
}
