using System.Net.Mail;
using System.Security.Cryptography.X509Certificates;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Npgsql;

// Aquí se validan los ajustes del perfil de piloto descrito por la aplicación.
// El perfil de trabajo habitual usa su propia configuración de ejecución.
namespace KhypuPyme.Api.Hosting;

internal sealed class OpcionesPiloto(IConfiguration config, IWebHostEnvironment environment)
{
    private readonly HashSet<string> emails = (config["Pilot:AllowedEmails"] ?? "")
        .Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).ToHashSet(StringComparer.OrdinalIgnoreCase);

    public bool Enabled { get; } = config.GetValue<bool>("Pilot:Enabled");
    public bool Native => environment.IsDevelopment() || Enabled;
    public bool PublicRegistration => Enabled && config.GetValue<bool>("Pilot:PublicRegistration");
    public Uri Origin { get; } = LeerOrigen(config["Pilot:Origin"] ?? config["RENDER_EXTERNAL_URL"], config.GetValue<bool>("Pilot:Enabled"));
    public Uri? AdditionalOrigin { get; } = config.GetValue<bool>("Pilot:Enabled") &&
        config["Pilot:AdditionalOrigin"] is { Length: > 0 } secondary
        ? LeerOrigen(secondary, enabled: true) : null;
    public bool Permite(string? email) => !Enabled ||
        !string.IsNullOrWhiteSpace(email) && (PublicRegistration || emails.Contains(email));

    public bool PermiteHost(string host) => string.Equals(host, Origin.Host, StringComparison.OrdinalIgnoreCase) ||
        string.Equals(host, AdditionalOrigin?.Host, StringComparison.OrdinalIgnoreCase);

    // Carga el certificado que protege las claves del perfil y valida los ajustes indispensables antes de aceptar solicitudes.
    public X509Certificate2 CargarCertificado()
    {
        var remitente = config["Mail:From"];
        if (string.IsNullOrWhiteSpace(config["Mail:Token"]) || !MailAddress.TryCreate(remitente, out var direccion))
            throw new InvalidOperationException("Configura la clave de envío y el remitente del piloto.");
        if (PublicRegistration)
        {
            if (direccion.Host.Equals("resend.dev", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("El registro abierto requiere un remitente de un dominio propio verificado.");
        }
        else if (emails.Count == 0 ||
            direccion.Host.Equals("resend.dev", StringComparison.OrdinalIgnoreCase) && emails.Count != 1)
        {
            throw new InvalidOperationException("Configura los correos invitados. El remitente de prueba admite solo el titular de Resend.");
        }
        var cadena = config.GetConnectionString("KhypuPyme");
        ExigirBaseDatos(cadena, application: true);
        if (config.GetValue<bool>("Pilot:UsePrivateDatabase"))
        {
            var conexion = new NpgsqlConnectionStringBuilder(cadena);
            if (conexion.Host != "127.0.0.1" || conexion.Port != 15432 || conexion.MaxPoolSize is < 1 or > 20 ||
                !File.Exists(conexion.RootCertificate))
                throw new InvalidOperationException("La base privada usa 127.0.0.1:15432, una CA de PostgreSQL y un máximo de 20 conexiones.");
        }
        var encoded = config["Pilot:CertificateBase64"];
        var contrasena = config["Pilot:CertificatePassword"];
        if (string.IsNullOrWhiteSpace(encoded) || string.IsNullOrWhiteSpace(contrasena))
            throw new InvalidOperationException("Falta el certificado privado y su contraseña en la configuración del piloto.");
        return X509CertificateLoader.LoadPkcs12(Convert.FromBase64String(encoded), contrasena, X509KeyStorageFlags.EphemeralKeySet);
    }

    // Comprueba la base del piloto y su conexión TLS. Distingue el rol de ejecución del usuario que aplica migraciones.
    public static void ExigirBaseDatos(string? value, bool application)
    {
        const string appRole = "khypupyme2_pilot_app";
        var connection = new NpgsqlConnectionStringBuilder(value);
        if (connection.SslMode != SslMode.VerifyFull || connection.Database != "khypupyme2_pilot" ||
            string.IsNullOrWhiteSpace(connection.Host) || connection.Host.Contains("-pooler", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("El piloto usa la conexión directa a khypupyme2_pilot con SSL Mode=VerifyFull.");
        if (string.IsNullOrWhiteSpace(connection.Username) || (connection.Username == appRole) != application)
            throw new InvalidOperationException(application
                ? "Render debe conectarse con khypupyme2_pilot_app."
                : "Para migrar el piloto usa la conexión del propietario de la base.");
    }

    // Valida el origen principal y la dirección adicional del piloto.
    private static Uri LeerOrigen(string? value, bool enabled)
    {
        if (!enabled) return new Uri("https://localhost");
        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) || uri.Scheme != "https" ||
            uri.UserInfo.Length != 0 || uri.PathAndQuery != "/" || uri.Fragment.Length != 0)
            throw new InvalidOperationException("Configura un origen HTTPS para el piloto.");
        return uri;
    }
}

internal sealed class InvitacionPiloto : IAuthorizationRequirement;

internal sealed class AutorizarInvitacionPiloto(OpcionesPiloto pilot, UserManager<IdentityUser<Guid>> users) : AuthorizationHandler<InvitacionPiloto>
{
    // El piloto exige un correo confirmado y aplica la política de ingreso configurada.
    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, InvitacionPiloto requirement)
    {
        if (!pilot.Enabled) { context.Succeed(requirement); return; }
        var id = context.User.FindFirstValue("sub") ?? context.User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (id is not null && await users.FindByIdAsync(id) is { EmailConfirmed: true } user && pilot.Permite(user.Email))
            context.Succeed(requirement);
    }
}
