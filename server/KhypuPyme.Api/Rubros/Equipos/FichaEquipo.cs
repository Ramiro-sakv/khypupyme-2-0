using KhypuPyme.Api.Commerce;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

namespace KhypuPyme.Api.Retail;

internal static class FichaEquipo
{
    public static void Configurar(TransaccionComercial work, Product product)
    {
        var command = work.Command;
        if (command.EquipmentProduct is { } equipment && PerfilesEspecializados.AdmiteEquipos(work.Business.Industry))
        {
            if (equipment.WarrantyMonths is < 0 or > 120)
                throw new ErrorComercial("La garantía admite de 0 a 120 meses.");
            if (command.EntityId is not null && product.WarrantyMonths is null)
                throw new ErrorComercial("Crea otra ficha para empezar a identificar equipos por serie.");
            product.WarrantyMonths = equipment.WarrantyMonths;
        }
        else if (command.EquipmentProduct is not null || product.WarrantyMonths is not null)
            throw new ErrorComercial("Esta ficha de equipo requiere los meses de garantía.");
    }
}
