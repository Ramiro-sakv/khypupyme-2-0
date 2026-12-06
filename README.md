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
| [Persistence/Migrations](server/KhypuPyme.Api/Persistence/Migrations) | Esquema relacional, migraciones y políticas de acceso a filas. |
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
El script crea `khypupyme2_dev` y `khypupyme2_test`, con un rol de migración y otro
de aplicación para cada una. Genera sus credenciales y las cifra para tu usuario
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
`127.0.0.1:5182`. Para arrancar con la base de pruebas y el puerto 5183,
ejecuta `.\scripts\Start-Api.ps1 -Database Test`.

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
verificar el total y confirmar. El historial permite abrir el comprobante no fiscal o descargar su PDF.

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

## Leer el backend en Visual Studio

Abre `server/KhypuPyme.Api` en el Explorador de soluciones. Los comentarios
`//` explican el papel del archivo y el motivo de las decisiones junto al código.
La sangría de cuatro espacios marca cada bloque dentro del anterior.

| Carpeta | Qué vas a encontrar |
| --- | --- |
| `Accounts` | Registro, ingreso, recuperación, códigos y autorización de clientes instalados. |
| `Businesses` | Negocios, rubros, preferencias y contexto que autoriza sus datos. |
| `Commerce` | Catálogo, Almacén, Caja, compras, ventas, fiados, comprobantes e informes. |
| `Timber`, `Retail`, `Services` | Reglas de madera, inventario especializado y órdenes de trabajo. |
| `Security` | Confirmación de identidad, auditoría y solicitudes de baja. |
| `Billing` | Planes, licencias y pagos de demostración de la app. |
| `Health`, `Hosting` | Diagnóstico de API y base, opciones de ejecución y tratamiento de errores. |
| `Persistence` | Correspondencia entre clases y tablas. Las migraciones registran los cambios que recibió el esquema. |
| `Properties` | `launchSettings.json` define el perfil Local, el puerto 5182 y el entorno de desarrollo. `launchBrowser: false` indica que no se abre el navegador automáticamente. |

Para seguir una venta, abre [Program.cs](server/KhypuPyme.Api/Program.cs) y busca
`MapCommerce`. Sigue [CommerceEndpoints.cs](server/KhypuPyme.Api/Commerce/CommerceEndpoints.cs)
hasta `ExecuteAsync` en [CommerceService.cs](server/KhypuPyme.Api/Commerce/CommerceService.cs).
La venta llega a `SellAsync` en [TradeOperations.cs](server/KhypuPyme.Api/Commerce/TradeOperations.cs).
Ahí puedes ver por qué se vuelve a comprobar el stock al confirmar y cómo se guarda el movimiento
junto con la venta. [CommerceModel.cs](server/KhypuPyme.Api/Commerce/CommerceModel.cs) conecta las configuraciones
por inventario, operaciones y rubros. Allí puedes ubicar las tablas. En pgAdmin, expande `khypupyme2_dev` → **Schemas** → `khypupyme` → **Tables**.

En `Persistence/Migrations`, `Up` aplica un cambio de esquema y `Down` describe su reversión.
El prefijo numérico indica el orden. Los archivos `*.Designer.cs` y `*ModelSnapshot.cs`
son generados por EF Core y describen el modelo. Para estudiar qué cambios se aplican, abre el
archivo de migración con el mismo nombre y sin `.Designer`.

`appsettings.json` define valores generales de configuración. `KhypuPyme.Api.csproj` declara
la versión de .NET y las dependencias, y `packages.lock.json` fija las versiones resueltas.

## Leer el frontend en Visual Studio

Abre `web/src`. Los archivos `.tsx` contienen componentes React y su estructura
visual. Los `.ts` reúnen tipos, peticiones y cálculos que usan esos componentes.
Los comentarios `//` explican las decisiones junto al código. En los archivos de
estilos, los comentarios `/* ... */` señalan qué ajuste controla cada zona.

