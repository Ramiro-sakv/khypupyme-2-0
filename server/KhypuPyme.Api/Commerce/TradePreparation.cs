using System.Numerics;
using KhypuPyme.Api.Retail;
using KhypuPyme.Api.Timber;
using static KhypuPyme.Api.Commerce.CommerceRules;

namespace KhypuPyme.Api.Commerce;

// Valida y prepara las líneas antes de mover existencias o efectivo.
internal static class TradePreparation
{
    // Convierte las líneas recibidas en datos aptos para operar. Consulta la ficha y aplica los requisitos de unidades, precios o detalles según el producto.
    public static async Task<TradeRow[]> PrepareAsync(CommerceTransaction work, EquipmentInventory equipment,
        bool useCatalogPrice, CommandLine[]? replacements = null)
    {
        var inputs = Lines(replacements ?? work.Command.Lines, buying: !useCatalogPrice);
        var rows = new List<TradeRow>(inputs.Length);
        foreach (var line in inputs)
        {
            var product = await work.ProductAsync(line.ProductId);
            if (!product.Active) throw new CommerceFailure($"{product.Name} está archivado.", 409);
            if (product.IsService && !useCatalogPrice) throw new CommerceFailure("Los servicios se cobran desde Ventas.");
            if (!useCatalogPrice && product.CementSourceId is not null)
                throw new CommerceFailure("Genera granel abriendo bolsas desde su lote.");
            if (line.Tile is not null && product.RetailUnit is null)
                throw new CommerceFailure("La cobertura corresponde a una ficha de cerámicas en venta o cotización.");
            var dimension = TimberInventory.Check(product, line.Timber);
            var unit = Money(line.UnitMinor, useCatalogPrice ? "el precio unitario" : "el costo unitario");
            var catalogUnit = dimension is null ? product.PriceMinor : TimberMeasures.Rate(product, dimension);
            if (useCatalogPrice && unit != catalogUnit && line.TimberRateManual != true)
                throw new CommerceFailure($"Cambió el precio de {product.Name}. Actualízalo y vuelve a revisar.", 409);
            var serials = equipment.Validate(product, line, required: work.Command.Kind != "quote");
            if (work.Command.Kind == "quote" && serials.Length > 0)
                throw new CommerceFailure("Selecciona la serie al confirmar la venta.");
            if (product.PrintingSize is not null || line.Printing is not null)
            {
                var printing = SpecialtyProfiles.Printing(product, line.Printing, useCatalogPrice);
                if (line.Measure is not null || line.Serials is not null || dimension is not null)
                    throw new CommerceFailure("La impresión usa copias y caras por copia.");
                rows.Add(new TradeRow(product, printing.Faces, unit, Money(unit * printing.Faces, "un subtotal"), null, Printing: printing));
            }
            else if (StoreProfiles.Retail(product) is { } profile)
            {
                var measure = line.Measure ?? throw new CommerceFailure("Indica la cantidad y la unidad del producto.");
                var (stored, coverage) = MedidasMinoristas.ForTrade(product, profile, measure, work.Business.Industry,
                    buying: !useCatalogPrice, quote: work.Command.Kind == "quote", line.Tile);
                var factor = MedidasMinoristas.Factor(useCatalogPrice ? profile.Unit : measure.Unit, profile, !useCatalogPrice || measure.Unit == "box");
                var subtotal = MedidasMinoristas.Subtotal(unit, stored, factor);
                rows.Add(new TradeRow(product, profile.Unit == "piece" ? (int)stored : 1, unit, subtotal, null, measure, stored, Tile: coverage));
            }
            else
            {
                if (line.Measure is not null) throw new CommerceFailure("La ficha no admite esa unidad.");
                var subtotal = dimension is not null && (useCatalogPrice || line.TimberCostUnit is not null)
                    ? 0 : Money(unit * line.Quantity, "un subtotal");
                rows.Add(new TradeRow(product, line.Quantity, unit, subtotal, dimension, Serials: serials,
                    TimberCatalogMinor: line.TimberRateManual == true ? catalogUnit : null, TimberCostUnit: line.TimberCostUnit));
            }
        }
        var groups = rows.Select((row, index) => (row, index))
            .Where(x => x.row.Timber is not null && (useCatalogPrice || x.row.TimberCostUnit is not null))
            .GroupBy(x => (x.row.Product.Id, x.row.Timber!.LengthMicros, x.row.Timber.ThicknessMicros, x.row.UnitMinor));
        foreach (var group in groups)
        {
            BigInteger cumulative = 0;
            long before = 0;
            foreach (var (row, index) in group.OrderBy(x => x.row.Timber!.WidthMicros))
            {
                cumulative += TimberMeasures.Volume(row.Timber!, row.Quantity);
                var after = TimberMeasures.Total(cumulative, row.UnitMinor);
                rows[index] = row with { Subtotal = after - before };
                before = after;
            }
        }
        return rows.ToArray();
    }

    // Guarda una copia de los datos confirmados en la línea. El historial y el PDF usan esa copia aunque después se edite el producto.
    public static EntryLine Snapshot(Entry entry, TradeRow row, long subtotal, long cost, LineDetails? details = null) => new()
    {
        BusinessId = entry.BusinessId, EntryId = entry.Id, ProductId = row.Product.Id,
        Name = row.Product.Name, Code = row.Product.Code, Quantity = row.Quantity,
        UnitMinor = row.UnitMinor, SubtotalMinor = subtotal, CostMinor = cost,
        Species = row.Product.Species, LengthMicros = row.Timber?.LengthMicros, ThicknessMicros = row.Timber?.ThicknessMicros,
        WidthMicros = row.Timber?.WidthMicros,
        BaseQuantity = row.BaseQuantity, DetailsJson = LineDetails.Save(AddDescription(row.Product, details)),
    };

    private static LineDetails? AddDescription(Product product, LineDetails? details)
    {
        var specialty = SpecialtyProfiles.Read(product);
        return specialty is null ? details : (details ?? new()) with { Specialty = specialty };
    }
}

internal sealed record TradeRow(Product Product, int Quantity, long UnitMinor, long Subtotal, TimberDimensions? Timber,
    RetailInput? Measure = null, decimal? BaseQuantity = null, string[]? Serials = null, PrintingDetail? Printing = null, TileCoverage? Tile = null,
    long? TimberCatalogMinor = null, string? TimberCostUnit = null);
