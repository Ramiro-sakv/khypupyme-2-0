using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;
using static KhypuPyme.Api.Commerce.ConsultaPaginada;
using KhypuPyme.Api.Retail;

namespace KhypuPyme.Api.Catalogo;

internal sealed class ConsultarCatalogo(KhypuPymeDbContext db, ConsultasTienda store)
{
    // Compone búsqueda y filtros antes de pedir una página. Así la búsqueda encuentra coincidencias fuera de los resultados que ya se ven.
    public async Task<CommercePage<ProductInfo>> ListarAsync(string? search, bool? active, string? attention,
        string? vehicleBrand, string? vehicleModel, int? year, bool? service, int? page, bool inventoryValue, CancellationToken ct)
    {
        var consulta = db.Set<Product>().AsNoTracking();
        if (active is not null) consulta = consulta.Where(x => x.Active == active);
        if (service is not null) consulta = consulta.Where(x => x.IsService == service);
        if (attention is not null) consulta = store.ProductosParaRevisar(consulta.Where(x => x.Active), attention);
        consulta = store.FiltrarCompatibilidad(consulta, vehicleBrand, vehicleModel, year);
        consulta = store.BuscarProductos(consulta, search);
        var resultado = await PaginarAsync(store.Describir(consulta.OrderBy(x => x.Name).ThenBy(x => x.Id)), page, ct);
        return inventoryValue ? resultado with { Items = await store.ConValoracionesAsync(resultado.Items, ct) } : resultado;
    }

    public async Task<ProductInfo?> ObtenerAsync(Guid id, CancellationToken ct)
    {
        var producto = await store.Describir(db.Set<Product>().AsNoTracking().Where(x => x.Id == id)).SingleOrDefaultAsync(ct);
        return producto is null ? null : (await store.ConValoracionesAsync([producto], ct))[0];
    }

    // Recupera fichas por sus identificadores en una sola petición del cliente, por ejemplo al mostrar varias líneas del carrito.
    public async Task<ProductInfo[]> PorIdentificadoresAsync(Guid businessId, string ids, CancellationToken ct)
    {
        if (ids.Length > 3699) throw new ErrorComercial("Consulta hasta 100 productos.");
        var keys = new HashSet<Guid>();
        foreach (var valor in ids.Split(','))
        {
            if (!Guid.TryParseExact(valor, "D", out var id) || id == Guid.Empty)
                throw new ErrorComercial("Indica identificadores de producto válidos.");
            keys.Add(id);
        }
        var productos = await store.Describir(db.Set<Product>().AsNoTracking().Where(x => x.BusinessId == businessId && keys.Contains(x.Id)))
            .ToArrayAsync(ct);
        if (productos.Length != keys.Count) throw new ErrorComercial("Un producto no está disponible en este negocio.", 404);
        return productos;
    }
}
