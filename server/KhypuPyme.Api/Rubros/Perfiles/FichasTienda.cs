using KhypuPyme.Api.Commerce;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

// Una ficha de producto puede tener datos de tienda o de moda. Este archivo define dónde se permiten y cómo se reflejan en el catálogo.
namespace KhypuPyme.Api.Retail;

internal static class PerfilesVentaMinorista
{
    public static bool EsComercioMinorista(string industry) => industry is "convenience" or "grocery" or "beverages" or "cosmetics" or "pets" or "hardware" or "ceramics" or "cement";
    public static RetailProfile? Retail(Product product) => product.RetailUnit is null ? null :
        new(product.RetailUnit, product.BoxSize, product.TrackLots, product.Reorder, product.RollLength);
    public static ApparelProfile? Apparel(Product product) => product.Model is null ? null : new(product.Model, product.Size!, product.Color!);

    // Comprueba las opciones de unidad, lote y variante antes de actualizar la ficha. Los movimientos futuros usarán esa configuración.
    public static async Task SaveAsync(TransaccionComercial work, Product product)
    {
        var command = work.Command;
        if (command.RetailProduct is { } retail && EsComercioMinorista(work.Business.Industry))
        {
            var factor = MedidasMinoristas.Factor(retail.Unit, retail, false);
            if ((work.Business.Industry is "ceramics" or "cement") && retail.Unit != "piece")
                throw new ErrorComercial("Configura el inventario por piezas o bolsas en este rubro.");
            if (retail.Unit == "m" && (work.Business.Industry != "hardware" || retail.RollLength is not > 0 or > 100_000 ||
                decimal.Round(retail.RollLength.Value, 3) != retail.RollLength.Value) ||
                retail.Unit != "m" && retail.RollLength is not null ||
                work.Business.Industry == "hardware" && retail.Unit is not ("piece" or "m"))
                throw new ErrorComercial("Habilita metros con un largo de rollo positivo de hasta 100.000 m, con hasta tres decimales.");
            if (!retail.TrackLots && (work.Business.Industry == "cosmetics" ||
                work.Business.Industry == "pets" && retail.Unit is "g" or "kg" or "lb"))
                throw new ErrorComercial("Habilita lotes para conservar el origen de este producto.");
            if (retail.BoxSize is < 1 or > 100_000 || retail.Unit != "piece" && retail.BoxSize != 1 ||
                retail.Reorder is < 0 or > MedidasMinoristas.MaxBase || retail.Reorder * factor > MedidasMinoristas.MaxBase ||
                decimal.Round(retail.Reorder, 3) != retail.Reorder ||
                retail.Unit == "piece" && decimal.Truncate(retail.Reorder) != retail.Reorder)
                throw new ErrorComercial("Revisa la presentación y el mínimo de reposición.");
            if (command.EntityId is not null && (product.RetailUnit != retail.Unit || product.TrackLots != retail.TrackLots ||
                product.BoxSize != retail.BoxSize || product.RollLength != retail.RollLength))
                throw new ErrorComercial("La unidad de precio, la equivalencia de caja y el control de lotes se fijan al crear la ficha.");
            product.RetailUnit = retail.Unit;
            product.BoxSize = retail.BoxSize;
            product.TrackLots = retail.TrackLots;
            product.Reorder = retail.Reorder * factor;
            product.RollLength = retail.RollLength;
        }
        else if (command.RetailProduct is not null || product.RetailUnit is not null)
            throw new ErrorComercial("Esta ficha de tienda requiere su configuración de existencias.");

        if (command.CosmeticProduct is { } cosmetic && work.Business.Industry == "cosmetics" && product.RetailUnit is not null)
        {
            product.Brand = Text(cosmetic.Brand, 80, "la marca", true);
            product.Presentation = Text(cosmetic.Presentation, 80, "la presentación", true);
            product.Tone = Text(cosmetic.Tone, 60, "el tono");
            if (cosmetic.AfterOpeningMonths is int months)
            {
                if (months is < 0 or > 120)
                    throw new ErrorComercial("Indica una duración tras apertura entre 1 y 120 meses.");
                product.AfterOpeningMonths = months == 0 ? null : months;
            }
        }
        else if (command.CosmeticProduct is not null || product.Brand is not null || work.Business.Industry == "cosmetics" && product.RetailUnit is not null)
            throw new ErrorComercial("Indica la marca y presentación de la ficha de cosméticos.");

        await FichaVariante.ConfigurarAsync(work, product);
        FichaEquipo.Configurar(work, product);
    }
}
