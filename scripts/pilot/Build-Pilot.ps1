param(
    [ValidateSet('All', 'Android', 'Windows')][string]$Platform = 'All',
    [uri]$ApiOrigin,
    [string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
if (-not $ApiOrigin) {
    $tailscale = Get-Command tailscale -ErrorAction SilentlyContinue
    if (-not $tailscale) { throw 'Indica la URL HTTPS del piloto con -ApiOrigin.' }
    $estado = & $tailscale.Source status --json | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or $estado.BackendState -ne 'Running' -or -not $estado.Self.DNSName) {
        throw 'Tailscale no está conectado. Indica la URL HTTPS del piloto con -ApiOrigin.'
    }
    $ApiOrigin = 'https://' + $estado.Self.DNSName.TrimEnd('.')
}
if (-not $ApiOrigin.IsAbsoluteUri -or $ApiOrigin.Scheme -ne 'https' -or $ApiOrigin.UserInfo -or
    $ApiOrigin.PathAndQuery -ne '/' -or $ApiOrigin.Fragment) {
    throw 'ApiOrigin debe ser un origen HTTPS, sin ruta, credenciales ni parámetros.'
}
$origen = $ApiOrigin.GetLeftPart([UriPartial]::Authority)
$raiz = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$interfazWeb = Join-Path $raiz 'web'
$android = Join-Path $interfazWeb 'android'
if (-not $OutputDirectory) { $OutputDirectory = Join-Path $raiz 'artifacts/pilot' }
$salida = [IO.Directory]::CreateDirectory($OutputDirectory).FullName
$valoresPrevios = @{}
$nombres = @('VITE_KHYPU_NATIVE', 'VITE_KHYPU_API_ORIGIN', 'KHYPU_NATIVE_ORIGIN', 'CARGO_TARGET_DIR')

try {
    foreach ($name in $nombres) { $valoresPrevios[$name] = [Environment]::GetEnvironmentVariable($name) }
    $env:VITE_KHYPU_API_ORIGIN = $origen
    $env:KHYPU_NATIVE_ORIGIN = $origen
    if ($Platform -in 'All', 'Android') {
        $env:VITE_KHYPU_NATIVE = 'android'
        & pnpm --dir $interfazWeb build
        if ($LASTEXITCODE) { throw 'Falló la compilación WebView de Android.' }
        & pnpm --dir $interfazWeb exec cap sync android
        if ($LASTEXITCODE) { throw 'Falló la sincronización de Capacitor.' }
        Push-Location $android
        try {
            & .\gradlew.bat assembleDebug --console=plain
            if ($LASTEXITCODE) { throw 'Falló la generación del APK.' }
        } finally { Pop-Location }
        Copy-Item -LiteralPath (Join-Path $android 'app/build/outputs/apk/debug/app-debug.apk') -Destination (Join-Path $salida 'KhypuPyme2-Piloto-Android.apk')
    }
    if ($Platform -in 'All', 'Windows') {
        $env:VITE_KHYPU_NATIVE = 'windows'
        if (-not $env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR = Join-Path $env:LOCALAPPDATA 'KhypuPyme2.0/native-target' }
        & pnpm --dir $interfazWeb build
        if ($LASTEXITCODE) { throw 'Falló la compilación WebView de Windows.' }
        $archivoDeAjustes = Join-Path ([IO.Path]::GetTempPath()) ('khypupyme-tauri-' + [Guid]::NewGuid().ToString('N') + '.json')
        try {
            $ajustesTauri = Get-Content (Join-Path $interfazWeb 'src-tauri/tauri.conf.json') -Raw | ConvertFrom-Json
            $csp = $ajustesTauri.app.security.csp.Replace('connect-src ', "connect-src $origen ")
            $configuracion = @{ app = @{ security = @{ csp = $csp } } }
            if ($ApiOrigin.IsLoopback) { $configuracion.identifier = $ajustesTauri.identifier + '.qa' }
            $configuracion | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $archivoDeAjustes -Encoding utf8
            & pnpm --dir $interfazWeb exec tauri build --bundles nsis --config $archivoDeAjustes
            if ($LASTEXITCODE) { throw 'Falló la generación del instalador Windows.' }
        } finally { if (Test-Path -LiteralPath $archivoDeAjustes) { Remove-Item -LiteralPath $archivoDeAjustes } }
        $carpetaInstaladores = Join-Path $env:CARGO_TARGET_DIR 'release/bundle/nsis'
        $instalador = Get-ChildItem -LiteralPath $carpetaInstaladores -File -Filter '*_2.0.0_*setup.exe' |
            Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if (-not $instalador) { throw 'No se encontró el instalador generado.' }
        Copy-Item -LiteralPath $instalador.FullName -Destination (Join-Path $salida 'KhypuPyme2-Piloto-Windows.exe')
    }
    Write-Host "Instaladores para $origen en $salida"
}
finally {
    foreach ($name in $valoresPrevios.Keys) { [Environment]::SetEnvironmentVariable($name, $valoresPrevios[$name]) }
}
