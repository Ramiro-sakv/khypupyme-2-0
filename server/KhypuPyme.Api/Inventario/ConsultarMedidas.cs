using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;
using static KhypuPyme.Api.Commerce.ConsultaPaginada;
using KhypuPyme.Api.Timber;

namespace KhypuPyme.Api.Inventario;

internal sealed class ConsultarMedidas(KhypuPymeDbContext db)
{
    // Devuelve combinaciones de largo, espesor y ancho. El total por producto por sí solo no dice si alcanza para la medida elegida.
    public Task<CommercePage<TimberStockInfo>> ExistenciasAsync(Guid productId, long? length, long? thickness, long? width,
        string? widths, string? category, int? page, bool includeEmpty, CancellationToken ct)
    {
        var exact = includeEmpty && length.HasValue && thickness.HasValue && width.HasValue;
        var consulta = db.Set<TimberStock>().AsNoTracking().Where(x => x.ProductId == productId && (exact || x.Stock > 0));
        (int Min, int Max) range = category switch
        {
            null or "" => (1, 20), "super-short" => (1, 2), "short" => (3, 6), "long" => (7, 20),
            _ => throw new ErrorComercial("Elige una categoría de largo válida.")
        };
        if (category is not null and not "")
            consulta = consulta.Where(x => x.LengthMicros >= range.Min * MedidasMaderas.Foot && x.LengthMicros <= range.Max * MedidasMaderas.Foot);
        if (length is not null) consulta = consulta.Where(x => x.LengthMicros == length);
        if (thickness is not null) consulta = consulta.Where(x => x.ThicknessMicros == thickness);
        if (width is not null) consulta = consulta.Where(x => x.WidthMicros == width);
        if (widths is not null)
        {
            var parts = widths.Length <= 1200 ? widths.Split(',') : [];
            if (parts.Length is < 1 or > 100 || parts.Any(x => !long.TryParse(x, out var size) || size is <= 0 or > 10_000_000_000))
                throw new ErrorComercial("Indica de 1 a 100 anchos válidos.");
            var seleccionado = parts.Select(long.Parse).ToArray();
            consulta = consulta.Where(x => seleccionado.Contains(x.WidthMicros));
        }
        var ordered = consulta.OrderBy(x => x.LengthMicros).ThenBy(x => x.ThicknessMicros).ThenBy(x => x.WidthMicros)
            .Select(x => new TimberStockInfo(new TimberDimensions(x.LengthMicros, x.ThicknessMicros, x.WidthMicros), x.Stock, x.ValueMinor));
        return PaginarAsync(ordered, page, ct, 100);
    }

    // Solo incluye medidas con existencia registrada que cayó a cero y fichas que siguen activas.
    public Task<CommercePage<TimberShortage>> AgotadasAsync(int? page, CancellationToken ct)
    {
        var shortage = from stock in db.Set<TimberStock>().AsNoTracking()
                       join product in db.Set<Product>().AsNoTracking()
                           on new { stock.BusinessId, Id = stock.ProductId } equals new { product.BusinessId, product.Id }
                       where stock.Stock == 0 && product.Active
                       orderby product.Name, stock.ProductId, stock.LengthMicros, stock.ThicknessMicros, stock.WidthMicros
                       select new TimberShortage(product.Id, product.Name, product.Code,
                           new TimberDimensions(stock.LengthMicros, stock.ThicknessMicros, stock.WidthMicros));
        return PaginarAsync(shortage, page, ct, 5);
    }
}
