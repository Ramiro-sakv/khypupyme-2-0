using System.Numerics;
using KhypuPyme.Api.Retail;
using KhypuPyme.Api.Timber;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

namespace KhypuPyme.Api.Commerce;

// Valida y prepara las líneas antes de mover existencias o efectivo.
internal static class PrepararLineas
{
    // Convierte las líneas recibidas en datos aptos para operar. Consulta la ficha y aplica los requisitos de unidades, precios o detalles según el producto.
    public static async Task<LineaPreparada[]> PrepararAsync(TransaccionComercial work, InventarioEquipos equipment,
        bool useCatalogPrice, CommandLine[]? replacements = null)
    {
        var inputs = Lines(replacements ?? work.Command.Lines, buying: !useCatalogPrice);
        var filas = new List<LineaPreparada>(inputs.Length);
        foreach (var linea in inputs)
        {
            var producto = await work.ConsultarProductoAsync(linea.ProductId);
            if (!producto.Active) throw new ErrorComercial($"{producto.Name} está archivado.", 409);
            if (producto.IsService && !useCatalogPrice) throw new ErrorComercial("Los servicios se cobran desde Ventas.");
            if (!useCatalogPrice && producto.CementSourceId is not null)
                throw new ErrorComercial("Genera granel abriendo bolsas desde su lote.");
            if (linea.Tile is not null && producto.RetailUnit is null)
                throw new ErrorComercial("La cobertura corresponde a una ficha de cerámicas en venta o cotización.");
            var dimension = InventarioMaderas.Check(producto, linea.Timber);
            var unidad = Money(linea.UnitMinor, useCatalogPrice ? "el precio unitario" : "el costo unitario");
            var catalogUnit = dimension is null ? producto.PriceMinor : MedidasMaderas.Rate(producto, dimension);
            if (useCatalogPrice && unidad != catalogUnit && linea.TimberRateManual != true)
                throw new ErrorComercial($"Cambió el precio de {producto.Name}. Actualízalo y vuelve a revisar.", 409);
            var serials = equipment.Validate(producto, linea, required: work.Command.Kind != "quote");
            if (work.Command.Kind == "quote" && serials.Length > 0)
                throw new ErrorComercial("Selecciona la serie al confirmar la venta.");
            if (producto.PrintingSize is not null || linea.Printing is not null)
            {
                var printing = PerfilesEspecializados.Printing(producto, linea.Printing, useCatalogPrice);
                if (linea.Measure is not null || linea.Serials is not null || dimension is not null)
                    throw new ErrorComercial("La impresión usa copias y caras por copia.");
                filas.Add(new LineaPreparada(producto, printing.Faces, unidad, Money(unidad * printing.Faces, "un subtotal"), null, Printing: printing));
            }
            else if (PerfilesVentaMinorista.Retail(producto) is { } profile)
            {
                var medida = linea.Measure ?? throw new ErrorComercial("Indica la cantidad y la unidad del producto.");
                var (stored, coverage) = MedidasMinoristas.ForTrade(producto, profile, medida, work.Business.Industry,
                    buying: !useCatalogPrice, quote: work.Command.Kind == "quote", linea.Tile);
                var factor = MedidasMinoristas.Factor(useCatalogPrice ? profile.Unit : medida.Unit, profile, !useCatalogPrice || medida.Unit == "box");
                var subtotal = MedidasMinoristas.Subtotal(unidad, stored, factor);
                filas.Add(new LineaPreparada(producto, profile.Unit == "piece" ? (int)stored : 1, unidad, subtotal, null, medida, stored, Tile: coverage));
            }
            else
            {
                if (linea.Measure is not null) throw new ErrorComercial("La ficha no admite esa unidad.");
                var subtotal = dimension is not null && (useCatalogPrice || linea.TimberCostUnit is not null)
                    ? 0 : Money(unidad * linea.Quantity, "un subtotal");
                filas.Add(new LineaPreparada(producto, linea.Quantity, unidad, subtotal, dimension, Serials: serials,
                    TimberCatalogMinor: linea.TimberRateManual == true ? catalogUnit : null, TimberCostUnit: linea.TimberCostUnit));
            }
        }
        var groups = filas.Select((row, index) => (row, index))
            .Where(x => x.row.Timber is not null && (useCatalogPrice || x.row.TimberCostUnit is not null))
            .GroupBy(x => (x.row.Product.Id, x.row.Timber!.LengthMicros, x.row.Timber.ThicknessMicros, x.row.UnitMinor));
        foreach (var group in groups)
        {
            BigInteger cumulative = 0;
            long before = 0;
            foreach (var (fila, index) in group.OrderBy(x => x.row.Timber!.WidthMicros))
            {
                cumulative += MedidasMaderas.Volume(fila.Timber!, fila.Quantity);
                var after = MedidasMaderas.Total(cumulative, fila.UnitMinor);
                filas[index] = fila with { Subtotal = after - before };
                before = after;
            }
        }
        return filas.ToArray();
    }

    // Guarda una copia de los datos confirmados en la línea. El historial y el PDF usan esa copia aunque después se edite el producto.
    public static EntryLine CrearInstantanea(Entry entry, LineaPreparada row, long subtotal, long cost, LineDetails? details = null) => new()
    {
        BusinessId = entry.BusinessId, EntryId = entry.Id, ProductId = row.Product.Id,
        Name = row.Product.Name, Code = row.Product.Code, Quantity = row.Quantity,
        UnitMinor = row.UnitMinor, SubtotalMinor = subtotal, CostMinor = cost,
        Species = row.Product.Species, LengthMicros = row.Timber?.LengthMicros, ThicknessMicros = row.Timber?.ThicknessMicros,
        WidthMicros = row.Timber?.WidthMicros,
        BaseQuantity = row.BaseQuantity, DetailsJson = LineDetails.Save(AgregarDescripcion(row.Product, details)),
    };

    private static LineDetails? AgregarDescripcion(Product product, LineDetails? details)
    {
        var specialty = PerfilesEspecializados.Read(product);
        return specialty is null ? details : (details ?? new()) with { Specialty = specialty };
    }
}

internal sealed record LineaPreparada(Product Product, int Quantity, long UnitMinor, long Subtotal, TimberDimensions? Timber,
    RetailInput? Measure = null, decimal? BaseQuantity = null, string[]? Serials = null, PrintingDetail? Printing = null, TileCoverage? Tile = null,
    long? TimberCatalogMinor = null, string? TimberCostUnit = null);
