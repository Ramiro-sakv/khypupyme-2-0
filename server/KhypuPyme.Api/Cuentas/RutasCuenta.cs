using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Antiforgery;

using Microsoft.AspNetCore.Identity;
using OpenIddict.Abstractions;
using KhypuPyme.Api.Hosting;
using KhypuPyme.Api.Businesses;

// Estas rutas enlazan el formulario de ingreso con ASP.NET Identity.
// El navegador envía los datos del formulario en JSON y la API responde con el estado de la operación.
namespace KhypuPyme.Api.Accounts;

internal static class RutasCuenta
{
    // Agrupa las direcciones bajo /api/v1/auth. Así cada formulario sabe a qué ruta enviar sus datos.
    public static void MapearRutasCuenta(this WebApplication app)
    {
        var group = app.MapGroup("/api/v1/auth").WithTags("Cuentas");
        group.MapGet("/csrf", (HttpContext context, IAntiforgery antiforgery) =>
        {
            return TypedResults.Ok(new CsrfToken(antiforgery.GetAndStoreTokens(context).RequestToken!));
        });
        group.MapGet("/session", ConsultarSesionAsync);
        group.MapGet("/native-session", async (HttpContext http, UserManager<IdentityUser<Guid>> users) =>
        {
            http.Response.Headers.CacheControl = "no-store";
            var user = await users.FindByIdAsync(AccesoNegocio.IdentificadorCuenta(http).ToString());
            return TypedResults.Ok(new SessionInfo(user?.Email, false, false, user?.Id));
        }).RequireAuthorization("Account");
        // Las rutas sensibles con cookie verifican un token adicional para proteger la sesión del navegador.
        // El límite por IP reduce ráfagas de intentos sobre estas rutas.
        var writes = group.MapGroup("").AddEndpointFilter<FiltroCsrf>().RequireRateLimiting("auth");
        var pedirCodigo = writes.MapPost("/register/code", EnviarRegistroAsync);
        if (app.Services.GetRequiredService<OpcionesPiloto>().PublicRegistration)
            pedirCodigo.RequireRateLimiting("registration-code");
        writes.MapPost("/register", RegistrarAsync);
        writes.MapPost("/login", IngresarAsync);
        writes.MapPost("/logout", async (SignInManager<IdentityUser<Guid>> signIn) =>
        {
            await signIn.SignOutAsync();
            return Results.NoContent();
        });
        writes.MapPost("/recover/code", EnviarRecuperacionAsync);
        writes.MapPost("/recover", RecuperarAsync);

        group.MapearRutasGoogle();
    }

    // Devuelve la cuenta que corresponde a la sesión actual. React usa esta respuesta para elegir entre el ingreso y Mis negocios.
    private static async Task<Microsoft.AspNetCore.Http.HttpResults.Ok<SessionInfo>> ConsultarSesionAsync(
        HttpContext context, UserManager<IdentityUser<Guid>> users, OpcionesPiloto pilot, IWebHostEnvironment environment)
    {
        context.Response.Headers.CacheControl = "no-store";
        var user = await users.GetUserAsync(context.User);
        if (!pilot.Permite(user?.Email)) user = null;
        var googleConfigured = FlujoGoogle.EstaHabilitado(context.RequestServices.GetRequiredService<IConfiguration>());
        var linked = user is not null && (await users.GetLoginsAsync(user)).Any(login => login.LoginProvider == "Google");
        return TypedResults.Ok(new SessionInfo(user?.Email, googleConfigured, linked, user?.Id,
            LocalMailbox: environment.IsDevelopment() && !pilot.Enabled));
    }

    private static bool CorreoValido(string? email) =>
        email is { Length: > 0 and <= 256 } && new EmailAddressAttribute().IsValid(email);

    private static bool CodigoValido(string? code) => code is { Length: 5 } && code.All(char.IsAsciiDigit);
    private static bool ContrasenaValida(string? password) => password is { Length: >= 12 and <= 128 };

