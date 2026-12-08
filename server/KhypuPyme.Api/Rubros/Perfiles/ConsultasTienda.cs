using System.Globalization;
using System.Linq.Expressions;
using System.Numerics;
using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Persistence;
using KhypuPyme.Api.Timber;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

// Estas consultas llevan al catálogo y al almacén los datos específicos de los rubros, como variantes, lotes y equipos.
namespace KhypuPyme.Api.Retail;

internal sealed class ConsultasTienda(KhypuPymeDbContext db, TimeProvider clock)
{
    private DateOnly Today => FechaLocal(clock.GetUtcNow());

    // Selecciona los campos que usa la ficha y calcula las existencias vendibles cuando se trabaja por lotes.
    public IQueryable<ProductInfo> Describir(IQueryable<Product> products)
    {
        var today = Today;
        var lots = InventarioMinorista.LotesVendibles(db.Set<RetailLot>().AsNoTracking(), today);
        return products.Select(x => new ProductInfo(x.Id, x.Name, x.Code, x.PriceMinor, x.Stock, x.ValueMinor, x.Active,
            x.Species == null ? null : new TimberPrices(x.Species, x.SuperShortMinor!.Value, x.ShortMinor!.Value, x.LongMinor!.Value),
            x.RetailUnit == null ? null : new RetailProfile(x.RetailUnit, x.BoxSize, x.TrackLots,
                x.Reorder / (x.RetailUnit == "kg" || x.RetailUnit == "l" ? 1000m : x.RetailUnit == "lb" ? 453.59237m : 1m), x.RollLength),
            x.Model == null ? null : new ApparelProfile(x.Model, x.Size!, x.Color!),
            x.WarrantyMonths == null ? null : new EquipmentProfile(x.WarrantyMonths.Value), x.RetailUnit == null ? null : x.MeasureStock,
            x.RetailUnit == null ? null : !x.TrackLots ? x.MeasureStock :
                lots.Where(lot => lot.ProductId == x.Id && lot.BusinessId == x.BusinessId).Sum(lot => lot.Quantity),
            x.Brand == null ? null : new CosmeticProfile(x.Brand, x.Presentation!, x.Tone, x.AfterOpeningMonths),
            PerfilesEspecializados.Read(x), x.IsService));
    }

    // Valora el saldo vendible a precio de catálogo. Solo consulta las medidas de madera de la página actual.
    public async Task<ProductInfo[]> ConValoracionesAsync(ProductInfo[] products, CancellationToken ct)
    {
        var timberIds = products.Where(p => p.Active && p.Timber is not null && p.Stock > 0).Select(p => p.Id).ToArray();
        // PostgreSQL suma los productos de dimensiones sin pérdida de precisión. El texto conserva enteros mayores que decimal.
        var totals = timberIds.Length == 0 ? [] : await db.Database.SqlQuery<TimberVolumeByLength>($"""
            SELECT "ProductId", "LengthMicros",
                SUM("LengthMicros"::numeric * "ThicknessMicros" * "WidthMicros" * "Stock")::text AS "Volume"
            FROM khypupyme.timber_stock
            WHERE "ProductId" = ANY({timberIds}) AND "Stock" > 0
            GROUP BY "ProductId", "LengthMicros"
            """).ToArrayAsync(ct);
        var volumes = totals.ToLookup(row => row.ProductId);
        return products.Select(p =>
        {
            if (p.IsService) return p;
            var estimate = !p.Active ? BigInteger.Zero : p.Timber is { } rates
                ? MedidasMaderas.Value(volumes[p.Id].Aggregate(BigInteger.Zero, (sum, row) =>
                    sum + BigInteger.Parse(row.Volume, CultureInfo.InvariantCulture) *
                    MedidasMaderas.Rate(row.LengthMicros, rates.SuperShortMinor, rates.ShortMinor, rates.LongMinor)))
                : p.Retail is { } profile
                    ? MedidasMinoristas.Value(p.PriceMinor, p.SellableStock ?? 0m, MedidasMinoristas.Factor(profile.Unit, profile, buying: false))
                    : (BigInteger)p.PriceMinor * p.Stock;
            return p with { EstimatedSaleMinor = estimate.ToString(CultureInfo.InvariantCulture) };
        }).ToArray();
    }

    private sealed record TimberVolumeByLength(Guid ProductId, long LengthMicros, string Volume);

    // Busca el código exacto normalizado de una ficha activa. Este es el recorrido que utiliza el lector de códigos.
    public Task<ProductInfo?> ConsultarCodigoAsync(string? code, CancellationToken ct)
    {
        var key = Text(Text(code, 40, "el código", true).ToUpperInvariant(), 40, "el código", true);
        return Describir(db.Set<Product>().AsNoTracking().Where(x => x.Active && x.NormalizedCode == key)).SingleOrDefaultAsync(ct);
    }

