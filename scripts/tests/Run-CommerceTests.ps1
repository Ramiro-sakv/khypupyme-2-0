param(
    [ValidateSet('4', '5', '6', '7a', '7b', '7c', '7d', '8', '9', 'parcial1', 'perf', 'team')][string]$Block = '4',
    [string]$PublishedWebDirectory,
    [ValidateSet('Debug', 'Release')][string]$Configuration = 'Release'
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../db/Postgres.Local.ps1')
$raiz = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$proyecto = Join-Path $raiz 'server/KhypuPyme.Api'
$api = Join-Path $proyecto "bin/$Configuration/net10.0/KhypuPyme.Api.exe"
$direccion = 'http://127.0.0.1:5183'
$argumentosWeb = @()
if ($Block -eq 'parcial1') {
    $interfazWeb = Join-Path $raiz 'web/dist'
    if (-not (Test-Path -LiteralPath (Join-Path $interfazWeb 'index.html'))) {
        throw 'Compila la web antes de ejecutar el recorrido del parcial.'
    }
    $argumentosWeb = @('--webroot', ('"' + $interfazWeb + '"'))
}
if ($PublishedWebDirectory) {
    if ($Block -ne '8') { throw 'La comprobación de la web publicada reutiliza el recorrido del bloque 8.' }
    $proyecto = (Resolve-Path -LiteralPath $PublishedWebDirectory).Path
    $api = Join-Path $proyecto 'KhypuPyme.Api.exe'
    if (-not (Test-Path -LiteralPath (Join-Path $proyecto 'wwwroot/index.html'))) { throw 'Falta la web publicada.' }
    $direccion += ';https://localhost:7243'
}
if (-not (Test-Path -LiteralPath $api)) { throw "Primero compila la solución con la configuración $Configuration." }
if (Get-NetTCPConnection -State Listen -LocalPort 5183 -ErrorAction SilentlyContinue) {
    throw 'El puerto local de pruebas 5183 debe estar libre.'
}

$carpetaTemporal = Join-Path $env:TEMP ("khypupyme-block$Block-" + [Guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($carpetaTemporal) | Out-Null
$proceso = $null
$anterior = @{}
$entornoPrueba = @{
    ConnectionStrings__KhypuPyme = Get-LocalConnectionString 'khypupyme2_test' 'app'
    ASPNETCORE_ENVIRONMENT = 'Development'
    DOTNET_ENVIRONMENT = 'Development'
    Email__MailboxPath = $carpetaTemporal
    Google__ClientId = ''
    Google__ClientSecret = ''
    KHYPU_TEST_PSQL = Get-PostgresTool 'psql'
}
if ($PublishedWebDirectory) { $entornoPrueba.KHYPU_TEST_WEB_ORIGIN = 'https://localhost:7243' }
if ($Block -eq 'perf') {
    $entornoPrueba.KHYPU_PERF_API_LOG = Join-Path $carpetaTemporal 'api.log'
    $entornoPrueba['Logging__LogLevel__Microsoft.EntityFrameworkCore.Database.Command'] = 'Information'
}
try {
    foreach ($name in $entornoPrueba.Keys) {
        $anterior[$name] = [Environment]::GetEnvironmentVariable($name)
        [Environment]::SetEnvironmentVariable($name, $entornoPrueba[$name])
    }
    if ($Block -eq '9') {
        & $api --register-native-clients *> (Join-Path $carpetaTemporal 'native.log')
        if ($LASTEXITCODE -ne 0) { throw 'No se pudieron preparar los clientes instalados de prueba.' }
    }
    $configuracionArranque = @{
        FilePath = $api
        ArgumentList = @('--urls', ('"' + $direccion + '"')) + $argumentosWeb
        WorkingDirectory = $proyecto
        RedirectStandardOutput = Join-Path $carpetaTemporal 'api.log'
        RedirectStandardError = Join-Path $carpetaTemporal 'errors.log'
        WindowStyle = 'Hidden'
        PassThru = $true
    }
    $proceso = Start-Process @configuracionArranque
    $listo = $false
    foreach ($attempt in 1..20) {
        if ($proceso.HasExited) { break }
        try {
            $estadoServicio = Invoke-RestMethod -Uri 'http://127.0.0.1:5183/api/v1/health/database' -TimeoutSec 2
            if ($estadoServicio.status -eq 'available') { $listo = $true; break }
        }
        catch { Start-Sleep -Milliseconds 250 }
    }
    if (-not $listo) { throw "La API de prueba no quedó disponible. Consulta $carpetaTemporal." }
    $credenciales = @{
        owner = Get-DatabasePassword (Read-DatabaseCredentials) 'khypupyme2_test_owner'
    }
    if ($Block -eq '9') { $credenciales.app = Get-DatabasePassword (Read-DatabaseCredentials) 'khypupyme2_test_app' }
    $escenarios = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'scenarios.json') -Raw | ConvertFrom-Json
    $escenario = $escenarios.PSObject.Properties[$Block].Value
    $credenciales | ConvertTo-Json -Compress | node (Join-Path $PSScriptRoot $escenario)
    if ($LASTEXITCODE -ne 0) { throw "Fallo del recorrido. Registros técnicos en $carpetaTemporal." }
}
finally {
    if ($proceso -and -not $proceso.HasExited) {
        Stop-Process -InputObject $proceso
        $null = $proceso.WaitForExit(5000)
    }
    foreach ($name in $anterior.Keys) { [Environment]::SetEnvironmentVariable($name, $anterior[$name]) }
}
