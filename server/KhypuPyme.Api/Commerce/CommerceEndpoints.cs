using System.Data;
using KhypuPyme.Api.Accounts;
using KhypuPyme.Api.Businesses;
using KhypuPyme.Api.Persistence;
using KhypuPyme.Api.Timber;
using KhypuPyme.Api.Retail;
using KhypuPyme.Api.Services;
using KhypuPyme.Api.Security;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.CommerceRules;

// Publica las rutas comerciales y convierte los resultados en respuestas HTTP. Los servicios aplican las reglas y coordinan PostgreSQL.
namespace KhypuPyme.Api.Commerce;

internal static class CommerceEndpoints
{
    public static void MapCommerce(this WebApplication app)
    {
        // businessId identifica el negocio que se quiere consultar o modificar.
        MapGroup(app.MapGroup("/api/v1/businesses/{businessId:guid}/commerce"));
        // La práctica usa una ruta propia y se identifica con PracticeCommerce.
        MapGroup(app.MapGroup("/api/v1/businesses/{businessId:guid}/practice-commerce").WithMetadata(new PracticeCommerce()), practice: true);
    }

    private static void MapGroup(RouteGroupBuilder group, bool practice = false)
    {
        // Las lecturas y las escrituras requieren una sesión de cuenta válida.
        group.WithTags("Comercio").RequireAuthorization("Account");
        var reads = group.MapGroup("").AddEndpointFilter<ReadCommerceScope>();
        reads.MapGet("/products", (string? search, bool? active, string? attention, string? vehicleBrand, string? vehicleModel, int? year,
            bool? service, int? page, bool? inventoryValue, CommerceReads query, CancellationToken ct) =>
            query.ProductsAsync(search, active, attention, vehicleBrand, vehicleModel, year, service, page, inventoryValue == true, ct)).Produces<CommercePage<ProductInfo>>();
        reads.MapGet("/products/{id:guid}", async (Guid id, CommerceReads service, CancellationToken ct) =>
            Found(await service.ProductAsync(id, ct))).Produces<ProductInfo>();
        reads.MapGet("/products/batch", (Guid businessId, string ids, CommerceReads service, CancellationToken ct) =>
            service.ProductBatchAsync(businessId, ids, ct)).Produces<ProductInfo[]>();
        reads.MapPost("/availability", (Guid businessId, StockRequest input, StockReads stock, CancellationToken ct) => stock.CheckAsync(businessId, input, ct))
            .AddEndpointFilter<CsrfFilter>().Produces<StockCheck[]>();
        reads.MapGet("/warehouse", (string? search, string? status, string? attention, string? vehicleBrand,
            string? vehicleModel, int? year, int? page, StockReads stock, CancellationToken ct) =>
            stock.WarehouseAsync(search, status, attention, vehicleBrand, vehicleModel, year, page, ct)).Produces<CommercePage<WarehouseItem>>();
        reads.MapGet("/warehouse/{id:guid}/movements", (Guid id, int? page, StockReads stock, CancellationToken ct) =>
            stock.MovementsAsync(id, page, ct)).Produces<CommercePage<StockMovement>>();
        reads.MapGet("/products/code", async (string? code, StoreReads store, CancellationToken ct) =>
            Found(await store.CodeAsync(code, ct))).Produces<ProductInfo>();
        reads.MapGet("/variants", (string? model, StoreReads store, CancellationToken ct) =>
            store.VariantsAsync(model, ct)).Produces<ProductInfo[]>();
        reads.MapGet("/lots/{id:guid}", (Guid id, string? lot, bool? sellable, int? page, StoreReads store, CancellationToken ct) =>
            store.LotsAsync(id, lot, sellable, page, ct)).Produces<CommercePage<LotInfo>>();
        reads.MapGet("/serials", (Guid? product, string? search, string? state, int? page, StoreReads store, CancellationToken ct) =>
            store.SerialsAsync(product, search, state, page, ct)).Produces<CommercePage<SerialInfo>>();
        reads.MapGet("/serial", async (string? serial, StoreReads store, CancellationToken ct) =>
            Found(await store.SerialAsync(serial, ct))).Produces<UnitHistory>();
        reads.MapGet("/attention", (StoreReads store, CancellationToken ct) =>
            store.AttentionAsync(ct)).Produces<StoreAttention>();
        reads.MapGet("/deliveries", (int? page, string? filter, string? mode, string? search, KhypuPymeDbContext db, TimeProvider clock, CancellationToken ct) =>
            FurnitureDeliveries.ListAsync(db, filter, mode, search, LocalDate(clock.GetUtcNow()), page, ct))
            .Produces<CommercePage<DeliveryInfo>>();
        reads.MapGet("/delivery-attention", (KhypuPymeDbContext db, TimeProvider clock, CancellationToken ct) =>
            FurnitureDeliveries.AttentionAsync(db, LocalDate(clock.GetUtcNow()), ct)).Produces<DeliveryAttention>();
        reads.MapGet("/work", (DateOnly? day, string? filter, string? search, int? page, KhypuPymeDbContext db, TimeProvider clock, CancellationToken ct) =>
            WorkQueries.ListAsync(db, day, filter, search, LocalDate(clock.GetUtcNow()), page, ct)).Produces<CommercePage<WorkInfo>>();
        reads.MapGet("/work/{id:guid}", async (Guid id, KhypuPymeDbContext db, CancellationToken ct) =>
            Found(await WorkQueries.FindAsync(db, id, ct))).Produces<WorkInfo>();
        reads.MapGet("/work-attention", (KhypuPymeDbContext db, TimeProvider clock, CancellationToken ct) =>
            WorkQueries.AttentionAsync(db, LocalDate(clock.GetUtcNow()), ct)).Produces<WorkAttention>();
        reads.MapGet("/container-obligations", (string? search, int? page, KhypuPymeDbContext db, CancellationToken ct) =>
            ContainerService.ObligationsAsync(db, search, page, ct)).Produces<CommercePage<ContainerObligation>>();
        reads.MapGet("/containers", async (Guid? customer, KhypuPymeDbContext db, CancellationToken ct) =>
        {
            if (customer is Guid id && !await db.Set<Customer>().AnyAsync(x => x.Id == id, ct))
                throw new CommerceFailure("El cliente no está disponible en este negocio.", 404);
            return await ContainerService.ListAsync(customer, db, ct);
        }).Produces<ContainerInfo[]>();
        reads.MapGet("/timber-stock/{id:guid}", (Guid id, long? length, long? thickness, long? width, string? widths,
            string? category, int? page, bool? includeEmpty, CommerceReads service, CancellationToken ct) =>
            service.TimberStockAsync(id, length, thickness, width, widths, category, page, includeEmpty == true, ct))
            .Produces<CommercePage<TimberStockInfo>>();
        reads.MapGet("/customers", (string? search, int? page, CommerceReads service, CancellationToken ct) =>
            service.CustomersAsync(search, page, ct)).Produces<CommercePage<CustomerInfo>>();
        reads.MapGet("/customers/{id:guid}", async (Guid id, CommerceReads service, CancellationToken ct) =>
            Found(await service.CustomerAsync(id, ct))).Produces<CustomerInfo>();
        reads.MapGet("/history", (string? kind, Guid? cashSession, DateOnly? from, DateOnly? to, string? search,
            int? page, HttpContext http, CommerceReads service, CancellationToken ct) =>
            service.HistoryAsync(kind, cashSession, from, to, search, page, ct,
                http.Items.ContainsKey(typeof(StaffPermissions)) ? BusinessAccess.AccountId(http) : null)).Produces<CommercePage<EntryInfo>>();
        reads.MapGet("/documents/{id:guid}", async (Guid id, CommerceReads service, CancellationToken ct) =>
            Found(await service.DocumentAsync(id, ct))).Produces<EntryDocument>();
        reads.MapGet("/cash", (CommerceReads service, CancellationToken ct) => service.CashAsync(ct)).Produces<CashStatus>();
        reads.MapGet("/cash/day", (Guid businessId, CommerceReads service, CancellationToken ct) =>
            service.CashDayAsync(businessId, ct)).Produces<CashDay>();
        reads.MapGet("/timber-shortages", (int? page, CommerceReads service, CancellationToken ct) =>
            service.TimberShortagesAsync(page, ct)).Produces<CommercePage<TimberShortage>>();
        reads.MapGet("/cash/sessions", (int? page, CommerceReads service, CancellationToken ct) =>
            service.CashSessionsAsync(page, ct)).Produces<CommercePage<CashInfo>>();
        reads.MapGet("/setup", (Guid businessId, CommerceReads service, CancellationToken ct) =>
            service.SetupAsync(businessId, ct)).Produces<SetupStatus>();
        reads.MapGet("/debts", (bool? paid, int? page, CommerceReads service, CancellationToken ct) =>
            service.DebtsAsync(paid, page, ct)).Produces<CommercePage<ReceivableInfo>>();
        reads.MapGet("/report", (Guid businessId, DateOnly? from, DateOnly? to, CommerceReads service, CancellationToken ct) =>
            service.ReportAsync(businessId, from, to, ct)).Produces<CommerceReport>();
        reads.MapGet("/commands/{id:guid}", StatusAsync).Produces<CommandResult>();
        reads.MapGet("/unconfirmed", (Guid businessId, KhypuPymeDbContext db, CancellationToken ct) =>
            db.Set<CommerceReceipt>().Where(x => x.BusinessId == businessId && x.AcknowledgedAt == null)
                .OrderBy(x => x.Id).Select(x => new CommandResult(x.Id, x.Kind, x.EntityId)).Take(50).ToArrayAsync(ct))
            .Produces<CommandResult[]>();
        if (!practice)
        {
            reads.MapGet("/export", CommerceExport.DownloadAsync);
            reads.MapGet("/audit", (int? page, KhypuPymeDbContext db, CancellationToken ct) =>
                CommerceReads.PageAsync(db.Set<CommerceAudit>().OrderByDescending(x => x.At).ThenBy(x => x.OperationId)
                    .Select(x => new AuditInfo(x.OperationId, x.AccountId, x.At, x.Kind, x.Reason, x.EntityId, x.Effect)), page, ct))
                .Produces<CommercePage<AuditInfo>>();
        }
        // Para el navegador, el filtro comprueba el token que acompaña al formulario.
        var writes = group.MapGroup("").AddEndpointFilter<CsrfFilter>();
        // Aquí llega la venta enviada desde el botón Confirmar.
        writes.MapPost("/commands", ExecuteAsync).Produces<CommandResult>();
        writes.MapPost("/commands/{id:guid}/ack", AcknowledgeAsync);
    }

