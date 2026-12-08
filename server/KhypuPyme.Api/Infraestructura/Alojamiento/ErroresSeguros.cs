using System.Text.Json;
using Microsoft.AspNetCore.Diagnostics;
using Npgsql;

// Este manejador transforma errores inesperados en una respuesta que el usuario puede reportar.
namespace KhypuPyme.Api.Hosting;

internal sealed class ErroresSeguros(ILogger<ErroresSeguros> logger) : IExceptionHandler
{
    // Entrega una referencia para buscar el incidente en los registros del servidor sin mostrar detalles internos en la pantalla.
    public async ValueTask<bool> TryHandleAsync(HttpContext http, Exception error, CancellationToken ct)
    {
        var bad = error is BadHttpRequestException or JsonException;
        var baseNoDisponible = error is NpgsqlException { IsTransient: true };
        var id = http.TraceIdentifier;
        var estado = bad ? 400 : baseNoDisponible ? 503 : 500;
        var detalle = estado switch
        {
            400 => "La solicitud no tiene el formato esperado.",
            503 => "La base de datos no está disponible. Cuando vuelva la conexión, consulta el estado de la operación.",
            _ => "No se pudo completar la solicitud. Referencia " + id + "."
        };
        logger.LogWarning("Solicitud {Reference} no completada ({ErrorType}).", id, error.GetType().Name);
        await Results.Problem(statusCode: estado, detail: detalle,
            extensions: new Dictionary<string, object?> { ["reference"] = id }).ExecuteAsync(http);
        return true;
    }
}