| Archivo o carpeta | Dónde mirar |
| --- | --- |
| [main.tsx](web/src/main.tsx) y [App.tsx](web/src/App.tsx) | Montaje de React, carga de estilos y elección de la pantalla según la sesión. |
| `accounts` y `businesses` | Formularios de cuenta, selector, asistente y navegación del negocio activo. |
| `commerce` | Almacén, ficha, carrito, Caja, historial, informes y PDF. |
| `timber`, `retail` y `services` | Medidas, lotes, variantes, series y órdenes o citas. |
| `security` y `billing` | Confirmación de identidad, bajas, planes y pagos de demostración. |
| `ui` y estilos `.css` | Campos y botones compartidos, pestaña Revisar y ajustes para pantallas angostas. |
| `api` y `native` | Peticiones HTTP y adaptación al navegador, Android y Windows. |

Para seguir una venta, abre [TradePage.tsx](web/src/commerce/TradePage.tsx)
y busca `canSend`. El componente conoce el borrador, el importe y los resultados
de [stock.tsx](web/src/commerce/stock.tsx). Al confirmar, pasa el comando a
[CommerceContext.tsx](web/src/commerce/CommerceContext.tsx), que guarda la
solicitud local y la envía con [client.ts](web/src/api/client.ts). A partir de esa
petición sigue el recorrido del backend descrito arriba. [ReviewDock.tsx](web/src/ui/ReviewDock.tsx)
controla dónde aparece la revisión y dónde vuelve el foco al cerrarla.

`vite.config.ts` une las rutas locales de React con la API. `package.json` declara
las dependencias y comandos, `pnpm-lock.yaml` fija sus versiones y `tsconfig.json`
configura el análisis de TypeScript. [api/schema.d.ts](web/src/api/schema.d.ts) se
genera desde OpenAPI y declara cómo son las peticiones y respuestas de la API.
Lee primero los comentarios de `paths`, luego busca `CommerceCommand` y
`StockCheck`. `pnpm --dir web generate:api` conserva las notas de lectura que
define [generate-api.mjs](web/scripts/generate-api.mjs).
`android` y `src-tauri` empaquetan la interfaz para Android y Windows. Los
recursos gráficos están en `web/src/assets`.

## Dónde viven los scripts

| Carpeta | Responsabilidad |
| --- | --- |
| [scripts/dev](scripts/dev) | Arranque de la API y de la web compilada en Windows. |
| [scripts/db](scripts/db) | Bases locales, versiones del esquema, permisos y respaldos. |
| [scripts/tests](scripts/tests) | Pruebas por tema, recorridos del navegador y utilidades de prueba. |
| [scripts/pilot](scripts/pilot) | Preparación de datos ficticios e instaladores para el piloto. |

Los comandos habituales de PowerShell siguen disponibles directamente en `scripts`.
[Test-Block4.ps1](scripts/Test-Block4.ps1) acepta los mismos identificadores de
bloque. [scenarios.json](scripts/tests/scenarios.json) vincula esos identificadores
con los archivos de cada tema.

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

El recorrido de cuentas y negocios usa PostgreSQL real en la base de pruebas y un buzón temporal.
El puerto 5183 debe estar libre.

```powershell
.\scripts\Update-Database.ps1 -Database Test
.\scripts\Test-Block2.ps1
```

Para verificar el núcleo comercial en la base de pruebas, con el puerto 5183 libre:

```powershell
.\scripts\Update-Database.ps1 -Database Test -Configuration Release
.\scripts\Test-Block4.ps1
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

### Repetir la comprobación dirigida

Con Microsoft Edge instalado, la compilación web y .NET en Release completadas y el puerto 5183 libre, ejecuta:

```powershell
.\scripts\Update-Database.ps1 -Database Test -Configuration Release
$parcialTools = Join-Path $env:TEMP 'khypupyme-parcial1-tools'
npm install --prefix $parcialTools --no-save --no-package-lock --ignore-scripts playwright-core@1.62.1
$env:KHYPU_TEST_PLAYWRIGHT = Join-Path $parcialTools 'node_modules/playwright-core/index.mjs'
.\scripts\Test-Parcial1.ps1
```

El script registra una cuenta temporal, carga únicamente la ficha del ejemplo, abre Caja y registra la compra y la venta desde Edge. Verifica los saldos contra PostgreSQL, guarda el PDF desde el historial y exige un rechazo HTTP 409 al pedir más stock del disponible. Usa únicamente la base **khypupyme2_test** y retira la cuenta ficticia al final. Guarda el comprobante y el resultado en **artifacts/parcial1**.
