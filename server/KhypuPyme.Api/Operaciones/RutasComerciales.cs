using KhypuPyme.Api.Caja;
using KhypuPyme.Api.Catalogo;
using KhypuPyme.Api.Clientes;
using KhypuPyme.Api.Comprobantes;
using KhypuPyme.Api.Compras;
using KhypuPyme.Api.Fiados;
using KhypuPyme.Api.Informes;
using KhypuPyme.Api.Inventario;
using KhypuPyme.Api.Negocios;
using System.Data;
using KhypuPyme.Api.Accounts;
using KhypuPyme.Api.Businesses;
using KhypuPyme.Api.Persistence;
using KhypuPyme.Api.Timber;
using KhypuPyme.Api.Retail;
using KhypuPyme.Api.Services;
using KhypuPyme.Api.Security;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

// Publica las rutas comerciales y convierte los resultados en respuestas HTTP. Los servicios aplican las reglas y coordinan PostgreSQL.
namespace KhypuPyme.Api.Commerce;

internal static class RutasComerciales
{
    public static void MapearRutasComerciales(this WebApplication app)
    {
        // businessId identifica el negocio que se quiere consultar o modificar.
        MapGroup(app.MapGroup("/api/v1/businesses/{businessId:guid}/commerce"));
        // La práctica usa una ruta propia y se identifica con ComercioPractica.
        MapGroup(app.MapGroup("/api/v1/businesses/{businessId:guid}/practice-commerce").WithMetadata(new ComercioPractica()), practice: true);
    }

