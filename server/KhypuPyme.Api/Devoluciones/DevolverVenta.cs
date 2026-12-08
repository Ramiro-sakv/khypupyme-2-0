using KhypuPyme.Api.Caja;
using KhypuPyme.Api.Comprobantes;
using KhypuPyme.Api.Commerce;
using Microsoft.EntityFrameworkCore;
using KhypuPyme.Api.Ventas;
using KhypuPyme.Api.Retail;
using KhypuPyme.Api.Timber;
using static KhypuPyme.Api.Commerce.ReglasComerciales;
using static KhypuPyme.Api.Commerce.PrepararLineas;

namespace KhypuPyme.Api.Devoluciones;

internal sealed class DevolverVenta(TransaccionComercial work)
{
    private readonly InventarioMaderas inventory = new(work);
    private readonly InventarioMinorista retail = new(work);
    private readonly InventarioEquipos equipment = new(work);
    private readonly LineasDeVenta detalle = new(work);

    // Parte de la venta original. Sus cantidades y valores guardados permiten calcular una devolución parcial aunque el catálogo haya cambiado.
    public async Task<Guid> RegistrarAsync()
    {
        var exchange = work.Command.Kind == "exchange";
        if (exchange && !PerfilesEspecializados.AdmiteVariantes(work.Business.Industry))
            throw new ErrorComercial("Los cambios por talla y color corresponden a ropa y calzado.");
        var solicitado = Lines(work.Command.Lines, returning: true);
        var sale = await work.ConsultarFuenteAsync("sale", includeLines: true, allowExchange: PerfilesEspecializados.AdmiteVariantes(work.Business.Industry));
        var returned = await work.Db.Set<Entry>()
            .Where(x => (x.Kind == "return" || x.Kind == "exchange") && x.SourceId == sale.Id)
            .SelectMany(x => x.Lines.Where(line => x.Kind == "return" || line.OriginalLineId != null))
            .GroupBy(x => x.OriginalLineId ?? x.ProductId)
            .ToDictionaryAsync(group => group.Key, group => group.Sum(row => row.BaseQuantity ?? row.Quantity), work.Ct);

        var asiento = await work.PrepararComprobanteAsync(exchange ? "CAM" : "DEV");
        asiento.TimberUnits = sale.TimberUnits;
        asiento.SourceId = sale.Id;
        asiento.CustomerId = sale.CustomerId;
        asiento.CustomerName = sale.CustomerName;
        asiento.Note = Text(work.Command.Note, 240, exchange ? "el motivo del cambio" : "el motivo de la devolución", true);
        asiento.Method = Payment(work.Command.Method);
        var seleccionado = new HashSet<Guid>();
        foreach (var entrada in solicitado)
        {
            var original = sale.Lines.SingleOrDefault(x => x.ProductId == entrada.ProductId && (sale.Kind != "exchange" || x.OriginalLineId == null) &&
                (entrada.OriginalLineId is null ? x.LengthMicros == null && x.DetailsJson == null : x.LineId == entrada.OriginalLineId))
                ?? throw new ErrorComercial("El producto no pertenece a la venta original.");
            if (!seleccionado.Add(original.LineId)) throw new ErrorComercial("Indica una cantidad por línea de la venta original.");
            var before = returned.GetValueOrDefault(original.LineId);
            var producto = await work.ConsultarProductoAsync(entrada.ProductId);
            var details = LineDetails.Parse(original.DetailsJson);
            if (exchange && details?.Apparel is null)
                throw new ErrorComercial("Selecciona una variante de la venta original para el cambio.");
            var medida = entrada.Measure;
            var measured = details?.Measure is { } originalMeasure &&
                medida is not null && medida.Unit == (originalMeasure.Unit == "box" ? "piece" : originalMeasure.Unit == "roll" ? "m" : originalMeasure.Unit) &&
                medida.Lot is null && medida.ExpiresOn is null && medida.Loose is null;
            if ((details?.Measure is not null || medida is not null) && !measured ||
                entrada.Serials is not null || entrada.Timber is not null || entrada.Printing is not null || entrada.Tile is not null)
                throw new ErrorComercial("Usa la unidad y la identificación de la línea original.");
            var count = measured ? MedidasMinoristas.Convert(medida!, PerfilesVentaMinorista.Retail(producto)!, false).Base : entrada.Quantity;
            var whole = original.BaseQuantity ?? original.Quantity;
            if (before + count > whole)
                throw new ErrorComercial($"La cantidad de {original.Name} supera lo pendiente de la venta original.", 409);
            var refund = MedidasMinoristas.CalcularProporcion(original.SubtotalMinor, before, before + count, whole);
            var restock = entrada.Restock ?? true;
            if (details?.Printing is not null && restock)
                throw new ErrorComercial("La impresión se devuelve por caras cobradas. Elige devolución sin reintegro.");
            if (details?.IsService == true && restock)
                throw new ErrorComercial("El servicio se devuelve sin reintegro de inventario.");
            long costo;
            if (measured)
            {
                var resultado = await retail.ReembolsarAsync(producto, details!, before, count, original.CostMinor, restock);
                costo = resultado.Cost;
                details = details! with { Measure = medida, BaseQuantity = count, Lots = resultado.Lots };
                if (details.Tile is { } tile)
                    details = details with { Tile = tile with { DeliveredArea = tile.DeliveredArea * count / whole, RequiredArea = null } };
            }
            else
            {
                costo = MedidasMinoristas.CalcularProporcion(original.CostMinor, before, before + count, whole);
                if (details?.Serial is { } serie) await equipment.ReembolsarAsync(producto, serie, sale, asiento, restock);
                else if (restock) await inventory.AddAsync(producto, original.Timber, entrada.Quantity, costo);
            }
            if (!restock) asiento.LossesMinor += costo;
            if (details is not null) details = details with { Direction = exchange ? "returned" : null };
            asiento.TotalMinor += refund;
            asiento.CostMinor -= costo;
            asiento.Lines.Add(new EntryLine
            {
                BusinessId = asiento.BusinessId, EntryId = asiento.Id, ProductId = original.ProductId,
                Name = original.Name, Code = original.Code, Quantity = entrada.Quantity, OriginalLineId = original.LineId,
                UnitMinor = original.UnitMinor, SubtotalMinor = refund, CostMinor = costo, Restocked = restock,
                Species = original.Species, LengthMicros = original.LengthMicros, ThicknessMicros = original.ThicknessMicros,
                WidthMicros = original.WidthMicros, BaseQuantity = measured ? count : null, DetailsJson = LineDetails.Save(details),
            });
        }

        var debt = await work.Db.Set<Receivable>().FindAsync([work.Business.Id, sale.Id], work.Ct);
        var credit = Math.Min(debt?.BalanceMinor ?? 0, asiento.TotalMinor);
        if (debt is not null) debt.BalanceMinor -= credit;
        var paidRefund = asiento.TotalMinor - credit;
        asiento.DebtDeltaMinor = -credit;
        asiento.SalesMinor = -asiento.TotalMinor;
        if (exchange)
        {
            var replacement = await PrepararAsync(work, equipment, useCatalogPrice: true, work.Command.ExchangeLines ?? []);
            if (replacement.Any(row => row.Product.Model is null || asiento.Lines.Any(line => line.ProductId == row.Product.Id)))
                throw new ErrorComercial("Selecciona una variante de talla y color distinta como reemplazo.");
            var newTotal = Total(replacement.Select(row => row.Subtotal));
            foreach (var fila in replacement) await detalle.AgregarAsync(asiento, fila, fila.Subtotal, false, "replacement");
            asiento.SalesMinor += newTotal;
            asiento.TotalMinor = newTotal - paidRefund;
            if (work.Command.AmountMinor != asiento.TotalMinor)
                throw new ErrorComercial("Cambió el importe del cambio. Vuelve a consultar la venta y revisa la diferencia.", 409);
            if (asiento.TotalMinor != 0) await work.AplicarCajaAsync(asiento, asiento.TotalMinor);
        }
        else
        {
            if (paidRefund == 0 && credit > 0) asiento.Method = "credit";
            await work.AplicarCajaAsync(asiento, -paidRefund);
        }
        return asiento.Id;
    }
}
