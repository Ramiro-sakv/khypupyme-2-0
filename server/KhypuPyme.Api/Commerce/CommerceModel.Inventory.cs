using KhypuPyme.Api.Timber;
using KhypuPyme.Api.Retail;
using Microsoft.EntityFrameworkCore;

namespace KhypuPyme.Api.Commerce;

internal static partial class CommerceModel
{
    private static void ConfigureCatalog(ModelBuilder model)
    {
        var products = BusinessTable<Product>(model, "products");
        products.HasKey(x => new { x.BusinessId, x.Id });
        products.HasIndex(x => new { x.BusinessId, x.NormalizedCode }).IsUnique();
        products.HasIndex(x => new { x.BusinessId, x.Name, x.Id });
        products.Property(x => x.Name).HasMaxLength(100);
        products.Property(x => x.Code).HasMaxLength(40);
        products.Property(x => x.NormalizedCode).HasMaxLength(40);
        products.Property(x => x.Species).HasMaxLength(100);
        products.Property(x => x.MeasureStock).HasPrecision(20, 8);
        products.Property(x => x.Reorder).HasPrecision(20, 8);
        products.Property(x => x.RollLength).HasPrecision(12, 3);
        products.Property(x => x.DetailJson).HasColumnType("jsonb");
        products.Property(x => x.PartsJson).HasColumnType("jsonb");
        products.Property(x => x.MaterialJson).HasColumnType("jsonb");
        products.HasIndex(x => new { x.BusinessId, x.CementSourceId }).IsUnique();
        products.HasOne<Product>().WithMany().HasForeignKey(x => new { x.BusinessId, Id = x.CementSourceId }).OnDelete(DeleteBehavior.NoAction);
        products.HasIndex(x => new { x.BusinessId, x.VariantKey }).IsUnique();
        products.HasIndex(x => new { x.BusinessId, x.ModelKey });
        products.ToTable(table => table.HasCheckConstraint("products_after_opening_months",
            """ "AfterOpeningMonths" IS NULL OR ("Brand" IS NOT NULL AND "AfterOpeningMonths" BETWEEN 1 AND 120) """));
        products.ToTable(table => table.HasCheckConstraint("products_balance",
            """
            "Stock" BETWEEN 0 AND 1000000 AND "ValueMinor" BETWEEN 0 AND 1000000000000
            AND "PriceMinor" BETWEEN 0 AND 1000000000000 AND ("Stock" > 0 OR "MeasureStock" > 0 OR "ValueMinor" = 0)
            AND "MeasureStock" BETWEEN 0 AND 1000000000
            AND ("RetailUnit" IS NOT NULL OR "MeasureStock" = 0)
            """));

        var customers = BusinessTable<Customer>(model, "customers");
        customers.HasKey(x => new { x.BusinessId, x.Id });
        customers.HasIndex(x => new { x.BusinessId, x.Name, x.Id });
        customers.Property(x => x.Name).HasMaxLength(100);
        customers.Property(x => x.Phone).HasMaxLength(32);
        customers.Property(x => x.Code).HasMaxLength(32);
        customers.HasIndex(x => new { x.BusinessId, x.Code }).IsUnique();

        var codes = BusinessTable<BusinessCodeCounter>(model, "business_code_counters");
        codes.HasKey(x => new { x.BusinessId, x.Prefix });
        codes.Property(x => x.Prefix).HasMaxLength(3);
    }

    private static void ConfigureInventory(ModelBuilder model)
    {
        // timber_stock tiene una fila por producto, largo, espesor y ancho en cada negocio.
        var timber = BusinessTable<TimberStock>(model, "timber_stock");
        timber.HasKey(x => new { x.BusinessId, x.ProductId, x.LengthMicros, x.ThicknessMicros, x.WidthMicros });
        timber.HasOne<Product>().WithMany().HasForeignKey(x => new { x.BusinessId, x.ProductId }).OnDelete(DeleteBehavior.NoAction);
        timber.ToTable(table => table.HasCheckConstraint("timber_stock_amounts",
            """
            "Stock" BETWEEN 0 AND 1000000 AND "ValueMinor" BETWEEN 0 AND 1000000000000
            AND ("Stock" > 0 OR "ValueMinor" = 0)
            AND "LengthMicros" BETWEEN 304800000 AND 6096000000 AND "LengthMicros" % 304800000 = 0
            AND "ThicknessMicros" BETWEEN 1 AND 10000000000 AND "WidthMicros" BETWEEN 1 AND 10000000000
            """));

        // El lote separa existencias por partida. Así se distingue qué se puede vender y qué cantidad pertenece a cada lote.
        var lots = BusinessTable<RetailLot>(model, "retail_lots");
        lots.HasKey(x => new { x.BusinessId, x.ProductId, x.Lot });
        lots.HasIndex(x => new { x.BusinessId, x.ProductId, x.ExpiresOn });
        lots.HasOne<Product>().WithMany().HasForeignKey(x => new { x.BusinessId, x.ProductId }).OnDelete(DeleteBehavior.NoAction);
        lots.Property(x => x.Quantity).HasPrecision(20, 8);
        lots.ToTable(table => table.HasCheckConstraint("retail_lot_balance",
            """ "Quantity" BETWEEN 0 AND 1000000000 AND "ValueMinor" BETWEEN 0 AND 1000000000000 AND ("Quantity" > 0 OR "ValueMinor" = 0) """));

        var units = BusinessTable<EquipmentUnit>(model, "equipment_units");
        units.HasKey(x => new { x.BusinessId, x.Key });
        units.HasIndex(x => new { x.BusinessId, x.ProductId, x.State });
        units.HasOne<Product>().WithMany().HasForeignKey(x => new { x.BusinessId, x.ProductId }).OnDelete(DeleteBehavior.NoAction);
        units.HasOne<Entry>().WithMany().HasForeignKey(x => new { x.BusinessId, x.SaleId }).OnDelete(DeleteBehavior.NoAction);
        units.ToTable(table => table.HasCheckConstraint("equipment_unit_state",
            """ "State" IN ('available','sold','inspection','discarded') AND "CostMinor" BETWEEN 0 AND 1000000000000 """));

        // El historial de los equipos permite seguir qué le ocurrió a una unidad identificada por su serie.
        var equipment = BusinessTable<EquipmentMovement>(model, "equipment_movements");
        equipment.HasKey(x => new { x.BusinessId, x.SerialKey, x.EntryId });
        equipment.HasOne<EquipmentUnit>().WithMany().HasForeignKey(x => new { x.BusinessId, Key = x.SerialKey }).OnDelete(DeleteBehavior.NoAction);
        equipment.HasOne<Entry>().WithMany().HasForeignKey(x => new { x.BusinessId, x.EntryId }).OnDelete(DeleteBehavior.NoAction);
    }
}
