param(
    [ValidateSet('All', 'Android', 'Windows')][string]$Platform = 'All',
    [uri]$ApiOrigin,
    [string]$OutputDirectory
)

# Conserva el comando de entrada documentado.
& (Join-Path $PSScriptRoot 'pilot/Build-Pilot.ps1') @PSBoundParameters
