using KhypuPyme.Api.Commerce;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

namespace KhypuPyme.Api.Caja;

internal static class RegistrarMovimientoCaja
{
    // Recupera la sesión abierta en el contexto de negocio autorizado. El efectivo se debe registrar sobre esa sesión concreta.
    public static Task<CashSession?> ConsultarSesionAbiertaAsync(this TransaccionComercial transaccion) => transaccion.Db.Set<CashSession>().SingleOrDefaultAsync(x => x.ClosedAt == null, transaccion.Ct);

    public static async Task AplicarCajaAsync(this TransaccionComercial transaccion, Entry asiento, long movimientoEnCentavos)
    {
        // Solo los pagos en efectivo modifican esta Caja.
        if (asiento.Method != "cash") return;
        // Una operación en efectivo requiere una sesión abierta en el negocio.
        var sesion = await transaccion.ConsultarSesionAbiertaAsync() ?? throw new ErrorComercial("Abre una caja para registrar efectivo.", 409);
        // movimientoEnCentavos es positivo para un ingreso y negativo para un egreso. Se mide en centavos.
        var saldo = sesion.ExpectedMinor + movimientoEnCentavos;
        if (saldo < 0)
            throw new ErrorComercial("El saldo de caja no alcanza para este pago en efectivo.", 409);
        sesion.ExpectedMinor = Money(saldo, "un saldo de caja");
        // El comprobante conserva la sesión de Caja y el importe de su movimiento.
        asiento.CashSessionId = sesion.Id;
        asiento.CashDeltaMinor = movimientoEnCentavos;
    }
}
