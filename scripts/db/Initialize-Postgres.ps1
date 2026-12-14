param([switch]$Piloto)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Postgres.Local.ps1')

if ($Piloto) {
    $script:LocalDatabases = @('khypupyme2_pilot')
    $script:CredentialsPath = Join-Path (Split-Path -Parent $script:CredentialsPath) 'postgres-pilot.json'
}

Get-PostgresTool 'psql' | Out-Null
& (Get-PostgresTool 'pg_isready') -h $script:PostgresHost -p $script:PostgresPort
if ($LASTEXITCODE -ne 0) { throw 'Inicia el servicio PostgreSQL 18 y vuelve a ejecutar este script.' }

Write-Host "KhypuPyme 2.0 | Preparar: $($script:LocalDatabases -join ', ')"
Write-Host 'Usa la contraseña del usuario postgres que elegiste al instalar PostgreSQL.'
$secretoAdministrador = Read-Host 'Contraseña de postgres' -AsSecureString
$contrasenaAdministrador = ([pscredential]::new('postgres', $secretoAdministrador)).GetNetworkCredential().Password

try {
    $version = Invoke-LocalPsql -User 'postgres' -Database 'postgres' -Password $contrasenaAdministrador -Arguments @('-Atc', 'SHOW server_version_num')
    if ([int]$version -lt 180000 -or [int]$version -ge 190000) { throw 'Se esperaba el servidor local PostgreSQL 18.' }

    if (-not (Test-Path -LiteralPath $script:CredentialsPath)) {
        $nombres = ($script:LocalDatabases | ForEach-Object { "'$_'" }) -join ', '
        $roles = ($script:LocalDatabases | ForEach-Object { "'${_}_owner'", "'${_}_app'" }) -join ', '
        $existente = Invoke-LocalPsql -User 'postgres' -Database 'postgres' -Password $contrasenaAdministrador -Arguments @(
            '-Atc', "SELECT EXISTS (SELECT FROM pg_database WHERE datname IN ($nombres)) OR EXISTS (SELECT FROM pg_roles WHERE rolname IN ($roles))"
        )
        if ($existente -eq 't') { throw 'Ya existen nombres reservados sin el archivo local de credenciales. Revisa la instalación antes de continuar.' }

        $newCredentials = [ordered]@{}
        $random = [Security.Cryptography.RandomNumberGenerator]::Create()
        try {
            foreach ($baseDeDatos in $script:LocalDatabases) {
                foreach ($access in @('owner', 'app')) {
                    $bytes = [byte[]]::new(32)
                    $random.GetBytes($bytes)
                    $contrasena = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
                    $sinCifrar = [Text.Encoding]::UTF8.GetBytes($contrasena)
                    try {
                        $cifrado = [Security.Cryptography.ProtectedData]::Protect(
                            $sinCifrar, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser
                        )
                        $newCredentials["${baseDeDatos}_$access"] = [Convert]::ToBase64String($cifrado)
                    }
                    finally { [Array]::Clear($sinCifrar, 0, $sinCifrar.Length) }
                }
            }
        }
        finally { $random.Dispose() }

        $credentialDirectory = Split-Path -Parent $script:CredentialsPath
        [IO.Directory]::CreateDirectory($credentialDirectory) | Out-Null
        [IO.File]::WriteAllText($script:CredentialsPath, ($newCredentials | ConvertTo-Json))
    }

    $credenciales = Read-DatabaseCredentials
    foreach ($baseDeDatos in $script:LocalDatabases) {
        $owner = "${baseDeDatos}_owner"
        $app = "${baseDeDatos}_app"
        $previousOwnerPassword = $env:KHYPU_BOOTSTRAP_OWNER_PASSWORD
        $previousAppPassword = $env:KHYPU_BOOTSTRAP_APP_PASSWORD
        try {
            $env:KHYPU_BOOTSTRAP_OWNER_PASSWORD = Get-DatabasePassword $credenciales $owner
            $env:KHYPU_BOOTSTRAP_APP_PASSWORD = Get-DatabasePassword $credenciales $app
            Invoke-LocalPsql -User 'postgres' -Database 'postgres' -Password $contrasenaAdministrador -Arguments @(
                '-v', "database_name=$baseDeDatos", '-v', "owner_name=$owner", '-v', "app_name=$app", '-f', (Join-Path $PSScriptRoot 'bootstrap-postgres.sql')
            )
        }
        finally {
            $env:KHYPU_BOOTSTRAP_OWNER_PASSWORD = $previousOwnerPassword
            $env:KHYPU_BOOTSTRAP_APP_PASSWORD = $previousAppPassword
        }
    }

    Write-Host 'Bases y usuarios preparados. Ya puedes aplicar las migraciones.'
}
finally {
    $secretoAdministrador.Dispose()
    Remove-Variable contrasenaAdministrador
}
