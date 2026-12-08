using KhypuPyme.Api.Businesses;
using KhypuPyme.Api.Persistence;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

namespace KhypuPyme.Api.Commerce;

// Entrega el mismo contexto, negocio y comando a los métodos que colaboran en una operación. Así trabajan sobre las mismas entidades y cambios pendientes.
internal sealed class TransaccionComercial(KhypuPymeDbContext db, Business business,
    CommerceCommand command, DateTimeOffset now, CancellationToken ct, int? discountCap = null)
{
    public KhypuPymeDbContext Db => db;
    public Business Business => business;
    public CommerceCommand Command => command;
    public DateTimeOffset Now => now;
    public DateOnly Today => FechaLocal(now);
    public CancellationToken Ct => ct;
    public int? DiscountCap => discountCap;

    public async Task<BusinessSettings> ConsultarAjustesAsync() =>
        await db.BusinessSettings.FindAsync([business.Id], ct)
        ?? throw new ErrorComercial("No se encontró la configuración del negocio.", 409);

    public async Task<Product> ConsultarProductoAsync(Guid id) =>
        await db.Set<Product>().FindAsync([business.Id, id], ct)
        ?? throw new ErrorComercial("El producto no está disponible en este negocio.", 404);

    public async Task<Customer> ConsultarClienteAsync(Guid id) =>
        await db.Set<Customer>().FindAsync([business.Id, id], ct)
        ?? throw new ErrorComercial("El cliente no está disponible en este negocio.", 404);

    // Busca la operación de origen y aclara qué tipos se permiten. Por ejemplo, una devolución necesita una venta identificable.
    public async Task<Entry> ConsultarFuenteAsync(string kind, bool includeLines = false, bool allowExchange = false, bool allowManualDebt = false)
    {
        var consulta = db.Set<Entry>().Where(x => x.Id == command.SourceId &&
            (x.Kind == kind || allowExchange && x.Kind == "exchange" || allowManualDebt && x.Kind == "manual-debt"));
        if (includeLines) consulta = consulta.Include(x => x.Lines);
        return await consulta.SingleOrDefaultAsync(ct)
            ?? throw new ErrorComercial("La operación de origen no está disponible en este negocio.", 404);
    }
}
