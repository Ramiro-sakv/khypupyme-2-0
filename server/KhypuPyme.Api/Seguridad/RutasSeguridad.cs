using KhypuPyme.Api.Accounts;
using KhypuPyme.Api.Businesses;
using KhypuPyme.Api.Commerce;
using Microsoft.AspNetCore.Identity;

// La pantalla de configuración usa estas rutas para acreditar la identidad, pedir códigos y gestionar bajas y cierres de sesión.
namespace KhypuPyme.Api.Security;

internal static class RutasSeguridad
{
    // Agrupa los controles sensibles bajo rutas de cuenta y negocio. La sesión indica quién está autorizado a pedirlos.
    public static void MapearRutasSeguridad(this WebApplication app)
    {
        var group = app.MapGroup("/api/v1/security").RequireAuthorization("Account").WithTags("Seguridad");
        group.AddEndpointFilter(async (context, next) =>
        {
            context.HttpContext.Response.Headers.CacheControl = "no-store";
            try { return await next(context); }
            catch (ErrorComercial errorOriginal) { return ErroresAcceso.Fail(errorOriginal.Message, errorOriginal.Status); }
        });
        group.MapGet("/methods", (HttpContext http, AprobacionesSeguridad proofs, CancellationToken ct) =>
            proofs.ConsultarMetodosAsync(AccesoNegocio.IdentificadorCuenta(http), ct)).Produces<SecurityMethods>();
        group.MapGet("/businesses", (HttpContext http, BajaNegocio removal, CancellationToken ct) =>
            removal.ConsultarPendientesAsync(AccesoNegocio.IdentificadorCuenta(http), ct)).Produces<BusinessDeletionInfo[]>();
        group.MapGet("/businesses/{id:guid}", async (Guid id, HttpContext http, BajaNegocio removal, CancellationToken ct) =>
            await removal.ConsultarEstadoAsync(AccesoNegocio.IdentificadorCuenta(http), id, ct) is { } estado ? Results.Ok(estado) : Results.NotFound())
            .Produces<BusinessDeletionInfo>();
        var writes = group.MapGroup("").AddEndpointFilter<FiltroCsrf>().RequireRateLimiting("auth");
        writes.MapPost("/proof", (ProofInput input, HttpContext http, AprobacionesSeguridad proofs, CancellationToken ct) =>
            proofs.ApproveAsync(AccesoNegocio.IdentificadorCuenta(http), input, ct)).Produces<ProofResult>();
        writes.MapPost("/businesses/{id:guid}/code", async (Guid id, IdentityConfirmation input, HttpContext http, BajaNegocio removal, CancellationToken ct) =>
        {
            await removal.EnviarCodigoAsync(AccesoNegocio.IdentificadorCuenta(http), id, input, ct);
            return Results.NoContent();
        });
        writes.MapPost("/businesses/{id:guid}/confirm", (Guid id, IdentityConfirmation input, HttpContext http, BajaNegocio removal, CancellationToken ct) =>
            removal.ConfirmarAsync(AccesoNegocio.IdentificadorCuenta(http), id, input, ct)).Produces<BusinessDeletionInfo>();
        writes.MapPost("/businesses/{id:guid}/resume", (Guid id, HttpContext http, BajaNegocio removal, CancellationToken ct) =>
            removal.ReanudarAsync(AccesoNegocio.IdentificadorCuenta(http), id, ct)).Produces<BusinessDeletionInfo>();
        writes.MapPost("/account/revoke", (IdentityConfirmation input, HttpContext http, AccionesCuenta actions,
            SignInManager<IdentityUser<Guid>> signIn, CancellationToken ct) => CerrarCuentaAsync(input, http, actions, signIn, false, ct));
        writes.MapPost("/account/request-deletion", (IdentityConfirmation input, HttpContext http, AccionesCuenta actions,
            SignInManager<IdentityUser<Guid>> signIn, CancellationToken ct) => CerrarCuentaAsync(input, http, actions, signIn, true, ct));
    }

    // Traduce la solicitud de la pantalla en revocación de sesiones o solicitud de baja, según la acción recibida.
    private static async Task<IResult> CerrarCuentaAsync(IdentityConfirmation input, HttpContext http, AccionesCuenta actions,
        SignInManager<IdentityUser<Guid>> signIn, bool closure, CancellationToken ct)
    {
        await actions.ApplyAsync(AccesoNegocio.IdentificadorCuenta(http), input.Id, closure, ct);
        await signIn.SignOutAsync();
        return Results.NoContent();
    }
}
