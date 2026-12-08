using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace KhypuPyme.Api.Businesses;

internal sealed class BusinessMember
{
    public Guid BusinessId { get; init; }
    public Guid OwnerId { get; init; }
    public Guid AccountId { get; init; }
    public required string Email { get; init; }
    public required string Role { get; set; }
    public DateTimeOffset AddedAt { get; init; }
    public DateTimeOffset? RevokedAt { get; set; }
}

internal sealed class TeamActivity
{
    public Guid BusinessId { get; init; }
    public Guid AccountId { get; init; }
    public Guid OperationId { get; init; }
    public required string Kind { get; init; }
    public Guid EntityId { get; init; }
    public DateTimeOffset At { get; init; }
}

public sealed record TeamMemberInfo(Guid AccountId, string Email, string Role);
public sealed record TeamActivityInfo(Guid OperationId, string Email, string Kind, Guid EntityId, DateTimeOffset At);
public sealed record TeamMemberInput(string? Email, string? Role);

internal static class ModeloEquipo
{
    public static void Configure(ModelBuilder model)
    {
        var member = model.Entity<BusinessMember>();
        member.ToTable("business_members", table => table.HasCheckConstraint("business_members_roles",
            """ "Role" IN ('cashier', 'warehouse') AND "OwnerId" <> "AccountId" """));
        member.HasKey(x => new { x.BusinessId, x.AccountId });
        member.HasIndex(x => new { x.AccountId, x.BusinessId });
        member.HasOne<Business>().WithMany().HasPrincipalKey(x => new { x.OwnerId, x.Id })
            .HasForeignKey(x => new { x.OwnerId, Id = x.BusinessId }).OnDelete(DeleteBehavior.Cascade);
        member.HasOne<IdentityUser<Guid>>().WithMany().HasForeignKey(x => x.AccountId).OnDelete(DeleteBehavior.Cascade);
        var activity = model.Entity<TeamActivity>();
        activity.ToTable("team_activity");
        activity.HasKey(x => new { x.BusinessId, x.AccountId, x.OperationId });
        activity.HasIndex(x => new { x.BusinessId, x.At, x.OperationId });
        activity.HasOne<BusinessMember>().WithMany().HasForeignKey(x => new { x.BusinessId, x.AccountId }).OnDelete(DeleteBehavior.Cascade);
    }
}

internal static class PermisosEquipo
{
    public const string Cashier = "cashier";
    public const string Warehouse = "warehouse";
    public const int CashierDiscountLimit = 10;

    public static Task<string?> ConsultarPuestoAsync(KhypuPymeDbContext db, Business business, Guid account, CancellationToken ct) =>
        business.OwnerId == account ? Task.FromResult<string?>(null) :
            db.Set<BusinessMember>().Where(x => x.BusinessId == business.Id && x.AccountId == account && x.RevokedAt == null)
                .Select(x => (string?)x.Role).SingleOrDefaultAsync(ct);

    public static void ExigirOperacion(string? role, CommerceCommand command)
    {
        var allowed = role switch
        {
            Cashier => command.Kind is "collect" or "open-cash" or "close-cash" ||
                command.Kind == "customer" && command.EntityId is null ||
                command.Kind == "sale" && command.WorkLink is null && command.SourceId is null &&
                command.Lines?.Any(x => x?.TimberRateManual == true) != true,
            Warehouse => command.Kind == "purchase" && command.Method is "qr" or "transfer",
            _ => false,
        };
        if (!allowed) throw new ErrorComercial("Tu puesto requiere que el dueño realice esta operación.", 403);
    }

    public static bool PermiteLectura(string? role, string endpoint) => endpoint switch
    {
        "/products" or "/products/{id:guid}" or "/products/batch" or "/products/code" or "/warehouse" or
        "/availability" or "/variants" or "/lots/{id:guid}" or "/serials" or "/timber-stock/{id:guid}" or
        "/history" or "/documents/{id:guid}" or "/commands/{id:guid}" or "/unconfirmed" =>
            role is Cashier or Warehouse,
        "/customers" or "/customers/{id:guid}" or "/cash" or "/debts" or "/containers" => role == Cashier,
        _ => false,
    };
}
