using KhypuPyme.Api.Persistence;
using KhypuPyme.Api.Retail;
using KhypuPyme.Api.Timber;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

// Consulta el almacén y compara el carrito con las existencias registradas. Antes de guardar una venta, RegistrarVenta comprueba el saldo de nuevo dentro de la transacción.
namespace KhypuPyme.Api.Commerce;

public sealed record StockRequest(StockLine[] Lines, bool Receiving = false, bool Quote = false);
public sealed record StockLine(Guid ProductId, int Quantity, TimberDimensions? Timber = null, RetailInput? Measure = null,
    string[]? Serials = null, TileRequest? Tile = null);
public sealed record StockCheck(Guid ProductId, TimberDimensions? Timber, string? Serial, decimal Requested, decimal Available, string? Reason,
    string? Lot = null);
public sealed record WarehouseItem(ProductInfo Product, string Status);
public sealed record StockMovement(Guid EntryId, string Number, DateOnly Date, string Kind, string Note, int Quantity,
    TimberDimensions? Timber, LineDetails? Details, bool? Restocked);

internal sealed class ConsultarExistencias(KhypuPymeDbContext db, ConsultasTienda store, TimeProvider clock)
{
    private DateOnly Today => FechaLocal(clock.GetUtcNow());

    // Combina cantidades repetidas por producto, medida y lote. Dos líneas de la misma medida deben competir por el mismo saldo.
    public async Task<StockCheck[]> ComprobarAsync(Guid businessId, StockRequest request, CancellationToken ct)
    {
        if (request.Lines is not { Length: >= 1 and <= 100 } lineas || lineas.Any(x => x is null || x.Serials?.Length > 100))
            throw new ErrorComercial("Indica de 1 a 100 líneas para consultar el almacén.");
        var ids = lineas.Select(x => x.ProductId).Distinct().ToArray();
        if (lineas.Select(x => (x.ProductId, x.Timber?.LengthMicros, x.Timber?.ThicknessMicros)).Distinct().Count() > 20 ||
            lineas.Sum(x => x.Serials?.Length ?? 0) > 100)
            throw new ErrorComercial("Se admiten 20 grupos y 100 series por operación.");

        var productRows = await (from product in db.Set<Product>().AsNoTracking()
                                 join business in db.Businesses.AsNoTracking() on product.BusinessId equals business.Id
                                 where product.BusinessId == businessId && ids.Contains(product.Id)
                                 select new { Product = product, business.Industry }).ToArrayAsync(ct);
        if (productRows.Length != ids.Length) throw new ErrorComercial("Un producto no está disponible en este negocio.", 404);
        // El diccionario permite encontrar cada ficha por su ID mientras se recorren las líneas, sin volver a consultar la base por cada una.
        var productos = productRows.ToDictionary(x => x.Product.Id, x => x.Product);
        var resultado = await ComprobarSeriesAsync(businessId, request.Receiving, productos, lineas, ct);
        if (request.Receiving) return resultado.ToArray();

        var industry = productRows[0].Industry;
        // Las series se comprueban por unidad y los servicios no consumen stock. Aquí se suman las líneas que sí comparten una cantidad disponible.
        var solicitado = lineas.Where(x => x.Serials is not { Length: > 0 } && !productos[x.ProductId].IsService)
            .Select(line => Prepare(line, productos[line.ProductId], industry, request.Quote))
            .GroupBy(x => new { x.Product, x.Timber, x.Lot })
            .Select(group => new StockDemand(group.Key.Product, group.Key.Timber, group.Sum(x => x.Quantity), group.Key.Lot))
            .ToArray();

        var datedLots = await ReadLotsAsync(businessId, solicitado, ct);
        var timber = await ReadTimberAsync(businessId, solicitado, ct);
        var equipmentIds = solicitado.Where(x => x.Product.WarrantyMonths is not null && x.Quantity > x.Product.Stock)
            .Select(x => x.Product.Id).Distinct().ToArray();
        var inspections = equipmentIds.Length == 0 ? [] : await db.Set<EquipmentUnit>().AsNoTracking()
            .Where(x => x.BusinessId == businessId && equipmentIds.Contains(x.ProductId) && x.State == "inspection")
            .Select(x => x.ProductId).Distinct().ToArrayAsync(ct);

        foreach (var fila in solicitado)
        {
            var producto = fila.Product;
            decimal disponible;
            string? motivo = null;
            if (producto.TrackLots)
            {
                var lots = datedLots[producto.Id];
                if (fila.Lot is not null)
                {
                    disponible = lots.Where(x => x.Lot == fila.Lot).Sum(x => x.Quantity);
                    if (disponible == 0) motivo = "Este lote no tiene existencias vendibles";
                }
                else
                {
                    var committed = solicitado.Where(x => x.Product == producto && x.Lot is not null)
                        .Sum(x => Math.Min(x.Quantity, lots.Where(lot => lot.Lot == x.Lot).Sum(lot => lot.Quantity)));
                    var sellable = lots.Sum(x => x.Quantity);
                    disponible = sellable - committed;
                    if (disponible < fila.Quantity && producto.MeasureStock > sellable)
                        motivo = "Hay existencias vencidas o apartadas";
                }
            }
            else if (fila.Timber is not null)
                disponible = timber.GetValueOrDefault((producto.Id, fila.Timber));
            else
            {
                disponible = producto.RetailUnit is null ? producto.Stock : producto.MeasureStock;
                if (inspections.Contains(producto.Id)) motivo = "Hay equipos en inspección";
            }
            if (!producto.Active) { disponible = 0; motivo = "Producto archivado"; }
            // La interfaz compara Requested con Available para mostrar cuánto falta. Reason permite explicar por qué un producto está bloqueado.
            resultado.Add(new(producto.Id, fila.Timber, null, fila.Quantity, disponible, motivo, fila.Lot));
        }
        return resultado.ToArray();
    }

