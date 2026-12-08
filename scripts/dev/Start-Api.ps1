param(
    [ValidateSet('Development', 'Test')][string]$Database = 'Development',
    [ValidateRange(1024, 65535)][int]$Port,
    [switch]$IncludeWeb,
    [string]$LanAddress,
    [string]$CertificatePath
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../db/Postgres.Local.ps1')
$raiz = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$proyecto = Join-Path $raiz 'server/KhypuPyme.Api'
$destino = if ($Database -eq 'Test') { 'khypupyme2_test' } else { 'khypupyme2_dev' }
$ajustesLocales = Join-Path $raiz 'web/.env.development.local'
if (-not $Port -and $Database -eq 'Development' -and (Test-Path -LiteralPath $ajustesLocales)) {
    $ajuste = Select-String -LiteralPath $ajustesLocales -Pattern '^KHYPU_DEV_API_PORT=(\d+)$' | Select-Object -Last 1
    if ($ajuste) { $Port = [int]$ajuste.Matches[0].Groups[1].Value }
}
if (-not $Port) { $Port = if ($Database -eq 'Test') { 5183 } else { 5182 } }
$direccion = "http://127.0.0.1:$Port"
if ($LanAddress -or $CertificatePath) {
    if ($Database -ne 'Test' -or -not $IncludeWeb -or -not $CertificatePath -or -not $LanAddress) {
        throw 'El piloto de red requiere -Database Test, -IncludeWeb, -LanAddress y -CertificatePath.'
    }
    $ipv4 = [ipaddress]::None
    if (-not [ipaddress]::TryParse($LanAddress, [ref]$ipv4) -or $ipv4.AddressFamily -ne 'InterNetwork') {
        throw 'Indica la dirección IPv4 privada de la PC.'
    }
    $octetos = $ipv4.GetAddressBytes()
    if (-not ($octetos[0] -eq 10 -or ($octetos[0] -eq 172 -and $octetos[1] -ge 16 -and $octetos[1] -le 31) -or
        ($octetos[0] -eq 192 -and $octetos[1] -eq 168))) {
        throw 'Usa una dirección IPv4 de una red privada.'
    }
    $localDeRed = Get-NetIPAddress -AddressFamily IPv4 -IPAddress $LanAddress -ErrorAction SilentlyContinue
    if (-not $localDeRed -or -not (Get-NetConnectionProfile -InterfaceIndex $localDeRed.InterfaceIndex -ErrorAction SilentlyContinue |
        Where-Object NetworkCategory -eq 'Private')) {
        throw 'El piloto de red solo se abre en una interfaz que Windows reconoce como privada.'
    }
    $CertificatePath = (Resolve-Path -LiteralPath $CertificatePath).Path
    $direccion = "https://$($LanAddress):$Port"
}

$conexionAnterior = $env:ConnectionStrings__KhypuPyme
$entornoAnterior = $env:ASPNETCORE_ENVIRONMENT
$ajustesPilotoAnteriores = @{}
try {
    if ($LanAddress) {
        $ajustesPiloto = @{
            ASPNETCORE_Kestrel__Certificates__Default__Path = $CertificatePath
            ASPNETCORE_Kestrel__Certificates__Default__Password = [Net.NetworkCredential]::new(
                '', (Read-Host 'Contraseña del certificado PFX' -AsSecureString)).Password
            AllowedHosts = $LanAddress
            LocalNetworkPilot = 'true'
            Google__ClientId = ''
            Google__ClientSecret = ''
        }
        foreach ($name in $ajustesPiloto.Keys) {
            $ajustesPilotoAnteriores[$name] = [Environment]::GetEnvironmentVariable($name)
            [Environment]::SetEnvironmentVariable($name, $ajustesPiloto[$name])
        }
    }
    $env:ConnectionStrings__KhypuPyme = Get-LocalConnectionString $destino 'app'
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
    foreach ($name in $ajustesPilotoAnteriores.Keys) {
        [Environment]::SetEnvironmentVariable($name, $ajustesPilotoAnteriores[$name])
    }
}
