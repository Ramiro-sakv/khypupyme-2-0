using System.Net.Mail;
using System.Text.Json;
using System.Net.Http.Headers;
using KhypuPyme.Api.Hosting;

// Este adaptador entrega el código del mismo flujo de cuentas en dos ambientes.
// En desarrollo lo deja en un archivo del buzón local. El perfil de piloto lo envía por HTTPS.
namespace KhypuPyme.Api.Accounts;

internal sealed class BuzonLocal(IWebHostEnvironment environment, IConfiguration configuration, OpcionesPiloto pilot,
    IHttpClientFactory clients)
{
    public bool IsEnabled => pilot.Enabled || environment.IsDevelopment();

    // El servicio que genera el código llama aquí. Así sus reglas de vencimiento e intentos son comunes a ambos ambientes.
    public async Task EntregarAsync(string email, string purpose, string code, CancellationToken ct)
    {
        if (!IsEnabled) throw new InvalidOperationException("El correo no está configurado.");
        if (pilot.Enabled)
        {
            var from = configuration["Mail:From"];
            if (MailAddress.TryCreate(from, out var address) && address.DisplayName.Length == 0)
                from = $"KhypuPyme <{address.Address}>";

            var message = CorreoVerificacion.Create(purpose, code);
            using var solicitud = new HttpRequestMessage(HttpMethod.Post, "https://api.resend.com/emails")
            {
                Content = JsonContent.Create(new
                {
                    from,
                    to = new[] { email },
                    subject = message.Subject,
                    text = message.Text,
                    html = message.Html
                })
            };
            solicitud.Headers.Authorization = new AuthenticationHeaderValue("Bearer", configuration["Mail:Token"]);
            try
            {
                using var respuesta = await clients.CreateClient("pilot-mail").SendAsync(solicitud, ct);
                if (!respuesta.IsSuccessStatusCode) throw new IOException("Falló la entrega del correo del piloto.");
            }
            catch (HttpRequestException) { throw new IOException("Falló la entrega del correo del piloto."); }
            catch (TaskCanceledException) when (!ct.IsCancellationRequested)
            { throw new IOException("El correo del piloto no respondió a tiempo."); }
            return;
        }

        var directory = configuration["Email:MailboxPath"] ?? Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "KhypuPyme2.0", "mailbox");
        Directory.CreateDirectory(directory);
        var file = Path.Combine(directory, Guid.NewGuid().ToString("N") + ".json");
        await File.WriteAllTextAsync(file, JsonSerializer.Serialize(new { email, purpose, code }), ct);
    }
}
