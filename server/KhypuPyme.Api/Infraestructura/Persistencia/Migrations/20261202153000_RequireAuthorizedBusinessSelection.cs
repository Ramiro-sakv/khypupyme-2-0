using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace KhypuPyme.Api.Persistence.Migrations;

[DbContext(typeof(KhypuPymeDbContext))]
[Migration("20261202153000_RequireAuthorizedBusinessSelection")]
public sealed class RequireAuthorizedBusinessSelection : Migration
{
    // La selección puede apuntar al negocio propio o a uno con una membresía vigente.
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("""
            ALTER POLICY selection_owner ON khypupyme.account_selections WITH CHECK (
                "OwnerId" = nullif(current_setting('app.account_id', true), '')::uuid
                AND EXISTS (
                    SELECT 1 FROM khypupyme.businesses b
                    WHERE b."Id" = account_selections."BusinessId"
                        AND b."PracticeOriginId" IS NULL
                )
            );
            """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("""
            ALTER POLICY selection_owner ON khypupyme.account_selections WITH CHECK (
                "OwnerId" = nullif(current_setting('app.account_id', true), '')::uuid
            );
            """);
}
