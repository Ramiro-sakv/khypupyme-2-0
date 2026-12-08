using KhypuPyme.Api.Catalogo;
using KhypuPyme.Api.Clientes;
using KhypuPyme.Api.Caja;
using KhypuPyme.Api.Compras;
using KhypuPyme.Api.Devoluciones;
using KhypuPyme.Api.Fiados;
using KhypuPyme.Api.Gastos;
using KhypuPyme.Api.Inventario;
using System.Security.Cryptography;
using System.Text.Json;
using KhypuPyme.Api.Businesses;
using KhypuPyme.Api.Ventas;
using KhypuPyme.Api.Billing;
using KhypuPyme.Api.Persistence;
using KhypuPyme.Api.Timber;
using KhypuPyme.Api.Retail;
using KhypuPyme.Api.Services;
using KhypuPyme.Api.Security;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

// Recibe los comandos comerciales, verifica el contexto del negocio y elige qué operación se ejecuta. Guarda la operación y su recibo juntos.
namespace KhypuPyme.Api.Commerce;

internal sealed class ProcesarOperacionComercial(KhypuPymeDbContext db, AccesoNegocio access, AccesoLicencia license, AprobacionesSeguridad proofs, TimeProvider clock)
{
    public async Task<CommandResult> EjecutarAsync(Guid accountId, Guid businessId, CommerceCommand command, bool practiceChannel, CancellationToken ct)
    {
        // El identificador permite reconocer una solicitud repetida.
        if (command.OperationId == Guid.Empty || command.Kind is null or { Length: > 30 })
            throw new ErrorComercial("La solicitud comercial no es válida.");

        // Cada tipo de operación admite solo los datos que necesita.
        if ((command.Kind == "configure-business") != (command.Policy is not null))
            throw new ErrorComercial("Las reglas de operación solo corresponden a la configuración del negocio.");
        if (command.Containers is not null && command.Kind is not ("sale" or "containers"))
            throw new ErrorComercial("Registra los envases en una venta o en su movimiento independiente.");
        if (command.Variants is not null && command.Kind != "variants")
            throw new ErrorComercial("La lista de variantes solo corresponde al alta conjunta de variantes.");
        if (command.ExpectedCashMinor is not null && command.Kind != "close-cash")
            throw new ErrorComercial("El efectivo esperado solo corresponde al cierre de Caja.");
        if (command.ExchangeLines?.Any(x => x?.TimberRateManual is not null) == true ||
            command.Lines?.Any(x => x?.TimberRateManual is not null &&
                (x.TimberRateManual != true || x.Timber is null || command.Kind is not ("sale" or "quote"))) == true)
            throw new ErrorComercial("La tarifa manual solo corresponde a madera en una venta o cotización.");
        if (command.ExchangeLines?.Any(x => x?.TimberCostUnit is not null) == true ||
            command.Lines?.Any(x => x?.TimberCostUnit is not null &&
                (x.TimberCostUnit != "board-foot" || x.Timber is null || command.Kind is not ("purchase" or "stock-in"))) == true)
            throw new ErrorComercial("El costo por pie tablar corresponde a una entrada o compra de madera.");
        if ((command.WorkLink is not null && command.Kind is not ("save-work" or "advance-work" or "repair-receipt" or "work-receipt" or "sale")) ||
            (command.Work is not null && command.Kind != "save-work") || (command.WorkState is not null && command.Kind != "advance-work") ||
            (command.ServiceProduct is not null && command.Kind != "product"))
            throw new ErrorComercial("Los datos de la cita o servicio no corresponden a la operación.");

        // Abre la transacción y establece en PostgreSQL la cuenta y el negocio de esta solicitud.
        await using var transaction = await access.AbrirAsync(accountId, businessId, ct, allowStaff: !practiceChannel);
        // La consulta distingue el negocio habitual de su espacio de práctica.
        var negocio = await db.Businesses.AsNoTracking().SingleOrDefaultAsync(x => x.Id == businessId &&
            (x.PracticeOriginId != null) == practiceChannel, ct)
            ?? throw new ErrorComercial("No se encontró el negocio.", 404);

        // Se bloquea primero la solicitud y después el negocio, como en los reintentos y las autorizaciones del equipo.
        await access.BloquearSolicitudAsync(accountId, command.OperationId, businessId, ct);
        var puesto = await PermisosEquipo.ConsultarPuestoAsync(db, negocio, accountId, ct);
        if (negocio.OwnerId != accountId && puesto is null)
            throw new ErrorComercial("No se encontró el negocio.", 404);
        // La huella identifica el contenido original asociado a ese identificador.
        var digest = Huella(command);
        var comprobante = await db.Set<CommerceReceipt>().FindAsync([accountId, command.OperationId], ct);
        if (comprobante is not null)
        {
            // El mismo identificador debe conservar el negocio y los datos originales.
            if (comprobante.BusinessId != businessId || comprobante.Digest != digest)
                throw new ErrorComercial("Ese identificador ya se utilizó con otra solicitud.", 409);
            // Devuelve el resultado guardado si el cliente envió de nuevo la misma venta.
            return new CommandResult(comprobante.Id, comprobante.Kind, comprobante.EntityId);
        }

        if (puesto is not null) PermisosEquipo.ExigirOperacion(puesto, command);
        var owner = puesto is null ? accountId : negocio.OwnerId;
        var originId = negocio.PracticeOriginId ?? businessId;
        var restrictions = await db.Businesses.Where(x => x.Id == businessId).Select(_ => new
        {
            Closed = db.Set<AccountClosure>().Any(x => x.OwnerId == accountId || x.OwnerId == owner),
            Deleting = db.Set<BusinessDeletion>().Any(x => x.BusinessId == originId),
        }).SingleOrDefaultAsync(ct) ?? throw new ErrorComercial("No se encontró el negocio.", 404);
        if (restrictions.Closed)
            throw new ErrorComercial("La cuenta tiene una solicitud de eliminación.", 403);
        if (restrictions.Deleting)
            throw new ErrorComercial("El negocio tiene una limpieza pendiente.", 409);

        // Toda la operación comparte el mismo instante de referencia para evaluar la licencia y fechar los registros.
        var ahora = clock.GetUtcNow();
        // El cierre de una Caja existente también se permite con la licencia vencida.
        if (command.Kind != "close-cash")
            await license.ExigirAsync(negocio.OwnerId, originId, ahora, ct);
        var practice = practiceChannel
            ? await db.Set<TimberPractice>().SingleOrDefaultAsync(x => x.SandboxId == businessId, ct)
            : null;
        if (practiceChannel && practice?.State != "active")
            throw new ErrorComercial("Reanuda la práctica antes de registrar movimientos.", 409);
        if (practiceChannel && command.Kind is ("stock-in" or "cash-adjust" or "manual-debt" or "void-debt" or "configure-business"))
            throw new ErrorComercial("Ese ajuste manual no forma parte de esta práctica.", 403);
        // Los módulos comerciales comparten el mismo contexto de escritura y transacción.
        var work = new TransaccionComercial(db, negocio, command, ahora, ct, puesto == PermisosEquipo.Cashier ? PermisosEquipo.CashierDiscountLimit : null);
        // Detecta un conteo desactualizado antes de pedir una autorización de corrección.
        if (command.ExpectedCashMinor is long expected && await work.ConsultarSesionAbiertaAsync() is { } closing &&
            closing.Id == command.SourceId && closing.ExpectedMinor != expected)
            throw new ErrorComercial("El efectivo esperado cambió. Actualiza las cifras y revisa el conteo antes de cerrar.", 409);
        SecurityProof? approval = null;
        object? anterior = null;
        if (!practiceChannel && (AuditoriaCorreccion.Protected(command) || await AuditoriaCorreccion.ConsultarDiferenciaCajaAsync(db, command, ct)))
        {
            if (puesto is not null) throw new ErrorComercial("El dueño debe autorizar y efectuar esta corrección.", 403);
            // Las correcciones protegidas consumen una aprobación ligada a esta solicitud.
            approval = await proofs.FindAsync(accountId, command.OperationId, "correction", businessId, digest, ct);
            proofs.Consume(approval);
            anterior = await AuditoriaCorreccion.ConsultarAnteriorAsync(work);
        }

        // Delega según el tipo enviado por el cliente y conserva el ID del registro creado o afectado.
        var entityId = command.Kind switch
        {
            "configure-business" => await PoliticaOperativa.UpdateAsync(work),
            "product" => await GuardarProducto.GuardarAsync(work),
            "variants" => await GuardarProducto.RegistrarVariantesAsync(work),
            "customer" => await GuardarCliente.GuardarAsync(work),
            "purchase" => await new RegistrarCompra(work).RegistrarAsync(),
            "stock-in" => await new RegistrarCompra(work).RegistrarEntradaAsync(),
            "sale" or "quote" => await new RegistrarVenta(work).RegistrarAsync(),
            "return" or "exchange" => await new DevolverVenta(work).RegistrarAsync(),
            "inspection" => await new InventarioEquipos(work).InspeccionarAsync(),
            "warranty" => await new InventarioEquipos(work).ConsultarGarantiaAsync(),
            "containers" => await new GestionarEnvases(work).RegistrarAsync(),
            "container-stock" => await new GestionarEnvases(work).RecibirExistenciasAsync(),
            "open-cement" => await new OperacionesCemento(work).AbrirAsync(),
            "schedule-delivery" or "prepare-delivery" or "complete-delivery" or "cancel-delivery" or "delivery-receipt" =>
                await new EntregasMuebles(work).EjecutarAsync(),
            "save-work" => await new OperacionesTrabajo(work).SaveAsync(),
            "advance-work" => await new OperacionesTrabajo(work).CambiarEstadoAsync(),
            "repair-receipt" => await new OperacionesTrabajo(work).RecibirAsync(),
            "work-receipt" => await new OperacionesTrabajo(work).EmitirComprobanteAsync(),
            "hold-lot" or "release-lot" or "discard-lot" => await new InventarioMinorista(work).CorregirLoteAsync(),
            "stock-loss" => await new RegistrarPerdida(work).RegistrarAsync(),
            "open-cash" => await new OperacionesCaja(work).AbrirAsync(),
            "close-cash" => await new OperacionesCaja(work).CerrarAsync(),
            "cash-adjust" => await new OperacionesCaja(work).AjustarAsync(),
            "expense" => await new RegistrarGastos(work).RegistrarAsync(),
            "void-expense" => await new RegistrarGastos(work).AnularAsync(),
            "collect" => await new GestionarFiados(work).CobrarAsync(),
            "manual-debt" => await new GestionarFiados(work).RegistrarAsync(),
            "void-debt" => await new GestionarFiados(work).AnularAsync(),
            _ => throw new ErrorComercial("El tipo de operación no es válido."),
        };

        if (practice is not null) PasosPractica.Avanzar(practice, work);
        if (approval is not null) AuditoriaCorreccion.Record(work, accountId, entityId, approval.Reason, anterior);

        // Este registro permite consultar el resultado incluso si el cliente perdió la respuesta.
        db.Add(new CommerceReceipt
        {
            Id = command.OperationId,
            AccountId = accountId,
            BusinessId = businessId,
            Digest = digest,
            Kind = command.Kind,
            EntityId = entityId,
        });

        if (puesto is not null)
            db.Add(new TeamActivity { BusinessId = businessId, AccountId = accountId, OperationId = command.OperationId,
                Kind = command.Kind, EntityId = entityId, At = ahora });
        // SaveChangesAsync envía a PostgreSQL los cambios de existencias, Caja, comprobante y recibo.
        await db.SaveChangesAsync(ct);
        // CommitAsync confirma todos esos cambios juntos. Si algo falla antes de confirmar, se revierte la transacción.
        await transaction.CommitAsync(ct);
        return new CommandResult(command.OperationId, command.Kind, entityId);
    }

