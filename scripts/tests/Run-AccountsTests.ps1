param([ValidateSet('Debug', 'Release')][string]$Configuration = 'Debug')

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../db/Postgres.Local.ps1')
$raiz = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$api = Join-Path $raiz "server/KhypuPyme.Api/bin/$Configuration/net10.0/KhypuPyme.Api.exe"
if (-not (Test-Path -LiteralPath $api)) { throw 'Compila la solución antes de probar.' }
if (Get-NetTCPConnection -State Listen -LocalPort 5183 -ErrorAction SilentlyContinue) {
    throw 'El puerto local de pruebas 5183 debe estar libre.'
}

$carpetaTemporal = Join-Path $env:TEMP ('khypupyme-block2-' + [Guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($carpetaTemporal) | Out-Null
$baseDeDatos = 'khypupyme2_test'
$proceso = $null
$anterior = @{}
$entorno = @{
    ConnectionStrings__KhypuPyme = Get-LocalConnectionString $baseDeDatos 'app'
    ASPNETCORE_ENVIRONMENT = 'Development'
    DOTNET_ENVIRONMENT = 'Development'
    Email__MailboxPath = $carpetaTemporal
    Google__ClientId = ''
    Google__ClientSecret = ''
    KHYPU_TEST_PSQL = Get-PostgresTool 'psql'
}
try {
    foreach ($name in $entorno.Keys) {
        $anterior[$name] = [Environment]::GetEnvironmentVariable($name)
        [Environment]::SetEnvironmentVariable($name, $entorno[$name])
    }
    $configuracionArranque = @{
        FilePath = $api
        ArgumentList = @('--urls', 'http://127.0.0.1:5183')
        WorkingDirectory = Split-Path -Parent $api
        RedirectStandardOutput = Join-Path $carpetaTemporal 'api.log'
        RedirectStandardError = Join-Path $carpetaTemporal 'errors.log'
        WindowStyle = 'Hidden'
        PassThru = $true
    }
    $proceso = Start-Process @configuracionArranque
    $credenciales = Read-DatabaseCredentials
    @{
        owner = Get-DatabasePassword $credenciales 'khypupyme2_test_owner'
        app = Get-DatabasePassword $credenciales 'khypupyme2_test_app'
    } | ConvertTo-Json -Compress | node (Join-Path $PSScriptRoot 'accounts.mjs')
    if ($LASTEXITCODE -ne 0) { throw "Fallo del recorrido. Registros técnicos en $carpetaTemporal." }
}
finally {
    if ($proceso -and -not $proceso.HasExited) {
        Stop-Process -InputObject $proceso
        $null = $proceso.WaitForExit(5000)
    }
    foreach ($name in $anterior.Keys) { [Environment]::SetEnvironmentVariable($name, $anterior[$name]) }
}
