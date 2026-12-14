using KhypuPyme.Api.Caja;
using KhypuPyme.Api.Catalogo;
using KhypuPyme.Api.Clientes;
using KhypuPyme.Api.Comprobantes;
using KhypuPyme.Api.Fiados;
using KhypuPyme.Api.Informes;
using KhypuPyme.Api.Inventario;
using KhypuPyme.Api.Negocios;
using System.Net;
using System.Text.Json.Serialization;
using KhypuPyme.Api.Accounts;
using KhypuPyme.Api.Businesses;
using KhypuPyme.Api.Billing;
using KhypuPyme.Api.Commerce;
using KhypuPyme.Api.Health;
using KhypuPyme.Api.Persistence;
using KhypuPyme.Api.Timber;
using KhypuPyme.Api.Retail;
using KhypuPyme.Api.Security;
using KhypuPyme.Api.Hosting;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;

// Este archivo arranca la API. Estas opciones permiten realizar una tarea puntual de instalación y terminar antes de abrir el servidor HTTP.
var provisionClients = args.Contains("--register-native-clients", StringComparer.Ordinal);
var migrate = args.Contains("--migrate-pilot", StringComparer.Ordinal);
var builder = WebApplication.CreateBuilder(provisionClients || migrate ? [] : args);
// Las opciones de ejecución reúnen el entorno y la configuración. El perfil de piloto aplica controles extra cuando está habilitado.
var pilot = new OpcionesPiloto(builder.Configuration, builder.Environment);
if (pilot.Enabled)
{
    var hosts = pilot.AdditionalOrigin is { } additional ? $"{pilot.Origin.Host};{additional.Host}" : pilot.Origin.Host;
    builder.Configuration["AllowedHosts"] = hosts + ";localhost;127.0.0.1";
}
builder.Services.AddSingleton(pilot);
// Registra la presentación común de los errores HTTP. SafeErrors controla qué detalles se pueden devolver al navegador.
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<ErroresSeguros>();
builder.Logging.AddFilter("Microsoft.AspNetCore.Hosting.Diagnostics", LogLevel.Warning);
if (pilot.Enabled) builder.Logging.AddFilter("OpenIddict", LogLevel.Error);
builder.Services.AddHttpClient("pilot-mail", client => client.Timeout = TimeSpan.FromSeconds(15))
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
builder.Services.AddOpenApi();
builder.Services.ConfigureHttpJsonOptions(options => options.SerializerOptions.NumberHandling = JsonNumberHandling.Strict);

// La API obtiene de su configuración los datos para conectarse a PostgreSQL. Npgsql es el proveedor que EF Core usa para hablar con ese motor.
var connectionString = builder.Configuration.GetConnectionString("KhypuPyme");
if (migrate) OpcionesPiloto.ExigirBaseDatos(connectionString, application: false);
builder.Services.AddDbContext<KhypuPymeDbContext>(options => options.UseNpgsql(connectionString));
builder.RegistrarCuentas(pilot);
// La política CORS indica qué orígenes de los clientes instalados pueden llamar a esta API desde su interfaz web.
builder.Services.AddCors(options => options.AddPolicy("native", rule => rule
    .WithOrigins("https://localhost", "https://tauri.localhost")
    .WithMethods("GET", "POST", "PUT", "DELETE").WithHeaders("Authorization", "Content-Type")));
var renderProxy = pilot.Enabled && builder.Configuration.GetValue<bool>("Pilot:UseRenderProxy");
var loopbackProxy = pilot.Enabled && builder.Configuration.GetValue<bool>("Pilot:UseLoopbackProxy");
if (renderProxy && loopbackProxy)
    throw new InvalidOperationException("Selecciona un solo tipo de proxy para el piloto.");
