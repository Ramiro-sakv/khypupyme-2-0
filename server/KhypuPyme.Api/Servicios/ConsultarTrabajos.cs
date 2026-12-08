using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.EntityFrameworkCore;

// Estas consultas preparan las citas y órdenes para las pantallas de agenda, cobro y seguimiento.
namespace KhypuPyme.Api.Services;

internal static class ConsultasTrabajo
{
    // Usa AsNoTracking porque estas consultas muestran datos. La API evita mantener una copia para escritura.
    private static IQueryable<WorkItem> Items(KhypuPymeDbContext db) => db.Set<WorkItem>().AsNoTracking();

    private static IQueryable<WorkItem> Active(IQueryable<WorkItem> rows) =>
        rows.Where(x => x.State != "delivered" && x.State != "attended" && x.State != "no-show" && x.State != "cancelled");

    private static IQueryable<WorkItem> SePuedeCobrar(IQueryable<WorkItem> rows) =>
        rows.Where(x => x.SaleId == null && (x.State == "ready" || x.State == "attended" || x.State == "delivered"));

    // Filtra antes de paginar para que la búsqueda se aplique a todo el negocio y no solo a la página visible.
    public static async Task<CommercePage<WorkInfo>> ListAsync(KhypuPymeDbContext db, DateOnly? day, string? filter, string? search,
        DateOnly today, int? page, CancellationToken ct)
    {
        var filas = Items(db);
        if (day is not null) filas = filas.Where(x => x.Day == day);
        filas = filter switch
        {
            null or "" => filas,
            "overdue" => Active(filas).Where(x => x.Day < today),
            "today" => Active(filas).Where(x => x.Day == today),
            "upcoming" => Active(filas).Where(x => x.Day > today && x.Day <= today.AddDays(7)),
            "waiting-parts" => filas.Where(x => x.State == "waiting-parts"),
            "cancelled" => filas.Where(x => x.State == "cancelled"),
            "billable" => SePuedeCobrar(filas),
            _ => throw new ErrorComercial("El filtro de la agenda u órdenes no es válido."),
        };
        var consulta = Project(db, filas);
        var term = ConsultaPaginada.PrepararBusqueda(search);
        if (term is not null)
            consulta = consulta.Where(x => EF.Functions.ILike(x.Item.Title, term, "\\") ||
                EF.Functions.ILike(x.CustomerName, term, "\\") ||
                x.Item.Address != null && EF.Functions.ILike(x.Item.Address, term, "\\"));
        var pageResult = await ConsultaPaginada.PaginarAsync(consulta, page, ct);
        return new(pageResult.Items.Select(ProyectarDetalle).ToArray(), pageResult.HasMore);
    }

    public static async Task<WorkInfo?> FindAsync(KhypuPymeDbContext db, Guid id, CancellationToken ct)
    {
        var registro = await Project(db, Items(db).Where(x => x.Id == id)).SingleOrDefaultAsync(ct);
        return registro is null ? null : ProyectarDetalle(registro);
    }

    // Recupera el trabajo vinculado a la venta para mostrar de qué cita u orden provino el cobro.
    public static Task<WorkCharge?> CobrarAsync(KhypuPymeDbContext db, Guid sale, CancellationToken ct) =>
        Items(db).Where(x => x.SaleId == sale).Select(x => new WorkCharge(x.Id, x.Title)).SingleOrDefaultAsync(ct);

    // Calcula los pendientes para Inicio, como trabajos cercanos a su fecha o que ya pueden cobrarse.
    public static async Task<WorkAttention> ConsultarPendientesAsync(KhypuPymeDbContext db, DateOnly today, CancellationToken ct)
    {
        var filas = Items(db);
        var active = Active(filas);
        var pending = await active.GroupBy(_ => 1).Select(group => new
        {
            Today = group.Count(x => x.Day == today),
            Overdue = group.Count(x => x.Day < today),
            Upcoming = group.Count(x => x.Day > today && x.Day <= today.AddDays(7)),
            WaitingParts = group.Count(x => x.State == "waiting-parts"),
        }).SingleOrDefaultAsync(ct);
        return new(pending?.Today ?? 0, pending?.Overdue ?? 0, await SePuedeCobrar(filas).CountAsync(ct),
            pending?.Upcoming ?? 0, pending?.WaitingParts ?? 0);
    }

    private sealed class WithCustomer
    {
        public required WorkItem Item { get; init; }
        public required string CustomerName { get; init; }
    }

    private static IQueryable<WithCustomer> Project(KhypuPymeDbContext db, IQueryable<WorkItem> rows) =>
        from row in rows
        join customer in db.Set<Customer>().AsNoTracking() on new { row.BusinessId, Id = row.CustomerId } equals new { customer.BusinessId, customer.Id }
        orderby row.Day, row.StartMinute, row.Id
        select new WithCustomer { Item = row, CustomerName = customer.Name };

    private static WorkInfo ProyectarDetalle(WithCustomer data)
    {
        var fila = data.Item;
        return new(fila.Id, fila.Title, fila.Industry, fila.CustomerId, data.CustomerName, fila.ServiceId, fila.Day, fila.StartMinute,
            fila.Duration, fila.BudgetMinor, fila.Address, WorkDetails.Read(fila.DetailsJson), fila.State, fila.Revision, fila.SaleId, fila.ReceiptId, fila.DeliveredOn);
    }
}
