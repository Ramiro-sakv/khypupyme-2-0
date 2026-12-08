using KhypuPyme.Api.Businesses;
using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using KhypuPyme.Api.Timber;
using Microsoft.EntityFrameworkCore;

// La baja de un negocio se guarda como tarea separada. Si la limpieza se interrumpe, el titular puede consultar el estado y reanudarla.
namespace KhypuPyme.Api.Security;

internal sealed class BajaNegocio(KhypuPymeDbContext db, AccesoNegocio access, AprobacionesSeguridad proofs, TimeProvider clock)
{
    public async Task<BusinessDeletionInfo[]> ConsultarPendientesAsync(Guid owner, CancellationToken ct)
    {
        await using var tx = await access.AbrirAsync(owner, null, ct);
        var jobs = await db.Set<BusinessDeletion>().Where(x => x.CompletedAt == null).OrderBy(x => x.RequestedAt).ToArrayAsync(ct);
        return jobs.Select(Show).ToArray();
    }

    public async Task<BusinessDeletionInfo?> ConsultarEstadoAsync(Guid owner, Guid id, CancellationToken ct)
    {
        await using var tx = await access.AbrirAsync(owner, id, ct);
        await access.BloquearNegocioAsync(id, ct);
        var job = await db.Set<BusinessDeletion>().FindAsync([id], ct);
        return job is null ? null : Show(job);
    }

    // Verifica la preparación de la baja y solicita el código del correo asociado a la aprobación.
    public async Task EnviarCodigoAsync(Guid owner, Guid id, IdentityConfirmation input, CancellationToken ct)
    {
        await using var tx = await access.AbrirAsync(owner, id, ct);
        var negocio = await PrepararAsync(owner, id, input.Name, ct);
        var aprobacion = await proofs.FindAsync(owner, input.Id, "delete-business", id, AprobacionesSeguridad.ValidarNombre(negocio.Name), ct);
        await proofs.EnviarCodigoBajaAsync(tx, aprobacion, ct);
    }

    // Canjea la confirmación y registra el trabajo pendiente antes de que se ejecute la limpieza.
    public async Task<BusinessDeletionInfo> ConfirmarAsync(Guid owner, Guid id, IdentityConfirmation input, CancellationToken ct)
    {
        await using var tx = await access.AbrirAsync(owner, id, ct);
        var negocio = await PrepararAsync(owner, id, input.Name, ct);
        var aprobacion = await proofs.FindAsync(owner, input.Id, "delete-business", id, AprobacionesSeguridad.ValidarNombre(negocio.Name), ct);
        await proofs.VerificarCodigoAsync(tx, aprobacion, "delete-mail", input.Code, ct);
        AprobacionesSeguridad.MarcarUtilizado(aprobacion);
        var job = new BusinessDeletion { OwnerId = owner, BusinessId = id, Name = negocio.Name, RequestedAt = clock.GetUtcNow(),
            SandboxId = await ConsultarPracticaAsync(id, ct) };
        db.Add(job);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Show(job);
    }

    // Limita la limpieza al negocio identificado y a su práctica vinculada. Después comprueba cuántos registros de negocio se retiraron.
    public async Task<BusinessDeletionInfo> ReanudarAsync(Guid owner, Guid id, CancellationToken ct)
    {
        await using var tx = await access.AbrirAsync(owner, id, ct);
        await access.BloquearNegocioAsync(id, ct);
        var job = await db.Set<BusinessDeletion>().FindAsync([id], ct)
            ?? throw new ErrorComercial("Primero confirma el borrado con el código.", 404);
        if (job.CompletedAt is not null) return Show(job);
        if (job.SandboxId is Guid sandbox) await access.BloquearNegocioAsync(sandbox, ct);
        await ExigirSinPendientesAsync(owner, id, ct);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT set_config('app.delete_business', {id.ToString()}, true)", ct);
        await access.SetAsync(owner, null, ct);
        var removed = await db.Businesses.Where(x => x.OwnerId == owner &&
            (x.Id == id && x.PracticeOriginId == null || x.Id == job.SandboxId && x.PracticeOriginId == id)).ExecuteDeleteAsync(ct);
        var expected = job.SandboxId is null ? 1 : 2;
        if (removed != expected || await db.Businesses.AnyAsync(x => x.Id == id || x.Id == job.SandboxId, ct))
            throw new ErrorComercial("La limpieza todavía está pendiente. Reintenta desde Mis negocios.", 409);
        job.CompletedAt = clock.GetUtcNow();
        job.Name = null;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Show(job);
    }

    // Una Caja abierta o una solicitud sin revisar pueden ocultar un saldo pendiente. Por eso bloquean la baja.
    public async Task ExigirSinPendientesAsync(Guid owner, Guid business, CancellationToken ct)
    {
        var sandbox = await ConsultarPracticaAsync(business, ct);
        if (sandbox is Guid id) await access.BloquearNegocioAsync(id, ct);
        await ComprobarAsync(business);
        if (sandbox is Guid practice)
        {
            await access.SetAsync(owner, practice, ct);
            await ComprobarAsync(practice);
            await access.SetAsync(owner, business, ct);
        }

        async Task ComprobarAsync(Guid scope)
        {
            if (await db.Set<CashSession>().AnyAsync(x => x.BusinessId == scope && x.ClosedAt == null, ct))
                throw new ErrorComercial("Cierra la caja abierta del negocio o de su práctica antes de continuar.", 409);
            if (await db.Set<CommerceReceipt>().AnyAsync(x => x.BusinessId == scope && x.AcknowledgedAt == null, ct))
                throw new ErrorComercial("Hay una operación por revisar. Consulta su resultado antes de continuar.", 409);
        }
    }

    // Comprueba el dueño, el nombre exacto y los movimientos pendientes antes de preparar una acción de borrado.
    private async Task<Business> PrepararAsync(Guid owner, Guid id, string? name, CancellationToken ct)
    {
        await access.BloquearNegocioAsync(id, ct);
        var negocio = await db.Businesses.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id && x.OwnerId == owner && x.PracticeOriginId == null, ct)
            ?? throw new ErrorComercial("No se encontró el negocio.", 404);
        if (await access.BajaEnCursoAsync(id, ct)) throw new ErrorComercial("El negocio ya tiene una limpieza pendiente.", 409);
        if (!string.Equals(name, negocio.Name, StringComparison.Ordinal)) throw new ErrorComercial("Escribe el nombre exacto del negocio.");
        await ExigirSinPendientesAsync(owner, id, ct);
        return negocio;
    }

    private Task<Guid?> ConsultarPracticaAsync(Guid id, CancellationToken ct) =>
        db.Set<TimberPractice>().Where(x => x.OriginId == id).Select(x => x.SandboxId).SingleOrDefaultAsync(ct);

    private static BusinessDeletionInfo Show(BusinessDeletion row) =>
        new(row.BusinessId, row.SandboxId, row.Name, row.CompletedAt is null ? "pending" : "completed", row.RequestedAt);
}
