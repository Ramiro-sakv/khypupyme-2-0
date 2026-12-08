using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;
using static KhypuPyme.Api.Commerce.ConsultaPaginada;

namespace KhypuPyme.Api.Fiados;

internal sealed class ConsultarFiados(KhypuPymeDbContext db)
{
    private IQueryable<Entry> Entradas => db.Set<Entry>().AsNoTracking();

    public Task<CommercePage<ReceivableInfo>> ListarAsync(bool? paid, int? page, CancellationToken ct)
    {
        var consulta = from debt in db.Set<Receivable>().AsNoTracking()
                    join sale in Entradas on new { debt.BusinessId, Id = debt.SaleId } equals new { sale.BusinessId, sale.Id }
                    where paid != true ? debt.BalanceMinor > 0 : debt.BalanceMinor == 0
                    orderby sale.Sequence descending
                    select new ReceivableInfo(sale.Id, sale.Number, sale.Date, sale.CustomerName!, debt.OriginalMinor, debt.BalanceMinor,
                        sale.Kind == "manual-debt", Entradas.Any(x => x.Kind == "void-debt" && x.SourceId == sale.Id));
        return PaginarAsync(consulta, page, ct);
    }
}
