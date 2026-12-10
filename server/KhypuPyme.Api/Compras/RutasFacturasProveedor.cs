using System.Xml;
using KhypuPyme.Api.Accounts;
using KhypuPyme.Api.Billing;
using KhypuPyme.Api.Businesses;
using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace KhypuPyme.Api.Compras;

public sealed record FacturaProveedorEntrada(string? Contenido);
public sealed record FacturaProveedorInfo(string Formato, int Bytes, DateTimeOffset RegistradoEn);

internal sealed class ArchivoFacturaProveedor : IBusinessRecord
{
    public Guid BusinessId { get; init; }
    public Guid CompraId { get; init; }
    public string Formato { get; init; } = "";
    public byte[] Contenido { get; init; } = [];
    public DateTimeOffset RegistradoEn { get; init; }
}

internal static class RutasFacturasProveedor
{
    private const int MaximoBytes = 2 * 1024 * 1024;
    private const int MaximoBase64 = ((MaximoBytes + 2) / 3) * 4;

    public static void MapearLecturasFacturaProveedor(this RouteGroupBuilder rutas)
    {
        rutas.MapGet("/purchases/{id:guid}/supplier-files", ListarAsync).Produces<FacturaProveedorInfo[]>();
        rutas.MapGet("/purchases/{id:guid}/supplier-files/{formato}", DescargarAsync);
    }

    public static void MapearEscriturasFacturaProveedor(this RouteGroupBuilder rutas) =>
        rutas.MapPut("/purchases/{id:guid}/supplier-files/{formato}", GuardarAsync)
            .WithMetadata(new RequestSizeLimitAttribute(MaximoBase64 + 1024))
            .Produces(StatusCodes.Status204NoContent);

    private static IQueryable<Entry> Compras(KhypuPymeDbContext db, Guid businessId, Guid id) =>
        db.Set<Entry>().AsNoTracking().Where(x => x.BusinessId == businessId && x.Id == id && x.Kind == "purchase");

    private static IQueryable<ArchivoFacturaProveedor> Archivos(KhypuPymeDbContext db, Guid businessId, Guid id) =>
        db.Set<ArchivoFacturaProveedor>().AsNoTracking().Where(x => x.BusinessId == businessId && x.CompraId == id);

    private static async Task<IResult> ListarAsync(Guid businessId, Guid id, KhypuPymeDbContext db, CancellationToken ct)
    {
        if (!await Compras(db, businessId, id).AnyAsync(ct)) return Results.NotFound();
        return Results.Ok(await Archivos(db, businessId, id).OrderBy(x => x.Formato)
            .Select(x => new FacturaProveedorInfo(x.Formato, x.Contenido.Length, x.RegistradoEn)).ToArrayAsync(ct));
    }

    private static async Task<IResult> DescargarAsync(Guid businessId, Guid id, string formato, KhypuPymeDbContext db, CancellationToken ct)
    {
        if (formato is not ("pdf" or "xml")) return Results.NotFound();
        var archivo = await Archivos(db, businessId, id).Where(x => x.Formato == formato)
            .Join(Compras(db, businessId, id), x => x.CompraId, compra => compra.Id, (x, compra) => new { x.Contenido, compra.Number })
            .SingleOrDefaultAsync(ct);
        return archivo is null ? Results.NotFound() :
            Results.File(archivo.Contenido, formato == "pdf" ? "application/pdf" : "application/xml",
                archivo.Number + "-factura-proveedor." + formato);
    }

    private static async Task<IResult> GuardarAsync(Guid businessId, Guid id, string formato, FacturaProveedorEntrada entrada,
        HttpContext http, AccesoNegocio acceso, AccesoLicencia licencia, KhypuPymeDbContext db, TimeProvider reloj, CancellationToken ct)
    {
        var cuenta = AccesoNegocio.IdentificadorCuenta(http);
        await using var transaccion = await acceso.AbrirAsync(cuenta, businessId, ct);
        if (!await acceso.NegociosVisibles().AnyAsync(x => x.Id == businessId && x.OwnerId == cuenta && x.PracticeOriginId == null, ct))
            return Results.NotFound();

        if (!LeerArchivo(entrada.Contenido, formato, out var contenido))
            return ErroresAcceso.Fail("Selecciona un PDF o XML válido de hasta 2 MB.", 400);

        // El mismo bloqueo que usan las compras evita carreras con otra carga o con la baja del negocio.
        await acceso.BloquearNegocioAsync(businessId, ct);
        if (await acceso.BajaEnCursoAsync(businessId, ct) || await acceso.ConsultarCierreAsync(cuenta, ct) ||
            !await Compras(db, businessId, id).AnyAsync(ct)) return Results.NotFound();

        var anterior = await Archivos(db, businessId, id).Where(x => x.Formato == formato)
            .Select(x => x.Contenido).SingleOrDefaultAsync(ct);
        if (anterior is not null)
            return anterior.AsSpan().SequenceEqual(contenido) ? Results.NoContent() :
                ErroresAcceso.Fail("La compra ya tiene un respaldo de este formato.", 409);

        var ahora = reloj.GetUtcNow();
        try { await licencia.ExigirAsync(cuenta, businessId, ahora, ct); }
        catch (ErrorComercial error) { return ErroresAcceso.Fail(error.Message, error.Status); }

        db.Add(new ArchivoFacturaProveedor { BusinessId = businessId, CompraId = id, Formato = formato,
            Contenido = contenido, RegistradoEn = ahora });
        await db.SaveChangesAsync(ct);
        await transaccion.CommitAsync(ct);
        return Results.NoContent();
    }

    private static bool LeerArchivo(string? base64, string formato, out byte[] contenido)
    {
        contenido = [];
        if (formato is not ("pdf" or "xml") || base64 is null || base64.Length == 0 || base64.Length > MaximoBase64)
            return false;
        try { contenido = Convert.FromBase64String(base64); }
        catch (FormatException) { return false; }
        if (contenido.Length == 0 || contenido.Length > MaximoBytes) return false;
        if (formato == "pdf")
            return contenido.AsSpan().StartsWith("%PDF-"u8) && contenido.AsSpan(Math.Max(0, contenido.Length - 1024)).IndexOf("%%EOF"u8) >= 0;
        try
        {
            using var bytes = new MemoryStream(contenido, writable: false);
            using var lector = XmlReader.Create(bytes, new XmlReaderSettings
            {
                DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null, MaxCharactersInDocument = MaximoBytes,
            });
            while (lector.Read()) { }
            return true;
        }
        catch (XmlException) { return false; }
    }
}
