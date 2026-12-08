using System.Data;
using KhypuPyme.Api.Accounts;
using KhypuPyme.Api.Businesses;
using KhypuPyme.Api.Billing;
using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.EntityFrameworkCore;

// El tutorial de madera opera en un negocio de práctica ligado al negocio habitual.
// La separación permite hacer compras y ventas ficticias con los mismos formularios.
namespace KhypuPyme.Api.Timber;

internal sealed class TimberPractice
{
    public Guid OwnerId { get; init; }
    public Guid OriginId { get; init; }
    public Guid? SandboxId { get; set; }
    public int Step { get; set; }
    public int Revision { get; set; }
    public required string State { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

public sealed record PracticeInfo(Guid? SandboxId, int Step, int Revision, string State, string? TimberUnits);
public sealed record PracticeStatus(PracticeInfo? Session);
public sealed record PracticeInput(string Action, int? Revision);
internal sealed class ComercioPractica;

internal static class PasosPractica
{
    public const int Reports = 5;
    public const int Done = 7;

    // La práctica solo avanza con la operación esperada. El avance se guarda con ese movimiento para evitar estados incongruentes.
    public static void Avanzar(TimberPractice practice, TransaccionComercial work)
    {
        var command = work.Command;
        var siguiente = practice.Step switch
        {
            0 => command.Kind == "open-cash",
            1 => command.Kind == "product" && command.TimberProduct is not null && command.EntityId is null,
            2 => command.Kind == "purchase" && command.Lines?.Any(x => x.Timber is not null) == true,
            3 => command.Kind == "sale" && command.Lines?.Any(x => x.Timber is not null) == true,
            4 => command.Kind == "return" && work.Db.Set<Entry>().Local.Single(x => x.Id == command.OperationId)
                .Lines.Any(x => x.LengthMicros is not null),
            6 => command.Kind == "close-cash",
            _ => false,
        };
        if (siguiente) practice.Step++;
        practice.Revision++;
        practice.UpdatedAt = work.Now;
    }
}

internal sealed class GestionarPracticaMaderas(KhypuPymeDbContext db, AccesoNegocio access, AccesoLicencia license, TimeProvider clock)
{
    public async Task<PracticeStatus> LeerAsync(Guid owner, Guid origin, CancellationToken ct)
    {
        await using var tx = await access.AbrirAsync(owner, origin, ct, IsolationLevel.RepeatableRead);
        await ConsultarOrigenAsync(origin, ct);
        var practice = await db.Set<TimberPractice>().AsNoTracking().SingleOrDefaultAsync(x => x.OriginId == origin, ct);
        return await ConsultarEstadoAsync(owner, practice, ct);
    }

    // Inicia, pausa, reanuda o limpia la práctica según su estado. El negocio habitual y el espacio de práctica conservan identificadores separados.
    public async Task<PracticeStatus> CambiarAsync(Guid owner, Guid origin, PracticeInput request, CancellationToken ct)
    {
        var ahora = clock.GetUtcNow();
        await using var tx = await access.AbrirAsync(owner, origin, ct);
        await access.BloquearNegocioAsync(origin, ct);
        var origen = await ConsultarOrigenAsync(origin, ct);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({origin.ToString()}, 5))", ct);
        var actual = await db.Set<TimberPractice>().FindAsync([owner, origin], ct);
        if (request.Action is "start" or "resume" or "reports-seen")
            await license.ExigirAsync(owner, origin, ahora, ct);

        if (request.Action == "start")
        {
            if (actual?.SandboxId is not null) return await ConsultarEstadoAsync(owner, actual, ct);
            var unidades = await db.BusinessSettings.Where(x => x.BusinessId == origin).Select(x => x.TimberUnits).SingleAsync(ct);
            var sandbox = Guid.NewGuid();
            actual ??= db.Add(new TimberPractice { OwnerId = owner, OriginId = origin, State = "active" }).Entity;
            actual.SandboxId = sandbox;
            actual.State = "active";
            actual.Step = 0;
            actual.Revision++;
            actual.UpdatedAt = ahora;
            await db.SaveChangesAsync(ct);
            await access.SetAsync(owner, sandbox, ct);
            db.Add(new Business
            {
                Id = sandbox, OwnerId = owner, PracticeOriginId = origin,
                Name = origen.Name[..Math.Min(88, origen.Name.Length)] + " · práctica",
                Industry = "timber", CreationDigest = "practice",
            });
            db.Add(new BusinessSettings { BusinessId = sandbox, OwnerId = owner, City = "", Phone = "", TimberUnits = unidades });
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return ToStatus(actual, unidades);
        }

        if (actual?.SandboxId is not Guid active)
            throw new ErrorComercial("La práctica ya terminó o no existe.", 409);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({active.ToString()}, 3))", ct);
        await db.Entry(actual).ReloadAsync(ct);
        if (actual.Revision != request.Revision) throw new ErrorComercial("Cambió el avance. Actualiza la práctica.", 409);
        switch (request.Action)
        {
            case "pause" when actual.State == "active":
                actual.State = "paused";
                break;
            case "resume" when actual.State == "paused":
                actual.State = "active";
                break;
            case "reports-seen" when actual.State == "active" && actual.Step == PasosPractica.Reports:
                actual.Step++;
                break;
            case "finish" when actual.Step == PasosPractica.Done:
            case "abandon":
                actual.State = request.Action == "finish" ? "completed" : "abandoned";
                actual.SandboxId = null;
                break;
            default:
                throw new ErrorComercial("La acción no corresponde al estado de la práctica.", 409);
        }
        actual.Revision++;
        actual.UpdatedAt = ahora;
        await db.SaveChangesAsync(ct);
        if (actual.SandboxId is null)
        {
            await access.SetAsync(owner, active, ct);
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT set_config('app.practice_origin', {origin.ToString()}, true)", ct);
            var deleted = await db.Businesses.Where(x => x.Id == active && x.OwnerId == owner && x.PracticeOriginId == origin).ExecuteDeleteAsync(ct);
            if (deleted != 1) throw new ErrorComercial("La limpieza de la práctica sigue pendiente.", 409);
        }

        var estado = await ConsultarEstadoAsync(owner, actual, ct);
        await tx.CommitAsync(ct);
        return estado;
    }

