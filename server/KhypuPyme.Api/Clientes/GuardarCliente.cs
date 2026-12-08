using KhypuPyme.Api.Commerce;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

namespace KhypuPyme.Api.Clientes;

internal static class GuardarCliente
{
    // Crea o actualiza la ficha que luego se puede asociar a una venta o un fiado. Un cliente nuevo puede recibir su propio código.
    public static async Task<Guid> GuardarAsync(TransaccionComercial work)
    {
        var entrada = work.Command;
        var nombre = Text(entrada.Name, 100, "el nombre del cliente", true);
        var phone = Text(entrada.Phone, 32, "el teléfono");
        if (entrada.EntityId is Guid id)
        {
            var registro = await work.ConsultarClienteAsync(id);
            registro.Name = nombre;
            registro.Phone = phone;
            return registro.Id;
        }

        var codigo = CodigosNegocio.PrefijoProducto(work.Business.Industry) is not null ? await CodigosNegocio.NextAsync(work, "CLI") : null;
        var cliente = new Customer { BusinessId = work.Business.Id, Id = entrada.OperationId, Name = nombre, Phone = phone, Code = codigo };
        work.Db.Add(cliente);
        return cliente.Id;
    }
}
