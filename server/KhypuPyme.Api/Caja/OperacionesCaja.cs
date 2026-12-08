using KhypuPyme.Api.Comprobantes;
using KhypuPyme.Api.Commerce;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

namespace KhypuPyme.Api.Caja;

internal sealed class OperacionesCaja(TransaccionComercial work)
{
    // El fondo inicial es también el primer efectivo esperado. Desde ese punto, las operaciones de efectivo explican cada diferencia.
    public async Task<Guid> AbrirAsync()
    {
        if (await work.ConsultarSesionAbiertaAsync() is not null)
            throw new ErrorComercial("Ya hay una caja abierta en el negocio.", 409);

        var opening = Money(work.Command.AmountMinor, "un fondo de apertura");
        var asiento = await work.PrepararComprobanteAsync("APE");
        work.Db.Add(new CashSession
        {
            BusinessId = asiento.BusinessId, Id = asiento.Id, OpenedAt = work.Now,
            OpeningMinor = opening, ExpectedMinor = opening,
        });
        asiento.CashSessionId = asiento.Id;
        asiento.TotalMinor = opening;
        return asiento.Id;
    }

    // Al cerrar se compara el efectivo contado con el esperado. Cuando hay diferencia, el motivo explica por qué ambos importes no coinciden.
    public async Task<Guid> CerrarAsync()
    {
        var session = await work.ConsultarSesionAbiertaAsync() ?? throw new ErrorComercial("No hay una caja abierta.", 409);
        if (session.Id != work.Command.SourceId)
            throw new ErrorComercial("La sesión de caja cambió. Vuelve a consultar.", 409);

        var counted = Money(work.Command.AmountMinor, "un efectivo contado");
        var asiento = await work.PrepararComprobanteAsync("CIE");
        if (counted != session.ExpectedMinor)
            asiento.Note = Text(work.Command.Note, 240, "el motivo de la diferencia", true);
        asiento.TotalMinor = counted;
        asiento.CashSessionId = session.Id;
        session.CountedMinor = counted;
        session.ClosedAt = work.Now;
        return asiento.Id;
    }

    // Un ajuste explica una entrada o salida manual con su propio concepto, para que pueda rastrearse al revisar la sesión.
    public async Task<Guid> AjustarAsync()
    {
        var session = await work.ConsultarSesionAbiertaAsync() ?? throw new ErrorComercial("Abre caja antes de registrar un ajuste.", 409);
        if (session.Id != work.Command.SourceId)
            throw new ErrorComercial("La sesión de caja cambió. Vuelve a consultar.", 409);
        var direction = work.Command.Code switch
        {
            "in" => 1, "out" => -1,
            _ => throw new ErrorComercial("Elige aporte o retiro de efectivo.")
        };
        var asiento = await work.PrepararComprobanteAsync(direction == 1 ? "APO" : "RET");
        asiento.Note = Text(work.Command.Note, 240, "el motivo del ajuste de caja", true);
        asiento.TotalMinor = Money(work.Command.AmountMinor, "un importe para el ajuste", positive: true);
        asiento.Method = "cash";
        await work.AplicarCajaAsync(asiento, direction * asiento.TotalMinor);
        return asiento.Id;
    }
}
