# Arquitectura y mantenimiento de KhypuPyme 2.0

KhypuPyme usa una interfaz React y TypeScript, una API ASP.NET Core en C# y PostgreSQL. El servidor es un **monolito modular**. Se ejecuta como una sola API y comparte la transacción de base de datos cuando una venta cambia existencias, Caja y comprobantes.

## Comparación con proyectos de referencia

| Referencia | Cómo se organiza | Qué hacemos en KhypuPyme |
| --- | --- | --- |
| InvenTree | El sistema de inventario separa el backend, la API REST y la interfaz. Mantiene documentación de instalación y operación. | `server` y `web` tienen entradas y dependencias propias. React consume la API. Conservamos controles especializados de medidas, lotes, variantes y series dentro de los módulos de rubro. |
| eShopOnWeb, ejemplo de Microsoft | Despliega ASP.NET como una aplicación y divide presentación, núcleo de negocio, infraestructura y pruebas en proyectos. | Separamos rutas, operaciones, consultas y persistencia por responsabilidad dentro del proyecto de la API. Algunas operaciones siguen usando EF Core directamente. Separar cálculos puros en bibliotecas tiene sentido cuando necesitan reutilizarse o probarse de forma independiente. |
| Documentación de GitHub Actions y NuGet | Define trabajos automáticos para compilar, verificar dependencias y proteger la cadena de suministro. | El workflow de revisión usa permisos de solo lectura. Verifica las dependencias fijadas, OpenAPI, compilaciones, lint, tipos y secretos en Git. Las pruebas comerciales de PostgreSQL siguen un recorrido aislado en Windows. |

