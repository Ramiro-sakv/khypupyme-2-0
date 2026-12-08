using KhypuPyme.Api.Businesses;
using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

// Controla el ciclo de prueba, selección de plan y resultado de la demostración de pago.
// Sus movimientos pertenecen a la licencia del negocio y tienen su propio historial.
namespace KhypuPyme.Api.Billing;

internal sealed class BillingService(KhypuPymeDbContext db, AccesoNegocio access, AccesoLicencia license, TimeProvider clock)
{
    private DateTimeOffset Now
    {
        get
        {
            var valor = clock.GetUtcNow();
            return valor.AddTicks(-(valor.Ticks % TimeSpan.TicksPerMicrosecond));
        }
    }

    // Calcula el acceso actual con los periodos registrados y devuelve el estado que muestra el panel de planes.
    public async Task<PlanStatus> LeerAsync(Guid owner, Guid business, CancellationToken ct)
    {
        await using var tx = await access.AbrirAsync(owner, business, ct, System.Data.IsolationLevel.RepeatableRead);
        await ExigirNegocioAsync(owner, business, ct);
        var ahora = Now;
        var trial = await ConsultarPruebaAsync(owner, ct);
        var payments = await license.Payments(owner, business).AsNoTracking().OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id).ToArrayAsync(ct);
        var trialHere = trial?.FirstBusinessId == business ? trial : null;
        var approved = payments.Where(x => x.State == "approved").ToArray();
        var active = Active(trialHere, approved, ahora);
        var until = approved.Select(x => x.AccessUntil).Append(trialHere?.EndsAt).Max();
        var estimateFrom = active && until > ahora ? until.Value : ahora;
        return new(active, until, await CorreoVerificadoAsync(owner, ct), trialHere is not null, trial?.StartedAt is not null,
            trialHere?.EndsAt, CatalogoPlanes.Plans.Select(plan => plan.At(estimateFrom)).ToArray(), CatalogoPlanes.Cards,
            payments.Select(row => Show(row, ahora)).ToArray());
    }

    // Comprueba correo y negocio elegible bajo un bloqueo de cuenta. Eso evita activar la prueba dos veces con peticiones simultáneas.
    public async Task ActivarPruebaAsync(Guid owner, Guid business, CancellationToken ct)
    {
        await using var tx = await access.AbrirAsync(owner, business, ct);
        await access.BloquearNegocioAsync(business, ct);
        await ExigirNegocioAsync(owner, business, ct);
        var trial = await ConsultarPruebaAsync(owner, ct);
        if (trial is null || trial.FirstBusinessId != business)
            throw new ErrorComercial("La prueba se puede activar en el primer negocio de la cuenta.", 409);
        if (trial.StartedAt is not null) return;
        if (!await CorreoVerificadoAsync(owner, ct))
            throw new ErrorComercial("Verifica tu correo antes de activar la prueba.", 403);
        var ahora = Now;
        if (await license.Payments(owner, business).AnyAsync(x => x.State == "approved" && x.AccessUntil > ahora, ct))
            throw new ErrorComercial("Ya tienes vigencia. Podrás activar la prueba cuando termine.", 409);
        trial.StartedAt = ahora;
        trial.EndsAt = CatalogoPlanes.End(ahora, 30, 0);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    // Conserva el plan y la tarjeta de demostración asociados al intento. Si la misma solicitud vuelve, se recupera su selección original.
    public async Task<PaymentInfo> IniciarAsync(Guid owner, Guid business, CheckoutInput input, CancellationToken ct)
    {
        if (input.Id == Guid.Empty) throw new ErrorComercial("Identifica el intento de pago.");
        var plan = CatalogoPlanes.Plans.SingleOrDefault(plan => plan.Id == input.PlanId)
            ?? throw new ErrorComercial("Elige un pase del catálogo.");
        var card = CatalogoPlanes.Cards.SingleOrDefault(card => card.Id == input.CardId)
            ?? throw new ErrorComercial("Elige una tarjeta de demostración.");
        await using var tx = await access.AbrirAsync(owner, business, ct);
        await access.BloquearNegocioAsync(business, ct);
        await ExigirNegocioAsync(owner, business, ct);
        var ahora = Now;
        var filas = license.Payments(owner, business);
        var old = await filas.SingleOrDefaultAsync(x => x.Id == input.Id, ct);
        if (old is not null)
        {
            ExigirSeleccionIgual(old, input);
            return Show(old, ahora);
        }

        var pending = await filas.SingleOrDefaultAsync(x => x.State == "pending", ct);
        if (pending is not null)
        {
            if (pending.ExpiresAt > ahora)
            {
                ExigirSeleccionIgual(pending, input);
                return Show(pending, ahora);
            }
            pending.State = "expired";
            await db.SaveChangesAsync(ct);
        }
        var fila = new PaymentAttempt
        {
            OwnerId = owner, BusinessId = business, Id = input.Id, PlanId = plan.Id, PlanName = plan.Name,
            AmountMinor = plan.AmountMinor, Days = plan.Days, Months = plan.Months, CardId = card.Id, CardBrand = card.Brand,
            CardLastFour = card.LastFour, TestResult = card.TestResult, CreatedAt = ahora, ExpiresAt = ahora.AddMinutes(15)
        };
        db.Add(fila);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Show(fila, ahora);
    }

    // Comprueba el estado anterior antes de confirmar, cancelar o reembolsar. Así la interfaz no puede saltarse pasos del intento.
    public async Task<PaymentInfo> CambiarAsync(Guid owner, Guid business, Guid id, CheckoutAction input, CancellationToken ct)
    {
        if (input.Action is not ("confirm" or "cancel" or "expire" or "refund"))
            throw new ErrorComercial("Elige una acción de demostración disponible.");
        await using var tx = await access.AbrirAsync(owner, business, ct);
        await access.BloquearNegocioAsync(business, ct);
        await ExigirNegocioAsync(owner, business, ct);
        var filas = license.Payments(owner, business);
        var fila = await filas.SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new ErrorComercial("No se encontró ese intento de pago en el negocio.", 404);
        var ahora = Now;
        if (fila.State == "pending" && fila.ExpiresAt <= ahora) fila.State = "expired";
        switch (input.Action)
        {
            case "confirm" when fila.State == "pending":
                fila.State = fila.TestResult;
                if (fila.State == "approved")
                {
                    var paidUntil = await filas.Where(x => x.State == "approved").MaxAsync(x => x.AccessUntil, ct);
                    var trial = await ConsultarPruebaAsync(owner, ct);
                    var trialUntil = trial?.FirstBusinessId == business ? trial.EndsAt : null;
                    var start = new[] { ahora, paidUntil ?? ahora, trialUntil ?? ahora }.Max();
                    fila.PaidAt = ahora;
                    fila.AccessFrom = start;
                    fila.AccessUntil = CatalogoPlanes.End(start, fila.Days, fila.Months);
                }
                break;
            case "cancel" when fila.State == "pending":
                fila.State = "cancelled";
                break;
            case "expire" when fila.State == "pending":
                fila.State = "expired";
                fila.ExpiresAt = ahora;
                break;
            case "refund" when fila.State == "approved":
                await ReembolsarAsync(filas, fila, ahora, ct);
                break;
            case "refund" when fila.State == "refunded":
            case "confirm" when fila.State != "pending":
            case "cancel" when fila.State is "cancelled" or "expired":
            case "expire" when fila.State == "expired":
                break;
            default:
                throw new ErrorComercial("Ese intento ya cambió de estado. Consulta su resultado.", 409);
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Show(fila, ahora);
    }

    // Aplica las reglas del reembolso y ajusta la vigencia considerando los demás pagos confirmados.
    private static async Task ReembolsarAsync(IQueryable<PaymentAttempt> rows, PaymentAttempt row, DateTimeOffset now, CancellationToken ct)
    {
        row.State = "refunded";
        if (row.AccessUntil <= now) return;
        var siguiente = await rows.Where(x => x.Id != row.Id && x.State == "approved" && x.AccessFrom >= row.AccessUntil)
            .OrderBy(x => x.AccessFrom).ThenBy(x => x.Id).ToArrayAsync(ct);
        // Se retira el resto del pase reembolsado y se recolocan los pases aún sin usar.
        var cursor = row.AccessFrom > now ? row.AccessFrom.Value : now;
        foreach (var later in siguiente)
        {
            later.AccessFrom = later.PaidAt > cursor ? later.PaidAt.Value : cursor;
            later.AccessUntil = CatalogoPlanes.End(later.AccessFrom.Value, later.Days, later.Months);
            cursor = later.AccessUntil.Value;
        }
    }

    private Task<AccountTrial?> ConsultarPruebaAsync(Guid owner, CancellationToken ct) =>
        db.Set<AccountTrial>().SingleOrDefaultAsync(x => x.OwnerId == owner, ct);

    private Task<bool> CorreoVerificadoAsync(Guid owner, CancellationToken ct) =>
        db.Set<IdentityUser<Guid>>().AnyAsync(x => x.Id == owner && x.EmailConfirmed, ct);

    private async Task ExigirNegocioAsync(Guid owner, Guid business, CancellationToken ct)
    {
        if (await access.ConsultarCierreAsync(owner, ct))
            throw new ErrorComercial("La cuenta tiene una solicitud de eliminación.", 403);
        if (!await access.NegociosVisibles().AnyAsync(x => x.Id == business && x.OwnerId == owner && x.PracticeOriginId == null, ct))
            throw new ErrorComercial("No se encontró el negocio.", 404);
    }

    private static bool Active(AccountTrial? trial, PaymentAttempt[] paid, DateTimeOffset now) =>
        (trial is not null && trial.StartedAt <= now && trial.EndsAt > now) ||
        paid.Any(x => x.AccessFrom <= now && x.AccessUntil > now);

    // Detecta que un mismo identificador se haya reutilizado para otro plan o tarjeta.
    private static void ExigirSeleccionIgual(PaymentAttempt row, CheckoutInput input)
    {
        if (row.PlanId != input.PlanId || row.CardId != input.CardId)
            throw new ErrorComercial("Resuelve el intento pendiente antes de cambiar el pase o la tarjeta.", 409);
    }

    private static PaymentInfo Show(PaymentAttempt row, DateTimeOffset now) =>
        new(row.Id, row.PlanId, row.PlanName, row.AmountMinor, new(row.CardId, row.CardBrand, row.CardLastFour, row.TestResult),
            row.State == "pending" && row.ExpiresAt <= now ? "expired" : row.State, row.CreatedAt, row.ExpiresAt,
            row.PaidAt, row.AccessFrom, row.AccessUntil);
}
