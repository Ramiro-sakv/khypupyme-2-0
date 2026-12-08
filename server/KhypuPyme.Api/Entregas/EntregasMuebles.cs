using KhypuPyme.Api.Comprobantes;
using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

// Una entrega o un retiro se vincula a una venta existente. Despachar cambia el estado logístico de la venta.
namespace KhypuPyme.Api.Retail;

public sealed record DeliveryInput(string Mode, DateOnly Day, string? Address = null);
public sealed record DeliveryInfo(Guid SaleId, string Number, string? CustomerName, string Mode,
    DateOnly Day, string? Address, DateOnly? CompletedOn, DateOnly? PreparedOn, DateOnly? CancelledOn);

public sealed record DeliveryAttention(int Today, int Overdue, int Pending, int Prepared);

internal sealed class FurnitureDelivery : IBusinessRecord
{
    public Guid BusinessId { get; init; }
    public Guid SaleId { get; init; }
    public required string Mode { get; set; }
    public DateOnly Day { get; set; }
    public string? Address { get; set; }
    public DateOnly? CompletedOn { get; set; }
}

internal sealed class EntregasMuebles(TransaccionComercial work)
{
    public static bool Supported(string industry) => industry is "furniture" or "cement" or "ceramics" or "hardware" or "beverages" or "timber";

    // Despacha la acción de entrega según su estado actual. La venta de origen permite revisar qué mercancía se va a entregar.
    public async Task<Guid> EjecutarAsync()
    {
        if (!Supported(work.Business.Industry))
            throw new ErrorComercial("Este rubro no dispone de programación de entregas.");
        var sale = await work.ConsultarFuenteAsync("sale");
        var deliveries = work.Db.Set<FurnitureDelivery>();
        var delivery = await deliveries.FindAsync([sale.BusinessId, sale.Id], work.Ct);
        var entries = work.Db.Set<Entry>().Where(row => row.SourceId == sale.Id && row.BusinessId == sale.BusinessId);
        if (await entries.AnyAsync(row => row.Kind == "cancel-delivery", work.Ct))
            throw new ErrorComercial("La entrega o retiro ya se canceló.", 409);
        if (work.Command.Kind == "delivery-receipt")
        {
            if (delivery is null) throw new ErrorComercial("Programa el retiro o la entrega antes de emitir la constancia.", 409);
            var comprobante = await work.PrepararComprobanteAsync("DES");
            comprobante.SourceId = sale.Id;
            comprobante.CustomerId = sale.CustomerId;
            comprobante.CustomerName = sale.CustomerName;
            comprobante.Note = string.Join("\n", new[] {
                "Venta: " + sale.Number,
                "Modalidad: " + (delivery.Mode == "pickup" ? "Retiro en tienda" : "Entrega a domicilio"),
                "Fecha programada: " + delivery.Day.ToString("dd/MM/yyyy"),
                delivery.Address is null ? null : "Dirección: " + delivery.Address,
                delivery.CompletedOn is DateOnly completed ? "Completada el " + completed.ToString("dd/MM/yyyy") : null,
            }.OfType<string>());
            return comprobante.Id;
        }
        if (delivery?.CompletedOn is not null)
            throw new ErrorComercial("La entrega o retiro ya se completó.", 409);

        if (work.Command.Kind is "prepare-delivery" or "cancel-delivery")
        {
            if (work.Command.Delivery is not null || delivery is null)
                throw new ErrorComercial("Programa el retiro o la entrega antes de cambiar su estado.", 409);
            var preparing = work.Command.Kind == "prepare-delivery";
            if (preparing && await entries.AnyAsync(row => row.Kind == "prepare-delivery", work.Ct))
                throw new ErrorComercial("La entrega ya está preparada.", 409);
            var asiento = await work.PrepararComprobanteAsync(preparing ? "PRE" : "CAE");
            asiento.SourceId = sale.Id;
            asiento.CustomerId = sale.CustomerId;
            asiento.CustomerName = sale.CustomerName;
            if (!preparing) asiento.Note = Text(work.Command.Note, 240, "el motivo de cancelación", true);
        }
        else if (work.Command.Kind == "complete-delivery")
        {
            if (work.Command.Delivery is not null || delivery is null)
                throw new ErrorComercial("Programa el retiro o la entrega antes de completarla.", 409);
            delivery.CompletedOn = work.Today;
        }
        else
        {
            var entrada = work.Command.Delivery;
            if (entrada is null || entrada.Mode is not ("pickup" or "delivery") || entrada.Day < work.Today)
                throw new ErrorComercial("Elige retiro o entrega y una fecha desde hoy.");
            var address = entrada.Mode == "delivery" ? Text(entrada.Address, 240, "la dirección de entrega", true) : null;
            delivery ??= deliveries.Add(new FurnitureDelivery { BusinessId = sale.BusinessId, SaleId = sale.Id, Mode = entrada.Mode }).Entity;
            delivery.Mode = entrada.Mode;
            delivery.Day = entrada.Day;
            delivery.Address = address;
        }
        return sale.Id;
    }

