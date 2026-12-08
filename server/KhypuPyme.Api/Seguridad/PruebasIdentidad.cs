using System.Security.Cryptography;
using System.Text;
using KhypuPyme.Api.Accounts;
using KhypuPyme.Api.Businesses;
using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

// Una prueba de identidad autoriza una acción concreta durante un tiempo limitado.
// El servicio liga la autorización a su cuenta, negocio y solicitud, de modo que una aprobación no sirva para otra acción.
namespace KhypuPyme.Api.Security;

internal sealed class AprobacionesSeguridad(KhypuPymeDbContext db, AccesoNegocio access, BuzonLocal mailbox,
    SignInManager<IdentityUser<Guid>> signIn, IDataProtectionProvider protection, TimeProvider clock)
{
    private readonly IDataProtector protector = protection.CreateProtector("KhypuPyme.SecurityProofs.v1");

    public async Task<SecurityMethods> ConsultarMetodosAsync(Guid owner, CancellationToken ct)
    {
        var user = await UserAsync(owner, ct);
        return new(user.PasswordHash is not null, user is { EmailConfirmed: true, Email: not null } && mailbox.IsEnabled);
    }

    // Comprueba la identidad y conserva la acción autorizada. En ciertas operaciones se emite un código adicional al correo.
    public async Task<ProofResult> ApproveAsync(Guid owner, ProofInput input, CancellationToken ct)
    {
        if (input.Id == Guid.Empty || input.Purpose is not ("correction" or "delete-business" or "delete-account" or "revoke-sessions"))
            throw new ErrorComercial("La autorización no corresponde a una acción protegida.");
        await using var tx = await access.AbrirAsync(owner, input.BusinessId, ct);
        await BloquearAsync(owner, input.Id, ct);

        var (binding, motivo) = await BindingAsync(input, ct);
        var user = await UserAsync(owner, ct);
        var aprobacion = await db.Set<SecurityProof>().FindAsync([owner, input.Id], ct);
        if (aprobacion is not null) CheckBinding(aprobacion, input.Purpose, input.BusinessId, binding, motivo);
        if (aprobacion is { Stage: "used" or "delete-mail" })
            throw new ErrorComercial("Esta confirmación ya se utilizó. Inicia una nueva.", 409);
        var ahora = clock.GetUtcNow();
        if (aprobacion?.Stage == "approved" && aprobacion.ExpiresAt > ahora)
            return new("approved", aprobacion.ExpiresAt);

        if (aprobacion is null)
        {
            aprobacion = new SecurityProof { OwnerId = owner, Id = input.Id, BusinessId = input.BusinessId,
                Purpose = input.Purpose, Binding = binding, Reason = motivo };
            db.Add(aprobacion);
        }
        if (input.SendCode || input.Code is not null)
        {
            if (input.Password is not null || input.SendCode && input.Code is not null)
                throw new ErrorComercial("Completa la confirmación con un solo método.");
            if (input.SendCode)
            {
                var message = await IssueAsync(aprobacion, user, "identity-mail", ct);
                await ConfirmarYEnviarAsync(tx, message, ct);
                return new(aprobacion.Stage, aprobacion.ExpiresAt);
            }
            await VerificarCodigoAsync(tx, aprobacion, "identity-mail", input.Code, ct);
        }
        else if (user.PasswordHash is not null)
        {
            if (input.Password is not { Length: > 0 and <= 128 } || input.SendCode || input.Code is not null)
                throw new ErrorComercial("Confirma tu identidad con la contraseña de la cuenta.");
            var resultado = await signIn.CheckPasswordSignInAsync(user, input.Password, lockoutOnFailure: true);
            if (!resultado.Succeeded)
            {
                await tx.CommitAsync(ct); // Conserva el contador de intentos de Identity.
                throw new ErrorComercial(resultado.IsLockedOut ? "Espera antes de intentar de nuevo." : "La contraseña no coincide.",
                    resultado.IsLockedOut ? 429 : 400);
            }
        }
        else throw new ErrorComercial("Confirma tu identidad con el código enviado al correo.");
        aprobacion.Stage = "approved";
        aprobacion.ProtectedCode = null;
        aprobacion.ExpiresAt = clock.GetUtcNow().AddMinutes(2);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new(aprobacion.Stage, aprobacion.ExpiresAt);
    }

    // Prepara la huella y el motivo que se compararán al ejecutar el comando. Cambiar su contenido exige volver a confirmar.
    private async Task<(string Binding, string Reason)> BindingAsync(ProofInput input, CancellationToken ct)
    {
        if (input.Purpose == "correction")
        {
            if (input.BusinessId is not Guid id || input.Command is not { } command || command.OperationId != input.Id ||
                !await db.Businesses.AnyAsync(x => x.Id == id && x.PracticeOriginId == null, ct) ||
                await access.BajaEnCursoAsync(id, ct))
                throw new ErrorComercial("La operación no está disponible en este negocio.", 404);
            if (!AuditoriaCorreccion.Protected(command) && !await AuditoriaCorreccion.ConsultarDiferenciaCajaAsync(db, command, ct))
                throw new ErrorComercial("Esta operación no necesita autorización.");
            return (ProcesarOperacionComercial.Huella(command), Text(input.Reason, 240, "el motivo de la corrección", true));
        }
        if (input.Purpose == "delete-business")
        {
            var nombre = await db.Businesses.Where(x => x.Id == input.BusinessId && x.PracticeOriginId == null)
                .Select(x => x.Name).SingleOrDefaultAsync(ct)
                ?? throw new ErrorComercial("No se encontró el negocio.", 404);
            if (!string.Equals(input.Name, nombre, StringComparison.Ordinal)) throw new ErrorComercial("Escribe el nombre exacto del negocio.");
            return (ValidarNombre(nombre), "");
        }
        if (input.BusinessId is not null || input.Command is not null)
            throw new ErrorComercial("Esta acción corresponde a la cuenta.");
        return (input.Purpose, "");
    }

    public static string ValidarNombre(string name) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(name)));

    // Busca la aprobación del titular y comprueba que corresponda al propósito, al negocio y a la huella recibida.
    public async Task<SecurityProof> FindAsync(Guid owner, Guid id, string purpose, Guid? business, string binding, CancellationToken ct)
    {
        await BloquearAsync(owner, id, ct);
        var aprobacion = await db.Set<SecurityProof>().FindAsync([owner, id], ct)
            ?? throw new ErrorComercial("Confirma tu identidad para continuar.", 422);
        CheckBinding(aprobacion, purpose, business, binding);
        return aprobacion;
    }

    // Valida y marca el permiso como usado. El segundo envío no puede reutilizar la misma confirmación.
    public void Consume(SecurityProof proof)
    {
        ExigirAprobacion(proof);
        MarcarUtilizado(proof);
    }

    public void ExigirAprobacion(SecurityProof proof)
    {
        if (proof.Stage != "approved" || proof.ExpiresAt <= clock.GetUtcNow())
            throw new ErrorComercial("La confirmación de identidad venció o ya se utilizó.", 422);
    }

    public static void MarcarUtilizado(SecurityProof proof)
    {
        proof.Stage = "used";
        proof.ProtectedCode = null;
    }

    public async Task EnviarCodigoBajaAsync(IDbContextTransaction tx, SecurityProof proof, CancellationToken ct)
    {
        ExigirAprobacion(proof);
        var message = await IssueAsync(proof, await UserAsync(proof.OwnerId, ct), "delete-mail", ct);
        await ConfirmarYEnviarAsync(tx, message, ct);
    }

    // Comprueba el código de una etapa y actualiza su estado de uso o de intentos dentro de la transacción.
    public async Task VerificarCodigoAsync(IDbContextTransaction tx, SecurityProof proof, string stage, string? raw, CancellationToken ct)
    {
        if (proof.Stage != stage || proof.ExpiresAt <= clock.GetUtcNow() || proof.ProtectedCode is null)
            throw new ErrorComercial("El código venció o ya se utilizó. Solicita otro.");
        if (proof.Attempts >= 5) throw new ErrorComercial("Se agotaron los intentos. Solicita otro código.", 429);
        if (raw is not { Length: 5 } || !raw.All(char.IsAsciiDigit)) throw new ErrorComercial("Escribe el código de cinco dígitos.");
        string expected;
        try { expected = protector.Unprotect(proof.ProtectedCode); }
        catch (CryptographicException) { throw new ErrorComercial("Solicita un código nuevo."); }
        if (CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(raw), Encoding.ASCII.GetBytes(expected))) return;
        proof.Attempts++;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        throw new ErrorComercial(proof.Attempts >= 5 ? "Se agotaron los intentos." : "El código ingresado es incorrecto.",
            proof.Attempts >= 5 ? 429 : 400);
    }

    // Genera un código temporal y aplica límites de envío a la cuenta. Así se acotan reenvíos y pruebas de códigos.
    private async Task<Mail> IssueAsync(SecurityProof proof, IdentityUser<Guid> user, string stage, CancellationToken ct)
    {
        if (user is not { EmailConfirmed: true, Email: not null } || !mailbox.IsEnabled)
            throw new ErrorComercial("Comprueba que tu correo esté verificado y el buzón esté disponible.", 503);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock(hashtextextended({proof.OwnerId.ToString()}, 9))", ct);
        var limit = await db.Set<SecurityMailLimit>().FindAsync([proof.OwnerId], ct);
        if (limit is null) limit = db.Add(new SecurityMailLimit { OwnerId = proof.OwnerId }).Entity;
        var ahora = clock.GetUtcNow();
        var recent = limit.SentAt.Where(x => x > ahora.AddHours(-1)).ToArray();
        if (recent.Length >= 12)
            throw new ErrorComercial("Se alcanzó el límite de doce códigos de seguridad por hora.", 429);
        if (proof.Stage == stage && proof.ExpiresAt > ahora.AddMinutes(9))
            throw new ErrorComercial("Espera un minuto antes de reenviar el código de esta acción.", 429);
        var codigo = RandomNumberGenerator.GetInt32(100_000).ToString("D5");
        if (stage == "delete-mail")
            await db.Set<SecurityProof>().Where(x => x.OwnerId == proof.OwnerId && x.BusinessId == proof.BusinessId &&
                x.Id != proof.Id && x.Stage == stage).ExecuteUpdateAsync(update =>
                    update.SetProperty(x => x.Stage, "used").SetProperty(x => x.ProtectedCode, (string?)null), ct);
        limit.SentAt = [..recent, ahora];
        proof.Stage = stage;
        proof.ProtectedCode = protector.Protect(codigo);
        proof.Attempts = 0;
        proof.ExpiresAt = ahora.AddMinutes(10);
        return new(user.Email, stage == "delete-mail" ? "delete-business" : "security-identity", codigo);
    }

    // Guarda primero el reto y después entrega el mensaje. Cuando llega el código, ya existe un registro con el que compararlo.
    private async Task ConfirmarYEnviarAsync(IDbContextTransaction tx, Mail mail, CancellationToken ct)
    {
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        try { await mailbox.EntregarAsync(mail.Email, mail.Purpose, mail.Code, ct); }
        catch (IOException) { throw new ErrorComercial("No se pudo entregar el código. Solicita otro.", 503); }
    }

    private Task BloquearAsync(Guid owner, Guid id, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({owner.ToString() + ":" + id}, 10))", ct);

    private async Task<IdentityUser<Guid>> UserAsync(Guid owner, CancellationToken ct) =>
        await db.Set<IdentityUser<Guid>>().SingleOrDefaultAsync(x => x.Id == owner, ct)
        ?? throw new ErrorComercial("Ingresa de nuevo para continuar.", 401);

    private static void CheckBinding(SecurityProof proof, string purpose, Guid? business, string binding, string? reason = null)
    {
        if (proof.Purpose != purpose || proof.BusinessId != business || proof.Binding != binding ||
            (reason is not null && proof.Reason != reason))
            throw new ErrorComercial("La autorización pertenece a otra operación. Inicia una confirmación nueva.", 422);
    }

    private sealed record Mail(string Email, string Purpose, string Code);
}
