using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using KhypuPyme.Api.Hosting;

// Google confirma la identidad externa. KhypuPyme decide si ese correo puede entrar y cómo vincularlo con sus cuentas.
namespace KhypuPyme.Api.Accounts;

internal static class FlujoGoogle
{
    public const string VerifiedEmailClaim = "google_verified_email";

    // Solo se habilita el proveedor cuando el servidor tiene ambos datos de configuración de Google.
    public static bool EstaHabilitado(IConfiguration configuration) =>
        !string.IsNullOrWhiteSpace(configuration["Google:ClientId"]) &&
        !string.IsNullOrWhiteSpace(configuration["Google:ClientSecret"]);

    // Separa iniciar el ingreso, vincular una cuenta autenticada y procesar el retorno de Google.
    public static void MapearRutasGoogle(this RouteGroupBuilder group)
    {
        group.MapGet("/google/start", (string? returnTo, HttpContext http, IConfiguration configuration) =>
        {
            if (!EstaHabilitado(configuration)) return ErroresAcceso.Fail("Google aún requiere configuración.", 503);
            var properties = new AuthenticationProperties { RedirectUri = "/api/v1/auth/google/complete" };
            if (AutorizacionNativa.EsRutaAutorizacion(returnTo)) properties.Items["returnTo"] = returnTo;
            return Results.Challenge(properties, ["Google"]);
        });

        group.MapPost("/google/link", (HttpContext http, UserManager<IdentityUser<Guid>> users, IConfiguration configuration) =>
        {
            if (!EstaHabilitado(configuration)) return ErroresAcceso.Fail("Google aún requiere configuración.", 503);
            var properties = new AuthenticationProperties { RedirectUri = "/api/v1/auth/google/complete" };
            properties.Items["linkUser"] = users.GetUserId(http.User);
            return Results.Challenge(properties, ["Google"]);
        }).RequireAuthorization("BrowserSession").AddEndpointFilter<FiltroCsrf>();
        group.MapGet("/google/complete", CompletarAsync);
    }

    // Lee la identidad recibida al volver de Google. Comprueba el correo verificado antes de decidir si se puede iniciar o vincular una sesión.
    private static async Task<IResult> CompletarAsync(
        HttpContext context, UserManager<IdentityUser<Guid>> users, SignInManager<IdentityUser<Guid>> signIn,
        CodigosCorreo codes, OpcionesPiloto pilot, CancellationToken ct)
    {
        var external = await context.AuthenticateAsync(IdentityConstants.ExternalScheme);
        await context.SignOutAsync(IdentityConstants.ExternalScheme);
        var principal = external.Principal;
        var correo = principal?.FindFirstValue(ClaimTypes.Email);
        var key = principal?.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!external.Succeeded || correo is not { Length: > 0 and <= 256 } || string.IsNullOrEmpty(key) || !pilot.Permite(correo) ||
            !string.Equals(principal?.FindFirstValue(VerifiedEmailClaim), "true", StringComparison.OrdinalIgnoreCase))
            return Results.LocalRedirect("/?auth=google-failed");

        var externalLogin = new UserLoginInfo("Google", key, "Google");
        var normalized = users.NormalizeEmail(correo)!;
        await using var tx = await codes.BloquearAsync(normalized, ct);
        var linkedUser = await users.FindByLoginAsync("Google", key);

        if (external.Properties?.Items.TryGetValue("linkUser", out var expectedId) == true)
        {
            var currentUser = await users.GetUserAsync(context.User);
            if (currentUser is null || currentUser.Id.ToString() != expectedId || !currentUser.EmailConfirmed ||
                currentUser.NormalizedEmail != normalized || linkedUser is not null && linkedUser.Id != currentUser.Id)
                return Results.LocalRedirect("/?auth=google-failed");
            if (linkedUser is null && !(await users.AddLoginAsync(currentUser, externalLogin)).Succeeded)
                return Results.LocalRedirect("/?auth=google-failed");
            await tx.CommitAsync(ct);
            return Results.LocalRedirect("/?auth=google-linked");
        }

        if (linkedUser is null)
        {
            if (await users.FindByEmailAsync(correo) is not null)
                return Results.LocalRedirect("/?auth=link-required");

            linkedUser = new IdentityUser<Guid> { Id = Guid.NewGuid(), UserName = correo, Email = correo, EmailConfirmed = true };
            if (!(await users.CreateAsync(linkedUser)).Succeeded ||
                !(await users.AddLoginAsync(linkedUser, externalLogin)).Succeeded)
                return Results.LocalRedirect("/?auth=google-failed");
        }
        if (!linkedUser.EmailConfirmed || await users.IsLockedOutAsync(linkedUser))
            return Results.LocalRedirect("/?auth=google-failed");

        await tx.CommitAsync(ct);
        await signIn.SignInAsync(linkedUser, isPersistent: false, authenticationMethod: "Google");
        var returnTo = external.Properties?.Items.TryGetValue("returnTo", out var target) == true ? target : null;
        return Results.LocalRedirect(AutorizacionNativa.EsRutaAutorizacion(returnTo) ? returnTo! : "/");
    }
}