    private static IResult Found<T>(T? result) where T : class => result is null ? Results.NotFound() : Results.Ok(result);

    private static async Task<IResult> ExecuteAsync(Guid businessId, CommerceCommand request, HttpContext http,
        CommerceService service, CancellationToken ct)
    {
        // El servidor deduce si es una práctica a partir de la ruta que recibió.
        var practice = http.GetEndpoint()?.Metadata.GetMetadata<PracticeCommerce>() is not null;
        try
        {
            // La identidad sale de la sesión autenticada. request contiene los datos de la venta.
            return Results.Ok(await service.ExecuteAsync(BusinessAccess.AccountId(http), businessId, request, practice, ct));
        }
        catch (CommerceFailure error)
        {
            // Convierte el rechazo de negocio en una respuesta HTTP. El carrito muestra su mensaje.
            return AuthErrors.Fail(error.Message, error.Status);
        }
    }

    // Busca por negocio e identificador de solicitud. La pantalla puede recuperar el recibo de una operación confirmada cuando perdió la respuesta.
    private static async Task<IResult> StatusAsync(Guid businessId, Guid id, HttpContext http, KhypuPymeDbContext db, CancellationToken ct)
    {
        var account = BusinessAccess.AccountId(http);
        var found = await db.Set<CommerceReceipt>().AsNoTracking().SingleOrDefaultAsync(x => x.AccountId == account && x.Id == id && x.BusinessId == businessId, ct);
        return found is null ? Results.NotFound() : Results.Ok(new CommandResult(found.Id, found.Kind, found.EntityId));
    }

