using System.Xml.Linq;
using Microsoft.AspNetCore.DataProtection.Repositories;
using Npgsql;

// El perfil de piloto usa este repositorio para guardar su conjunto de claves de protección en PostgreSQL.
namespace KhypuPyme.Api.Hosting;

internal sealed class ClavesPiloto(string connectionString) : IXmlRepository
{
    // Recupera el conjunto de claves al arrancar. Así las sesiones protegidas con claves anteriores se pueden volver a validar.
    public IReadOnlyCollection<XElement> GetAllElements()
    {
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        using var command = new NpgsqlCommand("SELECT payload FROM khypupyme.pilot_key_ring ORDER BY name", connection);
        using var filas = command.ExecuteReader();
        var keys = new List<XElement>();
        while (filas.Read()) keys.Add(XElement.Parse(filas.GetString(0)));
        return keys;
    }

    // Persiste una clave en el mismo repositorio para que siga disponible después de reiniciar el servicio.
    public void StoreElement(XElement element, string friendlyName)
    {
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        using var command = new NpgsqlCommand("INSERT INTO khypupyme.pilot_key_ring(name,payload) VALUES ($1,$2) ON CONFLICT DO NOTHING", connection);
        command.Parameters.AddWithValue(friendlyName);
        command.Parameters.AddWithValue(element.ToString(SaveOptions.DisableFormatting));
        command.ExecuteNonQuery();
    }
}
