using System.Security.Cryptography;
using System.Text.Json;
using KhypuPyme.Api.Accounts;
using KhypuPyme.Api.Billing;
using KhypuPyme.Api.Persistence;
using Microsoft.EntityFrameworkCore;

// La pantalla Mis negocios usa estas rutas para listar, crear y recordar el último negocio de la cuenta.
namespace KhypuPyme.Api.Businesses;

internal static class RutasNegocios
{
    public static void MapearRutasNegocios(this WebApplication app)
    {
        var group = app.MapGroup("/api/v1/businesses").WithTags("Negocios").RequireAuthorization("Account");
        group.MapGet("/industries", () => TypedResults.Ok(CatalogoRubros.All));
        group.MapGet("", ObtenerPaginaAsync).Produces<BusinessPage>();
        group.MapGet("/last", ObtenerUltimoAsync).Produces<SelectedBusiness>();
        group.MapGet("/{id:guid}", ObtenerPerfilAsync).Produces<BusinessProfile>();
        var writes = group.MapGroup("").AddEndpointFilter<FiltroCsrf>();
        writes.MapPost("", CreateAsync).Produces<BusinessProfile>();
        writes.MapPut("/{id:guid}/selection", SeleccionarAsync);
        writes.MapPut("/{id:guid}/settings", ActualizarAjustesAsync);
        RutasEquipo.Map(group, writes);
    }

    // Aplica la búsqueda y la paginación al listado que puede ver la cuenta. La interfaz recibe solo la página solicitada.
    private static async Task<IResult> ObtenerPaginaAsync(string? search, int? page, HttpContext http,
        AccesoNegocio access, KhypuPymeDbContext db, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        var number = page ?? 1;
        if (number < 1 || number > 1000 || search?.Length > 80)
            return ErroresAcceso.Fail("Selecciona una página válida y busca hasta 80 caracteres.");

        var cuenta = AccesoNegocio.IdentificadorCuenta(http);
        await using var transaction = await access.AbrirAsync(cuenta, null, ct, allowStaff: true);
        var consulta = access.NegociosVisibles().AsNoTracking().Where(item => item.PracticeOriginId == null);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var escaped = search.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
            consulta = consulta.Where(item => EF.Functions.ILike(item.Name, "%" + escaped + "%", "\\"));
        }

