using System.Text.Json;
using KhypuPyme.Api.Commerce;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

// Este módulo configura variantes, repuestos, equipos y servicios de impresión que requieren datos adicionales en la ficha.
namespace KhypuPyme.Api.Retail;

public sealed record ProductDetail(string Reference, string Measure, string Shelf, string Brand = "", string Model = "");
public sealed record VehicleFitment(string Brand, string Model, int FromYear, int ToYear, bool Confirmed);
public sealed record PartsProfile(string[] Equivalents, VehicleFitment[] Compatibility);
public sealed record PrintingProfile(string PaperSize, string Color);
public sealed record PrintingInput(int Copies, int FacesPerCopy, bool Duplex);
public sealed record PrintingDetail(PrintingProfile Profile, PrintingInput Job, int Faces, int Sheets);
public sealed record ProductSpecialty(ProductDetail? Detail, PartsProfile? Parts, PrintingProfile? Printing, string? CountUnit, MaterialProfile? Material = null);

internal sealed class PartReference : IBusinessRecord
{
    public Guid BusinessId { get; init; }
    public Guid ProductId { get; init; }
    public required string Key { get; init; }
    public required string Reference { get; init; }
}

internal sealed class ProductFitment : IBusinessRecord
{
    public Guid BusinessId { get; init; }
    public Guid ProductId { get; init; }
    public int Position { get; init; }
    public required string Brand { get; init; }
    public required string Model { get; init; }
    public required string BrandKey { get; init; }
    public required string ModelKey { get; init; }
    public int FromYear { get; init; }
    public int ToYear { get; init; }
    public bool Confirmed { get; init; }
}

internal static class PerfilesEspecializados
{
    public static bool AdmiteVariantes(string industry) => industry is "clothing" or "footwear";
    public static bool AdmiteEquipos(string industry) => industry is "appliances" or "electronics";

    // Reconstruye la proyección que usa el catálogo a partir de los datos especializados de cada producto.
    public static ProductSpecialty? Read(Product product) =>
        product.DetailJson is null && product.PartsJson is null && product.PrintingSize is null && product.CountUnit is null && product.MaterialJson is null ? null :
        new(Parse<ProductDetail>(product.DetailJson), Parse<PartsProfile>(product.PartsJson),
            product.PrintingSize is null ? null : new(product.PrintingSize, product.PrintingColor!), product.CountUnit, PerfilesMateriales.Read(product));

    private static T? Parse<T>(string? json) where T : class =>
        json is null ? null : JsonSerializer.Deserialize<T>(json);

