# KhypuPyme 2.0

Una aplicación de control operativo para micro y pequeños negocios bolivianos. Cada espacio registra sus propias ventas, existencias, Caja y comprobantes. El rubro determina cómo se capturan los productos o servicios y cómo se comprueba su disponibilidad.

| Caso | Recorrido de ejemplo |
|---|---|
| Maderas y barraca | Comprar y vender por largo, espesor y ancho, con precio por pie tablar. Confirmar que el faltante de una medida detiene la venta. |
| Abarrotes y minimercado | Recibir cajas, vender unidades y usar primero el lote vendible que vence antes. |
| Peluquería y belleza | Reservar una atención, resolver cruces de horario y cobrar la cita una sola vez. |

Esta versión permite ejecutar una demostración local con datos ficticios. Usa ASP.NET Core sobre .NET 10, React con TypeScript y PostgreSQL 18.

**Para la defensa:** [Abrir la demostración](#abrir-la-demostración-en-una-instalación-local) · [Repetir los casos](#cargar-datos-ficticios-y-repetir-los-casos) · [Ver los resultados](docs/PARCIAL1.md)

## Organización del código

| Carpeta | Responsabilidad |
|---|---|
| [web/src](web/src) | Selector de negocios, pantallas, carrito, consulta de disponibilidad y regeneración de PDF. |
| [server/KhypuPyme.Api](server/KhypuPyme.Api) | Identidad, acceso por negocio, reglas de cada operación y API. |
| [Migraciones PostgreSQL](server/KhypuPyme.Api/Infraestructura/Persistencia/Migrations) | Esquema relacional, migraciones y políticas de acceso a filas. |
| [scripts](scripts) | Preparación de PostgreSQL, arranque local y verificaciones con cuentas ficticias. |

La evolución funcional está en [PROGRESO.md](PROGRESO.md) y el estudio de los flujos en [Operación por rubro](docs/OPERACION-POR-RUBRO.md). El contexto de la primera versión se conserva en el [repositorio anterior](https://github.com/Ramiro-sakv/khypupyme-app/tree/5147dfd).
Para los instaladores privados y la conexión de Render con PostgreSQL en la PC, consulta [PILOTO.md](PILOTO.md).


Consulta [Arquitectura y mantenimiento](docs/ARQUITECTURA.md) para comparar la
estructura con otros proyectos, ubicar cambios por carpeta y preparar un respaldo cifrado.

## Preparación en Windows

Requiere el SDK .NET 10.0.403, Node.js 24, pnpm 11.25.0 y PostgreSQL 18
con las herramientas de línea de comandos. El servidor local se conecta a
`127.0.0.1:5432`. Desde la raíz del proyecto, ejecuta en PowerShell:

```powershell
dotnet tool restore
dotnet restore KhypuPyme.slnx --locked-mode
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Initialize-Postgres.ps1
.\scripts\Update-Database.ps1
pnpm --dir web install --frozen-lockfile
```

En la preparación, escribe la contraseña de PostgreSQL en la terminal si se solicita.
El script crea `khypupyme2_dev`, con un rol de migración y otro
de aplicación. Genera sus credenciales y las cifra para tu usuario
de Windows en `%LOCALAPPDATA%\KhypuPyme2.0\postgres-local.json`.

## Arrancar

Abre dos terminales en la raíz:

```powershell
# Terminal 1
.\scripts\Start-Api.ps1
```

```powershell
# Terminal 2
pnpm --dir web dev
```

Abre [KhypuPyme 2.0](http://127.0.0.1:5282/). La API de desarrollo usa
`127.0.0.1:5182` y se conecta a `khypupyme2_dev`.

## Ingreso y negocios

Para registrar una cuenta o recuperar la contraseña, solicita el código desde el portal.
En desarrollo, el mensaje se guarda en `%LOCALAPPDATA%\KhypuPyme2.0\mailbox`.
Abre el JSON más reciente para tu correo y copia los cinco dígitos al formulario.
El código tiene diez minutos de vigencia y la contraseña requiere al menos doce caracteres.

Después de ingresar, **Mis negocios** permite buscar, paginar y crear un negocio en tres pasos.
El último negocio seleccionado se abre al volver a ingresar. El rubro queda fijo desde el alta.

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
`http://127.0.0.1:5282/signin-google` como URL de retorno en el cliente OAuth de Google.
Una cuenta existente con el mismo correo debe ingresar y usar **Vincular Google**.

La actualización local de la base registra `khypupyme-windows` y `khypupyme-android`.
El navegador autoriza en `/connect/authorize`. El cliente intercambia el código en
`/connect/token` mediante PKCE S256, conserva el token en el almacenamiento protegido
de su plataforma y puede revocarlo en `/connect/revoke`. Windows usa
`http://127.0.0.1:43823/callback`. El retorno Android de desarrollo es
`bo.khypupyme.app:/oauth/callback`, configurable con `NativeAuth__AndroidRedirectUri`.
Los tokens de este flujo local usan claves efímeras y requieren un nuevo ingreso tras reiniciar la API.
El piloto alojado requerirá claves persistentes y verificar el retorno y el almacenamiento en cada instalador.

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
- [Swagger UI](http://127.0.0.1:5182/swagger/) muestra el contrato y permite probar rutas en desarrollo. Para empezar, abre **Health**, elige una ruta **GET** y pulsa **Try it out** y **Execute**.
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

## Primer parcial de Práctica Interna

La entrega está identificada por la etiqueta [parcial1-khypupyme2-v1](https://github.com/Ramiro-sakv/khypupyme-2-0/tree/parcial1-khypupyme2-v1). El [registro de verificación](docs/PARCIAL1.md) relaciona los criterios del parcial con el dossier y el código.

### Abrir la demostración en una instalación local

Completa la preparación de Windows de arriba. Las credenciales y el buzón se generan en tu equipo. Ejecuta en PowerShell:

```powershell
dotnet build KhypuPyme.slnx -c Release --no-restore
pnpm --dir web build
.\scripts\Start-Api.ps1 -Port 5284 -IncludeWeb
```

Abre [KhypuPyme 2.0 en el puerto 5284](http://127.0.0.1:5284/). Si quieres comprobar la conexión, visita [Estado de PostgreSQL](http://127.0.0.1:5284/api/v1/health/database) y busca el estado **available**. Si el puerto está ocupado, elige otro puerto libre y usa la nueva dirección. Mantén abierta la terminal mientras usas la app y pulsa Ctrl+C al terminar.

### Cargar datos ficticios y repetir los casos

1. Registra una cuenta nueva con un correo terminado en **@example.test**. Usa el código del buzón local, ingresa y crea **Sicomoro · Demostración** con rubro **Maderas y barraca** y medidas en pulgadas y pies. Activa la prueba desde el plan.
2. Abre Caja con **Bs 1.000**. En Inventario → Catálogo, crea **Tabla seca**, especie **Pino**, con tarifas de **Bs 8**, **Bs 9** y **Bs 10** por pie tablar según el largo. Puedes dejar el código vacío para que se genere.
3. En Compras, añade Tabla seca. Indica largo **10 pies**, espesor **2 pulgadas**, anchos **10x6** y costo **Bs 5 por pie tablar**. Pulsa **Revisar compra**, elige efectivo, marca la revisión del importe y confirma **Bs 500**. Quedan 10 piezas y **Bs 500** en Caja.
4. En Ventas, elige Tabla seca y **Elegir medida disponible**. Selecciona la medida y cambia la cantidad a **2**. Revisa y confirma **Bs 200** en efectivo. Recarga, abre el historial de ventas y descarga el PDF de esa venta. Comprueba **8 piezas** en Almacén y **Bs 700** en Caja.
5. Abre otra venta para la misma medida y solicita **9**. Verifica **Pedido 9 · Disponible 8 · Faltan 1** y abre **Revisar venta**. La confirmación debe quedar deshabilitada. Al volver a consultar Almacén, Caja e historial deben quedar ocho piezas, Bs 700 y una sola venta.

Para consultar cómo se ejecutó la comprobación automatizada del parcial, revisa la [versión archivada del procedimiento](https://github.com/Ramiro-sakv/khypupyme-2-0/blob/29a72e19a8bdd8085d59bc411633d65da92dc3e3/README.md#repetir-la-comprobaci%C3%B3n-dirigida).
