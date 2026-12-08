using KhypuPyme.Api.Comprobantes;
using System.Globalization;
using KhypuPyme.Api.Commerce;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

// Este inventario trabaja con cantidades convertidas a una unidad base y puede controlarlas por lote. El lote de origen se conserva en las líneas de venta y devolución.
namespace KhypuPyme.Api.Retail;

internal sealed class InventarioMinorista(TransaccionComercial work)
{
    private readonly HashSet<(Guid, string)> touched = [];
    private DbSet<RetailLot> Lots => work.Db.Set<RetailLot>();

    // Filtra los lotes que se pueden vender a la fecha de la operación. Un lote vencido o apartado sigue registrado para control.
    public static IQueryable<RetailLot> LotesVendibles(IQueryable<RetailLot> lots, DateOnly day) =>
        lots.Where(x => !x.Held && (x.ExpiresOn == null || x.ExpiresOn >= day));

    // Agrega cantidad y costo en la unidad base. Cuando la ficha lleva lotes, también actualiza la cantidad y el valor del lote.
    public async Task<LotAllocation[]> ComprarAsync(Product product, RetailInput input, decimal quantity, long cost)
    {
        if (!product.TrackLots)
        {
            if (input.Lot is not null || input.ExpiresOn is not null)
                throw new ErrorComercial("Habilita el control de lotes al crear la ficha para usar esta entrada.");
            Add(product, quantity, cost);
            return [];
        }
        var codigo = CodigoLote(input.Lot);
        var allocation = new LotAllocation(codigo, input.ExpiresOn, quantity, cost);
        await AgregarLoteAsync(product, allocation);
        Add(product, quantity, cost);
        return [allocation];
    }

    // Si no se elige un lote, asigna primero los que vencen antes. Devuelve el costo y los lotes tomados para guardarlos en el comprobante.
    public async Task<(long Cost, LotAllocation[] Lots)> RetirarAsync(Product product, RetailInput input, decimal quantity,
        bool loss = false, bool preferredLot = false)
    {
        if (input.ExpiresOn is not null || input.Lot is not null && (!product.TrackLots || !loss && !preferredLot && work.Business.Industry != "pets"))
            throw new ErrorComercial("La venta asigna automáticamente primero el lote vendible más próximo a vencer.");
        if (!product.TrackLots)
        {
            if (quantity > product.MeasureStock) throw Faltante(product, quantity, product.MeasureStock);
            var costo = MedidasMinoristas.CalcularProporcion(product.ValueMinor, 0, quantity, product.MeasureStock);
            Subtract(product, quantity, costo);
            return (costo, []);
        }

        var consulta = Lots.Where(x => x.ProductId == product.Id && x.Quantity > 0);
        if (!loss) consulta = LotesVendibles(consulta, work.Today);
        if (loss || input.Lot is not null)
        {
            var codigo = CodigoLote(input.Lot);
            consulta = consulta.Where(x => x.Lot == codigo);
        }
        var filas = await consulta.OrderBy(x => x.ExpiresOn == null).ThenBy(x => x.ExpiresOn).ThenBy(x => x.Lot).Take(101).ToArrayAsync(work.Ct);
        var disponible = filas.Sum(x => x.Quantity);
        if (disponible < quantity && filas.Length < 101) throw Faltante(product, quantity, disponible);
        var seleccionado = new List<LotAllocation>();
        decimal remaining = quantity;
        foreach (var lot in filas)
        {
            if (remaining == 0) break;
            Touch(product.Id, lot.Lot);
            var consumed = Math.Min(remaining, lot.Quantity);
            var costo = MedidasMinoristas.CalcularProporcion(lot.ValueMinor, 0, consumed, lot.Quantity);
            lot.Quantity -= consumed;
            lot.ValueMinor -= costo;
            remaining -= consumed;
            seleccionado.Add(new LotAllocation(lot.Lot, lot.ExpiresOn, consumed, costo));
        }
        var totalCalculado = seleccionado.Sum(x => x.CostMinor);
        Subtract(product, quantity, totalCalculado);
        return (totalCalculado, seleccionado.ToArray());
    }

