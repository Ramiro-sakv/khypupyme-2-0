using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace KhypuPyme.Api.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class DelegatedCommerceReceipts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_commerce_receipts_businesses_AccountId_BusinessId",
                schema: "khypupyme",
                table: "commerce_receipts");

            migrationBuilder.DropIndex(
                name: "IX_commerce_receipts_AccountId_BusinessId",
                schema: "khypupyme",
                table: "commerce_receipts");

            migrationBuilder.CreateIndex(
                name: "IX_commerce_receipts_BusinessId",
                schema: "khypupyme",
                table: "commerce_receipts",
                column: "BusinessId");

            migrationBuilder.AddForeignKey(
                name: "FK_commerce_receipts_AspNetUsers_AccountId",
                schema: "khypupyme",
                table: "commerce_receipts",
                column: "AccountId",
                principalSchema: "khypupyme",
                principalTable: "AspNetUsers",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_commerce_receipts_businesses_BusinessId",
                schema: "khypupyme",
                table: "commerce_receipts",
                column: "BusinessId",
                principalSchema: "khypupyme",
                principalTable: "businesses",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.Sql("""
                ALTER POLICY commerce_receipt_account ON khypupyme.commerce_receipts WITH CHECK (
                    "AccountId" = nullif(current_setting('app.account_id', true), '')::uuid
                    AND "BusinessId" = nullif(current_setting('app.business_id', true), '')::uuid
                    AND (khypupyme.active_member("BusinessId") OR EXISTS (
                        SELECT 1 FROM khypupyme.businesses b WHERE b."Id" = commerce_receipts."BusinessId"
                            AND b."OwnerId" = commerce_receipts."AccountId"
                    )));
                CREATE POLICY commerce_receipt_business_owner ON khypupyme.commerce_receipts FOR SELECT USING (
                    "BusinessId" = nullif(current_setting('app.business_id', true), '')::uuid
                    AND EXISTS (SELECT 1 FROM khypupyme.businesses b WHERE b."Id" = commerce_receipts."BusinessId"
                        AND b."OwnerId" = nullif(current_setting('app.account_id', true), '')::uuid
                    ));
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // La clave anterior solo puede restaurarse sin recibos emitidos por el equipo.
            migrationBuilder.Sql("""
                DROP POLICY commerce_receipt_business_owner ON khypupyme.commerce_receipts;
                ALTER POLICY commerce_receipt_account ON khypupyme.commerce_receipts WITH CHECK (
                    "AccountId" = nullif(current_setting('app.account_id', true), '')::uuid
                );
                """);

            migrationBuilder.DropForeignKey(
                name: "FK_commerce_receipts_AspNetUsers_AccountId",
                schema: "khypupyme",
                table: "commerce_receipts");

            migrationBuilder.DropForeignKey(
                name: "FK_commerce_receipts_businesses_BusinessId",
                schema: "khypupyme",
                table: "commerce_receipts");

            migrationBuilder.DropIndex(
                name: "IX_commerce_receipts_BusinessId",
                schema: "khypupyme",
                table: "commerce_receipts");

            migrationBuilder.CreateIndex(
                name: "IX_commerce_receipts_AccountId_BusinessId",
                schema: "khypupyme",
                table: "commerce_receipts",
                columns: new[] { "AccountId", "BusinessId" });

            migrationBuilder.AddForeignKey(
                name: "FK_commerce_receipts_businesses_AccountId_BusinessId",
                schema: "khypupyme",
                table: "commerce_receipts",
                columns: new[] { "AccountId", "BusinessId" },
                principalSchema: "khypupyme",
                principalTable: "businesses",
                principalColumns: new[] { "OwnerId", "Id" },
                onDelete: ReferentialAction.Cascade);
        }
    }
}
