using KhypuPyme.Api.Commerce;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

namespace KhypuPyme.Api.Comprobantes;

internal static class PrepararComprobante
{
    // Prepara una cabecera con su número y fecha comerciales dentro de la transacción actual.
    public static async Task<Entry> PrepararComprobanteAsync(this TransaccionComercial transaccion, string prefijo)
    {
        var consecutivo = (await transaccion.Db.Set<Entry>().MaxAsync(x => (long?)x.Sequence, transaccion.Ct) ?? 0) + 1;
        var asiento = new Entry
        {
            BusinessId = transaccion.Business.Id, BusinessName = transaccion.Business.Name,
            Id = transaccion.Command.OperationId, Kind = transaccion.Command.Kind, Sequence = consecutivo,
            Number = $"{prefijo}-{transaccion.Today.Year}-{consecutivo:D6}", Date = transaccion.Today, CreatedAt = transaccion.Now,
            Practice = transaccion.Business.PracticeOriginId is not null,
            Note = Text(transaccion.Command.Note, 240, "la referencia"),
            TimberUnits = transaccion.Business.Industry == "timber"
                ? (await transaccion.ConsultarAjustesAsync()).TimberUnits
                : null,
        };
        transaccion.Db.Add(asiento);
        return asiento;
    }
}
