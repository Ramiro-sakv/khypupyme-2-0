using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;
using static KhypuPyme.Api.Commerce.ConsultaPaginada;

namespace KhypuPyme.Api.Clientes;

internal sealed class ConsultarClientes(KhypuPymeDbContext db)
{
    public Task<CommercePage<CustomerInfo>> ListarAsync(string? search, int? page, CancellationToken ct)
    {
        var consulta = db.Set<Customer>().AsNoTracking();
        var term = PrepararBusqueda(search);
        if (term is not null)
            consulta = consulta.Where(x => EF.Functions.ILike(x.Name, term, "\\") || EF.Functions.ILike(x.Phone, term, "\\") || (x.Code != null && EF.Functions.ILike(x.Code, term, "\\")));
        return PaginarAsync(consulta.OrderBy(x => x.Name).ThenBy(x => x.Id).Select(x => new CustomerInfo(x.Id, x.Name, x.Phone, x.Code)), page, ct);
    }

    public Task<CustomerInfo?> ObtenerAsync(Guid id, CancellationToken ct) =>
        db.Set<Customer>().AsNoTracking().Where(x => x.Id == id).Select(x => new CustomerInfo(x.Id, x.Name, x.Phone, x.Code))
            .SingleOrDefaultAsync(ct);
}
