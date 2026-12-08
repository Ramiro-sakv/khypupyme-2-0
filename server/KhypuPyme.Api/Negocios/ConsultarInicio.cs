using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;
using static KhypuPyme.Api.Commerce.ConsultaPaginada;

namespace KhypuPyme.Api.Negocios;

internal sealed class ConsultarInicio(KhypuPymeDbContext db)
{
    private IQueryable<Entry> Entradas => db.Set<Entry>().AsNoTracking();

    // Consulta operaciones existentes para que Inicio muestre la preparación real del negocio.
    public Task<SetupStatus> PreparacionAsync(Guid businessId, CancellationToken ct) => db.Businesses.Where(b => b.Id == businessId)
        .Select(b => new SetupStatus(
            db.Set<CashSession>().Any(x => x.BusinessId == b.Id),
            db.Set<Product>().Any(x => x.BusinessId == b.Id && x.Active),
            Entradas.Any(x => x.BusinessId == b.Id && x.Kind == "sale")))
        .SingleAsync(ct);
}
