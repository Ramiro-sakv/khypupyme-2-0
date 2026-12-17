# KhypuPyme 2.0

[Entrar al piloto web](https://app.khypupyme.app/) · [Instalar en Windows](#instalación-en-windows) · [Probar una venta](#recorrido-de-abarrotes) · [Ver comprobaciones](https://github.com/Ramiro-sakv/khypupyme-2-0/actions/workflows/check.yml)

KhypuPyme reúne inventario, compras, ventas, Caja y comprobantes para micro y pequeños negocios bolivianos. Cada negocio mantiene sus propios registros. Una venta confirmada actualiza las existencias, el historial y, cuando se cobra en efectivo, la Caja. Los importes se muestran en bolivianos y las fechas comerciales usan la hora de Bolivia.

| Rubro | Qué cambia al trabajar |
| --- | --- |
| Abarrotes y minimercados | Compra por caja, venta por unidad y salida del lote vendible que vence primero. |
| Maderas y barracas | Saldos por medida y tarifas por pie tablar según el largo. |
| Ropa y calzado | Variantes de modelo, talla y color. |
| Electrónica | Seguimiento por serie y control de unidades en inspección. |
| Peluquería y belleza | Agenda, control de cruces horarios y cobro de la atención. |

## Qué versión abrir

| Entorno | Acceso y finalidad |
| --- | --- |
| Piloto público | [app.khypupyme.app](https://app.khypupyme.app/). Cloudflare Tunnel conecta el dominio con la API de la laptop. PostgreSQL también está en ese equipo. La disponibilidad depende de la laptop, su conexión y el túnel. |
| Desarrollo local | [127.0.0.1:5284](http://127.0.0.1:5284/) tras seguir la instalación. Usa la base local `khypupyme2_dev` y un buzón de desarrollo independiente del piloto. |
| Evaluación final | [Código evaluado · 17176ab](https://github.com/Ramiro-sakv/khypupyme-2-0/tree/17176ab60853b2284c3179805ccb301e7cb355d6). Los resultados del expediente corresponden a este corte. |

### Cambios posteriores a la evaluación

La [actualización 4134f09](https://github.com/Ramiro-sakv/khypupyme-2-0/commit/4134f09423b930bb6580459d0bb0008a74575691) incorporó tres mejoras en `main`:

- **Informes** avisa antes de consultar si las fechas están invertidas o se superan 366 días contando ambos extremos.
- **Mis negocios** permite reintentar una carga fallida conservando la búsqueda y la página.
- **Ayuda rápida** permite buscar respuestas sobre Caja, inventario, comprobantes y otras tareas frecuentes.

Actualizar GitHub y desplegar el piloto son pasos independientes. Para revisar estos cambios con certeza, compila la rama `main` localmente.

## Instalación en Windows

Usa el SDK .NET 10.0.403, Node.js 24 desde 24.12.0, pnpm 11.25.0 y PostgreSQL 18 con herramientas de línea de comandos. Comprueba que PostgreSQL esté iniciado en `127.0.0.1:5432`. Si ya tienes el repositorio, abre PowerShell en su raíz y omite la clonación.

```powershell
git clone https://github.com/Ramiro-sakv/khypupyme-2-0.git
Set-Location khypupyme-2-0
```

### Primera instalación

```powershell
dotnet tool restore
dotnet restore KhypuPyme.slnx --locked-mode
.\scripts\Initialize-Postgres.ps1
.\scripts\Update-Database.ps1
pnpm --dir web install --frozen-lockfile
```

En la preparación, escribe la contraseña de PostgreSQL en la terminal si se solicita.
El script crea `khypupyme2_dev`, con un rol de migración y otro
de aplicación. Genera sus credenciales y las cifra para tu usuario
de Windows en `%LOCALAPPDATA%\KhypuPyme2.0\postgres-local.json`.

### Compilar e iniciar en una terminal

```powershell
dotnet build KhypuPyme.slnx -c Release --no-restore
pnpm --dir web build
.\scripts\Start-Api.ps1 -Port 5284 -IncludeWeb
```

Abre [la aplicación](http://127.0.0.1:5284/). En los siguientes arranques basta la última línea si ya compilaste esa versión. Mantén la terminal abierta y usa Ctrl+C para detener la API. Tras actualizar el código, restaura las dependencias y vuelve a compilar. Si hay migraciones nuevas, respalda la base antes de ejecutar `.\scripts\Update-Database.ps1`.

Comprueba [la API](http://127.0.0.1:5284/api/v1/health/api) y [la conexión a PostgreSQL](http://127.0.0.1:5284/api/v1/health/database). Ambas deben devolver `available`. Si solo responde la primera, revisa el servicio PostgreSQL, las credenciales locales y las migraciones.

### Desarrollo con recarga de la interfaz

Como alternativa, ejecuta `.\scripts\Start-Api.ps1` en una terminal y `pnpm --dir web dev` en otra. Abre [Vite en el puerto 5282](http://127.0.0.1:5282/). Vite reenvía las solicitudes a la API en el puerto 5182 por defecto. Si configuraste `KHYPU_DEV_API_PORT` en `web/.env.development.local`, usa ese puerto para consultar la API.

## Ingreso y negocios

Para registrar una cuenta o recuperar la contraseña, solicita el código desde el portal.
En desarrollo, el mensaje se guarda en `%LOCALAPPDATA%\KhypuPyme2.0\mailbox`.
Abre el JSON más reciente para tu correo y copia los cinco dígitos al formulario.
El código tiene diez minutos de vigencia y la contraseña requiere al menos doce caracteres.

Después de ingresar, **Mis negocios** permite buscar, paginar y crear un negocio en tres pasos.
El último negocio seleccionado se abre al volver a ingresar. El rubro queda fijo desde el alta.

En el piloto, Resend gestiona los envíos de códigos a las direcciones admitidas. Mantén las claves de correo y las credenciales de PostgreSQL fuera del repositorio.

## Recorrido de abarrotes

Usa una cuenta de práctica local y una tienda de abarrotes nueva. Crea **Galletas de avena** con saldo cero, precio de venta de Bs 8 por unidad, cajas de 24 y control de lotes. Usa efectivo en todos los pasos.

| Paso | Operación | Resultado esperado |
| --- | --- | --- |
| 1 | Abrir Caja con Bs 1.000. | 0 unidades y Bs 1.000. |
| 2 | Comprar dos cajas a Bs 120 cada una. Usar una línea por lote, con vencimientos dentro de 6 y 28 días. | 48 unidades y Bs 760. |
| 3 | Vender cinco unidades a Bs 8. | Una venta por Bs 40, salida del primer lote, 43 unidades y Bs 800. |
| 4 | Registrar Bs 12 de limpieza y recargar. | 43 unidades, Bs 788 en Caja y una venta en Historial. |
| 5 | Pedir 44 unidades del mismo producto. | Falta una. La confirmación queda bloqueada y los saldos se conservan. |

**Caja y resultado estimado.** El efectivo esperado es Bs 788. Cada unidad costó Bs 5. Al descontar de la venta los Bs 25 de costo de las cinco unidades y los Bs 12 de gasto, el resultado estimado es Bs 3.

## Núcleo comercial

Desde Inicio, abre caja para operar con efectivo, crea un producto en Catálogo y registra una compra
para darle existencias. En Ventas, añade productos y abre **Revisar** para elegir cliente y forma de pago,
verificar el total y confirmar. Desde la confirmación o el historial puedes abrir **Imprimir comprobante** o **Guardar PDF**.

En **Configuración → Impresión de comprobantes** se guarda por negocio el formato de esta caja.
La vista previa permite seleccionar rollo o A4 y añadir una copia para el negocio. Selecciona el mismo
ancho de papel en la impresora. Un nuevo intento usa el mismo comprobante confirmado.

En una compra confirmada, el titular puede adjuntar el PDF y el XML del proveedor, hasta 2 MB por archivo.
Para habilitar este apartado en una instalación existente, aplica la migración y los permisos con
`scripts/Update-Database.ps1` para el entorno que corresponda. La impresión de mostrador genera comprobantes no fiscales.

Si una operación queda incierta, usa **Consultar estado**. La app conserva su solicitud original
y permite reintentar cuando el servidor todavía no la registra.

### Google y clientes instalados

**Continuar con Google** se habilita cuando el servidor recibe `Google__ClientId` y
`Google__ClientSecret`. Para probar desde la web local, registra
`http://127.0.0.1:5282/signin-google` como URL de retorno si usas Vite. Para el arranque integrado usa el mismo origen de la web con la ruta `/signin-google`.
Una cuenta existente con el mismo correo debe ingresar y usar **Vincular Google**.

La actualización local de la base registra `khypupyme-windows` y `khypupyme-android`.
El navegador autoriza en `/connect/authorize`. El cliente intercambia el código en
`/connect/token` mediante PKCE S256, conserva el token en el almacenamiento protegido
de su plataforma y puede revocarlo en `/connect/revoke`. Windows usa
`http://127.0.0.1:43823/callback`. El retorno Android de desarrollo es
`bo.khypupyme.app:/oauth/callback`, configurable con `NativeAuth__AndroidRedirectUri`.
Los tokens de este flujo local usan claves efímeras y requieren un nuevo ingreso tras reiniciar la API.
En instalaciones alojadas se deben verificar las claves persistentes, el retorno y el almacenamiento protegido de cada cliente.

## Leer el código en Visual Studio

Abre `KhypuPyme.slnx`. El código C# queda en `server/KhypuPyme.Api` y los componentes React en `web/src`. El [mapa técnico](docs/ARQUITECTURA.md) muestra dónde seguir una venta desde el carrito hasta PostgreSQL y el [mapa de rubros](docs/OPERACION-POR-RUBRO.md) indica dónde se aplican las reglas de cada perfil.

- [Program.cs](server/KhypuPyme.Api/Program.cs) registra servicios, seguridad y rutas. [launchSettings.json](server/KhypuPyme.Api/Properties/launchSettings.json) define el puerto 5182 para el perfil Local. El script de arranque también admite un puerto explícito.
- [KhypuPymeDbContext.cs](server/KhypuPyme.Api/Infraestructura/Persistencia/KhypuPymeDbContext.cs) conecta el código con los mapeos. En `Infraestructura/Persistencia/Migrations`, `Up` aplica el cambio y `Down` describe su reversión. Las clases auxiliares `*.Designer.cs` y el snapshot describen el modelo para EF Core. En pgAdmin, expande `khypupyme2_dev` → **Schemas** → `khypupyme` → **Tables**.
- [Aplicacion.tsx](web/src/Aplicacion.tsx) decide la pantalla según la sesión. [EspacioNegocio.tsx](web/src/negocios/EspacioNegocio.tsx) reúne el Inicio y la navegación de cada negocio. [PanelRevision.tsx](web/src/interfaz/PanelRevision.tsx) presenta el panel Revisar y restituye el foco al cerrarlo.
- [schema.d.ts](web/src/api/schema.d.ts) describe las peticiones y respuestas a partir de OpenAPI. Para regenerarlo, compila .NET y ejecuta `pnpm --dir web generate:api`. `web/android` usa Capacitor y `web/src-tauri` usa Tauri para empaquetar esta misma interfaz.

## Dónde viven los scripts

| Carpeta | Responsabilidad |
| --- | --- |
| [scripts/dev](scripts/dev) | Arranque de la API y de la web compilada en Windows. |
| [scripts/db](scripts/db) | Bases locales, versiones del esquema, permisos y respaldos. |
| [scripts/pilot](scripts/pilot) | Preparación de datos ficticios e instaladores para el piloto. |

Los comandos de arranque, base de datos e instaladores están disponibles directamente en `scripts`.

## Comprobar

- `GET /api/v1/health/api` verifica que la API responde.
- `GET /api/v1/health/database` verifica el acceso a PostgreSQL y al esquema migrado.
- `GET /openapi/v1.json` sirve el contrato en el perfil de desarrollo de la API.
- Swagger UI ([arranque integrado](http://127.0.0.1:5284/swagger/) o [API separada](http://127.0.0.1:5182/swagger/)) muestra el contrato y permite probar rutas en desarrollo. Para empezar, abre **Health**, elige una ruta **GET** y pulsa **Try it out** y **Execute**.
- `& 'C:\Program Files\PostgreSQL\18\bin\pg_isready.exe' -h 127.0.0.1 -p 5432` comprueba PostgreSQL directamente.

Si cambia el contrato, compila y regenera los tipos de TypeScript.

```powershell
dotnet build KhypuPyme.slnx
pnpm --dir web generate:api
pnpm --dir web lint
pnpm --dir web typecheck
pnpm --dir web build
```

Alcance y referencia en [PLAN.md](PLAN.md). Resultados en [PROGRESO.md](PROGRESO.md).

## Arquitectura y operación

La API es un monolito modular. React y TypeScript envían solicitudes a ASP.NET Core. EF Core y Npgsql permiten al servidor guardar en PostgreSQL los cambios de una operación dentro de una transacción.

Para seguir una venta, abre [las rutas comerciales](server/KhypuPyme.Api/Operaciones/RutasComerciales.cs), [el procesamiento de la solicitud](server/KhypuPyme.Api/Operaciones/EjecutarOperacion.cs) y [el registro de venta](server/KhypuPyme.Api/Ventas/RegistrarVenta.cs). Las [reglas por rubro](server/KhypuPyme.Api/Rubros) resuelven medidas, lotes, variantes y series.

El [arranque del piloto de la laptop](scripts/pilot/Start-Laptop.ps1) requiere una instalación publicada y configuración cifrada del operador. [PILOTO.md](PILOTO.md) conserva instrucciones de empaquetado y del despliegue alternativo con Render. Para el piloto público actual se utiliza Cloudflare Tunnel.

## Referencias históricas

### Primer parcial · Sicomoro

[Versión del primer parcial](https://github.com/Ramiro-sakv/khypupyme-2-0/tree/parcial1-khypupyme2-v1) · [Casos CA-01 y CA-02](docs/PARCIAL1.md)

1. Registra una cuenta nueva con un correo terminado en **@example.test**. Usa el código del buzón local, ingresa y crea **Sicomoro · Demostración** con rubro **Maderas y barraca** y medidas en pulgadas y pies. Activa la prueba desde el plan.
2. Abre Caja con **Bs 1.000**. En Inventario → Catálogo, crea **Tabla seca**, especie **Pino**, con tarifas de **Bs 8**, **Bs 9** y **Bs 10** por pie tablar según el largo. Puedes dejar el código vacío para que se genere.
3. En Compras, añade Tabla seca. Indica largo **10 pies**, espesor **2 pulgadas**, anchos **10x6** y costo **Bs 5 por pie tablar**. Pulsa **Revisar compra**, elige efectivo, marca la revisión del importe y confirma **Bs 500**. Quedan 10 piezas y **Bs 500** en Caja.
4. En Ventas, elige Tabla seca y **Elegir medida disponible**. Selecciona la medida y cambia la cantidad a **2**. Revisa y confirma **Bs 200** en efectivo. Recarga, abre el historial de ventas y descarga el PDF de esa venta. Comprueba **8 piezas** en Almacén y **Bs 700** en Caja.
5. Abre otra venta para la misma medida y solicita **9**. Verifica **Pedido 9 · Disponible 8 · Faltan 1** y abre **Revisar venta**. La confirmación debe quedar deshabilitada. Al volver a consultar Almacén, Caja e historial deben quedar ocho piezas, Bs 700 y una sola venta.

Para consultar cómo se ejecutó la comprobación automatizada del parcial, revisa la [versión archivada del procedimiento](https://github.com/Ramiro-sakv/khypupyme-2-0/blob/29a72e19a8bdd8085d59bc411633d65da92dc3e3/README.md#repetir-la-comprobaci%C3%B3n-dirigida).