    // Solicita un código de registro para acreditar el acceso al correo, antes de crear una cuenta.
    private static async Task<IResult> EnviarRegistroAsync(EmailInput input, UserManager<IdentityUser<Guid>> users,
        CodigosCorreo codes, OpcionesPiloto pilot, CancellationToken ct)
    {
        var correo = input.Email?.Trim();
        if (!CorreoValido(correo)) return ErroresAcceso.Fail("Escribe un correo válido.");
        if (!pilot.Permite(correo)) return ErroresAcceso.Fail("Este piloto requiere un correo invitado.", 403);
        var user = await users.FindByEmailAsync(correo!);
        return await codes.SendAsync(correo!, users.NormalizeEmail(correo)!, CodigosCorreo.Registration,
            user is null, ct);
    }

    // Valida correo, código y contraseña. La cuenta se crea como confirmada después de canjear correctamente el código.
    private static async Task<IResult> RegistrarAsync(CodePasswordInput input, UserManager<IdentityUser<Guid>> users,
        CodigosCorreo codes, OpcionesPiloto pilot, CancellationToken ct)
    {
        var correo = input.Email?.Trim();
        if (!CorreoValido(correo) || !CodigoValido(input.Code)) return ErroresAcceso.Fail("Escribe un correo y el código de cinco dígitos.");
        if (!ContrasenaValida(input.Password)) return ErroresAcceso.Fail("Usa entre 12 y 128 caracteres para la contraseña.");
        if (!pilot.Permite(correo)) return ErroresAcceso.Fail("Este piloto requiere un correo invitado.", 403);

        return await codes.CanjearAsync(users.NormalizeEmail(correo)!, CodigosCorreo.Registration, input.Code!,
            async () => await users.CreateAsync(new IdentityUser<Guid>
            {
                Id = Guid.NewGuid(), UserName = correo, Email = correo, EmailConfirmed = true,
            }, input.Password!), ct);
    }

    // ASP.NET Identity verifica la contraseña contra su hash y aplica el bloqueo por intentos fallidos.
    // Si coincide, emite la cookie con la que el navegador demuestra su sesión.
    private static async Task<IResult> IngresarAsync(PasswordInput input, UserManager<IdentityUser<Guid>> users,
        SignInManager<IdentityUser<Guid>> signIn, OpcionesPiloto pilot)
    {
        var correo = input.Email?.Trim();
        if (!CorreoValido(correo) || input.Password is not { Length: > 0 and <= 128 })
            return ErroresAcceso.Fail("Revisa tu correo y contraseña.", 401);
        if (!pilot.Permite(correo)) return ErroresAcceso.Fail("Este piloto requiere un correo invitado.", 403);

        var user = await users.FindByEmailAsync(correo!);
        if (user is null) return ErroresAcceso.Fail("Revisa tu correo y contraseña.", 401);
        var resultado = await signIn.PasswordSignInAsync(user, input.Password, false, lockoutOnFailure: true);
        return resultado.Succeeded ? Results.NoContent() : ErroresAcceso.Fail(
            resultado.IsLockedOut ? "La cuenta está bloqueada temporalmente. Intenta más tarde." : "Revisa tu correo y contraseña.",
            resultado.IsLockedOut ? 429 : 401);
    }

    // Solo el titular de una cuenta apta recibe un código. La respuesta pública evita confirmar si un correo existe.
    private static async Task<IResult> EnviarRecuperacionAsync(EmailInput input, UserManager<IdentityUser<Guid>> users,
        CodigosCorreo codes, OpcionesPiloto pilot, CancellationToken ct)
    {
        var correo = input.Email?.Trim();
        if (!CorreoValido(correo)) return ErroresAcceso.Fail("Escribe un correo válido.");
        if (!pilot.Permite(correo)) return Results.NoContent();
        var user = await users.FindByEmailAsync(correo!);
        return await codes.SendAsync(correo!, users.NormalizeEmail(correo)!, CodigosCorreo.Recovery,
            user is { EmailConfirmed: true, PasswordHash: not null } && !BloquearBaja(user), ct);
    }