    // Filtra encargos por modalidad y estado para que el comercio distinga retiros, envíos y entregas completadas.
    public static Task<CommercePage<DeliveryInfo>> ListAsync(KhypuPymeDbContext db, string? filter, string? mode,
        string? search, DateOnly today, int? page, CancellationToken ct)
    {
        var filas = Rows(db);
        var active = Pending(filas);
        filas = filter switch
        {
            null or "" => filas,
            "pending" => active,
            "today" => active.Where(x => x.Delivery.Day == today),
            "overdue" => active.Where(x => x.Delivery.Day < today),
            "prepared" => active.Where(x => x.PreparedOn != null),
            "completed" => filas.Where(x => x.Delivery.CompletedOn != null),
            "cancelled" => filas.Where(x => x.CancelledOn != null),
            _ => throw new ErrorComercial("Selecciona un estado de entrega válido."),
        };
        if (mode is not (null or "" or "pickup" or "delivery"))
            throw new ErrorComercial("Selecciona retiro o entrega.");
        if (!string.IsNullOrEmpty(mode)) filas = filas.Where(x => x.Delivery.Mode == mode);
        var term = ConsultaPaginada.PrepararBusqueda(search);
        if (term is not null)
            filas = filas.Where(x => EF.Functions.ILike(x.Sale.Number, term, "\\") ||
                x.Sale.CustomerName != null && EF.Functions.ILike(x.Sale.CustomerName, term, "\\") ||
                x.Delivery.Address != null && EF.Functions.ILike(x.Delivery.Address, term, "\\"));
        return ConsultaPaginada.PaginarAsync(Describir(filas), page, ct);
    }

    // Resume las entregas que requieren atención para el panel del negocio.
    public static async Task<DeliveryAttention> ConsultarPendientesAsync(KhypuPymeDbContext db, DateOnly today, CancellationToken ct) =>
        await Pending(Rows(db)).GroupBy(_ => 1)
            .Select(group => new DeliveryAttention(group.Count(x => x.Delivery.Day == today), group.Count(x => x.Delivery.Day < today),
                group.Count(), group.Count(x => x.PreparedOn != null))).SingleOrDefaultAsync(ct) ?? new(0, 0, 0, 0);

    public static IQueryable<DeliveryInfo> Query(KhypuPymeDbContext db, Guid saleId) =>
        Describir(Rows(db).Where(x => x.Delivery.SaleId == saleId));

    private static IQueryable<DeliveryRow> Pending(IQueryable<DeliveryRow> rows) =>
        rows.Where(x => x.Delivery.CompletedOn == null && x.CancelledOn == null);

    private sealed class DeliveryRow
    {
        public required FurnitureDelivery Delivery { get; init; }
        public required Entry Sale { get; init; }
        public DateOnly? PreparedOn { get; init; }
        public DateOnly? CancelledOn { get; init; }
    }

    private static IQueryable<DeliveryRow> Rows(KhypuPymeDbContext db)
    {
        var entries = db.Set<Entry>().AsNoTracking();
        return from row in db.Set<FurnitureDelivery>().AsNoTracking()
               join sale in entries on new { row.BusinessId, Id = row.SaleId } equals new { sale.BusinessId, sale.Id }
               select new DeliveryRow
               {
                   Delivery = row,
                   Sale = sale,
                   PreparedOn = entries.Where(x => x.BusinessId == row.BusinessId && x.SourceId == row.SaleId && x.Kind == "prepare-delivery")
                       .Select(x => (DateOnly?)x.Date).FirstOrDefault(),
                   CancelledOn = entries.Where(x => x.BusinessId == row.BusinessId && x.SourceId == row.SaleId && x.Kind == "cancel-delivery")
                       .Select(x => (DateOnly?)x.Date).FirstOrDefault(),
               };
    }

    private static IQueryable<DeliveryInfo> Describir(IQueryable<DeliveryRow> rows) =>
        rows.OrderBy(x => x.Delivery.CompletedOn != null).ThenBy(x => x.Delivery.Day).ThenBy(x => x.Delivery.SaleId)
            .Select(x => new DeliveryInfo(x.Delivery.SaleId, x.Sale.Number, x.Sale.CustomerName, x.Delivery.Mode, x.Delivery.Day,
                x.Delivery.Address, x.Delivery.CompletedOn, x.PreparedOn, x.CancelledOn));
}
