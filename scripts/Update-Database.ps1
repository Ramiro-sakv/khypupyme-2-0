param(
    [ValidateSet('Development', 'Piloto')][string]$Database = 'Development',
    [ValidateSet('Debug', 'Release')][string]$Configuration = 'Debug',
    [string]$CertificadoRaiz
)

# Conserva el comando de entrada documentado.
& (Join-Path $PSScriptRoot 'db/Update-Database.ps1') @PSBoundParameters