    private static void MapGroup(RouteGroupBuilder group, bool practice = false)
    {
        // Las lecturas y las escrituras requieren una sesión de cuenta válida.
        group.WithTags("Comercio").RequireAuthorization("Account");
        var reads = group.MapGroup("").AddEndpointFilter<ContextoLecturaComercial>();
        reads.MapGet("/products", (string? search, bool? active, string? attention, string? vehicleBrand, string? vehicleModel, int? year,
            bool? service, int? page, bool? inventoryValue, ConsultarCatalogo query, CancellationToken ct) =>
            query.ListarAsync(search, active, attention, vehicleBrand, vehicleModel, year, service, page, inventoryValue == true, ct)).Produces<CommercePage<ProductInfo>>();
        reads.MapGet("/products/{id:guid}", async (Guid id, ConsultarCatalogo service, CancellationToken ct) =>
            Found(await service.ObtenerAsync(id, ct))).Produces<ProductInfo>();
        reads.MapGet("/products/batch", (Guid businessId, string ids, ConsultarCatalogo service, CancellationToken ct) =>
            service.PorIdentificadoresAsync(businessId, ids, ct)).Produces<ProductInfo[]>();
        reads.MapPost("/availability", (Guid businessId, StockRequest input, ConsultarExistencias stock, CancellationToken ct) => stock.ComprobarAsync(businessId, input, ct))
            .AddEndpointFilter<FiltroCsrf>().Produces<StockCheck[]>();
        reads.MapGet("/warehouse", (string? search, string? status, string? attention, string? vehicleBrand,
            string? vehicleModel, int? year, int? page, ConsultarExistencias stock, CancellationToken ct) =>
            stock.ConsultarAlmacenAsync(search, status, attention, vehicleBrand, vehicleModel, year, page, ct)).Produces<CommercePage<WarehouseItem>>();
        reads.MapGet("/warehouse/{id:guid}/movements", (Guid id, int? page, ConsultarExistencias stock, CancellationToken ct) =>
            stock.ConsultarMovimientosAsync(id, page, ct)).Produces<CommercePage<StockMovement>>();
        reads.MapGet("/products/code", async (string? code, ConsultasTienda store, CancellationToken ct) =>
            Found(await store.ConsultarCodigoAsync(code, ct))).Produces<ProductInfo>();
        reads.MapGet("/variants", (string? model, ConsultasTienda store, CancellationToken ct) =>
            store.ConsultarVariantesAsync(model, ct)).Produces<ProductInfo[]>();
        reads.MapGet("/lots/{id:guid}", (Guid id, string? lot, bool? sellable, int? page, ConsultasTienda store, CancellationToken ct) =>
            store.ConsultarLotesAsync(id, lot, sellable, page, ct)).Produces<CommercePage<LotInfo>>();
        reads.MapGet("/serials", (Guid? product, string? search, string? state, int? page, ConsultasTienda store, CancellationToken ct) =>
            store.ConsultarSeriesAsync(product, search, state, page, ct)).Produces<CommercePage<SerialInfo>>();
        reads.MapGet("/serial", async (string? serial, ConsultasTienda store, CancellationToken ct) =>
            Found(await store.ConsultarSerieAsync(serial, ct))).Produces<UnitHistory>();
        reads.MapGet("/attention", (ConsultasTienda store, CancellationToken ct) =>
            store.ConsultarPendientesAsync(ct)).Produces<StoreAttention>();
        reads.MapGet("/deliveries", (int? page, string? filter, string? mode, string? search, KhypuPymeDbContext db, TimeProvider clock, CancellationToken ct) =>
            EntregasMuebles.ListAsync(db, filter, mode, search, FechaLocal(clock.GetUtcNow()), page, ct))
            .Produces<CommercePage<DeliveryInfo>>();
        reads.MapGet("/delivery-attention", (KhypuPymeDbContext db, TimeProvider clock, CancellationToken ct) =>
            EntregasMuebles.ConsultarPendientesAsync(db, FechaLocal(clock.GetUtcNow()), ct)).Produces<DeliveryAttention>();
        reads.MapGet("/work", (DateOnly? day, string? filter, string? search, int? page, KhypuPymeDbContext db, TimeProvider clock, CancellationToken ct) =>
            ConsultasTrabajo.ListAsync(db, day, filter, search, FechaLocal(clock.GetUtcNow()), page, ct)).Produces<CommercePage<WorkInfo>>();
        reads.MapGet("/work/{id:guid}", async (Guid id, KhypuPymeDbContext db, CancellationToken ct) =>
            Found(await ConsultasTrabajo.FindAsync(db, id, ct))).Produces<WorkInfo>();
        reads.MapGet("/work-attention", (KhypuPymeDbContext db, TimeProvider clock, CancellationToken ct) =>
            ConsultasTrabajo.ConsultarPendientesAsync(db, FechaLocal(clock.GetUtcNow()), ct)).Produces<WorkAttention>();
        reads.MapGet("/container-obligations", (string? search, int? page, KhypuPymeDbContext db, CancellationToken ct) =>
            GestionarEnvases.ConsultarPrestamosAsync(db, search, page, ct)).Produces<CommercePage<ContainerObligation>>();
        reads.MapGet("/containers", async (Guid? customer, KhypuPymeDbContext db, CancellationToken ct) =>
        {
            if (customer is Guid id && !await db.Set<Customer>().AnyAsync(x => x.Id == id, ct))
                throw new ErrorComercial("El cliente no está disponible en este negocio.", 404);
            return await GestionarEnvases.ListAsync(customer, db, ct);
        }).Produces<ContainerInfo[]>();
        reads.MapGet("/timber-stock/{id:guid}", (Guid id, long? length, long? thickness, long? width, string? widths,
            string? category, int? page, bool? includeEmpty, ConsultarMedidas service, CancellationToken ct) =>
            service.ExistenciasAsync(id, length, thickness, width, widths, category, page, includeEmpty == true, ct))
            .Produces<CommercePage<TimberStockInfo>>();
        reads.MapGet("/customers", (string? search, int? page, ConsultarClientes service, CancellationToken ct) =>
            service.ListarAsync(search, page, ct)).Produces<CommercePage<CustomerInfo>>();
        reads.MapGet("/customers/{id:guid}", async (Guid id, ConsultarClientes service, CancellationToken ct) =>
            Found(await service.ObtenerAsync(id, ct))).Produces<CustomerInfo>();
        reads.MapGet("/history", (string? kind, Guid? cashSession, DateOnly? from, DateOnly? to, string? search,
            int? page, HttpContext http, ConsultarComprobantes service, CancellationToken ct) =>
            service.HistorialAsync(kind, cashSession, from, to, search, page, ct,
                http.Items.ContainsKey(typeof(PermisosEquipo)) ? AccesoNegocio.IdentificadorCuenta(http) : null)).Produces<CommercePage<EntryInfo>>();
        reads.MapGet("/documents/{id:guid}", async (Guid id, ConsultarComprobantes service, CancellationToken ct) =>
            Found(await service.ObtenerAsync(id, ct))).Produces<EntryDocument>();
        reads.MapGet("/cash", (ConsultarCaja service, CancellationToken ct) => service.EstadoAsync(ct)).Produces<CashStatus>();
        reads.MapGet("/cash/day", (Guid businessId, ConsultarCaja service, CancellationToken ct) =>
            service.ResumenDelDiaAsync(businessId, ct)).Produces<CashDay>();
        reads.MapGet("/timber-shortages", (int? page, ConsultarMedidas service, CancellationToken ct) =>
            service.AgotadasAsync(page, ct)).Produces<CommercePage<TimberShortage>>();
        reads.MapGet("/cash/sessions", (int? page, ConsultarCaja service, CancellationToken ct) =>
            service.SesionesAsync(page, ct)).Produces<CommercePage<CashInfo>>();
        reads.MapGet("/setup", (Guid businessId, ConsultarInicio service, CancellationToken ct) =>
            service.PreparacionAsync(businessId, ct)).Produces<SetupStatus>();
        reads.MapGet("/debts", (bool? paid, int? page, ConsultarFiados service, CancellationToken ct) =>
            service.ListarAsync(paid, page, ct)).Produces<CommercePage<ReceivableInfo>>();
        reads.MapGet("/report", (Guid businessId, DateOnly? from, DateOnly? to, ConsultarInformes service, CancellationToken ct) =>
            service.ResultadoAsync(businessId, from, to, ct)).Produces<CommerceReport>();
        reads.MapGet("/commands/{id:guid}", ConsultarEstadoAsync).Produces<CommandResult>();
        reads.MapGet("/unconfirmed", (Guid businessId, KhypuPymeDbContext db, CancellationToken ct) =>
            db.Set<CommerceReceipt>().Where(x => x.BusinessId == businessId && x.AcknowledgedAt == null)
                .OrderBy(x => x.Id).Select(x => new CommandResult(x.Id, x.Kind, x.EntityId)).Take(50).ToArrayAsync(ct))
            .Produces<CommandResult[]>();
        if (!practice)
        {
            reads.MapearLecturasFacturaProveedor();
            reads.MapGet("/export", ExportarRegistros.DescargarAsync);
            reads.MapGet("/audit", (int? page, KhypuPymeDbContext db, CancellationToken ct) =>
                ConsultaPaginada.PaginarAsync(db.Set<CommerceAudit>().OrderByDescending(x => x.At).ThenBy(x => x.OperationId)
                    .Select(x => new AuditInfo(x.OperationId, x.AccountId, x.At, x.Kind, x.Reason, x.EntityId, x.Effect)), page, ct))
                .Produces<CommercePage<AuditInfo>>();
        }
        // Para el navegador, el filtro comprueba el token que acompaña al formulario.
        var writes = group.MapGroup("").AddEndpointFilter<FiltroCsrf>();
        // Aquí llega la venta enviada desde el botón Confirmar.
        writes.MapPost("/commands", EjecutarAsync).Produces<CommandResult>();
        if (!practice) writes.MapearEscriturasFacturaProveedor();
        writes.MapPost("/commands/{id:guid}/ack", AcusarReciboAsync);
    }

