using KhypuPyme.Api.Comprobantes;
using System.Text.Json;
using KhypuPyme.Api.Commerce;
using Microsoft.EntityFrameworkCore;
using static KhypuPyme.Api.Commerce.ReglasComerciales;

// Este servicio cambia una cita u orden según las reglas de su rubro y usa el flujo de ventas para registrar el cobro.
namespace KhypuPyme.Api.Services;

internal sealed class OperacionesTrabajo(TransaccionComercial work)
{
    public static bool Supports(string industry) => industry is "beauty" or "cleaning" or "professional" or "repair" or "crafts";

    // Valida datos y agenda antes de crear o editar. Una revisión obsoleta o un horario en conflicto impiden guardar.
    public async Task<Guid> SaveAsync()
    {
        var industry = work.Business.Industry;
        var entrada = work.Command.Work;
        if (!Supports(industry) || entrada is null)
            throw new ErrorComercial("Indica los datos de la cita u orden de este rubro.");
        var editing = work.Command.WorkLink is not null;
        if (work.Command.CustomerId is not Guid customerId) throw new ErrorComercial("Elige un cliente registrado.");
        var cliente = await work.ConsultarClienteAsync(customerId);
        var fila = editing ? await LoadAsync(work.Command.WorkLink) :
            new WorkItem { BusinessId = work.Business.Id, Id = work.Command.OperationId, Industry = industry, Title = "", DetailsJson = "{}",
                State = industry == "repair" ? "received" : "scheduled" };
        if (fila.State is "attended" or "delivered" or "no-show" or "cancelled" || fila.SaleId is not null)
            throw new ErrorComercial("Este registro ya está atendido, cerrado o cobrado.", 409);
        if (entrada.Day == default || (entrada.Day < work.Today && (!editing || fila.Day != entrada.Day)))
            throw new ErrorComercial("Indica una fecha desde hoy.");
        if (fila.ReceiptId is not null && fila.CustomerId != cliente.Id)
            throw new ErrorComercial("La recepción ya tiene un cliente confirmado.", 409);
        if (entrada.ServiceId is Guid service)
        {
            var producto = await work.ConsultarProductoAsync(service);
            if (!producto.IsService || (!producto.Active && service != fila.ServiceId))
                throw new ErrorComercial("Elige un servicio activo del catálogo.");
        }

        if (industry == "beauty")
        {
            if (entrada.ServiceId is null || entrada.StartMinute is not int start || start is < 0 or > 1439 ||
                entrada.Duration is not int duration || duration is < 5 or > 720 || start + duration > 1440)
                throw new ErrorComercial("Elige un servicio y una duración de 5 a 720 minutos dentro del mismo día.");
            if (await work.Db.Set<WorkItem>().AnyAsync(x => x.BusinessId == work.Business.Id && x.Industry == "beauty" &&
                x.Day == entrada.Day && x.Id != fila.Id && x.State != "no-show" && x.State != "cancelled" && x.StartMinute < start + duration &&
                x.StartMinute + x.Duration > start, work.Ct))
                throw new ErrorComercial("Ese horario se cruza con otra cita. Elige otra hora o reprograma la cita existente.", 409);
        }
        else if (entrada.StartMinute is not null || entrada.Duration is not null)
            throw new ErrorComercial("La duración por horario corresponde a la agenda de peluquería.");

        var details = ValidarDetalles(industry, entrada.Details ?? new(), fila) with { StatusNote = WorkDetails.Read(fila.DetailsJson).StatusNote };
        fila.Title = Text(entrada.Title, 100, "el nombre del trabajo o cita", true);
        fila.Day = entrada.Day;
        fila.StartMinute = entrada.StartMinute;
        fila.Duration = entrada.Duration;
        fila.CustomerId = cliente.Id;
        fila.ServiceId = entrada.ServiceId;
        fila.Address = industry == "cleaning" ? Text(entrada.Address, 240, "la dirección del trabajo", true) : null;
        if (fila.State is not ("received" or "diagnosed" or "scheduled") && entrada.BudgetMinor != fila.BudgetMinor)
            throw new ErrorComercial("El presupuesto ya quedó aprobado o el trabajo está en curso.", 409);
        fila.BudgetMinor = entrada.BudgetMinor is long budget ? Money(budget, "un presupuesto válido") : null;
        fila.DetailsJson = JsonSerializer.Serialize(details);
        fila.Revision++;
        if (!editing) work.Db.Add(fila);
        return fila.Id;
    }

