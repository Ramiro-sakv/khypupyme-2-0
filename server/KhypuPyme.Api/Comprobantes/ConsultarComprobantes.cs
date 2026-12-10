using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;
using static KhypuPyme.Api.Commerce.ConsultaPaginada;
using KhypuPyme.Api.Retail;
using KhypuPyme.Api.Services;

namespace KhypuPyme.Api.Comprobantes;

internal sealed class ConsultarComprobantes(KhypuPymeDbContext db)
{
    private IQueryable<Entry> Entradas => db.Set<Entry>().AsNoTracking();

    // Permite reconstruir qué pasó filtrando por tipo, fecha o sesión de Caja, según la pantalla desde la que se consulta.
    public Task<CommercePage<EntryInfo>> HistorialAsync(string? kind, Guid? cashSession, DateOnly? from, DateOnly? to,
        string? search, int? page, CancellationToken ct, Guid? actor = null)
    {
        if (from > to) throw new ErrorComercial("La fecha inicial debe ser anterior o igual a la final.");
        var term = PrepararBusqueda(search);
        var consulta = Entradas;
        if (actor is Guid cuenta)
            consulta = consulta.Where(entry => db.Set<CommerceReceipt>().Any(x =>
                x.AccountId == cuenta && x.BusinessId == entry.BusinessId && x.EntityId == entry.Id));
        if (kind == "expenses") consulta = consulta.Where(x => x.Kind == "expense" || x.Kind == "void-expense");
        else if (kind == "sales") consulta = consulta.Where(x => x.Kind == "sale" || x.Kind == "return" || x.Kind == "exchange");
        else if (kind == "documents") consulta = consulta.Where(x => x.Kind == "sale" || x.Kind == "purchase" || x.Kind == "quote" ||
            x.Kind == "return" || x.Kind == "exchange" || x.Kind == "collect" || x.Kind == "close-cash" || x.Kind == "repair-receipt" ||
            x.Kind == "cash-adjust" || x.Kind == "stock-in" || x.Kind == "manual-debt" || x.Kind == "void-debt" ||
            x.Kind == "warranty" || x.Kind == "prepare-delivery" || x.Kind == "cancel-delivery" ||
            x.Kind == "delivery-receipt" || x.Kind == "work-receipt");
        else if (!string.IsNullOrEmpty(kind)) consulta = consulta.Where(x => x.Kind == kind);
        if (cashSession is not null) consulta = consulta.Where(x => x.CashSessionId == cashSession);
        if (from is DateOnly start) consulta = consulta.Where(x => x.Date >= start);
        if (to is DateOnly end) consulta = consulta.Where(x => x.Date <= end);
        if (term is not null) consulta = consulta.Where(x => EF.Functions.ILike(x.Number, term, "\\") ||
            x.CustomerName != null && EF.Functions.ILike(x.CustomerName, term, "\\") || EF.Functions.ILike(x.Note, term, "\\"));
        return PaginarAsync(consulta.OrderByDescending(x => x.Sequence).Select(x => new EntryInfo(x.Id, x.Number, x.Kind, x.Date,
            x.Method, x.CustomerName, x.TotalMinor, x.CashDeltaMinor, x.SourceId,
            Entradas.Any(next => next.SourceId == x.Id && (next.Kind == "sale" || next.Kind == "void-expense")))), page, ct);
    }

    // Reconstruye el comprobante a partir de los campos guardados al confirmar la operación para que su contenido no dependa del catálogo actual.
    public async Task<EntryDocument?> ObtenerAsync(Guid id, CancellationToken ct)
    {
        var asiento = await Entradas.Include(x => x.Lines).SingleOrDefaultAsync(x => x.Id == id, ct);
        if (asiento is null) return null;

        var linked = await Entradas.AnyAsync(next => next.SourceId == id && (next.Kind == "sale" || next.Kind == "void-expense"), ct);
        var returned = asiento.Kind is "sale" or "exchange"
            ? await Entradas.Where(x => (x.Kind == "return" || x.Kind == "exchange") && x.SourceId == id)
                .SelectMany(x => x.Lines.Where(line => x.Kind == "return" || line.OriginalLineId != null))
                .GroupBy(x => x.OriginalLineId ?? x.ProductId)
                .ToDictionaryAsync(group => group.Key, group => group.Sum(x => x.BaseQuantity ?? x.Quantity), ct)
            : [];
        var lineas = asiento.Lines.OrderBy(x => x.Name).ThenBy(x => x.ProductId).ThenBy(x => x.LengthMicros).ThenBy(x => x.ThicknessMicros)
            .ThenBy(x => x.WidthMicros).Select(x => new DocumentLine(
            x.ProductId, x.Name, x.Code, x.Quantity, x.UnitMinor, x.SubtotalMinor, x.CostMinor,
            x.Restocked, x.BaseQuantity is null ? (int)returned.GetValueOrDefault(x.LineId) : 0, x.LineId, x.Species, x.Timber,
            LineDetails.Parse(x.DetailsJson), returned.GetValueOrDefault(x.LineId))).ToArray();

        var saldo = asiento.Kind is "manual-debt" || asiento.Kind == "sale" && asiento.Method == "credit"
            ? await db.Set<Receivable>().Where(x => x.SaleId == id).Select(x => x.BalanceMinor).SingleOrDefaultAsync(ct) : 0;
        var containers = await db.Set<ContainerMovement>().AsNoTracking().Where(x => x.EntryId == id).OrderBy(x => x.Name)
            .Select(x => new ContainerMovementInfo(x.Name, x.Delivered, x.Returned, x.CustomerBalance, x.Available, x.Added)).ToArrayAsync(ct);
        var delivery = asiento.Kind == "sale" ? await EntregasMuebles.Query(db, id).SingleOrDefaultAsync(ct) : null;
        var work = asiento.Kind == "sale" ? await ConsultasTrabajo.CobrarAsync(db, id, ct) : null;
        var numeroOrigen = asiento.SourceId is Guid origen && asiento.Kind is ("return" or "exchange")
            ? await Entradas.Where(x => x.BusinessId == asiento.BusinessId && x.Id == origen)
                .Select(x => x.Number).SingleOrDefaultAsync(ct)
            : null;
        return new EntryDocument(asiento.Id, asiento.Number, asiento.Kind, asiento.Date, asiento.ExpiresOn, asiento.BusinessName,
            asiento.CustomerId, asiento.CustomerName, asiento.Method, asiento.Note, asiento.TotalMinor, asiento.DiscountMinor, asiento.CashDeltaMinor,
            asiento.DebtDeltaMinor, asiento.SourceId, linked, lineas, asiento.TimberUnits, asiento.Practice, saldo, containers, delivery, work, numeroOrigen);
    }
}