Fuentes [Arquitectura de InvenTree](https://docs.inventree.org/en/latest/develop/architecture/), [arquitectura de eShopOnWeb](https://github.com/dotnet-architecture/eShopOnWeb/wiki/Architecture), [uso seguro de GitHub Actions](https://docs.github.com/en/actions/reference/security/secure-use) y [auditoría de NuGet](https://learn.microsoft.com/en-us/nuget/concepts/auditing-packages).

## Complementos y operación

- **Inventario y rubros.** InvenTree ofrece un sistema de plugins y trabajadores en segundo plano. En KhypuPyme, los rubros son módulos del mismo servidor. Una venta conserva una sola transacción con stock, Caja y comprobante. Los procesos en segundo plano, como notificaciones o informes pesados, se pueden evaluar cuando exista una tarea que interrumpa el trabajo. [Arquitectura de InvenTree](https://docs.inventree.org/en/latest/develop/architecture/)
- **Contrato y persistencia.** Swagger UI permite inspeccionar las rutas en desarrollo. OpenAPI genera los tipos de React y las migraciones de EF Core versionan PostgreSQL. Las pruebas de dos cuentas comprueban la autorización y las políticas por fila.
- **Pruebas y distribución.** El repositorio conserva recorridos para ventas, existencias, correcciones y otros flujos. Android y Windows comparten la interfaz de React y tienen su empaquetado propio. Cada instalador requiere verificar los flujos en su dispositivo antes de publicarlo.
- **Operación y soporte.** Hay rutas separadas para comprobar API y base, errores con una referencia de diagnóstico y auditoría de correcciones. Una instalación compartida necesitará verificar red, dominio, respaldos periódicos y acceso a los registros técnicos.

## Mapa de carpetas

| Tarea | API C# en `server/KhypuPyme.Api` | React en `web/src` |
| --- | --- | --- |
| Registrar, revisar o recuperar una operación | `Ventas`, `Compras`, `Devoluciones` y `Operaciones` | `operaciones` comparte carrito, borradores y revisión entre ventas, compras, cotizaciones y entradas. `devoluciones` contiene el cambio. |
| Consultar o editar productos | `Catalogo`, `Inventario` | `catalogo`, `inventario` |
| Consultar dinero y clientes | `Caja`, `Clientes`, `Fiados`, `Gastos`, `Informes` | `caja`, `clientes`, `fiados`, `gastos`, `informes` |
| Ubicar un comprobante o generar su PDF | `Comprobantes` y `Operaciones/RegistrosComerciales.cs` | `comprobantes` |
| Encontrar una regla de rubro | `Rubros`, `Servicios`, `Entregas` | `rubros`, `servicios`, `entregas` |
| Configurar acceso y titularidad | `Cuentas`, `Negocios`, `Equipo`, `Planes`, `Seguridad` | `cuentas`, `negocios`, `equipo`, `planes`, `seguridad` |
| Arranque y servicios técnicos | `Program.cs`, `Infraestructura/Alojamiento` y `Infraestructura/Salud` | `main.tsx`, `Aplicacion.tsx`, `infraestructura` e `interfaz` |
| Persistencia y contrato | `Infraestructura/Persistencia` reúne DbContext, mapeos y migraciones. | `api/schema.d.ts` se genera a partir de OpenAPI. |
| Instalar o verificar | `scripts/dev`, `scripts/db`, `scripts/pilot`, `scripts/tests` y `.github/workflows` en la raíz. | `web/android` y `web/src-tauri` empaquetan React. |

## Seguir una venta de Sicomoro

1. [PantallaOperacion.tsx](../web/src/operaciones/PantallaOperacion.tsx) reúne las medidas del carrito y consulta [disponibilidad.tsx](../web/src/inventario/disponibilidad.tsx). [ContextoComercial.tsx](../web/src/operaciones/ContextoComercial.tsx) reserva la solicitud con su identificador y la envía al servidor.
2. [RutasComerciales.cs](../server/KhypuPyme.Api/Operaciones/RutasComerciales.cs) recibe el comando. [EjecutarOperacion.cs](../server/KhypuPyme.Api/Operaciones/EjecutarOperacion.cs) autoriza, comprueba si hay un resultado anterior y delega en [RegistrarVenta.cs](../server/KhypuPyme.Api/Ventas/RegistrarVenta.cs).
3. [LineasDeVenta.cs](../server/KhypuPyme.Api/Ventas/LineasDeVenta.cs) selecciona el manejo de cada línea. [InventarioMaderas.cs](../server/KhypuPyme.Api/Rubros/Maderas/InventarioMaderas.cs) verifica el saldo de la medida exacta y descuenta sus piezas. [MedidasMaderas.cs](../server/KhypuPyme.Api/Rubros/Maderas/MedidasMaderas.cs) contiene la conversión y las tarifas por largo.
4. [PrepararComprobante.cs](../server/KhypuPyme.Api/Comprobantes/PrepararComprobante.cs) asigna el número y prepara la cabecera. [RegistrarMovimientoCaja.cs](../server/KhypuPyme.Api/Caja/RegistrarMovimientoCaja.cs) actualiza el efectivo cuando corresponde. Comprobante, existencias, Caja y resultado de la solicitud se confirman juntos en PostgreSQL. [ConsultarComprobantes.cs](../server/KhypuPyme.Api/Comprobantes/ConsultarComprobantes.cs) recupera el documento confirmado para historial y PDF.

## Contratos que ubicar antes de editar

Las rutas, propiedades JSON, valores como `sale` y `timber`, claves de IndexedDB, tablas y migraciones tienen consumidores existentes. Mantén esos nombres cuando traduzcas clases o variables. Las clases persistidas conservan su identidad para que EF Core reconozca el modelo histórico. Las entradas de PowerShell, variables de entorno y comandos nativos también tienen nombres utilizados fuera de sus archivos.

Cuando sí cambie el contrato HTTP, compila .NET y regenera los tipos con `pnpm --dir web generate:api`. Cuando cambie el modelo, aplica la migración en una base aislada y verifica la restauración. Si cambian permisos, repite `Test-Block2.ps1`, `Test-Block4.ps1 -Block team` y `Test-Block9.ps1`.

## Respaldo local cifrado

[Backup-Postgres.ps1](../scripts/Backup-Postgres.ps1) usa `pg_dump` y [age](https://github.com/FiloSottile/age#readme). El respaldo contiene el esquema `khypupyme` y sus datos. Para restaurar en otro equipo hay que configurar también los roles y credenciales del PostgreSQL de destino.

1. En PowerShell 7.4 o posterior, con `age.exe` y `age-keygen.exe` instalados, crea una identidad privada terminada en `.agekey` fuera del proyecto con `age-keygen -o ruta-privada.agekey`.
2. Obtén su clave pública con `age-keygen -y ruta-privada.agekey`. Ejecuta `./scripts/Backup-Postgres.ps1 -Recipient CLAVE_PUBLICA` desde el proyecto. Usa `-Database Test` para ensayar con la base de pruebas. `-Directory` permite usar otra carpeta para la copia cifrada.
3. Conserva la identidad privada aparte del respaldo. Para verificar la recuperación, descifra con `age -d -i ruta-privada.agekey -o temporal.dump copia.pgdump.age` en una carpeta privada, y restaura `temporal.dump` en una base vacía y aislada con `pg_restore --host 127.0.0.1 --port PUERTO_AISLADO --username USUARIO_RESTAURACION --single-transaction --no-owner --no-acl --dbname khypupyme2_restore temporal.dump`. Luego retira el archivo temporal descifrado.
4. Guarda también una copia del respaldo cifrado fuera del equipo. La identidad privada es necesaria para recuperar los datos si se pierde el equipo.

## Verificación de la reorganización

El punto de partida fue `e971085`. Se reprodujo el recorrido de Sicomoro antes de mover el código. Al final, OpenAPI y el SQL idempotente de las migraciones coincidieron byte a byte con esa versión. EF Core indicó que el modelo coincide con la última migración. En `schema.d.ts` solo se actualizaron dos comentarios que citaban nombres antiguos de pantallas.

| Comprobación | Resultado |
| --- | --- |
| Copia limpia desde Git | Restauración de dependencias fijadas, compilación .NET, generación del contrato, lint, TypeScript y compilación React aprobados. |
| Sicomoro, CA-01 | Venta de Bs 200, ocho tablas, Caja con Bs 700 y comprobante PDF después de recargar. |
| Sicomoro, CA-02 | Nueve pedidas, ocho disponibles y una faltante. Confirmación bloqueada en pantalla y HTTP 409 en la API. Caja, existencias e historial conservaron los saldos. |
| PostgreSQL aislado | Los recorridos de los 21 perfiles pasaron en la API. También pasaron permisos por puesto, aislamiento por negocio, dos ventas por la última unidad, consulta idempotente y correcciones auditadas. |
| Controles por rubro en Edge | Pasaron los recorridos de madera, lotes y presentaciones, variantes, series, envases, materiales, entregas y servicios. |
| Borradores y trabajo simultáneo | Edge a 360, 768 y 1440 px conservó el borrador al cambiar de vista o recargar. Dos sesiones independientes comprobaron cierres con datos desactualizados, la última tabla, informes y PDF. |
| Restauración | El respaldo de la base ficticia se restauró en otra instancia de PostgreSQL y se comprobó el historial de auditoría. |
| Piloto local | Perfil Production con web HTTPS, conexión PostgreSQL con TLS, rol limitado, invitaciones y persistencia de claves después de reiniciar. |
| Android y Windows | APK de depuración e instalador NSIS generados con el origen de prueba `https://localhost:7243`. Pasaron dos pruebas nativas de Windows para el retorno de inicio de sesión y la protección local de la sesión. |
| Docker | Rutas de entrada comprobadas y análisis de sintaxis de `Start-Render.sh` aprobado. La compilación de la imagen requiere un motor Docker. |

### Medición local

Se ejecutó `Test-Block4.ps1 -Block perf` en los dos commits con sus mismos datos iniciales de prueba. Se conservó la cantidad observada de sentencias SQL. Los tiempos son mediciones locales de una corrida por versión.

| Recorrido | Mediana inicial | Mediana reorganizada | p95 inicial → reorganizado | Sentencias SQL |
| --- | ---: | ---: | ---: | ---: |
| Inicio | 18,33 ms | 17,85 ms | 29,04 → 26,30 ms | 16 |
| Búsqueda | 17,91 ms | 16,46 ms | 19,37 → 17,57 ms | 5 |
| Almacén | 24,30 ms | 22,62 ms | 25,73 → 25,06 ms | 7 |
| Carrito | 19,76 ms | 17,08 ms | 23,65 → 23,06 ms | 6 |
| Informes | 17,38 ms | 15,58 ms | 19,54 → 17,31 ms | 6 |


Para recorrer las pantallas en Edge, ejecuta `pnpm --dir web dev --mode test` antes de invocar `Test-Block4.ps1` con el bloque correspondiente y la variable `KHYPU_TEST_PLAYWRIGHT`. Vite sirve la web de pruebas en el puerto 5283 y pasa las peticiones a la API de pruebas del puerto 5183, que también genera los códigos en el buzón del recorrido. Para CA-01 y CA-02 usa `Test-Parcial1.ps1` con la web compilada.

La verificación funcional de los paquetes instalados requiere ejecutar un recorrido de extremo a extremo en cada plataforma. El APK de depuración y el instalador local se generaron para pruebas.
