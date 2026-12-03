using KhypuPyme.Api.Retail;
using KhypuPyme.Api.Services;
using Microsoft.EntityFrameworkCore;

namespace KhypuPyme.Api.Commerce;

internal static partial class CommerceModel
{
    private static void ConfigureIndustries(ModelBuilder model)
    {
        var references = BusinessTable<PartReference>(model, "part_references");
        references.HasKey(x => new { x.BusinessId, x.ProductId, x.Key });
        references.HasIndex(x => new { x.BusinessId, x.Key });
        references.HasOne<Product>().WithMany().HasForeignKey(x => new { x.BusinessId, x.ProductId }).OnDelete(DeleteBehavior.NoAction);

        var fitments = BusinessTable<ProductFitment>(model, "product_fitments");
        fitments.HasKey(x => new { x.BusinessId, x.ProductId, x.Position });
        fitments.HasIndex(x => new { x.BusinessId, x.BrandKey, x.ModelKey, x.FromYear, x.ToYear });
        fitments.HasOne<Product>().WithMany().HasForeignKey(x => new { x.BusinessId, x.ProductId }).OnDelete(DeleteBehavior.NoAction);
        fitments.ToTable(table => table.HasCheckConstraint("fitment_years",
            """ "FromYear" BETWEEN 1900 AND 2200 AND "ToYear" BETWEEN "FromYear" AND 2200 """));

        var deliveries = BusinessTable<FurnitureDelivery>(model, "furniture_deliveries");
        deliveries.HasKey(x => new { x.BusinessId, x.SaleId });
        deliveries.HasIndex(x => new { x.BusinessId, x.Day });
        deliveries.HasOne<Entry>().WithMany().HasForeignKey(x => new { x.BusinessId, Id = x.SaleId }).OnDelete(DeleteBehavior.NoAction);
        deliveries.ToTable(table => table.HasCheckConstraint("furniture_delivery_mode",
            """ "Mode" IN ('pickup','delivery') AND ("Mode" = 'pickup' OR "Address" IS NOT NULL) """));

        var work = BusinessTable<WorkItem>(model, "work_items");
        work.HasKey(x => new { x.BusinessId, x.Id });
        work.HasIndex(x => new { x.BusinessId, x.Day, x.StartMinute, x.Id });
        work.HasIndex(x => new { x.BusinessId, x.SaleId }).IsUnique();
        work.HasIndex(x => new { x.BusinessId, x.ReceiptId }).IsUnique();
        work.Property(x => x.DetailsJson).HasColumnType("jsonb");
        work.HasOne<Customer>().WithMany().HasForeignKey(x => new { x.BusinessId, Id = x.CustomerId }).OnDelete(DeleteBehavior.NoAction);
        work.HasOne<Product>().WithMany().HasForeignKey(x => new { x.BusinessId, Id = x.ServiceId }).OnDelete(DeleteBehavior.NoAction);
        work.HasOne<Entry>().WithMany().HasForeignKey(x => new { x.BusinessId, Id = x.SaleId }).OnDelete(DeleteBehavior.NoAction);
        work.HasOne<Entry>().WithMany().HasForeignKey(x => new { x.BusinessId, Id = x.ReceiptId }).OnDelete(DeleteBehavior.NoAction);
        work.ToTable(table => table.HasCheckConstraint("work_item_schedule", """
            "Revision" > 0 AND
            (("Industry" = 'beauty' AND "ServiceId" IS NOT NULL AND "StartMinute" IS NOT NULL AND "Duration" IS NOT NULL
                AND "StartMinute" BETWEEN 0 AND 1439 AND "Duration" BETWEEN 5 AND 720 AND "StartMinute" + "Duration" <= 1440)
             OR ("Industry" IN ('cleaning','professional','repair','crafts') AND "StartMinute" IS NULL AND "Duration" IS NULL))
            """));

        var containers = BusinessTable<ContainerType>(model, "container_types");
        containers.HasKey(x => new { x.BusinessId, x.Id });
        containers.HasIndex(x => new { x.BusinessId, x.Key }).IsUnique();
        containers.ToTable(table => table.HasCheckConstraint("container_type_quantities",
            """ "Available" >= 0 AND "Borrowed" >= 0 AND "Available" + "Borrowed" <= 1000000 """));

        var balances = BusinessTable<ContainerBalance>(model, "container_balances");
        balances.HasKey(x => new { x.BusinessId, x.TypeId, x.CustomerId });
        balances.HasOne<ContainerType>().WithMany().HasForeignKey(x => new { x.BusinessId, Id = x.TypeId }).OnDelete(DeleteBehavior.NoAction);
        balances.HasOne<Customer>().WithMany().HasForeignKey(x => new { x.BusinessId, Id = x.CustomerId }).OnDelete(DeleteBehavior.NoAction);
        balances.ToTable(table => table.HasCheckConstraint("container_balance_quantity", """ "Quantity" BETWEEN 0 AND 1000000 """));

        var containerMovements = BusinessTable<ContainerMovement>(model, "container_movements");
        containerMovements.HasKey(x => new { x.BusinessId, x.EntryId, x.TypeId });
        containerMovements.HasOne<ContainerType>().WithMany().HasForeignKey(x => new { x.BusinessId, Id = x.TypeId }).OnDelete(DeleteBehavior.NoAction);
        containerMovements.HasOne<Entry>().WithMany().HasForeignKey(x => new { x.BusinessId, Id = x.EntryId }).OnDelete(DeleteBehavior.NoAction);
    }
}
