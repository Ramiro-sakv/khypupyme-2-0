using System.Numerics;
using KhypuPyme.Api.Commerce;

// Se usan enteros escalados para representar las medidas y conservar la precisión del cálculo.
// El precio por pie tablar se calcula en el servidor con las dimensiones reales de cada línea.
namespace KhypuPyme.Api.Timber;

// Micrómetros escalados a milésimas: 1 mm = 1.000.000. El volumen nunca pasa por punto flotante.
public sealed record TimberDimensions(long LengthMicros, long ThicknessMicros, long WidthMicros);
public sealed record TimberPrices(string Species, long SuperShortMinor, long ShortMinor, long LongMinor);
public sealed record TimberStockInfo(TimberDimensions Timber, int Stock, long ValueMinor);
public sealed record TimberShortage(Guid ProductId, string Name, string Code, TimberDimensions Timber);

internal sealed class TimberStock : IBusinessRecord
{
    public Guid BusinessId { get; init; }
    public Guid ProductId { get; init; }
    public long LengthMicros { get; init; }
    public long ThicknessMicros { get; init; }
    public long WidthMicros { get; init; }
    public int Stock { get; set; }
    public long ValueMinor { get; set; }
}

internal static class MedidasMaderas
{
    public const long Foot = 304_800_000;
    private const long Maximum = 10_000_000_000;
    private static readonly BigInteger BoardFoot = 2_359_737_216L * BigInteger.Pow(10, 15);

    // Aplica los límites del largo, ancho y espesor. Así los cálculos de precio e inventario usan medidas admitidas.
    public static void Validate(TimberDimensions dimensions)
    {
        if (dimensions.LengthMicros < Foot || dimensions.LengthMicros > 20 * Foot || dimensions.LengthMicros % Foot != 0)
            throw new ErrorComercial("El largo debe equivaler a un número entero de 1 a 20 pies.");
        if (dimensions.ThicknessMicros is <= 0 or > Maximum || dimensions.WidthMicros is <= 0 or > Maximum)
            throw new ErrorComercial("El espesor y el ancho deben ser positivos y de hasta 10.000 mm.");
    }

    // El largo determina la categoría supercorta, corta o larga y la tarifa asociada a esa especie.
    public static long Rate(Product product, TimberDimensions dimensions) =>
        Rate(dimensions.LengthMicros, product.SuperShortMinor!.Value, product.ShortMinor!.Value, product.LongMinor!.Value);

    public static long Rate(long length, long superShort, long shortRate, long longRate) => (length / Foot) switch
    {
        <= 2 => superShort,
        <= 6 => shortRate,
        _ => longRate,
    };

    // Multiplica dimensiones y piezas en un tipo entero grande. Un volumen puede exceder el rango de long.
    public static BigInteger Volume(TimberDimensions dimensions, int quantity) =>
        (BigInteger)dimensions.LengthMicros * dimensions.ThicknessMicros * dimensions.WidthMicros * quantity;

    // Convierte el volumen a pies tablares, aplica la tarifa y redondea el importe final a centavos.
    public static long Total(BigInteger volume, long rate)
    {
        var rounded = Value(volume * rate);
        if (rounded > ReglasComerciales.Limit) throw new ErrorComercial("El subtotal de madera supera el límite.");
        return (long)rounded;
    }

    // Recibe la suma de volúmenes ponderados por sus tarifas y redondea una vez para toda la existencia.
    public static BigInteger Value(BigInteger pricedVolume) => (pricedVolume * 2 + BoardFoot) / (BoardFoot * 2);

    public static string Describir(TimberDimensions d) =>
        $"{d.LengthMicros / Foot}′ ({d.LengthMicros / 1_000_000m:0.######} mm) · "
        + $"{Face(d.ThicknessMicros)} de espesor · {Face(d.WidthMicros)} de ancho";

    private static string Face(long micrometres) =>
        $"{micrometres / 25_400_000m:0.##}″ ({micrometres / 1_000_000m:0.######} mm)";
}
