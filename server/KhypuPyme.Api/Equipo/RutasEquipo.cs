using KhypuPyme.Api.Accounts;
using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace KhypuPyme.Api.Businesses;

internal static class RutasEquipo
{
    public static void Map(RouteGroupBuilder reads, RouteGroupBuilder writes)
    {
        reads.MapGet("/{id:guid}/team", ConsultarMiembrosAsync).Produces<TeamMemberInfo[]>();
        reads.MapGet("/{id:guid}/team/activity", ConsultarActividadAsync).Produces<CommercePage<TeamActivityInfo>>();
        writes.MapPut("/{id:guid}/team", AssignAsync);
        writes.MapDelete("/{id:guid}/team/{member:guid}", RevocarAsync);
    }

    private static async Task<IResult> ConsultarMiembrosAsync(Guid id, HttpContext http, AccesoNegocio access,
        KhypuPymeDbContext db, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        var owner = AccesoNegocio.IdentificadorCuenta(http);
        await using var tx = await access.AbrirAsync(owner, id, ct);
        if (!await TienePropiedadAsync(access, owner, id, ct)) return Results.NotFound();
        return Results.Ok(await db.Set<BusinessMember>().AsNoTracking().Where(x => x.BusinessId == id && x.RevokedAt == null)
            .OrderBy(x => x.Email).Select(x => new TeamMemberInfo(x.AccountId, x.Email, x.Role)).ToArrayAsync(ct));
    }

    private static async Task<IResult> ConsultarActividadAsync(Guid id, int? page, HttpContext http, AccesoNegocio access,
        KhypuPymeDbContext db, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        var owner = AccesoNegocio.IdentificadorCuenta(http);
        await using var tx = await access.AbrirAsync(owner, id, ct);
        if (!await TienePropiedadAsync(access, owner, id, ct)) return Results.NotFound();
        if (page is < 1 or > 10000) return ErroresAcceso.Fail("Selecciona una página válida.");
        var activity = from record in db.Set<TeamActivity>().AsNoTracking()
                       join member in db.Set<BusinessMember>().AsNoTracking() on new { record.BusinessId, record.AccountId }
                           equals new { member.BusinessId, member.AccountId }
                       where record.BusinessId == id
                       orderby record.At descending, record.OperationId descending, record.AccountId
                       select new TeamActivityInfo(record.OperationId, member.Email, record.Kind, record.EntityId, record.At);
        return Results.Ok(await ConsultaPaginada.PaginarAsync(activity, page, ct));
    }

    private static async Task<IResult> AssignAsync(Guid id, TeamMemberInput input, HttpContext http, AccesoNegocio access,
        KhypuPymeDbContext db, UserManager<IdentityUser<Guid>> users, TimeProvider clock, CancellationToken ct)
    {
        var owner = AccesoNegocio.IdentificadorCuenta(http);
        await using var tx = await access.AbrirAsync(owner, id, ct);
        await access.BloquearNegocioAsync(id, ct);
        if (!await TienePropiedadAsync(access, owner, id, ct)) return Results.NotFound();
        var correo = input.Email?.Trim();
        if (correo is not { Length: > 3 and <= 256 } || input.Role is not (PermisosEquipo.Cashier or PermisosEquipo.Warehouse))
            return ErroresAcceso.Fail("Indica el correo y el puesto.");
        var cuenta = await users.FindByEmailAsync(correo);
        if (cuenta is not { EmailConfirmed: true, Email: not null } || cuenta.Id == owner)
            return ErroresAcceso.Fail("Usa el correo verificado de la cuenta del empleado.");
        var members = db.Set<BusinessMember>();
        var existing = await members.FindAsync([id, cuenta.Id], ct);
        if (existing is null)
            members.Add(new BusinessMember { BusinessId = id, OwnerId = owner, AccountId = cuenta.Id,
                Email = cuenta.Email, Role = input.Role, AddedAt = clock.GetUtcNow() });
        else
        {
            existing.Role = input.Role;
            existing.RevokedAt = null;
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Results.NoContent();
    }

    private static async Task<IResult> RevocarAsync(Guid id, Guid member, HttpContext http, AccesoNegocio access,
        KhypuPymeDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var owner = AccesoNegocio.IdentificadorCuenta(http);
        await using var tx = await access.AbrirAsync(owner, id, ct);
        await access.BloquearNegocioAsync(id, ct);
        if (!await TienePropiedadAsync(access, owner, id, ct)) return Results.NotFound();
        var existing = await db.Set<BusinessMember>().FindAsync([id, member], ct);
        if (existing is null) return Results.NotFound();
        existing.RevokedAt ??= clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Results.NoContent();
    }

    private static Task<bool> TienePropiedadAsync(AccesoNegocio access, Guid owner, Guid id, CancellationToken ct) =>
        access.NegociosVisibles().AnyAsync(x => x.Id == id && x.OwnerId == owner && x.PracticeOriginId == null, ct);
}
