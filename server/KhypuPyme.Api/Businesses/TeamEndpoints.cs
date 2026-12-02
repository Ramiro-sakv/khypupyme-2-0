using KhypuPyme.Api.Accounts;
using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace KhypuPyme.Api.Businesses;

internal static class TeamEndpoints
{
    public static void Map(RouteGroupBuilder reads, RouteGroupBuilder writes)
    {
        reads.MapGet("/{id:guid}/team", MembersAsync).Produces<TeamMemberInfo[]>();
        reads.MapGet("/{id:guid}/team/activity", ActivityAsync).Produces<CommercePage<TeamActivityInfo>>();
        writes.MapPut("/{id:guid}/team", AssignAsync);
        writes.MapDelete("/{id:guid}/team/{member:guid}", RevokeAsync);
    }

    private static async Task<IResult> MembersAsync(Guid id, HttpContext http, BusinessAccess access,
        KhypuPymeDbContext db, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        var owner = BusinessAccess.AccountId(http);
        await using var tx = await access.OpenAsync(owner, id, ct);
        if (!await OwnsAsync(access, owner, id, ct)) return Results.NotFound();
        return Results.Ok(await db.Set<BusinessMember>().AsNoTracking().Where(x => x.BusinessId == id && x.RevokedAt == null)
            .OrderBy(x => x.Email).Select(x => new TeamMemberInfo(x.AccountId, x.Email, x.Role)).ToArrayAsync(ct));
    }

    private static async Task<IResult> ActivityAsync(Guid id, int? page, HttpContext http, BusinessAccess access,
        KhypuPymeDbContext db, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        var owner = BusinessAccess.AccountId(http);
        await using var tx = await access.OpenAsync(owner, id, ct);
        if (!await OwnsAsync(access, owner, id, ct)) return Results.NotFound();
        if (page is < 1 or > 10000) return AuthErrors.Fail("Selecciona una página válida.");
        var activity = from record in db.Set<TeamActivity>().AsNoTracking()
                       join member in db.Set<BusinessMember>().AsNoTracking() on new { record.BusinessId, record.AccountId }
                           equals new { member.BusinessId, member.AccountId }
                       where record.BusinessId == id
                       orderby record.At descending, record.OperationId descending, record.AccountId
                       select new TeamActivityInfo(record.OperationId, member.Email, record.Kind, record.EntityId, record.At);
        return Results.Ok(await CommerceReads.PageAsync(activity, page, ct));
    }

    private static async Task<IResult> AssignAsync(Guid id, TeamMemberInput input, HttpContext http, BusinessAccess access,
        KhypuPymeDbContext db, UserManager<IdentityUser<Guid>> users, TimeProvider clock, CancellationToken ct)
    {
        var owner = BusinessAccess.AccountId(http);
        await using var tx = await access.OpenAsync(owner, id, ct);
        await access.LockBusinessAsync(id, ct);
        if (!await OwnsAsync(access, owner, id, ct)) return Results.NotFound();
        var email = input.Email?.Trim();
        if (email is not { Length: > 3 and <= 256 } || input.Role is not (StaffPermissions.Cashier or StaffPermissions.Warehouse))
            return AuthErrors.Fail("Indica el correo y el puesto.");
        var account = await users.FindByEmailAsync(email);
        if (account is not { EmailConfirmed: true, Email: not null } || account.Id == owner)
            return AuthErrors.Fail("Usa el correo verificado de la cuenta del empleado.");
        var members = db.Set<BusinessMember>();
        var existing = await members.FindAsync([id, account.Id], ct);
        if (existing is null)
            members.Add(new BusinessMember { BusinessId = id, OwnerId = owner, AccountId = account.Id,
                Email = account.Email, Role = input.Role, AddedAt = clock.GetUtcNow() });
        else
        {
            existing.Role = input.Role;
            existing.RevokedAt = null;
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Results.NoContent();
    }

    private static async Task<IResult> RevokeAsync(Guid id, Guid member, HttpContext http, BusinessAccess access,
        KhypuPymeDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var owner = BusinessAccess.AccountId(http);
        await using var tx = await access.OpenAsync(owner, id, ct);
        await access.LockBusinessAsync(id, ct);
        if (!await OwnsAsync(access, owner, id, ct)) return Results.NotFound();
        var existing = await db.Set<BusinessMember>().FindAsync([id, member], ct);
        if (existing is null) return Results.NotFound();
        existing.RevokedAt ??= clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Results.NoContent();
    }

    private static Task<bool> OwnsAsync(BusinessAccess access, Guid owner, Guid id, CancellationToken ct) =>
        access.VisibleBusinesses().AnyAsync(x => x.Id == id && x.OwnerId == owner && x.PracticeOriginId == null, ct);
}
