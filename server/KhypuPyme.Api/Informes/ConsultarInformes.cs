using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;
using static KhypuPyme.Api.Commerce.ConsultaPaginada;
using KhypuPyme.Api.Retail;

namespace KhypuPyme.Api.Informes;

internal sealed class ConsultarInformes(KhypuPymeDbContext db, TimeProvider clock)
{
    private IQueryable<Entry> Entradas => db.Set<Entry>().AsNoTracking();

    // Agrupa los movimientos del rango por día y devuelve por separado ventas, costo, compras, gastos y pérdidas.
    public async Task<CommerceReport> ResultadoAsync(Guid businessId, DateOnly? from, DateOnly? to, CancellationToken ct)
    {
        var today = FechaLocal(clock.GetUtcNow());
        var end = to ?? today;
        var start = from ?? end.AddDays(-Math.Min(6, end.DayNumber));
        if (start > end || end > today || end.DayNumber - start.DayNumber > 365)
            throw new ErrorComercial("El periodo debe tener hasta 366 días y terminar como máximo hoy.");

        var grouped = await ResultadosPorDia(Entradas.Where(x => x.BusinessId == businessId && x.Date >= start && x.Date <= end))
            .ToDictionaryAsync(x => x.Date, ct);

        var days = Enumerable.Range(0, end.DayNumber - start.DayNumber + 1)
            .Select(start.AddDays).Select(day => grouped.GetValueOrDefault(day) ?? new ResultDay(day, 0, 0, 0, 0, 0)).ToArray();
        var totals = new ResultDay(end, days.Sum(x => x.SalesMinor), days.Sum(x => x.CostMinor),
            days.Sum(x => x.PurchasesMinor), days.Sum(x => x.ExpensesMinor), days.Sum(x => x.LossesMinor));
        var balances = await db.Businesses.Where(b => b.Id == businessId).Select(b => new
        {
            Stock = db.Set<Product>().Where(x => x.BusinessId == b.Id).Sum(x => x.ValueMinor) +
                db.Set<EquipmentUnit>().Where(x => x.BusinessId == b.Id && x.State == "inspection").Sum(x => x.CostMinor),
            Debts = db.Set<Receivable>().Where(x => x.BusinessId == b.Id).Sum(x => x.BalanceMinor),
        }).SingleAsync(ct);
        return new CommerceReport(start, end, totals, days, balances.Stock, balances.Debts);
    }

    internal static IQueryable<ResultDay> ResultadosPorDia(IQueryable<Entry> entries) =>
        entries.Where(x => x.Kind == "sale" || x.Kind == "return" || x.Kind == "purchase" ||
            x.Kind == "expense" || x.Kind == "void-expense" || x.Kind == "stock-loss" ||
            x.Kind == "discard-lot" || x.Kind == "exchange" || x.Kind == "inspection")
            .GroupBy(x => x.Date).Select(rows => new ResultDay(rows.Key, rows.Sum(x => x.SalesMinor),
                rows.Sum(x => x.CostMinor), rows.Sum(x => x.PurchasesMinor), rows.Sum(x => x.ExpensesMinor), rows.Sum(x => x.LossesMinor)));
}