    // El estado actual determina a qué estado se permite avanzar. Así una orden sigue su recorrido y se evita saltar pasos.
    public async Task<Guid> CambiarEstadoAsync()
    {
        var fila = await LoadAsync(work.Command.WorkLink);
        var siguiente = work.Command.WorkState;
        bool allowed = (fila.Industry, fila.State, next: siguiente) switch
        {
            ("beauty", "scheduled", "attended" or "no-show") => fila.Day <= work.Today,
            ("beauty", "scheduled", "cancelled") => true,
            ("repair", "working", "waiting-parts") or ("repair", "waiting-parts", "working") => true,
            ("repair", "received", "diagnosed") => !string.IsNullOrWhiteSpace(WorkDetails.Read(fila.DetailsJson).Diagnosis),
            ("repair", "diagnosed", "approved") or ("professional", "scheduled", "approved") => fila.BudgetMinor is not null,
            ("repair" or "professional", "approved", "working") => true,
            ("cleaning" or "crafts", "scheduled", "working") => true,
            (_, "working", "ready") or (_, "ready", "delivered") => true,
            _ => false,
        };
        if (!allowed) throw new ErrorComercial("Revisa el estado, la fecha y los datos del paso. Para aprobar, guarda primero el presupuesto.", 409);
        if (siguiente is "waiting-parts" or "cancelled" || fila.State == "waiting-parts")
        {
            var nota = siguiente is "waiting-parts" or "cancelled"
                ? Text(work.Command.Note, 240, siguiente == "waiting-parts" ? "el repuesto pendiente" : "el motivo de cancelación", true)
                : null;
            fila.DetailsJson = JsonSerializer.Serialize(WorkDetails.Read(fila.DetailsJson) with { StatusNote = nota });
        }
        fila.State = siguiente!;
        if (siguiente == "delivered") fila.DeliveredOn = work.Today;
        fila.Revision++;
        return fila.Id;
    }

    // Emite la constancia de recepción del equipo que entra al taller antes de realizar el trabajo.
    public async Task<Guid> RecibirAsync()
    {
        var fila = await LoadAsync(work.Command.WorkLink);
        if (fila.Industry != "repair") throw new ErrorComercial("La constancia corresponde a una recepción de taller.");
        if (fila.ReceiptId is Guid confirmed) return confirmed;
        var details = WorkDetails.Read(fila.DetailsJson);
        var cliente = await work.ConsultarClienteAsync(fila.CustomerId);
        var asiento = await work.PrepararComprobanteAsync("REC");
        asiento.CustomerId = cliente.Id;
        asiento.CustomerName = cliente.Name;
        asiento.Note = string.Join("\n", fila.Title, "Equipo: " + details.Equipment,
            "Accesorios recibidos: " + (string.IsNullOrEmpty(details.Accessories) ? "Ninguno declarado" : details.Accessories),
            "Falla declarada: " + details.Fault);
        fila.ReceiptId = asiento.Id;
        fila.Revision++;
        return asiento.Id;
    }

    // Registra una constancia de la orden, con datos propios del rubro que se conservarán en el comprobante.
    public async Task<Guid> EmitirComprobanteAsync()
    {
        var fila = await LoadAsync(work.Command.WorkLink);
        if (fila.Industry is "beauty" or "repair")
            throw new ErrorComercial("La constancia de trabajo corresponde a una orden de limpieza, servicios profesionales o artesanía.");
        var cliente = await work.ConsultarClienteAsync(fila.CustomerId);
        var details = WorkDetails.Read(fila.DetailsJson);
        var asiento = await work.PrepararComprobanteAsync("ORD");
        asiento.CustomerId = cliente.Id;
        asiento.CustomerName = cliente.Name;
        asiento.SourceId = fila.SaleId;
        asiento.Note = string.Join("\n", new[] {
            fila.Title, "Fecha comprometida: " + fila.Day.ToString("dd/MM/yyyy"),
            fila.Address is null ? null : "Dirección: " + fila.Address,
            fila.DeliveredOn is DateOnly delivered ? "Entregada el " + delivered.ToString("dd/MM/yyyy") : null,
            fila.Industry switch {
                "cleaning" => "Tareas: " + details.Tasks,
                "professional" => "Entregables: " + details.Deliverables,
                "crafts" => "Especificaciones: " + details.Specifications,
                _ => null,
            },
        }.OfType<string>());
        return asiento.Id;
    }