    // Anota que el cliente ya recibió el resultado. Conserva el comprobante y permite distinguir resultados confirmados que todavía necesitan recuperación.
    private static async Task<IResult> AcknowledgeAsync(Guid businessId, Guid id, HttpContext http, BusinessAccess access,
        KhypuPymeDbContext db, TimeProvider clock, CancellationToken ct)
    {
        var owner = BusinessAccess.AccountId(http);
        var practice = http.GetEndpoint()?.Metadata.GetMetadata<PracticeCommerce>() is not null;
        await using var tx = await access.OpenAsync(owner, businessId, ct, allowStaff: !practice);
        await access.LockBusinessAsync(businessId, ct);
        var receipt = db.Set<CommerceReceipt>().Where(x => x.AccountId == owner && x.Id == id && x.BusinessId == businessId &&
            db.Businesses.Any(b => b.Id == businessId && (b.PracticeOriginId != null) == practice));
        var now = clock.GetUtcNow();
        if (await receipt.Where(x => x.AcknowledgedAt == null)
            .ExecuteUpdateAsync(update => update.SetProperty(x => x.AcknowledgedAt, now), ct) > 0)
        {
            await tx.CommitAsync(ct);
            return Results.NoContent();
        }
        return await receipt.AnyAsync(ct) ? Results.NoContent() : Results.NotFound();
    }
}