    // Resume el contenido de la solicitud en una huella. Sirve para detectar si alguien vuelve a usar el mismo identificador con otro contenido.
    internal static string Huella(CommerceCommand command)
    {
        // Los contratos anteriores mantienen sus huellas, incluso cuando se agregan campos opcionales.
        bool specialized = command.RetailProduct is not null || command.ApparelProduct is not null || command.EquipmentProduct is not null ||
            command.ExchangeLines is not null || command.Serial is not null || command.Release is not null ||
            command.Lines?.Any(x => x?.Measure is not null || x?.Serials is not null) == true;
        var timber = command.TimberProduct is not null || command.Lines?.Any(x => x?.Timber is not null || x?.OriginalLineId is not null) == true;
        bool extended = command.CosmeticProduct is not null || command.Containers is not null || command.StockQuantity is not null ||
            command.Lines?.Any(x => x?.Measure?.Loose is not null) == true;
        var actual = command.DetailProduct is not null || command.PartsProduct is not null || command.PrintingProduct is not null ||
            command.RetailProduct?.RollLength is not null ||
            command.Lines?.Any(x => x?.Printing is not null) == true ||
            command.ExchangeLines?.Any(x => x?.Printing is not null) == true;
        object? oldRetail = command.RetailProduct is { } retail ? new { retail.Unit, retail.BoxSize, retail.TrackLots, retail.Reorder } : null;
        var material = command.FurnitureProduct is not null || command.TileProduct is not null || command.CementProduct is not null ||
            command.Delivery is not null || command.Lines?.Any(x => x?.Tile is not null) == true ||
            command.ExchangeLines?.Any(x => x?.Tile is not null) == true;
        var service = command.ServiceProduct is not null || command.Work is not null || command.WorkLink is not null || command.WorkState is not null;
        var negotiated = command.Lines?.Any(x => x?.TimberRateManual == true || x?.TimberCostUnit is not null) == true;
        object serialized = service || negotiated || command.Variants is not null || command.Policy is not null || command.ExpectedCashMinor is not null ? command : material
            ? new
            {
                command.OperationId, command.Kind, command.EntityId, command.CustomerId, command.SourceId, command.Name,
                command.Code, command.Phone, command.Method, command.Note, command.AmountMinor, command.DiscountMinor, command.Active,
                command.Lines, command.TimberProduct, command.RetailProduct, command.ApparelProduct, command.EquipmentProduct,
                command.ExchangeLines, command.Serial, command.Release, command.CosmeticProduct, command.Containers, command.StockQuantity,
                command.DetailProduct, command.PartsProduct, command.PrintingProduct,
                command.FurnitureProduct, command.TileProduct, command.CementProduct, command.Delivery,
            }
            : actual
            ? new
            {
                command.OperationId, command.Kind, command.EntityId, command.CustomerId, command.SourceId, command.Name,
                command.Code, command.Phone, command.Method, command.Note, command.AmountMinor, command.DiscountMinor, command.Active,
                Lines = command.Lines?.Select(LineaEspecializada), command.TimberProduct, command.RetailProduct, command.ApparelProduct,
                command.EquipmentProduct, ExchangeLines = command.ExchangeLines?.Select(LineaEspecializada), command.Serial, command.Release,
                command.CosmeticProduct, command.Containers, command.StockQuantity, command.DetailProduct, command.PartsProduct, command.PrintingProduct,
            }
            : extended
            ? new
            {
                command.OperationId, command.Kind, command.EntityId, command.CustomerId, command.SourceId, command.Name,
                command.Code, command.Phone, command.Method, command.Note, command.AmountMinor, command.DiscountMinor, command.Active,
                Lines = command.Lines?.Select(AmpliarLinea), command.TimberProduct, RetailProduct = oldRetail, command.ApparelProduct,
                command.EquipmentProduct, ExchangeLines = command.ExchangeLines?.Select(AmpliarLinea), command.Serial, command.Release,
                command.CosmeticProduct, command.Containers, command.StockQuantity,
            }
            : specialized
            ? new
            {
                command.OperationId, command.Kind, command.EntityId, command.CustomerId, command.SourceId, command.Name,
                command.Code, command.Phone, command.Method, command.Note, command.AmountMinor, command.DiscountMinor, command.Active,
                Lines = command.Lines?.Select(LineaAnterior), command.TimberProduct, RetailProduct = oldRetail, command.ApparelProduct,
                command.EquipmentProduct, ExchangeLines = command.ExchangeLines?.Select(LineaAnterior), command.Serial, command.Release,
            }
            : timber
            ? new
            {
                command.OperationId, command.Kind, command.EntityId, command.CustomerId, command.SourceId, command.Name,
                command.Code, command.Phone, command.Method, command.Note, command.AmountMinor, command.DiscountMinor, command.Active,
                Lines = command.Lines?.Select(x => x is null ? null : new { x.ProductId, x.Quantity, x.UnitMinor, x.Restock, x.Timber, x.OriginalLineId }),
                command.TimberProduct,
            }
            : new
            {
                command.OperationId, command.Kind, command.EntityId, command.CustomerId, command.SourceId, command.Name,
                command.Code, command.Phone, command.Method, command.Note, command.AmountMinor, command.DiscountMinor,
                command.Active, Lines = command.Lines?.Select(x => x is null ? null : new { x.ProductId, x.Quantity, x.UnitMinor, x.Restock }),
            };
        return Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(serialized)));

        static object? LineaAnterior(CommandLine? line) => line is null ? null : new
        {
            line.ProductId, line.Quantity, line.UnitMinor, line.Restock, line.Timber, line.OriginalLineId,
            Measure = line.Measure is { } m ? new { m.Quantity, m.Unit, m.Lot, m.ExpiresOn } : null,
            line.Serials,
        };
        static object? AmpliarLinea(CommandLine? line) => line is null ? null : new
        {
            line.ProductId, line.Quantity, line.UnitMinor, line.Restock, line.Timber, line.OriginalLineId, line.Measure, line.Serials,
        };
        static object? LineaEspecializada(CommandLine? line) => line is null ? null : new
        {
            line.ProductId, line.Quantity, line.UnitMinor, line.Restock, line.Timber, line.OriginalLineId, line.Measure, line.Serials, line.Printing,
        };
    }
}
