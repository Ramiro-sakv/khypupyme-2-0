using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace KhypuPyme.Api.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ArchivosFacturaProveedor : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "supplier_invoice_files",
                schema: "khypupyme",
                columns: table => new
                {
                    BusinessId = table.Column<Guid>(type: "uuid", nullable: false),
                    CompraId = table.Column<Guid>(type: "uuid", nullable: false),
                    Formato = table.Column<string>(type: "character varying(3)", maxLength: 3, nullable: false),
                    Contenido = table.Column<byte[]>(type: "bytea", nullable: false),
                    RegistradoEn = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_supplier_invoice_files", x => new { x.BusinessId, x.CompraId, x.Formato });
                    table.CheckConstraint("supplier_invoice_files_content", "\"Formato\" IN ('pdf','xml') AND octet_length(\"Contenido\") BETWEEN 1 AND 2097152");
                    table.ForeignKey(
                        name: "FK_supplier_invoice_files_businesses_BusinessId",
                        column: x => x.BusinessId,
                        principalSchema: "khypupyme",
                        principalTable: "businesses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_supplier_invoice_files_commerce_entries_BusinessId_CompraId",
                        columns: x => new { x.BusinessId, x.CompraId },
                        principalSchema: "khypupyme",
                        principalTable: "commerce_entries",
                        principalColumns: new[] { "BusinessId", "Id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.Sql("""
                ALTER TABLE khypupyme.supplier_invoice_files ENABLE ROW LEVEL SECURITY;
                CREATE POLICY supplier_invoice_owner ON khypupyme.supplier_invoice_files USING (
                    "BusinessId" = nullif(current_setting('app.business_id', true), '')::uuid
                    AND EXISTS (
                        SELECT 1 FROM khypupyme.businesses b
                        WHERE b."Id" = supplier_invoice_files."BusinessId"
                            AND b."OwnerId" = nullif(current_setting('app.account_id', true), '')::uuid
                            AND b."PracticeOriginId" IS NULL
                    )
                    AND EXISTS (
                        SELECT 1 FROM khypupyme.commerce_entries e
                        WHERE e."BusinessId" = supplier_invoice_files."BusinessId"
                            AND e."Id" = supplier_invoice_files."CompraId"
                            AND e."Kind" = 'purchase'
                    )
                );
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "supplier_invoice_files",
                schema: "khypupyme");
        }
    }
}