    private static IResult Found<T>(T? result) where T : class => result is null ? Results.NotFound() : Results.Ok(result);

    private static async Task<IResult> EjecutarAsync(Guid businessId, CommerceCommand request, HttpContext http,
        ProcesarOperacionComercial service, CancellationToken ct)
    {
        // El servidor deduce si es una práctica a partir de la ruta que recibió.
        var practice = http.GetEndpoint()?.Metadata.GetMetadata<ComercioPractica>() is not null;
        try
        {
            // La identidad sale de la sesión autenticada. request contiene los datos de la venta.
            return Results.Ok(await service.EjecutarAsync(AccesoNegocio.IdentificadorCuenta(http), businessId, request, practice, ct));
        }
        catch (ErrorComercial errorOriginal)
        {
            // Convierte el rechazo de negocio en una respuesta HTTP. El carrito muestra su mensaje.
            return ErroresAcceso.Fail(errorOriginal.Message, errorOriginal.Status);
        }
    }

    // Busca por negocio e identificador de solicitud. La pantalla puede recuperar el recibo de una operación confirmada cuando perdió la respuesta.
    private static async Task<IResult> ConsultarEstadoAsync(Guid businessId, Guid id, HttpContext http, KhypuPymeDbContext db, CancellationToken ct)
    {
        var cuenta = AccesoNegocio.IdentificadorCuenta(http);
        var found = await db.Set<CommerceReceipt>().AsNoTracking().SingleOrDefaultAsync(x => x.AccountId == cuenta && x.Id == id && x.BusinessId == businessId, ct);
        return found is null ? Results.NotFound() : Results.Ok(new CommandResult(found.Id, found.Kind, found.EntityId));
    }

