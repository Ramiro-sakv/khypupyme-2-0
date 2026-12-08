param([switch]$Piloto)

# Conserva el comando de entrada documentado.
& (Join-Path $PSScriptRoot 'db/Initialize-Postgres.ps1') @PSBoundParameters
