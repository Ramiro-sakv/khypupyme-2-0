param(
    [ValidateSet('Development', 'Test', 'Both', 'Piloto')][string]$Database = 'Both',
    [ValidateSet('Debug', 'Release')][string]$Configuration = 'Debug',
    [string]$CertificadoRaiz
)

# Conserva el comando de entrada documentado.
& (Join-Path $PSScriptRoot 'db/Update-Database.ps1') @PSBoundParameters