    private async Task<Business> ConsultarOrigenAsync(Guid origin, CancellationToken ct) =>
        await access.NegociosVisibles().AsNoTracking().SingleOrDefaultAsync(x => x.Id == origin && x.PracticeOriginId == null && x.Industry == "timber", ct)
        ?? throw new ErrorComercial("No se encontró un negocio de madera autorizado.", 404);

    private async Task<PracticeStatus> ConsultarEstadoAsync(Guid owner, TimberPractice? practice, CancellationToken ct)
    {
        if (practice?.SandboxId is not Guid sandbox) return ToStatus(practice, null);
        await access.SetAsync(owner, sandbox, ct);
        var unidades = await db.BusinessSettings.Where(x => x.BusinessId == sandbox).Select(x => x.TimberUnits).SingleAsync(ct);
        return ToStatus(practice, unidades);
    }

    private static PracticeStatus ToStatus(TimberPractice? practice, string? units) => new(practice is null ? null :
        new PracticeInfo(practice.SandboxId, practice.Step, practice.Revision, practice.State, units));
}

internal static class RutasPracticaMaderas
{
    public static void MapearPracticaMaderas(this WebApplication app)
    {
        var group = app.MapGroup("/api/v1/businesses/{businessId:guid}/practice").WithTags("Práctica").RequireAuthorization("Account");
        group.MapGet("", async (Guid businessId, HttpContext http, GestionarPracticaMaderas service, CancellationToken ct) =>
        {
            try { return Results.Ok(await service.LeerAsync(AccesoNegocio.IdentificadorCuenta(http), businessId, ct)); }
            catch (ErrorComercial errorOriginal) { return ErroresAcceso.Fail(errorOriginal.Message, errorOriginal.Status); }
        }).Produces<PracticeStatus>();
        group.MapPost("", async (Guid businessId, PracticeInput input, HttpContext http, GestionarPracticaMaderas service, CancellationToken ct) =>
        {
            try { return Results.Ok(await service.CambiarAsync(AccesoNegocio.IdentificadorCuenta(http), businessId, input, ct)); }
            catch (ErrorComercial errorOriginal) { return ErroresAcceso.Fail(errorOriginal.Message, errorOriginal.Status); }
        }).AddEndpointFilter<FiltroCsrf>().Produces<PracticeStatus>();
    }
}