if (renderProxy || loopbackProxy)
    builder.Services.Configure<ForwardedHeadersOptions>(options =>
    {
        options.ForwardedHeaders = ForwardedHeaders.XForwardedProto;
        options.KnownIPNetworks.Clear();
        options.KnownProxies.Clear();
        if (loopbackProxy)
        {
            // El túnel termina HTTPS en esta computadora. Solo su conexión local puede informar el protocolo externo.
            options.KnownProxies.Add(IPAddress.Loopback);
            options.KnownProxies.Add(IPAddress.IPv6Loopback);
            options.ForwardedHeaders |= ForwardedHeaders.XForwardedFor;
        }
    });
// Estos servicios se crean por ámbito de solicitud. Los que consultan o escriben datos pueden recibir el mismo DbContext durante esa petición.
builder.Services.AddScoped<AccesoNegocio>();
builder.Services.AddScoped<AccesoLicencia>();
builder.Services.AddScoped<BillingService>();
builder.Services.AddScoped<ProcesarOperacionComercial>();
builder.Services.AddScoped<ConsultarCaja>();
builder.Services.AddScoped<ConsultarCatalogo>();
builder.Services.AddScoped<ConsultarClientes>();
builder.Services.AddScoped<ConsultarComprobantes>();
builder.Services.AddScoped<ConsultarFiados>();
builder.Services.AddScoped<ConsultarInformes>();
builder.Services.AddScoped<ConsultarInicio>();
builder.Services.AddScoped<ConsultarMedidas>();
builder.Services.AddScoped<ConsultasTienda>();
builder.Services.AddScoped<ConsultarExistencias>();
builder.Services.AddScoped<GestionarPracticaMaderas>();
builder.Services.AddScoped<AprobacionesSeguridad>();
builder.Services.AddScoped<BajaNegocio>();
builder.Services.AddScoped<AccionesCuenta>();

// Una vez registradas las dependencias, se construye la aplicación y se decide si realiza una tarea puntual o atiende peticiones.
var app = builder.Build();
if (migrate)
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<KhypuPymeDbContext>().Database.MigrateAsync();
    return;
}
if (provisionClients)
{
    if (!pilot.Native) throw new InvalidOperationException("Habilita el perfil de piloto o desarrollo.");
    await AutorizacionNativa.RegistrarClientesAsync(app.Services, app.Configuration);
    return;
}

app.UsarSeguridadSolicitudes(pilot, renderProxy || loopbackProxy);
if (pilot.Enabled) await AutorizacionNativa.RegistrarClientesAsync(app.Services, app.Configuration);
// La canalización procesa cada petición antes de ejecutar su ruta. El orden importa, porque unas etapas necesitan el resultado de otras.
app.UseExceptionHandler();
if (app.Environment.WebRootFileProvider.GetFileInfo("index.html").Exists) { app.UseDefaultFiles(); app.UseStaticFiles(); }
app.UseRouting();
app.UseCors("native");
// Autenticación identifica a la cuenta. Después, autorización decide si puede usar la ruta y el servicio valida el negocio concreto.
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

if (app.Environment.IsDevelopment() && !app.Configuration.GetValue<bool>("LocalNetworkPilot"))
{
    // En desarrollo, OpenAPI describe las rutas y Swagger UI permite explorarlas desde el navegador.
    app.MapOpenApi();
    app.UseSwaggerUI(options =>
    {
        options.DocumentTitle = "API de KhypuPyme 2.0";
        options.SwaggerEndpoint("/openapi/v1.json", "KhypuPyme 2.0 · API v1");
        options.EnableFilter();
    });
}

// Cada módulo registra aquí sus rutas. Por ejemplo, MapearRutasComerciales expone las consultas de stock y los comandos de venta.
app.MapGroup("/api/v1/health").WithTags("Health").MapearRutasSalud();
app.MapearRutasCuenta();
app.MapearRutasNegocios();
app.MapearRutasPlanes();
app.MapearRutasComerciales();
app.MapearRutasSeguridad();
app.MapearPracticaMaderas();
app.MapearAutorizacionNativa();
// Inicia la escucha HTTP y mantiene la API atendiendo solicitudes hasta que se detenga el proceso.
app.Run();