    // Devuelve las combinaciones activas de talla y color de un modelo para construir su matriz.
    public Task<ProductInfo[]> ConsultarVariantesAsync(string? model, CancellationToken ct)
    {
        var key = Text(model, 80, "el modelo", true).ToUpperInvariant();
        return Describir(db.Set<Product>().AsNoTracking().Where(x => x.Active && x.ModelKey == key)
            .OrderBy(x => x.Size).ThenBy(x => x.Color)).ToArrayAsync(ct);
    }

    // Amplía la búsqueda por nombre o código con los datos específicos del rubro, como especie, marca o referencia.
    public IQueryable<Product> BuscarProductos(IQueryable<Product> query, string? search)
    {
        var term = ConsultaPaginada.PrepararBusqueda(search);
        if (term is not null)
            query = query.Where(x => EF.Functions.ILike(x.Name, term, "\\") || EF.Functions.ILike(x.Code, term, "\\") ||
                (x.Species != null && EF.Functions.ILike(x.Species, term, "\\")) ||
                (x.Model != null && EF.Functions.ILike(x.Model, term, "\\")) ||
                (x.Brand != null && EF.Functions.ILike(x.Brand, term, "\\")) ||
                (x.Presentation != null && EF.Functions.ILike(x.Presentation, term, "\\")) ||
                (x.Tone != null && EF.Functions.ILike(x.Tone, term, "\\")) ||
                (x.Reference != null && EF.Functions.ILike(x.Reference, term, "\\")) ||
                (x.MeasureLabel != null && EF.Functions.ILike(x.MeasureLabel, term, "\\")) ||
                (x.Shelf != null && EF.Functions.ILike(x.Shelf, term, "\\")) ||
                (x.DetailBrand != null && EF.Functions.ILike(x.DetailBrand, term, "\\")) ||
                (x.DetailModel != null && EF.Functions.ILike(x.DetailModel, term, "\\")) ||
                db.Set<PartReference>().Any(r => r.BusinessId == x.BusinessId && r.ProductId == x.Id && EF.Functions.ILike(r.Reference, term, "\\")));
        return query;
    }

    // Busca marca, modelo y rango de años dentro de una misma compatibilidad. Así los campos de registros diferentes no producen coincidencias.
    public IQueryable<Product> FiltrarCompatibilidad(IQueryable<Product> query, string? brand, string? model, int? year)
    {
        if (brand is null && model is null && year is null) return query;
        var brandKey = brand is null ? null : Text(brand, 80, "la marca del vehículo", true).ToUpperInvariant();
        var modelKey = model is null ? null : Text(model, 80, "el modelo del vehículo", true).ToUpperInvariant();
        if (year is < 1900 or > 2200) throw new ErrorComercial("El año debe estar entre 1900 y 2200.");
        var fitments = db.Set<ProductFitment>();
        return query.Where(p => fitments.Any(f => f.BusinessId == p.BusinessId && f.ProductId == p.Id &&
            (brandKey == null || f.BrandKey == brandKey) && (modelKey == null || f.ModelKey == modelKey) &&
            (year == null || f.FromYear <= year && f.ToYear >= year)));
    }

    // Lista los lotes del producto y permite distinguir los que se pueden vender en la fecha actual.
    public Task<CommercePage<LotInfo>> ConsultarLotesAsync(Guid product, string? lot, bool? sellable, int? page, CancellationToken ct)
    {
        var today = Today;
        var consulta = db.Set<RetailLot>().AsNoTracking().Where(x => x.ProductId == product && x.Quantity > 0);
        if (lot is not null)
        {
            var key = Text(lot, 60, "el lote", true).ToUpperInvariant();
            consulta = consulta.Where(x => x.Lot == key);
        }
        if (sellable == true) consulta = InventarioMinorista.LotesVendibles(consulta, today);
        return ConsultaPaginada.PaginarAsync(consulta
            .OrderBy(x => x.ExpiresOn == null).ThenBy(x => x.ExpiresOn).ThenBy(x => x.Lot)
            .Select(x => new LotInfo(x.Lot, x.ExpiresOn, x.Quantity, !x.Held && (x.ExpiresOn == null || x.ExpiresOn >= today), x.Held, x.ValueMinor)), page, ct);
    }

    public Task<CommercePage<SerialInfo>> ConsultarSeriesAsync(Guid? product, string? search, string? state, int? page, CancellationToken ct)
    {
        var serials = db.Set<EquipmentUnit>().AsNoTracking();
        if (product is not null) serials = serials.Where(x => x.ProductId == product);
        if (state is not null)
        {
            if (state is not ("available" or "sold" or "inspection" or "discarded"))
                throw new ErrorComercial("Elige un estado válido.");
            serials = serials.Where(x => x.State == state);
        }
        var term = ConsultaPaginada.PrepararBusqueda(search);
        if (term is not null) serials = serials.Where(x => EF.Functions.ILike(x.Serial, term, "\\"));
        return ConsultaPaginada.PaginarAsync(DescribirUnidades(serials.OrderBy(x => x.Key)), page, ct, 100);
    }

