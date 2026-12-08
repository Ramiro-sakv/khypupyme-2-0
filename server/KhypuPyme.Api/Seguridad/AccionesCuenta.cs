using KhypuPyme.Api.Businesses;
using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using OpenIddict.Abstractions;

// Este servicio protege las acciones que cierran el acceso a toda la cuenta. Distingue revocar sesiones de solicitar la baja.
namespace KhypuPyme.Api.Security;

internal sealed class AccionesCuenta(KhypuPymeDbContext db, AccesoNegocio access, BajaNegocio removal, AprobacionesSeguridad proofs,
    UserManager<IdentityUser<Guid>> users, IOpenIddictTokenManager tokens, TimeProvider clock)
{
    // Exige una aprobación del titular. Para la baja, comprueba antes que los negocios y sus prácticas no tengan operaciones abiertas.
    public async Task ApplyAsync(Guid owner, Guid proofId, bool closure, CancellationToken ct)
    {
        await using var tx = await access.AbrirAsync(owner, null, ct);
        await access.BloquearSeleccionAsync(owner, ct);
        var user = await db.Set<IdentityUser<Guid>>().SingleAsync(x => x.Id == owner, ct);
        if (closure)
        {
            var businesses = await db.Businesses.Where(x => x.PracticeOriginId == null).Select(x => x.Id).OrderBy(x => x).ToArrayAsync(ct);
            foreach (var negocio in businesses)
            {
                await access.BloquearNegocioAsync(negocio, ct);
                if (await access.BajaEnCursoAsync(negocio, ct))
                    throw new ErrorComercial("Completa las limpiezas de negocio pendientes antes de solicitar la baja.", 409);
                await access.SetAsync(owner, negocio, ct);
                await removal.ExigirSinPendientesAsync(owner, negocio, ct);
            }
            await access.SetAsync(owner, null, ct);
        }
        var purpose = closure ? "delete-account" : "revoke-sessions";
        proofs.Consume(await proofs.FindAsync(owner, proofId, purpose, null, purpose, ct));
        if (closure)
        {
            db.Add(new AccountClosure { OwnerId = owner, RequestedAt = clock.GetUtcNow() });
            Ensure(await users.SetLockoutEndDateAsync(user, clock.GetUtcNow().AddYears(100)));
        }
        // Cambia la marca de seguridad de Identity para que las cookies anteriores dejen de representar una sesión válida.
        Ensure(await users.UpdateSecurityStampAsync(user));
        // Recopila los tokens nativos y luego los revoca. Así también se cierra el acceso de Android y Windows.
        var sessions = new List<object>();
        await foreach (var token in tokens.FindBySubjectAsync(owner.ToString(), ct)) sessions.Add(token);
        foreach (var token in sessions)
            if (!await tokens.TryRevokeAsync(token, ct))
                throw new ErrorComercial("No se pudo revocar una sesión. Vuelve a intentar.", 503);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    private static void Ensure(IdentityResult result)
    {
        if (!result.Succeeded) throw new ErrorComercial("No se pudo actualizar la cuenta. Vuelve a intentar.", 409);
    }
}
