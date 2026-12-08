using Microsoft.EntityFrameworkCore;

// Genera códigos cortos para fichas nuevas. La serie es propia de cada negocio y prefijo, así cada comerciante puede buscar por sus códigos.
namespace KhypuPyme.Api.Commerce;

internal sealed class BusinessCodeCounter : IBusinessRecord
{
    public Guid BusinessId { get; init; }
    public required string Prefix { get; init; }
    public long Last { get; set; }
}

internal static class CodigosNegocio
{
    // El prefijo indica el rubro. Los rubros fuera de esta lista conservan su flujo de alta.
    public static string? PrefijoProducto(string industry) => industry switch
    {
        "timber" => "MAD", "convenience" => "TIE", "clothing" => "ROP", "appliances" => "ELE", _ => null,
    };

    // El contador se guarda con el resto de la operación. Si se cancela el alta, el cambio del contador también se revierte.
    public static async Task<string> NextAsync(TransaccionComercial work, string prefix)
    {
        // Los comandos ya mantienen el bloqueo transaccional del negocio.
        var counters = work.Db.Set<BusinessCodeCounter>();
        var counter = await counters.FindAsync([work.Business.Id, prefix], work.Ct)
            ?? counters.Add(new BusinessCodeCounter { BusinessId = work.Business.Id, Prefix = prefix }).Entity;
        return FormattableString.Invariant($"{prefix}-{++counter.Last:D6}");
    }

    // Salta códigos ya ocupados, incluidos los escritos a mano y las variantes agregadas al contexto durante este mismo comando.
    public static async Task<string> SiguienteProductoAsync(TransaccionComercial work, string prefix)
    {
        var productos = work.Db.Set<Product>();
        string codigo;
        do
        {
            codigo = await NextAsync(work, prefix);
        } while (productos.Local.Any(x => x.BusinessId == work.Business.Id && x.NormalizedCode == codigo) ||
                 await productos.AnyAsync(x => x.NormalizedCode == codigo, work.Ct));
        return codigo;
    }
}