    // Anota que el cliente ya recibió el resultado. Conserva el comprobante y permite distinguir resultados confirmados que todavía necesitan recuperación.
    private static async Task<IResult> AcusarReciboAsync(Guid businessId, Guid id, HttpContext http, AccesoNegocio access,
        KhypuPymeDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var owner = AccesoNegocio.IdentificadorCuenta(http);
        var practice = http.GetEndpoint()?.Metadata.GetMetadata<ComercioPractica>() is not null;
        await using var tx = await access.AbrirAsync(owner, businessId, ct, allowStaff: !practice);
        await access.BloquearNegocioAsync(businessId, ct);
        var comprobante = db.Set<CommerceReceipt>().Where(x => x.AccountId == owner && x.Id == id && x.BusinessId == businessId &&
            db.Businesses.Any(b => b.Id == businessId && (b.PracticeOriginId != null) == practice));
        var ahora = clock.GetUtcNow();
        if (await comprobante.Where(x => x.AcknowledgedAt == null)
            .ExecuteUpdateAsync(update => update.SetProperty(x => x.AcknowledgedAt, ahora), ct) > 0)
        {
            await tx.CommitAsync(ct);
            return Results.NoContent();
        }
        return await comprobante.AnyAsync(ct) ? Results.NoContent() : Results.NotFound();
    }
}

// Abre el contexto autorizado de las lecturas y comprueba si la ruta pertenece a práctica o al negocio habitual. La transacción mantiene una vista consistente durante la consulta.
internal sealed class ContextoLecturaComercial(AccesoNegocio access, KhypuPymeDbContext db) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        var negocio = Guid.Parse((string)http.Request.RouteValues["businessId"]!);
        var ct = http.RequestAborted;
        var practice = http.GetEndpoint()?.Metadata.GetMetadata<ComercioPractica>() is not null;
        http.Response.Headers.CacheControl = "no-store";
        var cuenta = AccesoNegocio.IdentificadorCuenta(http);
        await using var tx = await access.AbrirAsync(cuenta, negocio, ct, IsolationLevel.RepeatableRead, allowStaff: !practice);
        var allowed = await db.Businesses.SingleOrDefaultAsync(x => x.Id == negocio && (x.PracticeOriginId != null) == practice &&
            !db.Set<BusinessDeletion>().Any(d => d.BusinessId == (x.PracticeOriginId ?? x.Id)), ct);
        if (allowed is null) return Results.NotFound();
        var delegated = allowed.OwnerId != cuenta;
        if (delegated)
        {
            const string prefix = "/api/v1/businesses/{businessId:guid}/commerce";
            var route = (http.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText ?? "";
            var endpoint = route.StartsWith(prefix, StringComparison.Ordinal) ? route[prefix.Length..] : "";
            var puesto = await PermisosEquipo.ConsultarPuestoAsync(db, allowed, cuenta, ct);
            if (!PermisosEquipo.PermiteLectura(puesto, endpoint) || await access.ConsultarCierreAsync(allowed.OwnerId, ct))
                return ErroresAcceso.Fail("Tu puesto no permite consultar esta información.", 403);
            if (endpoint == "/documents/{id:guid}" &&
                (!Guid.TryParse(http.Request.RouteValues["id"]?.ToString(), out var id) ||
                 !await db.Set<CommerceReceipt>().AnyAsync(x => x.BusinessId == negocio && x.AccountId == cuenta && x.EntityId == id, ct)))
                return Results.NotFound();
            http.Items[typeof(PermisosEquipo)] = true;
        }
        try
        {
            var resultado = await next(context);
            return delegated ? OcultarCostos(resultado) : resultado;
        }
        catch (ErrorComercial errorOriginal) { return ErroresAcceso.Fail(errorOriginal.Message, errorOriginal.Status); }
    }

    // Las fichas compartidas conservan sus precios de venta. Los costos registrados se quedan en el espacio del dueño.
    private static object? OcultarCostos(object? result)
    {
        var cuerpo = result as IValueHttpResult;
        object? safe = (cuerpo?.Value ?? result) switch
        {
            ProductInfo producto => ProductoVisible(producto),
            ProductInfo[] productos => productos.Select(ProductoVisible).ToArray(),
            CommercePage<ProductInfo> pagina => pagina with { Items = pagina.Items.Select(ProductoVisible).ToArray() },
            CommercePage<WarehouseItem> pagina => pagina with { Items = pagina.Items.Select(x => x with { Product = ProductoVisible(x.Product) }).ToArray() },
            CommercePage<TimberStockInfo> pagina => pagina with { Items = pagina.Items.Select(x => x with { ValueMinor = 0 }).ToArray() },
            CommercePage<LotInfo> pagina => pagina with { Items = pagina.Items.Select(x => x with { ValueMinor = 0 }).ToArray() },
            EntryDocument document => document with { Lines = document.Lines.Select(x => x with { CostMinor = 0 }).ToArray() },
            _ => null,
        };
        return safe is null ? result : cuerpo is null ? safe : Results.Ok(safe);
    }

    private static ProductInfo ProductoVisible(ProductInfo product) => product with { ValueMinor = 0, EstimatedSaleMinor = null };
}
