param(
    [ValidateSet('Development', 'Test', 'Both', 'Piloto')][string]$Database = 'Both',
    [ValidateSet('Debug', 'Release')][string]$Configuration = 'Debug',
    [string]$CertificadoRaiz
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Postgres.Local.ps1')
$raiz = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$proyecto = Join-Path $raiz 'server/KhypuPyme.Api'
$piloto = $Database -eq 'Piloto'
if ($piloto) {
    if ([string]::IsNullOrWhiteSpace($CertificadoRaiz) -or -not (Test-Path -LiteralPath $CertificadoRaiz -PathType Leaf)) {
        throw 'Indica el certificado público de PostgreSQL con -CertificadoRaiz.'
    }
    $rutaCertificado = (Resolve-Path -LiteralPath $CertificadoRaiz).Path.Replace('"', '""')
    $script:LocalDatabases = @('khypupyme2_pilot')
    $script:CredentialsPath = Join-Path (Split-Path -Parent $script:CredentialsPath) 'postgres-pilot.json'
}
$basesDeDatos = switch ($Database) {
    'Development' { 'khypupyme2_dev' }
    'Test' { 'khypupyme2_test' }
    'Both' { $script:LocalDatabases }
    'Piloto' { $script:LocalDatabases }
}

$conexionAnterior = $env:ConnectionStrings__KhypuPyme
Push-Location -LiteralPath $raiz
try {
    $credenciales = Read-DatabaseCredentials
    foreach ($destino in $basesDeDatos) {
        Write-Host "Aplicando migraciones a $destino"
        $env:ConnectionStrings__KhypuPyme = Get-LocalConnectionString $destino 'owner'
        if ($piloto) {
            $env:ConnectionStrings__KhypuPyme += (';SSL Mode=VerifyFull;Root Certificate="{0}"' -f $rutaCertificado)
            dotnet run --project $proyecto --configuration $Configuration --no-launch-profile -- --migrate-pilot
        } else {
            dotnet ef database update --project $proyecto --configuration $Configuration
        }
        if ($LASTEXITCODE -ne 0) { throw "Falló la migración de $destino." }

        $owner = "${destino}_owner"
        $app = "${destino}_app"
        Invoke-LocalPsql -User $owner -Database $destino -Password (Get-DatabasePassword $credenciales $owner) -Arguments @(
            '-v', "app_name=$app", '-f', (Join-Path $PSScriptRoot 'grant-application.sql')
        )
        if ($piloto) { continue }
        $env:ConnectionStrings__KhypuPyme = Get-LocalConnectionString $destino 'app'
        $entornoAnterior = $env:ASPNETCORE_ENVIRONMENT
        $entornoDotnetAnterior = $env:DOTNET_ENVIRONMENT
        try {
            $env:ASPNETCORE_ENVIRONMENT = 'Development'
            $env:DOTNET_ENVIRONMENT = 'Development'
            dotnet run --project $proyecto --configuration $Configuration --no-launch-profile --no-build -- --register-native-clients
            if ($LASTEXITCODE -ne 0) { throw "Falló el registro de clientes locales en $destino." }
        }
        finally {
            $env:ASPNETCORE_ENVIRONMENT = $entornoAnterior
            $env:DOTNET_ENVIRONMENT = $entornoDotnetAnterior
        }
    }
}
finally {
    $env:ConnectionStrings__KhypuPyme = $conexionAnterior
    Pop-Location
}
