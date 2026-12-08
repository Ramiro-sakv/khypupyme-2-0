using KhypuPyme.Api.Caja;
using KhypuPyme.Api.Comprobantes;
using Microsoft.EntityFrameworkCore;
using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Retail;
using KhypuPyme.Api.Services;
using static KhypuPyme.Api.Commerce.ReglasComerciales;
using static KhypuPyme.Api.Commerce.PrepararLineas;

namespace KhypuPyme.Api.Ventas;

// Coordina la venta o cotización dentro de la transacción abierta por Comercio.
internal sealed class RegistrarVenta(TransaccionComercial transaccion)
{
    private readonly InventarioEquipos inventarioEquipos = new(transaccion);
    private readonly LineasDeVenta detalle = new(transaccion);

    public async Task<Guid> RegistrarAsync()
    {
        // La cotización comparte el cálculo de la venta y conserva el stock.
        var cotizacion = transaccion.Command.Kind == "quote";
        // Resuelve las fichas y prepara las líneas con las reglas de precio del catálogo.
        var filas = await PrepararAsync(transaccion, inventarioEquipos, useCatalogPrice: true);
        // Suma los subtotales y lee el descuento como un entero en centavos.
        var subtotalBruto = Total(filas.Select(x => x.Subtotal));
        var descuento = Money(transaccion.Command.DiscountMinor ?? 0, "un descuento");
        if (descuento > subtotalBruto) throw new ErrorComercial("El descuento supera el subtotal.");

        // El negocio define el descuento máximo de una venta nueva o una cotización.
        var ajustes = await transaccion.ConsultarAjustesAsync();
        var descuentoMaximo = Math.Min(ajustes.MaxDiscountPercent, transaccion.DiscountCap ?? 100);
        if ((cotizacion || transaccion.Command.SourceId is null) && descuento > (decimal)subtotalBruto * descuentoMaximo / 100)
            throw new ErrorComercial($"El descuento máximo permitido es del {descuentoMaximo}%.");

        // Crea la cabecera del comprobante con el prefijo de su tipo.
        var asiento = await transaccion.PrepararComprobanteAsync(cotizacion ? "COT" : "VEN");
        if (transaccion.Command.CustomerId is Guid idCliente)
        {
            // Guarda el nombre del cliente tal como figuraba al hacer la operación.
            var cliente = await transaccion.ConsultarClienteAsync(idCliente);
            asiento.CustomerId = cliente.Id;
            asiento.CustomerName = cliente.Name;
        }
        else asiento.CustomerName = "Cliente ocasional";

        // El comprobante conserva el total después de aplicar el descuento.
        asiento.TotalMinor = subtotalBruto - descuento;
        asiento.DiscountMinor = descuento;

        if (cotizacion) asiento.ExpiresOn = transaccion.Today.AddDays(ajustes.QuoteDays);
        else
        {
            // Solo una venta registra forma de pago y puede convertir una cotización.
            asiento.Method = Payment(transaccion.Command.Method, allowCredit: true);
            if (transaccion.Command.SourceId is not null) await VincularCotizacionAsync(asiento, filas);
            // Si nace de un trabajo o una cita, vincula el cobro dentro de la misma transacción.
            if (transaccion.Command.WorkLink is not null) await new OperacionesTrabajo(transaccion).VincularVentaAsync(asiento, transaccion.Command.Lines!);
            if (asiento.Method == "credit")
            {
                // Un fiado requiere autorización del negocio, cliente registrado y monto positivo.
                if (!ajustes.AllowNewCredit) throw new ErrorComercial("El negocio tiene desactivados los fiados nuevos.");
                if (asiento.CustomerId is not Guid idClienteRegistrado || asiento.TotalMinor == 0)
                    throw new ErrorComercial("Una venta fiada requiere un cliente registrado y un importe positivo.");
                transaccion.Db.Add(new Receivable
                {
                    BusinessId = transaccion.Business.Id,
                    SaleId = asiento.Id,
                    CustomerId = idClienteRegistrado,
                    OriginalMinor = asiento.TotalMinor,
                    BalanceMinor = asiento.TotalMinor,
                });
                // La deuda queda reflejada también como movimiento en el comprobante.
                asiento.DebtDeltaMinor = asiento.TotalMinor;
            }
        }

        // Reparte el descuento acumulado para que los importes de las líneas cuadren en centavos.
        long brutoAcumulado = 0;
        foreach (var fila in filas)
        {
            var importeNeto = fila.Subtotal - Share(descuento, brutoAcumulado, brutoAcumulado + fila.Subtotal, subtotalBruto);
            brutoAcumulado += fila.Subtotal;
            // Cada rubro agrega el detalle y, para una venta, descuenta lo que corresponda.
            await detalle.AgregarAsync(asiento, fila, importeNeto, cotizacion);
        }

        if (!cotizacion)
        {
            asiento.SalesMinor = asiento.TotalMinor;
            // La misma venta puede incluir envases entregados o devueltos.
            await new GestionarEnvases(transaccion).MoverAsync(asiento, transaccion.Command.Containers);
            // Aplica el cobro a Caja cuando la forma de pago es efectivo.
            await transaccion.AplicarCajaAsync(asiento, asiento.TotalMinor);
        }
        return asiento.Id;
    }

    // Cuando una venta viene de una cotización, comprueba su origen y deja el enlace a la oferta para poder seguir el recorrido.
    private async Task VincularCotizacionAsync(Entry asiento, LineaPreparada[] filas)
    {
        var origen = await transaccion.ConsultarFuenteAsync("quote", includeLines: true);
        if (origen.ExpiresOn < transaccion.Today || await transaccion.Db.Set<Entry>().AnyAsync(x => x.Kind == "sale" && x.SourceId == origen.Id, transaccion.Ct))
            throw new ErrorComercial("La cotización venció o ya se convirtió en venta.", 409);
        if (origen.CustomerId != asiento.CustomerId || origen.DiscountMinor != asiento.DiscountMinor || origen.TotalMinor != asiento.TotalMinor ||
            filas.Length != origen.Lines.Count || filas.Any(fila => !origen.Lines.Any(linea =>
                linea.ProductId == fila.Product.Id && linea.Quantity == fila.Quantity && linea.UnitMinor == fila.UnitMinor &&
                linea.Timber == fila.Timber && linea.BaseQuantity == fila.BaseQuantity &&
                (linea.Timber is null || (LineDetails.Parse(linea.DetailsJson)?.TimberCatalogMinor is not null) == (fila.TimberCatalogMinor is not null)) &&
                (fila.Measure is null || LineDetails.Parse(linea.DetailsJson)?.Measure?.Unit == fila.Measure.Unit) &&
                (fila.Printing is null || LineDetails.Parse(linea.DetailsJson)?.Printing?.Job == fila.Printing.Job) &&
                (fila.Tile is null || LineDetails.Parse(linea.DetailsJson)?.Tile == fila.Tile))))
            throw new ErrorComercial("La cotización cambió. Emite otra antes de convertirla.", 409);
        asiento.SourceId = origen.Id;
    }
}
