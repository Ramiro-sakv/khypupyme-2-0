using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

namespace KhypuPyme.Api.Commerce;

internal static class ConsultaPaginada
{
    private const int PageSize = 20;

    internal static string? PrepararBusqueda(string? input)
    {
        var valor = Text(input, 80, "la búsqueda");
        return valor.Length == 0 ? null : "%" + valor.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
    }

    // Pide una fila extra para detectar si existe otra página sin tener que contar toda la tabla.
    internal static async Task<CommercePage<T>> PaginarAsync<T>(IQueryable<T> query, int? page, CancellationToken ct, int size = PageSize)
    {
        var number = page ?? 1;
        if (number is < 1 or > 10000) throw new ErrorComercial("Selecciona una página válida.");
        var items = await query.Skip((number - 1) * size).Take(size + 1).ToArrayAsync(ct);
        return new CommercePage<T>(items.Take(size).ToArray(), items.Length > size);
    }
}