        const int pageSize = 20;
        var items = await consulta.OrderBy(item => item.Name).ThenBy(item => item.Id)
            .Skip((number - 1) * pageSize).Take(pageSize + 1)
            .Select(item => new BusinessCard(item.Id, item.Name, item.Industry, db.Set<BusinessMember>()
                .Where(x => x.BusinessId == item.Id && x.AccountId == cuenta && x.RevokedAt == null)
                .Select(x => x.Role).FirstOrDefault())).ToArrayAsync(ct);
        return Results.Ok(new BusinessPage(items.Take(pageSize).ToArray(), items.Length > pageSize));
    }

    // Recupera el último negocio elegido por esta cuenta. Esa preferencia permite volver al lugar de trabajo.
    private static async Task<IResult> ObtenerUltimoAsync(HttpContext http, AccesoNegocio access, KhypuPymeDbContext db, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        var owner = AccesoNegocio.IdentificadorCuenta(http);
        await using var transaction = await access.AbrirAsync(owner, null, ct, allowStaff: true);
        var negocio = await (from selection in db.AccountSelections
                              join item in access.NegociosVisibles() on selection.BusinessId equals item.Id
                              where selection.OwnerId == owner && item.PracticeOriginId == null
                              select new BusinessCard(item.Id, item.Name, item.Industry)).FirstOrDefaultAsync(ct);
        return Results.Ok(new SelectedBusiness(negocio));
    }

    // Devuelve el perfil y sus ajustes para que la pantalla se adapte al rubro seleccionado.
    private static async Task<IResult> ObtenerPerfilAsync(Guid id, HttpContext http, AccesoNegocio access, AccesoLicencia license,
        TimeProvider clock, KhypuPymeDbContext db, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        var cuenta = AccesoNegocio.IdentificadorCuenta(http);
        await using var transaction = await access.AbrirAsync(cuenta, id, ct, allowStaff: true);
        var negocio = await access.NegociosVisibles().SingleOrDefaultAsync(x => x.Id == id && x.PracticeOriginId == null, ct);
        if (negocio is null) return Results.NotFound();
        var ajustes = await db.BusinessSettings.SingleAsync(x => x.BusinessId == id, ct);
        var puesto = await PermisosEquipo.ConsultarPuestoAsync(db, negocio, cuenta, ct);
        return Results.Ok(Profile(negocio, ajustes) with
        {
            Role = puesto,
            Policy = puesto == PermisosEquipo.Cashier
                ? ajustes.Policy() with { MaxDiscountPercent = Math.Min(ajustes.MaxDiscountPercent, PermisosEquipo.CashierDiscountLimit) }
                : ajustes.Policy(),
            CanOperate = puesto is null ? null : await license.ConsultarVigenciaAsync(negocio.OwnerId, id, clock.GetUtcNow(), ct),
        });
    }

    // Usa el ID de la solicitud y la huella de su contenido para recuperar un alta repetida. Así reintentar no crea otro negocio.
    private static async Task<IResult> CreateAsync(NewBusiness input, HttpContext http, AccesoNegocio access,
        KhypuPymeDbContext db, CancellationToken ct)
    {
        var nombre = input.Name?.Trim();
        var industry = input.Industry;
        var city = input.City?.Trim() ?? "";
        var phone = input.Phone?.Trim() ?? "";
        var unidades = input.TimberUnits;
        if (nombre is not { Length: > 0 and <= 100 } || nombre.Any(char.IsControl) ||
            industry is null || !CatalogoRubros.All.Any(item => item.Id == industry) || input.Id == Guid.Empty)
            return ErroresAcceso.Fail("Indica un nombre y un rubro válidos.");
        if (!AjustesValidos(industry, city, phone, unidades))
            return ErroresAcceso.Fail("Revisa la ciudad, el teléfono y las unidades del rubro.");

        var owner = AccesoNegocio.IdentificadorCuenta(http);
        // El mismo UUID y contenido recuperan el alta original aunque la ficha haya cambiado.
        var normalized = new NewBusiness(input.Id, nombre, industry, city, phone, unidades);
        var digest = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(normalized)));
        await using var transaction = await access.AbrirAsync(owner, input.Id, ct);
        await access.BloquearSeleccionAsync(owner, ct);
        if (await access.ConsultarCierreAsync(owner, ct)) return ErroresAcceso.Fail("La cuenta tiene una solicitud de eliminación.", 403);
        if (await access.BajaEnCursoAsync(input.Id, ct)) return ErroresAcceso.Fail("Ese identificador corresponde a un negocio retirado.", 409);
        var existing = await db.Businesses.SingleOrDefaultAsync(x => x.Id == input.Id, ct);
        if (existing is not null)
        {
            if (existing.CreationDigest != digest) return ErroresAcceso.Fail("Ese identificador ya corresponde a otra solicitud.", 409);
            var saved = await db.BusinessSettings.SingleAsync(x => x.BusinessId == input.Id, ct);
            return Results.Ok(Profile(existing, saved));
        }

        var negocio = new Business { Id = input.Id, OwnerId = owner, Name = nombre, Industry = industry, CreationDigest = digest };
        var ajustes = new BusinessSettings { BusinessId = input.Id, OwnerId = owner, City = city, Phone = phone, TimberUnits = unidades };
        db.Businesses.Add(negocio);
        db.BusinessSettings.Add(ajustes);
        if (!await db.Set<AccountTrial>().AnyAsync(x => x.OwnerId == owner, ct))
            db.Add(new AccountTrial { OwnerId = owner, FirstBusinessId = input.Id });
        await EstablecerSeleccionAsync(db, owner, input.Id, ct);
        try
        {
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        }
        catch (DbUpdateException errorOriginal) when (errorOriginal.InnerException is Npgsql.PostgresException { SqlState: Npgsql.PostgresErrorCodes.UniqueViolation })
        {
            return ErroresAcceso.Fail("Ese identificador ya corresponde a otra solicitud.", 409);
        }
        return Results.Ok(Profile(negocio, ajustes));
    }

    // Recuerda el negocio elegido después de comprobar que pertenece a la sesión.
    private static async Task<IResult> SeleccionarAsync(Guid id, HttpContext http, AccesoNegocio access,
        KhypuPymeDbContext db, CancellationToken ct)
    {
        var owner = AccesoNegocio.IdentificadorCuenta(http);
        await using var transaction = await access.AbrirAsync(owner, id, ct, allowStaff: true);
        await access.BloquearSeleccionAsync(owner, ct);
        await access.BloquearNegocioAsync(id, ct);
        if (!await access.NegociosVisibles().AnyAsync(x => x.Id == id && x.PracticeOriginId == null, ct)) return Results.NotFound();
        await EstablecerSeleccionAsync(db, owner, id, ct);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    // Actualiza los campos de presentación del negocio. Las reglas comerciales se guardan mediante BusinessPolicy.
    private static async Task<IResult> ActualizarAjustesAsync(Guid id, SettingsInput input, HttpContext http,
        AccesoNegocio access, KhypuPymeDbContext db, CancellationToken ct)
    {
        if (input.BusinessId != id) return ErroresAcceso.Fail("La configuración pertenece a otro negocio.");
        await using var transaction = await access.AbrirAsync(AccesoNegocio.IdentificadorCuenta(http), id, ct);
        await access.BloquearNegocioAsync(id, ct);
        var negocio = await access.NegociosVisibles().SingleOrDefaultAsync(x => x.Id == id && x.PracticeOriginId == null, ct);
        if (negocio is null) return Results.NotFound();

        var city = input.City?.Trim() ?? "";
        var phone = input.Phone?.Trim() ?? "";
        if (!AjustesValidos(negocio.Industry, city, phone, input.TimberUnits))
            return ErroresAcceso.Fail("Revisa la ciudad, el teléfono y las unidades del rubro.");
        var ajustes = await db.BusinessSettings.SingleAsync(x => x.BusinessId == id, ct);
        ajustes.City = city;
        ajustes.Phone = phone;
        ajustes.TimberUnits = input.TimberUnits;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    private static async Task EstablecerSeleccionAsync(KhypuPymeDbContext db, Guid owner, Guid id, CancellationToken ct)
    {
        var registro = await db.AccountSelections.FindAsync([owner], ct);
        if (registro is null) db.AccountSelections.Add(new AccountSelection { OwnerId = owner, BusinessId = id });
        else registro.BusinessId = id;
    }

    private static BusinessProfile Profile(Business business, BusinessSettings settings) =>
        new(business.Id, business.Name, business.Industry, settings.City, settings.Phone, settings.TimberUnits, settings.Policy());

    private static bool AjustesValidos(string industry, string city, string phone, string? units) =>
        city.Length <= 80 && phone.Length <= 32 && !city.Any(char.IsControl) && !phone.Any(char.IsControl) &&
        (industry == "timber" ? units is "imperial" or "metric" : units is null);
}
