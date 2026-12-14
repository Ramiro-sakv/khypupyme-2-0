param(
    [string]$RuntimeDirectory = (Join-Path $env:LOCALAPPDATA 'KhypuPyme2.0/piloto-laptop'),
    [ValidateRange(1024, 65535)][int]$Port = 5290,
    [uri]$PublicOrigin
)

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSEdition -eq 'Desktop') {
    Add-Type -AssemblyName System.Security
}
$rutaConfiguracion = Join-Path $RuntimeDirectory 'config.dpapi'
$aplicacion = Join-Path $RuntimeDirectory 'app/KhypuPyme.Api.exe'
if (-not (Test-Path -LiteralPath $rutaConfiguracion) -or -not (Test-Path -LiteralPath $aplicacion)) {
    throw 'Faltan la aplicación publicada o la configuración del piloto de la laptop.'
}

# La configuración está cifrada para el usuario de Windows que instala y ejecuta el piloto.
$cifrado = [Convert]::FromBase64String([IO.File]::ReadAllText($rutaConfiguracion))
$sinCifrar = [Security.Cryptography.ProtectedData]::Unprotect(
    $cifrado, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser
)
try {
    $configuracion = @{}
    $config = [Text.Encoding]::UTF8.GetString($sinCifrar) | ConvertFrom-Json
    foreach ($property in $config.PSObject.Properties) {
        $configuracion[$property.Name] = $property.Value
    }
}
finally { [Array]::Clear($sinCifrar, 0, $sinCifrar.Length) }

$configuracion['ASPNETCORE_ENVIRONMENT'] = 'Production'
$configuracion['DOTNET_ENVIRONMENT'] = 'Production'
$configuracion['Pilot__Enabled'] = 'true'
$configuracion['Pilot__UseRenderProxy'] = 'false'
$configuracion['Pilot__UseLoopbackProxy'] = 'true'
$configuracion['Pilot__UsePrivateDatabase'] = 'false'
if ($PublicOrigin) {
    if (-not $PublicOrigin.IsAbsoluteUri -or $PublicOrigin.Scheme -ne 'https' -or
        $PublicOrigin.UserInfo -or $PublicOrigin.PathAndQuery -ne '/' -or $PublicOrigin.Fragment) {
        throw 'PublicOrigin debe ser un origen HTTPS sin ruta, parámetros ni credenciales.'
    }
    $configuracion['Pilot__Origin'] = $PublicOrigin.GetLeftPart([UriPartial]::Authority)
}
$archivoRegistro = if ($Port -eq 5290) { 'api.log' } else { "api-$Port.log" }
$anterior = @{}
try {
    foreach ($key in $configuracion.Keys) {
        $anterior[$key] = [Environment]::GetEnvironmentVariable($key)
        [Environment]::SetEnvironmentVariable($key, [string]$configuracion[$key])
    }
    $carpetaAplicacion = Split-Path -Parent $aplicacion
    & $aplicacion --urls "http://127.0.0.1:$Port" --contentRoot $carpetaAplicacion *> (Join-Path $RuntimeDirectory $archivoRegistro)
    $codigo = $LASTEXITCODE
}
finally {
    foreach ($key in $anterior.Keys) {
        [Environment]::SetEnvironmentVariable($key, $anterior[$key])
    }
}
exit $codigo
