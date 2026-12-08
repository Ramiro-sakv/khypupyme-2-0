using System.Text.Json.Serialization;
using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Retail;

// Las reglas de operación son ajustes del negocio, como el descuento máximo, la vigencia de una cotización y el fiado.
namespace KhypuPyme.Api.Businesses;

public sealed record OperatingPolicy(int Revision, string DefaultPayment, int MaxDiscountPercent,
    int QuoteDays, bool AllowNewCredit, int LotAlertDays);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record OperatingPolicyInput(
    [property: JsonRequired] int Revision,
    [property: JsonRequired] string DefaultPayment,
    [property: JsonRequired] int MaxDiscountPercent,
    [property: JsonRequired] int QuoteDays,
    [property: JsonRequired] bool AllowNewCredit,
    [property: JsonRequired] int LotAlertDays);

internal static class PoliticaOperativa
{
    public const string DefaultPayment = "cash";
    public const int MaxDiscountPercent = 100;
    public const int QuoteDays = 7;
    public const int LotAlertDays = 30;

    // Compara la revisión del formulario con la guardada en la base. Si otra persona cambió las reglas, el formulario anterior no las sobrescribe.
    public static async Task<Guid> UpdateAsync(TransaccionComercial work)
    {
        var entrada = work.Command.Policy ?? throw new ErrorComercial("Indica las reglas de operación.");
        if (entrada.DefaultPayment is not ("cash" or "qr" or "transfer") || entrada.MaxDiscountPercent is < 0 or > 100 ||
            entrada.QuoteDays is < 1 or > 90 || entrada.LotAlertDays is < 1 or > 90)
            throw new ErrorComercial("Revisa la forma de pago, el descuento máximo y los plazos de 1 a 90 días.");
        var ajustes = await work.ConsultarAjustesAsync();
        if (entrada.Revision != ajustes.PolicyRevision)
            throw new ErrorComercial("La configuración cambió. Carga las reglas actuales antes de volver a guardarlas.", 409);
        if (!PerfilesVentaMinorista.EsComercioMinorista(work.Business.Industry) && entrada.LotAlertDays != ajustes.LotAlertDays)
            throw new ErrorComercial("El plazo de vencimientos corresponde a rubros que controlan lotes.");

        ajustes.DefaultPayment = entrada.DefaultPayment;
        ajustes.MaxDiscountPercent = entrada.MaxDiscountPercent;
        ajustes.QuoteDays = entrada.QuoteDays;
        ajustes.AllowNewCredit = entrada.AllowNewCredit;
        ajustes.LotAlertDays = entrada.LotAlertDays;
        ajustes.PolicyRevision++;
        return ajustes.BusinessId;
    }
}
