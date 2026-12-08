using KhypuPyme.Api.Businesses;
using KhypuPyme.Api.Compras;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace KhypuPyme.Api.Commerce;

internal static partial class ModeloComercial
{
    private static void ConfigurarTransacciones(ModelBuilder model)
    {
        // cash_sessions guarda el fondo inicial y el efectivo esperado en centavos.
        var cash = BusinessTable<CashSession>(model, "cash_sessions");
        cash.HasKey(x => new { x.BusinessId, x.Id });
        // El índice único se aplica solo a sesiones abiertas. Permite una por negocio.
        cash.HasIndex(x => x.BusinessId).HasFilter("""
            "ClosedAt" IS NULL
            """).IsUnique();
        cash.HasIndex(x => new { x.BusinessId, x.OpenedAt, x.Id });
        cash.ToTable(table => table.HasCheckConstraint("cash_amounts",
            """
            "OpeningMinor" BETWEEN 0 AND 1000000000000 AND "ExpectedMinor" BETWEEN 0 AND 1000000000000
            AND ("CountedMinor" IS NULL OR "CountedMinor" BETWEEN 0 AND 1000000000000)
            """));

        // commerce_entries guarda la cabecera de cada operación, como su número, fecha y total.
        var entries = BusinessTable<Entry>(model, "commerce_entries");
        entries.HasKey(x => new { x.BusinessId, x.Id });
        // Cada número de secuencia es único dentro de su negocio.
        entries.HasIndex(x => new { x.BusinessId, x.Sequence }).IsUnique();
        entries.HasIndex(x => new { x.BusinessId, x.Date });
        entries.HasIndex(x => new { x.BusinessId, x.Kind, x.Sequence });
        entries.HasIndex(x => new { x.BusinessId, x.Kind, x.SourceId }).IsUnique().HasFilter("""
            "Kind" IN ('void-expense','sale','collect')
            """);
        // Las claves foráneas incluyen BusinessId para mantener las relaciones dentro del negocio.
        entries.HasOne<Entry>().WithMany()
            .HasForeignKey(x => new { x.BusinessId, x.SourceId }).OnDelete(DeleteBehavior.NoAction);
        entries.HasOne<CashSession>().WithMany()
            .HasForeignKey(x => new { x.BusinessId, x.CashSessionId }).OnDelete(DeleteBehavior.NoAction);
        entries.HasOne<Customer>().WithMany()
            .HasForeignKey(x => new { x.BusinessId, x.CustomerId }).OnDelete(DeleteBehavior.NoAction);

        // commerce_lines conserva el detalle que aparecerá en cada comprobante.
        var lineas = BusinessTable<EntryLine>(model, "commerce_lines");
        lineas.HasKey(x => new { x.BusinessId, x.EntryId, x.LineId });
        lineas.Property(x => x.LineId).ValueGeneratedNever();
        lineas.Property(x => x.BaseQuantity).HasPrecision(20, 8);
        // Los rubros guardan detalles como serie, lote o impresión en esta columna.
        lineas.Property(x => x.DetailsJson).HasColumnType("jsonb");
        lineas.HasOne<Entry>().WithMany(x => x.Lines).HasForeignKey(x => new { x.BusinessId, x.EntryId }).OnDelete(DeleteBehavior.NoAction);
        lineas.HasOne<Product>().WithMany().HasForeignKey(x => new { x.BusinessId, x.ProductId }).OnDelete(DeleteBehavior.NoAction);
        lineas.ToTable(table => table.HasCheckConstraint("commerce_lines_quantities",
            """
            "Quantity" BETWEEN 1 AND 1000000 AND "UnitMinor" >= 0 AND "SubtotalMinor" >= 0 AND "CostMinor" >= 0
            """));
    }

    private static void ConfigurarFiadosYComprobantes(ModelBuilder model)
    {
        var archivos = BusinessTable<ArchivoFacturaProveedor>(model, "supplier_invoice_files");
        archivos.HasKey(x => new { x.BusinessId, x.CompraId, x.Formato });
        archivos.Property(x => x.Formato).HasMaxLength(3);
        archivos.HasOne<Entry>().WithMany().HasForeignKey(x => new { x.BusinessId, Id = x.CompraId });
        archivos.ToTable(table => table.HasCheckConstraint("supplier_invoice_files_content",
            """
            "Formato" IN ('pdf','xml') AND octet_length("Contenido") BETWEEN 1 AND 2097152
            """));

        var debts = BusinessTable<Receivable>(model, "receivables");
        debts.HasKey(x => new { x.BusinessId, x.SaleId });
        debts.HasOne<Entry>().WithMany().HasForeignKey(x => new { x.BusinessId, x.SaleId }).OnDelete(DeleteBehavior.NoAction);
        debts.HasOne<Customer>().WithMany().HasForeignKey(x => new { x.BusinessId, x.CustomerId }).OnDelete(DeleteBehavior.NoAction);
        debts.ToTable(table => table.HasCheckConstraint("receivables_balance",
            """
            "OriginalMinor" > 0 AND "BalanceMinor" BETWEEN 0 AND "OriginalMinor"
            """));

        // commerce_receipts permite recuperar el resultado de una solicitud por su identificador.
        // El recibo enlaza el identificador de la solicitud con su resultado. Es la referencia que usa el servidor para decidir si el intento ya fue confirmado.
        var receipts = model.Entity<CommerceReceipt>();
        receipts.ToTable("commerce_receipts");
        receipts.HasKey(x => new { x.AccountId, x.Id });
        receipts.HasOne<Business>().WithMany().HasForeignKey(x => x.BusinessId);
        receipts.HasOne<IdentityUser<Guid>>().WithMany().HasForeignKey(x => x.AccountId);
    }
}
