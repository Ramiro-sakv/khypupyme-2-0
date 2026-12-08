using KhypuPyme.Api.Comprobantes;
using KhypuPyme.Api.Commerce;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

// Un equipo serializado tiene un estado propio. Se identifica cada unidad con su número de serie para saber si sigue disponible, fue vendida o quedó en inspección.
namespace KhypuPyme.Api.Retail;

internal sealed class InventarioEquipos(TransaccionComercial work)
{
    private readonly HashSet<string> touched = new(StringComparer.Ordinal);
    private DbSet<EquipmentUnit> Units => work.Db.Set<EquipmentUnit>();

    // Normaliza y valida las series de la operación. Detectar repetidos evita registrar dos veces la misma unidad.
    public string[] Validate(Product product, CommandLine line, bool required)
    {
        if (product.WarrantyMonths is null)
        {
            if (line.Serials is not null) throw new ErrorComercial("Esta ficha no identifica unidades por serie.");
            return [];
        }
        if (!required && line.Serials is null) return [];
        if (line.Serials is not { Length: >= 1 and <= 100 } || line.Serials.Length != line.Quantity)
            throw new ErrorComercial("Indica una serie distinta para cada equipo.");
        var keys = line.Serials.Select(MedidasMinoristas.ClaveSerie).ToArray();
        if (keys.Any(key => !touched.Add(key)))
            throw new ErrorComercial("Una serie aparece repetida en la operación.", 409);
        if (touched.Count > 100) throw new ErrorComercial("Divide la operación en hasta 100 series.");
        return line.Serials.Select(x => x.Trim()).ToArray();
    }

    // Da de alta una unidad disponible y vincula su costo al comprobante de compra.
    public async Task ComprarAsync(Product product, string serial, long cost, Entry entry)
    {
        var key = MedidasMinoristas.ClaveSerie(serial);
        if (await Units.FindAsync([product.BusinessId, key], work.Ct) is not null)
            throw new ErrorComercial($"La serie {serial} ya está registrada en este negocio.", 409);
        var unidad = new EquipmentUnit { BusinessId = product.BusinessId, ProductId = product.Id, Key = key,
            Serial = serial, State = "available", CostMinor = cost };
        Units.Add(unidad);
        AgregarStock(product, 1, cost);
        Log(unidad, entry, "purchase");
    }

    // Requiere que la unidad esté disponible. Guarda su vínculo con la venta y la garantía de esa unidad.
    public async Task<EquipmentUnit> VenderAsync(Product product, string serial, Entry entry)
    {
        var unidad = await FindAsync(serial);
        if (unidad.ProductId != product.Id || unidad.State != "available")
            throw new ErrorComercial($"{product.Name} · Serie {serial}: sin stock para esta serie. Elige otra serie disponible.", 409);
        product.Stock--;
        product.ValueMinor -= unidad.CostMinor;
        unidad.State = "sold";
        unidad.SaleId = entry.Id;
        unidad.WarrantyUntil = product.WarrantyMonths is > 0 ? work.Today.AddMonths(product.WarrantyMonths.Value) : null;
        Log(unidad, entry, "sale");
        return unidad;
    }

    // Comprueba la venta de origen y decide si la unidad vuelve al inventario o se mantiene apartada para inspección.
    public async Task ReembolsarAsync(Product product, string serial, Entry origin, Entry entry, bool inspect)
    {
        var unidad = await FindAsync(serial);
        if (unidad.ProductId != product.Id || unidad.State != "sold" || unidad.SaleId != origin.Id)
            throw new ErrorComercial("La serie ya fue devuelta o no corresponde a la venta original.", 409);
        unidad.State = inspect ? "inspection" : "discarded";
        Log(unidad, entry, "return");
    }

