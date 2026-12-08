using KhypuPyme.Api.Caja;
using KhypuPyme.Api.Comprobantes;
using KhypuPyme.Api.Commerce;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

namespace KhypuPyme.Api.Fiados;

internal sealed class GestionarFiados(TransaccionComercial work)
{
    // Cobrar cancela el saldo pendiente del fiado. Si el pago fue en efectivo, el dinero entra en la Caja de ese momento.
    public async Task<Guid> CobrarAsync()
    {
        var sale = await work.ConsultarFuenteAsync("sale", allowManualDebt: true);
        var debt = await work.Db.Set<Receivable>().FindAsync([work.Business.Id, sale.Id], work.Ct);
        if (debt is null || debt.BalanceMinor <= 0)
            throw new ErrorComercial("El fiado ya no tiene saldo pendiente.", 409);
        // El importe visto antes puede haber cambiado, por ejemplo si ya se recibió otro movimiento. Se obliga a revisar el saldo real antes de registrar el cobro.
        if (work.Command.AmountMinor != debt.BalanceMinor)
            throw new ErrorComercial("El saldo cambió. Consulta el importe antes de cobrar.", 409);

        var asiento = await work.PrepararComprobanteAsync("COB");
        asiento.SourceId = sale.Id;
        asiento.CustomerId = sale.CustomerId;
        asiento.CustomerName = sale.CustomerName;
        asiento.Method = Payment(work.Command.Method);
        asiento.TotalMinor = debt.BalanceMinor;
        asiento.DebtDeltaMinor = -debt.BalanceMinor;
        await work.AplicarCajaAsync(asiento, asiento.TotalMinor);
        // El saldo queda cancelado junto con el movimiento de cobro al guardar la transacción.
        debt.BalanceMinor = 0;
        return asiento.Id;
    }

    // Un fiado manual queda ligado a un cliente para que el saldo pendiente tenga un responsable identificable.
    public async Task<Guid> RegistrarAsync()
    {
        if (!(await work.ConsultarAjustesAsync()).AllowNewCredit)
            throw new ErrorComercial("El negocio tiene desactivados los fiados nuevos.");
        if (work.Command.CustomerId is not Guid customerId)
            throw new ErrorComercial("Selecciona un cliente registrado para el fiado.");
        var cliente = await work.ConsultarClienteAsync(customerId);
        var asiento = await work.PrepararComprobanteAsync("FIA");
        asiento.Note = Text(work.Command.Note, 240, "el concepto del fiado", true);
        asiento.Method = "credit";
        asiento.CustomerId = cliente.Id;
        asiento.CustomerName = cliente.Name;
        asiento.TotalMinor = asiento.DebtDeltaMinor = Money(work.Command.AmountMinor, "un importe para el fiado", positive: true);
        work.Db.Add(new Receivable
        {
            BusinessId = asiento.BusinessId, SaleId = asiento.Id, CustomerId = cliente.Id,
            OriginalMinor = asiento.TotalMinor, BalanceMinor = asiento.TotalMinor,
        });
        return asiento.Id;
    }

    // Cancelar un fiado manual deja una referencia al registro original para poder reconstruir su historial.
    public async Task<Guid> AnularAsync()
    {
        var original = await work.ConsultarFuenteAsync("manual-debt");
        var debt = await work.Db.Set<Receivable>().FindAsync([work.Business.Id, original.Id], work.Ct);
        if (debt is null || debt.BalanceMinor <= 0)
            throw new ErrorComercial("El fiado manual ya fue saldado o anulado.", 409);
        var asiento = await work.PrepararComprobanteAsync("ANF");
        asiento.Note = Text(work.Command.Note, 240, "el motivo de anulación", true);
        asiento.SourceId = original.Id;
        asiento.CustomerId = original.CustomerId;
        asiento.CustomerName = original.CustomerName;
        asiento.TotalMinor = debt.BalanceMinor;
        asiento.DebtDeltaMinor = -debt.BalanceMinor;
        debt.BalanceMinor = 0;
        return asiento.Id;
    }
}
