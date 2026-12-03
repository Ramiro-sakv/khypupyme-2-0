param(
    [ValidateSet('Development', 'Test')][string]$Database = 'Development',
    [ValidateRange(1024, 65535)][int]$Port,
    [switch]$IncludeWeb,
    [string]$LanAddress,
    [string]$CertificatePath
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../db/Postgres.Local.ps1')
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$project = Join-Path $root 'server/KhypuPyme.Api'
$target = if ($Database -eq 'Test') { 'khypupyme2_test' } else { 'khypupyme2_dev' }
$localSettings = Join-Path $root 'web/.env.development.local'
if (-not $Port -and $Database -eq 'Development' -and (Test-Path -LiteralPath $localSettings)) {
    $setting = Select-String -LiteralPath $localSettings -Pattern '^KHYPU_DEV_API_PORT=(\d+)$' | Select-Object -Last 1
    if ($setting) { $Port = [int]$setting.Matches[0].Groups[1].Value }
}
if (-not $Port) { $Port = if ($Database -eq 'Test') { 5183 } else { 5182 } }
$address = "http://127.0.0.1:$Port"
if ($LanAddress -or $CertificatePath) {
    if ($Database -ne 'Test' -or -not $IncludeWeb -or -not $CertificatePath -or -not $LanAddress) {
        throw 'El piloto de red requiere -Database Test, -IncludeWeb, -LanAddress y -CertificatePath.'
    }
    $ipv4 = [ipaddress]::None
    if (-not [ipaddress]::TryParse($LanAddress, [ref]$ipv4) -or $ipv4.AddressFamily -ne 'InterNetwork') {
        throw 'Indica la dirección IPv4 privada de la PC.'
    }
    $octets = $ipv4.GetAddressBytes()
    if (-not ($octets[0] -eq 10 -or ($octets[0] -eq 172 -and $octets[1] -ge 16 -and $octets[1] -le 31) -or
        ($octets[0] -eq 192 -and $octets[1] -eq 168))) {
        throw 'Usa una dirección IPv4 de una red privada.'
    }
    $local = Get-NetIPAddress -AddressFamily IPv4 -IPAddress $LanAddress -ErrorAction SilentlyContinue
    if (-not $local -or -not (Get-NetConnectionProfile -InterfaceIndex $local.InterfaceIndex -ErrorAction SilentlyContinue |
        Where-Object NetworkCategory -eq 'Private')) {
        throw 'El piloto de red solo se abre en una interfaz que Windows reconoce como privada.'
    }
    $CertificatePath = (Resolve-Path -LiteralPath $CertificatePath).Path
    $address = "https://$($LanAddress):$Port"
}

$previousConnection = $env:ConnectionStrings__KhypuPyme
$previousEnvironment = $env:ASPNETCORE_ENVIRONMENT
$previousPilotSettings = @{}
try {
    if ($LanAddress) {
        $pilotSettings = @{
            ASPNETCORE_Kestrel__Certificates__Default__Path = $CertificatePath
            ASPNETCORE_Kestrel__Certificates__Default__Password = [Net.NetworkCredential]::new(
                '', (Read-Host 'Contraseña del certificado PFX' -AsSecureString)).Password
            AllowedHosts = $LanAddress
            LocalNetworkPilot = 'true'
            Google__ClientId = ''
            Google__ClientSecret = ''
        }
        foreach ($name in $pilotSettings.Keys) {
            $previousPilotSettings[$name] = [Environment]::GetEnvironmentVariable($name)
            [Environment]::SetEnvironmentVariable($name, $pilotSettings[$name])
        }
    }
    $env:ConnectionStrings__KhypuPyme = Get-LocalConnectionString $target 'app'
    $env:ASPNETCORE_ENVIRONMENT = 'Development'
    if ($IncludeWeb) {
        $web = Join-Path $root 'web/dist'
        $api = Join-Path $project 'bin/Release/net10.0/KhypuPyme.Api.dll'
        if (-not (Test-Path (Join-Path $web 'index.html')) -or -not (Test-Path $api)) {
            throw 'Compila la web y .NET en Release antes de abrir la revisión local.'
        }
        dotnet $api --urls $address --contentRoot $project --webroot $web
    } else {
        dotnet run --project $project --no-launch-profile --urls $address
    }
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
finally {
    $env:ConnectionStrings__KhypuPyme = $previousConnection
    $env:ASPNETCORE_ENVIRONMENT = $previousEnvironment
    foreach ($name in $previousPilotSettings.Keys) {
        [Environment]::SetEnvironmentVariable($name, $previousPilotSettings[$name])
    }
}