    // Compara las series pedidas con el estado de cada unidad. Un equipo disponible y uno en inspección pueden pertenecer al mismo modelo.
    private async Task<List<StockCheck>> ComprobarSeriesAsync(Guid businessId, bool receiving, Dictionary<Guid, Product> products,
        StockLine[] lines, CancellationToken ct)
    {
        var series = lines.SelectMany(x => (x.Serials ?? []).Select(s => (x.ProductId, Key: MedidasMinoristas.ClaveSerie(s))))
            .GroupBy(x => x.Key).ToArray();
        if (series.Length == 0) return [];
        var keys = series.Select(x => x.Key).ToArray();
        var unidades = await db.Set<EquipmentUnit>().AsNoTracking().Where(x => x.BusinessId == businessId && keys.Contains(x.Key))
            .Select(x => new { x.Key, x.ProductId, x.State }).ToDictionaryAsync(x => x.Key, ct);
        var resultado = new List<StockCheck>();
        foreach (var group in series)
        {
            unidades.TryGetValue(group.Key, out var unidad);
            foreach (var seleccionado in group.GroupBy(x => x.ProductId))
            {
                var producto = products[seleccionado.Key];
                if (producto.WarrantyMonths is null) throw new ErrorComercial("Las series corresponden a equipos.");
                var motivo = !producto.Active ? "Producto archivado" : group.Count() > 1 ? "Serie repetida en el carrito" :
                    receiving ? (unidad is null ? null : "Serie ya registrada") :
                    unidad is null || unidad.ProductId != producto.Id ? "Serie no disponible para este producto" :
                    unidad.State switch { "available" => null, "inspection" => "En inspección", "sold" => "Vendido", _ => "Serie no vendible" };
                resultado.Add(new(producto.Id, null, group.Key, seleccionado.Count(), motivo is null ? 1 : 0, motivo));
            }
        }
        return resultado;
    }