    // El código de recuperación permite establecer una contraseña nueva sin conocer la anterior.
    // El flujo cierra el acceso con las credenciales de sesión anteriores.
    private static async Task<IResult> RecuperarAsync(CodePasswordInput input, UserManager<IdentityUser<Guid>> users,
        SignInManager<IdentityUser<Guid>> signIn, CodigosCorreo codes, IOpenIddictTokenManager tokens, OpcionesPiloto pilot, CancellationToken ct)
    {
        var correo = input.Email?.Trim();
        if (!CorreoValido(correo) || !CodigoValido(input.Code)) return ErroresAcceso.Fail("Escribe un correo y el código de cinco dígitos.");
        if (!ContrasenaValida(input.Password)) return ErroresAcceso.Fail("Usa entre 12 y 128 caracteres para la contraseña.");
        if (!pilot.Permite(correo)) return ErroresAcceso.Fail("El código venció o ya se usó. Solicita otro.");

        var user = await users.FindByEmailAsync(correo!);
        if (user is not { EmailConfirmed: true, PasswordHash: not null } || BloquearBaja(user))
            return ErroresAcceso.Fail("El código venció o ya se usó. Solicita otro.");

        var resultado = await codes.CanjearAsync(users.NormalizeEmail(correo)!, CodigosCorreo.Recovery, input.Code!, async () =>
        {
            var reset = await users.ResetPasswordAsync(user, await users.GeneratePasswordResetTokenAsync(user), input.Password!);
            if (!reset.Succeeded) return reset;
            var unlocked = await users.SetLockoutEndDateAsync(user, null);
            if (!unlocked.Succeeded) return unlocked;
            var existingTokens = new List<object>();
            await foreach (var token in tokens.FindBySubjectAsync(user.Id.ToString(), ct)) existingTokens.Add(token);
            foreach (var token in existingTokens)
            {
                if (!await tokens.TryRevokeAsync(token, ct))
                    return IdentityResult.Failed(new IdentityError { Code = "RevokeSessionFailed" });
            }
            return IdentityResult.Success;
        }, ct);
        if (resultado is Microsoft.AspNetCore.Http.HttpResults.NoContent) await signIn.SignOutAsync();
        return resultado;
    }

    private static bool BloquearBaja(IdentityUser<Guid> user) => user.LockoutEnd > DateTimeOffset.UtcNow.AddYears(50);
}

// Este filtro protege los envíos con cookie porque el navegador la adjunta automáticamente.
// El cliente instalado acredita su sesión mediante el mecanismo de acceso nativo.
internal sealed class FiltroCsrf(IAntiforgery antiforgery) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        if ((http.Request.Path.StartsWithSegments("/api/v1/businesses") || http.Request.Path.StartsWithSegments("/api/v1/security")) &&
            http.Request.Headers.Authorization.Count != 0 && http.User.Identity?.IsAuthenticated == true)
            return await next(context);

        // Este token acompaña la cookie y permite distinguir la solicitud de la app de otra página que intente aprovechar una sesión abierta.
        if (!await antiforgery.IsRequestValidAsync(http))
            return ErroresAcceso.Fail("La sesión del formulario caducó. Actualiza la página e inténtalo de nuevo.", 400);
        return await next(context);
    }
}

public sealed record CsrfToken(string Token);
public sealed record SessionInfo(string? Email, bool GoogleConfigured, bool GoogleLinked, Guid? AccountId, bool LocalMailbox = false);
public sealed record EmailInput(string? Email);
public sealed record PasswordInput(string? Email, string? Password);
public sealed record CodePasswordInput(string? Email, string? Code, string? Password);
