using KhypuPyme.Api.Comprobantes;
using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

// Las bebidas retornables se controlan en cantidades. Las existencias de envases y los préstamos a clientes se registran por separado del dinero.
namespace KhypuPyme.Api.Retail;

public sealed record ContainerInput(Guid TypeId, int Delivered, int Returned);
public sealed record ContainerInfo(Guid TypeId, string Name, int Available, int Borrowed, int CustomerBalance);
public sealed record ContainerMovementInfo(string Name, int Delivered, int Returned, int? CustomerBalance, int Available, int Added);

// Guarda cuántos envases de un tipo hay disponibles y cuántos siguen prestados.
internal sealed class ContainerType : IBusinessRecord
{
    public Guid BusinessId { get; init; }
    public Guid Id { get; init; }
    public required string Name { get; init; }
    public required string Key { get; init; }
    public int Available { get; set; }
    public int Borrowed { get; set; }
}

// Identifica el saldo de una persona por cada tipo de envase para limitar sus devoluciones.
internal sealed class ContainerBalance : IBusinessRecord
{
    public Guid BusinessId { get; init; }
    public Guid TypeId { get; init; }
    public Guid CustomerId { get; init; }
    public int Quantity { get; set; }
}

// Conserva las cantidades entregadas o recibidas y el vínculo con su operación de origen.
internal sealed class ContainerMovement : IBusinessRecord
{
    public Guid BusinessId { get; init; }
    public Guid EntryId { get; init; }
    public Guid TypeId { get; init; }
    public required string Name { get; init; }
    public int Delivered { get; init; }
    public int Returned { get; init; }
    public int Added { get; init; }
    public int? CustomerBalance { get; init; }
    public int Available { get; init; }
}

internal sealed class GestionarEnvases(TransaccionComercial work)
{
    public async Task<Guid> RegistrarAsync()
    {
        ExigirRubro();
        var asiento = await work.PrepararComprobanteAsync("ENV");
        var cliente = await work.ConsultarClienteAsync(work.Command.CustomerId ?? Guid.Empty);
        asiento.CustomerId = cliente.Id;
        asiento.CustomerName = cliente.Name;
        await MoverAsync(asiento, work.Command.Containers, required: true);
        return asiento.Id;
    }

    // Registra una entrada de envases al negocio para aumentar la disponibilidad antes de hacer entregas a clientes.
    public async Task<Guid> RecibirExistenciasAsync()
    {
        ExigirRubro();
        if (work.Command.StockQuantity is not int cantidad || cantidad is < 1 or > QuantityLimit)
            throw new ErrorComercial("Indica cuántos envases entran a disponibilidad.");
        ContainerType type;
        if (work.Command.EntityId is Guid id) type = await FindAsync(id);
        else
        {
            var nombre = Text(work.Command.Name, 80, "el nombre del envase", true);
            var key = nombre.ToUpperInvariant();
            if (await work.Db.Set<ContainerType>().AnyAsync(row => row.Key == key, work.Ct))
                throw new ErrorComercial("Ese tipo de envase ya existe. Registra la entrada en su ficha.", 409);
            type = work.Db.Add(new ContainerType { BusinessId = work.Business.Id, Id = work.Command.OperationId, Name = nombre, Key = key }).Entity;
        }
        if ((long)type.Available + type.Borrowed + cantidad > QuantityLimit)
            throw new ErrorComercial("El total de envases de este tipo supera el límite.");
        type.Available += cantidad;
        var asiento = await work.PrepararComprobanteAsync("ENV");
        Record(asiento, type, 0, 0, null, cantidad);
        return asiento.Id;
    }

