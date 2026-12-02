using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace KhypuPyme.Api.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class BusinessTeam : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_account_selections_businesses_OwnerId_BusinessId",
                schema: "khypupyme",
                table: "account_selections");

            migrationBuilder.DropIndex(
                name: "IX_account_selections_OwnerId_BusinessId",
                schema: "khypupyme",
                table: "account_selections");

            migrationBuilder.CreateTable(
                name: "business_members",
                schema: "khypupyme",
                columns: table => new
                {
                    BusinessId = table.Column<Guid>(type: "uuid", nullable: false),
                    AccountId = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnerId = table.Column<Guid>(type: "uuid", nullable: false),
                    Email = table.Column<string>(type: "text", nullable: false),
                    Role = table.Column<string>(type: "text", nullable: false),
                    AddedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    RevokedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_business_members", x => new { x.BusinessId, x.AccountId });
                    table.CheckConstraint("business_members_roles", " \"Role\" IN ('cashier', 'warehouse') AND \"OwnerId\" <> \"AccountId\" ");
                    table.ForeignKey(
                        name: "FK_business_members_AspNetUsers_AccountId",
                        column: x => x.AccountId,
                        principalSchema: "khypupyme",
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_business_members_businesses_OwnerId_BusinessId",
                        columns: x => new { x.OwnerId, x.BusinessId },
                        principalSchema: "khypupyme",
                        principalTable: "businesses",
                        principalColumns: new[] { "OwnerId", "Id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "team_activity",
                schema: "khypupyme",
                columns: table => new
                {
                    BusinessId = table.Column<Guid>(type: "uuid", nullable: false),
                    AccountId = table.Column<Guid>(type: "uuid", nullable: false),
                    OperationId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "text", nullable: false),
                    EntityId = table.Column<Guid>(type: "uuid", nullable: false),
                    At = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_team_activity", x => new { x.BusinessId, x.AccountId, x.OperationId });
                    table.ForeignKey(
                        name: "FK_team_activity_business_members_BusinessId_AccountId",
                        columns: x => new { x.BusinessId, x.AccountId },
                        principalSchema: "khypupyme",
                        principalTable: "business_members",
                        principalColumns: new[] { "BusinessId", "AccountId" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_account_selections_BusinessId",
                schema: "khypupyme",
                table: "account_selections",
                column: "BusinessId");

            migrationBuilder.CreateIndex(
                name: "IX_business_members_AccountId_BusinessId",
                schema: "khypupyme",
                table: "business_members",
                columns: new[] { "AccountId", "BusinessId" });

            migrationBuilder.CreateIndex(
                name: "IX_business_members_OwnerId_BusinessId",
                schema: "khypupyme",
                table: "business_members",
                columns: new[] { "OwnerId", "BusinessId" });

            migrationBuilder.CreateIndex(
                name: "IX_team_activity_BusinessId_At_OperationId",
                schema: "khypupyme",
                table: "team_activity",
                columns: new[] { "BusinessId", "At", "OperationId" });

            migrationBuilder.AddForeignKey(
                name: "FK_account_selections_businesses_BusinessId",
                schema: "khypupyme",
                table: "account_selections",
                column: "BusinessId",
                principalSchema: "khypupyme",
                principalTable: "businesses",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);

            // Solo las rutas que establecen staff_scope pueden ampliar el contexto clásico del titular.
            migrationBuilder.Sql("""
                ALTER TABLE khypupyme.business_members ENABLE ROW LEVEL SECURITY;
                CREATE POLICY member_owner ON khypupyme.business_members USING (
                    "OwnerId" = nullif(current_setting('app.account_id', true), '')::uuid
                    AND "BusinessId" = nullif(current_setting('app.business_id', true), '')::uuid);
                CREATE POLICY member_self ON khypupyme.business_members FOR SELECT USING (
                    current_setting('app.staff_scope', true) = 'on'
                    AND "AccountId" = nullif(current_setting('app.account_id', true), '')::uuid
                    AND (nullif(current_setting('app.business_id', true), '') IS NULL
                        OR "BusinessId" = nullif(current_setting('app.business_id', true), '')::uuid));

                CREATE FUNCTION khypupyme.active_member(target uuid) RETURNS boolean
                LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
                    SELECT current_setting('app.staff_scope', true) = 'on'
                        AND EXISTS (SELECT 1 FROM khypupyme.business_members m WHERE m."BusinessId" = target
                            AND m."AccountId" = nullif(current_setting('app.account_id', true), '')::uuid AND m."RevokedAt" IS NULL)
                $$;

                CREATE POLICY business_member_read ON khypupyme.businesses FOR SELECT USING (
                    "PracticeOriginId" IS NULL AND khypupyme.active_member("Id"));
                CREATE POLICY business_member_read ON khypupyme.business_settings FOR SELECT USING (
                    "BusinessId" = nullif(current_setting('app.business_id', true), '')::uuid
                    AND khypupyme.active_member("BusinessId"));
                CREATE POLICY business_member_read ON khypupyme.account_trials FOR SELECT USING (
                    "FirstBusinessId" = nullif(current_setting('app.business_id', true), '')::uuid
                    AND khypupyme.active_member("FirstBusinessId"));
                CREATE POLICY business_member_read ON khypupyme.demo_payments FOR SELECT USING (
                    "BusinessId" = nullif(current_setting('app.business_id', true), '')::uuid
                    AND khypupyme.active_member("BusinessId"));
                CREATE POLICY business_member_read ON khypupyme.business_deletions FOR SELECT USING (
                    khypupyme.active_member("BusinessId"));
                CREATE POLICY business_member_read ON khypupyme.account_closures FOR SELECT USING (
                    EXISTS (SELECT 1 FROM khypupyme.business_members m
                        WHERE m."OwnerId" = account_closures."OwnerId"
                            AND khypupyme.active_member(m."BusinessId")));

                ALTER TABLE khypupyme.team_activity ENABLE ROW LEVEL SECURITY;
                CREATE POLICY team_owner_read ON khypupyme.team_activity FOR SELECT USING (
                    "BusinessId" = nullif(current_setting('app.business_id', true), '')::uuid
                    AND EXISTS (SELECT 1 FROM khypupyme.business_members m WHERE m."BusinessId" = team_activity."BusinessId"
                        AND m."AccountId" = team_activity."AccountId" AND m."OwnerId" = nullif(current_setting('app.account_id', true), '')::uuid));
                CREATE POLICY team_member_insert ON khypupyme.team_activity FOR INSERT WITH CHECK (
                    "BusinessId" = nullif(current_setting('app.business_id', true), '')::uuid
                    AND "AccountId" = nullif(current_setting('app.account_id', true), '')::uuid
                    AND khypupyme.active_member("BusinessId"));
                """);
            foreach (var table in SharedTables)
                migrationBuilder.Sql($"""
                    CREATE POLICY commerce_member ON khypupyme.{table} USING (
                        "BusinessId" = nullif(current_setting('app.business_id', true), '')::uuid
                        AND khypupyme.active_member("BusinessId"));
                    """);
        }

        private static readonly string[] SharedTables =
            ["products", "customers", "cash_sessions", "commerce_entries", "commerce_lines", "receivables"];

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            foreach (var table in SharedTables)
                migrationBuilder.Sql($"DROP POLICY commerce_member ON khypupyme.{table};");
            foreach (var table in new[] { "businesses", "business_settings", "account_trials", "demo_payments", "business_deletions", "account_closures" })
                migrationBuilder.Sql($"DROP POLICY business_member_read ON khypupyme.{table};");
            migrationBuilder.Sql("DROP POLICY team_member_insert ON khypupyme.team_activity; DROP FUNCTION khypupyme.active_member(uuid);");
            migrationBuilder.DropForeignKey(
                name: "FK_account_selections_businesses_BusinessId",
                schema: "khypupyme",
                table: "account_selections");

            migrationBuilder.DropTable(
                name: "team_activity",
                schema: "khypupyme");

            migrationBuilder.DropTable(
                name: "business_members",
                schema: "khypupyme");

            migrationBuilder.DropIndex(
                name: "IX_account_selections_BusinessId",
                schema: "khypupyme",
                table: "account_selections");

            migrationBuilder.CreateIndex(
                name: "IX_account_selections_OwnerId_BusinessId",
                schema: "khypupyme",
                table: "account_selections",
                columns: new[] { "OwnerId", "BusinessId" });

            migrationBuilder.Sql("""
                DELETE FROM khypupyme.account_selections s
                WHERE NOT EXISTS (SELECT 1 FROM khypupyme.businesses b
                    WHERE b."Id" = s."BusinessId" AND b."OwnerId" = s."OwnerId");
                """);
            migrationBuilder.AddForeignKey(
                name: "FK_account_selections_businesses_OwnerId_BusinessId",
                schema: "khypupyme",
                table: "account_selections",
                columns: new[] { "OwnerId", "BusinessId" },
                principalSchema: "khypupyme",
                principalTable: "businesses",
                principalColumns: new[] { "OwnerId", "Id" },
                onDelete: ReferentialAction.Cascade);
        }
    }
}