    // Recupera una unidad por su serie y sus movimientos para revisar en qué operación entró, salió o fue inspeccionada.
    public async Task<UnitHistory?> ConsultarSerieAsync(string? serial, CancellationToken ct)
    {
        var key = MedidasMinoristas.ClaveSerie(serial);
        var unidad = await DescribirUnidades(db.Set<EquipmentUnit>().AsNoTracking().Where(x => x.Key == key)).SingleOrDefaultAsync(ct);
        if (unidad is null) return null;
        var history = await (from movement in db.Set<EquipmentMovement>().AsNoTracking()
                             join entry in db.Set<Entry>().AsNoTracking() on new { movement.BusinessId, Id = movement.EntryId }
                                equals new { entry.BusinessId, entry.Id }
                             where movement.SerialKey == key
                             orderby entry.Sequence descending
                             select new SerialMovement(movement.Kind, entry.Id, entry.Number, entry.Date, entry.Note, movement.WarrantyUntil, entry.SourceId))
            .ToArrayAsync(ct);
        return new UnitHistory(unidad, history);
    }

    // Resume avisos como reposición y vencimientos para que el negocio sepa dónde tiene que actuar primero.
    public async Task<StoreAttention> ConsultarPendientesAsync(CancellationToken ct)
    {
        var today = Today;
        var productos = db.Set<Product>().AsNoTracking().Where(x => x.Active);
        var lots = db.Set<RetailLot>().AsNoTracking().Where(x => x.Quantity > 0);
        var activeLots = lots.Where(x => productos.Any(p => p.Id == x.ProductId && p.BusinessId == x.BusinessId));
        var reorder = await productos.Where(AtReorder(today, lots)).CountAsync(ct);
        var expiring = await LotesProximosAVencer(activeLots, today).CountAsync(ct);
        var lotCounts = await activeLots.GroupBy(_ => 1).Select(group => new
        {
            Expired = group.Count(x => x.ExpiresOn < today),
            Held = group.Count(x => x.Held),
        }).SingleOrDefaultAsync(ct);
        var inspections = await db.Set<EquipmentUnit>().CountAsync(x => x.State == "inspection", ct);
        return new StoreAttention(reorder, expiring, inspections, lotCounts?.Expired ?? 0, lotCounts?.Held ?? 0);
    }

    public IQueryable<Product> ProductosParaRevisar(IQueryable<Product> products, string attention)
    {
        var today = Today;
        var lots = db.Set<RetailLot>().AsNoTracking().Where(x => x.Quantity > 0);
        var expiring = LotesProximosAVencer(lots, today);
        return attention switch
        {
            "reorder" => products.Where(AtReorder(today, lots)),
            "expiring" => products.Where(p => expiring.Any(x => x.ProductId == p.Id && x.BusinessId == p.BusinessId)),
            "expired" => products.Where(p => lots.Any(x => x.ProductId == p.Id && x.BusinessId == p.BusinessId && x.ExpiresOn < today)),
            "held" => products.Where(p => lots.Any(x => x.ProductId == p.Id && x.BusinessId == p.BusinessId && x.Held)),
            _ => throw new ErrorComercial("Elige reposición o próximos vencimientos."),
        };
    }

    private IQueryable<RetailLot> LotesProximosAVencer(IQueryable<RetailLot> lots, DateOnly today)
    {
        var ajustes = db.BusinessSettings.AsNoTracking();
        return lots.Where(x => !x.Held && x.ExpiresOn >= today &&
            ajustes.Any(s => s.BusinessId == x.BusinessId && x.ExpiresOn <= today.AddDays(s.LotAlertDays)));
    }

    private static Expression<Func<Product, bool>> AtReorder(DateOnly today, IQueryable<RetailLot> lots) =>
        p => p.RetailUnit != null && (p.TrackLots ?
            lots.Where(x => x.ProductId == p.Id && x.BusinessId == p.BusinessId && !x.Held && (x.ExpiresOn == null || x.ExpiresOn >= today))
                .Sum(x => x.Quantity) : p.MeasureStock) <= p.Reorder;

    private IQueryable<SerialInfo> DescribirUnidades(IQueryable<EquipmentUnit> units) =>
        from unit in units
        join product in db.Set<Product>().AsNoTracking() on new { unit.BusinessId, Id = unit.ProductId }
            equals new { product.BusinessId, product.Id }
        select new SerialInfo(unit.Serial, product.Id, product.Name, unit.State, unit.WarrantyUntil);
}
