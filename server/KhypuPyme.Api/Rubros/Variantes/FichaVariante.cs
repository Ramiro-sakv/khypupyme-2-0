using KhypuPyme.Api.Commerce;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

namespace KhypuPyme.Api.Retail;

internal static class FichaVariante
{
    public static async Task ConfigurarAsync(TransaccionComercial work, Product product)
    {
        var command = work.Command;
        if (command.ApparelProduct is { } apparel && PerfilesEspecializados.AdmiteVariantes(work.Business.Industry))
        {
            var model = Text(apparel.Model, 80, "el modelo", true);
            var size = Text(apparel.Size, 24, "la talla", true);
            var color = Text(apparel.Color, 40, "el color", true);
            var key = model.ToUpperInvariant();
            var variant = string.Join('\u001f', key, size.ToUpperInvariant(), color.ToUpperInvariant());
            var existing = work.Db.Set<Product>().Where(x => x.ModelKey == key && x.Id != product.Id);
            var staged = work.Db.Set<Product>().Local.Where(x => x.BusinessId == work.Business.Id && x.ModelKey == key && x.Id != product.Id &&
                work.Db.Entry(x).State == EntityState.Added).ToArray();
            if (command.EntityId is not null && product.VariantKey != variant)
                throw new ErrorComercial("Crea otra variante para cambiar su modelo, talla o color.");
            if (staged.Any(x => x.VariantKey == variant) || await existing.AnyAsync(x => x.VariantKey == variant, work.Ct))
                throw new ErrorComercial("Ese modelo ya tiene una variante con esta talla y color.", 409);
            if (command.EntityId is null && staged.Length + await existing.CountAsync(work.Ct) >= 100)
                throw new ErrorComercial("El modelo admite hasta 100 variantes.");
            product.Model = model;
            product.ModelKey = key;
            product.Size = size;
            product.Color = color;
            product.VariantKey = variant;
        }
        else if (command.ApparelProduct is not null || product.Model is not null)
            throw new ErrorComercial("Esta ficha requiere la variante de ropa.");
    }
}
