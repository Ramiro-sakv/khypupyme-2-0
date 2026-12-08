param(
    [switch]$RestoreBackup,
    [string]$PreviousBackup,
    [ValidateSet('Debug', 'Release')][string]$Configuration = 'Release'
)

$ErrorActionPreference = 'Stop'
if (-not $RestoreBackup) {
    if ($PreviousBackup) { throw 'Usa -RestoreBackup para comprobar la actualización sobre una copia anterior.' }
    & (Join-Path $PSScriptRoot 'Run-CommerceTests.ps1') -Block '9' -Configuration $Configuration
    return
}

. (Join-Path $PSScriptRoot '../db/Postgres.Local.ps1')
$carpetaTemporal = Join-Path $env:LOCALAPPDATA ('KhypuPyme2.0\restore-check\' + [Guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($carpetaTemporal) | Out-Null
$respaldo = Join-Path $carpetaTemporal 'block9.backup'
$instancia = Join-Path $carpetaTemporal 'postgres'
$archivoContrasena = Join-Path $carpetaTemporal 'restore-password.tmp'
$volcadoAnterior = $env:KHYPU_TEST_DUMP_PATH
$pgDumpAnterior = $env:KHYPU_TEST_PGDUMP
$contrasenaAnterior = $env:PGPASSWORD
$conexionAnterior = $env:ConnectionStrings__KhypuPyme
$iniciado = $false
try {
    if ($PreviousBackup) {
        $respaldo = (Resolve-Path -LiteralPath $PreviousBackup).Path
    } else {
        $env:KHYPU_TEST_DUMP_PATH = $respaldo
        $env:KHYPU_TEST_PGDUMP = Get-PostgresTool 'pg_dump'
        & (Join-Path $PSScriptRoot 'Run-CommerceTests.ps1') -Block '9' -Configuration $Configuration
    }
    if (-not (Test-Path -LiteralPath $respaldo)) { throw 'Falta el respaldo de prueba.' }

    $secreto = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    [IO.File]::WriteAllText($archivoContrasena, $secreto)
    & (Get-PostgresTool 'initdb') -D $instancia -U khypu_restore_owner -A scram-sha-256 --pwfile=$archivoContrasena -E UTF8 --locale=C --no-instructions | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo inicializar PostgreSQL aislado.' }
    Remove-Item -LiteralPath $archivoContrasena
    $receptor = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $receptor.Start()
    $port = $receptor.LocalEndpoint.Port
    $receptor.Stop()
    & (Get-PostgresTool 'pg_ctl') start -D $instancia -l (Join-Path $carpetaTemporal 'postgres.log') -o "-h 127.0.0.1 -p $port" -w
    if ($LASTEXITCODE -ne 0) { throw 'No quedó disponible la instancia de restauración.' }
    $iniciado = $true
    $env:PGPASSWORD = $secreto
    $conexion = @('-w', '-h', '127.0.0.1', '-p', $port, '-U', 'khypu_restore_owner')
    & (Get-PostgresTool 'createdb') @conexion khypupyme2_restore
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear la base de destino.' }
    & (Get-PostgresTool 'pg_restore') @conexion -d khypupyme2_restore --exit-on-error --no-owner --no-acl $respaldo
    if ($LASTEXITCODE -ne 0) { throw 'La restauración del respaldo falló.' }
    $psql = Get-PostgresTool 'psql'
    $restauracion = @('-X', '-d', 'khypupyme2_restore', '-Atq', '-v', 'ON_ERROR_STOP=1')
    $tieneFondoInicial = @'
SELECT EXISTS (
  SELECT 1 FROM information_schema.columns WHERE table_schema='khypupyme'
    AND table_name='products' AND column_name='AfterOpeningMonths');
'@
    if ($PreviousBackup) {
        $existente = & $psql @conexion @restauracion -c $tieneFondoInicial
        if ($LASTEXITCODE -ne 0 -or $existente -ne 'f') { throw 'La copia debe ser anterior a la migración de cosméticos.' }
        $huella = @'
SELECT md5(concat_ws('|',
    (SELECT string_agg((to_jsonb(p) - 'AfterOpeningMonths')::text, ',' ORDER BY p."BusinessId", p."Id") FROM khypupyme.products p),
    (SELECT string_agg(to_jsonb(e)::text, ',' ORDER BY e."BusinessId", e."Id") FROM khypupyme.commerce_entries e),
    (SELECT string_agg(to_jsonb(a)::text, ',' ORDER BY a."BusinessId", a."OperationId") FROM khypupyme.commerce_audit a)));
'@
        $antes = & $psql @conexion @restauracion -c $huella
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo comprobar el historial antes de actualizar.' }
        $env:ConnectionStrings__KhypuPyme = "Host=127.0.0.1;Port=$port;Database=khypupyme2_restore;Username=khypu_restore_owner;Password=$secreto"
        $proyecto = Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'server/KhypuPyme.Api'
        & dotnet ef database update --no-build --configuration $Configuration --project $proyecto
        if ($LASTEXITCODE -ne 0) { throw 'La migración sobre la copia falló.' }
        $despues = & $psql @conexion @restauracion -c $huella
        if ($LASTEXITCODE -ne 0 -or $antes -ne $despues) { throw 'La migración alteró existencias, documentos o auditoría.' }
        Write-Host 'Migración sobre el respaldo anterior: existencias, documentos y auditoría coinciden.'
    }
    $columna = & $psql @conexion @restauracion -c $tieneFondoInicial
    if ($LASTEXITCODE -ne 0 -or $columna -ne 't') { throw 'Falta la columna opcional de duración tras apertura.' }
    $respuesta = & (Get-PostgresTool 'psql') @conexion -X -d khypupyme2_restore -Atq -v ON_ERROR_STOP=1 -c @'
SELECT EXISTS (SELECT 1 FROM khypupyme.account_closures)
   AND EXISTS (SELECT 1 FROM khypupyme.business_deletions WHERE "CompletedAt" IS NOT NULL)
   AND EXISTS (SELECT 1 FROM khypupyme.commerce_audit WHERE "Reason" LIKE '%comprobada')
   AND EXISTS (SELECT 1 FROM khypupyme.businesses WHERE "Name" = 'Negocio protegido');
'@
    if ($LASTEXITCODE -ne 0 -or $respuesta -ne 't') { throw 'La base restaurada carece de los registros esperados.' }
    Write-Host "Respaldo de pruebas restaurado y comprobado en khypupyme2_restore. Copia local: $respaldo"
}
finally {
    if ($iniciado) { & (Get-PostgresTool 'pg_ctl') stop -D $instancia -w -m fast | Out-Null }
    if (Test-Path -LiteralPath $archivoContrasena) { Remove-Item -LiteralPath $archivoContrasena }
    $env:KHYPU_TEST_DUMP_PATH = $volcadoAnterior
    $env:KHYPU_TEST_PGDUMP = $pgDumpAnterior
    $env:PGPASSWORD = $contrasenaAnterior
    $env:ConnectionStrings__KhypuPyme = $conexionAnterior
}