    private static StockDemand Prepare(StockLine line, Product product, string industry, bool quote)
    {
        var dimension = InventarioMaderas.Check(product, line.Timber);
        if (PerfilesVentaMinorista.Retail(product) is { } profile)
        {
            var entrada = line.Measure ?? throw new ErrorComercial("Indica la unidad de " + product.Name + ".");
            var (cantidad, _) = MedidasMinoristas.ForTrade(product, profile, entrada, industry, buying: false, quote, line.Tile);
            return new(product, null, cantidad, entrada.Lot is null ? null : InventarioMinorista.CodigoLote(entrada.Lot));
        }
        if (line.Quantity is < 1 or > QuantityLimit || line.Measure is not null || line.Tile is not null)
            throw new ErrorComercial("Indica cantidades enteras válidas para " + product.Name + ".");
        return new(product, dimension, line.Quantity, null);
    }

    // Lee los lotes vendibles en bloque. Distingue existencias físicas de las que están habilitadas para usarse en la venta.
    private async Task<ILookup<Guid, LotBalance>> ReadLotsAsync(Guid businessId, StockDemand[] requested, CancellationToken ct)
    {
        var ids = requested.Where(x => x.Product.TrackLots).Select(x => x.Product.Id).Distinct().ToArray();
        if (ids.Length == 0) return Array.Empty<LotBalance>().ToLookup(x => x.ProductId);
        var lotCodes = requested.Select(x => x.Lot).OfType<string>().Distinct().ToArray();
        var lots = InventarioMinorista.LotesVendibles(db.Set<RetailLot>().AsNoTracking()
            .Where(x => x.BusinessId == businessId && ids.Contains(x.ProductId) && x.Quantity > 0), Today);
        var balances = await lots.GroupBy(x => new { x.ProductId, Lot = lotCodes.Contains(x.Lot) ? x.Lot : null })
            .Select(group => new LotBalance(group.Key.ProductId, group.Key.Lot, group.Sum(x => x.Quantity))).ToArrayAsync(ct);
        return balances.ToLookup(x => x.ProductId);
    }

    // Busca de una vez las combinaciones exactas de producto y medida. El saldo se consulta con la misma clave usada al agrupar el pedido.
    private async Task<Dictionary<(Guid ProductId, TimberDimensions Timber), int>> ReadTimberAsync(
        Guid businessId, StockDemand[] requested, CancellationToken ct)
    {
        var filas = requested.Where(x => x.Timber is not null).ToArray();
        if (filas.Length == 0) return [];
        var ids = filas.Select(x => x.Product.Id).ToArray();
        var lengths = filas.Select(x => x.Timber!.LengthMicros).ToArray();
        var thicknesses = filas.Select(x => x.Timber!.ThicknessMicros).ToArray();
        var widths = filas.Select(x => x.Timber!.WidthMicros).ToArray();
        // unnest convierte las cuatro listas en filas de medidas solicitadas. El JOIN compara cada combinación completa con el stock del negocio en una sola consulta.
        var balances = await db.Database.SqlQuery<TimberBalance>($"""
            SELECT stock."ProductId", stock."LengthMicros", stock."ThicknessMicros", stock."WidthMicros", stock."Stock"
            FROM unnest({ids}::uuid[], {lengths}::bigint[], {thicknesses}::bigint[], {widths}::bigint[])
                AS requested(product, length, thickness, width)
            JOIN khypupyme.timber_stock AS stock ON stock."BusinessId" = {businessId}
                AND stock."ProductId" = requested.product AND stock."LengthMicros" = requested.length
                AND stock."ThicknessMicros" = requested.thickness AND stock."WidthMicros" = requested.width
            """).ToArrayAsync(ct);
        return balances.ToDictionary(x => (x.ProductId, new TimberDimensions(x.LengthMicros, x.ThicknessMicros, x.WidthMicros)), x => x.Stock);
    }

    private sealed record StockDemand(Product Product, TimberDimensions? Timber, decimal Quantity, string? Lot);
    private sealed record LotBalance(Guid ProductId, string? Lot, decimal Quantity);
    private sealed record TimberBalance(Guid ProductId, long LengthMicros, long ThicknessMicros, long WidthMicros, int Stock);

