using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Retail;
using KhypuPyme.Api.Services;
using KhypuPyme.Api.Timber;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

namespace KhypuPyme.Api.Catalogo;

internal static class GuardarProducto
{
    // Agrupa el alta de variantes del modelo en la operación actual. Cada ficha conserva sus datos propios de talla, color y código.
    public static async Task<Guid> RegistrarVariantesAsync(TransaccionComercial work)
    {
        var entrada = work.Command;
        if (!PerfilesEspecializados.AdmiteVariantes(work.Business.Industry) || entrada.Variants is not { Length: >= 1 and <= 20 } variants)
            throw new ErrorComercial("Registra de 1 a 20 variantes juntas en ropa o calzado.");
        var nombre = Text(entrada.Name, 100, "el nombre del producto", true);
        var model = Text(entrada.Code, 80, "el modelo", true);
        var ids = variants.Where(variant => variant is not null).Select(variant => variant.Id).ToHashSet();
        if (ids.Count != variants.Length || ids.Contains(Guid.Empty) || await work.Db.Set<Product>().AnyAsync(item => ids.Contains(item.Id), work.Ct))
            throw new ErrorComercial("Cada variante debe tener un identificador nuevo y distinto.", 409);
        foreach (var variant in variants.OrderBy(x => string.IsNullOrWhiteSpace(x.Code)))
        {
            var producto = new CommerceCommand(variant.Id, "product", Name: nombre, Code: variant.Code, AmountMinor: variant.AmountMinor,
                ApparelProduct: new(model, variant.Size, variant.Color));
            await GuardarAsync(new TransaccionComercial(work.Db, work.Business, producto, work.Now, work.Ct));
        }
        return variants[0].Id;
    }

    // Valida la ficha del producto y el código antes de guardar. Cuando el rubro lo admite, solicita un código automático si falta.
    public static async Task<Guid> GuardarAsync(TransaccionComercial work)
    {
        var entrada = work.Command;
        var nombre = Text(entrada.Name, 100, "el nombre del producto", true);
        var codigo = entrada.EntityId is null && string.IsNullOrWhiteSpace(entrada.Code) && CodigosNegocio.PrefijoProducto(work.Business.Industry) is { } prefix
            ? await CodigosNegocio.SiguienteProductoAsync(work, prefix)
            : Text(entrada.Code, 40, "el código del producto", true);
        var normalizedCode = Text(codigo.ToUpperInvariant(), 40, "el código del producto", true);
        var precio = Money(entrada.TimberProduct?.ShortMinor ?? entrada.AmountMinor, "un precio");
        var productos = work.Db.Set<Product>();
        if (productos.Local.Any(x => x.BusinessId == work.Business.Id && x.NormalizedCode == normalizedCode && x.Id != entrada.EntityId) ||
            await productos.AnyAsync(x => x.NormalizedCode == normalizedCode && x.Id != entrada.EntityId, work.Ct))
            throw new ErrorComercial("Ya existe un producto con ese código.", 409);

        Product producto;
        if (entrada.EntityId is Guid existing)
        {
            producto = await work.ConsultarProductoAsync(existing);
            producto.Name = nombre;
            producto.Code = codigo;
            producto.Active = entrada.Active ?? producto.Active;
        }
        else
        {
            producto = new Product { BusinessId = work.Business.Id, Id = entrada.OperationId, Name = nombre, Code = codigo,
                IsService = entrada.ServiceProduct == true };
            productos.Add(producto);
        }
        producto.NormalizedCode = normalizedCode;
        InventarioMaderas.EstablecerPerfil(producto, entrada.TimberProduct, work.Business.Industry == "timber", entrada.EntityId is null);
        await PerfilesVentaMinorista.SaveAsync(work, producto);
        await PerfilesEspecializados.SaveAsync(work, producto);
        await PerfilesMateriales.SaveAsync(work, producto);
        if (entrada.ServiceProduct is bool service && service != producto.IsService)
            throw new ErrorComercial("Crea otra ficha para cambiar entre producto y servicio.");
        if (producto.IsService && (!(OperacionesTrabajo.Supports(work.Business.Industry) || work.Business.Industry == "timber") || producto.RetailUnit is not null ||
            producto.Species is not null || producto.Model is not null || producto.WarrantyMonths is not null || producto.PrintingSize is not null))
            throw new ErrorComercial("El servicio requiere una ficha sin control de inventario en un rubro compatible.");
        producto.PriceMinor = precio;
        return producto.Id;
    }
}