// Abre el contexto autorizado de las lecturas y comprueba si la ruta pertenece a práctica o al negocio habitual. La transacción mantiene una vista consistente durante la consulta.
internal sealed class ReadCommerceScope(BusinessAccess access, KhypuPymeDbContext db) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        var business = Guid.Parse((string)http.Request.RouteValues["businessId"]!);
        var ct = http.RequestAborted;
        var practice = http.GetEndpoint()?.Metadata.GetMetadata<PracticeCommerce>() is not null;
        http.Response.Headers.CacheControl = "no-store";
        var account = BusinessAccess.AccountId(http);
        await using var tx = await access.OpenAsync(account, business, ct, IsolationLevel.RepeatableRead, allowStaff: !practice);
        var allowed = await db.Businesses.SingleOrDefaultAsync(x => x.Id == business && (x.PracticeOriginId != null) == practice &&
            !db.Set<BusinessDeletion>().Any(d => d.BusinessId == (x.PracticeOriginId ?? x.Id)), ct);
        if (allowed is null) return Results.NotFound();
        var delegated = allowed.OwnerId != account;
        if (delegated)
        {
            const string prefix = "/api/v1/businesses/{businessId:guid}/commerce";
            var route = (http.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText ?? "";
            var endpoint = route.StartsWith(prefix, StringComparison.Ordinal) ? route[prefix.Length..] : "";
            var role = await StaffPermissions.RoleAsync(db, allowed, account, ct);
            if (!StaffPermissions.CanRead(role, endpoint) || await access.ClosedAsync(allowed.OwnerId, ct))
                return AuthErrors.Fail("Tu puesto no permite consultar esta información.", 403);
            if (endpoint == "/documents/{id:guid}" &&
                (!Guid.TryParse(http.Request.RouteValues["id"]?.ToString(), out var id) ||
                 !await db.Set<CommerceReceipt>().AnyAsync(x => x.BusinessId == business && x.AccountId == account && x.EntityId == id, ct)))
                return Results.NotFound();
            http.Items[typeof(StaffPermissions)] = true;
        }
        try
        {
            var result = await next(context);
            return delegated ? HideCosts(result) : result;
        }
        catch (CommerceFailure error) { return AuthErrors.Fail(error.Message, error.Status); }
    }

    // Las fichas compartidas conservan sus precios de venta. Los costos registrados se quedan en el espacio del dueño.
    private static object? HideCosts(object? result)
    {
        var payload = result as IValueHttpResult;
        object? safe = (payload?.Value ?? result) switch
        {
            ProductInfo product => PublicProduct(product),
            ProductInfo[] products => products.Select(PublicProduct).ToArray(),
            CommercePage<ProductInfo> page => page with { Items = page.Items.Select(PublicProduct).ToArray() },
            CommercePage<WarehouseItem> page => page with { Items = page.Items.Select(x => x with { Product = PublicProduct(x.Product) }).ToArray() },
            CommercePage<TimberStockInfo> page => page with { Items = page.Items.Select(x => x with { ValueMinor = 0 }).ToArray() },
            CommercePage<LotInfo> page => page with { Items = page.Items.Select(x => x with { ValueMinor = 0 }).ToArray() },
            EntryDocument document => document with { Lines = document.Lines.Select(x => x with { CostMinor = 0 }).ToArray() },
            _ => null,
        };
        return safe is null ? result : payload is null ? safe : Results.Ok(safe);
    }

    private static ProductInfo PublicProduct(ProductInfo product) => product with { ValueMinor = 0, EstimatedSaleMinor = null };
}