    // Valida la cantidad disponible y la obligación del cliente antes de modificar saldos. Así un cliente no devuelve más envases de los que debe.
    public async Task MoverAsync(Entry entry, ContainerInput[]? inputs, bool required = false)
    {
        if (!required && inputs is null) return;
        ExigirRubro();
        if (entry.CustomerId is not Guid customerId)
            throw new ErrorComercial("Elige un cliente registrado para controlar los envases.");
        if (inputs is not { Length: >= 1 and <= 20 } || inputs.Any(x => x is null || x.TypeId == Guid.Empty ||
            x.Delivered is < 0 or > QuantityLimit || x.Returned is < 0 or > QuantityLimit || x.Delivered + x.Returned == 0) ||
            inputs.Select(x => x.TypeId).Distinct().Count() != inputs.Length)
            throw new ErrorComercial("Indica hasta 20 tipos distintos de envases y sus cantidades enteras.");

        foreach (var linea in inputs)
        {
            var type = await FindAsync(linea.TypeId);
            var saldo = await work.Db.Set<ContainerBalance>().FindAsync([entry.BusinessId, type.Id, customerId], work.Ct);
            var anterior = saldo?.Quantity ?? 0;
            if (linea.Returned > anterior)
                throw new ErrorComercial($"{type.Name}: el cliente tenía {anterior} envases prestados y quieres devolver {linea.Returned}.", 409);
            var disponible = type.Available + linea.Returned;
            if (linea.Delivered > disponible)
                throw new ErrorComercial($"{type.Name}: quedan {disponible} envases disponibles tras las devoluciones.", 409);

            saldo ??= work.Db.Add(new ContainerBalance { BusinessId = entry.BusinessId, TypeId = type.Id, CustomerId = customerId }).Entity;
            saldo.Quantity = anterior - linea.Returned + linea.Delivered;
            type.Available = disponible - linea.Delivered;
            type.Borrowed += linea.Delivered - linea.Returned;
            Record(entry, type, linea.Delivered, linea.Returned, saldo.Quantity, 0);
        }
    }

    private async Task<ContainerType> FindAsync(Guid id) =>
        await work.Db.Set<ContainerType>().FindAsync([work.Business.Id, id], work.Ct)
        ?? throw new ErrorComercial("El tipo de envase no existe en este negocio.", 404);

    private void ExigirRubro()
    {
        if (work.Business.Industry != "beverages") throw new ErrorComercial("El control de envases corresponde al rubro de bebidas.");
    }

    private void Record(Entry entry, ContainerType type, int delivered, int received, int? balance, int added) =>
        work.Db.Add(new ContainerMovement { BusinessId = entry.BusinessId, EntryId = entry.Id, TypeId = type.Id, Name = type.Name,
            Delivered = delivered, Returned = received, Added = added, CustomerBalance = balance, Available = type.Available });

    // Devuelve el detalle de envases pendientes por cliente para que el comerciante pueda revisar qué debe recuperar.
    public static Task<CommercePage<ContainerObligation>> ConsultarPrestamosAsync(KhypuPymeDbContext db, string? search, int? page, CancellationToken ct)
    {
        var balances = db.Set<ContainerBalance>().AsNoTracking();
        var term = ConsultaPaginada.PrepararBusqueda(search);
        var customers = db.Set<Customer>().AsNoTracking();
        if (term is not null) customers = customers.Where(x => EF.Functions.ILike(x.Name, term, "\\") ||
            EF.Functions.ILike(x.Phone, term, "\\") || x.Code != null && EF.Functions.ILike(x.Code, term, "\\"));
        var filas = from balance in balances
                   join customer in customers on new { balance.BusinessId, Id = balance.CustomerId } equals new { customer.BusinessId, customer.Id }
                   join type in db.Set<ContainerType>().AsNoTracking() on new { balance.BusinessId, Id = balance.TypeId } equals new { type.BusinessId, type.Id }
                   where balance.Quantity > 0
                   orderby customer.Name, customer.Id, type.Name, type.Id
                   select new ContainerObligation(customer.Id, customer.Name, type.Id, type.Name, balance.Quantity);
        return ConsultaPaginada.PaginarAsync(filas, page, ct);
    }

    public static Task<ContainerInfo[]> ListAsync(Guid? customer, KhypuPymeDbContext db, CancellationToken ct)
    {
        var balances = db.Set<ContainerBalance>().AsNoTracking();
        return db.Set<ContainerType>().AsNoTracking().OrderBy(x => x.Name).ThenBy(x => x.Id)
            .Select(row => new ContainerInfo(row.Id, row.Name, row.Available, row.Borrowed, customer == null ? 0 :
                balances.Where(x => x.BusinessId == row.BusinessId && x.TypeId == row.Id && x.CustomerId == customer)
                    .Select(x => x.Quantity).SingleOrDefault())).ToArrayAsync(ct);
    }
}

public sealed record ContainerObligation(Guid CustomerId, string CustomerName, Guid TypeId, string ContainerName, int Quantity);