    // Prepara las fichas y el estado de disponibilidad para Almacén. Los filtros se aplican antes de paginar.
    public async Task<CommercePage<WarehouseItem>> ConsultarAlmacenAsync(string? search, string? status, string? attention,
        string? vehicleBrand, string? vehicleModel, int? year, int? page, CancellationToken ct)
    {
        var productos = db.Set<Product>().AsNoTracking().Where(x => !x.IsService);
        if (attention is not null) productos = store.ProductosParaRevisar(productos.Where(x => x.Active), attention);
        productos = store.BuscarProductos(store.FiltrarCompatibilidad(productos, vehicleBrand, vehicleModel, year), search);

        var lots = InventarioMinorista.LotesVendibles(db.Set<RetailLot>().Where(x => x.Quantity > 0), Today);
        var inspections = db.Set<EquipmentUnit>().Where(x => x.State == "inspection");
        var availability = productos.Select(p => new
        {
            Product = p,
            Sellable = p.RetailUnit == null ? p.Stock : !p.TrackLots ? p.MeasureStock :
                lots.Where(l => l.BusinessId == p.BusinessId && l.ProductId == p.Id).Sum(l => l.Quantity),
            Withheld = p.TrackLots && p.MeasureStock > 0 ||
                p.WarrantyMonths != null && inspections.Any(s => s.BusinessId == p.BusinessId && s.ProductId == p.Id),
        }).Select(x => new
        {
            x.Product,
            Status = !x.Product.Active ? "unavailable" : x.Sellable > 0 ? "available" : x.Withheld ? "unavailable" : "empty",
        });
        if (status is not null)
        {
            if (status is not ("available" or "empty" or "unavailable"))
                throw new ErrorComercial("Elige un estado válido de existencias.");
            availability = availability.Where(x => x.Status == status);
        }
        var pageIds = await ConsultaPaginada.PaginarAsync(availability.OrderBy(x => x.Product.Name).ThenBy(x => x.Product.Id)
            .Select(x => new { x.Product.Id, x.Status }), page, ct);
        var ids = pageIds.Items.Select(x => x.Id).ToArray();
        var productsOnPage = await store.Describir(db.Set<Product>().AsNoTracking().Where(x => ids.Contains(x.Id)))
            .ToArrayAsync(ct);
        var documents = (await store.ConValoracionesAsync(productsOnPage, ct)).ToDictionary(x => x.Id);
        return new(pageIds.Items.Select(x => new WarehouseItem(documents[x.Id], x.Status)).ToArray(), pageIds.HasMore);
    }

    // Lee las líneas de operaciones que movieron inventario para mostrar la fecha, la cantidad y su comprobante.
    public async Task<CommercePage<StockMovement>> ConsultarMovimientosAsync(Guid productId, int? page, CancellationToken ct)
    {
        if (!await db.Set<Product>().AnyAsync(x => x.Id == productId, ct))
            throw new ErrorComercial("El producto no está disponible en este negocio.", 404);
        var consulta = from line in db.Set<EntryLine>().AsNoTracking()
                    join entry in db.Set<Entry>().AsNoTracking() on new { line.BusinessId, Id = line.EntryId } equals new { entry.BusinessId, entry.Id }
                    where line.ProductId == productId && (entry.Kind == "purchase" || entry.Kind == "stock-in" ||
                        entry.Kind == "sale" || entry.Kind == "return" || entry.Kind == "exchange" || entry.Kind == "stock-loss" ||
                        entry.Kind == "inspection" || entry.Kind == "hold-lot" || entry.Kind == "release-lot" ||
                        entry.Kind == "discard-lot" || entry.Kind == "open-cement")
                    orderby entry.Sequence descending, line.LineId
                    select new { entry.Id, entry.Number, entry.Date, entry.Kind, entry.Note, line.Quantity, line.LengthMicros,
                        line.ThicknessMicros, line.WidthMicros, line.DetailsJson, line.Restocked };
        var filas = await ConsultaPaginada.PaginarAsync(consulta, page, ct);
        return new(filas.Items.Select(x => new StockMovement(x.Id, x.Number, x.Date, x.Kind, x.Note, x.Quantity,
            x.LengthMicros is long largo ? new(largo, x.ThicknessMicros!.Value, x.WidthMicros!.Value) : null,
            LineDetails.Parse(x.DetailsJson), x.Restocked)).ToArray(), filas.HasMore);
    }
}