    // Valida la ficha de acuerdo con el rubro y actualiza los datos especializados que usarán el buscador y el cobro.
    public static async Task SaveAsync(TransaccionComercial work, Product product)
    {
        var entrada = work.Command;
        var industry = work.Business.Industry;
        if (entrada.DetailProduct is { } detail)
        {
            if (industry is not ("hardware" or "spareParts" or "electronics"))
                throw new ErrorComercial("La ficha técnica no corresponde a este rubro.");
            var normalized = new ProductDetail(Text(detail.Reference, 80, "la referencia"), Text(detail.Measure, 80, "la medida"),
                Text(detail.Shelf, 60, "el estante"), Text(detail.Brand, 80, "la marca"), Text(detail.Model, 80, "el modelo"));
            product.DetailJson = JsonSerializer.Serialize(normalized);
            product.Reference = normalized.Reference;
            product.MeasureLabel = normalized.Measure;
            product.Shelf = normalized.Shelf;
            product.DetailBrand = normalized.Brand;
            product.DetailModel = normalized.Model;
        }
        if (entrada.PartsProduct is { } parts)
        {
            if (industry != "spareParts" || parts.Equivalents is null || parts.Compatibility is null ||
                parts.Equivalents.Length > 30 || parts.Compatibility.Length > 30)
                throw new ErrorComercial("La ficha admite hasta 30 referencias y 30 compatibilidades declaradas.");
            var references = parts.Equivalents.Select(x => Text(x, 80, "la referencia equivalente", true)).ToArray();
            if (references.Select(x => x.ToUpperInvariant()).Distinct().Count() != references.Length)
                throw new ErrorComercial("Cada referencia equivalente debe ser distinta.");
            var fitments = parts.Compatibility.Select(x => Normalizar(x)).ToArray();
            if (fitments.Select(x => (x.Brand.ToUpperInvariant(), x.Model.ToUpperInvariant(), x.FromYear, x.ToYear)).Distinct().Count() != fitments.Length)
                throw new ErrorComercial("La compatibilidad declarada aparece repetida.");
            await work.Db.Set<PartReference>().Where(x => x.ProductId == product.Id).ExecuteDeleteAsync(work.Ct);
            await work.Db.Set<ProductFitment>().Where(x => x.ProductId == product.Id).ExecuteDeleteAsync(work.Ct);
            for (int i = 0; i < fitments.Length; i++)
            {
                var fila = fitments[i];
                work.Db.Add(new ProductFitment { BusinessId = product.BusinessId, ProductId = product.Id, Position = i,
                    Brand = fila.Brand, Model = fila.Model, BrandKey = fila.Brand.ToUpperInvariant(), ModelKey = fila.Model.ToUpperInvariant(),
                    FromYear = fila.FromYear, ToYear = fila.ToYear, Confirmed = fila.Confirmed });
            }
            foreach (var reference in references)
                work.Db.Add(new PartReference { BusinessId = product.BusinessId, ProductId = product.Id, Key = reference.ToUpperInvariant(), Reference = reference });
            product.PartsJson = JsonSerializer.Serialize(new PartsProfile(references, fitments));
        }
        if (entrada.PrintingProduct is { } printing)
        {
            if (industry != "stationery" || printing.Color is not ("bw" or "color"))
                throw new ErrorComercial("Elige blanco y negro o color para el servicio de impresión.");
            if (entrada.EntityId is not null && product.PrintingSize is null)
                throw new ErrorComercial("Crea una ficha de servicio para configurar la impresión.");
            var size = Text(printing.PaperSize, 40, "el tamaño de impresión", true);
            if (entrada.EntityId is not null && (size != product.PrintingSize || printing.Color != product.PrintingColor))
                throw new ErrorComercial("Crea otra tarifa para cambiar el tamaño o el color.");
            if (entrada.RetailProduct is not null || entrada.ApparelProduct is not null || entrada.EquipmentProduct is not null)
                throw new ErrorComercial("Configura la impresión en su propia ficha de servicio.");
            product.PrintingSize = size;
            product.PrintingColor = printing.Color;
        }
        else if (product.PrintingSize is not null)
            throw new ErrorComercial("Conserva la configuración del servicio de impresión.");
        if (industry == "footwear" && product.Model is not null) product.CountUnit = "pair";
    }

    // Normaliza marca, modelo y años declarados para que el filtro de compatibilidad compare datos en el mismo formato.
    private static VehicleFitment Normalizar(VehicleFitment? row)
    {
        if (row is null || row.FromYear is < 1900 or > 2200 || row.ToYear < row.FromYear || row.ToYear > 2200)
            throw new ErrorComercial("Indica un rango de años válido entre 1900 y 2200.");
        return row with { Brand = Text(row.Brand, 80, "la marca del vehículo", true), Model = Text(row.Model, 80, "el modelo del vehículo", true) };
    }

    // Cuenta caras impresas según la configuración del trabajo. El detalle permite justificar por qué cambia el importe al elegir doble cara.
    public static PrintingDetail Printing(Product product, PrintingInput? input, bool selling)
    {
        if (product.PrintingSize is null || !selling || input is null || input.Copies is < 1 or > 1_000_000 ||
            input.FacesPerCopy is < 1 or > 1_000_000 || (long)input.Copies * input.FacesPerCopy > 1_000_000)
            throw new ErrorComercial("La impresión admite de 1 a 1.000.000 de caras. Indica copias y caras por copia.");
        var faces = input.Copies * input.FacesPerCopy;
        var sheets = input.Copies * (input.Duplex ? (input.FacesPerCopy + 1) / 2 : input.FacesPerCopy);
        return new PrintingDetail(new(product.PrintingSize, product.PrintingColor!), input, faces, sheets);
    }
}
