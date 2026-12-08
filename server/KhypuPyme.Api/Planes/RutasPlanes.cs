using System.Text.Json;
using KhypuPyme.Api.Accounts;
using KhypuPyme.Api.Businesses;
using KhypuPyme.Api.Commerce;

// Estas rutas exponen las licencias de demostración que habilitan las operaciones comerciales de un negocio.
namespace KhypuPyme.Api.Billing;

internal static class RutasPlanes
{
    // Separa consultar el estado, empezar la prueba y manejar los intentos de pago de demostración.
    public static void MapearRutasPlanes(this WebApplication app)
    {
        var group = app.MapGroup("/api/v1/businesses/{businessId:guid}/plan").RequireAuthorization("Account").WithTags("Planes");
        group.AddEndpointFilter(async (invocation, next) =>
        {
            invocation.HttpContext.Response.Headers.CacheControl = "no-store";
            try { return await next(invocation); }
            catch (ErrorComercial errorOriginal) { return ErroresAcceso.Fail(errorOriginal.Message, errorOriginal.Status); }
        });
        group.MapGet("", (Guid businessId, HttpContext http, BillingService service, CancellationToken ct) =>
            service.LeerAsync(AccesoNegocio.IdentificadorCuenta(http), businessId, ct)).Produces<PlanStatus>();
        var writes = group.MapGroup("").AddEndpointFilter<FiltroCsrf>();
        writes.MapPost("/trial", async (Guid businessId, HttpContext http, BillingService service, CancellationToken ct) =>
        {
            await service.ActivarPruebaAsync(AccesoNegocio.IdentificadorCuenta(http), businessId, ct);
            return Results.NoContent();
        });
        writes.MapPost("/attempts", async (Guid businessId, HttpContext http, BillingService service, CancellationToken ct) =>
            Results.Ok(await service.IniciarAsync(AccesoNegocio.IdentificadorCuenta(http), businessId,
                await ReadInputAsync<CheckoutInput>(http.Request, ct), ct)))
            .Accepts<CheckoutInput>("application/json").Produces<PaymentInfo>();
        writes.MapPost("/attempts/{id:guid}", async (Guid businessId, Guid id, HttpContext http, BillingService service, CancellationToken ct) =>
            Results.Ok(await service.CambiarAsync(AccesoNegocio.IdentificadorCuenta(http), businessId, id,
                await ReadInputAsync<CheckoutAction>(http.Request, ct), ct)))
            .Accepts<CheckoutAction>("application/json").Produces<PaymentInfo>();
    }

    // Convierte el JSON de la petición al contrato esperado y devuelve un error controlado si ese JSON es inválido.
    private static async Task<T> ReadInputAsync<T>(HttpRequest request, CancellationToken ct) where T : class
    {
        const string message = "El pago de demostración solo admite los datos de la selección y del intento.";
        if (!request.HasJsonContentType()) throw new ErrorComercial(message);
        try { return await request.ReadFromJsonAsync<T>(ct) ?? throw new ErrorComercial(message); }
        catch (JsonException) { throw new ErrorComercial(message); }
    }
}
