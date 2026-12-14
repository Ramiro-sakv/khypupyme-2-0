param(
    [ValidateRange(1024, 65535)][int]$Port,
    [switch]$IncludeWeb
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../db/Postgres.Local.ps1')
$raiz = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$proyecto = Join-Path $raiz 'server/KhypuPyme.Api'
$ajustesLocales = Join-Path $raiz 'web/.env.development.local'
if (-not $Port -and (Test-Path -LiteralPath $ajustesLocales)) {
    $ajuste = Select-String -LiteralPath $ajustesLocales -Pattern '^KHYPU_DEV_API_PORT=(\d+)$' | Select-Object -Last 1
    if ($ajuste) { $Port = [int]$ajuste.Matches[0].Groups[1].Value }
}
if (-not $Port) { $Port = 5182 }
$direccion = "http://127.0.0.1:$Port"

$conexionAnterior = $env:ConnectionStrings__KhypuPyme
$entornoAnterior = $env:ASPNETCORE_ENVIRONMENT
try {
    $env:ConnectionStrings__KhypuPyme = Get-LocalConnectionString 'khypupyme2_dev' 'app'
    $env:ASPNETCORE_ENVIRONMENT = 'Development'
    if ($IncludeWeb) {
        $interfazWeb = Join-Path $raiz 'web/dist'
        $api = Join-Path $proyecto 'bin/Release/net10.0/KhypuPyme.Api.dll'
        if (-not (Test-Path (Join-Path $interfazWeb 'index.html')) -or -not (Test-Path $api)) {
            throw 'Compila la web y .NET en Release antes de abrir la revisión local.'
        }
        dotnet $api --urls $direccion --contentRoot $proyecto --webroot $interfazWeb
    } else {
        dotnet run --project $proyecto --no-launch-profile --urls $direccion
    }
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
finally {
    $env:ConnectionStrings__KhypuPyme = $conexionAnterior
    $env:ASPNETCORE_ENVIRONMENT = $entornoAnterior
}
