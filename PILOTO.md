# Piloto de KhypuPyme 2.0 con PostgreSQL en Windows

La web y la API están previstas en un mismo servicio HTTPS de Render. Las cuentas y operaciones del piloto se guardan en `khypupyme2_pilot`, en el servidor PostgreSQL de la PC. El perfil de desarrollo conserva su base. El piloto se habilita durante ensayos y presentación.

## Preparar la base del piloto

1. En PowerShell 7, genera los archivos TLS con `./scripts/pilot/Nuevos-CertificadosPiloto.ps1 -ContrasenaPfx (Read-Host 'Contraseña para proteger el PFX' -AsSecureString)`. En pgAdmin, con el administrador del servidor, consulta `SHOW ssl;`, `SHOW data_directory;`, `SHOW config_file;` y `SHOW hba_file;`. Guarda una copia de la configuración antes de cambiarla. El certificado del servidor incluye la IP `127.0.0.1`. Copia solo `postgres-piloto.crt` y `postgres-piloto.key` a la ubicación elegida por el administrador de PostgreSQL. Limita la lectura de la clave privada al administrador y la cuenta del servicio. En la configuración del servidor establece `ssl = on` y asigna las rutas del certificado y de la clave a `ssl_cert_file` y `ssl_key_file`. Conserva `postgres-ca.pem` como certificado público de confianza. [Configuración TLS de PostgreSQL](https://www.postgresql.org/docs/18/ssl-tcp.html)
2. Verifica que Windows y el router no publiquen PostgreSQL en internet. Para el piloto, el reenviador de la PC conecta a `127.0.0.1:5432`. En `pg_hba.conf`, antes de reglas generales, limita los dos roles del piloto a loopback con TLS y autenticación SCRAM. Ajusta el control de acceso a tu instalación y valida el resto de las conexiones antes de recargar. [Reglas de PostgreSQL](https://www.postgresql.org/docs/18/auth-pg-hba-conf.html)

   ```text
   hostssl khypupyme2_pilot khypupyme2_pilot_owner,khypupyme2_pilot_app 127.0.0.1/32 scram-sha-256
   host all khypupyme2_pilot_owner,khypupyme2_pilot_app all reject
   ```

3. Recarga la configuración desde pgAdmin con `SELECT pg_reload_conf();`. Abre otra conexión y revisa `SHOW ssl;` y `SELECT * FROM pg_hba_file_rules WHERE error IS NOT NULL;`. Luego abre PowerShell en el repositorio. El primer comando usa la contraseña de administración de PostgreSQL y guarda las credenciales del piloto cifradas para tu usuario de Windows. El segundo migra con el rol propietario y concede al rol de aplicación sus permisos. La CA se indica por la ruta de su archivo público.

   ```powershell
   .\scripts\Initialize-Postgres.ps1 -Piloto
   .\scripts\Update-Database.ps1 -Database Piloto -Configuration Release -CertificadoRaiz 'C:\ruta\postgres-ca.pem'
   ```

## Preparar la red privada

1. Instala Tailscale en Windows e inicia sesión. En la red privada asigna una etiqueta a esta PC y otra a la instancia de Render. Configura el permiso entre esas etiquetas solo para TCP 15432, el puerto de reenvío privado. Revisa también las reglas existentes: una regla amplia puede conceder acceso adicional. Guarda la IPv4 de Tailscale de la PC. [Permisos en Tailscale](https://tailscale.com/docs/features/access-control/grants)
2. Crea en la consola de Tailscale una clave etiquetada para Render, con un vencimiento acorde al ensayo. Si debe arrancar varias veces, necesitará poder registrar su nodo tras un reinicio. Tu cuenta Tailscale y sus claves se administran en su consola.
3. Durante el ensayo, inicia el reenvío TCP privado. Quedará activo mientras se ejecute este comando. La conexión TLS negociada por PostgreSQL pasa intacta por el túnel. [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve)

   ```powershell
   tailscale serve --tcp=15432 tcp://127.0.0.1:5432
   ```

4. El contenedor conecta la API al reenviador de su loopback `127.0.0.1:15432`. Ese reenviador usa Tailscale para llegar al mismo puerto privado en la PC. El contenedor comprueba la autenticidad del PostgreSQL mediante `VerifyFull`, el certificado de la CA y el SAN `127.0.0.1`. [TLS en Npgsql](https://www.npgsql.org/doc/security.html)

## Configurar Render y Resend

Usa la rama del piloto en el repositorio 2.0. Valida el Blueprint, configura la versión y mantén el despliegue manual. Si el servicio de 2.0 ya existe, revisa que apunte al repositorio y rama correctos antes de reactivarlo. El sitio HTTPS recibe su certificado de Render.

| Variable o archivo de Render | Valor |
|---|---|
| `Pilot__AllowedEmails` | El único correo titular de Resend. |
| `Mail__From` | `onboarding@resend.dev`, que permite enviar al titular. |
| `Mail__Token` | Clave de envío de Resend, ingresada como secreto. |
| `Pilot__DatabasePeer` | IPv4 privada de Tailscale de la PC. |
| `Pilot__TailscaleAuthKey` | Clave de registro etiquetada, ingresada como secreto. |
| `Pilot__CertificateBase64` y `Pilot__CertificatePassword` | PFX propio de la API y su contraseña. Protege claves de sesión y debe conservarse entre reinicios. Es independiente del certificado de PostgreSQL. |
| Archivo secreto `postgres-ca.pem` | Contenido del certificado de la CA pública de PostgreSQL. Render lo monta en `/etc/secrets/postgres-ca.pem`. |
| `ConnectionStrings__KhypuPyme` | Cadena de abajo, con la contraseña del rol de aplicación. |

```text
Host=127.0.0.1;Port=15432;Database=khypupyme2_pilot;Username=khypupyme2_pilot_app;Password=CONTRASEÑA;SSL Mode=VerifyFull;Root Certificate=/etc/secrets/postgres-ca.pem;Maximum Pool Size=20;Timeout=5;Command Timeout=10
```

La contraseña del rol de aplicación se puede pasar al portapapeles en la PC desde PowerShell con las funciones del repositorio. Pégala solo en el secreto de Render y limpia el portapapeles después.

```powershell
. .\scripts\db\Postgres.Local.ps1
$script:CredentialsPath = Join-Path $env:LOCALAPPDATA 'KhypuPyme2.0\postgres-pilot.json'
Get-DatabasePassword (Read-DatabaseCredentials) 'khypupyme2_pilot_app' | Set-Clipboard
```

Usa el PFX `piloto-api.pfx` generado en la PC y conserva la copia y la contraseña fuera de Git. Para copiar su base64 al portapapeles, usa `[Convert]::ToBase64String([IO.File]::ReadAllBytes('C:\ruta\piloto-api.pfx')) | Set-Clipboard`. Pega el valor en Render y limpia el portapapeles. El correo de prueba, el PFX y el archivo de CA se configuran antes del primer despliegue. [Límite de Resend](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)

## Ensayar de extremo a extremo

- Encender la PC, verificar que PostgreSQL, Tailscale y su reenviador estén activos y abrir la web unos 15 minutos antes. Confirmar HTTPS y `/api/v1/health/database`.
- Pedir códigos de registro y recuperación al correo titular. Probar acceso denegado desde un correo ajeno y un nodo privado sin permiso.
- Confirmar una compra y una venta ficticias. Abrir el mismo negocio desde otro dispositivo y comparar existencias, Caja y comprobante con los datos de pgAdmin en la PC.
- Cortar y restaurar solo el enlace privado del piloto. Si una respuesta fue incierta, buscar el resultado antes de reintentar con el mismo identificador. Confirmar que queda un único comprobante.
- Exportar un respaldo de `khypupyme2_pilot` con `pg_dump -Fc` y restaurarlo en otra base de ensayo. Guardar capturas sin secretos. Cerrar el reenvío al terminar y suspender el servicio del piloto cuando no sea necesario.

## Registro abierto en la laptop

El registro por invitación sigue como opción predeterminada. El piloto puede aceptar cuentas nuevas con `Pilot__PublicRegistration=true`. Configura `Mail__From` con un remitente de un dominio verificado y `Mail__Token` con una clave de Resend con permiso de envío para ese dominio. Guarda estos valores en la configuración cifrada de la laptop.

Para registrar una cuenta, la persona debe confirmar su correo con un código. El servidor limita las solicitudes por dirección IP y por correo. Cada cuenta conserva sus negocios y permisos propios.

## Clientes Android y Windows

En la computadora que publica KhypuPyme, ejecuta `.\scripts\Build-Pilot.ps1` con Tailscale conectado. El script usa el nombre HTTPS de esa computadora. Si compilas en otro equipo, pasa la URL HTTPS del piloto con `-ApiOrigin`. Los paquetes se guardan en `artifacts/pilot`. Comprueba en cada dispositivo el regreso del navegador, el acceso y el PDF antes de distribuirlos.