    // Registra apartados, liberaciones o bajas mediante una operación auditada. Su historial permite explicar por qué cambió la disponibilidad.
    public async Task<Guid> CorregirLoteAsync()
    {
        if (work.Business.Industry is not ("cosmetics" or "convenience"))
            throw new ErrorComercial("Esta corrección corresponde a los lotes de tienda o cosméticos.");
        var producto = await work.ConsultarProductoAsync(work.Command.EntityId ?? Guid.Empty);
        var codigo = CodigoLote(work.Command.Code);
        var lot = await Lots.FindAsync([producto.BusinessId, producto.Id, codigo], work.Ct);
        if (lot is null || lot.Quantity == 0)
            throw new ErrorComercial("Ese lote no tiene existencias.", 409);
        var asiento = await work.PrepararComprobanteAsync("LOT");
        asiento.Note = Text(work.Command.Note, 240, "el motivo de la corrección", true);
        var baseQuantity = lot.Quantity;
        var allocation = new LotAllocation(lot.Lot, lot.ExpiresOn, baseQuantity, lot.ValueMinor);
        switch (work.Command.Kind)
        {
            case "hold-lot" when !lot.Held:
                lot.Held = true;
                break;
            case "release-lot" when lot.Held && (lot.ExpiresOn == null || lot.ExpiresOn >= work.Today):
                lot.Held = false;
                break;
            case "discard-lot":
                asiento.TotalMinor = asiento.LossesMinor = lot.ValueMinor;
                Subtract(producto, lot.Quantity, lot.ValueMinor);
                lot.Quantity = 0;
                lot.ValueMinor = 0;
                break;
            default:
                throw new ErrorComercial("El estado del lote cambió o el lote está vencido. Actualiza existencias.", 409);
        }
        var unidad = producto.RetailUnit switch { "piece" => "piece", "ml" or "l" => "ml", _ => "g" };
        var medida = new RetailInput(baseQuantity.ToString("0.########", CultureInfo.InvariantCulture), unidad);
        asiento.Lines.Add(new EntryLine { BusinessId = asiento.BusinessId, EntryId = asiento.Id, ProductId = producto.Id,
            Name = producto.Name, Code = producto.Code, Quantity = 1, BaseQuantity = baseQuantity, SubtotalMinor = asiento.TotalMinor,
            CostMinor = asiento.LossesMinor, DetailsJson = LineDetails.Save(new(medida, baseQuantity, [allocation])) });
        return asiento.Id;
    }

    // Usa las asignaciones y el costo de la venta original para devolver las unidades a su origen cuando corresponde.
    public async Task<(long Cost, LotAllocation[] Lots)> ReembolsarAsync(Product product, LineDetails detail, decimal before, decimal count,
        long originalCost, bool restock)
    {
        if (detail.Lots is not { Length: > 0 })
        {
            var costo = MedidasMinoristas.CalcularProporcion(originalCost, before, before + count, detail.BaseQuantity!.Value);
            if (restock) Add(product, count, costo);
            return (costo, []);
        }
        decimal position = 0;
        var seleccionado = new List<LotAllocation>();
        foreach (var allocation in detail.Lots)
        {
            var from = Math.Max(before, position);
            var to = Math.Min(before + count, position + allocation.Quantity);
            if (from < to)
            {
                var costo = MedidasMinoristas.CalcularProporcion(allocation.CostMinor, from - position, to - position, allocation.Quantity);
                var returned = allocation with { Quantity = to - from, CostMinor = costo };
                seleccionado.Add(returned);
                if (restock) await AgregarLoteAsync(product, returned);
            }
            position += allocation.Quantity;
        }
        var totalCalculado = seleccionado.Sum(x => x.CostMinor);
        if (restock) Add(product, count, totalCalculado);
        return (totalCalculado, seleccionado.ToArray());
    }

    private async Task AgregarLoteAsync(Product product, LotAllocation input)
    {
        Touch(product.Id, input.Lot);
        var lot = await Lots.FindAsync([product.BusinessId, product.Id, input.Lot], work.Ct);
        if (lot is null)
            lot = Lots.Add(new RetailLot { BusinessId = product.BusinessId, ProductId = product.Id, Lot = input.Lot, ExpiresOn = input.ExpiresOn }).Entity;
        if (lot.ExpiresOn != input.ExpiresOn)
            throw new ErrorComercial("Ese lote ya tiene otra fecha de vencimiento. Revisa la etiqueta.", 409);
        lot.Quantity += input.Quantity;
        lot.ValueMinor += input.CostMinor;
    }

    private static void Add(Product product, decimal quantity, long cost)
    {
        var maximum = product.RetailUnit == "piece" ? QuantityLimit : MedidasMinoristas.MaxBase;
        if (product.MeasureStock + quantity > maximum)
            throw new ErrorComercial("La entrada supera el límite de existencias del producto.");
        product.MeasureStock += quantity;
        product.ValueMinor = Money(product.ValueMinor + cost, "un valor de existencias");
    }

    private static void Subtract(Product product, decimal quantity, long cost)
    {
        product.MeasureStock -= quantity;
        product.ValueMinor -= cost;
    }

    // Controla cuántos lotes toca un mismo comando, acotando el tamaño de la operación.
    private void Touch(Guid product, string lot)
    {
        if (touched.Add((product, lot)) && touched.Count > 100)
            throw new ErrorComercial("Divide la operación. Puede afectar hasta 100 lotes.");
    }

    internal static string CodigoLote(string? raw) =>
        Text(Text(raw, 60, "el lote", true).ToUpperInvariant(), 60, "el lote", true);

    private static ErrorComercial Faltante(Product product, decimal requested, decimal available)
    {
        var profile = PerfilesVentaMinorista.Retail(product)!;
        var factor = MedidasMinoristas.Factor(profile.Unit, profile, false);
        var unidad = profile.Unit switch { "piece" => "unidades", "ml" => "mL", "l" => "L", _ => profile.Unit };
        return new ErrorComercial($"{product.Name}: pedido {requested / factor:0.########}, disponible {available / factor:0.########}, faltan {(requested - available) / factor:0.########} {unidad}. Revisa las existencias vendibles.", 409);
    }
}
