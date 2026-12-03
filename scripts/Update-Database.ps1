param([ValidateSet('Development', 'Test', 'Both')][string]$Database = 'Both', [ValidateSet('Debug', 'Release')][string]$Configuration = 'Debug')

# Conserva el comando de entrada documentado.
& (Join-Path $PSScriptRoot 'db/Update-Database.ps1') @PSBoundParameters
