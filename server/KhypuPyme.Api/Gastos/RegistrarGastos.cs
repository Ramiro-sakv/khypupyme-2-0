using KhypuPyme.Api.Caja;
using KhypuPyme.Api.Comprobantes;
using KhypuPyme.Api.Commerce;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

namespace KhypuPyme.Api.Gastos;

internal sealed class RegistrarGastos(TransaccionComercial work)
{
    // Distingue un gasto del negocio de una compra de mercadería. El medio de pago determina si sale efectivo de Caja.
    public async Task<Guid> RegistrarAsync()
    {
        var asiento = await work.PrepararComprobanteAsync("GAS");
        asiento.Note = Text(work.Command.Note, 240, "el concepto del gasto", true);
        asiento.Method = Payment(work.Command.Method);
        asiento.TotalMinor = asiento.ExpensesMinor = Money(work.Command.AmountMinor, "un importe del gasto", positive: true);
        await work.AplicarCajaAsync(asiento, -asiento.TotalMinor);
        return asiento.Id;
    }

    // La anulación registra un movimiento vinculado al gasto original para conservar ambas operaciones en el historial.
    public async Task<Guid> AnularAsync()
    {
        var original = await work.ConsultarFuenteAsync("expense");
        if (await work.Db.Set<Entry>().AnyAsync(x => x.Kind == "void-expense" && x.SourceId == original.Id, work.Ct))
            throw new ErrorComercial("El gasto ya fue anulado.", 409);

        var asiento = await work.PrepararComprobanteAsync("ANG");
        asiento.SourceId = original.Id;
        asiento.Note = Text(work.Command.Note, 240, "el motivo de anulación", true);
        asiento.Method = original.Method;
        asiento.TotalMinor = original.TotalMinor;
        asiento.ExpensesMinor = -asiento.TotalMinor;
        await work.AplicarCajaAsync(asiento, asiento.TotalMinor);
        return asiento.Id;
    }
}