    // Registra el resultado de una revisión para determinar si el equipo vuelve a quedar disponible.
    public async Task<Guid> InspeccionarAsync()
    {
        if (!PerfilesEspecializados.AdmiteEquipos(work.Business.Industry) || work.Command.Release is not bool release)
            throw new ErrorComercial("Selecciona un resultado válido para la inspección.");
        var unidad = await FindAsync(work.Command.Serial);
        if (unidad.State != "inspection")
            throw new ErrorComercial("Solo se puede resolver una unidad pendiente de inspección.", 409);
        var asiento = await work.PrepararComprobanteAsync("INS");
        asiento.SourceId = unidad.SaleId;
        asiento.Note = Text(work.Command.Note, 240, "el resultado de la inspección", true);
        var producto = await work.ConsultarProductoAsync(unidad.ProductId);
        unidad.State = release ? "available" : "discarded";
        if (release) AgregarStock(producto, 1, unidad.CostMinor);
        else asiento.LossesMinor = asiento.TotalMinor = unidad.CostMinor;
        Log(unidad, asiento, release ? "released" : "discarded");
        asiento.Lines.Add(new EntryLine
        {
            BusinessId = asiento.BusinessId, EntryId = asiento.Id, ProductId = producto.Id,
            Name = producto.Name, Code = producto.Code, Quantity = 1, CostMinor = unidad.CostMinor,
            SubtotalMinor = asiento.TotalMinor, Restocked = release,
            DetailsJson = LineDetails.Save(new(Serial: unidad.Serial, WarrantyUntil: unidad.WarrantyUntil)),
        });
        return asiento.Id;
    }

    // Registra la atención de garantía sobre la unidad vendida y mantiene su historial por número de serie.
    public async Task<Guid> ConsultarGarantiaAsync()
    {
        if (!PerfilesEspecializados.AdmiteEquipos(work.Business.Industry) || work.Command.Code is not ("open" or "resolved"))
            throw new ErrorComercial("Selecciona un estado de garantía válido.");
        var serie = await FindAsync(work.Command.Serial);
        var sale = await work.ConsultarFuenteAsync("sale");
        var registros = work.Db.Set<EquipmentMovement>().Where(item => item.SerialKey == serie.Key);
        var original = await registros.SingleOrDefaultAsync(item => item.EntryId == sale.Id && item.Kind == "sale", work.Ct)
            ?? throw new ErrorComercial("La serie no corresponde a esa venta.", 404);
        var state = work.Command.Code == "open" ? "warranty-open" : "warranty-resolved";
        var anterior = await (from movement in registros
                              join claim in work.Db.Set<Entry>() on new { movement.BusinessId, Id = movement.EntryId }
                                  equals new { claim.BusinessId, claim.Id }
                              where claim.SourceId == sale.Id && claim.Kind == "warranty"
                              orderby claim.Sequence descending
                              select movement.Kind).FirstOrDefaultAsync(work.Ct);
        if (anterior == state || (state == "warranty-resolved" && anterior != "warranty-open"))
            throw new ErrorComercial("Consulta el último estado del reclamo antes de actualizarlo.", 409);
        var asiento = await work.PrepararComprobanteAsync("GAR");
        asiento.SourceId = sale.Id;
        asiento.Note = Text(work.Command.Note, 240, state == "warranty-open" ? "el motivo del reclamo" : "la resolución del reclamo", true);
        asiento.CustomerId = sale.CustomerId;
        asiento.CustomerName = sale.CustomerName;
        work.Db.Add(new EquipmentMovement
        {
            BusinessId = serie.BusinessId, SerialKey = serie.Key, EntryId = asiento.Id, Kind = state, WarrantyUntil = original.WarrantyUntil,
        });
        return asiento.Id;
    }

    private async Task<EquipmentUnit> FindAsync(string? serial) =>
        await Units.FindAsync([work.Business.Id, MedidasMinoristas.ClaveSerie(serial)], work.Ct)
        ?? throw new ErrorComercial("La serie no está registrada en este negocio.", 404);

    private void Log(EquipmentUnit unit, Entry entry, string kind) =>
        work.Db.Add(new EquipmentMovement { BusinessId = unit.BusinessId, SerialKey = unit.Key, EntryId = entry.Id,
            Kind = kind, WarrantyUntil = unit.WarrantyUntil });
}
