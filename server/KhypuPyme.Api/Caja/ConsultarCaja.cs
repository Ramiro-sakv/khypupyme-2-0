using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;
using static KhypuPyme.Api.Commerce.ConsultaPaginada;
using KhypuPyme.Api.Informes;

namespace KhypuPyme.Api.Caja;

internal sealed class ConsultarCaja(KhypuPymeDbContext db, TimeProvider clock)
{
    private IQueryable<Entry> Entradas => db.Set<Entry>().AsNoTracking();

    public async Task<CashStatus> EstadoAsync(CancellationToken ct) => new(await SesionesCaja().FirstOrDefaultAsync(ct));

    // Los cobros por medio de pago se leen del diario. Los fiados pendientes no son entradas de dinero.
    public async Task<CashDay> ResumenDelDiaAsync(Guid businessId, CancellationToken ct)
    {
        var fecha = FechaLocal(clock.GetUtcNow());
        var today = Entradas.Where(x => x.BusinessId == businessId && x.Date == fecha);
        var payments = await today.Where(x => x.Method == "cash" || x.Method == "qr" || x.Method == "transfer")
            .Select(x => new
            {
                Method = x.Method!,
                Amount = x.Method == "cash" ? x.CashDeltaMinor :
                    x.Kind == "sale" || x.Kind == "collect" || x.Kind == "void-expense" || x.Kind == "exchange" ? x.TotalMinor :
                    x.Kind == "purchase" || x.Kind == "expense" ? -x.TotalMinor :
                    x.Kind == "return" ? -(x.TotalMinor + x.DebtDeltaMinor) : 0,
            })
            .GroupBy(x => x.Method)
            .Select(rows => new CashMethodDay(rows.Key,
                rows.Sum(x => x.Amount > 0 ? x.Amount : 0), rows.Sum(x => x.Amount < 0 ? -x.Amount : 0)))
            .ToArrayAsync(ct);
        var resultado = await ConsultarInformes.ResultadosPorDia(today).SingleOrDefaultAsync(ct) ?? new ResultDay(fecha, 0, 0, 0, 0, 0);
        return new CashDay(fecha, resultado, payments);
    }

    public Task<CommercePage<CashInfo>> SesionesAsync(int? page, CancellationToken ct) =>
        PaginarAsync(SesionesCaja(), page, ct);

    private IQueryable<CashInfo> SesionesCaja() =>
        db.Set<CashSession>().AsNoTracking().OrderByDescending(x => x.ClosedAt == null)
            .ThenByDescending(x => x.OpenedAt).ThenByDescending(x => x.Id)
            .Select(x => new CashInfo(x.Id, x.OpenedAt, x.ClosedAt, x.OpeningMinor, x.ExpectedMinor, x.CountedMinor));
}
