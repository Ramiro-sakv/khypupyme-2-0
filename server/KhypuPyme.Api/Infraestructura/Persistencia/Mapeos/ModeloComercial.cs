using KhypuPyme.Api.Businesses;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

// Vincula las clases comerciales con las tablas de PostgreSQL y declara las relaciones, índices y restricciones que protegen los datos al guardarlos.
namespace KhypuPyme.Api.Commerce;

internal static partial class ModeloComercial
{
    public static void Configure(ModelBuilder model)
    {
        ConfigurarCatalogo(model);
        ConfigurarTransacciones(model);
        ConfigurarInventario(model);
        ConfigurarRubros(model);
        ConfigurarFiadosYComprobantes(model);
    }

    // Reúne la configuración común de las tablas comerciales, incluida su relación con el negocio al que pertenecen.
    private static EntityTypeBuilder<T> BusinessTable<T>(ModelBuilder model, string table) where T : class, IBusinessRecord
    {
        var entity = model.Entity<T>();
        entity.ToTable(table);
        entity.HasOne<Business>().WithMany().HasForeignKey(x => x.BusinessId);
        return entity;
    }
}
