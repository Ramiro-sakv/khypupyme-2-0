using KhypuPyme.Api.Comprobantes;
using System.Globalization;
using KhypuPyme.Api.Commerce;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

// Este módulo convierte bolsas de cemento en inventario a granel. La unidad disponible cambia y la operación conserva la masa y el valor.
namespace KhypuPyme.Api.Retail;

internal sealed class OperacionesCemento(TransaccionComercial work)
{
    // Descuenta las bolsas del lote de origen y suma la cantidad equivalente de material a granel. Ambos lados quedan en el mismo movimiento.
    public async Task<Guid> AbrirAsync()
    {
        if (work.Business.Industry != "cement" || work.Command.StockQuantity is not int bags || bags is < 1 or > QuantityLimit)
            throw new ErrorComercial("Elige un lote y una cantidad positiva de bolsas.");
        var origen = await work.ConsultarProductoAsync(work.Command.EntityId ?? Guid.Empty);
        if (!origen.Active || PerfilesMateriales.Read(origen)?.Cement is not { BulkProductId: Guid id } profile)
            throw new ErrorComercial("Habilita el granel en la ficha de bolsas.");
        var bulk = await work.ConsultarProductoAsync(id);
        if (!bulk.Active || bulk.CementSourceId != origen.Id)
            throw new ErrorComercial("La ficha de granel no está disponible.", 409);

        var lot = InventarioMinorista.CodigoLote(work.Command.Code);
        var entrada = new RetailInput(bags.ToString(CultureInfo.InvariantCulture), "piece", lot);
        var existencias = new InventarioMinorista(work);
        var removed = await existencias.RetirarAsync(origen, entrada, bags, preferredLot: true);
        if (work.Command.AmountMinor is long expected && expected != removed.Cost)
            throw new ErrorComercial("Cambió el valor del lote. Actualiza y revisa la apertura.", 409);
        var kg = profile.BagKg * bags;
        var destination = new RetailInput(kg.ToString(CultureInfo.InvariantCulture), "kg", lot, removed.Lots[0].ExpiresOn);
        var added = await existencias.ComprarAsync(bulk, destination, kg * 1000, removed.Cost);

        var asiento = await work.PrepararComprobanteAsync("GR");
        asiento.Lines.Add(Line(asiento, origen, entrada, bags, removed.Lots, removed.Cost, "opened-bags"));
        asiento.Lines.Add(Line(asiento, bulk, destination, kg * 1000, added, removed.Cost, "bulk-entry"));
        return asiento.Id;
    }

    // Prepara el detalle que permitirá comprobar qué salió en bolsas y qué entró como granel.
    private static EntryLine Line(Entry entry, Product product, RetailInput measure, decimal quantity,
        LotAllocation[] lots, long value, string direction) => new()
    {
        BusinessId = entry.BusinessId, EntryId = entry.Id, ProductId = product.Id, Name = product.Name, Code = product.Code,
        Quantity = 1, BaseQuantity = quantity, CostMinor = value, SubtotalMinor = value,
        DetailsJson = LineDetails.Save(new(measure, quantity, lots, Direction: direction, Specialty: PerfilesEspecializados.Read(product))),
    };
}
