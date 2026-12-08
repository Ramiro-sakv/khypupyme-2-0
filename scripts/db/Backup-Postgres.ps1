#Requires -Version 7.4
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidatePattern('^age1[0-9a-z]+$')]
    [string]$Recipient,

    [ValidateSet('Development', 'Test')]
    [string]$Database = 'Development',

    [string]$Directory = (Join-Path $env:LOCALAPPDATA 'KhypuPyme2.0\backups')
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Postgres.Local.ps1')

$age = Get-Command age.exe -CommandType Application -ErrorAction SilentlyContinue
if (-not $age) { throw 'Instala age y agrega age.exe al listado de programas disponibles.' }
$destino = if ($Database -eq 'Test') { 'khypupyme2_test' } else { 'khypupyme2_dev' }
$role = $destino + '_owner'
$carpeta = [IO.Directory]::CreateDirectory($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Directory))
$name = $destino + '-' + [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss') + '-' + [Guid]::NewGuid().ToString('N')
$respaldo = Join-Path $carpeta.FullName ($name + '.pgdump.age')
$respaldoTemporal = $respaldo + '.partial'

function New-BackupProcess([string]$File, [string[]]$Arguments) {
    $proceso = [Diagnostics.Process]::new()
    $proceso.StartInfo.FileName = $File
    $proceso.StartInfo.UseShellExecute = $false
    foreach ($argument in $Arguments) { $proceso.StartInfo.ArgumentList.Add($argument) }
    return $proceso
}

$volcado = New-BackupProcess (Get-PostgresTool 'pg_dump') @(
    '-w', '-h', $script:PostgresHost, '-p', [string]$script:PostgresPort, '-U', $role,
    '-d', $destino, '--format=custom', '--schema=khypupyme'
)
$cifrado = New-BackupProcess $age.Source @('--encrypt', '--recipient', $Recipient, '--output', $respaldoTemporal)
$volcado.StartInfo.RedirectStandardOutput = $true
$cifrado.StartInfo.RedirectStandardInput = $true
$cifrado.StartInfo.StandardInputEncoding = [Text.UTF8Encoding]::new($false)
# La contraseña se entrega solo a pg_dump y no aparece como argumento ni se copia a age.
$volcado.StartInfo.Environment['PGPASSWORD'] = Get-DatabasePassword (Read-DatabaseCredentials) $role
$null = $cifrado.StartInfo.Environment.Remove('PGPASSWORD')

$volcadoIniciado = $false
$cifradoIniciado = $false
try {
    $cifradoIniciado = $cifrado.Start()
    $volcadoIniciado = $volcado.Start()
    # Copia bytes entre procesos. Solo el archivo cifrado toca el disco.
    $null = $volcado.StandardOutput.BaseStream.CopyToAsync($cifrado.StandardInput.BaseStream).GetAwaiter().GetResult()
    $cifrado.StandardInput.Close()
    $volcado.WaitForExit()
    $cifrado.WaitForExit()
    if ($volcado.ExitCode -ne 0 -or $cifrado.ExitCode -ne 0) {
        throw "No se generó el respaldo completo (pg_dump $($volcado.ExitCode), age $($cifrado.ExitCode))."
    }

    # Publica el archivo definitivo solo cuando ambas operaciones terminan correctamente.
    [IO.File]::Move($respaldoTemporal, $respaldo)
    Write-Output $respaldo
} finally {
    try {
        if ($volcadoIniciado -and -not $volcado.HasExited) { $volcado.Kill(); $volcado.WaitForExit() }
        if ($cifradoIniciado -and -not $cifrado.HasExited) { $cifrado.Kill(); $cifrado.WaitForExit() }
    } finally {
        $volcado.Dispose()
        $cifrado.Dispose()
        [IO.File]::Delete($respaldoTemporal)
    }
}
