using KhypuPyme.Api.Commerce;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

// Este módulo actualiza piezas y valor por talla exacta de madera y en la ficha general.
// Los cambios se incorporan a la transacción comercial que lo llamó.
namespace KhypuPyme.Api.Timber;

internal sealed class InventarioMaderas(TransaccionComercial work)
{
    // La clave incluye el negocio, el producto y las tres medidas en unidades internas.
    private async ValueTask<TimberStock?> FindAsync(Product product, TimberDimensions d) =>
        await work.Db.Set<TimberStock>().FindAsync(
            [product.BusinessId, product.Id, d.LengthMicros, d.ThicknessMicros, d.WidthMicros],
            work.Ct);

    public async Task AddAsync(Product product, TimberDimensions? dimension, int count, long value)
    {
        // Una entrada suma piezas y costo al saldo general de la ficha.
        AgregarStock(product, count, value);
        if (dimension is null) return;

        // Los productos por medida conservan también el saldo de cada tamaño.
        var saldo = await FindAsync(product, dimension);
        if (saldo is null)
        {
            saldo = new TimberStock
            {
                BusinessId = product.BusinessId,
                ProductId = product.Id,
                LengthMicros = dimension.LengthMicros,
                ThicknessMicros = dimension.ThicknessMicros,
                WidthMicros = dimension.WidthMicros,
            };
            // Si esta medida es nueva, se incluye en la misma transacción de la entrada.
            work.Db.Add(saldo);
        }
        saldo.Stock += count;
        saldo.ValueMinor += value;
    }

    public async Task<long> RetirarAsync(Product product, TimberDimensions? dimension, int count)
    {
        // Los artículos sin dimensiones se descuentan del saldo general.
        if (dimension is null) return RetirarStock(product, count);

        // La venta vuelve a leer el saldo de la medida dentro de la transacción.
        var saldo = await FindAsync(product, dimension);
        // Una medida que aún no existe equivale a cero piezas disponibles.
        var disponible = saldo?.Stock ?? 0;
        if (saldo is null || count > disponible)
            throw new ErrorComercial($"{product.Name} · {product.Species} · {MedidasMaderas.Describir(dimension)}. Pediste {count}, disponibles {disponible}, faltan {count - disponible} piezas.", 409);

        // El costo de salida es la parte proporcional del valor actual de esa medida.
        var costo = Share(saldo.ValueMinor, 0, count, disponible);
        // Actualiza primero el saldo específico y después el total de la ficha.
        saldo.Stock -= count;
        saldo.ValueMinor -= costo;
        product.Stock -= count;
        product.ValueMinor -= costo;
        // La venta usa este costo al guardar el comprobante y calcular su resultado.
        return costo;
    }

    public static TimberDimensions? Check(Product product, TimberDimensions? dimension)
    {
        // Un artículo normal puede venderse sin medidas. Una ficha de madera las exige.
        if (product.Species is null && dimension is null) return null;
        if (product.Species is null || dimension is null)
            throw new ErrorComercial("Selecciona las medidas de la ficha de madera correspondiente.");
        MedidasMaderas.Validate(dimension);
        return dimension;
    }

    // Configura especie y tarifas cuando el rubro y la ficha admiten madera por medidas. Una ficha usada conserva su modelo de inventario.
    public static void EstablecerPerfil(Product product, TimberPrices? prices, bool canUseTimber, bool isNew)
    {
        if (prices is null && product.Species is null) return;
        if (!canUseTimber || prices is null || (!isNew && product.Species is null))
            throw new ErrorComercial("Crea una ficha nueva para la madera por medidas. Las fichas existentes conservan su modelo.");
        product.Species = Text(prices.Species, 100, "la especie de madera", required: true);
        product.SuperShortMinor = Money(prices.SuperShortMinor, "la tarifa supercorta");
        product.ShortMinor = Money(prices.ShortMinor, "la tarifa corta");
        product.LongMinor = Money(prices.LongMinor, "la tarifa larga");
    }
}