    // Liga la venta al trabajo dentro de la misma transacción. Valida estado, cliente y servicio y evita un segundo cobro.
    public async Task VincularVentaAsync(Entry sale, CommandLine[] lines)
    {
        if (work.Command.WorkLink is null) return;
        var fila = await LoadAsync(work.Command.WorkLink, billing: true);
        if (fila.State is not ("attended" or "ready" or "delivered"))
            throw new ErrorComercial("Marca la cita como atendida o la orden como lista antes de cobrar.", 409);
        if (sale.CustomerId != fila.CustomerId)
            throw new ErrorComercial("La venta vinculada debe usar el cliente de la cita u orden.");
        if (fila.ServiceId is Guid service && lines.Where(line => line.ProductId == service).Sum(line => line.Quantity) != 1)
            throw new ErrorComercial("Incluye exactamente una unidad del servicio de la cita u orden antes de confirmar.");
        fila.SaleId = sale.Id;
        fila.Revision++;
    }

    // Busca la orden del negocio y verifica su revisión. Si cambió, la pantalla debe abrirla de nuevo antes de actuar.
    private async Task<WorkItem> LoadAsync(WorkRevision? link, bool billing = false)
    {
        if (link is null) throw new ErrorComercial("Elige una cita u orden.");
        var fila = await work.Db.Set<WorkItem>().FindAsync([work.Business.Id, link.Id], work.Ct)
            ?? throw new ErrorComercial("La cita u orden no está disponible en este negocio.", 404);
        if (fila.Industry != work.Business.Industry) throw new ErrorComercial("La orden no corresponde al rubro.");
        if (billing && fila.SaleId is not null)
            throw new ErrorComercial("Este trabajo ya tiene una venta vinculada. Abre el comprobante original.", 409);
        if (fila.Revision != link.Revision)
            throw new ErrorComercial("El registro cambió. Vuelve a abrirlo para consultar su estado y la venta vinculada.", 409);
        return fila;
    }

    private static WorkDetails ValidarDetalles(string industry, WorkDetails details, WorkItem row)
    {
        var saved = WorkDetails.Read(row.DetailsJson);
        return industry switch
        {
            "cleaning" => new(Tasks: Text(details.Tasks, 600, "las tareas del trabajo", true),
                PlannedMaterials: Text(details.PlannedMaterials, 600, "los materiales previstos"),
                UsedMaterials: Text(details.UsedMaterials, 600, "los materiales utilizados"),
                BillableMaterials: Text(details.BillableMaterials ?? saved.BillableMaterials, 600, "los materiales a cobrar"),
                InternalMaterials: Text(details.InternalMaterials ?? saved.InternalMaterials, 600, "los materiales de consumo interno")),
            "professional" => new(Deliverables: Text(details.Deliverables, 600, "los entregables", true)),
            "repair" => new(Equipment: row.ReceiptId is null ? Text(details.Equipment, 160, "el equipo recibido", true) : saved.Equipment,
                Accessories: row.ReceiptId is null ? Text(details.Accessories, 240, "los accesorios recibidos") : saved.Accessories,
                Fault: row.ReceiptId is null ? Text(details.Fault, 500, "la falla declarada", true) : saved.Fault,
                Diagnosis: Text(details.Diagnosis, 600, "el diagnóstico", row.State is not "received")),
            "crafts" => new(Specifications: Text(details.Specifications, 600, "las especificaciones del encargo", true)),
            _ => new(),
        };
    }
}
